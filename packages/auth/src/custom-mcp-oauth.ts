import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { BlockList, isIP } from "node:net";

import { OPENAI_HOSTED_MCP_SCOPES, OPENAI_MCP_ISSUER } from "./openai-oauth-constants.js";

export const UNIFIED_MCP_ENDPOINT = "https://mcp.debugbundle.com/mcp";
export const UNIFIED_MCP_RESOURCE_METADATA_URL =
  "https://mcp.debugbundle.com/.well-known/oauth-protected-resource";
export const CUSTOM_MCP_RESOURCE = "https://mcp.debugbundle.com/custom";
export const CUSTOM_MCP_RESOURCE_METADATA_URL =
  "https://mcp.debugbundle.com/.well-known/oauth-protected-resource/custom";
export const CUSTOM_MCP_ISSUER = "https://api.debugbundle.com/custom-oauth";
export const ALLOWED_HOSTED_MCP_RESOURCES = [
  "https://mcp.debugbundle.com",
  UNIFIED_MCP_ENDPOINT,
  CUSTOM_MCP_RESOURCE
] as const;
const ALLOWED_HOSTED_MCP_RESOURCE_SET = new Set<string>(ALLOWED_HOSTED_MCP_RESOURCES);

export const CUSTOM_OAUTH_CLIENT_ID_PREFIX = "dbundle_oc_";
export const CUSTOM_OAUTH_CLIENT_SECRET_PREFIX = "dbundle_ocs_";
export const CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX = "dbundle_oauth_";
export const CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX = "dbundle_ort_";
export const CUSTOM_OAUTH_CODE_PREFIX = "dbundle_ocode_";
export const CUSTOM_OAUTH_INTERACTION_PREFIX = "dbundle_oint_";

export const CUSTOM_OAUTH_INTERACTION_TTL_SECONDS = 10 * 60;
export const CUSTOM_OAUTH_CODE_TTL_SECONDS = 5 * 60;
export const CUSTOM_OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const CUSTOM_OAUTH_REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60;
export const CUSTOM_OAUTH_REFRESH_ROTATION_THRESHOLD_PERCENT = 33;
export const CUSTOM_OAUTH_MAX_MANUAL_CLIENTS_PER_USER = 25;

export const CUSTOM_MCP_READ_SCOPES = [
  ...OPENAI_HOSTED_MCP_SCOPES,
  "debugbundle:security:read",
  "debugbundle:automation:read"
] as const;
export type CustomMcpReadScope = (typeof CUSTOM_MCP_READ_SCOPES)[number];

export const CUSTOM_MCP_WRITE_SCOPES = [
  "debugbundle:incidents:write",
  "debugbundle:security:write",
  "debugbundle:monitoring:write",
  "debugbundle:automation:write",
  "debugbundle:reports:write"
] as const;
export type CustomMcpWriteScope = (typeof CUSTOM_MCP_WRITE_SCOPES)[number];

export const CUSTOM_MCP_SCOPES = [...CUSTOM_MCP_READ_SCOPES, ...CUSTOM_MCP_WRITE_SCOPES] as const;
export type CustomMcpScope = (typeof CUSTOM_MCP_SCOPES)[number];

const ALLOWED_SCOPE_SET = new Set<string>(CUSTOM_MCP_SCOPES);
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
const IGNORED_CLIENT_HINT_SCOPES = new Set(["openid", "email", "profile", "offline_access"]);
const PKCE_VALUE_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

const blockedRedirectSubnets = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4]
] as const) {
  blockedRedirectSubnets.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:2::", 48],
  ["2001:10::", 28],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8]
] as const) {
  blockedRedirectSubnets.addSubnet(network, prefix, "ipv6");
}

export function generateCustomOAuthToken(prefix: string, byteLength = 32): string {
  return `${prefix}${randomBytes(byteLength).toString("base64url")}`;
}

