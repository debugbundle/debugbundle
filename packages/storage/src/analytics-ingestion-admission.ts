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
