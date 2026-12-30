export const OPENAI_MCP_ISSUER = "https://api.debugbundle.com";
export const OPENAI_MCP_RESOURCE = "https://mcp.debugbundle.com";
export const OPENAI_CIMD_CLIENT_ID = "https://chatgpt.com/oauth/client.json";
export const OPENAI_CIMD_JWKS_URI = "https://chatgpt.com/oauth/jwks.json";
export const OPENAI_PRODUCTION_REDIRECT_URI =
  "https://chatgpt.com/connector_platform_oauth_redirect";

export const OPENAI_AUTHORIZATION_CODE_TTL_SECONDS = 5 * 60;
export const OPENAI_ACCESS_TOKEN_TTL_SECONDS = 12 * 60;
// Sliding inactivity window for normal confidential-client grants.
export const OPENAI_REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60;
// Rotate once ~30 days (33%) of the 90-day window has elapsed so active grants
// slide forward smoothly without risking concurrent-refresh reuse races.
export const OPENAI_REFRESH_TOKEN_ROTATION_THRESHOLD_PERCENT = 33;
// Temporary synthetic reviewer grants stay fixed and non-sliding at 30 days.
export const OPENAI_REVIEWER_GRANT_TTL_SECONDS = 30 * 24 * 60 * 60;

export const OPENAI_HOSTED_MCP_SCOPES = [
  "debugbundle:projects:read",
  "debugbundle:incidents:read",
  "debugbundle:artifacts:read",
  "debugbundle:improvements:read",
  "debugbundle:analytics:read",
  "debugbundle:health:read",
  "debugbundle:reports:read"
] as const;

export const OPENAI_OIDC_SCOPES = ["openid", "email"] as const;
export const OPENAI_CIMD_RESPONSE_LIMIT_BYTES = 128 * 1024;
