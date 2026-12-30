import { describe, expect, it, vi } from "vitest";

import { createApiServer } from "../../../apps/api/src/server.ts";
import { mockedObject, type MockedMethods } from "../../helpers/vitest.ts";

type ApiServerDependencies = Parameters<typeof createApiServer>[0];
type GitHubCliAuthDependency = MockedMethods<NonNullable<ApiServerDependencies["githubCliAuth"]>>;

function createServer(githubCliAuth?: Partial<GitHubCliAuthDependency>) {
  return createApiServer({
    ingestionPersistence: { persistAndEnqueue: vi.fn() },
    ingestionMetadata: { resolveProjectByTokenHash: vi.fn() },
    memberAuth: mockedObject<ApiServerDependencies["memberAuth"]>({
      resolveMemberByTokenHash: vi.fn().mockResolvedValue(null)
    }),
    tokenManagement: mockedObject<ApiServerDependencies["tokenManagement"]>({
      listProjectTokensForOrganization: vi.fn(),
      createProjectTokenForOrganization: vi.fn(),
      revokeProjectTokenForOrganization: vi.fn(),
      listMemberTokensForOrganization: vi.fn(),
      createMemberTokenForOrganization: vi.fn(),
      revokeMemberTokenForOrganization: vi.fn()
    }),
    incidentRetrieval: {
      listIncidentsForOrganization: vi.fn().mockResolvedValue([]),
      getIncidentForOrganization: vi.fn().mockResolvedValue(null),
      listIncidentLogsForOrganization: vi.fn().mockResolvedValue([]),
      listServicesForOrganization: vi.fn().mockResolvedValue([])
    },
    objectStoreReader: { getObject: vi.fn() },
    webhookDelivery: {
      listDeliveriesForWebhookInOrganization: vi.fn().mockResolvedValue({ deliveries: [] })
    },
    githubCliAuth: mockedObject<NonNullable<ApiServerDependencies["githubCliAuth"]>>({
      beginDeviceAuth: vi.fn(),
      pollDeviceAuth: vi.fn(),
      claimDeviceAuth: vi.fn(),
      exchangeGitHubAccessToken: vi.fn(),
      ...githubCliAuth
    })
  });
}

describe("GitHub CLI auth routes hardening", () => {
  it("rejects non-ASCII and whitespace tokens with 400 invalid_payload before calling exchange", async () => {
    const exchangeGitHubAccessToken = vi.fn();
    const app = createServer({ exchangeGitHubAccessToken });

    for (const token of ["\u5df2bad-token", "bad\r\ntoken", "bad token"]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/auth/github/token/exchange",
        payload: {
          github_access_token: token,
          label: "CLI test",
          accepted_terms: true
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "invalid_payload" });
    }
    expect(exchangeGitHubAccessToken).not.toHaveBeenCalled();
  });

  it("maps GitHub upstream rate limits on device start and token exchange to 429 with Retry-After", async () => {
    const app = createServer({
      beginDeviceAuth: vi.fn().mockResolvedValue({
        ok: false,
        error: "rate_limited",
        retry_after_seconds: 45
      }),
      exchangeGitHubAccessToken: vi.fn().mockResolvedValue({
        ok: false,
        error: "rate_limited",
        retry_after_seconds: 90
      })
    });

    const deviceResponse = await app.inject({
      method: "POST",
      url: "/v1/auth/github/device/start",
      payload: { accepted_terms: true }
    });
    expect(deviceResponse.statusCode).toBe(429);
    expect(deviceResponse.headers["retry-after"]).toBe("45");
    expect(deviceResponse.json()).toEqual({ error: "rate_limited" });

    const exchangeResponse = await app.inject({
      method: "POST",
      url: "/v1/auth/github/token/exchange",
      payload: {
        github_access_token: "gho_valid_token_123",
        label: "CLI test",
        accepted_terms: true
      }
    });
    expect(exchangeResponse.statusCode).toBe(429);
    expect(exchangeResponse.headers["retry-after"]).toBe("90");
    expect(exchangeResponse.json()).toEqual({ error: "rate_limited" });
  });

  it("maps provider_error on token exchange to 503 github_oauth_unavailable", async () => {
    const app = createServer({
      exchangeGitHubAccessToken: vi.fn().mockResolvedValue({
        ok: false,
        error: "provider_error"
      })
    });

    const response = await app.inject({
      method: "POST",
      url: "/v1/auth/github/token/exchange",
      payload: {
        github_access_token: "gho_valid_token_123",
        label: "CLI test",
        accepted_terms: true
      }
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "github_oauth_unavailable" });
  });
});
