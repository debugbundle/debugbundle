import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createApiServer } from "../../../apps/api/src/server.js";
import { createAvailabilityMaintenanceClient } from "../../../apps/cli/src/availability-maintenance-client.js";
import { runCli } from "../../../apps/cli/src/main.js";
import { createAvailabilityMaintenanceMcpTools } from "../../../apps/mcp/src/availability-maintenance-tools.js";
import { buildCsrfToken, SESSION_COOKIE_NAME } from "../../../packages/auth/src/index.js";
import { AvailabilityMaintenanceError } from "../../../packages/storage/src/availability-maintenance-store.js";
import {
  createIncidentRetrievalDependency,
  createMemberAuthDependency,
  createObjectStoreReaderDependency,
  createTokenManagementDependency,
  createWebhookDeliveryDependency
} from "../../helpers/api-ingestion-dependencies.js";

const root = "/v1/operator/availability-maintenance";
const member = "dbundle_mem_maintenance_fixture";
const proof = "a".repeat(43);
const sessionToken = "maintenance-session-fixture";
const user_id = "11111111-1111-4111-8111-111111111111";
const organization_id = "22222222-2222-4222-8222-222222222222";
const session_id = "33333333-3333-4333-8333-333333333333";
const id = "44444444-4444-4444-8444-444444444444";
const tokenId = "55555555-5555-4555-8555-555555555555";
const windowInput = { expires_at: "2026-11-27T23:50:00.000Z", reason: "Test window" };
const window = {
  ...windowInput,
  id,
  starts_at: "2026-11-27T23:00:00.000Z",
  ended_at: null,
  created_by_user_id: user_id,
  ended_by_user_id: null,
  created_at: "2026-11-27T23:00:00.000Z"
};
const browser = {
  cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
  "x-csrf-token": buildCsrfToken(sessionToken)
};
const delegation = {
  authorization: `Bearer ${member}`,
  "x-debugbundle-operator-authorization": `Bearer ${proof}`
};

function fixture() {
  const session = {
    user_id,
    organization_id,
    session_id,
    role: "owner" as const,
    email: "operator@example.test",
    email_verified_at: window.created_at,
    session_auth_method: "email_code" as const,
    revoked_at: null,
    created_at: window.created_at,
    expires_at: window.expires_at
  };
  const resolveSessionByToken = vi.fn().mockResolvedValue(session);
  const store = {
    list: vi.fn().mockResolvedValue([window]),
    start: vi.fn().mockResolvedValue(window),
    end: vi.fn().mockResolvedValue(window)
  };
  const operators = {
    isAllowed: (email: string): boolean => email === "operator@example.test",
    authorize: vi.fn().mockResolvedValue({ user_id, organization_id }),
    issue: vi.fn().mockResolvedValue({ proof, expires_at: window.expires_at, actions: ["read"] }),
    revoke: vi.fn().mockResolvedValue(undefined)
  };
  const createAuditLog = vi.fn().mockResolvedValue(undefined);
  const app = createApiServer({
    availabilityMaintenance: { store, operators },
    ingestionPersistence: { persistAndEnqueue: vi.fn() },
    ingestionMetadata: { resolveProjectByTokenHash: vi.fn() },
    memberAuth: createMemberAuthDependency(),
    incidentRetrieval: createIncidentRetrievalDependency(),
    objectStoreReader: createObjectStoreReaderDependency(),
    tokenManagement: createTokenManagementDependency(),
    webhookDelivery: createWebhookDeliveryDependency(),
    auditLogging: { createAuditLog },
    webAuth: {
      resolveSessionByToken,
      requestEmailCode: vi.fn(),
      verifyEmailCode: vi.fn(),
      beginGithubAuth: vi.fn(),
      completeGithubAuth: vi.fn(),
      acceptInviteForSession: vi.fn(),
      revokeSessionByToken: vi.fn()
    }
  });
  return { app, operators, store, session, resolveSessionByToken, createAuditLog };
}

