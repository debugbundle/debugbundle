import {
  createPostgresAnalyticsFlowStore,
  type AnalyticsFlowStore
} from "./analytics-flow-store.js";
import {
  AnalyticsMonthlyAllowanceError,
  claimHostedAnalyticsUsage,
  type AnalyticsAllowanceIdempotencyClaim
} from "./analytics-usage-store.js";
import { createSavepointQueryable } from "./savepoint-queryable.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

export type AnalyticsFlowAdmission = <Result>(
  organizationId: string,
  claims: AnalyticsAllowanceIdempotencyClaim[],
  run: (store: AnalyticsFlowStore) => Promise<Result>
) => Promise<Result>;

export function createAnalyticsFlowAdmission(db: Queryable): AnalyticsFlowAdmission {
  return (organizationId, claims, run) =>
    runInTransaction(db, async (tx) => {
      await tx.query("SELECT id FROM organizations WHERE id=$1 FOR NO KEY UPDATE", [
        organizationId
      ]);
      const { claim, window } = await claimHostedAnalyticsUsage(tx, {
        organization_id: organizationId,
        claims
      });
      if (!claim.allowed) throw new AnalyticsMonthlyAllowanceError(window);
      return run(createPostgresAnalyticsFlowStore(createSavepointQueryable(tx)));
    });
}
