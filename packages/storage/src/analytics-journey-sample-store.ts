import type { AnalyticsJourneySampleMetadata } from "../../shared-types/src/analytics-journey-samples.js";
import type { Queryable } from "./types.js";

export type AnalyticsJourneySampleRecord = AnalyticsJourneySampleMetadata & {
  object_key: string;
  /** Internal project-scoped subject hash used only for correlation-safe sample selection. */
  correlation_session_hash: string | null;
};

export interface AnalyticsJourneySamplesCursor {
  last_seen_at: string;
  sample_id: string;
}

export interface AnalyticsJourneySampleStore {
  reserveAnalyticsJourneySample(input: AnalyticsJourneySampleRecord): Promise<"created" | "pending" | "exists">;
  recordAnalyticsJourneySample(
    input: AnalyticsJourneySampleRecord
  ): Promise<AnalyticsJourneySampleRecord>;
  deleteAnalyticsJourneySampleForProject(input: {
    project_id: string;
    sample_id: string;
  }): Promise<void>;
  listAnalyticsJourneySamplesForProject(input: {
    project_id: string;
    service?: string | undefined;
    environment?: string | undefined;
    tag?: string | undefined;
    include_total?: boolean | undefined;
    cursor?: AnalyticsJourneySamplesCursor | undefined;
    limit: number;
    now: string;
  }): Promise<{
    samples: AnalyticsJourneySampleRecord[];
    next_cursor: string | null;
    total_pages?: number;
    total_count?: number;
  }>;
  getAnalyticsJourneySampleForProject(input: {
    project_id: string;
    origin_project_ids?: string[];
    sample_id: string;
    now: string;
  }): Promise<AnalyticsJourneySampleRecord | null>;
}

type AnalyticsJourneySampleRow = {
  total_count?: unknown;
  sample_id: string;
  project_id: string;
  service: string;
  environment: string;
  session_id_hash: string;
  correlation_session_hash: string | null;
  visitor_id_hash: string | null;
  analysis_tags: string[];
  first_seen_at: string;
  last_seen_at: string;
  dimensions_summary: Record<string, unknown>;
  object_key: string;
  has_artifact: boolean;
  expires_at: string;
  created_at: string;
};

export function buildAnalyticsJourneySamplesCursor(input: {
  last_seen_at: string;
  sample_id: string;
}): string {
  return `${input.last_seen_at}|${input.sample_id}`;
}

