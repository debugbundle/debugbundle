import { API_BASE, buildBrowserSessionHeaders, readJson } from "./api-client.js";
import type { OpenAiProductScope } from "./api-types.js";

export type CustomMcpReadScope =
  | OpenAiProductScope
  | "debugbundle:security:read"
  | "debugbundle:automation:read";

export type CustomMcpWriteScope =
  | "debugbundle:incidents:write"
  | "debugbundle:security:write"
  | "debugbundle:monitoring:write"
  | "debugbundle:automation:write"
  | "debugbundle:reports:write";

export type CustomMcpScope = CustomMcpReadScope | CustomMcpWriteScope;

export const CUSTOM_MCP_READ_SCOPES: readonly CustomMcpReadScope[] = [
  "debugbundle:projects:read",
  "debugbundle:incidents:read",
  "debugbundle:artifacts:read",
  "debugbundle:improvements:read",
  "debugbundle:analytics:read",
  "debugbundle:health:read",
  "debugbundle:reports:read",
  "debugbundle:security:read",
  "debugbundle:automation:read"
];

export const CUSTOM_MCP_WRITE_SCOPES: readonly CustomMcpWriteScope[] = [
  "debugbundle:incidents:write",
  "debugbundle:security:write",
  "debugbundle:monitoring:write",
  "debugbundle:automation:write",
  "debugbundle:reports:write"
];

const WRITE_SCOPE_SET = new Set<string>(CUSTOM_MCP_WRITE_SCOPES);
const ORG_WIDE_SCOPE_SET = new Set<string>([
  "debugbundle:reports:read",
  "debugbundle:reports:write"
]);

export function isCustomMcpWriteScope(scope: string): scope is CustomMcpWriteScope {
  return WRITE_SCOPE_SET.has(scope);
}

export function isCustomMcpOrgWideScope(scope: string): boolean {
  return ORG_WIDE_SCOPE_SET.has(scope);
}

export interface CustomMcpConfigRecord {
  custom_mcp_enabled: boolean;
  custom_mcp_url: string;
  openai_mcp_enabled: boolean;
  openai_mcp_url: string;
}

export interface CustomMcpConnectionRecord {
  grant_id: string;
  client_id: string;
  client_name: string;
  client_type: "dcr" | "manual";
  organization_name: string;
  product_scopes: CustomMcpScope[];
  project_ids: string[] | null;
  consented_at: string;
  expires_at: string;
  revoked_at: string | null;
  status: "active" | "expired" | "revoked";
}

export interface CustomMcpOAuthClientRecord {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  created_at: string;
}

export interface CreatedCustomMcpOAuthClient {
  client: CustomMcpOAuthClientRecord;
  client_secret: string;
}

export interface CustomMcpOAuthInteractionProject {
  project_id: string;
  name: string;
  color_tag: string | null;
}

export interface CustomMcpOAuthInteractionRecord {
  interaction_id: string;
  client_name: string;
  client_type: "dcr" | "manual";
  redirect_host: string;
  organization_name?: string;
  requested_scopes: CustomMcpScope[];
  available_scopes?: {
    read: CustomMcpReadScope[];
    write: CustomMcpWriteScope[];
  };
  projects?: CustomMcpOAuthInteractionProject[];
  expires_at: string;
  authentication_required: boolean;
}

export async function getCustomMcpConfig(): Promise<CustomMcpConfigRecord> {
  return readJson<CustomMcpConfigRecord>(
    await fetch(`${API_BASE}/v1/mcp/config`, { credentials: "include" })
  );
}

export async function listCustomMcpConnections(): Promise<CustomMcpConnectionRecord[]> {
  const body = await readJson<{ connections?: CustomMcpConnectionRecord[] }>(
    await fetch(`${API_BASE}/v1/mcp/connections`, { credentials: "include" })
  );
  return body.connections ?? [];
}

export async function revokeCustomMcpConnection(grantId: string): Promise<void> {
  await readJson<{ revoked: true }>(
    await fetch(`${API_BASE}/v1/mcp/connections/revoke`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({ grant_id: grantId })
    })
  );
}

export async function listCustomMcpOAuthClients(): Promise<CustomMcpOAuthClientRecord[]> {
  const body = await readJson<{ clients?: CustomMcpOAuthClientRecord[] }>(
    await fetch(`${API_BASE}/v1/mcp/oauth-clients`, { credentials: "include" })
  );
  return body.clients ?? [];
}

export async function createCustomMcpOAuthClient(input: {
  clientName: string;
  redirectUri: string;
}): Promise<CreatedCustomMcpOAuthClient> {
  return readJson<CreatedCustomMcpOAuthClient>(
    await fetch(`${API_BASE}/v1/mcp/oauth-clients`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({
        client_name: input.clientName,
        redirect_uri: input.redirectUri
      })
    })
  );
}

export async function deleteCustomMcpOAuthClient(clientId: string): Promise<void> {
  await readJson<{ deleted: true }>(
    await fetch(`${API_BASE}/v1/mcp/oauth-clients/${encodeURIComponent(clientId)}`, {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders(false)
    })
  );
}

export async function getCustomMcpOAuthInteraction(
  interactionId: string
): Promise<CustomMcpOAuthInteractionRecord> {
  const body = await readJson<{ interaction: CustomMcpOAuthInteractionRecord }>(
    await fetch(`${API_BASE}/v1/mcp/oauth/interaction/${encodeURIComponent(interactionId)}`, {
      credentials: "include",
      headers: { Accept: "application/json" }
    })
  );
  return body.interaction;
}

export async function submitCustomMcpOAuthConsent(input: {
  interactionId: string;
  decision: "allow" | "deny";
  scopes?: CustomMcpScope[];
  projectIds?: string[] | null;
}): Promise<string> {
  const body = await readJson<{ redirect_url: string }>(
    await fetch(`${API_BASE}/v1/mcp/oauth/interaction/${encodeURIComponent(input.interactionId)}`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({
        decision: input.decision,
        ...(input.scopes === undefined ? {} : { scopes: input.scopes }),
        ...(input.projectIds === undefined ? {} : { project_ids: input.projectIds })
      })
    })
  );
  return body.redirect_url;
}
