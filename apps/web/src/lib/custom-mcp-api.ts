import { API_BASE, buildBrowserSessionHeaders, readJson } from "./api-client.js";
import type { OpenAiProductScope } from "./api-types.js";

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
  product_scopes: OpenAiProductScope[];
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
  requested_scopes: OpenAiProductScope[];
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
  scopes?: OpenAiProductScope[];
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