export function hashCustomOAuthSecret(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function verifyCustomOAuthSecret(presented: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashCustomOAuthSecret(presented), "utf8");
  const expected = Buffer.from(expectedHash, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isValidPkceChallenge(value: string): boolean {
  return PKCE_VALUE_PATTERN.test(value);
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!PKCE_VALUE_PATTERN.test(codeVerifier) || !PKCE_VALUE_PATTERN.test(codeChallenge)) {
    return false;
  }
  const computed = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  const left = Buffer.from(computed, "utf8");
  const right = Buffer.from(codeChallenge, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Validates custom OAuth redirect URIs:
 * - Public HTTPS URLs (no credentials, no fragments, no private/loopback IPs or .local hosts)
 * - RFC 8252 loopback HTTP URLs (localhost, 127.0.0.1, [::1]) for native CLI/desktop MCP clients
 */
export function validateCustomOAuthRedirectUri(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 500 || /[\r\n\t\0]/.test(trimmed)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.username !== "" || parsed.password !== "" || parsed.hash !== "") {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const bareHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (parsed.protocol === "http:") {
    if (bareHost === "localhost" || bareHost === "127.0.0.1" || bareHost === "::1") {
      return parsed.toString();
    }
    return null;
  }
  if (parsed.protocol !== "https:") {
    return null;
  }
  if (
    bareHost === "localhost" ||
    bareHost.endsWith(".localhost") ||
    bareHost.endsWith(".local") ||
    bareHost.endsWith(".internal") ||
    !bareHost.includes(".")
  ) {
    return null;
  }
  const ipFamily = isIP(bareHost);
  if (ipFamily !== 0) {
    if (
      (ipFamily === 6 && bareHost.startsWith("::ffff:")) ||
      blockedRedirectSubnets.check(bareHost, ipFamily === 4 ? "ipv4" : "ipv6")
    ) {
      return null;
    }
  }
  return parsed.toString();
}

export function parseRequestedCustomScopes(rawScope: string | undefined): CustomMcpScope[] | null {
  if (rawScope === undefined || rawScope.trim().length === 0) {
    return [...CUSTOM_MCP_READ_SCOPES];
  }
  const tokens = rawScope
    .trim()
    .split(/\s+/)
    .filter((entry) => entry.length > 0);
  const selected = new Set<CustomMcpScope>();
  for (const token of tokens) {
    if (ALLOWED_SCOPE_SET.has(token)) {
      selected.add(token as CustomMcpScope);
      continue;
    }
    if (IGNORED_CLIENT_HINT_SCOPES.has(token)) {
      continue;
    }
    return null;
  }
  // If a client only passed standard OIDC/offline hints (e.g. "openid email"),
  // default to the read-only DebugBundle scope set; users can opt into write scopes on consent.
  if (selected.size === 0) {
    return [...CUSTOM_MCP_READ_SCOPES];
  }
  return CUSTOM_MCP_SCOPES.filter((scope) => selected.has(scope));
}

export function isCustomOAuthClientId(clientId: string | null | undefined): boolean {
  return typeof clientId === "string" && clientId.startsWith(CUSTOM_OAUTH_CLIENT_ID_PREFIX);
}

export function isCustomOAuthToken(token: string | null | undefined): boolean {
  return (
    typeof token === "string" &&
    (token.startsWith(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX) ||
      token.startsWith(CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX) ||
      token.startsWith(CUSTOM_OAUTH_CODE_PREFIX))
  );
}

export function normalizeCustomMcpResource(
  resource: string | undefined,
  defaultResource: string = CUSTOM_MCP_RESOURCE
): string | null {
  if (resource === undefined || resource.trim().length === 0) {
    return defaultResource;
  }
  const normalized = resource.trim().replace(/\/+$/, "");
  return ALLOWED_HOSTED_MCP_RESOURCE_SET.has(normalized) ? normalized : null;
}

export function isAllowedCustomMcpResource(resource: string | undefined): boolean {
  return normalizeCustomMcpResource(resource) !== null;
}

export function buildCustomMcpProtectedResourceMetadata(): Record<string, unknown> {
  return {
    resource: CUSTOM_MCP_RESOURCE,
    authorization_servers: [CUSTOM_MCP_ISSUER],
    bearer_methods_supported: ["header"],
    scopes_supported: [...CUSTOM_MCP_SCOPES],
    resource_documentation: "https://debugbundle.com/docs/mcp"
  };
}

export function buildCustomOAuthAuthorizationServerMetadata(): Record<string, unknown> {
  return {
    issuer: CUSTOM_MCP_ISSUER,
    authorization_endpoint: `${CUSTOM_MCP_ISSUER}/authorize`,
    token_endpoint: `${CUSTOM_MCP_ISSUER}/token`,
    registration_endpoint: `${CUSTOM_MCP_ISSUER}/register`,
    revocation_endpoint: `${CUSTOM_MCP_ISSUER}/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    revocation_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic"
    ],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [...CUSTOM_MCP_SCOPES],
    authorization_response_iss_parameter_supported: true,
    resource_indicators_supported: true
  };
}

/**
 * Augments the primary OpenAI OIDC discovery document so the canonical issuer
 * (`https://api.debugbundle.com`) advertises both CIMD `private_key_jwt` (for the
 * official ChatGPT/Codex plugin) and RFC 7591 DCR + static confidential OAuth 2.1
 * client auth methods (for Gemini, Claude, Cursor, VS Code, and custom connectors).
 */
export function mergeUnifiedAuthorizationServerMetadata(
  baseDiscovery: Record<string, unknown>
): Record<string, unknown> {
  const existingScopes = Array.isArray(baseDiscovery["scopes_supported"])
    ? baseDiscovery["scopes_supported"].filter(
        (entry): entry is string => typeof entry === "string"
      )
    : ["openid", "email"];
  const mergedScopes = [...new Set([...existingScopes, ...CUSTOM_MCP_SCOPES])];
  const mergedAuthMethods = [
    "private_key_jwt",
    "none",
    "client_secret_post",
    "client_secret_basic"
  ];
  return {
    ...baseDiscovery,
    registration_endpoint: `${OPENAI_MCP_ISSUER}/oauth/register`,
    token_endpoint_auth_methods_supported: mergedAuthMethods,
    revocation_endpoint_auth_methods_supported: mergedAuthMethods,
    scopes_supported: mergedScopes,
    resource_indicators_supported: true
  };
}

export function customMcpBearerChallenge(
  error?: "invalid_token" | "insufficient_scope",
  scope?: string,
  metadataUrl: string = CUSTOM_MCP_RESOURCE_METADATA_URL
): string {
  const parts = [`Bearer resource_metadata="${metadataUrl}"`];
  if (error !== undefined) {
    parts.push(`error="${error}"`);
  }
  if (scope !== undefined) {
    parts.push(`scope="${scope}"`);
  }
  return parts.join(", ");
}
