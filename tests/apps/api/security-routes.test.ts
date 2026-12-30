import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createApiServer } from "../../../apps/api/src/server.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";

const project = randomUUID(),
  member = randomUUID(),
  organization = randomUUID();

function setup(
  options: {
    scopedAdmin?: boolean;
    role?: "owner" | "admin" | "member" | "viewer";
    verified?: boolean;
    canonicalProjectId?: string | null;
  } = {}
) {
  const {
    scopedAdmin = false,
    role = "owner",
    verified = true,
    canonicalProjectId = null
  } = options;
  const admit = vi.fn().mockResolvedValue([{ index: 0, status: "accepted" }]);
  const sources = vi.fn().mockResolvedValue([]);
  const findings = vi.fn().mockResolvedValue({ findings: [], total_count: 0, more: false });
  const configure = vi.fn().mockResolvedValue(true);
  const revoke = vi.fn().mockResolvedValue(true);
  const resolve = vi.fn().mockResolvedValue({ matched: 1, updated: 1 });
  const reopen = vi.fn().mockResolvedValue({ matched: 1, updated: 1 });
  const expectFinding = vi.fn().mockResolvedValue(true);
  const snooze = vi.fn().mockResolvedValue(true);
  const create = vi
    .fn()
    .mockResolvedValue({ id: randomUUID(), secret: "dbundle_sec_" + "1".repeat(64) });
  const rotate = vi
    .fn()
    .mockResolvedValue({ id: randomUUID(), secret: "dbundle_sec_" + "2".repeat(64) });
  const channel = {
    email: "configured",
    slack: "unconfigured",
    webhook: "unconfigured",
    discord: "unconfigured"
  };
  const coverage = vi
    .fn()
    .mockResolvedValue({ complete: true, new_incident: channel, incident_regressed: channel });
  const deps = {
    capturePolicyManagement: {
      getCapturePolicyForProject: vi.fn().mockResolvedValue({
        preset: "balanced",
        immediate_client_error_statuses: null,
        immediate_client_error_path_rules: null
      })
    },
    captureRuleManagement: { listActiveCaptureRulesForProject: vi.fn().mockResolvedValue([]) },
    readAlertCoverage: coverage,
    memberAuth: {
      resolveMemberByTokenHash: vi.fn().mockResolvedValue({
        member_id: member,
        organization_id: organization,
        role: role === "viewer" ? "member" : role,
        revoked_at: null,
        expires_at: null,
        ...(scopedAdmin
          ? {
              token_policy: {
                mode: "projects",
                version: 1,
                permissions: ["project:read", "project:write", "project:admin"],
                projects: [{ project_id: project, origin_project_ids: [project] }]
              }
            }
          : {})
      })
    },
    projectManagement: {
      resolveProjectAccessForUser: vi.fn().mockResolvedValue({
        project_id: project,
        canonical_project_id: canonicalProjectId,
        origin_project_ids: [canonicalProjectId ?? project],
        organization_id: organization,
        effective_role: role,
        organization_plan: "free"
      })
    },
    security: {
      admit,
      summary: vi
        .fn()
        .mockResolvedValue({ open_count: 5, high_or_critical_open_count: 2, total_count: 9 }),
      sources,
      incidentStatus: vi.fn().mockResolvedValue("open"),
      verified: vi.fn().mockResolvedValue(verified),
      findings,
      configure,
      revoke,
      resolve,
      reopen,
      expect: expectFinding,
      snooze,
      create,
      rotate
    }
  } as unknown as ApiDependencies;

  return {
    app: createApiServer(deps),
    policy: vi.mocked(deps.capturePolicyManagement!.getCapturePolicyForProject),
    sources,
    findings,
    admit,
    coverage,
    configure,
    revoke,
    resolve,
    reopen,
    expectFinding,
    snooze,
    create,
    rotate
  };
}

it("serves summary, sources, list, detail, preview, and aligned lifecycle triage cleanly", async () => {
  const { app, sources, policy, configure, resolve, reopen, expectFinding, snooze, revoke } = setup(
    { scopedAdmin: true, role: "admin" }
  );
  const post = (payload: Record<string, unknown>) =>
    app.inject({
      method: "POST",
      url: "/v1/projects/" + project + "/security",
      headers: { authorization: "Bearer dbundle_mem_owner_token" },
      payload
    });

  const summary = await post({ op: "summary" });
  expect(summary.headers["cache-control"]).toBe("no-store");
  expect(summary.json()).toEqual({
    open_count: 5,
    high_or_critical_open_count: 2,
    total_count: 9
  });
  expect(sources).not.toHaveBeenCalled();

  expect((await post({ op: "sources" })).json()).toEqual({ sources: [] });
  expect(policy).not.toHaveBeenCalled();

  const list = await post({ op: "list", status: "open", limit: 10, offset: 0 });
  expect(list.statusCode).toBe(200);
  expect(list.json()).toMatchObject({
    findings: [],
    total_count: 0,
    more: false,
    request_coverage: {
      preset: "balanced",
      statuses: { "401": "inactive", "403": "inactive", "404": "inactive", "429": "general" }
    }
  });

  const preview = await post({
    op: "preview",
    scope: {
      status: 429,
      path: "/wp-login.php",
      method: "POST",
      environment: "production",
      service: "api"
    }
  });
  expect(preview.statusCode).toBe(200);
  expect(preview.json()).toMatchObject({ state: "immediate", incident_status: "open" });

  const id = randomUUID();
  expect((await post({ op: "detail", id })).statusCode).toBe(404);

  expect((await post({ op: "resolve", id })).json()).toEqual({ ok: true, updated: 1 });
  expect(resolve).toHaveBeenCalledWith(project, [id], member);

  resolve.mockResolvedValueOnce({ matched: 0, updated: 0 });
  expect((await post({ op: "resolve", id })).statusCode).toBe(404);

  expect((await post({ op: "reopen", id })).json()).toEqual({ ok: true, updated: 1 });
  expect(reopen).toHaveBeenCalledWith(project, [id]);

  expect((await post({ op: "expect", id })).json()).toEqual({ ok: true });
  expect(expectFinding).toHaveBeenCalledWith(project, id, member);

  const past = new Date(Date.now() - 60_000).toISOString();
  expect((await post({ op: "snooze", id, snoozed_until: past })).statusCode).toBe(400);
  expect(snooze).not.toHaveBeenCalled();

  const future = new Date(Date.now() + 86_400_000).toISOString();
  expect((await post({ op: "snooze", id, snoozed_until: future })).json()).toEqual({ ok: true });
  expect(snooze).toHaveBeenCalledWith(project, id, future);

  expect((await post({ op: "configure", id })).statusCode).toBe(400);
  expect((await post({ op: "configure", id, enabled: false })).json()).toEqual({ ok: true });
  expect(configure).toHaveBeenCalledWith(project, id, false);

  expect((await post({ op: "revoke", id })).statusCode).toBe(200);
  expect(revoke).toHaveBeenCalledWith(project, id);

  revoke.mockResolvedValueOnce(false);
  expect((await post({ op: "revoke", id })).statusCode).toBe(409);

  await app.close();
});

