import { describe, it, expect } from "vitest";
import {
  requestSecurityCoverage,
  classifyRequestSecurity,
  requestSecurityReasons
} from "../../../packages/shared-types/src/request-security.js";
import {
  SecurityEventSchema,
  describeSecurityFinding
} from "../../../packages/shared-types/src/security-events.js";

import { PRESET_DEFAULTS } from "../../../packages/shared-types/src/capture-policy.js";

describe("reference-free framework evidence", () => {
  it.each([
    ["account_locked", "account lockouts"],
    ["sign_in_failed", "failed sign-ins"],
    ["access_denied", "access denials"],
    ["csrf_rejected", "CSRF rejections"]
  ])("describes %s without inferring an identity", (action, label) => {
    const text = describeSecurityFinding({
      name: "framework.decision",
      total: 20,
      distinct_count: 0,
      largest: 0,
      action
    });
    expect(text).toContain(label);
    expect(text).toContain("no account or actor information");
  });
});

describe("automatic request evidence", () => {
  it("reports the server policy separately from actual observations and per-route rules", () => {
    expect(
      requestSecurityCoverage({ ...PRESET_DEFAULTS.minimal, preset: "minimal" }, false).statuses
    ).toEqual({ 401: "inactive", 403: "inactive", 404: "inactive", 429: "inactive" });
    expect(
      requestSecurityCoverage(
        {
          ...PRESET_DEFAULTS.balanced,
          preset: "balanced",
          immediate_client_error_path_rules: [
            { status_code: 403, path_pattern: "/admin/export", methods: ["POST"] }
          ]
        },
        true
      )
    ).toEqual({
      preset: "balanced",
      rules_present: true,
      statuses: { 401: "inactive", 403: "selected_routes", 404: "inactive", 429: "general" }
    });
    expect(
      requestSecurityCoverage({ ...PRESET_DEFAULTS.investigative, preset: "investigative" }, false)
        .statuses
    ).toEqual({ 401: "general", 403: "general", 404: "general", 429: "general" });
  });
  it("uses only finite categories, never attacker supplied identifiers or account identity", () => {
    expect(classifyRequestSecurity("POST", "/auth/login?name=someone", 401)).toEqual({
      name: "request.unauthorized",
      category: "sign_in"
    });
    expect(classifyRequestSecurity("GET", "/admin/people/123", 403)?.category).toBe("privileged");
    expect(classifyRequestSecurity("POST", "/my-admin/logins", 429)).toEqual({
      name: "request.rate_limited",
      category: "other"
    });
    expect(classifyRequestSecurity("GET", "/login", 401)?.category).toBe("other");
    expect(classifyRequestSecurity("GET", "/login", 500)).toBeNull();
    expect(classifyRequestSecurity("OPTIONS", "/admin", 401)).toBeNull();
    expect(
      SecurityEventSchema.safeParse({
        name: "request.rate_limited",
        schema_version: 1,
        occurred_at: new Date().toISOString(),
        event_id: crypto.randomUUID()
      }).success
    ).toBe(false);
  });
  it("excludes routine misses and requires several distinct probe families", () => {
    for (const path of [
      "/",
      "/missing",
      "/favicon.ico",
      "/robots.txt",
      "/wp-login.php",
      "/images/a.png",
      "/a?path=/.env"
    ])
      expect(classifyRequestSecurity("GET", path, 404)).toBeNull();
    expect(classifyRequestSecurity("GET", "/.ENV?x=secret", 404)?.category).toBe("configuration");
    expect(classifyRequestSecurity("POST", "/.env", 404)).toBeNull();
    expect(classifyRequestSecurity("GET", "/.git/config", 404)?.category).toBe("repository");
    expect(classifyRequestSecurity("GET", "/vendor/phpunit/other", 404)?.category).toBe("tooling");
    expect(
      requestSecurityReasons("request.probe_pattern", [
        { category: "repository", n: 80, previous: 0 }
      ])
    ).toEqual([]);
    expect(
      requestSecurityReasons(
        "request.probe_pattern",
        ["configuration", "repository", "tooling"].map((category) => ({
          category,
          n: 3,
          previous: 0
        }))
      )
    ).toEqual(["multiple_probe_families"]);
  });
  it("requires volume and an observed comparison window for change claims", () => {
    const result = (n: number, previous: number, category = "sign_in") =>
      requestSecurityReasons("request.unauthorized", [{ category, n, previous }]);
    expect(result(9, 3)).toEqual([]);
    expect(result(10, 0)).toEqual([]);
    expect(result(10, 4)).toEqual([]);
    expect(result(10, 3)).toEqual(["sign_in_increase"]);
    expect(result(12, 4, "privileged")).toEqual(["privileged_increase"]);
    expect(result(12, 4, "other")).toEqual([]);
    expect(result(20, 5)).toEqual(["unauthorized_burst", "sign_in_increase"]);
    expect(
      requestSecurityReasons("request.access_denied", [{ category: "other", n: 20, previous: 0 }])
    ).toEqual(["denial_burst"]);
    expect(
      requestSecurityReasons("request.rate_limited", [{ category: "other", n: 11, previous: 0 }])
    ).toEqual([]);
    expect(
      requestSecurityReasons("request.rate_limited", [{ category: "other", n: 12, previous: 0 }])
    ).toEqual(["rate_limit_burst"]);
    for (const name of [
      "request.access_denied",
      "request.unauthorized",
      "request.rate_limited",
      "request.probe_pattern"
    ] as const) {
      const description = describeSecurityFinding({
        name,
        total: 23,
        distinct_count: 3,
        largest: 20,
        action: null
      });
      expect(description).toContain("23");
      expect(description).toContain("reported");
      expect(description).not.toContain("credential");
    }
  });
});
