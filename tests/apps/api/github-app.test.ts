import { generateKeyPairSync } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  createGitHubAppClient,
  createGitHubAppClientFromEnv,
  GitHubApiError
} from "../../../apps/api/src/github-app.js";
import { createApiServer } from "../../../apps/api/src/server.js";
import { createGitHubInstallationTokenFixture } from "../../helpers/github-installation-token.js";
import { mockedObject } from "../../helpers/vitest.js";

function createPrivateKeyPem(): string {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return privateKey.export({ format: "pem", type: "pkcs1" }).toString();
}

describe("github app env", () => {
  it("normalizes escaped private key newlines from env", () => {
    const client = createGitHubAppClientFromEnv({
      GITHUB_APP_ID: "123",
      GITHUB_APP_PRIVATE_KEY:
        "-----BEGIN RSA PRIVATE KEY-----\\nabc\\n-----END RSA PRIVATE KEY-----",
      GITHUB_APP_WEBHOOK_SECRET: "webhook-secret"
    });

    expect(client).toBeDefined();
  });

  it("builds install URLs from real GitHub app responses that include extra fields", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      Response.json({
        id: 123,
        slug: "debugbundle-automation",
        name: "DebugBundle Automation",
        owner: {
          login: "debugbundle",
          id: 456
        },
        html_url: "https://github.com/apps/debugbundle-automation"
      })
    );
    const client = createGitHubAppClient(
      {
        appId: "123",
        privateKey: createPrivateKeyPem(),
        webhookSecret: "webhook-secret"
      },
      {
        fetchImpl,
        now: () => new Date("2026-05-11T00:00:00.000Z")
      }
    );

    await expect(client.getInstallUrl()).resolves.toBe(
      "https://github.com/apps/debugbundle-automation/installations/new"
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.github.com/app",
      expect.objectContaining({ method: "GET" })
    );
  });

  it.each(["stateful", "stateless"] as const)(
    "lists repositories with %s GitHub installation tokens",
    async (tokenFormat) => {
      const installationToken = createGitHubInstallationTokenFixture(tokenFormat);
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            token: installationToken,
            expires_at: "2026-05-11T01:00:00.000Z",
            permissions: { contents: "read" },
            repository_selection: "selected"
          })
        )
        .mockResolvedValueOnce(
          Response.json({
            total_count: 1,
            repositories: [
              {
                id: 987,
                name: "debugbundle",
                full_name: "debugbundle/debugbundle",
                private: false,
                default_branch: "main",
                owner: {
                  login: "debugbundle",
                  id: 456,
                  type: "Organization"
                },
                permissions: {
                  admin: false,
                  maintain: false,
                  push: true,
                  triage: true,
                  pull: true
                }
              }
            ]
          })
        );
      const client = createGitHubAppClient(
        {
          appId: "123",
          privateKey: createPrivateKeyPem(),
          webhookSecret: "webhook-secret"
        },
        {
          fetchImpl,
          now: () => new Date("2026-05-11T00:00:00.000Z")
        }
      );

      await expect(client.listRepositories({ installationId: 42 })).resolves.toEqual([
        {
          id: 987,
          owner: "debugbundle",
          name: "debugbundle",
          full_name: "debugbundle/debugbundle",
          default_branch: "main",
          private: false
        }
      ]);
      expect(fetchImpl).toHaveBeenCalledWith(
        "https://api.github.com/app/installations/42/access_tokens",
        expect.objectContaining({ method: "POST" })
      );
      expect(fetchImpl).toHaveBeenCalledWith(
        "https://api.github.com/installation/repositories",
        expect.objectContaining({
          method: "GET",
          headers: expect.objectContaining({ authorization: `Bearer ${installationToken}` })
        })
      );
    }
  );

  it("maps GitHub API network, status, and invalid-JSON failures to GitHubApiError", async () => {
    const privateKey = createPrivateKeyPem();
    const unavailableClient = createGitHubAppClient(
      { appId: "123", privateKey, webhookSecret: "webhook-secret" },
      { fetchImpl: vi.fn().mockRejectedValue(new TypeError("fetch failed")) as typeof fetch }
    );
    await expect(unavailableClient.getInstallUrl()).rejects.toMatchObject({
      name: "GitHubApiError",
      code: "github_api_unavailable",
      status: null
    });

    const notFoundClient = createGitHubAppClient(
      { appId: "123", privateKey, webhookSecret: "webhook-secret" },
      {
        fetchImpl: vi
          .fn()
          .mockResolvedValue(new Response("not found", { status: 404 })) as typeof fetch
      }
    );
    await expect(notFoundClient.getInstallation({ installationId: 999 })).rejects.toMatchObject({
      name: "GitHubApiError",
      code: "github_api_error",
      status: 404,
      message: "github_api_error:404"
    });

    const badJsonClient = createGitHubAppClient(
      { appId: "123", privateKey, webhookSecret: "webhook-secret" },
      {
        fetchImpl: vi
          .fn()
          .mockResolvedValue(new Response("not-json", { status: 200 })) as typeof fetch
      }
    );
    await expect(badJsonClient.getInstallUrl()).rejects.toMatchObject({
      name: "GitHubApiError",
      code: "github_api_invalid_response",
      status: null
    });
  });

  it("maps GitHubApiError from githubManagement.getInstallUrl to 503 github_unavailable", async () => {
    const previousSecret = process.env["GITHUB_APP_STATE_SECRET"];
    process.env["GITHUB_APP_STATE_SECRET"] = "test-github-app-state-secret";
    type ApiServerDependencies = Parameters<typeof createApiServer>[0];
    try {
      const app = createApiServer({
        ingestionPersistence: { persistAndEnqueue: vi.fn() },
        ingestionMetadata: { resolveProjectByTokenHash: vi.fn() },
        memberAuth: mockedObject<ApiServerDependencies["memberAuth"]>({
          resolveMemberByTokenHash: vi.fn().mockResolvedValue({
            member_id: "usr_123",
            organization_id: "org_123",
            role: "owner"
          })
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
        billingManagement: mockedObject<NonNullable<ApiServerDependencies["billingManagement"]>>({
          getBillingSummaryForOrganization: vi.fn().mockResolvedValue({ plan: "team" })
        }),
        githubManagement: mockedObject<NonNullable<ApiServerDependencies["githubManagement"]>>({
          getInstallUrl: vi
            .fn()
            .mockRejectedValue(new GitHubApiError("github_api_unavailable", null))
        })
      });

      const response = await app.inject({
        method: "GET",
        url: "/v1/github/app/install-url",
        headers: {
          authorization: "Bearer dbundle_mem_test"
        }
      });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: "github_unavailable" });
    } finally {
      if (previousSecret === undefined) {
        delete process.env["GITHUB_APP_STATE_SECRET"];
      } else {
        process.env["GITHUB_APP_STATE_SECRET"] = previousSecret;
      }
    }
  });
});
