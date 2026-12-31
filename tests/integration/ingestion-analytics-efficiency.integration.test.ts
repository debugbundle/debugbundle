import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { AnalyticsEventEnvelope } from "../../packages/shared-types/src/index.js";
import {
  createPostgresAnalyticsRollupStore,
  createPostgresAvailabilityCheckStore,
  createPostgresRetentionStore,
  ingestionAnalyticsRetentionSchemaAvailable
} from "../../packages/storage/src/index.js";
import { enqueueAdmittedAnalyticsEventsBatch } from "../../packages/storage/src/analytics-ingestion-admission.js";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { pruneExpiredOperationalRecords } from "../../packages/storage/src/operational-retention.js";
import { createPostgresRawIngestionAdmissionStore } from "../../packages/storage/src/raw-ingestion-admission.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import { seedConsolidationProjects } from "../helpers/consolidation-projects.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration
} from "../helpers/integration-setup.js";

function makeAnalyticsEvent(
  eventId: string,
  sessionId: string,
  occurredAt: string,
  traceId: string | null = null
): AnalyticsEventEnvelope {
  return {
    schema_version: "2026-07-analytics-01",
    event_id: eventId,
    event_type: "analytics_event",
    occurred_at: occurredAt,
    sdk_name: "@debugbundle/sdk-browser",
    sdk_version: "1.0.0",
    service: { name: "web", runtime: "browser", framework: "react", environment: "production" },
    correlation: {
      session_id: sessionId,
      visitor_id_hash: null,
      user_id_hash: null,
      trace_id: traceId,
      deploy_id: null
    },
    payload: {
      kind: "page_view",
      privacy: { mode: "strict", consent_granted: false },
      route: { path: "/pricing", normalized_path: "/pricing", title: "Pricing" },
      dimensions: {
        auth_state: "anonymous",
        device_type: "desktop",
        browser_family: "Chrome",
        browser_major: 130,
        os_family: "macOS",
        os_major: 15,
        language: "en",
        locale: "en-US",
        viewport_bucket: "large",
        referrer_domain: null,
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        country_code: null,
        region_code: null
      },
      custom_dimensions: {}
    }
  };
}

