import * as nodeHttp from "../../../packages/node-http/src/index.js";
import { describe, expect, it, vi } from "vitest";

import { createDefaultMcpTools } from "../../../apps/mcp/src/default-tools.js";
import * as authState from "../../../apps/cli/src/auth-state.js";
import { createMcpServer } from "../../../apps/mcp/src/server.js";

const projectRecord = {
  project_id: "proj_1",
  organization_id: "org_1",
  owner_user_id: "user_1",
  owner_email: "owner@example.com",
  relationship: "owned",
  sharing_state: "private",
  effective_role: "owner",
  name: "Main App",
  slug: "main-app",
  environment_default: "production",
  color_tag: null,
  website_url: null,
  icon_url: null,
  icon_source: null,
  icon_updated_at: null,
  organization_plan: "solo",
  metrics: {
    open_incidents: 0,
    regressed_incidents: 0,
    open_improvements: 0,
    attention_incidents_today: 0,
    opened_incidents_today: 0,
    opened_incidents_month: 0,
    monthly_bundle_requests: 0,
    monthly_raw_ingested_events: 0,
    retained_bundles: 0,
    monthly_alert_deliveries: 0
  },
  created_at: "2026-05-31T00:00:00.000Z",
  updated_at: "2026-05-31T00:00:00.000Z"
};

