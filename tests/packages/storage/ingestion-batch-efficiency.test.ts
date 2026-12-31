import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createEventEnvelope,
  type AnalyticsEventEnvelope,
  type EventEnvelope
} from "../../../packages/shared-types/src/index.js";
import {
  createIngestionPersistenceService,
  createPostgresAnalyticsRollupStore,
  createPostgresAvailabilityCheckStore,
  ingestionAnalyticsRetentionSchemaAvailable,
  type Queryable
} from "../../../packages/storage/src/index.js";
import { enqueueAdmittedAnalyticsEventsBatch } from "../../../packages/storage/src/analytics-ingestion-admission.js";
import { pruneExpiredOperationalRecords } from "../../../packages/storage/src/operational-retention.js";
import {
  createPostgresRawIngestionAdmissionStore,
  readRawIngestionUsage,
  type RawIngestionHold
} from "../../../packages/storage/src/raw-ingestion-admission.js";

function createTransactionalDb(queryImpl: Queryable["query"]): Queryable {
  return {
    query: queryImpl,
    async transaction<Result>(callback: (tx: Queryable) => Promise<Result>): Promise<Result> {
      return callback({ query: queryImpl });
    }
  };
}

function createSampleAnalyticsEvent(eventId: string, sessionId = "sess_1"): AnalyticsEventEnvelope {
  return {
    schema_version: "2026-07-analytics-01",
    event_id: eventId,
    event_type: "analytics_event",
    occurred_at: "2026-12-30T10:00:00.000Z",
    sdk_name: "@debugbundle/sdk-browser",
    sdk_version: "1.0.0",
    service: { name: "web", runtime: "browser", framework: "react", environment: "production" },
    correlation: {
      session_id: sessionId,
      visitor_id_hash: null,
      user_id_hash: null,
      trace_id: null,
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

function createSampleDebugEvent(eventId: string): EventEnvelope {
  return createEventEnvelope({
    event_id: eventId,
    event_type: "log_event",
    occurred_at: "2026-12-30T10:00:00.000Z",
    sdk_name: "@debugbundle/sdk-node",
    sdk_version: "1.0.0",
    service: { name: "api", runtime: "node", framework: "fastify", environment: "production" },
    payload: {
      level: "error",
      message: "Boom",
      attributes: {}
    }
  });
}

describe("raw ingestion usage fast-path and batched admission commit", () => {
  it("uses org_usage_counters directly without joining incident_events when seeded", async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ raw_ingested_events: "42" }] });
    const count = await readRawIngestionUsage(
      { query },
      "11111111-1111-4111-8111-111111111111",
      { starts_at: "2026-12-01T00:00:00.000Z", ends_at: "2027-01-01T00:00:00.000Z" },
      "solo"
    );
    expect(count).toBe(42);
    expect(query).toHaveBeenCalledTimes(1);
    expect(String(query.mock.calls[0]?.[0])).toContain("FROM org_usage_counters");
  });

  it("falls back to incident_events count only when org_usage_counters has no row yet", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ count: 7 }] });
    const count = await readRawIngestionUsage(
      { query },
      "11111111-1111-4111-8111-111111111111",
      { starts_at: "2026-12-01T00:00:00.000Z", ends_at: "2027-01-01T00:00:00.000Z" },
      "solo"
    );
    expect(count).toBe(7);
    expect(query).toHaveBeenCalledTimes(2);
    expect(String(query.mock.calls[1]?.[0])).toContain("FROM incident_events");
  });

  it("commits multiple held raw admissions in a single transaction with bulk enqueue and counter upsert", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const projectId = "22222222-2222-4222-8222-222222222222";
    const hold1: RawIngestionHold = {
      id: "33333333-3333-4333-8333-333333333331",
      organization_id: orgId,
      body_sha256: "a".repeat(64),
      job: {
        project_id: projectId,
        event_id: "44444444-4444-4444-8444-444444444441",
        object_key: `raw-events/${projectId}/2026/12/30/10/e1.json.gz`
      }
    };
    const hold2: RawIngestionHold = {
      id: "33333333-3333-4333-8333-333333333332",
      organization_id: orgId,
      body_sha256: "b".repeat(64),
      job: {
        project_id: projectId,
        event_id: "44444444-4444-4444-8444-444444444442",
        object_key: `raw-events/${projectId}/2026/12/30/10/e2.json.gz`
      }
    };
    const hold3: RawIngestionHold = {
      id: "33333333-3333-4333-8333-333333333333",
      organization_id: orgId,
      body_sha256: "c".repeat(64),
      job: {
        project_id: projectId,
        event_id: "44444444-4444-4444-8444-444444444443",
        object_key: `raw-events/${projectId}/2026/12/30/10/e3.json.gz`
      }
    };

    let txCount = 0;
    const query = vi.fn(async (sqlText: string, _params?: unknown[]) => {
      void _params;
      if (sqlText.includes("FROM raw_ingestion_admissions")) {
        return {
          rows: [
            {
              id: hold1.id,
              state: "held",
              job: hold1.job,
              period_starts_at: "2026-12-01T00:00:00.000Z"
            },
            {
              id: hold2.id,
              state: "held",
              job: hold2.job,
              period_starts_at: "2026-12-01T00:00:00.000Z"
            },
            {
              id: hold3.id,
              state: "queued",
              job: null,
              period_starts_at: "2026-12-01T00:00:00.000Z"
            }
          ]
        };
      }
      if (sqlText.includes("FROM projects")) {
        return { rows: [{ id: projectId }] };
      }
      return { rows: [] };
    });

    const db: Queryable = {
      query: query as Queryable["query"],
      async transaction<Result>(callback: (tx: Queryable) => Promise<Result>): Promise<Result> {
        txCount += 1;
        return callback({ query: query as Queryable["query"] });
      }
    };

    const store = createPostgresRawIngestionAdmissionStore(db);
    const outcomes = await store.commitBatch!([hold1, hold2, hold3]);
    expect(outcomes).toEqual(["queued", "queued", "already_queued"]);
    expect(txCount).toBe(1);

    const workerInserts = query.mock.calls.filter(([sql]) =>
      String(sql).includes("INSERT INTO worker_jobs")
    );
    expect(workerInserts).toHaveLength(1);
    expect(String(workerInserts[0]?.[0])).toContain("FROM unnest");

    const counterUpserts = query.mock.calls.filter(([sql]) =>
      String(sql).includes("INSERT INTO project_usage_counters")
    );
    expect(counterUpserts).toHaveLength(1);
    expect(counterUpserts[0]?.[1]?.[2]).toEqual([2]);
  });
});

