import { randomBytes, randomUUID } from "node:crypto";
import { hashToken } from "../../auth/src/index.js";
import {
  SecurityEventSchema,
  type SecurityFinding,
  type SecurityFindingFilterStatus,
  type SecurityFindingName,
  type SecuritySeverity,
  type SecuritySource,
  type SecuritySummary,
  type SecurityWatch
} from "../../shared-types/src/security-events.js";
import type { SecurityInvestigation } from "../../shared-types/src/security-investigation.js";
import { investigate } from "./security-investigation.js";
import { recordReportSecurityFact } from "./security-worker.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

type Coverage = SecurityInvestigation["current_request_coverage"];
type FindingRow = SecurityFinding & {
  trigger_evidence: unknown;
  current_source: SecurityInvestigation["current_source"] | null;
};
type Credential = { id: string; secret: string };

export interface SecurityStore {
  admit(token: string, values: unknown[]): Promise<Result[] | null>;
  incidentStatus(
    project: string,
    scope: SecurityWatch,
    fingerprint: string
  ): Promise<"open" | "regressed" | "resolved" | null>;
  verified(user: string): Promise<boolean>;
  create(
    project: string,
    scope: Pick<SecuritySource, "service" | "environment">
  ): Promise<Credential | null>;
  rotate(project: string, id: string): Promise<Credential | null>;
  revoke(project: string, id: string): Promise<boolean>;
  configure(project: string, id: string, enabled: boolean): Promise<boolean>;
  summary(project: string): Promise<SecuritySummary>;
  sources(project: string): Promise<SecuritySource[]>;
  findings(
    project: string,
    options: {
      status?: SecurityFindingFilterStatus;
      limit?: number;
      offset?: number;
      id?: string;
      readCoverage?: () => Promise<Coverage>;
    }
  ): Promise<{ findings: SecurityFinding[]; total_count: number; more: boolean }>;
  resolve(
    project: string,
    ids: readonly string[],
    userId: string
  ): Promise<{ matched: number; updated: number }>;
  reopen(project: string, ids: readonly string[]): Promise<{ matched: number; updated: number }>;
  expect(project: string, id: string, userId: string): Promise<boolean>;
  snooze(project: string, id: string, snoozedUntil: string): Promise<boolean>;
}

type Receipt = {
  event_id: string;
  body_hash: string;
  name: string;
  action: string;
  key_version: number;
  ref: string | null;
  occurred_at: string;
};
type Result = {
  index: number;
  status: "accepted" | "duplicate" | "invalid" | "conflict" | "limited" | "stale";
};

function secret(): string {
  return "dbundle_sec_" + randomBytes(32).toString("hex");
}

function parseReceipt(value: unknown): Receipt | null {
  const parsed = SecurityEventSchema.safeParse(value);
  if (!parsed.success) return null;
  const e = parsed.data;
  const reference =
    e.name === "auth.sign_in_failed"
      ? e.account_ref
      : e.name === "admin.action_denied"
        ? e.actor_ref
        : e.name === "auth.revoked_credential_presented"
          ? e.credential_ref
          : undefined;
  return {
    event_id: e.event_id,
    body_hash: hashToken(JSON.stringify(e)),
    occurred_at: e.occurred_at,
    name: e.name,
    action: "action" in e ? e.action : "",
    ref: reference?.digest ?? null,
    key_version: reference?.key_version ?? 0
  };
}

