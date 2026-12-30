import { createPostgresAnalyticsUsageStore } from "./analytics-usage-store.js";
import type { AggregateAnalyticsEventsJob } from "./analytics-ingestion-jobs.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";
import { createWorkerJobStore } from "./worker-job-store.js";

export interface AnalyticsIngestionAdmissionScope {
  organization_id: string;
  period_starts_at: string;
  claim_keys: string[];
}

export async function enqueueAdmittedAnalyticsEvent(
  db: Queryable,
  scope: AnalyticsIngestionAdmissionScope,
  job: AggregateAnalyticsEventsJob
): Promise<void> {
  await runInTransaction(db, async (tx) => {
    // Match the order used by claims, compensation and project deletion.
    await tx.query("SELECT id FROM organizations WHERE id=$1 FOR NO KEY UPDATE", [
      scope.organization_id
    ]);
    await tx.query(
      `SELECT organization_id FROM analytics_usage_counters
        WHERE organization_id=$1 AND period_starts_at=$2 FOR UPDATE`,
      [scope.organization_id, scope.period_starts_at]
    );
    const origin = await tx.query<{ id: string }>(
      "SELECT id FROM projects WHERE id=$1 AND organization_id=$2 FOR KEY SHARE",
      [job.project_id, scope.organization_id]
    );
    if (origin.rows[0] === undefined) throw new Error("analytics_admission_origin_unavailable");
    await tx.query(
      `UPDATE analytics_usage_claims SET ingestion_hold_until=NULL
        WHERE organization_id=$1 AND period_starts_at=$2 AND claim_key=ANY($3::text[])
          AND ingestion_hold_until>clock_timestamp()`,
      [scope.organization_id, scope.period_starts_at, scope.claim_keys]
    );
    const verified = await tx.query<{ claim_key: string }>(
      `SELECT DISTINCT claim_key FROM analytics_usage_claims
        WHERE organization_id=$1 AND claim_key=ANY($2::text[]) AND ingestion_hold_until IS NULL`,
      [scope.organization_id, scope.claim_keys]
    );
    if (verified.rows.length !== scope.claim_keys.length)
      throw new Error("analytics_admission_claim_expired");
    await createWorkerJobStore(tx).enqueue("aggregate-analytics-events", job);
  });
}

export async function enqueueAdmittedAnalyticsEventsBatch(
  db: Queryable,
  items: ReadonlyArray<{
    scope: AnalyticsIngestionAdmissionScope;
    job: AggregateAnalyticsEventsJob;
  }>
): Promise<void> {
  if (items.length === 0) return;
  if (items.length === 1) {
    await enqueueAdmittedAnalyticsEvent(db, items[0]!.scope, items[0]!.job);
    return;
  }

  const byWindow = new Map<
    string,
    {
      organization_id: string;
      period_starts_at: string;
      entries: Array<{ scope: AnalyticsIngestionAdmissionScope; job: AggregateAnalyticsEventsJob }>;
    }
  >();
  for (const item of items) {
    const key = `${item.scope.organization_id}\0${item.scope.period_starts_at}`;
    const group = byWindow.get(key) ?? {
      organization_id: item.scope.organization_id,
      period_starts_at: item.scope.period_starts_at,
      entries: []
    };
    group.entries.push(item);
    byWindow.set(key, group);
  }

  for (const group of byWindow.values()) {
    await runInTransaction(db, async (tx) => {
      // Match the exact lock ordering used by claims, compensation and project deletion.
      await tx.query("SELECT id FROM organizations WHERE id=$1 FOR NO KEY UPDATE", [
        group.organization_id
      ]);
      await tx.query(
        `SELECT organization_id FROM analytics_usage_counters
          WHERE organization_id=$1 AND period_starts_at=$2 FOR UPDATE`,
        [group.organization_id, group.period_starts_at]
      );
      const uniqueProjectIds = [...new Set(group.entries.map(({ job }) => job.project_id))];
      const origins = await tx.query<{ id: string }>(
        `SELECT id::text AS id FROM projects
          WHERE id = ANY($1::uuid[]) AND organization_id = $2
          ORDER BY id FOR KEY SHARE`,
        [uniqueProjectIds, group.organization_id]
      );
      if (origins.rows.length !== uniqueProjectIds.length) {
        throw new Error("analytics_admission_origin_unavailable");
      }

      const uniqueClaimKeys = [...new Set(group.entries.flatMap(({ scope }) => scope.claim_keys))];
      await tx.query(
        `UPDATE analytics_usage_claims SET ingestion_hold_until=NULL
          WHERE organization_id=$1 AND period_starts_at=$2 AND claim_key=ANY($3::text[])
            AND ingestion_hold_until>clock_timestamp()`,
        [group.organization_id, group.period_starts_at, uniqueClaimKeys]
      );
      const verified = await tx.query<{ claim_key: string }>(
        `SELECT DISTINCT claim_key FROM analytics_usage_claims
          WHERE organization_id=$1 AND claim_key=ANY($2::text[]) AND ingestion_hold_until IS NULL`,
        [group.organization_id, uniqueClaimKeys]
      );
      if (verified.rows.length !== uniqueClaimKeys.length) {
        throw new Error("analytics_admission_claim_expired");
      }
      const jobStore = createWorkerJobStore(tx);
      if (jobStore.enqueueBatch !== undefined) {
        await jobStore.enqueueBatch(
          group.entries.map(({ job }) => ({ name: "aggregate-analytics-events", input: job }))
        );
      } else {
        for (const { job } of group.entries) {
          await jobStore.enqueue("aggregate-analytics-events", job);
        }
      }
    });
  }
}

export async function expireUnfinishedAnalyticsIngestionClaims(db: Queryable): Promise<void> {
  const candidates = await db.query<{
    organization_id: string;
    period_starts_at: string;
    claim_keys: string[];
  }>(
    `SELECT organization_id,period_starts_at::text,array_agg(claim_key) AS claim_keys
      FROM (SELECT organization_id,period_starts_at,claim_key FROM analytics_usage_claims
        WHERE ingestion_hold_until<=clock_timestamp() ORDER BY ingestion_hold_until LIMIT 100) due
      GROUP BY organization_id,period_starts_at`,
    []
  );
  const store = createPostgresAnalyticsUsageStore(db);
  for (const candidate of candidates.rows) {
    await store.releaseAnalyticsUsageForOrganization({
      ...candidate,
      analytics_events: 0,
      analytics_sessions: 0,
      analytics_journey_samples: 0,
      analytics_bundle_generations: 0,
      only_held_ingestion: true,
      only_expired_ingestion: true
    });
  }
}