it("enforces two-tier role permissions: members read & triage, viewers read-only, admins manage sources", async () => {
  const id = randomUUID();
  const postTo = (app: ReturnType<typeof createApiServer>, payload: Record<string, unknown>) =>
    app.inject({
      method: "POST",
      url: `/v1/projects/${project}/security`,
      headers: { authorization: "Bearer dbundle_mem_token" },
      payload
    });

  // Viewer: can read summary/list/sources, cannot triage or administer sources.
  {
    const { app } = setup({ role: "viewer" });
    expect((await postTo(app, { op: "summary" })).statusCode).toBe(200);
    expect((await postTo(app, { op: "list" })).statusCode).toBe(200);
    expect((await postTo(app, { op: "resolve", id })).statusCode).toBe(403);
    expect((await postTo(app, { op: "configure", id, enabled: false })).statusCode).toBe(403);
    await app.close();
  }

  // Member: can read AND triage findings, cannot configure/revoke/create sources.
  {
    const { app } = setup({ role: "member" });
    expect((await postTo(app, { op: "summary" })).statusCode).toBe(200);
    expect((await postTo(app, { op: "resolve", id })).statusCode).toBe(200);
    expect((await postTo(app, { op: "configure", id, enabled: false })).statusCode).toBe(403);
    expect((await postTo(app, { op: "revoke", id })).statusCode).toBe(403);
    await app.close();
  }

  // Automated token: even scoped admin cannot create/rotate secrets.
  {
    const { app } = setup({ scopedAdmin: true, role: "owner" });
    expect(
      (await postTo(app, { op: "create", service: "api", environment: "production" })).statusCode
    ).toBe(403);
    expect((await postTo(app, { op: "rotate", id })).statusCode).toBe(403);
    expect((await postTo(app, { op: "configure", id, enabled: false })).statusCode).toBe(200);
    await app.close();
  }

  // Broad unscoped owner token: can read & triage, cannot administer sources without project:admin scope.
  {
    const { app } = setup({ scopedAdmin: false, role: "owner" });
    expect((await postTo(app, { op: "summary" })).statusCode).toBe(200);
    expect((await postTo(app, { op: "resolve", id })).statusCode).toBe(200);
    expect((await postTo(app, { op: "configure", id, enabled: false })).statusCode).toBe(403);
    await app.close();
  }

  // Non-canonical merged legacy project: denied.
  {
    const { app } = setup({ role: "owner", canonicalProjectId: randomUUID() });
    expect((await postTo(app, { op: "summary" })).statusCode).toBe(403);
    await app.close();
  }
});

it("rejects general tokens, browser origins and excess fields before durable admission", async () => {
  const { app, admit } = setup();
  const request = (token: string, headers = {}, extra = {}) =>
    app.inject({
      method: "POST",
      url: "/v1/security/events",
      headers: { authorization: "Bearer " + token, ...headers },
      payload: { events: [{}], ...extra }
    });
  const token = "dbundle_sec_" + "a".repeat(64);
  for (const other of ["dbundle_mem_test", "dbundle_proj_test", "invalid"])
    expect((await request(other)).statusCode).toBe(401);
  expect((await request(token, { origin: "https://site.test" })).statusCode).toBe(403);
  expect((await request(token, {}, { token: "private" })).statusCode).toBe(400);
  expect((await request(token, { cookie: "session=invalid" })).statusCode).toBe(403);
  expect((await request(token, {}, { events: Array(26).fill({}) })).statusCode).toBe(400);
  const large = await request(token, {}, { events: [{ input: "a".repeat(32768) }] });
  expect(large.statusCode).toBe(413);
  expect(large.json()).toEqual({ error: "payload_too_large" });
  expect(large.body).not.toContain("a".repeat(40));
  expect(admit).not.toHaveBeenCalled();
  expect((await request(token)).statusCode).toBe(202);
  await app.close();
});