describe("analytics batched admission commit and persistence", () => {
  it("commits multiple admitted analytics events in one transaction with one enqueueBatch", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const projectId = "22222222-2222-4222-8222-222222222222";
    const period = "2026-12-01T00:00:00.000Z";
    let txCount = 0;

    const query = vi.fn(async (sqlText: string) => {
      if (sqlText.includes("FROM projects")) return { rows: [{ id: projectId }] };
      if (sqlText.includes("SELECT DISTINCT claim_key FROM analytics_usage_claims")) {
        return { rows: [{ claim_key: "event:e1" }, { claim_key: "event:e2" }] };
      }
      return { rows: [] };
    });

    const db: Queryable = {
      query: query as Queryable["query"],
      async transaction<Result>(callback: (tx: Queryable) => Promise<Result>): Promise<Result> {
        txCount += 1;
        return callback({ query: query as Queryable["query"] });
      }
    };

    await enqueueAdmittedAnalyticsEventsBatch(db, [
      {
        scope: { organization_id: orgId, period_starts_at: period, claim_keys: ["event:e1"] },
        job: {
          project_id: projectId,
          event_id: "44444444-4444-4444-8444-444444444441",
          object_key: "k1"
        }
      },
      {
        scope: { organization_id: orgId, period_starts_at: period, claim_keys: ["event:e2"] },
        job: {
          project_id: projectId,
          event_id: "44444444-4444-4444-8444-444444444442",
          object_key: "k2"
        }
      }
    ]);

    expect(txCount).toBe(1);
    const workerInserts = query.mock.calls.filter(([sql]) =>
      String(sql).includes("INSERT INTO worker_jobs")
    );
    expect(workerInserts).toHaveLength(1);
    expect(String(workerInserts[0]?.[0])).toContain("FROM unnest");
  });

  it("uploads analytics events and raw holds in parallel and commits via batch helpers", async () => {
    const projectId = "22222222-2222-4222-8222-222222222222";
    const orgId = "11111111-1111-4111-8111-111111111111";
    const putObject = vi.fn().mockResolvedValue(undefined);
    const enqueueBatch = vi.fn().mockResolvedValue(["j1", "j2"]);
    const commitBatch = vi.fn().mockResolvedValue(["queued", "queued"]);
    const mayWrite = vi.fn().mockResolvedValue(true);

    const service = createIngestionPersistenceService({
      objectStore: { putObject },
      queue: { enqueue: vi.fn() },
      workerJobStore: { enqueue: vi.fn(), enqueueBatch },
      rawAdmission: {
        reserve: vi.fn(),
        mayWrite,
        isQueued: vi.fn().mockResolvedValue(false),
        commit: vi.fn(),
        commitBatch,
        release: vi.fn(),
        claimDue: vi.fn()
      }
    });

    const analyticsEvents = [
      createSampleAnalyticsEvent("44444444-4444-4444-8444-444444444441", "s1"),
      createSampleAnalyticsEvent("44444444-4444-4444-8444-444444444442", "s2")
    ];
    const analyticsResults = await service.persistAnalyticsAndEnqueueBatch!(
      analyticsEvents.map((event) => ({ event, projectId }))
    );
    expect(analyticsResults).toHaveLength(2);
    expect(putObject).toHaveBeenCalledTimes(2);
    expect(enqueueBatch).toHaveBeenCalledTimes(1);

    const raw1 = await service.rawAdmission!.prepare(
      createSampleDebugEvent("55555555-5555-4555-8555-555555555551"),
      projectId
    );
    const raw2 = await service.rawAdmission!.prepare(
      createSampleDebugEvent("55555555-5555-4555-8555-555555555552"),
      projectId
    );
    const hold1: RawIngestionHold = {
      id: "66666666-6666-4666-8666-666666666661",
      organization_id: orgId,
      job: raw1.job,
      body_sha256: createHash("sha256").update(raw1.body).digest("hex")
    };
    const hold2: RawIngestionHold = {
      id: "66666666-6666-4666-8666-666666666662",
      organization_id: orgId,
      job: raw2.job,
      body_sha256: createHash("sha256").update(raw2.body).digest("hex")
    };
    const charged = await service.rawAdmission!.persistBatch!([
      { prepared: raw1, hold: hold1 },
      { prepared: raw2, hold: hold2 }
    ]);
    expect(charged).toEqual([true, true]);
    expect(commitBatch).toHaveBeenCalledTimes(1);
  });

  it("handles commitBatch empty, single-item, duplicate, missing, and deleted-origin release edges", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const validProject = "22222222-2222-4222-8222-222222222222";
    const deletedProject = "22222222-2222-4222-8222-222222222223";
    const holdValid: RawIngestionHold = {
      id: "33333333-3333-4333-8333-333333333341",
      organization_id: orgId,
      body_sha256: "a".repeat(64),
      job: {
        project_id: validProject,
        event_id: "44444444-4444-4444-8444-444444444441",
        object_key: "k1"
      }
    };
    const holdMissing: RawIngestionHold = {
      id: "33333333-3333-4333-8333-333333333342",
      organization_id: orgId,
      body_sha256: "b".repeat(64),
      job: {
        project_id: validProject,
        event_id: "44444444-4444-4444-8444-444444444442",
        object_key: "k2"
      }
    };
    const holdDeletedOrigin: RawIngestionHold = {
      id: "33333333-3333-4333-8333-333333333343",
      organization_id: orgId,
      body_sha256: "c".repeat(64),
      job: {
        project_id: deletedProject,
        event_id: "44444444-4444-4444-8444-444444444443",
        object_key: "k3"
      }
    };

    const query = vi.fn(async (sqlText: string) => {
      if (sqlText.includes("FROM raw_ingestion_admissions")) {
        return {
          rows: [
            {
              id: holdValid.id,
              state: "held",
              job: holdValid.job,
              period_starts_at: "2026-12-01T00:00:00.000Z"
            },
            {
              id: holdDeletedOrigin.id,
              state: "held",
              job: holdDeletedOrigin.job,
              period_starts_at: "2026-12-01T00:00:00.000Z"
            }
          ]
        };
      }
      if (sqlText.includes("FROM projects")) return { rows: [{ id: validProject }] };
      if (sqlText.includes("DELETE FROM raw_ingestion_admissions")) {
        return { rows: [{ period_starts_at: "2026-12-01T00:00:00.000Z" }] };
      }
      return { rows: [] };
    });

    const store = createPostgresRawIngestionAdmissionStore(
      createTransactionalDb(query as Queryable["query"])
    );
    await expect(store.commitBatch!([])).resolves.toEqual([]);
    await expect(
      store.commitBatch!([holdValid, holdValid, holdMissing, holdDeletedOrigin])
    ).resolves.toEqual(["queued", "already_queued", "released", "released"]);
  });

  it("handles analytics admission batch edge cases (empty, single, origin unavailable, claim expired)", async () => {
    const orgId = "11111111-1111-4111-8111-111111111111";
    const projectId = "22222222-2222-4222-8222-222222222222";
    const entry1 = {
      scope: {
        organization_id: orgId,
        period_starts_at: "2026-12-01T00:00:00.000Z",
        claim_keys: ["event:1"]
      },
      job: {
        project_id: projectId,
        event_id: "44444444-4444-4444-8444-444444444441",
        object_key: "k1"
      }
    };
    const entry2 = {
      scope: {
        organization_id: orgId,
        period_starts_at: "2026-12-01T00:00:00.000Z",
        claim_keys: ["event:2"]
      },
      job: {
        project_id: projectId,
        event_id: "44444444-4444-4444-8444-444444444442",
        object_key: "k2"
      }
    };

    const noopQuery = vi.fn().mockResolvedValue({ rows: [] });
    await expect(
      enqueueAdmittedAnalyticsEventsBatch({ query: noopQuery }, [])
    ).resolves.toBeUndefined();
    expect(noopQuery).not.toHaveBeenCalled();

    const originMissingDb = createTransactionalDb(
      vi.fn(async () => ({ rows: [] })) as Queryable["query"]
    );
    await expect(
      enqueueAdmittedAnalyticsEventsBatch(originMissingDb, [entry1, entry2])
    ).rejects.toThrow("analytics_admission_origin_unavailable");

    const claimExpiredDb = createTransactionalDb(
      vi.fn(async (sqlText: string) => {
        if (sqlText.includes("FROM projects")) return { rows: [{ id: projectId }] };
        return { rows: [] };
      }) as Queryable["query"]
    );
    await expect(
      enqueueAdmittedAnalyticsEventsBatch(claimExpiredDb, [entry1, entry2])
    ).rejects.toThrow("analytics_admission_claim_expired");
  });

  it("covers ingestion persistence batch edge cases (empty, single, body mismatch, mayWrite, unmetered, scoped analytics)", async () => {
    const projectId = "22222222-2222-4222-8222-222222222222";
    const orgId = "11111111-1111-4111-8111-111111111111";
    const putObject = vi.fn().mockResolvedValue(undefined);
    const queueEnqueue = vi.fn().mockResolvedValue(undefined);
    const mayWrite = vi.fn().mockResolvedValue(true);
    const isQueued = vi.fn().mockResolvedValue(false);
    const commitBatch = vi.fn().mockResolvedValue(["queued", "already_queued"]);
    const analyticsDbQuery = vi.fn(async (sqlText: string) => {
      if (sqlText.includes("FROM projects")) return { rows: [{ id: projectId }] };
      if (sqlText.includes("SELECT DISTINCT claim_key FROM analytics_usage_claims")) {
        return { rows: [{ claim_key: "event:1" }, { claim_key: "event:2" }] };
      }
      return { rows: [] };
    });

    const service = createIngestionPersistenceService({
      objectStore: { putObject },
      queue: { enqueue: queueEnqueue },
      analyticsAdmissionDb: createTransactionalDb(analyticsDbQuery as Queryable["query"]),
      rawAdmission: {
        reserve: vi.fn(),
        mayWrite,
        isQueued,
        commit: vi.fn().mockResolvedValue("queued"),
        commitBatch,
        release: vi.fn(),
        claimDue: vi.fn()
      }
    });

    // Empty and single analytics batch
    await expect(service.persistAnalyticsAndEnqueueBatch!([])).resolves.toEqual([]);
    const a1 = createSampleAnalyticsEvent("44444444-4444-4444-8444-444444444451", "s1");
    const a2 = createSampleAnalyticsEvent("44444444-4444-4444-8444-444444444452", "s2");
    await expect(
      service.persistAnalyticsAndEnqueueBatch!([{ event: a1, projectId }])
    ).resolves.toHaveLength(1);
    // Scoped + unscoped mixed batch
    await expect(
      service.persistAnalyticsAndEnqueueBatch!([
        {
          event: a1,
          projectId,
          scope: {
            organization_id: orgId,
            period_starts_at: "2026-12-01T00:00:00.000Z",
            claim_keys: ["event:1"]
          }
        },
        {
          event: a2,
          projectId,
          scope: {
            organization_id: orgId,
            period_starts_at: "2026-12-01T00:00:00.000Z",
            claim_keys: ["event:2"]
          }
        }
      ])
    ).resolves.toHaveLength(2);

    // Raw batch edge cases
    await expect(service.rawAdmission!.persistBatch!([])).resolves.toEqual([]);
    const raw1 = await service.rawAdmission!.prepare(
      createSampleDebugEvent("55555555-5555-4555-8555-555555555561"),
      projectId
    );
    const raw2 = await service.rawAdmission!.prepare(
      createSampleDebugEvent("55555555-5555-4555-8555-555555555562"),
      projectId
    );
    // Unmetered batch falls back to queue.enqueue when workerJobStore is absent
    await expect(
      service.rawAdmission!.persistBatch!([{ prepared: raw1 }, { prepared: raw2 }])
    ).resolves.toEqual([false, false]);
    expect(queueEnqueue).toHaveBeenCalled();

    // Body mismatch throws
    const badHold: RawIngestionHold = {
      id: "66666666-6666-4666-8666-666666666671",
      organization_id: orgId,
      job: raw1.job,
      body_sha256: "f".repeat(64)
    };
    const goodHold: RawIngestionHold = {
      id: "66666666-6666-4666-8666-666666666672",
      organization_id: orgId,
      job: raw2.job,
      body_sha256: createHash("sha256").update(raw2.body).digest("hex")
    };
    await expect(
      service.rawAdmission!.persistBatch!([
        { prepared: raw1, hold: badHold },
        { prepared: raw2, hold: goodHold }
      ])
    ).rejects.toThrow("raw_admission_body_mismatch");

    // mayWrite=false + isQueued=true short-circuits cleanly
    const hold1: RawIngestionHold = {
      id: "66666666-6666-4666-8666-666666666673",
      organization_id: orgId,
      job: raw1.job,
      body_sha256: createHash("sha256").update(raw1.body).digest("hex")
    };
    mayWrite.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    isQueued.mockResolvedValueOnce(true);
    commitBatch.mockResolvedValueOnce(["queued"]);
    await expect(
      service.rawAdmission!.persistBatch!([
        { prepared: raw1, hold: hold1 },
        { prepared: raw2, hold: goodHold }
      ])
    ).resolves.toEqual([false, true]);

    // mayWrite=false + isQueued=false rejects with pending reconciliation
    mayWrite.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    isQueued.mockResolvedValueOnce(false);
    await expect(
      service.rawAdmission!.persistBatch!([
        { prepared: raw1, hold: hold1 },
        { prepared: raw2, hold: goodHold }
      ])
    ).rejects.toThrow("raw_admission_pending_reconciliation");

    // outcome === "released" throws raw_admission_released
    mayWrite.mockResolvedValue(true);
    commitBatch.mockResolvedValueOnce(["queued", "released"]);
    await expect(
      service.rawAdmission!.persistBatch!([
        { prepared: raw1, hold: hold1 },
        { prepared: raw2, hold: goodHold }
      ])
    ).rejects.toThrow("raw_admission_released");
  });
});