// One lock per logical source also serializes credential changes against admissions.
async function admit(db: Queryable, token: string, values: unknown[]): Promise<Result[] | null> {
  if (!/^dbundle_sec_[a-f0-9]{64}$/.test(token) || values.length > 25) return null;
  return runInTransaction(db, async (tx) => {
    const source = (
      await tx.query<{ id: string; revision: number; enabled: boolean; organization_id: string }>(
        `SELECT s.id,s.revision,s.enabled,p.organization_id FROM security_sources s
         JOIN projects p ON p.id=s.project_id JOIN organizations o ON o.id=p.organization_id
         WHERE s.secret_hash=$1 AND s.enabled AND o.suspended_at IS NULL
           AND p.id=debugbundle_canonical_project(p.id) FOR UPDATE OF s`,
        [hashToken(token)]
      )
    ).rows[0];
    if (!source) return null;
    const receipts = values.map(parseReceipt);
    const existing = await tx.query<{ event_id: string; body_hash: string }>(
      `SELECT event_id,body_hash FROM security_receipts WHERE source_id=$1 AND event_id=ANY($2::uuid[])`,
      [source.id, receipts.flatMap((r) => (r ? [r.event_id] : []))]
    );
    const hashes = new Map(existing.rows.map((r) => [r.event_id, r.body_hash]));
    await tx.query("SELECT id FROM organizations WHERE id=$1 FOR NO KEY UPDATE", [
      source.organization_id
    ]);
    const { at, used, organization_used } = (
      await tx.query<{ at: Date; used: number; organization_used: number }>(
        `SELECT clock_timestamp() AS at,
           count(*) FILTER(WHERE r.source_id=$1)::int AS used,
           count(*)::int AS organization_used
         FROM security_receipts r JOIN security_sources s ON s.id=r.source_id
         JOIN projects p ON p.id=s.project_id
         WHERE p.organization_id=$2 AND r.received_at>now()-interval '1 hour'`,
        [source.id, source.organization_id]
      )
    ).rows[0]!;
    const rows: (Receipt & { eligible: boolean })[] = [];
    const results = receipts.map((r, index): Result => {
      if (!r) return { index, status: "invalid" };
      const prior = hashes.get(r.event_id);
      if (prior) return { index, status: prior === r.body_hash ? "duplicate" : "conflict" };
      const age = at.getTime() - Date.parse(r.occurred_at);
      if (age < -300000 || age > 86400000) return { index, status: "invalid" };
      if (used + rows.length >= 5000 || organization_used + rows.length >= 10000)
        return { index, status: "limited" };
      hashes.set(r.event_id, r.body_hash);
      rows.push({
        ...r,
        eligible:
          source.enabled && age <= 300000 && (r.ref !== null || r.name === "framework.decision")
      });
      return { index, status: age > 300000 ? "stale" : "accepted" };
    });
    if (rows.length) {
      await tx.query(
        `INSERT INTO security_receipts(source_id,event_id,body_hash,occurred_at,received_at,revision,name,action,key_version,ref,eligible,pending)
         SELECT $1,r.event_id,r.body_hash,r.occurred_at,$2,$3,r.name,r.action,r.key_version,r.ref,r.eligible,r.eligible
         FROM jsonb_to_recordset($4::jsonb) AS r(event_id uuid,body_hash text,occurred_at timestamptz,name text,action text,key_version integer,ref text,eligible boolean)`,
        [source.id, at, source.revision, JSON.stringify(rows)]
      );
      await tx.query(
        `UPDATE security_sources SET last_received_at=$2, received=received+$3, unknown_refs=unknown_refs+$4 WHERE id=$1`,
        [
          source.id,
          at,
          rows.length,
          rows.filter((r) => r.name === "auth.sign_in_failed" && !r.ref).length
        ]
      );
    }
    if (results.some((item) => item.status === "limited"))
      await tx.query("UPDATE security_sources SET limited_at=$2 WHERE id=$1", [source.id, at]);
    return results;
  });
}

// Mirror Improvement Opportunities: expired snoozes lazily project back to 'open' on read.
const EFFECTIVE_STATUS_SQL = `CASE
  WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= now() THEN 'open'
  ELSE f.status
END`;

const EFFECTIVE_SNOOZED_UNTIL_SQL = `CASE
  WHEN f.status = 'snoozed' AND f.snoozed_until IS NOT NULL AND f.snoozed_until <= now() THEN NULL
  ELSE f.snoozed_until
END`;

const ALERT_STATUS_SQL = `COALESCE((
  SELECT CASE
    WHEN bool_or(d.status = 'delivered') THEN 'delivered'
    WHEN bool_or(d.status IN ('pending', 'sending') AND d.delivery_mode = 'daily') THEN 'daily'
    WHEN bool_or(d.status IN ('pending', 'sending')) THEN 'pending'
    WHEN bool_or(d.status = 'limited') THEN 'limited'
    WHEN bool_or(d.status = 'failed') THEN 'failed'
    WHEN bool_or(d.status = 'suppressed') THEN 'suppressed'
    ELSE 'none'
  END
  FROM security_alert_deliveries d
  WHERE d.finding_id = f.id AND d.episode_number = f.episode_count
), CASE WHEN f.alert_pending_at IS NOT NULL THEN 'pending' ELSE 'none' END)`;

