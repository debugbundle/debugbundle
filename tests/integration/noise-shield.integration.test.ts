import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createApiDependencies } from "../../apps/api/src/default-dependencies.js";
import { createApiServer } from "../../apps/api/src/server.js";
import {
  processNextGroupIncidentJob,
  processNextNormalizeEventsJob
} from "../../apps/worker/src/processor.js";
import { createEventEnvelope } from "../../packages/shared-types/src/index.js";
import {
  createPostgresAlertDeliveryStore,
  createPostgresCaptureRuleStore,
  createPostgresCaptureRuleThresholdStore,
  createPostgresMetadataStore,
  createPostgresNoiseShieldStore,
  createPostgresRetentionStore,
  createRedisQueueClient,
  createS3ObjectStoreClient
} from "../../packages/storage/src/index.js";
import { createProcessedEventStore } from "../../packages/storage/src/processed-event-store.js";
import { runInTransaction } from "../../packages/storage/src/transaction.js";
import { browserResourceEvent } from "../helpers/browser-resource-fixtures.js";
import {
  bootstrapStorageAndCreateBucket,
  createIntegrationPool,
  createNonSpikingFrequencyCounter,
  createQueryable,
  createS3AdminClient,
  redisUrl,
  runIntegration,
  s3Bucket,
  s3Endpoint,
  s3Region,
  seedOwnedProject
} from "../helpers/integration-setup.js";

