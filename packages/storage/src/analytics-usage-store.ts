import type { Queryable } from "./types.js";
import { runInTransaction } from "./transaction.js";
import type { BillingUsageWindow } from "./billing-allowance-window.js";
import { readBillingUsageContext } from "./billing-usage-context.js";

export interface AnalyticsAllowanceUsageSummary {
  monthly_analytics_events: number;
  monthly_analytics_sessions: number;
  monthly_analytics_journey_samples: number;
  monthly_analytics_bundle_generations: number;
}

export class AnalyticsMonthlyAllowanceError extends Error {
  constructor(readonly window: BillingUsageWindow) {
    super("analytics_quota_exceeded");
  }
}

export interface AnalyticsAllowanceClaimInput {
  organization_id: string;
  period_starts_at: string;
  analytics_events: number;
  analytics_sessions: number;
  analytics_journey_samples: number;
  analytics_bundle_generations: number;
  limits: AnalyticsAllowanceUsageSummary;
  claims?: AnalyticsAllowanceIdempotencyClaim[] | undefined;
  hold_for_ingestion?: boolean;
  dedupe_prior_committed?: boolean;
}

export type AnalyticsAllowanceClaimMetric =
  | "analytics_events"
  | "analytics_sessions"
  | "analytics_journey_samples"
  | "analytics_bundle_generations";

export interface AnalyticsAllowanceIdempotencyClaim {
  claim_key: string;
  metric: AnalyticsAllowanceClaimMetric;
}

export interface AnalyticsAllowanceReleaseInput {
  organization_id: string;
  period_starts_at: string;
  analytics_events: number;
  analytics_sessions: number;
  analytics_journey_samples: number;
  analytics_bundle_generations: number;
  claim_keys?: string[] | undefined;
  only_held_ingestion?: boolean;
  only_expired_ingestion?: boolean;
}

export type AnalyticsAllowanceMetric =
  | "monthly_analytics_events"
  | "monthly_analytics_sessions"
  | "monthly_analytics_journey_samples"
  | "monthly_analytics_bundle_generations";

export type AnalyticsAllowanceClaimResult =
  | {
      allowed: true;
      usage: AnalyticsAllowanceUsageSummary;
      claimed_keys?: string[];
    }
  | {
      allowed: false;
      metric: AnalyticsAllowanceMetric;
      used: number;
      limit: number;
      usage: AnalyticsAllowanceUsageSummary;
    };

export interface AnalyticsUsageStore {
  claimCurrentAnalyticsUsage?(input: {
    organization_id: string;
    claims: AnalyticsAllowanceIdempotencyClaim[];
    hold_for_ingestion?: boolean;
  }): Promise<{ claim: AnalyticsAllowanceClaimResult; window: BillingUsageWindow }>;
  getAnalyticsUsageForOrganization(input: {
    organization_id: string;
    period_starts_at: string;
  }): Promise<AnalyticsAllowanceUsageSummary>;
  claimAnalyticsUsageForOrganization(input: AnalyticsAllowanceClaimInput): Promise<AnalyticsAllowanceClaimResult>;
  releaseAnalyticsUsageForOrganization(input: AnalyticsAllowanceReleaseInput): Promise<void>;
}

type AnalyticsUsageCounterRow = {
  analytics_events: number | string;
  analytics_sessions: number | string;
  analytics_journey_samples: number | string;
  analytics_bundle_generations: number | string;
};

