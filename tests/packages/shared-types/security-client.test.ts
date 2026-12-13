import { investigationFixture } from "../../helpers/security-finding.js";
import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { securityRequest } from "../../../packages/alert-client/src/security.js";

it("keeps lists compact and reads details while rejecting malformed trigger evidence", async () => {
  const input = { bearerToken: "member", projectId: randomUUID() };
  const finding = investigationFixture();
  const { investigation, ...summary } = finding;
  const list = { sources: [], total_count: 1, more: false, findings: [finding] };
  const request = vi
    .fn()
    .mockResolvedValueOnce({ status: 200, body: list })
    .mockResolvedValueOnce({ status: 200, body: summary })
    .mockResolvedValueOnce({
      status: 200,
      body: {
        ...finding,
        investigation: {
          ...investigation,
          first_matches: [{ ...investigation.first_matches[0], account_ref: "private" }]
        }
      }
    });
  expect(await securityRequest({ request }, { ...input, operation: { op: "list" } })).toEqual({
    sources: [],
    total_count: 1,
    more: false,
    findings: [summary]
  });
  const detail = { ...input, operation: { op: "detail", id: finding.id } };
  expect(await securityRequest({ request }, detail)).toEqual(summary);
  await expect(securityRequest({ request }, detail)).rejects.toThrow("Invalid security result");
});

it("checks response types and propagates structured API failure reasons safely", async () => {
  const input = { bearerToken: "member", projectId: randomUUID() };
  const preview = {
    state: "inactive",
    eligible: false,
    count: null,
    window_seconds: null,
    group_by: null,
    incident_status: null,
    rule_id: null,
    action: null,
    coverage: null,
    preview_id: "safe"
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce({ status: 200, body: preview })
    .mockResolvedValueOnce({ status: 200, body: { ok: true, updated: 1, secret: "private" } })
    .mockResolvedValueOnce({ status: 403, body: { error: "verified_security_admin_required" } })
    .mockResolvedValueOnce({ status: 404, body: { error: "finding_not_found" } })
    .mockResolvedValueOnce({ status: 400, body: { error: "invalid_snooze_until" } })
    .mockResolvedValueOnce({ status: 503, body: { error: "security_unavailable" } });

  expect(
    await securityRequest(
      { request },
      {
        ...input,
        operation: {
          op: "preview",
          scope: {
            service: "api",
            environment: "production",
            method: "POST",
            path: "/wp-login.php",
            status: 401
          }
        }
      }
    )
  ).toEqual(preview);

  const resolve = { ...input, operation: { op: "resolve", id: randomUUID() } };
  expect(await securityRequest({ request }, resolve)).toEqual({ ok: true, updated: 1 });
  await expect(securityRequest({ request }, resolve)).rejects.toThrow(
    /Verified project owner or administrator/
  );
  await expect(securityRequest({ request }, resolve)).rejects.toThrow(/not found/i);
  await expect(securityRequest({ request }, resolve)).rejects.toThrow(/snoozed_until/);
  await expect(securityRequest({ request }, resolve)).rejects.toThrow(
    /503: security_unavailable/
  );
});

it("validates read results and refuses automated secret issuance", async () => {
  const input = { bearerToken: "member", projectId: randomUUID() };
  const request = vi.fn().mockResolvedValue({
    status: 200,
    body: { sources: [], findings: [], total_count: 0, more: false, secret: "never return" }
  });
  await expect(
    securityRequest({ request }, { ...input, operation: { op: "create" } })
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  const result = await securityRequest(
    { request },
    { ...input, operation: { op: "list", status: "open" } }
  );
  expect(result).toEqual({ sources: [], findings: [], total_count: 0, more: false });
  expect(request).toHaveBeenCalledWith({
    method: "POST",
    path: "/v1/projects/" + input.projectId + "/security",
    body: { op: "list", status: "open" },
    bearerToken: input.bearerToken
  });
});