runIntegration(
  "Noise Shield end-to-end ingestion, distinct-session thresholds, and retention",
  () => {
    const pool = createIntegrationPool();
    const admin = createS3AdminClient();

    beforeAll(async () => bootstrapStorageAndCreateBucket(pool, admin));
    afterAll(async () => {
      admin.destroy();
      await pool.end();
    });

    it("enforces default-on Noise Shield, distinct-session thresholds, allow precedence, stats, and 24h alert email counting", async () => {
      const projectId = randomUUID();
      const organizationId = randomUUID();
      const token = `dbundle_proj_${randomUUID().replaceAll("-", "")}`;
      await seedOwnedProject({
        pool,
        projectId,
        organizationId,
        organizationName: "Noise Shield Org",
        organizationSlug: `ns-org-${organizationId}`,
        projectName: "Noise Shield Project",
        projectSlug: `ns-proj-${projectId}`
      });
      await pool.query(
        "INSERT INTO project_tokens (id, project_id, token_hash, label) VALUES ($1, $2, $3, $4)",
        [randomUUID(), projectId, createHash("sha256").update(token).digest("hex"), "ns-test"]
      );

      const db = createQueryable(pool);
      const queue = createRedisQueueClient({ redisUrl });
      const objectStore = createS3ObjectStoreClient({
        endpoint: s3Endpoint,
        region: s3Region,
        bucket: s3Bucket,
        accessKeyId: "test",
        secretAccessKey: "test",
        forcePathStyle: true
      });
      const app = createApiServer(createApiDependencies({ db, queue, objectStore }));
      const publish = vi.fn().mockResolvedValue(undefined);
      const normalizeDependencies = {
        queue,
        objectStore,
        processedEventStore: createProcessedEventStore(db)
      };
      const processOneGroupInTx = async () =>
        runInTransaction(db, (tx) =>
          processNextGroupIncidentJob({
            queue,
            incidentStore: createPostgresMetadataStore(tx),
            captureRuleThresholdStore: createPostgresCaptureRuleThresholdStore(tx),
            noiseShieldStore: createPostgresNoiseShieldStore(tx),
            frequencyCounter: createNonSpikingFrequencyCounter(),
            lifecycleWebhookPublisher: { publish },
            alertEvaluationQueue: queue
          })
        );
      const sendEvent = (event: unknown) =>
        app.inject({
          method: "POST",
          url: "/v1/events",
          headers: { authorization: `Bearer ${token}` },
          payload: { events: [event] }
        });

      try {
        for (const name of [
          "normalize-events",
          "group-incident",
          "build-bundle",
          "evaluate-alerts"
        ] as const) {
          await queue.clearJobQueue(name);
        }

        // 1. Bot browser error is dropped before persistence and recorded in 7d daily stats.
        const botEvent = createEventEnvelope({
          event_type: "frontend_exception",
          service: {
            name: "web",
            runtime: "browser",
            framework: "react",
            environment: "production"
          },
          payload: {
            name: "TypeError",
            message: "Cannot read properties of undefined",
            stack: "TypeError: boom\n    at https://app.example.com/assets/app.js:1:10",
            route: "/",
            browser: { name: "Chrome", version: "120" },
            device: {
              user_agent: "Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)",
              os: { name: "Linux", version: "0" },
              device_type: "desktop",
              screen: { width: 1280, height: 720 },
              viewport: { width: 1280, height: 720 },
              device_pixel_ratio: 1,
              touch_capable: false,
              language: "en-US",
              connection_type: "4g",
              color_scheme_preference: "light"
            }
          }
        });
        const botResponse = await sendEvent(botEvent);
        expect(botResponse.statusCode).toBe(202);
        expect(botResponse.json()).toMatchObject({
          accepted: 0,
          rejected: 1,
          errors: [{ index: 0, reason: "noise_shield_dropped" }]
        });
        expect(await queue.readJobQueue("normalize-events")).toHaveLength(0);

        // 2. Third-party tracker resource error (Clarity) is demoted to context_signal (0 incidents).
        const clarityEvent = browserResourceEvent({
          url: "https://scripts.clarity.ms/0.8.56/clarity.js",
          route: "/pricing",
          tag: "script"
        });
        expect((await sendEvent(clarityEvent)).statusCode).toBe(202);
        await processNextNormalizeEventsJob(normalizeDependencies);
        expect(await processOneGroupInTx()).toEqual({
          processed: true,
          reason: "non_incident_signal"
        });
        expect(
          (await pool.query("SELECT id FROM incidents WHERE project_id = $1", [projectId])).rows
        ).toHaveLength(0);

        // 3. First-party visible asset requires 3 distinct sessions within 60m to open an incident.
        const assetUrl = "https://app.example.com/assets/Checkout-abc123.js";
        const makeAssetEvent = (sessionId: string, route: string) => {
          const event = browserResourceEvent({ url: assetUrl, route, tag: "script" });
          event.correlation = {
            session_id: sessionId,
            trace_id: null,
            request_id: null,
            user_id_hash: null
          };
          return event;
        };

        // 3 retries from session-a + 1 from session-b = 2 distinct sessions -> still pending!
        for (const [sessionId, route] of [
          ["session-a", "/checkout"],
          ["session-a", "/checkout"],
          ["session-a", "/cart"],
          ["session-b", "/checkout"]
        ] as const) {
          expect((await sendEvent(makeAssetEvent(sessionId, route))).statusCode).toBe(202);
          await processNextNormalizeEventsJob(normalizeDependencies);
          expect(await processOneGroupInTx()).toEqual({
            processed: true,
            reason: "threshold_pending"
          });
        }
        expect(
          (await pool.query("SELECT id FROM incidents WHERE project_id = $1", [projectId])).rows
        ).toHaveLength(0);

        // 3rd distinct session (session-c) crosses threshold -> 1 incident with all 5 occurrences linked!
        expect((await sendEvent(makeAssetEvent("session-c", "/pay"))).statusCode).toBe(202);
        await processNextNormalizeEventsJob(normalizeDependencies);
        expect(await processOneGroupInTx()).toEqual({ processed: true });

        const assetIncidents = (
          await pool.query<{ id: string; occurrence_count: number; fingerprint_version: string }>(
            "SELECT id, occurrence_count, fingerprint_version FROM incidents WHERE project_id = $1",
            [projectId]
          )
        ).rows;
        expect(assetIncidents).toHaveLength(1);
        expect(assetIncidents[0]).toMatchObject({
          occurrence_count: 5,
          fingerprint_version: "v3"
        });
        // Consumed bucket rows are cleared.
        expect(
          (
            await pool.query(
              "SELECT event_id FROM noise_shield_threshold_events WHERE project_id = $1",
              [projectId]
            )
          ).rows
        ).toHaveLength(0);

        // 4. Explicit `allow` capture rule takes precedence over Noise Shield (opens immediately on #1).
        const rules = createPostgresCaptureRuleStore(db);
        await rules.createCaptureRule({
          id: randomUUID(),
          project_id: projectId,
          name: "Always alert on Google Sign-In script",
          description: null,
          enabled: true,
          action: "allow",
          matcher: {
            event_types: ["frontend_exception"],
            browser_event_kind: "resource_error",
            resource_url: { host: "accounts.google.com", path_prefix: "/gsi/" }
          },
          sample_rate: null,
          sample_event_class: null,
          threshold_count: null,
          threshold_window_seconds: null,
          threshold_group_by: null,
          created_by_user_id: null,
          created_from_incident_id: null,
          created_from_event_id: null,
          expires_at: null
        });
        const gsiEvent = browserResourceEvent({
          url: "https://accounts.google.com/gsi/client",
          route: "/login",
          tag: "script"
        });
        expect((await sendEvent(gsiEvent)).statusCode).toBe(202);
        await processNextNormalizeEventsJob(normalizeDependencies);
        expect(await processOneGroupInTx()).toEqual({ processed: true });
        expect(
          (await pool.query("SELECT id FROM incidents WHERE project_id = $1", [projectId])).rows
        ).toHaveLength(2);

        // 5. Verify 7-day Noise Shield stats aggregation and retention pruning.
        const noiseShieldStore = createPostgresNoiseShieldStore(db);
        const stats = await noiseShieldStore.getNoiseShieldStats({
          project_id: projectId,
          window_days: 7
        });
        expect(stats.dropped_count).toBeGreaterThanOrEqual(1);
        expect(stats.demoted_count).toBeGreaterThanOrEqual(1);
        expect(stats.by_shield.some((item) => item.shield_key === "filter_bots_and_crawlers")).toBe(
          true
        );

        // Seed expired threshold event + 40-day-old stat row and confirm retention store prunes only expired data.
        const expiredEventId = randomUUID();
        await pool.query(
          `INSERT INTO noise_shield_threshold_events (
          event_id, project_id, shield_key, service_name, environment,
          bucket_key, session_key, resource_route, occurred_at, received_at, expires_at
        ) VALUES ($1, $2, 'smart_resource_filtering', 'web', 'production', 'expired-bucket', 'sess-1', '/', NOW() - interval '2 hours', NOW() - interval '2 hours', NOW() - interval '1 hour')`,
          [expiredEventId, projectId]
        );
        await pool.query(
          `INSERT INTO noise_shield_daily_stats (
          project_id, bucket_date, shield_key, outcome, event_count, last_sample_title, last_matched_at
        ) VALUES ($1, CURRENT_DATE - interval '40 days', 'filter_bots_and_crawlers', 'dropped', 9, 'Old bot', NOW() - interval '40 days')`,
          [projectId]
        );
        const retentionStore = createPostgresRetentionStore(db);
        const pruned = await retentionStore.pruneExpiredNoiseShieldData!({
          now: new Date().toISOString(),
          limit: 100
        });
        expect(pruned).toBeGreaterThanOrEqual(2);
        expect(
          (
            await pool.query(
              "SELECT event_id FROM noise_shield_threshold_events WHERE event_id = $1",
              [expiredEventId]
            )
          ).rows
        ).toHaveLength(0);
        // Fresh today stats remain intact after 30-day pruning.
        expect(
          (
            await pool.query(
              "SELECT count(*)::int AS remaining FROM noise_shield_daily_stats WHERE project_id = $1",
              [projectId]
            )
          ).rows[0]?.remaining
        ).toBeGreaterThanOrEqual(2);

        // 6. Verify countRecentDeliveredAlertEmails uses the partial index accurately.
        const recipient = `alerts-${projectId}@example.com`;
        const alertDeliveryStore = createPostgresAlertDeliveryStore(db);
        await pool.query(
          `INSERT INTO alert_email_digests (
          id, project_id, recipient, status, delivered_at
        ) VALUES
          ($1, $2, $3, 'delivered', NOW() - interval '2 hours'),
          ($4, $2, $3, 'delivered', NOW() - interval '30 minutes'),
          ($5, $2, $3, 'delivered', NOW() - interval '30 hours'),
          ($6, $2, $3, 'pending', NULL)`,
          [randomUUID(), projectId, recipient, randomUUID(), randomUUID(), randomUUID()]
        );
        const recentCount = await alertDeliveryStore.countRecentDeliveredAlertEmails!({
          project_id: projectId,
          recipient,
          since: new Date(Date.now() - 24 * 3600_000).toISOString()
        });
        expect(recentCount).toBe(2);
      } finally {
        await app.close();
        for (const name of [
          "normalize-events",
          "group-incident",
          "build-bundle",
          "evaluate-alerts"
        ] as const) {
          await queue.clearJobQueue(name);
        }
        await queue.close();
        await pool.query("DELETE FROM projects WHERE id = $1", [projectId]);
      }
    });
  }
);