function readCount(value: unknown): number {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function toUsageSummary(row: AnalyticsUsageCounterRow | undefined): AnalyticsAllowanceUsageSummary {
  return {
    monthly_analytics_events: readCount(row?.analytics_events),
    monthly_analytics_sessions: readCount(row?.analytics_sessions),
    monthly_analytics_journey_samples: readCount(row?.analytics_journey_samples),
    monthly_analytics_bundle_generations: readCount(row?.analytics_bundle_generations)
  };
}

function findExceededMetric(input: {
  usage: AnalyticsAllowanceUsageSummary;
  requested: AnalyticsAllowanceUsageSummary;
  limits: AnalyticsAllowanceUsageSummary;
}): Exclude<AnalyticsAllowanceClaimResult, { allowed: true }> | null {
  // Capacity changes can leave an unrelated meter over its new limit.
  const metrics: readonly AnalyticsAllowanceMetric[] = [
    "monthly_analytics_events",
    "monthly_analytics_sessions",
    "monthly_analytics_journey_samples",
    "monthly_analytics_bundle_generations"
  ];
  for (const metric of metrics) {
    if (input.requested[metric] > 0 && input.usage[metric] > input.limits[metric]) {
      return {
        allowed: false,
        metric,
        used: input.usage[metric],
        limit: input.limits[metric],
        usage: input.usage
      };
    }
  }

  return null;
}

function buildRequestedUsage(input: AnalyticsAllowanceClaimInput): AnalyticsAllowanceUsageSummary {
  return {
    monthly_analytics_events: Math.max(0, input.analytics_events),
    monthly_analytics_sessions: Math.max(0, input.analytics_sessions),
    monthly_analytics_journey_samples: Math.max(0, input.analytics_journey_samples),
    monthly_analytics_bundle_generations: Math.max(0, input.analytics_bundle_generations)
  };
}

export function createPostgresAnalyticsUsageStore(db: Queryable): AnalyticsUsageStore {
  async function getAnalyticsUsageForOrganization(input: {
    organization_id: string;
    period_starts_at: string;
  }): Promise<AnalyticsAllowanceUsageSummary> {
    const result = await db.query<AnalyticsUsageCounterRow>(
      `
        SELECT
          analytics_events,
          analytics_sessions,
          analytics_journey_samples,
          analytics_bundle_generations
        FROM analytics_usage_counters
        WHERE organization_id = $1::uuid
          AND period_starts_at = $2::timestamptz
      `,
      [input.organization_id, input.period_starts_at]
    );

    return toUsageSummary(result.rows[0]);
  }

  return {
    async claimCurrentAnalyticsUsage(input) {
      return runInTransaction(db, async (tx) => {
        await tx.query("SELECT id FROM organizations WHERE id=$1 FOR NO KEY UPDATE", [
          input.organization_id
        ]);
        return claimHostedAnalyticsUsage(tx, input);
      });
    },
    getAnalyticsUsageForOrganization,

    async claimAnalyticsUsageForOrganization(input) {
      if (input.claims !== undefined) {
        return claimIdempotentAnalyticsUsage(db, input);
      }
      const requested = buildRequestedUsage(input);
      const requestedExceeded = findExceededMetric({
        usage: requested,
        requested,
        limits: input.limits
      });
      if (requestedExceeded !== null) {
        return requestedExceeded;
      }

      if (
        requested.monthly_analytics_events === 0 &&
        requested.monthly_analytics_sessions === 0 &&
        requested.monthly_analytics_journey_samples === 0 &&
        requested.monthly_analytics_bundle_generations === 0
      ) {
        return {
          allowed: true,
          usage: await getAnalyticsUsageForOrganization(input)
        };
      }

      const result = await db.query<AnalyticsUsageCounterRow>(
        `
          INSERT INTO analytics_usage_counters (
            organization_id,
            period_starts_at,
            analytics_events,
            analytics_sessions,
            analytics_journey_samples,
            analytics_bundle_generations,
            updated_at
          )
          VALUES ($1::uuid, $2::timestamptz, $3, $4, $5, $6, now())
          ON CONFLICT (organization_id, period_starts_at)
          DO UPDATE SET
            analytics_events = analytics_usage_counters.analytics_events + EXCLUDED.analytics_events,
            analytics_sessions = analytics_usage_counters.analytics_sessions + EXCLUDED.analytics_sessions,
            analytics_journey_samples =
              analytics_usage_counters.analytics_journey_samples + EXCLUDED.analytics_journey_samples,
            analytics_bundle_generations =
              analytics_usage_counters.analytics_bundle_generations + EXCLUDED.analytics_bundle_generations,
            updated_at = now()
          WHERE (EXCLUDED.analytics_events = 0 OR analytics_usage_counters.analytics_events + EXCLUDED.analytics_events <= $7)
            AND (EXCLUDED.analytics_sessions = 0 OR analytics_usage_counters.analytics_sessions + EXCLUDED.analytics_sessions <= $8)
            AND (EXCLUDED.analytics_journey_samples = 0 OR analytics_usage_counters.analytics_journey_samples + EXCLUDED.analytics_journey_samples <= $9)
            AND (EXCLUDED.analytics_bundle_generations = 0 OR analytics_usage_counters.analytics_bundle_generations + EXCLUDED.analytics_bundle_generations <= $10)
          RETURNING analytics_events, analytics_sessions, analytics_journey_samples, analytics_bundle_generations
        `,
        [
          input.organization_id,
          input.period_starts_at,
          requested.monthly_analytics_events,
          requested.monthly_analytics_sessions,
          requested.monthly_analytics_journey_samples,
          requested.monthly_analytics_bundle_generations,
          input.limits.monthly_analytics_events,
          input.limits.monthly_analytics_sessions,
          input.limits.monthly_analytics_journey_samples,
          input.limits.monthly_analytics_bundle_generations
        ]
      );
      if (result.rows.length > 0) {
        return {
          allowed: true,
          usage: toUsageSummary(result.rows[0])
        };
      }

      const currentUsage = await getAnalyticsUsageForOrganization(input);
      const exceeded = findExceededMetric({
        usage: addUsage(currentUsage, requested),
        requested,
        limits: input.limits
      });
      return exceeded ?? {
        allowed: false,
        metric: "monthly_analytics_events",
        used: currentUsage.monthly_analytics_events,
        limit: input.limits.monthly_analytics_events,
        usage: currentUsage
      };
    },

    async releaseAnalyticsUsageForOrganization(input) {
      if (input.only_held_ingestion && input.claim_keys === undefined) return;
      if (input.claim_keys !== undefined) {
        if (input.claim_keys.length === 0) {
          return;
        }
        await releaseIdempotentAnalyticsUsage(db, input);
        return;
      }
      await db.query(
        `
          UPDATE analytics_usage_counters
          SET
            analytics_events = GREATEST(0, analytics_events - $3),
            analytics_sessions = GREATEST(0, analytics_sessions - $4),
            analytics_journey_samples = GREATEST(0, analytics_journey_samples - $5),
            analytics_bundle_generations = GREATEST(0, analytics_bundle_generations - $6),
            updated_at = now()
          WHERE organization_id = $1::uuid
            AND period_starts_at = $2::timestamptz
        `,
        [
          input.organization_id,
          input.period_starts_at,
          Math.max(0, input.analytics_events),
          Math.max(0, input.analytics_sessions),
          Math.max(0, input.analytics_journey_samples),
          Math.max(0, input.analytics_bundle_generations)
        ]
      );
    }
  };
}

async function claimIdempotentAnalyticsUsage(
  db: Queryable,
  input: AnalyticsAllowanceClaimInput,
  transactionOpen = false
): Promise<AnalyticsAllowanceClaimResult> {
  const claims = normalizeIdempotencyClaims(input.claims ?? []);
  const claim = async (tx: Queryable): Promise<AnalyticsAllowanceClaimResult> => {
    await tx.query(
      `
        INSERT INTO analytics_usage_counters (organization_id, period_starts_at)
        VALUES ($1::uuid, $2::timestamptz)
        ON CONFLICT DO NOTHING
      `,
      [input.organization_id, input.period_starts_at]
    );
    const locked = await tx.query<AnalyticsUsageCounterRow>(
      `
        SELECT analytics_events, analytics_sessions, analytics_journey_samples,
          analytics_bundle_generations
        FROM analytics_usage_counters
        WHERE organization_id = $1::uuid
          AND period_starts_at = $2::timestamptz
        FOR UPDATE
      `,
      [input.organization_id, input.period_starts_at]
    );
    const current = toUsageSummary(locked.rows[0]);
    if (claims.length === 0) {
      return { allowed: true, usage: current, claimed_keys: [] };
    }

    const existing = await tx.query<{ claim_key: string }>(
      `
        SELECT claim_key
        FROM analytics_usage_claims
        WHERE organization_id = $1::uuid
          AND (period_starts_at = $2::timestamptz
            ${input.hold_for_ingestion || input.dedupe_prior_committed ? "OR ingestion_hold_until IS NULL" : ""})
          AND claim_key = ANY($3::text[])
      `,
      [input.organization_id, input.period_starts_at, claims.map((claim) => claim.claim_key)]
    );
    const existingKeys = new Set(existing.rows.map((row) => row.claim_key));
    const newClaims = claims.filter((claim) => !existingKeys.has(claim.claim_key));
    const deltas = usageFromClaims(newClaims);
    const projected = addUsage(current, deltas);
    const exceeded = findExceededMetric({
      usage: projected,
      requested: deltas,
      limits: input.limits
    });
    if (exceeded !== null) {
      return exceeded;
    }

    if (newClaims.length > 0) {
      await tx.query(
        `
          UPDATE analytics_usage_counters
          SET
            analytics_events = analytics_events + $3,
            analytics_sessions = analytics_sessions + $4,
            analytics_journey_samples = analytics_journey_samples + $5,
            analytics_bundle_generations = analytics_bundle_generations + $6,
            updated_at = now()
          WHERE organization_id = $1::uuid
            AND period_starts_at = $2::timestamptz
        `,
        [
          input.organization_id,
          input.period_starts_at,
          deltas.monthly_analytics_events,
          deltas.monthly_analytics_sessions,
          deltas.monthly_analytics_journey_samples,
          deltas.monthly_analytics_bundle_generations
        ]
      );
      await tx.query(
        `
          INSERT INTO analytics_usage_claims (
            organization_id,
            period_starts_at,
            claim_key,
            metric
            ${input.hold_for_ingestion ? ", ingestion_hold_until" : ""}
          )
          SELECT $1::uuid, $2::timestamptz, claims.claim_key, claims.metric
            ${input.hold_for_ingestion ? ", clock_timestamp()+interval '3 minutes'" : ""}
          FROM unnest($3::text[], $4::text[]) AS claims(claim_key, metric)
          ON CONFLICT DO NOTHING
        `,
        [
          input.organization_id,
          input.period_starts_at,
          newClaims.map((claim) => claim.claim_key),
          newClaims.map((claim) => claim.metric)
        ]
      );
    }
    return {
      allowed: true,
      usage: projected,
      claimed_keys: newClaims.map((claim) => claim.claim_key)
    };
  };
  return transactionOpen ? claim(db) : runInTransaction(db, claim);
}

/** Call with the owning organisation locked through the durable admission. */
export async function claimHostedAnalyticsUsage(
  tx: Queryable,
  input: {
    organization_id: string;
    claims: AnalyticsAllowanceIdempotencyClaim[];
    hold_for_ingestion?: boolean;
  }
): Promise<{ claim: AnalyticsAllowanceClaimResult; window: BillingUsageWindow }> {
  const clock = await tx.query<{ now: Date }>("SELECT clock_timestamp() AS now", []);
  const now = clock.rows[0]?.now;
  if (now === undefined) throw new Error("analytics_admission_clock_unavailable");
  const billing = await readBillingUsageContext(tx, { organization_id: input.organization_id, now });
  if (billing === null) throw new Error("analytics_admission_billing_unavailable");
  const { capabilities, totalCapacityUnits } = billing;
  const requested = usageFromClaims(input.claims);
  const claim = await claimIdempotentAnalyticsUsage(tx, {
    ...input,
    dedupe_prior_committed: true,
    period_starts_at: billing.usageWindow.starts_at,
    analytics_events: requested.monthly_analytics_events,
    analytics_sessions: requested.monthly_analytics_sessions,
    analytics_journey_samples: requested.monthly_analytics_journey_samples,
    analytics_bundle_generations: requested.monthly_analytics_bundle_generations,
    limits: {
      monthly_analytics_events: capabilities.monthly_analytics_events * totalCapacityUnits,
      monthly_analytics_sessions: capabilities.monthly_analytics_sessions * totalCapacityUnits,
      monthly_analytics_journey_samples: capabilities.monthly_analytics_journey_samples * totalCapacityUnits,
      monthly_analytics_bundle_generations: capabilities.monthly_analytics_bundle_generations * totalCapacityUnits
    }
  }, true);
  return { claim, window: billing.usageWindow };
}

async function releaseIdempotentAnalyticsUsage(
  db: Queryable,
  input: AnalyticsAllowanceReleaseInput
): Promise<void> {
  await db.query(
    `
      WITH locked AS MATERIALIZED (
        SELECT organization_id,period_starts_at FROM analytics_usage_counters
        WHERE organization_id=$1 AND period_starts_at=$2 FOR UPDATE
      ), deleted AS (
        DELETE FROM analytics_usage_claims claims USING locked
        WHERE claims.organization_id = locked.organization_id
          AND claims.period_starts_at = locked.period_starts_at
          AND claims.claim_key = ANY($3::text[])
          ${input.only_held_ingestion ? "AND claims.ingestion_hold_until IS NOT NULL" : ""}
          ${input.only_expired_ingestion ? "AND claims.ingestion_hold_until<=clock_timestamp()" : ""}
        RETURNING claims.metric
      ),
      deltas AS (
        SELECT
          COUNT(*) FILTER (WHERE metric = 'analytics_events')::bigint AS analytics_events,
          COUNT(*) FILTER (WHERE metric = 'analytics_sessions')::bigint AS analytics_sessions,
          COUNT(*) FILTER (WHERE metric = 'analytics_journey_samples')::bigint AS analytics_journey_samples,
          COUNT(*) FILTER (WHERE metric = 'analytics_bundle_generations')::bigint AS analytics_bundle_generations
        FROM deleted
      )
      UPDATE analytics_usage_counters counters
      SET
        analytics_events = GREATEST(0, counters.analytics_events - deltas.analytics_events),
        analytics_sessions = GREATEST(0, counters.analytics_sessions - deltas.analytics_sessions),
        analytics_journey_samples = GREATEST(0, counters.analytics_journey_samples - deltas.analytics_journey_samples),
        analytics_bundle_generations = GREATEST(0, counters.analytics_bundle_generations - deltas.analytics_bundle_generations),
        updated_at = now()
      FROM deltas
      WHERE counters.organization_id = $1::uuid
        AND counters.period_starts_at = $2::timestamptz
    `,
    [input.organization_id, input.period_starts_at, input.claim_keys]
  );
}

function normalizeIdempotencyClaims(
  claims: AnalyticsAllowanceIdempotencyClaim[]
): AnalyticsAllowanceIdempotencyClaim[] {
  const unique = new Map<string, AnalyticsAllowanceIdempotencyClaim>();
  for (const claim of claims) {
    const key = claim.claim_key.trim().slice(0, 255);
    if (key.length > 0 && !unique.has(key)) {
      unique.set(key, { claim_key: key, metric: claim.metric });
    }
  }
  return [...unique.values()];
}

function usageFromClaims(claims: AnalyticsAllowanceIdempotencyClaim[]): AnalyticsAllowanceUsageSummary {
  const usage: AnalyticsAllowanceUsageSummary = {
    monthly_analytics_events: 0,
    monthly_analytics_sessions: 0,
    monthly_analytics_journey_samples: 0,
    monthly_analytics_bundle_generations: 0
  };
  for (const claim of claims) {
    usage[`monthly_${claim.metric}`] += 1;
  }
  return usage;
}

function addUsage(
  current: AnalyticsAllowanceUsageSummary,
  delta: AnalyticsAllowanceUsageSummary
): AnalyticsAllowanceUsageSummary {
  return {
    monthly_analytics_events: current.monthly_analytics_events + delta.monthly_analytics_events,
    monthly_analytics_sessions: current.monthly_analytics_sessions + delta.monthly_analytics_sessions,
    monthly_analytics_journey_samples:
      current.monthly_analytics_journey_samples + delta.monthly_analytics_journey_samples,
    monthly_analytics_bundle_generations:
      current.monthly_analytics_bundle_generations + delta.monthly_analytics_bundle_generations
  };
}
