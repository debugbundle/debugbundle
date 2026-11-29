import { appendActorProjectReadScope, type ProjectActorReadScope } from "./project-read-scope.js";
import { chargeNewAnalyticsBundle, enqueueAnalyticsBundleGeneration } from "./analytics-bundle-admission.js";
import { createHash, randomUUID } from "node:crypto";

import type { AnalyticsBundleAnalysisKind } from "../../shared-types/src/index.js";
import { buildAnalyticsBundleObjectKey } from "./helpers.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";
import {
  ProjectJobInitiatorSchema,
  isProjectJobInitiatorAuthorized,
  type ProjectJobInitiator
} from "./project-job-authorization.js";

export type AnalyticsBundleGenerationStatus = "pending" | "running" | "completed" | "failed";

export interface AnalyticsBundleGenerationRecord {
  /** Private execution authority, never included in public generation DTOs. */
  initiating_authority?: unknown;
  generation_id: string;
  /** Internal immutable analysis scope, populated on worker claims only. */
  scope_origin_ids?: string[];
  project_id: string;
  opportunity_id: string | null;
  requested_by_user_id: string | null;
  analysis_kind: AnalyticsBundleAnalysisKind;
  analysis_spec: Record<string, unknown>;
  input_fingerprint: string;
  status: AnalyticsBundleGenerationStatus;
  object_key: string | null;
  failure_reason: string | null;
  created_at: string;
  claimed_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface AnalyticsBundleGenerationInventoryRecord extends AnalyticsBundleGenerationRecord {
  project_name: string;
  project_color_tag: string | null;
}

export interface ReserveAnalyticsBundleGenerationInput {
  billing_organization_id?: string;
  initiating_authority?: ProjectJobInitiator;
  project_id: string;
  opportunity_id?: string | null;
  requested_by_user_id?: string | null;
  analysis_kind: AnalyticsBundleAnalysisKind;
  analysis_spec?: Record<string, unknown> | undefined;
}

export interface AnalyticsBundleGenerationListFilters extends ProjectActorReadScope {
  include_total?: boolean | undefined;
  status?: AnalyticsBundleGenerationStatus | undefined;
  analysis_kind?: AnalyticsBundleAnalysisKind | undefined;
  service?: string | undefined;
  environment?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface AnalyticsBundleGenerationStore {
  isAnalyticsBundleGenerationAuthorized?(input: {
    project_id: string;
    generation_id: string;
  }): Promise<boolean>;
  reserveAnalyticsBundleGeneration(
    input: ReserveAnalyticsBundleGenerationInput
  ): Promise<AnalyticsBundleGenerationRecord>;
  listAnalyticsBundleGenerationsForProject(
    input: AnalyticsBundleGenerationListFilters & {
      project_id: string;
      cursor?: { created_at: string; generation_id: string } | undefined;
      limit: number;
    }
  ): Promise<{
    bundles: AnalyticsBundleGenerationRecord[];
    next_cursor: string | null;
    total_pages?: number;
    total_count?: number;
  }>;
  listAnalyticsBundleGenerationsForOrganization?(
    input: AnalyticsBundleGenerationListFilters & {
      organization_id: string;
      cursor?: { created_at: string; generation_id: string } | undefined;
      limit: number;
    }
  ): Promise<{
    bundles: AnalyticsBundleGenerationInventoryRecord[];
    next_cursor: string | null;
    total_pages?: number;
    total_count?: number;
  }>;
  getAnalyticsBundleGenerationForProject(input: {
    project_id: string;
    generation_id: string;
  }): Promise<AnalyticsBundleGenerationRecord | null>;
  claimAnalyticsBundleGenerationForProject(input: {
    project_id: string;
    generation_id: string;
    claimed_at: string;
  }): Promise<AnalyticsBundleGenerationRecord | null>;
  claimPendingAnalyticsBundleGeneration(input: {
    claimed_at: string;
  }): Promise<AnalyticsBundleGenerationRecord | null>;
  markAnalyticsBundleGenerationCompleted(input: {
    project_id: string;
    generation_id: string;
    completed_at: string;
  }): Promise<AnalyticsBundleGenerationRecord | null>;
  markAnalyticsBundleGenerationFailed(input: {
    object_write_attempted?: boolean;
    project_id: string;
    generation_id: string;
    failed_at: string;
    reason: string | null;
  }): Promise<AnalyticsBundleGenerationRecord | null>;
}

type AnalyticsBundleGenerationRow = {
  initiating_authority?: unknown;
  scope_origin_ids?: string[];
  total_count?: unknown;
  generation_id: unknown;
  project_id: unknown;
  opportunity_id: unknown;
  requested_by_user_id: unknown;
  analysis_kind: unknown;
  analysis_spec: unknown;
  input_fingerprint: unknown;
  status: unknown;
  object_key: unknown;
  failure_reason: unknown;
  created_at: unknown;
  claimed_at: unknown;
  completed_at: unknown;
  updated_at: unknown;
};

type AnalyticsBundleGenerationInventoryRow = AnalyticsBundleGenerationRow & {
  project_name: unknown;
  project_color_tag: unknown;
};

export function createPostgresAnalyticsBundleGenerationStore(
  db: Queryable
): AnalyticsBundleGenerationStore {
  return {
    async isAnalyticsBundleGenerationAuthorized(input) {
      return analyticsGenerationAuthority(db, input);
    },
    async reserveAnalyticsBundleGeneration(input) {
      const initiator =
        input.initiating_authority === undefined
          ? null
          : ProjectJobInitiatorSchema.parse(input.initiating_authority);
      if (initiator !== null && initiator.user_id !== input.requested_by_user_id)
        throw new Error("analytics_job_initiator_mismatch");
      return runInTransaction(db, async (tx) => {
        const organizationId = input.billing_organization_id;
        if (organizationId !== undefined) {
          const ownership = await tx.query<{ id: string }>(
            `SELECT id FROM organizations WHERE id=$1 AND EXISTS(
              SELECT 1 FROM projects p WHERE p.id=$2 AND p.organization_id=$1
            ) FOR NO KEY UPDATE`,
            [organizationId, input.project_id]
          );
          if (ownership.rows[0] === undefined)
            throw new Error("analytics_bundle_admission_origin_unavailable");
        }
        await tx.query("SELECT debugbundle_assert_project_scope_write($1::uuid)", [
          input.project_id
        ]);
        const origins = await tx.query<{ origin_ids: string[] }>(
          "SELECT debugbundle_project_origins($1::uuid)::text[] AS origin_ids",
          [input.project_id]
        );
        const analysisScope = origins.rows[0]?.origin_ids ?? [input.project_id];
        const analysisSpec = normalizeAnalysisSpec(input.analysis_spec);
        const inputFingerprint = buildAnalyticsBundleInputFingerprint({
          opportunity_id: input.opportunity_id ?? null,
          analysis_kind: input.analysis_kind,
          analysis_spec: analysisSpec,
          ...(analysisScope.length > 1 ? { scope_origin_ids: analysisScope } : {})
        });
        const generationId = randomUUID();
        const inserted = await tx.query<AnalyticsBundleGenerationRow>(
          `
            INSERT INTO analytics_bundle_generations (
              id,
              project_id,
              opportunity_id,
              requested_by_user_id,
              initiating_authority,
              analysis_kind,
              analysis_spec,
              input_fingerprint,
              status,
              updated_at
            )
            VALUES (
              $1::uuid,
              $2::uuid,
              $3::uuid,
              $4::uuid,
              $8::jsonb,
              $5,
              $6::jsonb,
              $7,
              'pending',
              now()
            )
            ON CONFLICT (project_id, input_fingerprint) DO NOTHING
            RETURNING ${analyticsBundleGenerationSelectColumns()}
          `,
          [
            generationId,
            input.project_id,
            input.opportunity_id ?? null,
            input.requested_by_user_id ?? null,
            input.analysis_kind,
            JSON.stringify(analysisSpec),
            inputFingerprint,
            initiator === null ? null : JSON.stringify(initiator)
          ]
        );
        const insertedRow = inserted.rows[0];
        if (insertedRow !== undefined) {
          if (organizationId !== undefined)
            await chargeNewAnalyticsBundle(tx, organizationId, input.project_id, inputFingerprint);
          await syncOpportunityBundleState(tx, {
            opportunity_id: input.opportunity_id ?? null,
            status: "pending",
            object_key: null,
            failure_reason: null
          });
          const generation = mapAnalyticsBundleGenerationRow(insertedRow);
          if (organizationId !== undefined) await enqueueAnalyticsBundleGeneration(tx, generation);
          return generation;
        }

        const existing = await tx.query<AnalyticsBundleGenerationRow>(
          `
            SELECT ${analyticsBundleGenerationSelectColumns()}
            FROM analytics_bundle_generations
            WHERE project_id = $1::uuid
              AND input_fingerprint = $2
            LIMIT 1
          `,
          [input.project_id, inputFingerprint]
        );
        const existingRow = existing.rows[0];
        if (existingRow === undefined) {
          throw new Error("analytics_bundle_generation_reservation_race");
        }

        if (existingRow.status === "failed") {
          const retried = await tx.query<AnalyticsBundleGenerationRow>(
            `
              UPDATE analytics_bundle_generations
              SET
                requested_by_user_id = $2::uuid,
                initiating_authority = $5::jsonb,
                opportunity_id = $3::uuid,
                analysis_spec = $4::jsonb,
                status = 'pending',
                object_key = NULL,
                failure_reason = NULL,
                claimed_at = NULL,
                completed_at = NULL,
                updated_at = now()
              WHERE id = $1::uuid
                AND status = 'failed'
              RETURNING ${analyticsBundleGenerationSelectColumns()}
            `,
            [
              existingRow.generation_id,
              input.requested_by_user_id ?? null,
              input.opportunity_id ?? null,
              JSON.stringify(analysisSpec),
              initiator === null ? null : JSON.stringify(initiator)
            ]
          );
          const retriedRow = retried.rows[0];
          if (retriedRow !== undefined) {
            await syncOpportunityBundleState(tx, {
              opportunity_id: input.opportunity_id ?? null,
              status: "pending",
              object_key: null,
              failure_reason: null
            });
            const generation = mapAnalyticsBundleGenerationRow(retriedRow);
            if (organizationId !== undefined) await enqueueAnalyticsBundleGeneration(tx, generation);
            return generation;
          }

          const racedRetry = await tx.query<AnalyticsBundleGenerationRow>(
            `
              SELECT ${analyticsBundleGenerationSelectColumns()}
              FROM analytics_bundle_generations
              WHERE id = $1::uuid
              LIMIT 1
            `,
            [existingRow.generation_id]
          );
          const racedRetryRow = racedRetry.rows[0];
          if (racedRetryRow === undefined) {
            throw new Error("analytics_bundle_generation_retry_race");
          }
          return mapAnalyticsBundleGenerationRow(racedRetryRow);
        }

        return mapAnalyticsBundleGenerationRow(existingRow);
      });
    },

    async listAnalyticsBundleGenerationsForProject(input) {
      const limit = Math.min(Math.max(input.limit, 1), 100);
      const params: unknown[] = [input.project_id];
      const where = ["project_id=ANY(debugbundle_project_origins($1::uuid))"];

      appendAnalyticsBundleGenerationFilters(params, where, input);

      params.push(limit + 1);
      const result = await db.query<AnalyticsBundleGenerationRow>(
        `
          SELECT ${input.include_total === true && input.cursor === undefined ? "COUNT(*) OVER() AS total_count," : ""} ${analyticsBundleGenerationSelectColumns()}
          FROM analytics_bundle_generations
          WHERE ${where.join("\n            AND ")}
          ORDER BY created_at DESC, id DESC
          LIMIT $${params.length}
        `,
        params
      );

      const rows = result.rows.slice(0, limit).map(mapAnalyticsBundleGenerationRow);
      const overflow = result.rows[limit];
      const lastVisible = rows.at(-1);
      const next_cursor =
        overflow === undefined || lastVisible === undefined
          ? null
          : buildAnalyticsBundleGenerationCursor(lastVisible);

      return {
        bundles: rows,
        next_cursor,
        ...(input.include_total === true &&
        input.cursor === undefined &&
        (result.rows.length === 0 || result.rows[0]?.total_count !== undefined)
          ? {
              total_pages: Math.max(1, Math.ceil(Number(result.rows[0]?.total_count ?? 0) / limit)),
              total_count: Number(result.rows[0]?.total_count ?? 0)
            }
          : {})
      };
    },

    async listAnalyticsBundleGenerationsForOrganization(input) {
      const limit = Math.min(Math.max(input.limit, 1), 100);
      const params: unknown[] = [input.organization_id];
      const where = ["p.organization_id = $1::uuid"];
      appendActorProjectReadScope(params, where, input, "abg.project_id", "p.id");

      appendAnalyticsBundleGenerationFilters(params, where, input, "abg");

      params.push(limit + 1);
      const result = await db.query<AnalyticsBundleGenerationInventoryRow>(
        `
          SELECT
            ${input.include_total === true && input.cursor === undefined ? "COUNT(*) OVER() AS total_count," : ""}
            ${analyticsBundleGenerationSelectColumns("abg")},
            p.name AS project_name,
            p.color_tag AS project_color_tag
          FROM analytics_bundle_generations abg
          JOIN projects p ON p.id = debugbundle_canonical_project(abg.project_id)
          WHERE ${where.join("\n            AND ")}
          ORDER BY abg.created_at DESC, abg.id DESC
          LIMIT $${params.length}
        `,
        params
      );

      const rows = result.rows.slice(0, limit).map(mapAnalyticsBundleGenerationInventoryRow);
      const overflow = result.rows[limit];
      const lastVisible = rows.at(-1);
      const next_cursor =
        overflow === undefined || lastVisible === undefined
          ? null
          : buildAnalyticsBundleGenerationCursor(lastVisible);

      return {
        bundles: rows,
        next_cursor,
        ...(input.include_total === true &&
        input.cursor === undefined &&
        (result.rows.length === 0 || result.rows[0]?.total_count !== undefined)
          ? {
              total_pages: Math.max(1, Math.ceil(Number(result.rows[0]?.total_count ?? 0) / limit)),
              total_count: Number(result.rows[0]?.total_count ?? 0)
            }
          : {})
      };
    },

    async getAnalyticsBundleGenerationForProject(input) {
      const result = await db.query<AnalyticsBundleGenerationRow>(
        `
          SELECT ${analyticsBundleGenerationSelectColumns()}
          FROM analytics_bundle_generations
          WHERE project_id=ANY(debugbundle_project_origins($1::uuid))
            AND id = $2::uuid
          LIMIT 1
        `,
        [input.project_id, input.generation_id]
      );
      const row = result.rows[0];
      return row === undefined ? null : mapAnalyticsBundleGenerationRow(row);
    },

    async claimAnalyticsBundleGenerationForProject(input) {
      return runInTransaction(db, async (tx) => {
        const claimed = await tx.query<AnalyticsBundleGenerationRow>(
          `
            UPDATE analytics_bundle_generations
            SET
              status = 'running',
              claimed_at = $3::timestamptz,
              updated_at = $3::timestamptz,
              failure_reason = NULL
            WHERE project_id = $1::uuid
              AND id = $2::uuid
              AND status IN ('pending', 'running')
            RETURNING ${analyticsBundleGenerationSelectColumns()}
          `,
          [input.project_id, input.generation_id, input.claimed_at]
        );
        const row = claimed.rows[0];
        if (row === undefined) {
          return null;
        }

        const record = mapAnalyticsBundleGenerationRow(row);
        await syncOpportunityBundleState(tx, {
          opportunity_id: record.opportunity_id,
          status: "running",
          object_key: record.object_key,
          failure_reason: null
        });
        return { ...record, scope_origin_ids: row.scope_origin_ids ?? [record.project_id] };
      });
    },

    async claimPendingAnalyticsBundleGeneration(input) {
      return runInTransaction(db, async (tx) => {
        const claimed = await tx.query<AnalyticsBundleGenerationRow>(
          `
            WITH next_generation AS (
              SELECT id
              FROM analytics_bundle_generations
              WHERE status = 'pending'
              ORDER BY created_at ASC, id ASC
              FOR UPDATE SKIP LOCKED
              LIMIT 1
            )
            UPDATE analytics_bundle_generations abg
            SET
              status = 'running',
              claimed_at = $1::timestamptz,
              updated_at = $1::timestamptz,
              failure_reason = NULL
            FROM next_generation
            WHERE abg.id = next_generation.id
            RETURNING ${analyticsBundleGenerationSelectColumns("abg")}
          `,
          [input.claimed_at]
        );
        const row = claimed.rows[0];
        if (row === undefined) {
          return null;
        }

        const record = mapAnalyticsBundleGenerationRow(row);
        await syncOpportunityBundleState(tx, {
          opportunity_id: record.opportunity_id,
          status: "running",
          object_key: record.object_key,
          failure_reason: null
        });
        return { ...record, scope_origin_ids: row.scope_origin_ids ?? [record.project_id] };
      });
    },

    async markAnalyticsBundleGenerationCompleted(input) {
      return runInTransaction(db, async (tx) => {
        if (!(await analyticsGenerationAuthority(tx, input))) return null;
        const objectKey = buildAnalyticsBundleObjectKey(input.project_id, input.generation_id);
        const completed = await tx.query<AnalyticsBundleGenerationRow>(
          `
            UPDATE analytics_bundle_generations
            SET
              status = 'completed',
              object_key = $3,
              failure_reason = NULL,
              completed_at = $4::timestamptz,
              updated_at = $4::timestamptz
            WHERE project_id = $1::uuid
              AND id = $2::uuid
            RETURNING ${analyticsBundleGenerationSelectColumns()}
          `,
          [input.project_id, input.generation_id, objectKey, input.completed_at]
        );
        const row = completed.rows[0];
        if (row === undefined) {
          return null;
        }

        const record = mapAnalyticsBundleGenerationRow(row);
        await syncOpportunityBundleState(tx, {
          opportunity_id: record.opportunity_id,
          status: "completed",
          object_key: record.object_key,
          failure_reason: null
        });
        return record;
      });
    },

    async markAnalyticsBundleGenerationFailed(input) {
      return runInTransaction(db, async (tx) => {
        const failed = await tx.query<AnalyticsBundleGenerationRow>(
          `
            UPDATE analytics_bundle_generations
            SET
              status = 'failed',
              failure_reason = $3,
              object_key = CASE WHEN $5::boolean THEN $6 ELSE object_key END,
              completed_at = NULL,
              updated_at = $4::timestamptz
            WHERE project_id = $1::uuid
              AND id = $2::uuid
            RETURNING ${analyticsBundleGenerationSelectColumns()}
          `,
          [
            input.project_id,
            input.generation_id,
            input.reason,
            input.failed_at,
            input.object_write_attempted ?? false,
            buildAnalyticsBundleObjectKey(input.project_id, input.generation_id)
          ]
        );
        const row = failed.rows[0];
        if (row === undefined) {
          return null;
        }

        const record = mapAnalyticsBundleGenerationRow(row);
        await syncOpportunityBundleState(tx, {
          opportunity_id: record.opportunity_id,
          status: "failed",
          object_key: record.object_key,
          failure_reason: record.failure_reason
        });
        return record;
      });
    }
  };
}

async function analyticsGenerationAuthority(
  db: Queryable,
  input: { project_id: string; generation_id: string }
): Promise<boolean> {
  const result = await db.query<{ initiating_authority: unknown; scope_origin_ids: string[] }>(
    "SELECT initiating_authority,COALESCE(scope_origin_ids,ARRAY[project_id])::text[] AS scope_origin_ids FROM analytics_bundle_generations WHERE project_id=$1::uuid AND id=$2::uuid",
    [input.project_id, input.generation_id]
  );
  const row = result.rows[0];
  if (row === undefined) return false;
  if (row.initiating_authority == null) return true;
  return isProjectJobInitiatorAuthorized(db, {
    project_id: input.project_id,
    origin_project_ids: row.scope_origin_ids,
    initiator: row.initiating_authority
  });
}

function appendAnalyticsBundleGenerationFilters(
  params: unknown[],
  where: string[],
  input: AnalyticsBundleGenerationListFilters & {
    cursor?: { created_at: string; generation_id: string } | undefined;
  },
  tableAlias?: string
): void {
  const prefix = tableAlias === undefined ? "" : `${tableAlias}.`;

  if (input.status !== undefined) {
    params.push(input.status);
    where.push(`${prefix}status = $${params.length}`);
  }

  if (input.analysis_kind !== undefined) {
    params.push(input.analysis_kind);
    where.push(`${prefix}analysis_kind = $${params.length}`);
  }

  if (input.service !== undefined) {
    params.push(input.service);
    where.push(`${prefix}analysis_spec #>> '{filters,service}' = $${params.length}`);
  }

  if (input.environment !== undefined) {
    params.push(input.environment);
    where.push(`${prefix}analysis_spec #>> '{filters,environment}' = $${params.length}`);
  }

  if (input.from !== undefined) {
    params.push(input.from);
    where.push(`${prefix}created_at >= $${params.length}::timestamptz`);
  }

  if (input.to !== undefined) {
    params.push(input.to);
    where.push(`${prefix}created_at <= $${params.length}::timestamptz`);
  }

  if (input.cursor !== undefined) {
    params.push(input.cursor.created_at, input.cursor.generation_id);
    const createdAtIndex = params.length - 1;
    const idIndex = params.length;
    where.push(
      `(${prefix}created_at, ${prefix}id) < ($${createdAtIndex}::timestamptz, $${idIndex}::uuid)`
    );
  }
}

export function buildAnalyticsBundleInputFingerprint(input: {
  opportunity_id?: string | null | undefined;
  analysis_kind: AnalyticsBundleAnalysisKind;
  analysis_spec?: Record<string, unknown> | undefined;
  scope_origin_ids?: string[];
}): string {
  const digest = createHash("sha256")
    .update(
      stableSerialize({
        schema: "analytics_bundle_generation_input.v1",
        opportunity_id: input.opportunity_id ?? null,
        analysis_kind: input.analysis_kind,
        analysis_spec: normalizeAnalysisSpec(input.analysis_spec),
        ...(input.scope_origin_ids ? { scope_origin_ids: input.scope_origin_ids } : {})
      })
    )
    .digest("hex");

  return `sha256:${digest}`;
}

export function buildAnalyticsBundleGenerationCursor(record: {
  generation_id: string;
  created_at: string;
}): string {
  return `${record.created_at}|${record.generation_id}`;
}

function analyticsBundleGenerationSelectColumns(tableAlias?: string): string {
  const prefix = tableAlias === undefined ? "" : `${tableAlias}.`;
  return `
    ${prefix}id::text AS generation_id,
    ${prefix}project_id::text AS project_id,
    ${prefix}opportunity_id::text AS opportunity_id,
    ${prefix}requested_by_user_id::text AS requested_by_user_id,
    ${prefix}analysis_kind,
    ${prefix}analysis_spec,
    ${prefix}input_fingerprint,
    ${prefix}scope_origin_ids,
    ${prefix}initiating_authority,
    ${prefix}status,
    ${prefix}object_key,
    ${prefix}failure_reason,
    ${prefix}created_at,
    ${prefix}claimed_at,
    ${prefix}completed_at,
    ${prefix}updated_at
  `;
}

async function syncOpportunityBundleState(
  db: Queryable,
  input: {
    opportunity_id: string | null;
    status: Exclude<AnalyticsBundleGenerationStatus, "pending"> | "pending";
    object_key: string | null;
    failure_reason: string | null;
  }
): Promise<void> {
  if (input.opportunity_id === null) {
    return;
  }

  await db.query(
    `
      UPDATE analytics_opportunities
      SET
        bundle_status = $2,
        bundle_object_key = $3,
        bundle_failure_reason = $4,
        updated_at = now()
      WHERE id = $1::uuid
    `,
    [input.opportunity_id, input.status, input.object_key, input.failure_reason]
  );
}

function mapAnalyticsBundleGenerationRow(
  row: AnalyticsBundleGenerationRow
): AnalyticsBundleGenerationRecord {
  return {
    ...(row.initiating_authority == null ? {} : { initiating_authority: row.initiating_authority }),
    generation_id: toNonEmptyString(row.generation_id, "00000000-0000-0000-0000-000000000000"),
    project_id: toNonEmptyString(row.project_id, "00000000-0000-0000-0000-000000000000"),
    opportunity_id: toNullableString(row.opportunity_id),
    requested_by_user_id: toNullableString(row.requested_by_user_id),
    analysis_kind: toNonEmptyString(
      row.analysis_kind,
      "usage_summary"
    ) as AnalyticsBundleAnalysisKind,
    analysis_spec: normalizeAnalysisSpec(row.analysis_spec),
    input_fingerprint: toNonEmptyString(
      row.input_fingerprint,
      buildAnalyticsBundleInputFingerprint({
        analysis_kind: "usage_summary",
        analysis_spec: {}
      })
    ),
    status: toNonEmptyString(row.status, "pending") as AnalyticsBundleGenerationStatus,
    object_key: toNullableString(row.object_key),
    failure_reason: toNullableString(row.failure_reason),
    created_at: toIsoString(row.created_at),
    claimed_at: toNullableIsoString(row.claimed_at),
    completed_at: toNullableIsoString(row.completed_at),
    updated_at: toIsoString(row.updated_at)
  };
}

function mapAnalyticsBundleGenerationInventoryRow(
  row: AnalyticsBundleGenerationInventoryRow
): AnalyticsBundleGenerationInventoryRecord {
  return {
    ...mapAnalyticsBundleGenerationRow(row),
    project_name: toNonEmptyString(row.project_name, "Unknown project"),
    project_color_tag: toNullableString(row.project_color_tag)
  };
}

function normalizeAnalysisSpec(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    return {};
  }

  return value;
}

function stableSerialize(value: unknown): string {
  if (value === undefined) {
    return "null";
  }

  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(",")}]`;
  }

  const entries = Object.entries(value)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));

  return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${stableSerialize(entryValue)}`).join(",")}}`;
}

function toNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function toNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }

  return new Date(0).toISOString();
}

function toNullableIsoString(value: unknown): string | null {
  return value === null || value === undefined ? null : toIsoString(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
