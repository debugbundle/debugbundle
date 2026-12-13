import { AcceptedReportScopeSchema } from "../../smart-reports/src/report-definition.js";
import {
  ReviewPlanDocumentSchema,
  type ReviewPlanDocument,
  type ReviewContext
} from "../../smart-improvements/src/review-planning-contract.js";
import { planReview } from "../../smart-improvements/src/review-planning.js";
import {
  planSecurityRecommendations,
  type SecurityPlanningFindingInput
} from "../../smart-improvements/src/security-planning.js";
import {
  getDefaultPreset,
  PRESET_DEFAULTS,
  resolvePolicy
} from "../../shared-types/src/capture-policy.js";
import { requestSecurityCoverage } from "../../shared-types/src/request-security.js";
import { reviewContext, validateRowReviewGuidance } from "./improvement-review-planning.js";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  ReviewArtifactSchema,
  type ReviewArtifact,
  ReviewFactsSchema,
  ReviewRecordSchema,
  type ReviewRecord
} from "../../smart-improvements/src/review.js";
import { lastCompletedReportPeriod } from "../../smart-reports/src/report-period.js";
import { redactReportData } from "../../smart-reports/src/report-redaction.js";
import { SmartReportError } from "../../smart-reports/src/report-errors.js";
import {
  ReviewActorSchema,
  requireReviewRead,
  reviewDate,
  type ReviewActor,
  type ReviewRow
} from "./improvement-review-access.js";
import { readReportIdentities } from "./report-identity-store.js";
import { ReviewListQuerySchema } from "../../smart-improvements/src/review-contract.js";
export { ReviewListQuerySchema } from "../../smart-improvements/src/review-contract.js";
import type { Queryable } from "./types.js";
const identity = ReviewActorSchema.extend({ id: z.uuid() });
const cursorSchema = z.object({ at: z.string().datetime(), id: z.uuid() }).strict();
export function improvementReviewRecord(row: ReviewRow): ReviewRecord {
  const period = lastCompletedReportPeriod(
    "weekly",
    reviewDate(row["period_ends_at"]).toISOString()
  );
  if (period.starts_at !== reviewDate(row["period_starts_at"]).toISOString())
    throw new Error("review_period_invalid");
  return ReviewRecordSchema.parse({
    id: row["id"],
    project_id: row["project_id"],
    project_name: String(redactReportData(row["project_name"])).slice(0, 160) || "Project",
    period,
    status: row["status"],
    reason: row["reason"],
    created_at: reviewDate(row["created_at"]).toISOString(),
    expires_at: reviewDate(row["expires_at"]).toISOString()
  });
}
export interface ImprovementReviewStore {
  list(
    raw: ReviewActor & z.input<typeof ReviewListQuerySchema>
  ): Promise<{ items: ReviewRecord[]; next_cursor: string | null }>;
  get(raw: ReviewActor & { id: string }): Promise<ReviewRecord>;
  bundle(
    raw: ReviewActor & { id: string }
  ): Promise<{ bundle: ReviewArtifact | null; status: ReviewRecord["status"] }>;
  plan(
    raw: ReviewActor & { id: string }
  ): Promise<{ bundle: ReviewPlanDocument | null; status: ReviewRecord["status"] }>;
}
export function createImprovementReviewStore(db: Queryable): ImprovementReviewStore {
  async function load(
    raw: ReviewActor & { id: string }
  ): Promise<{ input: z.infer<typeof identity>; row: ReviewRow }> {
    const input = identity.parse(raw),
      row = (
        await db.query<ReviewRow>(
          "SELECT r.*,p.name AS project_name FROM improvement_reviews r JOIN projects p ON p.id=r.project_id WHERE r.organization_id=$1 AND r.id=$2 AND NOT r.privacy_invalidated AND r.expires_at>clock_timestamp()",
          [input.organization_id, input.id]
        )
      ).rows[0];
    if (!row) throw new SmartReportError("report_not_found");
    await requireReviewRead(db, row, input.initiator);
    return { input, row };
  }
  async function loadBundle(raw: ReviewActor & { id: string }): Promise<{
    bundle: ReviewArtifact | null;
    context: ReviewContext | null;
    status: ReviewRecord["status"];
  }> {
    const { input, row } = await load({
      organization_id: raw.organization_id,
      initiator: raw.initiator,
      id: raw.id
    });
    if (row["artifact"] === null)
      return { bundle: null, context: null, status: improvementReviewRecord(row).status };
    const bundle = ReviewArtifactSchema.parse(row["artifact"]);
    const origins = new Set(
      AcceptedReportScopeSchema.parse(row["accepted_scope"]).flatMap(
        (view) => view.origin_project_ids
      )
    );
    if (
      createHash("sha256").update(JSON.stringify(bundle)).digest("hex") !==
        row["artifact_sha256"] ||
      bundle.facts.project_id !== row["project_id"] ||
      bundle.facts.privacy_mode !== row["privacy_mode"] ||
      bundle.facts.cutoff_at !== reviewDate(row["cutoff_at"]).toISOString() ||
      JSON.stringify(bundle.facts) !== JSON.stringify(ReviewFactsSchema.parse(row["facts"])) ||
      bundle.facts.sources.some((source) => !origins.has(source.origin_project_id)) ||
      JSON.stringify(bundle.facts.period) !== JSON.stringify(improvementReviewRecord(row).period)
    )
      throw new Error("review_artifact_integrity_failed");
    const context = reviewContext(row);
    if (
      context &&
      [
        ...context.configuration.origins,
        ...context.configuration.rules,
        ...context.configuration.alerts
      ].some((item) => !origins.has(item.origin_project_id))
    )
      throw new Error("review_artifact_integrity_failed");
    if (JSON.stringify(redactReportData(bundle.facts)) !== JSON.stringify(bundle.facts))
      throw new SmartReportError("report_not_found");
    if (bundle.guidance) {
      try {
        const identities = [
          ...new Set([
            ...z.array(z.string()).parse(row["identities"]),
            ...(await readReportIdentities(db, row["accepted_scope"]))
          ])
        ];
        bundle.guidance = validateRowReviewGuidance(row, bundle.guidance, identities);
      } catch {
        bundle.guidance = null;
        bundle.analysis = "unavailable";
      }
    }
    await load(input);
    return {
      bundle,
      context,
      status: improvementReviewRecord(row).status
    };
  }
  return {
    async list(
      raw: ReviewActor & z.input<typeof ReviewListQuerySchema>
    ): Promise<{ items: ReviewRecord[]; next_cursor: string | null }> {
      const actor = ReviewActorSchema.parse({
        organization_id: raw.organization_id,
        initiator: raw.initiator
      });
      const query = ReviewListQuerySchema.parse({
        ...(raw.project_id === undefined ? {} : { project_id: raw.project_id }),
        limit: raw.limit ?? 20,
        ...(raw.cursor === undefined ? {} : { cursor: raw.cursor })
      });
      const cursor = query.cursor
        ? cursorSchema.parse(JSON.parse(Buffer.from(query.cursor, "base64url").toString()))
        : null;
      const rows = (
        await db.query<ReviewRow>(
          `SELECT r.*,p.name AS project_name,to_char(r.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at FROM improvement_reviews r JOIN projects p ON p.id=r.project_id WHERE r.organization_id=$1 AND ($2::uuid IS NULL OR r.project_id=$2)
        AND NOT r.privacy_invalidated AND r.expires_at>clock_timestamp() AND ($3::timestamptz IS NULL OR (r.created_at,r.id)<($3::timestamptz,$4::uuid))
        ORDER BY r.created_at DESC,r.id DESC LIMIT $5`,
          [
            actor.organization_id,
            query.project_id ?? null,
            cursor?.at ?? null,
            cursor?.id ?? null,
            query.limit
          ]
        )
      ).rows;
      const items: ReviewRecord[] = [];
      for (const row of rows) {
        try {
          await requireReviewRead(db, row, actor.initiator);
          items.push(improvementReviewRecord(row));
        } catch (error) {
          if (!(error instanceof SmartReportError)) throw error;
        }
      }
      const last = rows.at(-1);
      return {
        items,
        next_cursor:
          rows.length === query.limit && last
            ? Buffer.from(
                JSON.stringify({
                  at: z.string().datetime().parse(last["cursor_at"]),
                  id: last["id"]
                })
              ).toString("base64url")
            : null
      };
    },
    async get(raw: ReviewActor & { id: string }): Promise<ReviewRecord> {
      return improvementReviewRecord((await load(raw)).row);
    },
    async bundle(raw: ReviewActor & { id: string }) {
      const { bundle, status } = await loadBundle(raw);
      return { bundle, status };
    },
    async plan(raw: ReviewActor & { id: string }) {
      const { bundle, context, status } = await loadBundle(raw);
      if (!bundle) return { bundle: null, status };
      let securityRecommendations = undefined;
      try {
        const findingRows = (
          await db.query<SecurityPlanningFindingInput & Record<string, unknown>>(
            `SELECT f.id, f.name, NULLIF(f.action, '') AS action, f.severity,
                    (CASE WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= $2::timestamptz THEN 'open' ELSE f.status END) AS status,
                    s.service, s.environment, f.episode_count, f.total, f.reasons
             FROM security_findings f
             JOIN security_sources s ON s.id = f.source_id
             WHERE s.project_id = $1
               AND s.project_id = debugbundle_canonical_project(s.project_id)
               AND f.first_at <= $2::timestamptz
               AND f.last_at > $2::timestamptz - interval '30 days'
             ORDER BY
               CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
               f.episode_count DESC, f.last_at DESC
             LIMIT 20`,
            [bundle.facts.project_id, bundle.facts.cutoff_at]
          )
        ).rows;
        const sourceRow = (
          await db.query<{ limited_count: number; server_count: number }>(
            `SELECT
               count(*) FILTER(WHERE limited_at > $2::timestamptz - interval '1 hour')::int AS limited_count,
               count(*) FILTER(WHERE NOT automatic AND secret_hash IS NOT NULL AND enabled)::int AS server_count
             FROM security_sources
             WHERE project_id = $1`,
            [bundle.facts.project_id, bundle.facts.cutoff_at]
          )
        ).rows[0] ?? { limited_count: 0, server_count: 0 };
        const policyRow = (
          await db.query<{
            preset: string | null;
            capture_logs: string | null;
            capture_request_events: string | null;
            capture_breadcrumbs: string | null;
            capture_probe_events: string | null;
            capture_diagnostic_context: boolean | null;
            immediate_client_error_statuses: number[] | null;
            immediate_client_error_path_rules: unknown[] | null;
            plan: string | null;
          }>(
            `SELECT cp.preset, cp.capture_logs, cp.capture_request_events, cp.capture_breadcrumbs,
                    cp.capture_probe_events, cp.capture_diagnostic_context,
                    cp.immediate_client_error_statuses, cp.immediate_client_error_path_rules,
                    o.plan
             FROM projects p
             JOIN organizations o ON o.id = p.organization_id
             LEFT JOIN capture_policies cp ON cp.project_id = p.id
             WHERE p.id = $1`,
            [bundle.facts.project_id]
          )
        ).rows[0];
        let authCoverageInactive = false;
        if (policyRow) {
          const defaultPreset = getDefaultPreset(policyRow.plan ?? "free");
          const resolved = policyRow.preset
            ? resolvePolicy({
                project_id: bundle.facts.project_id,
                preset: policyRow.preset as "minimal" | "balanced" | "investigative",
                capture_logs: (policyRow.capture_logs ?? null) as "off" | "error" | "warning" | "info" | null,
                capture_request_events: (policyRow.capture_request_events ?? null) as "off" | "failures_only" | "filtered" | "all" | null,
                capture_breadcrumbs: (policyRow.capture_breadcrumbs ?? null) as "local_only" | "exception_only" | "standalone" | null,
                capture_probe_events: (policyRow.capture_probe_events ?? null) as
                  | "buffer_only"
                  | "standalone_when_activated"
                  | null,
                capture_diagnostic_context: policyRow.capture_diagnostic_context,
                immediate_client_error_statuses: policyRow.immediate_client_error_statuses,
                immediate_client_error_path_rules: (policyRow.immediate_client_error_path_rules ?? null) as never,
                updated_at: new Date().toISOString()
              })
            : { preset: defaultPreset, ...PRESET_DEFAULTS[defaultPreset] };
          const coverage = requestSecurityCoverage(resolved, false);
          authCoverageInactive =
            coverage.statuses["401"] === "inactive" && coverage.statuses["403"] === "inactive";
        }
        const recs = planSecurityRecommendations({
          privacy_mode: bundle.facts.privacy_mode,
          findings: findingRows,
          limited_source_count: sourceRow.limited_count,
          has_active_server_sources: sourceRow.server_count > 0,
          auth_request_coverage_inactive: authCoverageInactive
        });
        if (recs.length > 0) securityRecommendations = recs;
      } catch {
        // Security planning is additive; never block core improvement review plans.
      }
      return {
        bundle: ReviewPlanDocumentSchema.parse({
          ...bundle,
          context,
          plans: context ? planReview(bundle.facts, context) : [],
          ...(securityRecommendations ? { security_recommendations: securityRecommendations } : {})
        }),
        status
      };
    }
  };
}
