import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { previewSecurityWatch } from "../../packages/event-normalizer/src/security-watch.js";
import { firstMatches, investigate } from "../../packages/storage/src/security-investigation.js";
import { AlertCoverageSchema } from "../../packages/shared-types/src/alert-coverage.js";
import { CapturePolicyResponseSchema } from "../../packages/shared-types/src/capture-policy.js";
import { CaptureRuleSchema } from "../../packages/shared-types/src/capture-rule-schemas.js";
import {
  REQUEST_PRESETS_V1,
  requestSecurityCoverage
} from "../../packages/shared-types/src/request-security.js";
import {
  FRAMEWORK_PRESETS_V1,
  SECURITY_PRESETS_V1,
  SecurityAdminChangeSchema,
  SecurityOperationSchema,
  SecurityOverviewSchema,
  SecurityPreviewSchema,
  SecurityReadSchema,
  SecuritySummarySchema,
  securityFindingSeverity,
  type SecurityFinding,
  type SecurityPreview,
  type SecuritySource,
  type SecurityWatch
} from "../../packages/shared-types/src/security-events.js";
import type { MockResponse } from "./api.js";
import type { createDevMockFixtures } from "./fixtures.js";
import type { createMockCapturePolicy } from "./capture-policy.js";
import type { createNotificationMocks } from "./notifications.js";

type State = {
  sources: SecuritySource[];
  findings: SecurityFinding[];
  revisions: Map<string, number>;
};

const digest = (input: string) => createHash("sha256").update(input).digest("hex");

// Demo deep links survive a server restart. Each project has its own IDs and state.
function stableId(input: string): string {
  const hash = digest(input);
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    "4" + hash.slice(13, 16),
    "8" + hash.slice(17, 20),
    hash.slice(20, 32)
  ].join("-");
}

const source = (service: string, environment: string): SecuritySource => ({
  id: randomUUID(),
  service,
  environment,
  enabled: true,
  revoked: false,
  automatic: false,
  limited: false,
  received: 0,
  unknown_refs: 0,
  last_received_at: null
});

function effectiveStatus(f: SecurityFinding): SecurityFinding["status"] {
  if (f.status === "snoozed" && f.snoozed_until && Date.parse(f.snoozed_until) <= Date.now()) {
    return "open";
  }
  return f.status;
}

function seed(project: string, service: string | undefined): State {
  const state: State = { sources: [], findings: [], revisions: new Map() };
  if (!service) return state;
  const now = Date.now();
  const ago = (minutes: number) => new Date(now - minutes * 60000).toISOString();
  const automatic: SecuritySource = {
    ...source(service, "production"),
    id: stableId(project + "requests"),
    automatic: true,
    received: 86,
    last_received_at: ago(1)
  };
  const server: SecuritySource = {
    ...source(service, "production"),
    id: stableId(project + "server"),
    received: 91,
    unknown_refs: 4,
    last_received_at: ago(12)
  };
  state.sources.push(automatic, server);

  const baseFinding = (minutes: number, s: SecuritySource) => ({
    id: stableId(project + "finding" + minutes),
    source_id: s.id,
    source_revoked: false,
    service: s.service,
    environment: s.environment,
    action: null,
    revision: 1,
    key_version: 0,
    first_at: ago(minutes + 45),
    last_at: ago(minutes),
    window_start: ago(minutes + 5),
    window_end: ago(minutes),
    episode_count: 1,
    status: "open" as SecurityFinding["status"],
    resolved_at: null,
    snoozed_until: null,
    expected_at: null,
    recurred_at: null,
    alert_delivery_status: "delivered" as SecurityFinding["alert_delivery_status"],
    alert_delivery_count: 1,
    nearby_incidents: 0,
    deployment_id: null,
    deployed_at: null
  });

  state.findings.push(
    {
      ...baseFinding(4, automatic),
      name: "request.rate_limited",
      severity: securityFindingSeverity("request.rate_limited", [
        "rate_limit_burst",
        "sign_in_increase"
      ]),
      total: 14,
      largest: 12,
      distinct_count: 2,
      episode_count: 2,
      recurred_at: ago(4),
      reasons: ["rate_limit_burst", "sign_in_increase"],
      rule: REQUEST_PRESETS_V1["request.rate_limited"]
    },
    {
      ...baseFinding(13, server),
      name: "auth.sign_in_failed",
      severity: securityFindingSeverity("auth.sign_in_failed", ["repeat", "spread"]),
      key_version: 1,
      total: 84,
      largest: 12,
      distinct_count: 37,
      reasons: ["repeat", "spread"],
      rule: SECURITY_PRESETS_V1["auth.sign_in_failed"]
    },
    {
      ...baseFinding(140, server),
      name: "framework.decision",
      action: "account_locked",
      severity: securityFindingSeverity("framework.decision", ["account_locked_burst"]),
      status: "resolved",
      resolved_at: ago(95),
      total: 3,
      largest: 0,
      distinct_count: 0,
      reasons: ["account_locked_burst"],
      rule: FRAMEWORK_PRESETS_V1.account_locked
    }
  );
  return state;
}