describe("mcp default tools", () => {
  it("returns the scoped incident trend summary with ordinary member credentials", async () => {
    const summary = {
      today: 0,
      projects: [],
      days: [],
      week: null,
      month: null,
      month_allowed: false
    };
    const fetch = vi
      .spyOn(nodeHttp, "nodeFetch")
      .mockResolvedValue(new Response(JSON.stringify(summary)));
    try {
      const handlers = await createDefaultMcpTools({ apiBaseUrl: "https://demo.example.test" });
      expect(
        await handlers["get_incident_trends"]!({ bearerToken: "synthetic", timezone: "UTC" })
      ).toEqual(summary);
      expect(fetch).toHaveBeenCalledWith(
        "https://demo.example.test/v1/incidents/trends?timezone=UTC",
        expect.objectContaining({
          headers: expect.objectContaining({ authorization: "Bearer synthetic" })
        })
      );
    } finally {
      fetch.mockRestore();
    }
  });

  it("uses stored credentials through the local-auth wire schema", async () => {
    const auth = vi.spyOn(authState, "readCliAuthState").mockResolvedValue({
      bearer_token: "synthetic-member",
      base_url: "https://stored.example.test"
    });
    vi.stubEnv("DEBUGBUNDLE_MEMBER_TOKEN", "");
    vi.stubEnv("DEBUGBUNDLE_API_URL", "");
    const fetchMock = vi
      .spyOn(nodeHttp, "nodeFetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ projects: [projectRecord] }), { status: 200 })
      );
    try {
      const server = createMcpServer({
        tools: await createDefaultMcpTools({ localAuth: true }),
        localAuth: true
      });
      const response = await server.handleRequest({
        id: 1,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} }
      });
      expect(response).toMatchObject({
        result: { content: [{ text: JSON.stringify({ projects: [projectRecord] }) }] }
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "https://stored.example.test/v1/projects",
        expect.objectContaining({
          headers: expect.objectContaining({ authorization: "Bearer synthetic-member" })
        })
      );
    } finally {
      auth.mockRestore();
      fetchMock.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("fails closed before a hosted request when local-auth credentials are unavailable", async () => {
    const auth = vi.spyOn(authState, "readCliAuthState").mockRejectedValue(new Error("missing"));
    vi.stubEnv("DEBUGBUNDLE_MEMBER_TOKEN", "");
    const fetchMock = vi.spyOn(nodeHttp, "nodeFetch");
    try {
      const tools = await createDefaultMcpTools({ localAuth: true });
      await expect(tools["list_projects"]!({})).rejects.toThrow(
        "mcp_tool_error:auth_state_missing"
      );
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      auth.mockRestore();
      fetchMock.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("uses DEBUGBUNDLE_MEMBER_TOKEN as the default bearer token for marketplace installs", async () => {
    const previousMemberToken = process.env["DEBUGBUNDLE_MEMBER_TOKEN"];
    const previousApiUrl = process.env["DEBUGBUNDLE_API_URL"];
    process.env["DEBUGBUNDLE_MEMBER_TOKEN"] = " dbundle_mem_env ";
    process.env["DEBUGBUNDLE_API_URL"] = "https://env-api.example.test";
    const fetchMock = vi.spyOn(nodeHttp, "nodeFetch").mockResolvedValue(
      new Response(JSON.stringify({ projects: [projectRecord] }), {
        status: 200,
        headers: {
          "content-type": "application/json"
        }
      })
    );

    try {
      const tools = await createDefaultMcpTools();
      const listProjects = tools["list_projects"];
      expect(listProjects).toBeDefined();

      await expect(listProjects!({ limit: 5 })).resolves.toEqual({
        projects: [projectRecord]
      });

      expect(fetchMock).toHaveBeenCalledWith("https://env-api.example.test/v1/projects?limit=5", {
        method: "GET",
        headers: {
          accept: "application/json",
          authorization: "Bearer dbundle_mem_env"
        }
      });
    } finally {
      if (previousMemberToken === undefined) {
        delete process.env["DEBUGBUNDLE_MEMBER_TOKEN"];
      } else {
        process.env["DEBUGBUNDLE_MEMBER_TOKEN"] = previousMemberToken;
      }
      if (previousApiUrl === undefined) {
        delete process.env["DEBUGBUNDLE_API_URL"];
      } else {
        process.env["DEBUGBUNDLE_API_URL"] = previousApiUrl;
      }
      fetchMock.mockRestore();
    }
  });

  it("ignores blank DEBUGBUNDLE_API_URL values from optional marketplace config", async () => {
    const previousMemberToken = process.env["DEBUGBUNDLE_MEMBER_TOKEN"];
    const previousApiUrl = process.env["DEBUGBUNDLE_API_URL"];
    process.env["DEBUGBUNDLE_MEMBER_TOKEN"] = " dbundle_mem_env ";
    process.env["DEBUGBUNDLE_API_URL"] = "   ";
    const fetchMock = vi.spyOn(nodeHttp, "nodeFetch").mockResolvedValue(
      new Response(JSON.stringify({ projects: [projectRecord] }), {
        status: 200,
        headers: {
          "content-type": "application/json"
        }
      })
    );

    try {
      const tools = await createDefaultMcpTools();
      const listProjects = tools["list_projects"];
      expect(listProjects).toBeDefined();

      await expect(listProjects!({ limit: 5 })).resolves.toEqual({
        projects: [projectRecord]
      });

      const firstCall = fetchMock.mock.calls[0];
      if (firstCall === undefined) {
        throw new Error("expected fetch to be called");
      }

      const [requestInfo, requestInit] = firstCall;
      const calledUrl =
        typeof requestInfo === "string"
          ? requestInfo
          : requestInfo instanceof URL
            ? requestInfo.href
            : requestInfo.url;

      expect(calledUrl).toMatch(/\/v1\/projects\?limit=5$/);
      expect(calledUrl).not.toBe("   /v1/projects?limit=5");
      expect(requestInit).toMatchObject({
        method: "GET",
        headers: {
          accept: "application/json",
          authorization: "Bearer dbundle_mem_env"
        }
      });
    } finally {
      if (previousMemberToken === undefined) {
        delete process.env["DEBUGBUNDLE_MEMBER_TOKEN"];
      } else {
        process.env["DEBUGBUNDLE_MEMBER_TOKEN"] = previousMemberToken;
      }
      if (previousApiUrl === undefined) {
        delete process.env["DEBUGBUNDLE_API_URL"];
      } else {
        process.env["DEBUGBUNDLE_API_URL"] = previousApiUrl;
      }
      fetchMock.mockRestore();
    }
  });
});