const ALERT_COUNT_SQL = `(
  SELECT count(*)::int FROM security_alert_deliveries d
  WHERE d.finding_id = f.id AND d.status = 'delivered'
)`;

const findingSelect = `SELECT
  f.id, f.source_id, f.rule,
  (s.secret_hash IS NULL AND NOT s.automatic) AS source_revoked,
  s.service, s.environment, f.name, NULLIF(f.action, '') AS action,
  f.severity,
  ${EFFECTIVE_STATUS_SQL} AS status,
  f.key_version, f.revision,
  f.first_at::text AS first_at, f.last_at::text AS last_at,
  f.window_start::text AS window_start, f.window_end::text AS window_end,
  f.total, f.distinct_count, f.largest, f.episode_count, f.reasons,
  f.resolved_at::text AS resolved_at,
  (${EFFECTIVE_SNOOZED_UNTIL_SQL})::text AS snoozed_until,
  f.expected_at::text AS expected_at,
  f.recurred_at::text AS recurred_at,
  ${ALERT_STATUS_SQL} AS alert_delivery_status,
  ${ALERT_COUNT_SQL} AS alert_delivery_count,
  d.id AS deployment_id, d.deployed_at::text AS deployed_at,
  CASE WHEN $2::uuid IS NOT NULL THEN f.trigger_evidence END AS trigger_evidence,
  CASE WHEN $2::uuid IS NOT NULL THEN jsonb_build_object(
    'revision', s.revision,
    'enabled', s.enabled,
    'limited', COALESCE(s.limited_at > now() - interval '1 hour', false)
  ) END AS current_source,
  CASE WHEN $2::uuid IS NOT NULL THEN (
    WITH changes AS MATERIALIZED (
      SELECT incident_id, attention_at FROM incident_trend_changes
      WHERE project_id = s.project_id AND recorded_at > f.window_start
        AND recorded_at < f.window_end + interval '1 millisecond'
      LIMIT 501
    )
    SELECT CASE WHEN (SELECT count(*) FROM changes) <= 500 THEN count(DISTINCT i.id)::int END
    FROM changes c
    JOIN incidents i ON i.id = c.incident_id AND i.project_id = s.project_id AND i.environment = s.environment
    JOIN services svc ON svc.id = i.service_id AND svc.project_id = s.project_id AND svc.name = s.service
    WHERE c.attention_at > f.window_start AND c.attention_at < f.window_end + interval '1 millisecond'
  ) END AS nearby_incidents
 FROM security_findings f
 JOIN security_sources s ON s.id = f.source_id
 LEFT JOIN deployments d ON d.id = f.deployment_id AND d.project_id = s.project_id AND d.environment = s.environment
 WHERE s.project_id = $1 AND f.last_at > now() - interval '30 days'`;

type LifecycleRow = {
  id: string;
  source_id: string;
  service: string;
  environment: string;
  name: SecurityFindingName;
  action: string;
  severity: SecuritySeverity;
  total: number;
  reasons: string[];
};

async function suppressPendingDeliveries(tx: Queryable, findingIds: readonly string[]): Promise<void> {
  if (!findingIds.length) return;
  await tx.query(
    `UPDATE security_alert_deliveries
     SET status = 'suppressed', next_attempt_at = NULL, updated_at = now()
     WHERE finding_id = ANY($1::uuid[]) AND status = 'pending'`,
    [findingIds]
  );
}

async function cancelPendingForSource(tx: Queryable, sourceId: string): Promise<void> {
  await tx.query(
    `UPDATE security_findings SET alert_pending_at = NULL
     WHERE source_id = $1 AND alert_pending_at IS NOT NULL`,
    [sourceId]
  );
  await tx.query(
    `UPDATE security_alert_deliveries d
     SET status = 'suppressed', next_attempt_at = NULL, updated_at = now()
     FROM security_findings f
     WHERE d.finding_id = f.id AND f.source_id = $1 AND d.status = 'pending'`,
    [sourceId]
  );
}

