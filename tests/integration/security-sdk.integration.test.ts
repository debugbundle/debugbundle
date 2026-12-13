import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../../apps/cli/src/main.js";
import { createDefaultMcpTools } from "../../apps/mcp/src/default-tools.js";
import { randomUUID, createHash } from "node:crypto";
import { SESSION_COOKIE_NAME, buildCsrfToken } from "../../packages/auth/src/index.js";
import {
  SecurityFindingSchema,
  SecurityPreviewSchema,
  SecurityOverviewSchema
} from "../../packages/shared-types/src/security-events.js";
import { pathToFileURL } from "node:url";
import { it, expect, vi } from "vitest";
import { createApiServer } from "../../apps/api/src/server.js";
import { createApiDependencies } from "../../apps/api/src/default-dependencies.js";
import {
  processNextGroupIncidentJob,
  processNextNormalizeEventsJob
} from "../../apps/worker/src/processor.js";
import {
  createPostgresCaptureRuleStore,
  createPostgresCaptureRuleThresholdStore,
  createPostgresMetadataStore
} from "../../packages/storage/src/index.js";
import { createPostgresCapturePolicyStore } from "../../packages/storage/src/capture-policy-store.js";
import { createProcessedEventStore } from "../../packages/storage/src/processed-event-store.js";
import { createSecurityStore } from "../../packages/storage/src/security-store.js";
import { recordRequestSecurity } from "../../packages/storage/src/request-security.js";
import { processSecurityWindow } from "../../packages/storage/src/security-worker.js";
import { runInTransaction } from "../../packages/storage/src/transaction.js";
import {
  bootstrapStorageAndCreateBucket,
  createS3AdminClient,
  createIntegrationPool,
  createQueryable,
  createNonSpikingFrequencyCounter,
  createTestObjectStore,
  createTestQueue,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";

const modulePath = process.env["SECURITY_NODE_MODULE"];
runIntegration("built Node SDK security paths", () => {
  it.skipIf(!modulePath)(
    "keeps route symptoms in threshold incidents, private decisions separate, and enforces two-tier API/CLI/MCP parity",
    async () => {
      const { createDebugBundleSdk } = (await import(pathToFileURL(modulePath!).href)) as {
        createDebugBundleSdk: () => {
          init(input: Record<string, unknown>): void;
          security: {
            signInFailed(input?: { accountRef?: string }): void;
            frameworkDecision(action: "account_locked"): void;
          };
          captureRequest(r: { method: string; path: string }, s: { statusCode: number }): void;
          flush(): Promise<void>;
          dispose(): void;
        };
      };
      const sdk = createDebugBundleSdk(),
        replica = createDebugBundleSdk(),
        pool = createIntegrationPool(),
        db = createQueryable(pool),
        admin = createS3AdminClient();
      const queue = createTestQueue(),
        objectStore = createTestObjectStore(),
        project = randomUUID(),
        org = randomUUID();
      vi.stubEnv("DEBUGBUNDLE_PROBE_TRIGGER_SECRET", randomUUID());
      const deps = createApiDependencies({ db, queue, objectStore });
      const owner = randomUUID(),
        session = randomUUID();
      const app = createApiServer({
        ...deps,
        webAuth: {
          ...deps.webAuth,
          resolveSessionByToken: vi.fn().mockResolvedValue({
            role: "owner",
            user_id: owner,
            email_verified_at: new Date().toISOString(),
            organization_id: org,
            email: "test@example.org"
          })
        }
      });
      const operation = async (payload: Record<string, unknown>, csrf = true) =>
        app.inject({
          method: "POST",
          url: "/v1/projects/" + project + "/security",
          headers: {
            cookie: SESSION_COOKIE_NAME + "=" + session,
            ...(csrf ? { "x-csrf-token": buildCsrfToken(session) } : {})
          },
          payload
        });
      try {
        await bootstrapStorageAndCreateBucket(pool, admin);
        const { ownerUserId } = await seedOwnedProject({
          pool,
          projectId: project,
          organizationId: org,
          organizationName: "Security",
          ownerUserId: owner,
          organizationSlug: org,
          projectName: "SDK",
          projectSlug: project,
          organizationPlan: "team"
        });
        const token = "dbundle_proj_" + randomUUID().replaceAll("-", "");
        await pool.query(
          "INSERT INTO project_tokens(id,project_id,token_hash,label) VALUES($1,$2,$3,'sdk')",
          [randomUUID(), project, createHash("sha256").update(token).digest("hex")]
        );
        const store = createSecurityStore(db);
        const create = { op: "create", service: "api", environment: "production" };
        expect((await operation(create)).statusCode).toBe(403);
        await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [ownerUserId]);
        expect((await operation(create, false)).statusCode).toBe(403);
        const issued = await operation(create);
        expect(issued.statusCode).toBe(200);
        const source = issued.json<{ id: string; secret: string }>();
        expect(issued.headers["cache-control"]).toContain("no-store");
        const scope = {
          method: "POST",
          path: "/admin/export",
          status: 403,
          service: "api",
          environment: "production"
        };
        await createPostgresCapturePolicyStore(db).upsertCapturePolicy({
          project_id: project,
          preset: "balanced",
          immediate_client_error_path_rules: [
            { status_code: 403, path_pattern: "/admin/export", methods: ["POST"] }
          ]
        });
        await createPostgresCaptureRuleStore(db).createCaptureRule({
          id: randomUUID(),
          project_id: project,
          name: "Denied exports",
          description: null,
          enabled: true,
          action: "threshold",
          matcher: {
            event_types: ["request_event"],
            request_url: { path_equals: "/admin/export" },
            status_codes: [403]
          },
          sample_rate: null,
          sample_event_class: null,
          threshold_count: 5,
          threshold_window_seconds: 300,
          threshold_group_by: "fingerprint",
          created_by_user_id: null,
          created_from_incident_id: null,
          created_from_event_id: null,
          expires_at: null
        });
        for (const name of [
          "normalize-events",
          "group-incident",
          "build-bundle",
          "evaluate-alerts"
        ] as const)
          await queue.clearJobQueue(name);
        const calls: { path: string; status: number }[] = [];
        const fetchImpl = async (url: string, init: RequestInit) => {
          const { pathname, search } = new URL(url);
          const response = await app.inject({
            method: init.method === "POST" ? "POST" : "GET",
            url: pathname + search,
            headers: Object.fromEntries(new Headers(init.headers).entries()),
            ...(typeof init.body === "string" ? { payload: init.body } : {})
          });
          calls.push({ path: pathname, status: response.statusCode });
          return new Response(response.body, {
            status: response.statusCode,
            headers: { "content-type": "application/json" }
          });
        };
        const preview = SecurityPreviewSchema.parse(
          (await operation({ op: "preview", scope })).json()
        );
        expect(preview).toMatchObject({ state: "threshold", count: 5, incident_status: null });

        const options = {
          projectToken: token,
          service: "api",
          environment: "production",
          fetchImpl,
          captureConsole: false,
          autoDetectLoggers: false,
          security: {
            sourceSecret: source.secret,
            referenceKey: "2".repeat(64),
            keyVersion: 1,
            tenant: "acme"
          }
        };
        sdk.init(options);
        replica.init(options);
        await vi.waitFor(() =>
          expect(calls.filter((c) => c.path === "/v1/sdk/config" && c.status === 200)).toHaveLength(
            2
          )
        );
        for (let i = 0; i < 10; i++) sdk.security.signInFailed({ accountRef: "opaque-7" });
        await sdk.flush();
        expect(calls).toContainEqual({ path: "/v1/security/events", status: 202 });
        await processSecurityWindow(db);
        expect((await store.findings(project, { status: "all" })).findings[0]).toMatchObject({
          total: 10,
          reasons: ["repeat"],
          status: "open",
          severity: "high"
        });
        const incidents = async () =>
          (await pool.query("SELECT id FROM incidents WHERE project_id=$1", [project])).rowCount;
        expect(await incidents()).toBe(0);
        async function sendRequest(path: string, statusCode: number, client = sdk) {
          const before = calls.length;
          client.captureRequest({ method: "POST", path }, { statusCode });
          await client.flush();
          expect(calls.length).toBeGreaterThan(before);
          expect(calls.at(-1)).toEqual({ path: "/v1/events", status: 202 });
          await processNextNormalizeEventsJob({
            queue,
            objectStore,
            processedEventStore: createProcessedEventStore(db),
            recordRequestSecurity: (evidence) =>
              runInTransaction(db, (tx) => recordRequestSecurity(tx, evidence))
          });
          await runInTransaction(db, (tx) =>
            processNextGroupIncidentJob({
              queue,
              incidentStore: createPostgresMetadataStore(tx),
              captureRuleThresholdStore: createPostgresCaptureRuleThresholdStore(tx),
              frequencyCounter: createNonSpikingFrequencyCounter(),
              lifecycleWebhookPublisher: { publish: vi.fn() },
              alertEvaluationQueue: queue
            })
          );
        }
        sdk.captureRequest({ method: "POST", path: "/unrelated" }, { statusCode: 403 });
        await sdk.flush();
        expect(calls.filter((c) => c.path === "/v1/events")).toHaveLength(0);
        // Each replica suppresses identical request bursts after three samples.
        for (let i = 0; i < 4; i++) {
          await sendRequest("/admin/export", 403, i % 2 ? sdk : replica);
          expect(await incidents()).toBe(0);
        }
        await sendRequest("/admin/export", 403);
        expect(await incidents()).toBe(1);
        await sendRequest("/busy", 429);
        expect(await incidents()).toBe(2);
        expect((await store.findings(project, { status: "all" })).findings).toHaveLength(1);
        const result = await operation({ op: "list" });
        expect(result.body).not.toContain(source.secret);
        const overview = SecurityOverviewSchema.parse(result.json());
        expect(overview.findings).toHaveLength(1);
        expect(overview.total_count).toBe(1);
        expect((await operation({ op: "summary" })).json()).toEqual({
          open_count: 1,
          high_or_critical_open_count: 1,
          total_count: 1
        });
        expect((await operation({ op: "sources" })).json()).toEqual({ sources: overview.sources });
        expect(await store.summary(randomUUID())).toEqual({
          open_count: 0,
          high_or_critical_open_count: 0,
          total_count: 0
        });
        expect(overview.request_coverage).toEqual({
          preset: "balanced",
          statuses: { 401: "inactive", 403: "selected_routes", 404: "inactive", 429: "general" },
          rules_present: true
        });
        // An existing installation without a security namespace, key or source receives automatic coverage.
        const ordinary = createDebugBundleSdk();
        try {
          ordinary.init({
            projectToken: token,
            service: "ordinary",
            environment: "production",
            fetchImpl,
            captureConsole: false,
            autoDetectLoggers: false
          });
          await vi.waitFor(() =>
            expect(
              calls.filter((c) => c.path === "/v1/sdk/config" && c.status === 200)
            ).toHaveLength(3)
          );
          for (let i = 0; i < 12; i++)
            await sendRequest("/busy-" + String.fromCharCode(97 + i), 429, ordinary);
          const automatic = SecurityOverviewSchema.parse((await operation({ op: "list" })).json());
          expect(automatic.sources.find((s) => s.service === "ordinary")).toMatchObject({
            automatic: true,
            enabled: true,
            received: 12
          });
          expect(automatic.findings.find((f) => f.service === "ordinary")).toMatchObject({
            name: "request.rate_limited",
            severity: "medium",
            status: "open",
            total: 12
          });
          const finding = automatic.findings.find((f) => f.service === "ordinary")!;
          expect(finding).not.toHaveProperty("investigation");
          const response = await operation({ op: "detail", id: finding.id });
          expect(response.headers["cache-control"]).toBe("no-store");
          expect(SecurityFindingSchema.parse(response.json()).investigation).toMatchObject({
            evidence_kind: "reported_http",
            current_request_coverage: automatic.request_coverage,
            current_source: { enabled: true, limited: false },
            first_matches: [{ reason: "rate_limit_burst", total: 12 }]
          });
          expect(calls.filter((c) => c.path === "/v1/security/events")).toHaveLength(1);
        } finally {
          ordinary.dispose();
        }
        const incidentCount = await incidents();
        for (let i = 0; i < 3; i++) sdk.security.frameworkDecision("account_locked");
        await sdk.flush();
        expect(calls.at(-1)).toEqual({ path: "/v1/security/events", status: 202 });
        await processSecurityWindow(db);
        const updated = SecurityOverviewSchema.parse((await operation({ op: "list" })).json());
        expect(updated.findings.find((f) => f.name === "framework.decision")).toMatchObject({
          action: "account_locked",
          total: 3,
          distinct_count: 0,
          status: "open"
        });
        expect(await incidents()).toBe(incidentCount);

        // Exercise real member authorization over loopback, independently of the session fixture.
        const tokenId = randomUUID(),
          bearerToken = "dbundle_mem_" + randomUUID().replaceAll("-", "");
        await pool.query(
          "INSERT INTO member_tokens(id,user_id,organization_id,token_hash,label,scope_policy) VALUES($1,$2,$3,$4,'security-test',$5::jsonb)",
          [
            tokenId,
            owner,
            org,
            createHash("sha256").update(bearerToken).digest("hex"),
            JSON.stringify({
              version: 1,
              mode: "projects",
              projects: [{ project_id: project, origin_project_ids: [project] }],
              permissions: ["project:read", "project:write", "project:admin"]
            })
          ]
        );
        const apiBaseUrl = await app.listen({ host: "127.0.0.1", port: 0 });
        const authFile = join(tmpdir(), randomUUID() + ".json");
        await writeFile(
          authFile,
          JSON.stringify({ base_url: apiBaseUrl, bearer_token: bearerToken }),
          { mode: 0o600, flag: "wx" }
        );
        try {
          const tools = await createDefaultMcpTools({ apiBaseUrl });
          const read = (id: string) =>
            tools["get_project_security"]!({
              projectId: project,
              bearerToken,
              operation: { op: "detail", id }
            });
          const cli = (id: string) =>
            runCli([
              "security",
              "detail",
              "--project",
              project,
              "--auth-file",
              authFile,
              "--id",
              id,
              "--json"
            ]);
          for (const { id } of updated.findings) {
            const expected = (await operation({ op: "detail", id })).json();
            expect(expected.investigation.first_matches).toHaveLength(1);
            const response = await cli(id);
            expect(response.exitCode, response.output).toBe(0);
            expect(JSON.parse(response.output)).toEqual(expected);
            expect(await read(id)).toEqual(expected);
          }
          await pool.query("UPDATE member_tokens SET revoked_at=now() WHERE id=$1", [tokenId]);
          const findingId = updated.findings[0]!.id;
          await expect(read(findingId)).rejects.toThrow();
          expect((await cli(findingId)).exitCode).not.toBe(0);
        } finally {
          await unlink(authFile);
        }

        // Lifecycle triage & source Active/Paused toggle.
        const firstId = overview.findings[0]!.id;
        expect((await operation({ op: "resolve", id: firstId })).statusCode).toBe(200);
        expect((await operation({ op: "summary" })).json()).toEqual({
          open_count: updated.findings.length - 1,
          high_or_critical_open_count: 1,
          total_count: updated.findings.length
        });
        expect((await operation({ op: "reopen", id: firstId })).statusCode).toBe(200);
        expect((await operation({ op: "summary" })).json()).toEqual({
          open_count: updated.findings.length,
          high_or_critical_open_count: 2,
          total_count: updated.findings.length
        });
        expect(
          (await operation({ op: "configure", id: source.id, enabled: false })).statusCode
        ).toBe(200);
        expect((await store.sources(project)).find((s) => s.id === source.id)).toMatchObject({
          enabled: false
        });
        expect((await operation({ op: "configure", id: source.id, enabled: true })).statusCode).toBe(
          200
        );
        expect((await store.sources(project)).find((s) => s.id === source.id)).toMatchObject({
          enabled: true
        });
      } finally {
        vi.unstubAllEnvs();
        sdk.dispose();
        replica.dispose();
        await app.close();
        await queue.close();
        admin.destroy();
        await pool.end();
      }
    }
  );
});
