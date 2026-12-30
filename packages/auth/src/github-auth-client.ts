import { normalizeEmail } from "./primitives.js";

const DEFAULT_GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const DEFAULT_GITHUB_ACCESS_TOKEN_URL = "https://github.com/login/oauth/access_token";
const DEFAULT_GITHUB_DEVICE_CODE_URL = "https://github.com/login/device/code";
const DEFAULT_GITHUB_USER_URL = "https://api.github.com/user";
const DEFAULT_GITHUB_EMAILS_URL = "https://api.github.com/user/emails";
const GITHUB_OAUTH_ISSUER = "https://github.com/login/oauth";
const DEFAULT_GITHUB_OAUTH_TIMEOUT_MS = 10_000;
const DEFAULT_GITHUB_RATE_LIMIT_RETRY_AFTER_SECONDS = 60;
const MAX_GITHUB_RATE_LIMIT_RETRY_AFTER_SECONDS = 3_600;
const MAX_GITHUB_ACCESS_TOKEN_LENGTH = 1_024;
const PRINTABLE_ASCII_TOKEN_PATTERN = /^[\x21-\x7e]+$/;

function isValidHeaderAccessToken(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= MAX_GITHUB_ACCESS_TOKEN_LENGTH &&
    PRINTABLE_ASCII_TOKEN_PATTERN.test(value)
  );
}

function parseGitHubRetryAfterSeconds(response: Response): number {
  const raw = response.headers?.get?.("retry-after")?.trim();
  if (raw === undefined || raw.length === 0) {
    return DEFAULT_GITHUB_RATE_LIMIT_RETRY_AFTER_SECONDS;
  }
  if (/^\d+$/.test(raw)) {
    const parsed = Number.parseInt(raw, 10);
    return Math.min(MAX_GITHUB_RATE_LIMIT_RETRY_AFTER_SECONDS, Math.max(1, parsed));
  }
  const timestampMs = Date.parse(raw);
  if (!Number.isNaN(timestampMs)) {
    const deltaSeconds = Math.ceil((timestampMs - Date.now()) / 1_000);
    return Math.min(MAX_GITHUB_RATE_LIMIT_RETRY_AFTER_SECONDS, Math.max(1, deltaSeconds));
  }
  return DEFAULT_GITHUB_RATE_LIMIT_RETRY_AFTER_SECONDS;
}

function isGitHubRateLimitedResponse(response: Response, payloadError?: string): boolean {
  if (response.status === 429 || payloadError === "slow_down") {
    return true;
  }
  return response.status === 403 && response.headers?.get?.("x-ratelimit-remaining") === "0";
}

function asJsonRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cancelResponseBody(response: Response | null): void {
  void response?.body?.cancel?.().catch(() => undefined);
}