runIntegration("ingestion and analytics efficiency integration", () => {
  const pool = createIntegrationPool();
  const db = createQueryable(pool);

  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });

  afterAll(async () => pool.end());

  it("verifies retention indexes, batched raw/analytics commits, rollup CTE enrichment, and tightened retention on Postgres", async () => {
    expect(await ingestionAnalyticsRetentionSchemaAvailable(db)).toBe(true);
    const f = await seedConsolidationProjects(pool, db);

    // 1. Batched raw admission commitBatch
    const rawStore = createPostgresRawIngestionAdmissionStore(db);
    const ev1 = randomUUID();
    const ev2 = randomUUID();
    const reserved = await rawStore.reserve(f.organizationId, [
      {
        event_class: "incident_signal",
        body_sha256: "a".repeat(64),
        job: {
          project_id: f.source,
          event_id: ev1,
          object_key: `raw-events/${f.source}/2026/12/30/10/${ev1}.json.gz`
        }
      },
      {
        event_class: "incident_signal",
        body_sha256: "b".repeat(64),
        job: {
          project_id: f.source,
          event_id: ev2,
          object_key: `raw-events/${f.source}/2026/12/30/10/${ev2}.json.gz`
        }
      }
    ]);
    const holds = reserved.decisions.flatMap((d) => (d.kind === "held" ? [d.admission] : []));
    expect(holds).toHaveLength(2);
    expect(await rawStore.commitBatch!(holds)).toEqual(["queued", "queued"]);
    expect(await rawStore.commitBatch!(holds)).toEqual(["already_queued", "already_queued"]);

    const counterRows = await pool.query<{ raw_ingested_events: number }>(
      "SELECT raw_ingested_events FROM project_usage_counters WHERE project_id = $1",
      [f.source]
    );
    expect(Number(counterRows.rows[0]?.raw_ingested_events)).toBe(2);

    // 2. Batched analytics admission commit
    const periodStart = "2026-12-01T00:00:00.000Z";
    await pool.query(
      `INSERT INTO analytics_usage_counters(organization_id, period_starts_at, analytics_events)
       VALUES($1, $2, 2) ON CONFLICT DO NOTHING`,
      [f.organizationId, periodStart]
    );
    const a1 = randomUUID();
    const a2 = randomUUID();
    await pool.query(
      `INSERT INTO analytics_usage_claims(organization_id, period_starts_at, claim_key, metric, ingestion_hold_until)
       VALUES
         ($1, $2, $3, 'analytics_events', now() + interval '5 minutes'),
         ($1, $2, $4, 'analytics_events', now() + interval '5 minutes')`,
      [f.organizationId, periodStart, `event:${a1}`, `event:${a2}`]
    );
    await enqueueAdmittedAnalyticsEventsBatch(db, [
      {
        scope: {
          organization_id: f.organizationId,
          period_starts_at: periodStart,
          claim_keys: [`event:${a1}`]
        },
        job: {
          project_id: f.source,
          event_id: a1,
          object_key: `analytics-events/${f.source}/2026/12/30/10/${a1}.json.gz`
        }
      },
      {
        scope: {
          organization_id: f.organizationId,
          period_starts_at: periodStart,
          claim_keys: [`event:${a2}`]
        },
        job: {
          project_id: f.source,
          event_id: a2,
          object_key: `analytics-events/${f.source}/2026/12/30/10/${a2}.json.gz`
        }
      }
    ]);
    const queuedAnalytics = await pool.query(
      "SELECT id FROM worker_jobs WHERE job_name='aggregate-analytics-events' AND project_id=$1",
      [f.source]
    );
    expect(queuedAnalytics.rows).toHaveLength(2);

    // 3. Single-CTE analytics_rollup_uniques insert + enrichment on real Postgres
    const rollupStore = createPostgresAnalyticsRollupStore(db);
    const r1 = randomUUID();
    const r2 = randomUUID();
    await expect(
      rollupStore.recordAnalyticsEvent({
        project_id: f.source,
        event: makeAnalyticsEvent(r1, "sess_batch_1", "2026-10-01T10:15:00.000Z", null)
      })
    ).resolves.toEqual({ recorded: true });
    // Second event in same session enriches trace_id_hash without double-counting unique session
    await expect(
      rollupStore.recordAnalyticsEvent({
        project_id: f.source,
        event: makeAnalyticsEvent(r2, "sess_batch_1", "2026-10-01T10:16:00.000Z", "trace_xyz")
      })
    ).resolves.toEqual({ recorded: true });

    const sessionRollup = await pool.query<{ sessions: number; total_pageviews: number }>(
      `SELECT sessions, total_pageviews FROM analytics_session_rollups
       WHERE project_id=$1 AND bucket_granularity='day'`,
      [f.source]
    );
    expect(Number(sessionRollup.rows[0]?.sessions)).toBe(1);
    expect(Number(sessionRollup.rows[0]?.total_pageviews)).toBe(2);

    // 4. Tightened analytics & operational retention + bounded availability purge
    // Mark ledger raw_deleted_at so the 30-day ledger pruning rule applies at now=2026-12-30
    await pool.query(
      "UPDATE analytics_ingestion_ledger SET raw_deleted_at = now() WHERE project_id = $1",
      [f.source]
    );
    // Insert an old committed usage claim (>60d) and an active hold (>60d) to verify holds stay intact
    await pool.query(
      `INSERT INTO analytics_usage_claims(organization_id, period_starts_at, claim_key, metric, ingestion_hold_until)
       VALUES
         ($1, '2026-09-01T00:00:00.000Z', 'event:old-committed', 'analytics_events', NULL),
         ($1, '2026-09-01T00:00:00.000Z', 'event:old-held', 'analytics_events', '2027-01-01T00:00:00.000Z')`,
      [f.organizationId]
    );

    const retentionStore = createPostgresRetentionStore(db);
    await retentionStore.pruneExpiredAnalyticsRollups({
      now: "2026-12-30T12:00:00.000Z",
      limit: 100
    });

    const remainingLedger = await pool.query(
      "SELECT event_id FROM analytics_ingestion_ledger WHERE project_id = $1",
      [f.source]
    );
    expect(remainingLedger.rows).toHaveLength(0);

    const remainingUniques = await pool.query(
      "SELECT rollup_kind FROM analytics_rollup_uniques WHERE project_id = $1",
      [f.source]
    );
    expect(remainingUniques.rows).toHaveLength(0);

    // Day rollup aggregate itself is STILL preserved (12-month aggregate window)!
    const preservedRollup = await pool.query(
      "SELECT sessions FROM analytics_session_rollups WHERE project_id = $1 AND bucket_granularity = 'day'",
      [f.source]
    );
    expect(preservedRollup.rows).toHaveLength(1);

    const remainingClaims = await pool.query<{ claim_key: string }>(
      "SELECT claim_key FROM analytics_usage_claims WHERE organization_id = $1 AND period_starts_at = '2026-09-01T00:00:00.000Z'",
      [f.organizationId]
    );
    expect(remainingClaims.rows).toEqual([{ claim_key: "event:old-held" }]);

    // Operational retention prunes settled raw_ingestion_admissions >30d and runs cleanly
    await pool.query(
      "UPDATE raw_ingestion_admissions SET expires_at = '2026-10-01T00:00:00.000Z' WHERE organization_id = $1",
      [f.organizationId]
    );
    await pruneExpiredOperationalRecords(db, { now: "2026-12-30T12:00:00.000Z", limit: 100 });
    const remainingAdmissions = await pool.query(
      "SELECT id FROM raw_ingestion_admissions WHERE organization_id = $1",
      [f.organizationId]
    );
    expect(remainingAdmissions.rows).toHaveLength(0);

    // Bounded availability purge executes cleanly using completed_at index
    // (safe on shared integration DBs where prior suites may leave expired rows).
    const availStore = createPostgresAvailabilityCheckStore(db);
    const purgedAvailability = await availStore.purgeExpiredResults({
      now: "2026-12-30T12:00:00.000Z"
    });
    expect(purgedAvailability).toBeGreaterThanOrEqual(0);
    expect(purgedAvailability).toBeLessThanOrEqual(1000);
  });

  it("prunes expired project_invites on consolidated legacy projects without tripping project_consolidated", async () => {
    const f = await seedConsolidationProjects(pool, db);
    const expiredSourceInviteId = randomUUID();
    const recentSourceInviteId = randomUUID();
    const expiredTargetInviteId = randomUUID();

    // Seed historical accepted invites on the source project before consolidation,
    // plus an expired invite on the active target project.
    await pool.query(
      `INSERT INTO project_invites(id, project_id, email, role, invited_by_user_id, invite_token_hash, accepted_at, expires_at, created_at)
       VALUES
         ($1::uuid, $2::uuid, 'old-source@example.test', 'member', $3::uuid, $4, '2026-06-01T00:00:00.000Z', '2026-06-08T00:00:00.000Z', '2026-05-31T00:00:00.000Z'),
         ($5::uuid, $2::uuid, 'recent-source@example.test', 'member', $3::uuid, $6, '2026-12-15T00:00:00.000Z', '2026-12-22T00:00:00.000Z', '2026-12-14T00:00:00.000Z'),
         ($7::uuid, $8::uuid, 'old-target@example.test', 'member', $3::uuid, $9, '2026-06-01T00:00:00.000Z', '2026-06-08T00:00:00.000Z', '2026-05-31T00:00:00.000Z')`,
      [
        expiredSourceInviteId,
        f.source,
        f.userId,
        `hash-${expiredSourceInviteId}`,
        recentSourceInviteId,
        `hash-${recentSourceInviteId}`,
        expiredTargetInviteId,
        f.target,
        `hash-${expiredTargetInviteId}`
      ]
    );

    await f.consolidate();

    // Operational retention must prune expired invites on both consolidated legacy and active
    // projects while keeping recent invites intact and preserving the consolidation guard.
    await pruneExpiredOperationalRecords(db, {
      now: "2026-12-31T12:00:00.000Z",
      limit: 200
    });

    const remaining = await pool.query<{ id: string }>(
      "SELECT id FROM project_invites WHERE id = ANY($1::uuid[]) ORDER BY id",
      [[expiredSourceInviteId, recentSourceInviteId, expiredTargetInviteId]]
    );
    expect(remaining.rows).toEqual([{ id: recentSourceInviteId }]);

    // Direct deletion against the consolidated legacy project remains blocked by the guard trigger.
    await expect(
      pool.query("DELETE FROM project_invites WHERE id = $1::uuid", [recentSourceInviteId])
    ).rejects.toThrow(/project_consolidated/u);
  });
});