describe("analytics rollup single-query unique-subject batching", () => {
  it("issues exactly one analytics_rollup_uniques CTE query per event across hour and day buckets", async () => {
    const query = vi.fn(async (sqlText: string, _params?: unknown[]) => {
      void _params;
      if (sqlText.startsWith("SELECT pg_advisory_xact_lock")) return { rows: [] };
      if (sqlText.includes("INSERT INTO analytics_ingestion_ledger")) {
        return { rows: [{ event_id: "44444444-4444-4444-8444-444444444441" }] };
      }
      if (sqlText.includes("INSERT INTO analytics_rollup_uniques")) {
        return {
          rows: Array.from({ length: 6 }, (_, i) => ({
            ord: i + 1,
            inserted: true,
            correlation_enriched: false
          }))
        };
      }
      if (sqlText.includes("INSERT INTO analytics_incident_session_links")) {
        return { rows: [{ linked_sessions: "0" }] };
      }
      return { rows: [] };
    });

    const store = createPostgresAnalyticsRollupStore(
      createTransactionalDb(query as Queryable["query"])
    );
    await store.recordAnalyticsEvent({
      project_id: "22222222-2222-4222-8222-222222222222",
      event: createSampleAnalyticsEvent("44444444-4444-4444-8444-444444444441")
    });

    const uniqueQueries = query.mock.calls.filter(
      ([sql]) =>
        String(sql).includes("INSERT INTO analytics_rollup_uniques") &&
        !String(sql).includes("incident_route_session")
    );
    expect(uniqueQueries).toHaveLength(1);
    // 3 unique kinds (session, visitor, route_session) x 2 granularities (hour, day) = 6 entries in 1 CTE.
    expect(uniqueQueries[0]?.[1]?.[6]).toHaveLength(6);
  });
});

