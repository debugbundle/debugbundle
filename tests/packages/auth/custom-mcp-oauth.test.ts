import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  CUSTOM_MCP_ISSUER,
  CUSTOM_MCP_READ_SCOPES,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_RESOURCE_METADATA_URL,
  CUSTOM_MCP_SCOPES,
  CUSTOM_MCP_WRITE_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  CUSTOM_OAUTH_CLIENT_ID_PREFIX,
  CUSTOM_OAUTH_CODE_PREFIX,
  CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX,
  OPENAI_MCP_ISSUER,
  UNIFIED_MCP_ENDPOINT,
  UNIFIED_MCP_RESOURCE_METADATA_URL,
  buildCustomMcpProtectedResourceMetadata,
  buildCustomOAuthAuthorizationServerMetadata,
  buildOpenAiMcpPathProtectedResourceMetadata,
  customMcpBearerChallenge,
  generateCustomOAuthToken,
  hashCustomOAuthSecret,
  isAllowedCustomMcpResource,
  isCustomOAuthClientId,
  isCustomOAuthToken,
  isValidPkceChallenge,
  mergeUnifiedAuthorizationServerMetadata,
  normalizeCustomMcpResource,
  parseRequestedCustomScopes,
  validateCustomOAuthRedirectUri,
  verifyCustomOAuthSecret,
  verifyPkceS256
} from "../../../packages/auth/src/index.js";

