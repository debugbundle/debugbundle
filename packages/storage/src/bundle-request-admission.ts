import { randomUUID } from "node:crypto";
import type { BillingUsageWindow } from "./billing-allowance-window.js";
import type { BillingUsageMetric } from "./billing-store.js";
import { readBillingUsageContext } from "./billing-usage-context.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

export type BundleRequestAllowance = BillingUsageMetric & BillingUsageWindow;

export interface ReservedBundleGenerationRow<Trigger> extends Record<string, unknown> {
  generation_id: string;
  generation_number: number;
  created_at: string;
  updated_at: string;
  source_event_id: string;
  source_occurred_at: string;
  trigger: Trigger;
}

export class BundleRequestAllowanceError extends Error {
  constructor(readonly allowance: BundleRequestAllowance) {
    super("monthly_quota_exceeded");
  }
}

export async function readBundleRequestUsage(
  db: Queryable,
  organizationId: string,
  window: BillingUsageWindow,
  excludedGenerationId?: string
): Promise<number> {
  const usage = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM bundle_request_usage
      WHERE organization_id=$1 AND accounted_at >= $2::timestamptz AND accounted_at < $3::timestamptz
        AND ($4::uuid IS NULL OR generation_id <> $4)`,
    [organizationId, window.starts_at, window.ends_at, excludedGenerationId ?? null]
  );
  return usage.rows[0]?.count ?? 0;
}

export async function reserveMeteredBundleRequest<Row extends { generation_id: string }>(
  db: Queryable,
  owner: { table: "incidents" | "improvement_opportunities"; id: string },
  persist: (tx: Queryable, candidateId: string) => Promise<Row | undefined>
): Promise<{ row: Row | undefined; allowance?: BundleRequestAllowance }> {
  return runInTransaction(db, async (tx) => {
    const locked = await tx.query<{ id: string }>(
      `SELECT id FROM organizations WHERE id=(
        SELECT p.organization_id FROM ${owner.table} owner JOIN projects p ON p.id=owner.project_id
        WHERE owner.id=$1
      ) FOR NO KEY UPDATE`,
      [owner.id]
    );
    const organizationId = locked.rows[0]?.id;
    if (organizationId === undefined) throw new Error("bundle_admission_billing_unavailable");

    const candidateId = randomUUID();
    const row = await persist(tx, candidateId);
    // The generation row's identity distinguishes a new request from an update
    // to a generation that already owns its charge.
    if (row?.generation_id !== candidateId) return { row };

    const clock = await tx.query<{ now: string }>("SELECT clock_timestamp()::text AS now", []);
    const admittedAt = clock.rows[0]?.now;
    if (admittedAt === undefined) throw new Error("bundle_admission_clock_unavailable");
    const context = await readBillingUsageContext(tx, {
      organization_id: organizationId,
      now: new Date(admittedAt)
    });
    if (context === null) throw new Error("bundle_admission_billing_unavailable");
    const allowance = {
      ...context.usageWindow,
      used: await readBundleRequestUsage(tx, organizationId, context.usageWindow, candidateId),
      limit: context.capabilities.monthly_bundle_requests * context.totalCapacityUnits
    };
    if (allowance.used >= allowance.limit) throw new BundleRequestAllowanceError(allowance);

    const charged = await tx.query<{ generation_id: string }>(
      `UPDATE bundle_request_usage SET accounted_at=LEAST(GREATEST($3::timestamptz,$4::timestamptz),
        $5::timestamptz - interval '1 microsecond') WHERE generation_id=$1 AND organization_id=$2
        RETURNING generation_id`,
      [candidateId, organizationId, admittedAt, allowance.starts_at, allowance.ends_at]
    );
    if (charged.rows[0] === undefined) throw new Error("bundle_admission_charge_missing");
    return { row, allowance };
  });
}