export function createSecurityStore(db: Queryable): SecurityStore {
  return {
    admit: (token: string, values: unknown[]) => admit(db, token, values),
    async incidentStatus(project: string, scope: SecurityWatch, fingerprint: string) {
      const result = await db.query<{ status: "open" | "regressed" | "resolved" }>(
        `SELECT i.status FROM incidents i JOIN services s ON s.id=i.service_id
         WHERE i.project_id=$1 AND s.project_id=$1 AND i.environment=$2 AND s.name=$3 AND i.fingerprint=$4 LIMIT 1`,
        [project, scope.environment, scope.service, fingerprint]
      );
      return result.rows[0]?.status ?? null;
    },
    async verified(user: string) {
      return (
        (
          await db.query("SELECT 1 FROM users WHERE id=$1 AND email_verified_at IS NOT NULL", [
            user
          ])
        ).rows.length === 1
      );
    },
    async create(project: string, scope: Pick<SecuritySource, "service" | "environment">) {
      const id = randomUUID(),
        token = secret();
      return runInTransaction(db, async (tx) => {
        await tx.query("SELECT id FROM projects WHERE id=$1 FOR UPDATE", [project]);
        const result = await tx.query(
          `INSERT INTO security_sources(id,project_id,service,environment,secret_hash)
           SELECT $1,$2,$3,$4,$5
           WHERE (SELECT count(*) FROM security_sources WHERE project_id=$2 AND secret_hash IS NOT NULL)<20
             AND debugbundle_canonical_project($2)=$2
           ON CONFLICT DO NOTHING RETURNING id`,
          [id, project, scope.service, scope.environment, hashToken(token)]
        );
        return result.rows.length ? { id, secret: token } : null;
      });
    },
    async rotate(project: string, id: string) {
      const token = secret();
      const r = await db.query(
        "UPDATE security_sources SET secret_hash=$3 WHERE project_id=$1 AND id=$2 AND secret_hash IS NOT NULL RETURNING id",
        [project, id, hashToken(token)]
      );
      return r.rows.length ? { id, secret: token } : null;
    },
    async revoke(project: string, id: string) {
      return runInTransaction(db, async (tx) => {
        const r = await tx.query(
          "UPDATE security_sources SET secret_hash=NULL,enabled=false,revision=revision+1 WHERE project_id=$1 AND id=$2 AND secret_hash IS NOT NULL RETURNING id",
          [project, id]
        );
        if (r.rows.length) await cancelPendingForSource(tx, id);
        return r.rows.length === 1;
      });
    },
    async configure(project: string, id: string, enabled: boolean) {
      return runInTransaction(db, async (tx) => {
        const r = await tx.query(
          `UPDATE security_sources
           SET enabled=$3, revision=revision+1, effective_from=clock_timestamp()
           WHERE project_id=$1 AND id=$2 AND (automatic OR secret_hash IS NOT NULL)
             AND enabled <> $3
           RETURNING id`,
          [project, id, enabled]
        );
        if (r.rows.length && !enabled) await cancelPendingForSource(tx, id);
        return (
          r.rows.length === 1 ||
          (
            await tx.query(
              "SELECT 1 FROM security_sources WHERE project_id=$1 AND id=$2 AND (automatic OR secret_hash IS NOT NULL)",
              [project, id]
            )
          ).rows.length === 1
        );
      });
    },
    async summary(project: string) {
      const result = await db.query<SecuritySummary>(
        `SELECT
           count(*) FILTER(WHERE ${EFFECTIVE_STATUS_SQL} = 'open')::int AS open_count,
           count(*) FILTER(WHERE ${EFFECTIVE_STATUS_SQL} = 'open' AND f.severity IN ('high', 'critical'))::int AS high_or_critical_open_count,
           count(*)::int AS total_count
         FROM security_sources s
         JOIN security_findings f ON f.source_id = s.id
         WHERE s.project_id = $1 AND f.last_at > now() - interval '30 days'`,
        [project]
      );
      return result.rows[0]!;
    },
    async sources(project: string) {
      return (
        await db.query<SecuritySource>(
          `SELECT id, service, environment, enabled, automatic,
             (secret_hash IS NULL AND NOT automatic) AS revoked,
             COALESCE(limited_at > now() - interval '1 hour', false) AS limited,
             received, unknown_refs, last_received_at::text AS last_received_at
           FROM security_sources
           WHERE project_id = $1
           ORDER BY revoked, automatic DESC, created_at DESC
           LIMIT 50`,
          [project]
        )
      ).rows;
    },
    async findings(project, options) {
      const { status = "all", limit = 20, offset = 0, id, readCoverage } = options;
      const statusClause =
        id || status === "all" ? "" : ` AND (${EFFECTIVE_STATUS_SQL}) = $5`;
      const queryParams = [
        project,
        id ?? null,
        limit + 1,
        offset,
        ...(id || status === "all" ? [] : [status])
      ];
      const result = await db.query<FindingRow>(
        `${findingSelect}
         AND ($2::uuid IS NULL OR f.id = $2)
         ${statusClause}
         ORDER BY
           CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
           f.last_at DESC,
           f.id
         LIMIT $3 OFFSET $4`,
        queryParams
      );
      const countParams = [project, ...(id || status === "all" ? [] : [status])];
      const countWhere =
        id || status === "all" ? "" : ` AND (${EFFECTIVE_STATUS_SQL}) = $2`;
      const total_count = id
        ? result.rows.length
        : (
            await db.query<{ count: number }>(
              `SELECT count(*)::int AS count
               FROM security_findings f
               JOIN security_sources s ON s.id = f.source_id
               WHERE s.project_id = $1 AND f.last_at > now() - interval '30 days'${countWhere}`,
              countParams
            )
          ).rows[0]?.count ?? 0;

      const coverage =
        id && result.rows[0]?.name.startsWith("request.") && readCoverage
          ? await readCoverage()
          : null;
      const mapped = result.rows.slice(0, limit).map(({ trigger_evidence, current_source, ...f }) =>
        current_source
          ? {
              ...f,
              investigation: investigate(f, trigger_evidence, current_source, coverage)
            }
          : f
      );
      return {
        findings: mapped,
        total_count,
        more: result.rows.length > limit
      };
    },
    async resolve(project, ids, userId) {
      const uniqueIds = [...new Set(ids)];
      if (!uniqueIds.length) return { matched: 0, updated: 0 };
      return runInTransaction(db, async (tx) => {
        const matched =
          (
            await tx.query<{ count: number }>(
              `SELECT count(*)::int AS count
               FROM security_findings f
               JOIN security_sources s ON s.id = f.source_id
               WHERE s.project_id = $1 AND f.id = ANY($2::uuid[])
                 AND f.last_at > now() - interval '30 days'`,
              [project, uniqueIds]
            )
          ).rows[0]?.count ?? 0;
        if (matched === 0) return { matched: 0, updated: 0 };
        const updated = await tx.query<LifecycleRow>(
          `UPDATE security_findings f
           SET status = 'resolved',
               resolved_at = now(),
               resolved_by_user_id = $3,
               snoozed_until = NULL,
               expected_at = NULL,
               expected_by_user_id = NULL,
               expected_reasons = NULL,
               alert_pending_at = NULL
           FROM security_sources s
           WHERE f.source_id = s.id AND s.project_id = $1 AND f.id = ANY($2::uuid[])
             AND f.last_at > now() - interval '30 days'
             AND f.status <> 'resolved'
           RETURNING f.id, f.source_id, s.service, s.environment, f.name, f.action, f.severity, f.total, f.reasons`,
          [project, uniqueIds, userId]
        );
        await suppressPendingDeliveries(
          tx,
          updated.rows.map((r) => r.id)
        );
        const now = new Date();
        for (const row of updated.rows) {
          await recordReportSecurityFact(tx, {
            projectId: project,
            sourceId: row.source_id,
            findingId: row.id,
            service: row.service,
            environment: row.environment,
            name: row.name,
            action: row.action,
            severity: row.severity,
            eventType: "resolved",
            matchedTotal: row.total,
            reasons: row.reasons,
            occurredAt: now
          });
        }
        return { matched, updated: updated.rows.length };
      });
    },
    async reopen(project, ids) {
      const uniqueIds = [...new Set(ids)];
      if (!uniqueIds.length) return { matched: 0, updated: 0 };
      return runInTransaction(db, async (tx) => {
        const matched =
          (
            await tx.query<{ count: number }>(
              `SELECT count(*)::int AS count
               FROM security_findings f
               JOIN security_sources s ON s.id = f.source_id
               WHERE s.project_id = $1 AND f.id = ANY($2::uuid[])
                 AND f.last_at > now() - interval '30 days'`,
              [project, uniqueIds]
            )
          ).rows[0]?.count ?? 0;
        if (matched === 0) return { matched: 0, updated: 0 };
        const updated = await tx.query<LifecycleRow>(
          `UPDATE security_findings f
           SET status = 'open',
               resolved_at = NULL,
               resolved_by_user_id = NULL,
               snoozed_until = NULL,
               expected_at = NULL,
               expected_by_user_id = NULL,
               expected_reasons = NULL,
               alert_pending_at = NULL
           FROM security_sources s
           WHERE f.source_id = s.id AND s.project_id = $1 AND f.id = ANY($2::uuid[])
             AND f.last_at > now() - interval '30 days'
             AND f.status <> 'open'
           RETURNING f.id, f.source_id, s.service, s.environment, f.name, f.action, f.severity, f.total, f.reasons`,
          [project, uniqueIds]
        );
        const now = new Date();
        for (const row of updated.rows) {
          await recordReportSecurityFact(tx, {
            projectId: project,
            sourceId: row.source_id,
            findingId: row.id,
            service: row.service,
            environment: row.environment,
            name: row.name,
            action: row.action,
            severity: row.severity,
            eventType: "reopened",
            matchedTotal: row.total,
            reasons: row.reasons,
            occurredAt: now
          });
        }
        return { matched, updated: updated.rows.length };
      });
    },
    async expect(project, id, userId) {
      return runInTransaction(db, async (tx) => {
        const updated = await tx.query<LifecycleRow>(
          `UPDATE security_findings f
           SET status = 'expected',
               expected_at = now(),
               expected_by_user_id = $3,
               expected_reasons = f.reasons,
               resolved_at = NULL,
               resolved_by_user_id = NULL,
               snoozed_until = NULL,
               alert_pending_at = NULL
           FROM security_sources s
           WHERE f.source_id = s.id AND s.project_id = $1 AND f.id = $2
             AND f.last_at > now() - interval '30 days'
           RETURNING f.id, f.source_id, s.service, s.environment, f.name, f.action, f.severity, f.total, f.reasons`,
          [project, id, userId]
        );
        const row = updated.rows[0];
        if (!row) return false;
        await suppressPendingDeliveries(tx, [row.id]);
        await recordReportSecurityFact(tx, {
          projectId: project,
          sourceId: row.source_id,
          findingId: row.id,
          service: row.service,
          environment: row.environment,
          name: row.name,
          action: row.action,
          severity: row.severity,
          eventType: "expected",
          matchedTotal: row.total,
          reasons: row.reasons,
          occurredAt: new Date()
        });
        return true;
      });
    },
    async snooze(project, id, snoozedUntil) {
      const target = Date.parse(snoozedUntil);
      if (!Number.isFinite(target) || target <= Date.now()) return false;
      return runInTransaction(db, async (tx) => {
        const updated = await tx.query<LifecycleRow>(
          `UPDATE security_findings f
           SET status = 'snoozed',
               snoozed_until = $3::timestamptz,
               resolved_at = NULL,
               resolved_by_user_id = NULL,
               expected_at = NULL,
               expected_by_user_id = NULL,
               expected_reasons = NULL,
               alert_pending_at = NULL
           FROM security_sources s
           WHERE f.source_id = s.id AND s.project_id = $1 AND f.id = $2
             AND f.last_at > now() - interval '30 days'
           RETURNING f.id, f.source_id, s.service, s.environment, f.name, f.action, f.severity, f.total, f.reasons`,
          [project, id, snoozedUntil]
        );
        const row = updated.rows[0];
        if (!row) return false;
        await suppressPendingDeliveries(tx, [row.id]);
        await recordReportSecurityFact(tx, {
          projectId: project,
          sourceId: row.source_id,
          findingId: row.id,
          service: row.service,
          environment: row.environment,
          name: row.name,
          action: row.action,
          severity: row.severity,
          eventType: "snoozed",
          matchedTotal: row.total,
          reasons: row.reasons,
          occurredAt: new Date()
        });
        return true;
      });
    }
  };
}
