import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  CUSTOM_MCP_ISSUER,
  CUSTOM_MCP_RESOURCE,
  CUSTOM_MCP_RESOURCE_METADATA_URL,
  CUSTOM_MCP_SCOPES,
  CUSTOM_OAUTH_ACCESS_TOKEN_PREFIX,
  buildCustomMcpProtectedResourceMetadata,
  buildCustomOAuthAuthorizationServerMetadata,
  customMcpBearerChallenge,
  generateCustomOAuthToken,
  hashCustomOAuthSecret,
  isAllowedCustomMcpResource,
  isValidPkceChallenge,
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

  it("parses requested custom MCP scopes with OIDC hint compatibility", () => {
    expect(parseRequestedCustomScopes(undefined)).toEqual([...CUSTOM_MCP_SCOPES]);
    expect(parseRequestedCustomScopes("openid email offline_access")).toEqual([
      ...CUSTOM_MCP_SCOPES
    ]);
    expect(
      parseRequestedCustomScopes("debugbundle:incidents:read debugbundle:projects:read openid")
    ).toEqual(["debugbundle:projects:read", "debugbundle:incidents:read"]);
    expect(parseRequestedCustomScopes("debugbundle:admin:write")).toBeNull();
  });

  it("validates resource indicators and builds RFC 9728 / RFC 8414 metadata", () => {
    expect(isAllowedCustomMcpResource(undefined)).toBe(true);
    expect(isAllowedCustomMcpResource(CUSTOM_MCP_RESOURCE)).toBe(true);
    expect(isAllowedCustomMcpResource(`${CUSTOM_MCP_RESOURCE}/`)).toBe(true);
    expect(isAllowedCustomMcpResource("https://mcp.debugbundle.com/mcp")).toBe(false);
    expect(isAllowedCustomMcpResource("https://api.debugbundle.com")).toBe(false);

    const prm = buildCustomMcpProtectedResourceMetadata();
    expect(prm).toMatchObject({
      resource: CUSTOM_MCP_RESOURCE,
      authorization_servers: [CUSTOM_MCP_ISSUER],
      bearer_methods_supported: ["header"]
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

    expect(customMcpBearerChallenge()).toBe(
      `Bearer resource_metadata="${CUSTOM_MCP_RESOURCE_METADATA_URL}"`
    );
    expect(customMcpBearerChallenge("insufficient_scope", "debugbundle:health:read")).toBe(
      `Bearer resource_metadata="${CUSTOM_MCP_RESOURCE_METADATA_URL}", error="insufficient_scope", scope="debugbundle:health:read"`
    );
  });
});
