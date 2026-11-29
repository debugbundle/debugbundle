import type { BillingUsageWindow } from "./billing-allowance-window.js";
import type { BillingUsageMetric } from "./billing-store.js";
import { readBillingUsageContext } from "./billing-usage-context.js";
import type { Queryable } from "./types.js";

export type AlertMonthlyAllowance = BillingUsageMetric & BillingUsageWindow;

export interface AlertAdmission {
  allowance: AlertMonthlyAllowance;
  admittedAt: string;
  organizationId: string;
}

export async function readMonthlyAlertDeliveryUsage(
  tx: Queryable,
  organizationId: string,
  window: BillingUsageWindow
): Promise<number> {
  const usage = await tx.query<{ count: number }>(
    `SELECT (
      (SELECT count(*) FROM alert_delivery_usage
        WHERE organization_id=$1 AND accounted_at >= $2::timestamptz AND accounted_at < $3::timestamptz)
      + (SELECT count(*) FROM report_email_deliveries
        WHERE organization_id=$1 AND allowance_state IN ('held','charged')
          AND allowance_window_starts_at=$2::timestamptz AND allowance_window_ends_at=$3::timestamptz)
      )::int AS count`,
    [organizationId, window.starts_at, window.ends_at]
  );
  return usage.rows[0]?.count ?? 0;
}

/** The caller holds the organisation lock shared by alert and Smart Report admission. */
export async function readAlertAdmission(
  tx: Queryable,
  organizationId: string
): Promise<AlertAdmission> {
  const clock = await tx.query<{ now: string }>("SELECT clock_timestamp()::text AS now", []);
  const admittedAt = clock.rows[0]?.now;
  if (admittedAt === undefined) throw new Error("alert_admission_clock_unavailable");
  const billing = await readBillingUsageContext(tx, {
    organization_id: organizationId,
    now: new Date(admittedAt)
  });
  if (billing === null) throw new Error("alert_admission_billing_unavailable");
  return {
    admittedAt,
    organizationId,
    allowance: {
      ...billing.usageWindow,
      used: await readMonthlyAlertDeliveryUsage(tx, organizationId, billing.usageWindow),
      limit: billing.capabilities.monthly_alert_deliveries * billing.totalCapacityUnits
    }
  };
}

export async function lockAlertAdmissionForProject(
  tx: Queryable,
  projectId: string
): Promise<AlertAdmission> {
  const org = await tx.query<{ id: string }>(
    `SELECT id FROM organizations WHERE id=(
        SELECT organization_id FROM projects WHERE id=$1
      ) FOR NO KEY UPDATE`,
    [projectId]
  );
  const id = org.rows[0]?.id;
  if (id === undefined) throw new Error("alert_admission_billing_unavailable");
  return readAlertAdmission(tx, id);
}

export async function recordAlertAdmissionTime(
  tx: Queryable,
  input: {
    kind: "direct" | "short_digest" | "daily";
    deliveryId: string;
    projectId: string;
    admissionId: string;
  },
  admission: AlertAdmission
): Promise<boolean> {
  const result = await tx.query<{ delivery_id: string }>(
    `UPDATE alert_delivery_usage
      SET accounted_at=LEAST(GREATEST($6::timestamptz,$7::timestamptz),$8::timestamptz - interval '1 microsecond')
      WHERE kind=$1 AND delivery_id=$2 AND project_id=$3 AND admission_id=$4 AND organization_id=$5
      RETURNING delivery_id`,
    [
      input.kind,
      input.deliveryId,
      input.projectId,
      input.admissionId,
      admission.organizationId,
      admission.admittedAt,
      admission.allowance.starts_at,
      admission.allowance.ends_at
    ]
  );
  return result.rows[0] !== undefined;
}
