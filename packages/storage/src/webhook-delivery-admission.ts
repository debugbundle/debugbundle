import { createHash } from "node:crypto";
import type { BillingUsageWindow } from "./billing-allowance-window.js";
import type { BillingUsageMetric } from "./billing-store.js";
import { readBillingUsageContext } from "./billing-usage-context.js";
import type { Queryable } from "./types.js";
import type { CreateWebhookDeliveryIntentInput } from "./webhook-types.js";

export type WebhookMonthlyAllowance = BillingUsageMetric & BillingUsageWindow;

export class WebhookMonthlyAllowanceError extends Error {
  constructor(readonly allowance: WebhookMonthlyAllowance) {
    super("monthly_quota_exceeded");
  }
}

export async function readWebhookDeliveryUsage(
  db: Queryable,
  organizationId: string,
  window: BillingUsageWindow
): Promise<number> {
  const usage = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM webhook_delivery_usage
      WHERE organization_id=$1 AND accounted_at >= $2::timestamptz AND accounted_at < $3::timestamptz`,
    [organizationId, window.starts_at, window.ends_at]
  );
  return usage.rows[0]?.count ?? 0;
}

export async function reserveWebhookDelivery(
  tx: Queryable,
  input: { organizationId: string; deliveryId: string; operationKey?: string }
): Promise<{ admittedAt: string; allowance: WebhookMonthlyAllowance }> {
  // The caller holds the billing account lock through the delivery INSERT.
  const clock = await tx.query<{ now: string }>("SELECT clock_timestamp()::text AS now", []);
  const admittedAt = clock.rows[0]?.now;
  const context =
    admittedAt === undefined
      ? null
      : await readBillingUsageContext(tx, {
          organization_id: input.organizationId,
          now: new Date(admittedAt)
        });
  if (context === null || admittedAt === undefined)
    throw new Error("webhook_admission_billing_unavailable");
  const allowance = {
    ...context.usageWindow,
    used: await readWebhookDeliveryUsage(tx, input.organizationId, context.usageWindow),
    limit: context.capabilities.monthly_webhook_deliveries * context.totalCapacityUnits
  };
  if (allowance.used >= allowance.limit) throw new WebhookMonthlyAllowanceError(allowance);
  // During delayed renewal the actual creation time can exceed the active paid window.
  await tx.query(
    `INSERT INTO webhook_delivery_usage(delivery_id,organization_id,accounted_at,operation_key)
      VALUES($1,$2,LEAST(GREATEST($3::timestamptz,$4::timestamptz),
        $5::timestamptz - interval '1 microsecond'),$6)`,
    [
      input.deliveryId,
      input.organizationId,
      admittedAt,
      allowance.starts_at,
      allowance.ends_at,
      input.operationKey ?? null
    ]
  );
  return { admittedAt, allowance };
}

export async function findLifecycleDeliveryReplay(
  tx: Queryable,
  organizationId: string,
  input: CreateWebhookDeliveryIntentInput,
  webhookId: string | null
): Promise<{ operationKey: string; previousDeliveryId?: string }> {
  const improvementId =
    typeof input.payload["improvement_id"] === "string" ? input.payload["improvement_id"] : null;
  const operationKey = createHash("sha256")
    .update(
      JSON.stringify([
        input.project_id,
        webhookId,
        input.incident_id,
        improvementId,
        input.event_type,
        input.operation_source_id ?? new Date(input.occurred_at).toISOString()
      ])
    )
    .digest("hex");
  const previous = await tx.query<{ delivery_id: string }>(
    `SELECT delivery_id FROM webhook_delivery_usage WHERE organization_id=$1 AND operation_key=$2
      UNION ALL
      SELECT wd.id FROM webhook_deliveries wd JOIN webhook_delivery_usage u ON u.delivery_id=wd.id
      WHERE u.organization_id=$1 AND u.operation_key IS NULL AND wd.project_id=$3
        AND wd.webhook_id IS NOT DISTINCT FROM $4::uuid
        AND wd.incident_id IS NOT DISTINCT FROM $5::uuid
        AND wd.event_type=$6 AND wd.occurred_at=$7::timestamptz
        AND (wd.payload->>'improvement_id') IS NOT DISTINCT FROM $8::text
        AND (wd.payload->>'test') IS DISTINCT FROM 'true'
      LIMIT 1`,
    [
      organizationId,
      operationKey,
      input.project_id,
      webhookId,
      input.incident_id,
      input.event_type,
      input.occurred_at,
      improvementId
    ]
  );
  const previousDeliveryId = previous.rows[0]?.delivery_id;
  return { operationKey, ...(previousDeliveryId === undefined ? {} : { previousDeliveryId }) };
}