describe("availability maintenance callers", () => {
  it("requires verified operator access and audits browser-issued delegation without recording the proof", async () => {
    const { app, operators, session, resolveSessionByToken, createAuditLog } = fixture();
    try {
      expect(
        (await app.inject({ url: root, headers: { authorization: delegation.authorization } }))
          .statusCode
      ).toBe(404);
      resolveSessionByToken.mockResolvedValueOnce({
        ...session,
        session_auth_method: "github_oauth"
      });
      expect((await app.inject({ url: `${root}/access-status`, headers: browser })).json()).toEqual(
        { status: "email_auth_required" }
      );
      expect((await app.inject({ url: `${root}/access-status`, headers: browser })).json()).toEqual(
        { status: "ready" }
      );
      const issue = { method: "POST" as const, url: `${root}/delegations` };
      expect(
        (
          await app.inject({
            ...issue,
            headers: delegation,
            payload: { member_token_id: tokenId, actions: ["read"] }
          })
        ).statusCode
      ).toBe(404);
      expect(
        (
          await app.inject({
            ...issue,
            headers: browser,
            payload: { member_token_id: tokenId, actions: ["read", "read"] }
          })
        ).statusCode
      ).toBe(400);
      const granted = await app.inject({
        ...issue,
        headers: browser,
        payload: { member_token_id: tokenId, actions: ["read"] }
      });
      expect(granted.statusCode).toBe(201);
      expect(granted.json()).toMatchObject({ proof });
      expect(operators.issue).toHaveBeenCalledWith({
        user_id,
        session_id,
        member_token_id: tokenId,
        actions: ["read"]
      });
      expect(
        (
          await app.inject({
            method: "POST",
            url: `${root}/delegations/revoke`,
            headers: browser,
            payload: { proof }
          })
        ).statusCode
      ).toBe(204);
      expect(operators.revoke).toHaveBeenCalledWith({ user_id, proof });
      expect(JSON.stringify(createAuditLog.mock.calls)).not.toContain(proof);
    } finally {
      await app.close();
    }
  });

  it("uses the same readiness and write routes from the CLI and ordinary MCP", async () => {
    const { app, store, operators } = fixture();
    const directory = await mkdtemp(join(tmpdir(), "debugbundle-maintenance-client-"));
    try {
      const client = createAvailabilityMaintenanceClient({
        async request(input) {
          const response = await app.inject({
            method: input.method,
            url: input.path,
            headers: delegation,
            ...(input.body === undefined ? {} : { payload: input.body as object })
          });
          return { status: response.statusCode, body: response.json<unknown>() };
        }
      });
      const tools = createAvailabilityMaintenanceMcpTools(client);
      const auth = { bearerToken: member, operatorAuthorization: proof };
      await expect(
        tools.list_availability_maintenance_windows({ ...auth, limit: 4 })
      ).resolves.toEqual({ windows: [window] });
      expect(store.list).toHaveBeenCalledWith(4);
      store.start.mockRejectedValueOnce(new AvailabilityMaintenanceError("window_overlap"));
      await expect(
        tools.start_availability_maintenance_window({ ...auth, window: windowInput })
      ).rejects.toThrow("window_overlap");
      await expect(
        tools.start_availability_maintenance_window({ ...auth, window: windowInput })
      ).resolves.toEqual({ window });
      await expect(
        tools.end_availability_maintenance_window({ ...auth, windowId: id })
      ).resolves.toEqual({ window });
      expect(operators.authorize).toHaveBeenCalledWith({
        bearer_token: member,
        proof,
        action: "manage"
      });

      const authFile = join(directory, "auth.json");
      const proofFile = join(directory, "proof");
      const base_url = await app.listen({ host: "127.0.0.1", port: 0 });
      await writeFile(authFile, JSON.stringify({ base_url, bearer_token: member }), {
        mode: 0o600
      });
      await writeFile(proofFile, proof, { mode: 0o600 });
      const credentialOptions = ["--auth-file", authFile, "--operator-proof-file", proofFile];
      const argv = ["health", "maintenance"];
      const result = await runCli([...argv, "list", ...credentialOptions]);
      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.output)).toEqual({ windows: [window] });
      const start = await runCli([
        ...argv,
        "start",
        "--reason",
        windowInput.reason,
        "--expires-at",
        windowInput.expires_at,
        ...credentialOptions
      ]);
      expect(start.exitCode).toBe(0);
      expect(JSON.parse(start.output)).toEqual({ window });
      const end = await runCli([...argv, "end", id, ...credentialOptions]);
      expect(JSON.parse(end.output)).toEqual({ window });
      if (process.platform !== "win32") {
        await chmod(proofFile, 0o644);
        const insecure = await runCli([...argv, "list", ...credentialOptions]);
        expect(insecure).toMatchObject({ exitCode: 1, output: expect.stringContaining("0600") });
      }
    } finally {
      await app.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
