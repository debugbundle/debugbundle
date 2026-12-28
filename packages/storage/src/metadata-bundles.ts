import {
  reserveMeteredBundleRequest,
  type BundleRequestAllowance,
  type ReservedBundleGenerationRow
} from "./bundle-request-admission.js";
import { randomUUID } from "node:crypto";
import { createEvidenceContextReader } from "./evidence-context-reader.js";
import { pruneRetainedBundleOwnersForProject } from "./retained-bundle-pruning.js";
import type {
  BuildBundleJob,
  BundleBuildContext,
  IncidentEventReference,
  LogEventCandidateReference,
  PostgresMetadataStore,
  ProbeEventCandidateReference,
  RequestEventCandidateReference,
  Queryable
} from "./types.js";

export function createMetadataBundles(
  db: Queryable
): Pick<
  PostgresMetadataStore,
  | "getBundleBuildContext"
  | "getDeploymentForServiceAt"
  | "hasBundleGenerationForSourceEvent"
  | "markBundleGenerationFailure"
  | "pruneRetainedBundleOwnersForProject"
  | "reserveBundleGeneration"
  | "listIncidentEventReferences"
  | "listProbeEventCandidatesForServiceWindow"
  | "listLogEventCandidatesForServiceWindow"
  | "listRequestEventCandidatesForServiceWindow"
  | "listCrossServiceTraceCandidates"
  | "listEvidenceContextCandidates"