describe("custom MCP OAuth helpers", () => {
  it("generates prefixed opaque secrets and verifies SHA-256 hashes in constant time", () => {
    const token = generateCustomOAuthToken(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX, 32);
    expect(token.startsWith(CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX)).toBe(true);
    const hash = hashCustomOAuthSecret(token);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyCustomOAuthSecret(token, hash)).toBe(true);
    expect(verifyCustomOAuthSecret(`${token}x`, hash)).toBe(false);
  });

  it("verifies RFC 7636 PKCE S256 challenges strictly", () => {
    const verifier = "a".repeat(64);
    const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
    expect(isValidPkceChallenge(challenge)).toBe(true);
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
    expect(verifyPkceS256("b".repeat(64), challenge)).toBe(false);
    expect(verifyPkceS256("too-short", challenge)).toBe(false);
    expect(isValidPkceChallenge("short")).toBe(false);
  });

  it("validates public HTTPS and RFC 8252 loopback redirect URIs while rejecting unsafe targets", () => {
    expect(validateCustomOAuthRedirectUri("https://gemini.google.com/callback")).toBe(
      "https://gemini.google.com/callback"
    );
    expect(validateCustomOAuthRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(
      "https://claude.ai/api/mcp/auth_callback"
    );
    expect(validateCustomOAuthRedirectUri("http://localhost:8787/callback")).toBe(
      "http://localhost:8787/callback"
    );
    expect(validateCustomOAuthRedirectUri("http://127.0.0.1:43123/cb")).toBe(
      "http://127.0.0.1:43123/cb"
    );
    expect(validateCustomOAuthRedirectUri("http://[::1]:5555/cb")).toBe("http://[::1]:5555/cb");

    for (const unsafe of [
      "http://example.com/callback",
      "https://localhost/callback",
      "https://foo.local/callback",
      "https://service.internal/callback",
      "https://10.0.0.1/callback",
      "https://127.0.0.1/callback",
      "https://169.254.169.254/latest/meta-data",
      "https://192.168.1.5/callback",
      "https://[::1]/callback",
      "https://user:pass@example.com/callback",
      "https://example.com/callback#fragment",
      "javascript:alert(1)",
      "https://example.com/cb\r\nX-Injected: 1"
    ]) {
      expect(validateCustomOAuthRedirectUri(unsafe), unsafe).toBeNull();
    }
  });

  it("parses requested custom MCP scopes with safe read-only defaults and opt-in write scopes", () => {
    expect(parseRequestedCustomScopes(undefined)).toEqual([...CUSTOM_MCP_READ_SCOPES]);
    expect(parseRequestedCustomScopes("openid email offline_access")).toEqual([
      ...CUSTOM_MCP_READ_SCOPES
    ]);
    expect(
      parseRequestedCustomScopes("debugbundle:incidents:read debugbundle:projects:read openid")
    ).toEqual(["debugbundle:projects:read", "debugbundle:incidents:read"]);
    expect(
      parseRequestedCustomScopes("debugbundle:incidents:read debugbundle:incidents:write")
    ).toEqual(["debugbundle:incidents:read", "debugbundle:incidents:write"]);
    expect(parseRequestedCustomScopes(CUSTOM_MCP_WRITE_SCOPES.join(" "))).toEqual([
      ...CUSTOM_MCP_WRITE_SCOPES
    ]);
    expect(parseRequestedCustomScopes("debugbundle:admin:write")).toBeNull();
  });

  it("validates resource indicators and builds RFC 9728 / RFC 8414 metadata", () => {
    expect(isAllowedCustomMcpResource(undefined)).toBe(true);
    expect(isAllowedCustomMcpResource("https://mcp.debugbundle.com")).toBe(true);
    expect(isAllowedCustomMcpResource(UNIFIED_MCP_ENDPOINT)).toBe(true);
    expect(isAllowedCustomMcpResource(`${UNIFIED_MCP_ENDPOINT}/`)).toBe(true);
    expect(isAllowedCustomMcpResource(CUSTOM_MCP_RESOURCE)).toBe(true);
    expect(isAllowedCustomMcpResource(`${CUSTOM_MCP_RESOURCE}/`)).toBe(true);
    expect(isAllowedCustomMcpResource("https://api.debugbundle.com")).toBe(false);
    expect(isAllowedCustomMcpResource("https://mcp.debugbundle.com/other")).toBe(false);
    expect(normalizeCustomMcpResource(undefined, UNIFIED_MCP_ENDPOINT)).toBe(UNIFIED_MCP_ENDPOINT);
    expect(normalizeCustomMcpResource(`${UNIFIED_MCP_ENDPOINT}/`, CUSTOM_MCP_RESOURCE)).toBe(
      UNIFIED_MCP_ENDPOINT
    );

    expect(isCustomOAuthClientId(`${CUSTOM_OAUTH_CLIENT_ID_PREFIX}abc`)).toBe(true);
    expect(isCustomOAuthClientId("https://chatgpt.com/oauth/client.json")).toBe(false);
    expect(isCustomOAuthToken(`${CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX}tok`)).toBe(true);
    expect(isCustomOAuthToken(`${CUSTOM_OAUTH_REFRESH_TOKEN_PREFIX}tok`)).toBe(true);
    expect(isCustomOAuthToken(`${CUSTOM_OAUTH_CODE_PREFIX}code`)).toBe(true);
    expect(isCustomOAuthToken("eyJhbGciOiJSUzI1NiJ9.payload.sig")).toBe(false);

    const prm = buildCustomMcpProtectedResourceMetadata();
    expect(prm).toMatchObject({
      resource: CUSTOM_MCP_RESOURCE,
      authorization_servers: [CUSTOM_MCP_ISSUER],
      bearer_methods_supported: ["header"]
    });

    const unifiedPathPrm = buildOpenAiMcpPathProtectedResourceMetadata();
    expect(unifiedPathPrm).toMatchObject({
      resource: UNIFIED_MCP_ENDPOINT,
      authorization_servers: [OPENAI_MCP_ISSUER],
      bearer_methods_supported: ["header"],
      scopes_supported: [...CUSTOM_MCP_SCOPES]
    });

    const asMeta = buildCustomOAuthAuthorizationServerMetadata();
    expect(asMeta).toMatchObject({
      issuer: CUSTOM_MCP_ISSUER,
      authorization_endpoint: `${CUSTOM_MCP_ISSUER}/authorize`,
      token_endpoint: `${CUSTOM_MCP_ISSUER}/token`,
      registration_endpoint: `${CUSTOM_MCP_ISSUER}/register`,
      revocation_endpoint: `${CUSTOM_MCP_ISSUER}/revoke`,
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true
    });

    const merged = mergeUnifiedAuthorizationServerMetadata({
      issuer: OPENAI_MCP_ISSUER,
      authorization_endpoint: `${OPENAI_MCP_ISSUER}/oauth/authorize`,
      token_endpoint: `${OPENAI_MCP_ISSUER}/oauth/token`,
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: ["private_key_jwt"],
      scopes_supported: ["openid", "email"]
    });
    expect(merged).toMatchObject({
      issuer: OPENAI_MCP_ISSUER,
      registration_endpoint: `${OPENAI_MCP_ISSUER}/oauth/register`,
      client_id_metadata_document_supported: true,
      token_endpoint_auth_methods_supported: [
        "private_key_jwt",
        "none",
        "client_secret_post",
        "client_secret_basic"
      ],
      revocation_endpoint_auth_methods_supported: [
        "private_key_jwt",
        "none",
        "client_secret_post",
        "client_secret_basic"
      ],
      scopes_supported: ["openid", "email", ...CUSTOM_MCP_SCOPES],
      resource_indicators_supported: true
    });

    expect(customMcpBearerChallenge()).toBe(
      `Bearer resource_metadata="${CUSTOM_MCP_RESOURCE_METADATA_URL}"`
    );
    expect(customMcpBearerChallenge(undefined, undefined, UNIFIED_MCP_RESOURCE_METADATA_URL)).toBe(
      `Bearer resource_metadata="${UNIFIED_MCP_RESOURCE_METADATA_URL}"`
    );
    expect(customMcpBearerChallenge("insufficient_scope", "debugbundle:health:read")).toBe(
      `Bearer resource_metadata="${CUSTOM_MCP_RESOURCE_METADATA_URL}", error="insufficient_scope", scope="debugbundle:health:read"`
    );
  });
});