async function fetchGitHubWithTimeout(
  fetchImplementation: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response | null> {
  try {
    return await fetchImplementation(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch {
    return null;
  }
}

export interface GitHubOAuthIdentity {
  github_user_id: string;
  email: string;
  avatar_url?: string;
}

export type GitHubAccessTokenIdentityResult =
  | {
      ok: true;
      identity: GitHubOAuthIdentity;
    }
  | {
      ok: false;
      error: "token_invalid" | "email_unavailable" | "provider_error";
    }
  | {
      ok: false;
      error: "rate_limited";
      retry_after_seconds: number;
    };

export type GitHubDeviceAuthorizationStartResult =
  | {
      ok: true;
      device_code: string;
      user_code: string;
      verification_uri: string;
      expires_in: number;
      interval: number;
    }
  | {
      ok: false;
      error: "device_flow_disabled" | "provider_error";
    }
  | {
      ok: false;
      error: "rate_limited";
      retry_after_seconds: number;
    };

export type GitHubDeviceAuthorizationPollResult =
  | {
      status: "pending";
      interval_seconds: number;
    }
  | {
      status: "approved";
      identity: GitHubOAuthIdentity;
    }
  | {
      status: "denied" | "expired" | "email_unavailable" | "provider_error";
    };

export interface GitHubOAuthClient {
  exchangeCodeForIdentity(input: { code: string }): Promise<GitHubOAuthIdentity | null>;
  resolveIdentityFromAccessToken(input: {
    access_token: string;
  }): Promise<GitHubAccessTokenIdentityResult>;
  beginDeviceAuthorization(input: {
    scope?: string;
  }): Promise<GitHubDeviceAuthorizationStartResult>;
  pollDeviceAuthorization(input: {
    device_code: string;
    interval_seconds: number;
  }): Promise<GitHubDeviceAuthorizationPollResult>;
}

export interface GitHubOAuthClientConfig {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  authorizeUrl?: string;
  accessTokenUrl?: string;
  deviceCodeUrl?: string;
  userUrl?: string;
  emailsUrl?: string;
  fetchImplementation?: typeof fetch;
  timeoutMs?: number;
}

export interface GitHubOAuthConfig {
  clientId: string;
  callbackUrl: string;
  appRedirectUrl: string;
  authorizeUrl?: string;
  stateSecret: string;
  stateLifetimeMs?: number;
  client: GitHubOAuthClient;
}

async function resolveIdentityFromAccessToken(
  fetchImplementation: typeof fetch,
  input: {
    accessToken: string;
    userUrl: string;
    emailsUrl: string;
    timeoutMs: number;
  }
): Promise<GitHubAccessTokenIdentityResult> {
  if (!isValidHeaderAccessToken(input.accessToken)) {
    return {
      ok: false,
      error: "token_invalid"
    };
  }

  const authorizationHeader = `Bearer ${input.accessToken}`;
  const userResponse = await fetchGitHubWithTimeout(
    fetchImplementation,
    input.userUrl,
    {
      headers: {
        Accept: "application/json",
        Authorization: authorizationHeader,
        "User-Agent": "debugbundle"
      }
    },
    input.timeoutMs
  );

  if (userResponse === null || userResponse.status >= 500) {
    cancelResponseBody(userResponse);
    return {
      ok: false,
      error: "provider_error"
    };
  }

  if (isGitHubRateLimitedResponse(userResponse)) {
    cancelResponseBody(userResponse);
    return {
      ok: false,
      error: "rate_limited",
      retry_after_seconds: parseGitHubRetryAfterSeconds(userResponse)
    };
  }

  if (!userResponse.ok) {
    cancelResponseBody(userResponse);
    return {
      ok: false,
      error: "token_invalid"
    };
  }

  let userPayload: {
    id?: unknown;
    email?: unknown;
    avatar_url?: unknown;
  };
  try {
    const parsedUser = asJsonRecord(await userResponse.json());
    if (parsedUser === null) {
      return {
        ok: false,
        error: "provider_error"
      };
    }
    userPayload = parsedUser;
  } catch {
    return {
      ok: false,
      error: "provider_error"
    };
  }
  const githubUserId =
    typeof userPayload.id === "number" && Number.isFinite(userPayload.id)
      ? String(userPayload.id)
      : typeof userPayload.id === "string" && userPayload.id.length > 0
        ? userPayload.id
        : null;
  if (githubUserId === null) {
    return {
      ok: false,
      error: "token_invalid"
    };
  }

  let email =
    typeof userPayload.email === "string" && userPayload.email.length > 0
      ? normalizeEmail(userPayload.email)
      : null;
  if (email === null) {
    const emailsResponse = await fetchGitHubWithTimeout(
      fetchImplementation,
      input.emailsUrl,
      {
        headers: {
          Accept: "application/json",
          Authorization: authorizationHeader,
          "User-Agent": "debugbundle"
        }
      },
      input.timeoutMs
    );
    if (emailsResponse !== null && isGitHubRateLimitedResponse(emailsResponse)) {
      cancelResponseBody(emailsResponse);
      return {
        ok: false,
        error: "rate_limited",
        retry_after_seconds: parseGitHubRetryAfterSeconds(emailsResponse)
      };
    }
    if (emailsResponse === null || !emailsResponse.ok) {
      cancelResponseBody(emailsResponse);
      return {
        ok: false,
        error: "email_unavailable"
      };
    }

    let emailsPayload: unknown[];
    try {
      const parsedEmails: unknown = await emailsResponse.json();
      if (!Array.isArray(parsedEmails)) {
        return {
          ok: false,
          error: "email_unavailable"
        };
      }
      emailsPayload = parsedEmails;
    } catch {
      return {
        ok: false,
        error: "email_unavailable"
      };
    }
    const primaryVerifiedEmail = emailsPayload
      .map((entry) => asJsonRecord(entry))
      .find(
        (entry): entry is Record<string, unknown> =>
          entry !== null &&
          entry["primary"] === true &&
          entry["verified"] === true &&
          typeof entry["email"] === "string"
      );

    if (typeof primaryVerifiedEmail?.["email"] !== "string") {
      return {
        ok: false,
        error: "email_unavailable"
      };
    }

    email = normalizeEmail(primaryVerifiedEmail["email"]);
  }

  return {
    ok: true,
    identity: {
      github_user_id: githubUserId,
      email,
      ...(typeof userPayload.avatar_url === "string" && userPayload.avatar_url.length > 0
        ? { avatar_url: userPayload.avatar_url }
        : {})
    }
  };
}

export function createGitHubOAuthClient(config: GitHubOAuthClientConfig): GitHubOAuthClient {
  const fetchImplementation = config.fetchImplementation ?? fetch;
  const timeoutMs = config.timeoutMs ?? DEFAULT_GITHUB_OAUTH_TIMEOUT_MS;
  const accessTokenUrl = config.accessTokenUrl ?? DEFAULT_GITHUB_ACCESS_TOKEN_URL;
  const deviceCodeUrl = config.deviceCodeUrl ?? DEFAULT_GITHUB_DEVICE_CODE_URL;
  const userUrl = config.userUrl ?? DEFAULT_GITHUB_USER_URL;
  const emailsUrl = config.emailsUrl ?? DEFAULT_GITHUB_EMAILS_URL;

  return {
    async exchangeCodeForIdentity(input): Promise<GitHubOAuthIdentity | null> {
      const tokenResponse = await fetchGitHubWithTimeout(
        fetchImplementation,
        accessTokenUrl,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "User-Agent": "debugbundle"
          },
          body: JSON.stringify({
            client_id: config.clientId,
            client_secret: config.clientSecret,
            code: input.code,
            redirect_uri: config.callbackUrl
          })
        },
        timeoutMs
      );
      if (tokenResponse === null || !tokenResponse.ok) {
        cancelResponseBody(tokenResponse);
        return null;
      }

      const tokenPayload = asJsonRecord(await tokenResponse.json().catch(() => null)) ?? {};
      const accessToken = tokenPayload["access_token"];
      if (typeof accessToken !== "string" || accessToken.length === 0) {
        return null;
      }

      const resolved = await resolveIdentityFromAccessToken(fetchImplementation, {
        accessToken,
        userUrl,
        emailsUrl,
        timeoutMs
      });

      return resolved.ok ? resolved.identity : null;
    },

    async resolveIdentityFromAccessToken(input): Promise<GitHubAccessTokenIdentityResult> {
      return resolveIdentityFromAccessToken(fetchImplementation, {
        accessToken: input.access_token,
        userUrl,
        emailsUrl,
        timeoutMs
      });
    },

    async beginDeviceAuthorization(input): Promise<GitHubDeviceAuthorizationStartResult> {
      const response = await fetchGitHubWithTimeout(
        fetchImplementation,
        deviceCodeUrl,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "User-Agent": "debugbundle"
          },
          body: JSON.stringify({
            client_id: config.clientId,
            ...(input.scope === undefined ? {} : { scope: input.scope })
          })
        },
        timeoutMs
      );
      if (response === null) {
        return {
          ok: false,
          error: "provider_error"
        };
      }

      const payload = asJsonRecord(await response.json().catch(() => null)) ?? {};
      const payloadError = typeof payload["error"] === "string" ? payload["error"] : undefined;

      if (isGitHubRateLimitedResponse(response, payloadError)) {
        return {
          ok: false,
          error: "rate_limited",
          retry_after_seconds: parseGitHubRetryAfterSeconds(response)
        };
      }

      const deviceCode = payload["device_code"];
      const userCode = payload["user_code"];
      const verificationUri = payload["verification_uri"];
      const expiresIn = payload["expires_in"];
      const interval = payload["interval"];
      if (
        !response.ok ||
        typeof deviceCode !== "string" ||
        deviceCode.length === 0 ||
        typeof userCode !== "string" ||
        userCode.length === 0 ||
        typeof verificationUri !== "string" ||
        verificationUri.length === 0 ||
        typeof expiresIn !== "number" ||
        !Number.isFinite(expiresIn) ||
        expiresIn <= 0 ||
        typeof interval !== "number" ||
        !Number.isFinite(interval) ||
        interval <= 0
      ) {
        return {
          ok: false,
          error: payloadError === "device_flow_disabled" ? "device_flow_disabled" : "provider_error"
        };
      }

      return {
        ok: true,
        device_code: deviceCode,
        user_code: userCode,
        verification_uri: verificationUri,
        expires_in: expiresIn,
        interval
      };
    },

    async pollDeviceAuthorization(input): Promise<GitHubDeviceAuthorizationPollResult> {
      const response = await fetchGitHubWithTimeout(
        fetchImplementation,
        accessTokenUrl,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "User-Agent": "debugbundle"
          },
          body: JSON.stringify({
            client_id: config.clientId,
            device_code: input.device_code,
            grant_type: "urn:ietf:params:oauth:grant-type:device_code"
          })
        },
        timeoutMs
      );
      if (response === null) {
        return { status: "provider_error" };
      }

      const payload = asJsonRecord(await response.json().catch(() => null)) ?? {};
      const payloadError = typeof payload["error"] === "string" ? payload["error"] : undefined;
      const accessToken = payload["access_token"];

      if (typeof accessToken === "string" && accessToken.length > 0) {
        const resolved = await resolveIdentityFromAccessToken(fetchImplementation, {
          accessToken,
          userUrl,
          emailsUrl,
          timeoutMs
        });

        if (!resolved.ok) {
          if (resolved.error === "rate_limited") {
            return {
              status: "pending",
              interval_seconds: Math.max(input.interval_seconds + 5, resolved.retry_after_seconds)
            };
          }
          return {
            status: resolved.error === "email_unavailable" ? "email_unavailable" : "provider_error"
          };
        }

        return {
          status: "approved",
          identity: resolved.identity
        };
      }

      if (payloadError === "authorization_pending") {
        return {
          status: "pending",
          interval_seconds: input.interval_seconds
        };
      }

      if (payloadError === "slow_down") {
        const nextInterval = payload["interval"];
        return {
          status: "pending",
          interval_seconds:
            typeof nextInterval === "number" && Number.isFinite(nextInterval) && nextInterval > 0
              ? nextInterval
              : input.interval_seconds + 5
        };
      }

      if (isGitHubRateLimitedResponse(response, payloadError)) {
        return {
          status: "pending",
          interval_seconds: Math.max(
            input.interval_seconds + 5,
            parseGitHubRetryAfterSeconds(response)
          )
        };
      }

      if (payloadError === "access_denied") {
        return { status: "denied" };
      }

      if (payloadError === "expired_token" || payloadError === "token_expired") {
        return { status: "expired" };
      }

      return { status: "provider_error" };
    }
  };
}

export { DEFAULT_GITHUB_AUTHORIZE_URL, GITHUB_OAUTH_ISSUER };
