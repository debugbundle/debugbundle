import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";
import {
  readIncidentTrends,
  pruneIncidentTrends
} from "../../packages/storage/src/incident-trends.js";
import {
  INCIDENT_TRENDS_MIGRATION,
  incidentTrendsSchemaAvailable
} from "../../packages/storage/src/incident-trends-schema.js";

runIntegration("workspace incident trends", () => {
  const pool = createIntegrationPool();
  beforeAll(async () => {
    const db = createQueryable(pool);
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });
  afterAll(() => pool.end());
  it("reads only allowed origins, distinguishes missing history, deduplicates regressions and tracks deletions", async () => {
    const client = await pool.connect();
    try {
      const projectId = randomUUID(),
        organizationId = randomUUID(),
        incident = randomUUID();
      const { ownerUserId } = await seedOwnedProject({
        pool,
        projectId,
        organizationId,
        organizationSlug: organizationId,
        organizationName: "Trends",
        projectSlug: projectId,
        projectName: "Checkout",
        organizationPlan: "team"
      });
      await client.query("BEGIN");
      const db = { ...createQueryable(pool), query: client.query.bind(client) };
      expect(await incidentTrendsSchemaAvailable(db)).toBe(true);
      await client.query("UPDATE storage_migration_ledger SET applied_at=now() WHERE id=$1", [
        INCIDENT_TRENDS_MIGRATION.id
      ]);
      await client.query(
        "INSERT INTO incidents(id,project_id,fingerprint,title,severity,first_seen_at,last_seen_at) VALUES ($1,$2,'trend','Checkout','high',now(),now())",
        [incident, projectId]
      );
      const args = {
        user_id: ownerUserId,
        timezone: "Europe/Ljubljana",
        origin_project_ids: [projectId]
      };
      const scoped = await readIncidentTrends(db, { ...args, project_id: projectId });
      expect(scoped.today).toBe(1);
      const otherScope = await readIncidentTrends(db, { ...args, project_id: randomUUID() });
      expect(otherScope.today).toBe(0);
      expect(otherScope.projects).toEqual([]);
      const cold = await readIncidentTrends(db, args);
      expect(cold).toMatchObject({
        week: null,
        month: null,
        month_days: null,
        today: 1,
        projects: [{ project_id: projectId, count: 1 }]
      });
      expect(cold.days.map((d) => d.count)).toEqual([null, null, null, null, null, null, 1]);
      await client.query(
        "UPDATE storage_migration_ledger SET applied_at=now()-interval '40 days' WHERE id=$1",
        [INCIDENT_TRENDS_MIGRATION.id]
      );
      await client.query("UPDATE incidents SET status='resolved' WHERE id=$1", [incident]);
      await client.query("UPDATE incidents SET status='regressed',regressed_at=now() WHERE id=$1", [
        incident
      ]);
      await client.query("UPDATE incidents SET status='resolved' WHERE id=$1", [incident]);
      await client.query("UPDATE incidents SET status='regressed',regressed_at=now() WHERE id=$1", [
        incident
      ]);
      expect(await readIncidentTrends(db, args)).toMatchObject({
        today: 1,
        active: 1,
        regressed: 1,
        week: { active_delta: 1, regressed_delta: 1, attention: 0 },
        month_allowed: true
      });
      await client.query(
        "UPDATE incident_trend_changes SET attention_at=now()-interval '1 day',recorded_at=now()-interval '1 day' WHERE project_id=$1",
        [projectId]
      );
      const history = await readIncidentTrends(db, args);
      expect(history.days.at(-2)?.count).toBe(1);
      expect(history.month_days?.length).toBeGreaterThan(28);
      expect(history.month_days?.slice(-7)).toEqual(history.days);
      expect(history.month_days?.at(0)?.count).toBe(0);
      // One distinct incident at the start of the comparison day, another at
      // its end. The end-of-day count must not leak into a partial-day delta.
      await client.query(
        `WITH day AS (SELECT (now() AT TIME ZONE 'Europe/Ljubljana')::date-7 AS d)
        INSERT INTO incident_trend_changes(project_id,incident_id,recorded_at,attention_at,active_delta,regressed_delta)
        SELECT $1,id,t,t,0,0 FROM day CROSS JOIN LATERAL (VALUES
          ($2::uuid,d::timestamp AT TIME ZONE 'Europe/Ljubljana'),
          (gen_random_uuid(),(d+1)::timestamp AT TIME ZONE 'Europe/Ljubljana')) x(id,t)`,
        [projectId, incident]
      );
      expect((await readIncidentTrends(db, args)).week?.attention).toBe(1);
      await client.query("ALTER TABLE incidents DISABLE TRIGGER incidents_dashboard_history");
      expect(await incidentTrendsSchemaAvailable(db)).toBe(false);
      await client.query("ALTER TABLE incidents ENABLE TRIGGER incidents_dashboard_history");

      expect((await readIncidentTrends(db, { ...args, origin_project_ids: [] })).projects).toEqual(
        []
      );
      expect((await readIncidentTrends(db, { ...args, user_id: randomUUID() })).today).toBe(0);
      await client.query("UPDATE organizations SET plan='free' WHERE id=$1", [organizationId]);
      expect(await readIncidentTrends(db, args)).toMatchObject({
        month_allowed: false,
        month: null,
        month_days: null
      });
      await client.query("DELETE FROM incidents WHERE id=$1", [incident]);
      expect((await readIncidentTrends(db, args)).week?.active_delta).toBe(0);
      await client.query(
        "UPDATE incident_trend_changes SET recorded_at=now()-interval '40 days' WHERE project_id=$1",
        [projectId]
      );
      expect(await pruneIncidentTrends(db, { now: new Date().toISOString(), limit: 2 })).toBe(2);
      await client.query("DELETE FROM projects WHERE id=$1", [projectId]);
      expect(
        (
          await client.query("SELECT id FROM incident_trend_changes WHERE project_id=$1", [
            projectId
          ])
        ).rows
      ).toEqual([]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