export function createPostgresAnalyticsJourneySampleStore(
  db: Queryable
): AnalyticsJourneySampleStore {
  function toIsoString(value: string): string {
    const timestamp = new Date(value);
    if (Number.isNaN(timestamp.getTime())) {
      throw new Error("analytics_journey_sample_invalid_timestamp");
    }
    return timestamp.toISOString();
  }

  function toRecord(row: AnalyticsJourneySampleRow): AnalyticsJourneySampleRecord {
    return {
      sample_id: row.sample_id,
      project_id: row.project_id,
      service: row.service === "" ? null : row.service,
      environment: row.environment === "" ? null : row.environment,
      session_id_hash: row.session_id_hash,
      correlation_session_hash: row.correlation_session_hash,
      visitor_id_hash: row.visitor_id_hash,
      analysis_tags: row.analysis_tags,
      first_seen_at: toIsoString(row.first_seen_at),
      last_seen_at: toIsoString(row.last_seen_at),
      dimensions_summary: row.dimensions_summary,
      has_artifact: row.has_artifact,
      object_key: row.object_key,
      expires_at: toIsoString(row.expires_at),
      created_at: toIsoString(row.created_at)
    };
  }

  async function listAnalyticsJourneySamplesForProject(input: {
    project_id: string;
    service?: string | undefined;
    environment?: string | undefined;
    tag?: string | undefined;
    include_total?: boolean | undefined;
    cursor?: AnalyticsJourneySamplesCursor | undefined;
    limit: number;
    now: string;
  }): Promise<{
    samples: AnalyticsJourneySampleRecord[];
    next_cursor: string | null;
    total_pages?: number;
    total_count?: number;
  }> {
    const params: unknown[] = [input.project_id, input.now];
    const where = [
      "project_id=ANY(debugbundle_project_origins($1::uuid))",
      "expires_at > $2::timestamptz",
      "has_artifact = true"
    ];

    if (input.service !== undefined) {
      params.push(input.service);
      where.push(`debugbundle_service_matches($1::uuid,project_id,service,$${params.length})`);
    }
    if (input.environment !== undefined) {
      params.push(input.environment);
      where.push(`environment = $${params.length}`);
    }
    if (input.tag !== undefined) {
      params.push(input.tag);
      where.push(`analysis_tags @> ARRAY[$${params.length}]::text[]`);
    }
    if (input.cursor !== undefined) {
      params.push(input.cursor.last_seen_at, input.cursor.sample_id);
      where.push(
        `(last_seen_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`
      );
    }

    params.push(input.limit + 1);
    const result = await db.query<AnalyticsJourneySampleRow>(
      `
        SELECT
          ${input.include_total === true && input.cursor === undefined ? "COUNT(*) OVER() AS total_count," : ""}
          id::text AS sample_id,
          project_id::text AS project_id,
          service,
          environment,
          session_id_hash,
          correlation_session_hash,
          visitor_id_hash,
          analysis_tags,
          first_seen_at::text AS first_seen_at,
          last_seen_at::text AS last_seen_at,
          dimensions_summary,
          s3_object_key AS object_key,
          has_artifact,
          expires_at::text AS expires_at,
          created_at::text AS created_at
        FROM analytics_journey_samples
        WHERE ${where.join("\n          AND ")}
        ORDER BY last_seen_at DESC, id DESC
        LIMIT $${params.length}
      `,
      params
    );

    const records = result.rows.map(toRecord);
    const visible = records.slice(0, input.limit);
    const overflow = records[input.limit];
    const lastVisible = visible.at(-1);

    return {
      samples: visible,
      next_cursor:
        overflow === undefined || lastVisible === undefined
          ? null
          : buildAnalyticsJourneySamplesCursor({
              last_seen_at: lastVisible.last_seen_at,
              sample_id: lastVisible.sample_id
            }),
      ...(input.include_total === true &&
      input.cursor === undefined &&
      (result.rows.length === 0 || result.rows[0]?.total_count !== undefined)
        ? {
            total_count: Number(result.rows[0]?.total_count ?? 0),
            total_pages: Math.max(
              1,
              Math.ceil(Number(result.rows[0]?.total_count ?? 0) / input.limit)
            )
          }
        : {})
    };
  }

  return {
    async reserveAnalyticsJourneySample(input) {
      const result = await db.query<{ sample_id: string }>(
        `
          INSERT INTO analytics_journey_samples (
            id,
            project_id,
            service,
            environment,
            session_id_hash,
            correlation_session_hash,
            visitor_id_hash,
            analysis_tags,
            first_seen_at,
            last_seen_at,
            dimensions_summary,
            s3_object_key,
            has_artifact,
            expires_at,
            created_at
          )
          VALUES (
            $1::uuid,
            $2::uuid,
            $3,
            $4,
            $5,
            $6,
            $7,
            $8::text[],
            $9::timestamptz,
            $10::timestamptz,
            $11::jsonb,
            $12,
            false,
            $13::timestamptz,
            $14::timestamptz
          )
          ON CONFLICT (id) DO NOTHING
          RETURNING id::text AS sample_id
        `,
        [
          input.sample_id,
          input.project_id,
          input.service ?? "",
          input.environment ?? "",
          input.session_id_hash,
          input.correlation_session_hash,
          input.visitor_id_hash,
          input.analysis_tags,
          input.first_seen_at,
          input.last_seen_at,
          JSON.stringify(input.dimensions_summary),
          input.object_key,
          input.expires_at,
          input.created_at
        ]
      );

      if (result.rows.length > 0) return "created";
      const retained = await db.query<{ has_artifact: boolean }>(
        "SELECT has_artifact FROM analytics_journey_samples WHERE id=$1 AND project_id=$2",
        [input.sample_id, input.project_id]
      );
      return retained.rows[0]?.has_artifact === true ? "exists" : "pending";
    },

    async recordAnalyticsJourneySample(input) {
      const result = await db.query<AnalyticsJourneySampleRow>(
        `
          INSERT INTO analytics_journey_samples (
            id,
            project_id,
            service,
            environment,
            session_id_hash,
            correlation_session_hash,
            visitor_id_hash,
            analysis_tags,
            first_seen_at,
            last_seen_at,
            dimensions_summary,
            s3_object_key,
            has_artifact,
            expires_at,
            created_at
          )
          VALUES (
            $1::uuid,
            $2::uuid,
            $3,
            $4,
            $5,
            $6,
            $7,
            $8::text[],
            $9::timestamptz,
            $10::timestamptz,
            $11::jsonb,
            $12,
            true,
            $13::timestamptz,
            $14::timestamptz
          )
          ON CONFLICT (id) DO UPDATE
          SET
            service = EXCLUDED.service,
            environment = EXCLUDED.environment,
            correlation_session_hash = COALESCE(
              analytics_journey_samples.correlation_session_hash,
              EXCLUDED.correlation_session_hash
            ),
            visitor_id_hash = COALESCE(analytics_journey_samples.visitor_id_hash, EXCLUDED.visitor_id_hash),
            analysis_tags = (
              SELECT ARRAY(
                SELECT DISTINCT tag
                FROM unnest(analytics_journey_samples.analysis_tags || EXCLUDED.analysis_tags) AS tag
                ORDER BY tag
              )
            ),
            first_seen_at = LEAST(analytics_journey_samples.first_seen_at, EXCLUDED.first_seen_at),
            last_seen_at = GREATEST(analytics_journey_samples.last_seen_at, EXCLUDED.last_seen_at),
            dimensions_summary = analytics_journey_samples.dimensions_summary || EXCLUDED.dimensions_summary,
            s3_object_key = EXCLUDED.s3_object_key,
            has_artifact = true,
            expires_at = GREATEST(analytics_journey_samples.expires_at, EXCLUDED.expires_at)
          RETURNING
            id::text AS sample_id,
            project_id::text AS project_id,
            service,
            environment,
            session_id_hash,
            correlation_session_hash,
            visitor_id_hash,
            analysis_tags,
            first_seen_at::text AS first_seen_at,
            last_seen_at::text AS last_seen_at,
            dimensions_summary,
            s3_object_key AS object_key,
            has_artifact,
            expires_at::text AS expires_at,
            created_at::text AS created_at
        `,
        [
          input.sample_id,
          input.project_id,
          input.service ?? "",
          input.environment ?? "",
          input.session_id_hash,
          input.correlation_session_hash,
          input.visitor_id_hash,
          input.analysis_tags,
          input.first_seen_at,
          input.last_seen_at,
          JSON.stringify(input.dimensions_summary),
          input.object_key,
          input.expires_at,
          input.created_at
        ]
      );

      const row = result.rows[0];
      if (row === undefined) {
        throw new Error("analytics_journey_sample_record_failed");
      }

      return toRecord(row);
    },

    async deleteAnalyticsJourneySampleForProject(input) {
      await db.query(
        `
          DELETE FROM analytics_journey_samples
          WHERE project_id = $1::uuid
            AND id = $2::uuid
        `,
        [input.project_id, input.sample_id]
      );
    },

    listAnalyticsJourneySamplesForProject,

    async getAnalyticsJourneySampleForProject(input) {
      const result = await db.query<AnalyticsJourneySampleRow>(
        `
          SELECT
            id::text AS sample_id,
            project_id::text AS project_id,
            service,
            environment,
            session_id_hash,
            correlation_session_hash,
            visitor_id_hash,
            analysis_tags,
            first_seen_at::text AS first_seen_at,
            last_seen_at::text AS last_seen_at,
            dimensions_summary,
            s3_object_key AS object_key,
            has_artifact,
            expires_at::text AS expires_at,
            created_at::text AS created_at
          FROM analytics_journey_samples
          WHERE project_id=ANY(debugbundle_project_origins($1::uuid))
            AND ($4::uuid[] IS NULL OR project_id=ANY($4::uuid[]))
            AND id = $2::uuid
            AND expires_at > $3::timestamptz
            AND has_artifact = true
        `,
        [input.project_id, input.sample_id, input.now, input.origin_project_ids ?? null]
      );

      return result.rows[0] === undefined ? null : toRecord(result.rows[0]);
    }
  };
}