describe("operational, availability, and index readiness retention hardening", () => {
  it("prunes settled raw_ingestion_admissions and ephemeral account_metric_events in bounded batches", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await pruneExpiredOperationalRecords(
      { query },
      { now: "2026-12-30T12:00:00.000Z", limit: 250 }
    );
    const sqls = query.mock.calls.map(([sql]) => String(sql));
    const rawAdmissionSql = sqls.find((sql) =>
      sql.includes("DELETE FROM raw_ingestion_admissions")
    );
    expect(rawAdmissionSql).toContain("state = 'queued'");
    expect(rawAdmissionSql).toContain("interval '30 days'");

    const accountMetricSql = sqls.find((sql) => sql.includes("DELETE FROM account_metric_events"));
    expect(accountMetricSql).toContain("interval '45 days'");
    expect(accountMetricSql).toContain("'backfill_retained_rows'");
    expect(accountMetricSql).toContain("'account_created'");

    const alertDigestSql = sqls.find((sql) => sql.includes("DELETE FROM alert_email_digests"));
    expect(alertDigestSql).toContain("status IN ('delivered', 'failed')");
    expect(alertDigestSql).toContain("interval '30 days'");

    const githubDispatchSql = sqls.find((sql) =>
      sql.includes("DELETE FROM github_dispatch_deliveries")
    );
    expect(githubDispatchSql).toContain("status IN ('delivered', 'failed', 'skipped')");
    expect(githubDispatchSql).toContain("interval '30 days'");

    const sessionsSql = sqls.find((sql) => sql.includes("DELETE FROM sessions"));
    expect(sessionsSql).toContain("LEAST(expires_at, COALESCE(revoked_at, expires_at))");
    expect(sessionsSql).toContain("interval '30 days'");

    const deletionChallengesSql = sqls.find((sql) =>
      sql.includes("DELETE FROM account_deletion_challenges")
    );
    expect(deletionChallengesSql).toContain("interval '1 day'");

    const maintenanceDelegationsSql = sqls.find((sql) =>
      sql.includes("DELETE FROM availability_maintenance_operator_delegations")
    );
    expect(maintenanceDelegationsSql).toContain("interval '30 days'");

    const projectInvitesSql = sqls.find((sql) => sql.includes("DELETE FROM project_invites"));
    expect(projectInvitesSql).toContain("COALESCE(accepted_at, canceled_at, expires_at)");
    expect(projectInvitesSql).toContain("interval '90 days'");
    expect(projectInvitesSql).toContain("project_merge_participants");

    for (const usageTable of [
      "alert_delivery_usage",
      "webhook_delivery_usage",
      "bundle_request_usage",
      "probe_activation_usage"
    ]) {
      const usageSql = sqls.find((sql) => sql.includes(`DELETE FROM ${usageTable}`));
      expect(usageSql, usageTable).toContain("accounted_at < $1::timestamptz - interval '90 days'");
    }
  });

  it("scopes transaction-local deletion origins when pruning expired invites on consolidated projects", async () => {
    const consolidatedProjectId = "00000000-0000-4000-8000-000000000099";
    const query = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM project_invites pi") && sql.includes("JOIN project_legacy_bindings")) {
        return { rows: [{ project_id: consolidatedProjectId }] };
      }
      if (sql.includes("DELETE FROM project_invites")) {
        return { rows: [{ deleted: 1 }] };
      }
      return { rows: [] };
    });

    const maxDeleted = await pruneExpiredOperationalRecords(
      { query },
      { now: "2026-12-31T12:00:00.000Z", limit: 100 }
    );
    expect(maxDeleted).toBe(1);

    const setConfigCalls = query.mock.calls.filter(([sql]) =>
      String(sql).includes("debugbundle.project_deletion_origins")
    );
    expect(setConfigCalls).toHaveLength(2);
    expect(setConfigCalls[0]?.[1]).toEqual([[consolidatedProjectId]]);
    expect(setConfigCalls[1]?.[1]).toEqual([]);
  });

  it("bounds availability_check_results purge to 1000 rows ordered by completed_at", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ count: "1000" }] });
    const store = createPostgresAvailabilityCheckStore({ query });
    await expect(store.purgeExpiredResults({ now: "2026-12-30T12:00:00.000Z" })).resolves.toBe(
      1000
    );
    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toContain("ORDER BY completed_at ASC");
    expect(sql).toContain("LIMIT 1000");
  });

  it("checks all 5 retention indexes for schema readiness", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ ready: true }] })
      .mockResolvedValueOnce({ rows: [{ ready: false }] });
    await expect(ingestionAnalyticsRetentionSchemaAvailable({ query })).resolves.toBe(true);
    await expect(ingestionAnalyticsRetentionSchemaAvailable({ query })).resolves.toBe(false);
    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toContain("availability_check_results_completed_at_idx");
    expect(sql).toContain("account_metric_events_occurred_at_idx");
    expect(sql).toContain("raw_ingestion_admissions_queued_expiry_idx");
    expect(sql).toContain("analytics_ingestion_ledger_prune_idx");
    expect(sql).toContain("analytics_rollup_uniques_prune_idx");
  });
});