// Isolated simulation. Credentials never authenticate and no notification is dispatched.
export function createSecurityMock(
  data: ReturnType<typeof createDevMockFixtures>,
  isSignedIn: () => boolean,
  capture: ReturnType<typeof createMockCapturePolicy>,
  notifications: ReturnType<typeof createNotificationMocks>
) {
  const projects = new Map<string, State>();
  return (id: string, payload: unknown): MockResponse => {
    const reply = (body: unknown, status = 200): MockResponse => ({
      body,
      status,
      headers: { "cache-control": "no-store" }
    });
    const project = data.projects.find((p) => p["project_id"] === id);
    if (!isSignedIn()) return reply({ error: "invalid_session" }, 401);
    if (!project) return reply({ error: "project_not_found" }, 404);

    const parsed = SecurityOperationSchema.safeParse(payload);
    if (!parsed.success) return reply({ error: "invalid_security_operation" }, 400);
    const op = parsed.data;
    const role = String(project["effective_role"]);
    const isRead = SecurityReadSchema.safeParse(op).success;
    const isAdminOp =
      op.op === "create" ||
      op.op === "rotate" ||
      SecurityAdminChangeSchema.safeParse(op).success;

    if (!isRead && role === "viewer") {
      return reply({ error: "forbidden" }, 403);
    }
    if (isAdminOp && (!data.session.email_verified_at || !["owner", "admin"].includes(role))) {
      return reply({ error: "verified_security_admin_required" }, 403);
    }

    const policy = CapturePolicyResponseSchema.parse(
      capture("GET", "/v1/capture-policy", id)?.body
    ).policy;
    const rules = data.captureRules
      .filter((r) => r["project_id"] === id && r["enabled"])
      .flatMap((r) => {
        const row = CaptureRuleSchema.safeParse({ ...r, id: stableId(id + String(r["id"])) });
        return row.success ? [row.data] : [];
      });
    const request_coverage = requestSecurityCoverage(policy, rules.length > 0);
    const preview = (scope: SecurityWatch): SecurityPreview => {
      const query = new URLSearchParams({
        environment: scope.environment,
        service: scope.service,
        severity: "high"
      });
      const response = notifications.handle("GET", "/v1/projects/" + id + "/alert-coverage", query);
      const { coverage } = z.object({ coverage: AlertCoverageSchema }).parse(response?.body);
      const evaluation = previewSecurityWatch(id, scope, policy, rules);
      return SecurityPreviewSchema.parse({
        ...evaluation,
        coverage,
        incident_status: null,
        preview_id: digest(JSON.stringify({ id, scope, evaluation, coverage }))
      });
    };

    const service =
      project["slug"] === "fulfilment-api"
        ? "fulfilment-api"
        : project["slug"] === "storefront"
          ? "checkout-api"
          : undefined;
    const state = projects.get(id) ?? seed(id, service);
    projects.set(id, state);
    const { sources, findings, revisions } = state;
    const conflict = () => reply({ error: "source_unavailable" }, 409);
    const notFound = () => reply({ error: "finding_not_found" }, 404);
    const ok = (updated?: number) =>
      reply(updated === undefined ? { ok: true } : { ok: true, updated });
    const issue = (sourceId: string) => reply({ id: sourceId, secret: "demo_only_" + randomUUID() });

    const projectedFindings = (): SecurityFinding[] =>
      findings.map((f) => {
        const status = effectiveStatus(f);
        return {
          ...f,
          status,
          snoozed_until: status === "snoozed" ? f.snoozed_until : null
        };
      });

    switch (op.op) {
      case "summary": {
        const all = projectedFindings();
        const open = all.filter((f) => f.status === "open");
        return reply(
          SecuritySummarySchema.parse({
            open_count: open.length,
            high_or_critical_open_count: open.filter(
              (f) => f.severity === "high" || f.severity === "critical"
            ).length,
            total_count: all.length
          })
        );
      }
      case "sources":
        return reply({ sources: structuredClone(sources.slice(0, 50)) });
      case "list": {
        const filterStatus = op.status ?? "all";
        const limit = op.limit ?? 20;
        const offset = op.offset ?? 0;
        const filtered =
          filterStatus === "all"
            ? projectedFindings()
            : projectedFindings().filter((f) => f.status === filterStatus);
        return reply(
          SecurityOverviewSchema.parse({
            sources: sources.slice(0, 50),
            findings: filtered.slice(offset, offset + limit),
            total_count: filtered.length,
            more: offset + limit < filtered.length,
            request_coverage
          })
        );
      }
      case "detail": {
        const f = projectedFindings().find((item) => item.id === op.id);
        if (!f) return notFound();
        const s = sources.find((item) => item.id === f.source_id)!;
        const evidence = firstMatches(
          new Date(f.first_at),
          { total: f.total, distinct: f.distinct_count, largest: f.largest },
          f.reasons,
          [{ category: "sign_in", n: 12, previous: 4 }]
        );
        return reply({
          ...f,
          investigation: investigate(
            f,
            evidence,
            {
              revision: revisions.get(s.id) ?? 1,
              enabled: s.enabled,
              limited: s.limited
            },
            request_coverage
          )
        });
      }
      case "preview":
        return reply(preview(op.scope));
      case "resolve":
      case "resolve_many": {
        const ids = op.op === "resolve" ? [op.id] : op.ids;
        const targets = findings.filter((f) => ids.includes(f.id));
        if (op.op === "resolve" && targets.length === 0) return notFound();
        let updated = 0;
        const nowIso = new Date().toISOString();
        for (const f of targets) {
          if (f.status !== "resolved") {
            f.status = "resolved";
            f.resolved_at = nowIso;
            f.snoozed_until = null;
            f.expected_at = null;
            updated++;
          }
        }
        return ok(updated);
      }
      case "reopen":
      case "reopen_many": {
        const ids = op.op === "reopen" ? [op.id] : op.ids;
        const targets = findings.filter((f) => ids.includes(f.id));
        if (op.op === "reopen" && targets.length === 0) return notFound();
        let updated = 0;
        for (const f of targets) {
          if (f.status !== "open") {
            f.status = "open";
            f.resolved_at = null;
            f.snoozed_until = null;
            f.expected_at = null;
            updated++;
          }
        }
        return ok(updated);
      }
      case "expect": {
        const f = findings.find((item) => item.id === op.id);
        if (!f) return notFound();
        f.status = "expected";
        f.expected_at = new Date().toISOString();
        f.resolved_at = null;
        f.snoozed_until = null;
        return ok();
      }
      case "snooze": {
        const targetMs = Date.parse(op.snoozed_until);
        if (!Number.isFinite(targetMs) || targetMs <= Date.now()) {
          return reply({ error: "invalid_snooze_until" }, 400);
        }
        const f = findings.find((item) => item.id === op.id);
        if (!f) return notFound();
        f.status = "snoozed";
        f.snoozed_until = op.snoozed_until;
        f.resolved_at = null;
        f.expected_at = null;
        return ok();
      }
      case "create": {
        const active = sources.filter((s) => !s.automatic && !s.revoked);
        if (
          active.length >= 20 ||
          active.some((s) => s.service === op.service && s.environment === op.environment)
        )
          return conflict();
        const created = source(op.service, op.environment);
        sources.unshift(created);
        return issue(created.id);
      }
      case "configure":
      case "rotate":
      case "revoke": {
        const s = sources.find((item) => item.id === op.id);
        if (!s || s.revoked || (s.automatic && op.op !== "configure")) return conflict();
        if (op.op === "rotate") return issue(s.id);
        if (op.op === "revoke") {
          Object.assign(s, { enabled: false, revoked: true });
          for (const f of findings) if (f.source_id === s.id) f.source_revoked = true;
          sources.sort((a, b) => Number(a.revoked) - Number(b.revoked));
        } else {
          if (s.enabled === op.enabled) return ok();
          s.enabled = op.enabled;
        }
        revisions.set(s.id, (revisions.get(s.id) ?? 1) + 1);
        return ok();
      }
    }
  };
}
