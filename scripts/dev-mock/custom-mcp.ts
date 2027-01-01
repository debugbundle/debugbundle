import { z } from "zod";
import {
  CUSTOM_MCP_READ_SCOPES,
  CUSTOM_MCP_WRITE_SCOPES,
  validateCustomOAuthRedirectUri
} from "../../packages/auth/src/index.js";
import type { createDevMockFixtures, MockRecord } from "./fixtures.js";
import type { MockResponse } from "./api.js";

const reply = (body: unknown, status = 200): MockResponse => ({ status, body });

/** Synthetic Custom MCP & OAuth preview state for local dev-mock. Never contacts live services. */
export function createCustomMcpMocks(
  data: ReturnType<typeof createDevMockFixtures>,
  isSignedIn: () => boolean
) {
  const nowMs = Date.now();
  const orgName = "Storefront Demo";
  const firstProjectId =
    typeof data.projects[0]?.["project_id"] === "string"
      ? data.projects[0]["project_id"]
      : "00000000-0000-4000-8000-000000000001";
  let sequence = 1;

  const customConnections: MockRecord[] = [
    {
      grant_id: "10000000-0000-4000-8000-000000000003",
      client_id: "dbundle_oc_mock_antigravity",
      client_name: "Antigravity",
      client_type: "dcr",
      organization_name: orgName,
      product_scopes: [
        ...CUSTOM_MCP_READ_SCOPES,
        "debugbundle:incidents:write",
        "debugbundle:security:write",
        "debugbundle:monitoring:write",
        "debugbundle:automation:write",
        "debugbundle:reports:write"
      ],
      project_ids: null,
      consented_at: new Date(nowMs - 2 * 86_400_000).toISOString(),
      expires_at: new Date(nowMs + 88 * 86_400_000).toISOString(),
      revoked_at: null,
      status: "active"
    },
    {
      grant_id: "10000000-0000-4000-8000-000000000001",
      client_id: "dbundle_oc_mock_gemini_web",
      client_name: "Gemini Web",
      client_type: "dcr",
      organization_name: orgName,
      product_scopes: [
        "debugbundle:projects:read",
        "debugbundle:incidents:read",
        "debugbundle:artifacts:read",
        "debugbundle:security:read",
        "debugbundle:health:read"
      ],
      project_ids: [firstProjectId],
      consented_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
      expires_at: new Date(nowMs + 86 * 86_400_000).toISOString(),
      revoked_at: null,
      status: "active"
    },
    {
      grant_id: "10000000-0000-4000-8000-000000000002",
      client_id: "dbundle_oc_mock_claude_old",
      client_name: "Claude Desktop (Previous)",
      client_type: "dcr",
      organization_name: orgName,
      product_scopes: [...CUSTOM_MCP_READ_SCOPES],
      project_ids: null,
      consented_at: new Date(nowMs - 32 * 86_400_000).toISOString(),
      expires_at: new Date(nowMs + 58 * 86_400_000).toISOString(),
      revoked_at: new Date(nowMs - 10 * 86_400_000).toISOString(),
      status: "revoked"
    }
  ];

  const manualClients: MockRecord[] = [];

  return {
    handle(method: string, path: string, payload: unknown): MockResponse | null {
      const read = method === "GET" || method === "HEAD";

      const interactionMatch = /^\/v1\/mcp\/oauth\/interaction\/([A-Za-z0-9_-]+)$/.exec(path);
      if (interactionMatch) {
        const interactionId = interactionMatch[1]!;
        if (read) {
          if (!isSignedIn()) {
            return reply({
              interaction: {
                interaction_id: interactionId,
                client_name: "Gemini Web",
                client_type: "dcr",
                redirect_host: "gemini.google.com",
                requested_scopes: [...CUSTOM_MCP_READ_SCOPES],
                available_scopes: {
                  read: [...CUSTOM_MCP_READ_SCOPES],
                  write: [...CUSTOM_MCP_WRITE_SCOPES]
                },
                expires_at: new Date(Date.now() + 600_000).toISOString(),
                authentication_required: true
              }
            });
          }
          return reply({
            interaction: {
              interaction_id: interactionId,
              client_name: "Gemini Web",
              client_type: "dcr",
              redirect_host: "gemini.google.com",
              organization_name: orgName,
              requested_scopes: [...CUSTOM_MCP_READ_SCOPES],
              available_scopes: {
                read: [...CUSTOM_MCP_READ_SCOPES],
                write: [...CUSTOM_MCP_WRITE_SCOPES]
              },
              projects: data.projects.map((project) => ({
                project_id: typeof project["project_id"] === "string" ? project["project_id"] : "",
                name: typeof project["name"] === "string" ? project["name"] : "Project",
                color_tag: typeof project["color_tag"] === "string" ? project["color_tag"] : null
              })),
              expires_at: new Date(Date.now() + 600_000).toISOString(),
              authentication_required: false
            }
          });
        }
        if (method === "POST") {
          if (!isSignedIn()) return reply({ error: "invalid_session" }, 401);
          const parsed = z
            .object({
              decision: z.enum(["allow", "deny"]),
              scopes: z.array(z.string()).optional(),
              project_ids: z.array(z.string()).nullable().optional()
            })
            .safeParse(payload);
          if (!parsed.success) return reply({ error: "invalid_payload" }, 400);
          if (parsed.data.decision === "allow") {
            customConnections.unshift({
              grant_id: `10000000-0000-4000-8000-${String(sequence++).padStart(12, "0")}`,
              client_id: "dbundle_oc_mock_gemini_consent",
              client_name: "Gemini Web",
              client_type: "dcr",
              organization_name: orgName,
              product_scopes: parsed.data.scopes ?? [...CUSTOM_MCP_READ_SCOPES],
              project_ids: parsed.data.project_ids ?? null,
              consented_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 90 * 86_400_000).toISOString(),
              revoked_at: null,
              status: "active"
            });
          }
          return reply({ redirect_url: "/mcp" });
        }
      }

      if (!path.startsWith("/v1/mcp/")) return null;
      if (!isSignedIn()) return reply({ error: "invalid_session" }, 401);

      if (path === "/v1/mcp/config" && read) {
        return reply({
          custom_mcp_enabled: true,
          custom_mcp_url: "https://mcp.debugbundle.com/mcp",
          openai_mcp_enabled: true,
          openai_mcp_url: "https://mcp.debugbundle.com/mcp"
        });
      }

      if (path === "/v1/mcp/connections" && read) {
        return reply({ connections: customConnections });
      }

      if (path === "/v1/mcp/connections/revoke" && method === "POST") {
        const parsed = z.object({ grant_id: z.string() }).safeParse(payload);
        if (!parsed.success) return reply({ error: "invalid_payload" }, 400);
        const match = customConnections.find((row) => row["grant_id"] === parsed.data.grant_id);
        if (!match) return reply({ error: "custom_mcp_connection_not_found" }, 404);
        match["revoked_at"] = new Date().toISOString();
        match["status"] = "revoked";
        return reply({ revoked: true });
      }

      if (path === "/v1/mcp/oauth-clients" && read) {
        return reply({ clients: manualClients });
      }

      if (path === "/v1/mcp/oauth-clients" && method === "POST") {
        const parsed = z
          .object({
            client_name: z.string().trim().min(1).max(120),
            redirect_uri: z.string().trim().min(1).max(500)
          })
          .safeParse(payload);
        if (!parsed.success) return reply({ error: "invalid_payload" }, 400);
        const validatedUri = validateCustomOAuthRedirectUri(parsed.data.redirect_uri);
        if (validatedUri === null) return reply({ error: "invalid_redirect_uri" }, 400);
        const id = `dbundle_oc_mock_${sequence++}`;
        const client: MockRecord = {
          client_id: id,
          client_name: parsed.data.client_name,
          redirect_uris: [validatedUri],
          created_at: new Date().toISOString()
        };
        manualClients.unshift(client);
        return reply(
          {
            client,
            client_secret: `dbundle_ocs_mock_not_a_real_secret_${sequence}`
          },
          201
        );
      }

      const clientMatch = /^\/v1\/mcp\/oauth-clients\/([A-Za-z0-9_-]+)$/.exec(path);
      if (clientMatch && method === "DELETE") {
        const index = manualClients.findIndex((row) => row["client_id"] === clientMatch[1]);
        if (index < 0) return reply({ error: "custom_mcp_oauth_client_not_found" }, 404);
        manualClients.splice(index, 1);
        return reply({ deleted: true });
      }

      return null;
    }
  };
}
