import { describe, expect, it, vi } from "vitest";
import {
  CLOUDFLARE_TURNSTILE_SITEVERIFY_URL,
  CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_FAIL,
  CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_PASS,
  CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_SPENT,
  createTurnstileVerifier,
  createTurnstileVerifierFromEnv,
  isCloudflareTurnstileTestSecretKey
} from "../../../packages/auth/src/turnstile.js";

describe("Cloudflare Turnstile verifier", () => {
  it("returns undefined when TURNSTILE_SECRET_KEY is not configured", () => {
    expect(createTurnstileVerifierFromEnv({})).toBeUndefined();
    expect(createTurnstileVerifierFromEnv({ TURNSTILE_SECRET_KEY: "   " })).toBeUndefined();
  });

  it("allows Cloudflare test secrets in development/test and rejects them in production", () => {
    expect(isCloudflareTurnstileTestSecretKey(CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_PASS)).toBe(true);
    expect(isCloudflareTurnstileTestSecretKey(CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_FAIL)).toBe(true);
    expect(isCloudflareTurnstileTestSecretKey(CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_SPENT)).toBe(
      true
    );
    expect(isCloudflareTurnstileTestSecretKey("0x4AAAAAAA_real_secret")).toBe(false);

    expect(
      createTurnstileVerifierFromEnv({
        NODE_ENV: "development",
        TURNSTILE_SECRET_KEY: CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_PASS
      })
    ).toBeDefined();

    for (const secret of [
      CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_PASS,
      CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_FAIL,
      CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY_SPENT
    ]) {
      expect(() =>
        createTurnstileVerifierFromEnv({
          NODE_ENV: "production",
          TURNSTILE_SECRET_KEY: secret
        })
      ).toThrow("turnstile_test_secret_forbidden_in_production");
    }
  });

  it("rejects missing, blank, or oversized tokens before calling Cloudflare", async () => {
    const fetchImpl = vi.fn();
    const verifier = createTurnstileVerifier({
      secretKey: "0x4AAAAAAA_real_secret",
      fetchImpl: fetchImpl as unknown as typeof fetch
    });

    expect(await verifier.verify({ token: undefined })).toEqual({
      ok: false,
      reason: "missing_token"
    });
    expect(await verifier.verify({ token: "   " })).toEqual({
      ok: false,
      reason: "missing_token"
    });
    expect(await verifier.verify({ token: "x".repeat(2049) })).toEqual({
      ok: false,
      reason: "missing_token"
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("verifies valid tokens against siteverify with secret, response, and remoteip", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
    );
    const verifier = createTurnstileVerifier({
      secretKey: "0x4AAAAAAA_real_secret",
      fetchImpl: fetchImpl as unknown as typeof fetch
    });

    expect(await verifier.verify({ token: "tok_valid_123", remoteIp: "203.0.113.10" })).toEqual({
      ok: true
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(CLOUDFLARE_TURNSTILE_SITEVERIFY_URL);
    expect(init.method).toBe("POST");
    const params =
      init.body instanceof URLSearchParams
        ? init.body
        : new URLSearchParams(typeof init.body === "string" ? init.body : "");
    expect(params.get("secret")).toBe("0x4AAAAAAA_real_secret");
    expect(params.get("response")).toBe("tok_valid_123");
    expect(params.get("remoteip")).toBe("203.0.113.10");
  });

  it("returns verification_failed when Cloudflare rejects an invalid or expired token", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
    );
    const verifier = createTurnstileVerifier({
      secretKey: "0x4AAAAAAA_real_secret",
      fetchImpl: fetchImpl as unknown as typeof fetch
    });

    expect(await verifier.verify({ token: "tok_expired" })).toEqual({
      ok: false,
      reason: "verification_failed"
    });
  });

  it("fails closed with provider_error on HTTP error, invalid JSON, or network failure", async () => {
    const httpError = createTurnstileVerifier({
      secretKey: "0x4AAAAAAA_real_secret",
      fetchImpl: vi.fn().mockResolvedValue(new Response("err", { status: 503 })) as unknown as typeof fetch
    });
    expect(await httpError.verify({ token: "tok_1" })).toEqual({
      ok: false,
      reason: "provider_error"
    });

    const malformed = createTurnstileVerifier({
      secretKey: "0x4AAAAAAA_real_secret",
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ unexpected: true }), { status: 200 })
      ) as unknown as typeof fetch
    });
    expect(await malformed.verify({ token: "tok_2" })).toEqual({
      ok: false,
      reason: "provider_error"
    });

    const networkError = createTurnstileVerifier({
      secretKey: "0x4AAAAAAA_real_secret",
      fetchImpl: vi.fn().mockRejectedValue(new Error("timeout")) as unknown as typeof fetch
    });
    expect(await networkError.verify({ token: "tok_3" })).toEqual({
      ok: false,
      reason: "provider_error"
    });
  });
});
