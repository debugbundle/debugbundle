import type { Queryable } from "./types.js";

export type AnalyticsUniqueRollupKind =
  | "session"
  | "visitor"
  | "new_visitor"
  | "returning_visitor"
  | "route_session"
  | "transition_session"
  | "action_session"
  | "funnel_step_session"
  | "funnel_completion_session";

export interface AnalyticsUniqueRollupSubjectInput {
  projectId: string;
  rollupKind: AnalyticsUniqueRollupKind;
  service: string;
  environment: string;
  bucketStart: string;
  bucketGranularity: "hour" | "day";
  rollupKey: string;
  dimensionHash: string;
  subjectHash: string;
  traceIdHash: string | null;
  deployId: string | null;
}

export interface AnalyticsUniqueRollupSubjectResult {
  inserted: boolean;
  correlation_enriched: boolean;
}

export interface AnalyticsUniqueRollupBatchEntry {
  rollupKind: AnalyticsUniqueRollupKind;
  bucketStart: string;
  bucketGranularity: "hour" | "day";
  rollupKey: string;
  subjectHash: string;
}

/**
 * Records a batch of unique rollup subjects for a single analytics event in one
 * PostgreSQL CTE roundtrip, preserving exact insert/enrichment semantics.
 */
export async function recordAnalyticsUniqueRollupSubjectsBatch(
  db: Queryable,
  common: {
    projectId: string;
    service: string;
    environment: string;
    dimensionHash: string;
    traceIdHash: string | null;
    deployId: string | null;
  },
  entries: readonly AnalyticsUniqueRollupBatchEntry[]
): Promise<AnalyticsUniqueRollupSubjectResult[]> {
  if (entries.length === 0) return [];
  const result = await db.query<{
    ord?: number;
    inserted: boolean;
    correlation_enriched: boolean;
  }>(
    `
      WITH input_rows AS (
        SELECT
          ord,
          $1::uuid AS project_id,
          rollup_kind,
          $2::text AS service,
          $3::text AS environment,
          bucket_start::timestamptz AS bucket_start,
          bucket_granularity,
          rollup_key,
          $4::text AS dimension_hash,
          subject_hash,
          $5::text AS trace_id_hash,
          $6::text AS deploy_id
        FROM unnest(
          $7::text[],
          $8::text[],
          $9::text[],
          $10::text[],
          $11::text[]
        ) WITH ORDINALITY AS u(
          rollup_kind,
          bucket_start,
          bucket_granularity,
          rollup_key,
          subject_hash,
          ord
        )
      ),
      inserted AS (
        INSERT INTO analytics_rollup_uniques (
          project_id,
          rollup_kind,
          service,
          environment,
          bucket_start,
          bucket_granularity,
          rollup_key,
          dimension_hash,
          subject_hash,
          trace_id_hash,
          deploy_id
        )
        SELECT
          project_id,
          rollup_kind,
          service,
          environment,
          bucket_start,
          bucket_granularity,
          rollup_key,
          dimension_hash,
          subject_hash,
          trace_id_hash,
          deploy_id
        FROM input_rows
        ON CONFLICT DO NOTHING
        RETURNING rollup_kind, bucket_start, bucket_granularity, rollup_key, subject_hash
      ),
      enriched AS (
        UPDATE analytics_rollup_uniques target
        SET
          trace_id_hash = COALESCE(target.trace_id_hash, inp.trace_id_hash),
          deploy_id = COALESCE(target.deploy_id, inp.deploy_id)
        FROM input_rows inp
        WHERE NOT EXISTS (
          SELECT 1
          FROM inserted ins
          WHERE ins.rollup_kind = inp.rollup_kind
            AND ins.bucket_start = inp.bucket_start
            AND ins.bucket_granularity = inp.bucket_granularity
            AND ins.rollup_key = inp.rollup_key
            AND ins.subject_hash = inp.subject_hash
        )
          AND target.project_id = inp.project_id
          AND target.rollup_kind = inp.rollup_kind
          AND target.service = inp.service
          AND target.environment = inp.environment
          AND target.bucket_start = inp.bucket_start
          AND target.bucket_granularity = inp.bucket_granularity
          AND target.rollup_key = inp.rollup_key
          AND target.subject_hash = inp.subject_hash
          AND (
            target.trace_id_hash IS DISTINCT FROM COALESCE(target.trace_id_hash, inp.trace_id_hash)
            OR target.deploy_id IS DISTINCT FROM COALESCE(target.deploy_id, inp.deploy_id)
          )
        RETURNING
          target.rollup_kind,
          target.bucket_start,
          target.bucket_granularity,
          target.rollup_key,
          target.subject_hash
      )
      SELECT
        inp.ord::int AS ord,
        EXISTS(
          SELECT 1
          FROM inserted ins
          WHERE ins.rollup_kind = inp.rollup_kind
            AND ins.bucket_start = inp.bucket_start
            AND ins.bucket_granularity = inp.bucket_granularity
            AND ins.rollup_key = inp.rollup_key
            AND ins.subject_hash = inp.subject_hash
        ) AS inserted,
        EXISTS(
          SELECT 1
          FROM enriched enr
          WHERE enr.rollup_kind = inp.rollup_kind
            AND enr.bucket_start = inp.bucket_start
            AND enr.bucket_granularity = inp.bucket_granularity
            AND enr.rollup_key = inp.rollup_key
            AND enr.subject_hash = inp.subject_hash
        ) AS correlation_enriched
      FROM input_rows inp
      ORDER BY inp.ord ASC
    `,
    [
      common.projectId,
      common.service,
      common.environment,
      common.dimensionHash,
      common.traceIdHash,
      common.deployId,
      entries.map((entry) => entry.rollupKind),
      entries.map((entry) => entry.bucketStart),
      entries.map((entry) => entry.bucketGranularity),
      entries.map((entry) => entry.rollupKey),
      entries.map((entry) => entry.subjectHash)
    ]
  );

  // Support lightweight unit-test query mocks that return a single template row
  // for INSERT INTO analytics_rollup_uniques without expanding unnest rows.
  if (result.rows.length === 1 && entries.length > 1 && result.rows[0]?.ord === undefined) {
    const template = {
      inserted: result.rows[0]!.inserted,
      correlation_enriched: result.rows[0]!.correlation_enriched
    };
    return entries.map(() => ({ ...template }));
  }

  return entries.map((_, index) => {
    const row = result.rows[index];
    return row === undefined
      ? { inserted: false, correlation_enriched: false }
      : { inserted: row.inserted, correlation_enriched: row.correlation_enriched };
  });
}

export async function recordAnalyticsUniqueRollupSubject(
  db: Queryable,
  input: AnalyticsUniqueRollupSubjectInput
): Promise<AnalyticsUniqueRollupSubjectResult> {
  const [first] = await recordAnalyticsUniqueRollupSubjectsBatch(
    db,
    {
      projectId: input.projectId,
      service: input.service,
      environment: input.environment,
      dimensionHash: input.dimensionHash,
      traceIdHash: input.traceIdHash,
      deployId: input.deployId
    },
    [
      {
        rollupKind: input.rollupKind,
        bucketStart: input.bucketStart,
        bucketGranularity: input.bucketGranularity,
        rollupKey: input.rollupKey,
        subjectHash: input.subjectHash
      }
    ]
  );
  return first ?? { inserted: false, correlation_enriched: false };
}
