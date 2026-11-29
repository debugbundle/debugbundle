import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createEventEnvelope } from "../../packages/shared-types/src/index.js";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import {
  listRequestRouteEvidence,
  pruneRequestRouteEvidence,
  recordRequestRouteEvidence
} from "../../packages/storage/src/request-route-evidence-store.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";

runIntegration("request route regression evidence", () => {
  const pool = createIntegrationPool();
  const db = createQueryable(pool);
  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });
  afterAll(async () => pool.end());

  it("qualifies one evidence-backed route and rejects repetition, scanners and cross-scope evidence", async () => {
    const project = randomUUID();
    const org = randomUUID();
    const service = randomUUID();
    await seedOwnedProject({
      pool,
      projectId: project,
      organizationId: org,
      organizationName: "Review",
      organizationSlug: org,
      projectName: "API",
      projectSlug: project
    });
    await pool.query("INSERT INTO services(id,project_id,name) VALUES($1,$2,'checkout')", [
      service,
      project
    ]);
    const current = Date.now();
    const at = (minutesAgo: number) => new Date(current - minutesAgo * 60_000).toISOString();
    await pool.query(
      "INSERT INTO deployments(id,project_id,service_id,environment,source_event_id,deployed_at) VALUES($1,$2,$3,'production',$4,$5)",
      [randomUUID(), project, service, randomUUID(), at(40)]
    );
    const record = (input: {
      path: string;
      status: number;
      minutesAgo: number;
      environment?: string;
      method?: string;
      eventId?: string;
      withRoute?: boolean;
    }) =>
      recordRequestRouteEvidence(db, {
        projectId: project,
        receivedAt: at(0),
        routeTemplate: input.path,
        event: createEventEnvelope({
          event_id: input.eventId ?? randomUUID(),
          event_type: "request_event",
          occurred_at: at(input.minutesAgo),
          project_id: project,
          sdk_name: "integration",
          sdk_version: "1.0.0",
          service: {
            name: "checkout",
            environment: input.environment ?? "production",
            runtime: null,
            framework: null
          },
          payload: {
            method: input.method ?? "GET",
            path: input.path,
            query: {},
            headers: {},
            response_status: input.status,
            duration_ms: 30,
            ...(input.withRoute ? { route_template: input.path } : {})
          }
        })
      });
    await record({ path: "/checkout", status: 200, minutesAgo: 50, withRoute: true });
    // An intentionally retired route has the same observable evidence as a broken one.
    await record({ path: "/retired", status: 200, minutesAgo: 50, withRoute: true });
    await record({
      path: "/orders",
      status: 200,
      minutesAgo: 50,
      environment: "staging",
      withRoute: true
    });
    await record({
      path: "/profile",
      status: 200,
      minutesAgo: 50,
      method: "POST",
      withRoute: true
    });
    await record({ path: "/actuator", status: 200, minutesAgo: 50, withRoute: true });
    await record({ path: "/before", status: 200, minutesAgo: 65, withRoute: true });
    await record({ path: "/unverified", status: 200, minutesAgo: 50 });
    await record({ path: "/intermittent", status: 200, minutesAgo: 50, withRoute: true });
    await record({ path: "/intermittent", status: 200, minutesAgo: 5, withRoute: true });
    for (const [index, minutesAgo] of [20, 18, 16].entries()) {
      for (const path of [
        "/checkout",
        "/retired",
        "/orders",
        "/profile",
        "/actuator",
        "/unknown",
        "/unverified",
        "/intermittent"
      ]) {
        const eventId = randomUUID();
        await record({ path, status: 404, minutesAgo, eventId });
        if (index === 0) await record({ path, status: 404, minutesAgo, eventId });
      }
      await record({ path: "/before", status: 404, minutesAgo: minutesAgo + 40 });
    }
    const scope = { project_id: project, organization_id: org };
    const suggestions = await listRequestRouteEvidence(db, scope);
    expect(suggestions).toEqual(
      ["/checkout", "/retired"].map((route) => ({
        route,
        method: "GET",
        service: "checkout",
        environment: "production",
        deployed_at: at(40),
        prior_success_at: at(50),
        first_404_at: at(20),
        last_404_at: at(16),
        retained_404_count: 3
      }))
    );
    await expect(
      listRequestRouteEvidence(db, { ...scope, organization_id: randomUUID() })
    ).resolves.toEqual([]);
    const incidents = await pool.query("SELECT id FROM incidents WHERE project_id=$1", [project]);
    expect(incidents.rowCount).toBe(0);
    await expect(
      pruneRequestRouteEvidence(db, {
        now: new Date(current + 7 * 86_400_000).toISOString(),
        limit: 1
      })
    ).resolves.toBe(1);
  });
});
