import { describe, expect, it, vi } from "vitest";

import { createApiServer } from "../../../apps/api/src/server.ts";
import { mockedObject, type MockedMethods } from "../../helpers/vitest.ts";

type ApiServerDependencies = Parameters<typeof createApiServer>[0];
type WebAuthDependency = MockedMethods<NonNullable<ApiServerDependencies["webAuth"]>>;

function createAuthServer(webAuthOverrides: Partial<WebAuthDependency> = {}) {
  return createApiServer({
    ingestionPersistence: {
      persistAndEnqueue: vi.fn()
    },
    ingestionMetadata: {
      resolveProjectByTokenHash: vi.fn()
    },
    memberAuth: mockedObject<ApiServerDependencies["memberAuth"]>({
      resolveMemberByTokenHash: vi.fn().mockResolvedValue(null)
    }),
    webAuth: mockedObject<NonNullable<ApiServerDependencies["webAuth"]>>({
      requestEmailCode: vi.fn().mockResolvedValue({ ok: true, code_sent: true }),
      verifyEmailCode: vi.fn(),
      beginGithubAuth: vi.fn(),
      completeGithubAuth: vi.fn(),
      acceptInviteForSession: vi.fn(),
      resolveSessionByToken: vi.fn().mockResolvedValue(null),
      revokeSessionByToken: vi.fn().mockResolvedValue(true),
      ...webAuthOverrides
    }),
    tokenManagement: mockedObject<ApiServerDependencies["tokenManagement"]>({
      listProjectTokensForOrganization: vi.fn().mockResolvedValue([]),
      createProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeProjectTokenForOrganization: vi.fn().mockResolvedValue(null),
      listMemberTokensForOrganization: vi.fn().mockResolvedValue([]),
      createMemberTokenForOrganization: vi.fn().mockResolvedValue(null),
      revokeMemberTokenForOrganization: vi.fn().mockResolvedValue(null)
    }),
    projectManagement: {
      listProjectsForOrganization: vi.fn().mockResolvedValue([]),
      createProjectForOrganization: vi.fn().mockResolvedValue(null),
      updateProjectForOrganization: vi.fn().mockResolvedValue(null),
      deleteProjectForOrganization: vi.fn().mockResolvedValue(null)
    },
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn().mockResolvedValue([]),
      getIncidentForOrganization: vi.fn().mockResolvedValue(null),
      listIncidentLogsForOrganization: vi.fn().mockResolvedValue([])
    },
    objectStoreReader: {
      getObject: vi.fn()
    },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue({ deliveries: [] }),
      retryDeliveryForOrganization: vi.fn().mockResolvedValue(null)
    },
    auditLogging: mockedObject<NonNullable<ApiServerDependencies["auditLogging"]>>({
      createAuditLog: vi.fn().mockResolvedValue(undefined)
    })
  });
}

describe("api browser auth signup signal", () => {
  it("signals newly created email accounts only to the first-party browser profile", async (): Promise<void> => {
    const verifyEmailCode = vi.fn().mockResolvedValue({
      ok: true,
      session_token: "session-secret",
      created_user: true,
      session: {
        session_id: "ses_new",
        user_id: "usr_new",
        email: "new@example.com",
        email_verified_at: "2026-03-16T00:00:00.000Z",
        organization_id: "org_new",
        role: "owner",
        created_at: "2026-03-16T00:00:00.000Z",
        expires_at: "2026-03-16T04:00:00.000Z",
        revoked_at: null,
        has_email_auth: true,
        has_github_oauth: false
      }
    });
    const app = createAuthServer({ verifyEmailCode });

    const defaultVerify = await app.inject({
      method: "POST",
      url: "/v1/auth/verify-code",
      payload: { email: "new@example.com", code: "123456" }
    });
    expect(defaultVerify.statusCode).toBe(200);
    expect(defaultVerify.json()).not.toHaveProperty("created_user");

    const internalVerify = await app.inject({
      method: "POST",
      url: "/v1/auth/verify-code",
      headers: { accept: "application/json; profile=debugbundle-internal" },
      payload: { email: "new@example.com", code: "123456" }
    });
    expect(internalVerify.statusCode).toBe(200);
    expect(internalVerify.json()).toMatchObject({ created_user: true });
  });

  it("appends signup=1 to GitHub callback redirects only when a new account was created", async (): Promise<void> => {
    const baseSession = {
      session_id: "ses_gh",
      user_id: "usr_gh",
      email: "gh@example.com",
      email_verified_at: "2026-03-16T00:00:00.000Z",
      organization_id: "org_gh",
      role: "owner" as const,
      created_at: "2026-03-16T00:00:00.000Z",
      expires_at: "2026-03-16T04:00:00.000Z",
      revoked_at: null,
      has_email_auth: false,
      has_github_oauth: true
    };
    const completeGithubAuth = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        session_token: "session-secret",
        created_user: true,
        accepted_terms_at: "2026-03-16T00:00:00.000Z",
        redirect_url: "http://localhost:5291/auth/github/callback",
        session: baseSession
      })
      .mockResolvedValueOnce({
        ok: true,
        session_token: "session-secret",
        created_user: false,
        accepted_terms_at: "2026-03-16T00:00:00.000Z",
        redirect_url: "http://localhost:5291/auth/github/callback",
        session: baseSession
      });
    const app = createAuthServer({ completeGithubAuth });

    const newSignup = await app.inject({
      method: "GET",
      url: "/v1/auth/github/callback?code=oauth-code&state=oauth-state",
      headers: { cookie: "dbundle_github_oauth_state=oauth-state" }
    });
    expect(newSignup.statusCode).toBe(302);
    expect(newSignup.headers.location).toBe("http://localhost:5291/auth/github/callback?signup=1");

    const returningLogin = await app.inject({
      method: "GET",
      url: "/v1/auth/github/callback?code=oauth-code&state=oauth-state",
      headers: { cookie: "dbundle_github_oauth_state=oauth-state" }
    });
    expect(returningLogin.statusCode).toBe(302);
    expect(returningLogin.headers.location).toBe("http://localhost:5291/auth/github/callback");
  });
});
