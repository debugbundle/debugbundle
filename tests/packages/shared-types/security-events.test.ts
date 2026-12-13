import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  SecurityEventSchema,
  SecurityRouteScopeSchema,
  securityFindingSeverity,
  summariseSecurityWindow
} from "../../../packages/shared-types/src/security-events.js";
import { previewSecurityWatch } from "../../../packages/event-normalizer/src/security-watch.js";
import {
  PRESET_DEFAULTS,
  RequestSecurityCoverageSchema,
  SecurityEventSchema as PublicSecurityEventSchema,
  SecurityInvestigationSchema,
  type CaptureRule
} from "../../../packages/shared-types/src/index.js";

it("exposes the application security schemas at the shared package root", () => {
  expect(PublicSecurityEventSchema).toBe(SecurityEventSchema);
  expect(SecurityInvestigationSchema.shape).toHaveProperty("first_matches");
  expect(RequestSecurityCoverageSchema.shape).toHaveProperty("statuses");
});

const project = randomUUID();
const watch = {
  method: "POST",
  path: "/admin/export",
  status: 403,
  service: "api",
  environment: "production"
} as const;
const rule: CaptureRule = {
  id: randomUUID(),
  project_id: project,
  enabled: true,
  name: "exports",
  description: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  expires_at: null,
  action: "threshold",
  threshold_count: 5,
  threshold_window_seconds: 300,
  threshold_group_by: "fingerprint",
  sample_rate: null,
  sample_event_class: null,
  created_by_user_id: null,
  created_from_incident_id: null,
  created_from_event_id: null,
  matcher: {
    event_types: ["request_event"],
    request_url: { path_equals: watch.path },
    status_codes: [403]
  },
  hit_count: 0,
  last_matched_at: null
};
const balanced = { preset: "balanced" as const, ...PRESET_DEFAULTS.balanced };
const promoted = {
  ...balanced,
  immediate_client_error_path_rules: [
    { status_code: 403, path_pattern: watch.path, methods: ["POST" as const] }
  ]
};

describe("sensitive route preview", () => {
  it("only evaluates thresholds on eligible requests", () => {
    expect(previewSecurityWatch(project, watch, balanced, [rule]).state).toBe("inactive");
    expect(previewSecurityWatch(project, watch, promoted, [rule])).toMatchObject({
      state: "threshold",
      count: 5,
      window_seconds: 300
    });
    expect(previewSecurityWatch(project, { ...watch, method: "GET" }, promoted, [rule]).state).toBe(
      "inactive"
    );
    expect(previewSecurityWatch(project, { ...watch, status: 429 }, balanced, [rule]).state).toBe(
      "immediate"
    );
  });
  it("shows sampling or demotion instead of promising a notification", () => {
    for (const action of ["demote", "sample", "drop"] as const) {
      expect(
        previewSecurityWatch(project, watch, promoted, [{ ...rule, action, sample_rate: 0.2 }])
          .state
      ).toBe(action);
    }
  });
  it("accepts static paths with dots such as /wp-login.php and rejects traversal or unsafe paths", () => {
    expect(SecurityRouteScopeSchema.safeParse({ ...watch, path: "/wp-login.php" }).success).toBe(
      true
    );
    expect(SecurityRouteScopeSchema.safeParse({ ...watch, path: "/api/v1.2/login" }).success).toBe(
      true
    );
    for (const path of [
      "https://example.test/a",
      "/login?token=abc",
      "/login#x",
      "/a/../b",
      "/users/user@example.test"
    ]) {
      expect(SecurityRouteScopeSchema.safeParse({ ...watch, path }).success).toBe(false);
    }
  });
});

describe("deterministic severity classification", () => {
  it("assigns critical, high, medium, and low severities consistently", () => {
    expect(securityFindingSeverity("auth.revoked_credential_presented")).toBe("critical");
    expect(securityFindingSeverity("auth.sign_in_failed")).toBe("high");
    expect(securityFindingSeverity("admin.action_denied")).toBe("high");
    expect(securityFindingSeverity("framework.decision")).toBe("high");
    expect(securityFindingSeverity("request.unauthorized", ["unauthorized_burst"])).toBe("medium");
    expect(securityFindingSeverity("request.unauthorized", ["sign_in_increase"])).toBe("high");
    expect(securityFindingSeverity("request.access_denied", ["privileged_increase"])).toBe("high");
    expect(securityFindingSeverity("request.rate_limited", ["rate_limit_burst"])).toBe("medium");
    expect(securityFindingSeverity("request.probe_pattern", ["probe_pattern"])).toBe("low");
  });
});

describe("security observations", () => {
  const failure = {
    schema_version: 1,
    event_id: randomUUID(),
    occurred_at: new Date().toISOString(),
    name: "auth.sign_in_failed"
  };
  it("accepts missing account references but rejects identity and credentials", () => {
    expect(SecurityEventSchema.safeParse(failure).success).toBe(true);
    for (const extra of [
      { email: "person@example.org" },
      { account_ref: "raw" },
      { token: "sensitive" },
      { name: "auth.revoked_credential_presented" },
      { name: "admin.action_denied", action: "arbitrary" }
    ]) {
      expect(SecurityEventSchema.safeParse({ ...failure, ...extra }).success).toBe(false);
    }
  });
  it.each([
    [[9], false, false],
    [[10], true, false],
    [[30], true, false],
    [Array(15).fill(2), false, true],
    [[12, ...Array(36).fill(2)], true, true],
    [[], false, false]
  ] as const)("separates repeated and widespread failures for %j", (counts, repeat, spread) => {
    const result = summariseSecurityWindow(counts, 10, 30, 15);
    expect(result).toMatchObject({ repeat, spread, distinct: counts.length });
    expect(result.largest).toBe(Math.max(0, ...counts));
  });
});