> {
  return {
    ...createEvidenceContextReader(db),
    async getDeploymentForServiceAt(input) {
      const result = await db.query<{
        commit_sha: string;
        deploy_version: string;
        branch: string;
        deployed_at: string;
        previous_commit_sha?: string | null;
        previous_deploy_version?: string | null;
        github_repo_full_name?: string | null;
      }>(
        `
        SELECT
          d.commit_sha,
          d.version AS deploy_version,
          d.branch,
          d.deployed_at::text AS deployed_at,
          (
            SELECT prev.commit_sha
            FROM deployments prev
            WHERE prev.project_id = d.project_id
              AND prev.service_id = d.service_id
              AND prev.environment = d.environment
              AND (prev.deployed_at < d.deployed_at OR (prev.deployed_at = d.deployed_at AND prev.source_event_id < d.source_event_id))
            ORDER BY prev.deployed_at DESC, prev.source_event_id DESC
            LIMIT 1
          ) AS previous_commit_sha,
          (
            SELECT prev.version
            FROM deployments prev
            WHERE prev.project_id = d.project_id
              AND prev.service_id = d.service_id
              AND prev.environment = d.environment
              AND (prev.deployed_at < d.deployed_at OR (prev.deployed_at = d.deployed_at AND prev.source_event_id < d.source_event_id))
            ORDER BY prev.deployed_at DESC, prev.source_event_id DESC
            LIMIT 1
          ) AS previous_deploy_version,
          (
            SELECT pgr.repo_owner || '/' || pgr.repo_name
            FROM project_github_repos pgr
            WHERE pgr.project_id = ANY(debugbundle_project_origins(debugbundle_canonical_project(d.project_id)))
            ORDER BY (pgr.project_id = d.project_id) DESC, pgr.created_at ASC, pgr.id ASC
            LIMIT 1
          ) AS github_repo_full_name
        FROM deployments d
        WHERE d.project_id = $1 AND d.service_id = $2 AND d.environment = $3
          AND d.deployed_at <= $4::timestamptz
        ORDER BY d.deployed_at DESC, d.source_event_id DESC
        LIMIT 1
      `,
        [input.project_id, input.service_id, input.environment, input.occurred_at]
      );
      return result.rows[0] ?? null;
    },
    async getBundleBuildContext(input): Promise<BundleBuildContext | null> {
      const result = await db.query<BundleBuildContext & Record<string, unknown>>(
        `
          SELECT
            i.id::text AS incident_id,
            i.project_id::text AS project_id,
            i.service_id::text AS service_id,
            COALESCE(s.name, 'unknown') AS service_name,
            s.runtime AS service_runtime,
            s.framework AS service_framework,
            i.environment,
            i.fingerprint,
            i.title,
            i.severity,
            i.first_seen_at::text AS first_seen_at,
            i.last_seen_at::text AS last_seen_at,
            i.occurrence_count,
            CASE WHEN i.fingerprint_version = 'v3' THEN (
              SELECT jsonb_build_object(
                'items', COALESCE(jsonb_agg(
                  jsonb_build_object('route', route, 'occurrences', occurrences)
                  ORDER BY occurrences DESC, route COLLATE "C" ASC
                ), '[]'::jsonb),
                'recorded_occurrences', COALESCE(MAX(recorded), 0),
                'unattributed_occurrences', GREATEST(0, i.occurrence_count - COALESCE(MAX(recorded), 0)),
                'omitted_routes', GREATEST(0, COALESCE(MAX(total_routes), 0) - 20),
                'coverage', 'occurrence_metadata'
              )
              FROM (
                SELECT resource_route AS route, COUNT(*) AS occurrences,
                  SUM(COUNT(*)) OVER () AS recorded, COUNT(*) OVER () AS total_routes
                FROM incident_events resource_events
                WHERE resource_events.incident_id = i.id AND resource_route IS NOT NULL
                GROUP BY resource_route
                ORDER BY COUNT(*) DESC, resource_route COLLATE "C" ASC
                LIMIT 20
              ) resource_summary
            ) END AS resource_routes,
            COALESCE(
              ARRAY_AGG(DISTINCT ie.event_type ORDER BY ie.event_type)
                FILTER (WHERE ie.event_type IS NOT NULL),
              ARRAY[]::text[]
            ) AS source_event_types
          FROM incidents i
          LEFT JOIN services s ON s.id = i.service_id
          LEFT JOIN incident_events ie ON ie.incident_id = i.id
          WHERE i.project_id = $1
            AND i.id = $2
          GROUP BY
            i.id,
            i.project_id,
            i.service_id,
            s.name,
            s.runtime,
            s.framework,
            i.environment,
            i.fingerprint,
            i.fingerprint_version,
            i.title,
            i.severity,
            i.first_seen_at,
            i.last_seen_at,
            i.occurrence_count
          LIMIT 1
        `,
        [input.project_id, input.incident_id]
      );

      const row = result.rows[0];
      if (row === undefined) return null;
      // One statement keeps incident totals and bounded route counts on the same database snapshot.
      const { resource_routes, ...context } = row;
      return resource_routes == null ? context : { ...context, resource_routes };
    },

    async hasBundleGenerationForSourceEvent(input): Promise<boolean> {
      const result = await db.query<{ exists: boolean }>(
        `
          SELECT EXISTS(
            SELECT 1
            FROM bundle_generations
            WHERE incident_id = $1
              AND source_event_id = $2
          ) AS exists
        `,
        [input.incident_id, input.event_id]
      );

      return result.rows[0]?.exists ?? false;
    },

    async markBundleGenerationFailure(input): Promise<void> {
      await db.query(
        `
          UPDATE incidents
          SET
            bundle_failure_reason = $2,
            updated_at = now()
          WHERE id = $1
        `,
        [input.incident_id, input.reason]
      );
    },

    async pruneRetainedBundleOwnersForProject(input) {
      return pruneRetainedBundleOwnersForProject(db, input);
    },

    async reserveBundleGeneration(input): Promise<{
      generation_number: number;
      created_at: string;
      updated_at: string;
      source_event_id: string;
      source_occurred_at: string;
      trigger: BuildBundleJob["trigger"];
      monthly_allowance?: BundleRequestAllowance;
    }> {
      type ReservationRow = ReservedBundleGenerationRow<BuildBundleJob["trigger"]>;
      const persist = async (
        tx: Queryable,
        candidateId: string
      ): Promise<ReservationRow | undefined> => {
        const result = await tx.query<ReservationRow>(
          `
            WITH reserved AS (
              UPDATE incidents
              SET
                bundle_generation_number = CASE
                  WHEN bundle_source_event_id = $2::uuid THEN bundle_generation_number
                  WHEN bundle_source_occurred_at IS NOT NULL AND bundle_source_occurred_at > $3::timestamptz
                    THEN bundle_generation_number
                  ELSE GREATEST(bundle_generation_number, 0) + 1
                END,
                bundle_created_at = CASE
                  WHEN bundle_source_event_id = $2::uuid AND bundle_created_at IS NOT NULL THEN bundle_created_at
                  WHEN bundle_source_occurred_at IS NOT NULL AND bundle_source_occurred_at > $3::timestamptz
                    THEN bundle_created_at
                  ELSE now()
                END,
                bundle_updated_at = CASE
                  WHEN bundle_source_event_id = $2::uuid AND bundle_updated_at IS NOT NULL THEN bundle_updated_at
                  WHEN bundle_source_occurred_at IS NOT NULL AND bundle_source_occurred_at > $3::timestamptz
                    THEN bundle_updated_at
                  ELSE now()
                END,
                bundle_source_event_id = CASE
                  WHEN bundle_source_occurred_at IS NOT NULL AND bundle_source_occurred_at > $3::timestamptz
                    THEN bundle_source_event_id
                  ELSE $2::uuid
                END,
                bundle_source_occurred_at = CASE
                  WHEN bundle_source_occurred_at IS NOT NULL AND bundle_source_occurred_at > $3::timestamptz
                    THEN bundle_source_occurred_at
                  ELSE $3::timestamptz
                END,
                bundle_trigger = CASE
                  WHEN bundle_source_occurred_at IS NOT NULL AND bundle_source_occurred_at > $3::timestamptz
                    THEN bundle_trigger
                  ELSE $4
                END,
                bundle_failure_reason = NULL,
                updated_at = now()
              WHERE id = $1
              RETURNING
                project_id::text AS project_id,
                id::text AS incident_id,
                bundle_generation_number AS generation_number,
                bundle_created_at::text AS created_at,
                bundle_updated_at::text AS updated_at,
                bundle_source_event_id::text AS source_event_id,
                bundle_source_occurred_at::text AS source_occurred_at,
                bundle_trigger AS trigger
            ),
            persisted AS (
              INSERT INTO bundle_generations (
                id,
                project_id,
                incident_id,
                bundle_type,
                generation_number,
                source_event_id,
                source_occurred_at,
                trigger,
                created_at,
                updated_at
              )
              SELECT
                $5::uuid,
                reserved.project_id::uuid,
                reserved.incident_id::uuid,
                'failure',
                reserved.generation_number,
                reserved.source_event_id::uuid,
                reserved.source_occurred_at::timestamptz,
                reserved.trigger,
                reserved.created_at::timestamptz,
                reserved.updated_at::timestamptz
              FROM reserved
              ON CONFLICT (incident_id, source_event_id)
              WHERE incident_id IS NOT NULL
              DO UPDATE SET
                generation_number = EXCLUDED.generation_number,
                trigger = EXCLUDED.trigger,
                updated_at = EXCLUDED.updated_at
              RETURNING id::text AS generation_id
            )
            SELECT
              (SELECT generation_id FROM persisted) AS generation_id,
              reserved.project_id,
              reserved.generation_number,
              reserved.created_at,
              reserved.updated_at,
              reserved.source_event_id,
              reserved.source_occurred_at,
              reserved.trigger
            FROM reserved
          `,
          [input.incident_id, input.event_id, input.occurred_at, input.trigger, candidateId]
        );

        return result.rows[0];
      };
      const { row, allowance } = input.enforce_monthly_allowance
        ? await reserveMeteredBundleRequest(
            db,
            { table: "incidents", id: input.incident_id },
            persist
          )
        : { row: await persist(db, randomUUID()), allowance: undefined };

      if (row === undefined) {
        throw new Error("bundle_generation_reserve_failed");
      }

      return {
        generation_number: row.generation_number,
        created_at: row.created_at,
        updated_at: row.updated_at,
        source_event_id: row.source_event_id,
        source_occurred_at: row.source_occurred_at,
        trigger: row.trigger,
        ...(allowance === undefined ? {} : { monthly_allowance: allowance })
      };
    },

    async listIncidentEventReferences(input): Promise<IncidentEventReference[]> {
      const result = await db.query<IncidentEventReference & Record<string, unknown>>(
        `
          SELECT
            ie.event_id,
            ie.event_type,
            ie.event_class,
            ie.occurred_at::text AS occurred_at
          FROM incident_events ie
          WHERE ie.incident_id = $1
            AND ie.is_sampled = true
          ORDER BY ie.occurred_at ASC, ie.event_id ASC
        `,
        [input.incident_id]
      );

      return result.rows;
    },

    async listProbeEventCandidatesForServiceWindow(input): Promise<ProbeEventCandidateReference[]> {
      const result = await db.query<ProbeEventCandidateReference & Record<string, unknown>>(
        `
          SELECT event_id, occurred_at FROM (
            SELECT
              ie.event_id,
              ie.occurred_at::text AS occurred_at
            FROM incident_events ie
            JOIN incidents i ON i.id = ie.incident_id
            LEFT JOIN services s ON s.id = i.service_id
            WHERE i.project_id = $1
              AND i.environment = $2
              AND COALESCE(s.name, 'unknown') = ANY(debugbundle_service_input_names($1,$3))
              AND ie.event_type = 'probe_event'
              AND ie.occurred_at >= $4::timestamptz
              AND ie.occurred_at <= $5::timestamptz
            UNION
            SELECT
              ice.event_id,
              ice.occurred_at::text AS occurred_at
            FROM incident_context_events ice
            WHERE ice.project_id = $1
              AND ice.environment = $2
              AND ice.service_name = ANY(debugbundle_service_input_names($1,$3))
              AND ice.event_type = 'probe_event'
              AND ice.occurred_at >= $4::timestamptz
              AND ice.occurred_at <= $5::timestamptz
              AND ice.expires_at > now()
          ) candidates
          ORDER BY occurred_at ASC, event_id ASC
          LIMIT 100
        `,
        [
          input.project_id,
          input.environment,
          input.service_name,
          input.window_start,
          input.window_end
        ]
      );

      return result.rows;
    },

    async listLogEventCandidatesForServiceWindow(input): Promise<LogEventCandidateReference[]> {
      const result = await db.query<LogEventCandidateReference & Record<string, unknown>>(
        `
          SELECT event_id, occurred_at FROM (
            SELECT
              ie.event_id,
              ie.occurred_at::text AS occurred_at
            FROM incident_events ie
            JOIN incidents i ON i.id = ie.incident_id
            LEFT JOIN services s ON s.id = i.service_id
            WHERE i.project_id = $1
              AND i.environment = $2
              AND COALESCE(s.name, 'unknown') = ANY(debugbundle_service_input_names($1,$3))
              AND ie.event_type = 'log_event'
              AND ie.is_sampled = true
              AND ie.occurred_at >= $4::timestamptz
              AND ie.occurred_at <= $5::timestamptz
            UNION
            SELECT
              ice.event_id,
              ice.occurred_at::text AS occurred_at
            FROM incident_context_events ice
            WHERE ice.project_id = $1
              AND ice.environment = $2
              AND ice.service_name = ANY(debugbundle_service_input_names($1,$3))
              AND ice.event_type = 'log_event'
              AND ice.occurred_at >= $4::timestamptz
              AND ice.occurred_at <= $5::timestamptz
              AND ice.expires_at > now()
          ) candidates
          ORDER BY occurred_at ASC, event_id ASC
          LIMIT 100
        `,
        [
          input.project_id,
          input.environment,
          input.service_name,
          input.window_start,
          input.window_end
        ]
      );

      return result.rows;
    },

    async listCrossServiceTraceCandidates(input) {
      const limit = Math.max(1, Math.min(50, Math.trunc(input.limit ?? 30)));
      const result = await db.query<{
        event_id: string;
        event_type: string;
        service_name: string;
        object_key: string;
        occurred_at: string;
      }>(
        `
          SELECT
            ice.event_id::text AS event_id,
            ice.event_type,
            ice.service_name,
            ice.object_key,
            ice.occurred_at::text AS occurred_at
          FROM incident_context_events ice
          WHERE ice.project_id = $1::uuid
            AND ice.environment = $2
            AND ice.trace_id = $3
            AND ice.expires_at > now()
          ORDER BY ice.occurred_at ASC, ice.event_id ASC
          LIMIT $4
        `,
        [input.project_id, input.environment, input.trace_id, limit]
      );
      return result.rows;
    },

    async listRequestEventCandidatesForServiceWindow(
      input
    ): Promise<RequestEventCandidateReference[]> {
      const result = await db.query<RequestEventCandidateReference & Record<string, unknown>>(
        `
          SELECT event_id, occurred_at FROM (
          SELECT
            ie.event_id,
            ie.occurred_at::text AS occurred_at, 1 AS priority
          FROM incident_events ie
          JOIN incidents i ON i.id = ie.incident_id
          LEFT JOIN services s ON s.id = i.service_id
          WHERE i.project_id = $1
            AND i.environment = $2
            AND COALESCE(s.name, 'unknown') = ANY(debugbundle_service_input_names($1,$3))
            AND ie.event_type = 'request_event'
            AND ie.is_sampled = true
            AND ie.occurred_at >= $4::timestamptz
            AND ie.occurred_at <= $5::timestamptz
          UNION
          SELECT recovery.event_id, recovery.occurred_at::text AS occurred_at, 0 AS priority
          FROM browser_recovery_events recovery
          WHERE recovery.project_id = $1 AND recovery.environment = $2 AND recovery.service_name = ANY(debugbundle_service_input_names($1,$3))
            AND recovery.kind = 'recovery' AND recovery.expires_at > now()
            AND recovery.occurred_at BETWEEN $4::timestamptz AND $5::timestamptz
            AND EXISTS (
              SELECT 1 FROM browser_recovery_events resource
              WHERE resource.event_id = ANY($6::uuid[]) AND resource.project_id = recovery.project_id
                AND resource.service_name = ANY(debugbundle_service_input_names(recovery.project_id,recovery.service_name)) AND resource.environment = recovery.environment
                AND resource.kind = 'resource' AND resource.expires_at > now()
                AND recovery.occurred_at BETWEEN resource.occurred_at AND resource.occurred_at + interval '30 seconds'
                AND ((resource.session_hash IS NOT NULL AND resource.session_hash = recovery.session_hash)
                  OR (resource.trace_hash IS NOT NULL AND resource.trace_hash = recovery.trace_hash))
            )
          ) candidates GROUP BY event_id, occurred_at ORDER BY MIN(priority), occurred_at ASC, event_id ASC LIMIT 50
        `,
        [
          input.project_id,
          input.environment,
          input.service_name,
          input.window_start,
          input.window_end,
          input.resource_event_ids ?? []
        ]
      );

      return result.rows;
    }
  };
}
