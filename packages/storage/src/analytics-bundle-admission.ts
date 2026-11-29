import {
  AnalyticsMonthlyAllowanceError,
  claimHostedAnalyticsUsage
} from "./analytics-usage-store.js";
import type { Queryable } from "./types.js";
import type { AnalyticsBundleGenerationRecord } from "./analytics-bundle-generation-store.js";
import { createWorkerJobStore } from "./worker-job-store.js";

export async function chargeNewAnalyticsBundle(
  tx: Queryable,
  organizationId: string,
  projectId: string,
  fingerprint: string
): Promise<void> {
  const { claim, window } = await claimHostedAnalyticsUsage(tx, {
    organization_id: organizationId,
    claims: [
      {
        claim_key: `bundle:${projectId}:${fingerprint}`,
        metric: "analytics_bundle_generations"
      }
    ]
  });
  if (!claim.allowed) throw new AnalyticsMonthlyAllowanceError(window);
}

export async function enqueueAnalyticsBundleGeneration(
  tx: Queryable,
  record: AnalyticsBundleGenerationRecord
): Promise<void> {
  await createWorkerJobStore(tx).enqueue(
    "build-analytics-bundle",
    {
      ...(record.initiating_authority === undefined
        ? {}
        : { initiating_authority: record.initiating_authority }),
      project_id: record.project_id,
      generation_id: record.generation_id,
      requested_at: new Date(record.updated_at).toISOString(),
      trigger: "manual"
    },
    { dedupeKey: record.updated_at }
  );
}
