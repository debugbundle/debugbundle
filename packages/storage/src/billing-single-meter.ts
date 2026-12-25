import type { TierName } from "../../shared-types/src/index.js";
import { readMonthlyAlertDeliveryUsage } from "./alert-delivery-admission.js";
import { readBillingUsageContext } from "./billing-usage-context.js";
import { buildBillableIncidentEventsPredicateSql } from "./helpers.js";
import type { Queryable } from "./types.js";

export interface SingleMeterAllowance {
  plan: TierName;
  usage_window: {
    starts_at: string;
    ends_at: string;
  };
  used: number;
  limit: number;
}

export interface ProjectBundleCapRecord {
  plan: TierName;
  retained_bundle_cap: number;
}

export interface BillingSingleMeterStore {
  getRawIngestionAllowanceForOrganization?(input: {
    organization_id: string;
    now: string;
  }): Promise<SingleMeterAllowance | null>;
  getAlertAllowanceForProject?(input: {
    project_id: string;
    now: string;
  }): Promise<SingleMeterAllowance | null>;
  getBundleCapForProject?(input: {
    project_id: string;
    now: string;
  }): Promise<ProjectBundleCapRecord | null>;
}

async function resolveProjectOrganizationId(
  db: Queryable,
  projectId: string
): Promise<string | null> {
  const result = await db.query<{ organization_id: string | null }>(
    `
      SELECT organization_id::text AS organization_id
      FROM projects
      WHERE id = $1
      LIMIT 1
    `,
    [projectId]
  );

  return result.rows[0]?.organization_id ?? null;
}

export function createBillingSingleMeterStore(db: Queryable): Required<BillingSingleMeterStore> {
  return {
    async getRawIngestionAllowanceForOrganization(input): Promise<SingleMeterAllowance | null> {
      const context = await readBillingUsageContext(db, {
        organization_id: input.organization_id,
        now: new Date(input.now)
      });
      if (context === null) {
        return null;
      }

      const counterResult = await db.query<{ raw_ingested_events: number | string }>(
        `
          SELECT raw_ingested_events
          FROM org_usage_counters
          WHERE organization_id = $1
            AND period_starts_at = $2::timestamptz
          LIMIT 1
        `,
        [input.organization_id, context.usageWindow.starts_at]
      );

      let used: number;
      if (counterResult.rows[0] !== undefined) {
        used = Number(counterResult.rows[0].raw_ingested_events ?? 0);
      } else {
        const predicate = buildBillableIncidentEventsPredicateSql({
          planSql: "$4::text",
          eventClassSql: "ie.event_class"
        });
        const fallbackResult = await db.query<{ count: number }>(
          `
            SELECT COUNT(*)::int AS count
            FROM incident_events ie
            JOIN incidents i ON i.id = ie.incident_id
            JOIN projects p ON p.id = i.project_id
            WHERE p.organization_id = $1
              AND (${predicate})
              AND ie.occurred_at >= $2::timestamptz
              AND ie.occurred_at < $3::timestamptz
          `,
          [
            input.organization_id,
            context.usageWindow.starts_at,
            context.usageWindow.ends_at,
            context.plan
          ]
        );
        used = fallbackResult.rows[0]?.count ?? 0;
      }

      return {
        plan: context.plan,
        usage_window: context.usageWindow,
        used,
        limit: context.capabilities.monthly_raw_ingested_events * context.totalCapacityUnits
      };
    },

    async getAlertAllowanceForProject(input): Promise<SingleMeterAllowance | null> {
      const organizationId = await resolveProjectOrganizationId(db, input.project_id);
      if (organizationId === null) {
        return null;
      }

      const context = await readBillingUsageContext(db, {
        organization_id: organizationId,
        now: new Date(input.now)
      });
      if (context === null) {
        return null;
      }

      const used = await readMonthlyAlertDeliveryUsage(db, organizationId, context.usageWindow);
      return {
        plan: context.plan,
        usage_window: context.usageWindow,
        used,
        limit: context.capabilities.monthly_alert_deliveries * context.totalCapacityUnits
      };
    },

    async getBundleCapForProject(input): Promise<ProjectBundleCapRecord | null> {
      const organizationId = await resolveProjectOrganizationId(db, input.project_id);
      if (organizationId === null) {
        return null;
      }

      const context = await readBillingUsageContext(db, {
        organization_id: organizationId,
        now: new Date(input.now)
      });
      if (context === null) {
        return null;
      }

      return {
        plan: context.plan,
        retained_bundle_cap: context.capabilities.retained_bundle_cap * context.totalCapacityUnits
      };
    }
  };
}
