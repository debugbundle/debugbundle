import { z } from "zod";

export const CLOUDFLARE_TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const CLOUDFLARE_TURNSTILE_TEST_SITE_KEY_PASS = "1x00000000000000000000AA";
export const CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_PASS = "1x0000000000000000000000000000000AA";
export const CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_FAIL = "2x0000000000000000000000000000000AA";
export const CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_SPENT = "3x0000000000000000000000000000000AA";

const DEFAULT_TURNSTILE_TIMEOUT_MS = 5_000;
const MAX_TURNSTILE_TOKEN_LENGTH = 2_048;

const TurnstileSiteVerifyResponseSchema = z
  .object({
    success: z.boolean()
  })
  .passthrough();

export type TurnstileVerifyFailureReason =
  | "missing_token"
  | "verification_failed"
  | "provider_error";

export type TurnstileVerifyResult =
  | { ok: true }
  | { ok: false; reason: TurnstileVerifyFailureReason };

export interface TurnstileVerifier {
  verify(input: { token: string | undefined; remoteIp?: string }): Promise<TurnstileVerifyResult>;
}

export function isCloudflareTurnstileTestSecretKey(secretKey: string): boolean {
  return (
    secretKey === CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_PASS ||
    secretKey === CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_FAIL ||
    secretKey === CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_SPENT
  );
}

export function createTurnstileVerifier(input: {
  secretKey: string;
  fetchImpl?: typeof fetch;
  siteVerifyUrl?: string;
  timeoutMs?: number;
}): TurnstileVerifier {
  const secretKey = input.secretKey.trim();
  const fetchImpl = input.fetchImpl ?? fetch;
  const siteVerifyUrl = input.siteVerifyUrl ?? CLOUDFLARE_TURNSTILE_SITEVERIFY_URL;
  const timeoutMs = input.timeoutMs ?? DEFAULT_TURNSTILE_TIMEOUT_MS;

  return {
    async verify(request): Promise<TurnstileVerifyResult> {
      const token = request.token?.trim();
      if (!token || token.length > MAX_TURNSTILE_TOKEN_LENGTH) {
        return { ok: false, reason: "missing_token" };
      }

      const body = new URLSearchParams({
        secret: secretKey,
        response: token
      });
      if (request.remoteIp && request.remoteIp.trim().length > 0) {
        body.set("remoteip", request.remoteIp.trim());
      }

      try {
        const response = await fetchImpl(siteVerifyUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: body.toString(),
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (!response.ok) {
          return { ok: false, reason: "provider_error" };
        }
        const parsed = TurnstileSiteVerifyResponseSchema.safeParse(await response.json());
        if (!parsed.success) {
          return { ok: false, reason: "provider_error" };
        }
        return parsed.data.success
          ? { ok: true }
          : { ok: false, reason: "verification_failed" };
      } catch {
        // Fail closed when Cloudflare siteverify is unreachable or times out.
        return { ok: false, reason: "provider_error" };
      }
    }
  };
}

export function createTurnstileVerifierFromEnv(
  env: Record<string, string | undefined> = process.env,
  options?: { fetchImpl?: typeof fetch; siteVerifyUrl?: string; timeoutMs?: number }
): TurnstileVerifier | undefined {
  const secretKey = env["TURNSTILE_SECRET_KEY"]?.trim();
  if (!secretKey) {
    return undefined;
  }

  // SEC-10/SEC-11: Cloudflare dummy test keys must never be active in production.
  if (env["NODE_ENV"] === "production" && isCloudflareTurnstileTestSecretKey(secretKey)) {
    throw new Error("turnstile_test_secret_forbidden_in_production");
  }

  return createTurnstileVerifier({
    secretKey,
    ...(options?.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
    ...(options?.siteVerifyUrl === undefined ? {} : { siteVerifyUrl: options.siteVerifyUrl }),
    ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs })
  });
}
