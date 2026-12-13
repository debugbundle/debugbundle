import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { planSecurityRecommendations } from "../../../packages/smart-improvements/src/security-planning.js";

describe("Smart Improvements preventative security recommendations", () => {
  it("prioritizes revoked credentials, recurring bursts, repeated expected patterns, limits, and inactive coverage", () => {
    const revokedId = randomUUID();
    const recurringId = randomUUID();
    const expectedId = randomUUID();
    const recs = planSecurityRecommendations({
      privacy_mode: "full",
      findings: [
        {
          id: revokedId,
          name: "auth.revoked_credential_presented",
          action: null,
          severity: "critical",
          status: "open",
          service: "billing-api",
          environment: "production",
          episode_count: 2,
          total: 3,
          reasons: ["repeat"]
        },
        {
          id: recurringId,
          name: "request.rate_limited",
          action: null,
          severity: "high",
          status: "open",
          service: "auth-api",
          environment: "production",
          episode_count: 4,
          total: 42,
          reasons: ["rate_limit_burst", "sign_in_increase"]
        },
        {
          id: expectedId,
          name: "request.probe_pattern",
          action: null,
          severity: "low",
          status: "expected",
          service: "web-edge",
          environment: "production",
          episode_count: 5,
          total: 20,
          reasons: ["probe_pattern"]
        }
      ],
      limited_source_count: 1,
      has_active_server_sources: true,
      auth_request_coverage_inactive: true
    });

    expect(recs).toHaveLength(5);
    expect(recs.map((r) => r.kind)).toEqual([
      "revoked_credential_reuse",
      "recurring_security_finding",
      "repeated_expected_pattern",
      "security_source_limited",
      "inactive_auth_coverage"
    ]);
    expect(recs[0]).toMatchObject({
      ref: "s1",
      severity: "critical",
      finding_id: revokedId,
      link_target: "finding"
    });
    expect(recs[4]?.link_target).toBe("capture_policy");
  });

  it("masks service and environment identifiers in restricted privacy mode", () => {
    const recs = planSecurityRecommendations({
      privacy_mode: "restricted",
      findings: [
        {
          id: randomUUID(),
          name: "auth.sign_in_failed",
          action: null,
          severity: "high",
          status: "open",
          service: "secret-tenant-api",
          environment: "staging-eu",
          episode_count: 3,
          total: 50,
          reasons: ["repeat"]
        }
      ],
      limited_source_count: 0,
      has_active_server_sources: false,
      auth_request_coverage_inactive: false
    });
    expect(recs).toHaveLength(1);
    expect(JSON.stringify(recs)).not.toContain("secret-tenant-api");
    expect(JSON.stringify(recs)).not.toContain("staging-eu");
  });
});
