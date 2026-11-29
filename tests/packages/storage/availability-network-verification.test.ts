import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  availabilityNetworkReferences,
  createAvailabilityNetworkVerifier
} from "../../../packages/storage/src/availability-network-verification.js";
import { OutboundDnsLookupError } from "../../../packages/storage/src/alert-outbound-guard.js";
import type { AvailabilityCheckExecutionResult } from "../../../packages/storage/src/availability-check-executor.js";

const { request } = vi.hoisted(() => ({
  request: vi.fn<(url: string, init: RequestInit & { signal: AbortSignal }) => Promise<Response>>()
}));
vi.mock("../../../packages/node-http/src/index.js", () => ({ nodeFetch: request }));

const refs = ["https://one.example/", "https://two.example/"];
const result: AvailabilityCheckExecutionResult = {
  status: "timeout",
  http_status: null,
  duration_ms: 1234,
  error_kind: "timeout",
  error_message: "Check timed out.",
  checked_url_host: "customer.example",
  checked_url_path: "/status",
  checked_url_query: {},
  final_url: "https://customer.example/status",
  redirect_count: 0
};
const networkError = new TypeError("fetch failed", { cause: new Error("ENETUNREACH") });

describe("worker network verification", () => {
  beforeEach(() => {
    request.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    "https://one.example/",
    "https://one.example/,https://ONE.example./two",
    "https://one.example/,http://two.example/",
    "https://one.example/,https://two.example:8443/",
    "https://one.example/,https://10.0.0.1/",
    "https://one.example/,https://[::1]/",
    "https://one.example/,https://user:pass@two.example/",
    "https://one.example/,https://two.example/?token=private",
    "https://one.example/,https://three.internal/",
    "https://one.example/,https://two.example/,https://three.example/"
  ])("rejects an invalid reference configuration %s", (value) => {
    expect(availabilityNetworkReferences.safeParse(value).success).toBe(false);
  });

  it("verifies concurrent customer observations once on fresh guarded connections", async () => {
    request
      .mockRejectedValueOnce(new TypeError("fetch failed", { cause: new OutboundDnsLookupError() }))
      .mockRejectedValueOnce(networkError);
    const verify = createAvailabilityNetworkVerifier(refs);
    const inputs = (["timeout", "dns_error", "connection_error"] as const).map((status, index) => ({
      ...result,
      status,
      checked_url_host: `project-${index}.example`,
      final_url: `https://project-${index}.example/status`
    }));
    const verified = await Promise.all(inputs.map((item) => Promise.resolve(verify(item))));
    for (const [index, observation] of inputs.entries()) {
      expect(verified[index]).toEqual({
        ...observation,
        status: "internal_error",
        error_kind: "monitor_network_unverified",
        error_message: expect.stringContaining(observation.status)
      });
    }
    expect(request.mock.calls.map(([url]) => url)).toEqual(refs);
    for (const [, init] of request.mock.calls) {
      expect(init).toEqual({
        method: "HEAD",
        credentials: "omit",
        signal: expect.any(AbortSignal),
        redirect: "manual",
        dispatcher: expect.any(Object)
      });
    }
  });

  it("keeps simultaneous site outages when one reference responds and cancels the slow reference", async () => {
    const cancelled = vi.fn();
    request.mockResolvedValueOnce(new Response(null, { status: 429 })).mockImplementationOnce(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => {
              cancelled();
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true }
          );
        })
    );
    const verify = createAvailabilityNetworkVerifier(refs);
    const results = ["shop.example", "api.example"].map((host) => ({
      ...result,
      checked_url_host: host,
      final_url: `https://${host}/status`
    }));
    expect(await Promise.all(results.map((item) => Promise.resolve(verify(item))))).toEqual(
      results
    );
    expect(cancelled).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("rechecks after recovery and after a previously healthy round", async () => {
    vi.useFakeTimers();
    const verify = createAvailabilityNetworkVerifier(refs);
    request.mockRejectedValue(networkError);
    expect((await verify(result)).status).toBe("internal_error");
    request.mockResolvedValueOnce(new Response(null, { status: 503 }));
    const afterRecovery = verify(result);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await afterRecovery).toBe(result);
    const nextOutage = verify(result);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await nextOutage).status).toBe("internal_error");
    expect(request).toHaveBeenCalledTimes(6);
  });

  it.each([
    new Error("certificate expired"),
    new Error("alert_target_blocked"),
    new Error("unexpected")
  ])("preserves the customer result when a reference has an inconclusive error", async (error) => {
    request.mockRejectedValueOnce(networkError).mockRejectedValueOnce(error);
    expect(await createAvailabilityNetworkVerifier(refs)(result)).toBe(result);
  });

  it("bounds probes which never receive a response", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    try {
      request.mockImplementation(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener(
              "abort",
              () => reject(new DOMException("Aborted", "AbortError")),
              { once: true }
            );
          })
      );
      const verified = createAvailabilityNetworkVerifier(refs)(result);
      await vi.advanceTimersByTimeAsync(3000);
      expect((await verified).status).toBe("internal_error");
      expect(timeout).toHaveBeenCalledWith(3000);
    } finally {
      timeout.mockRestore();
    }
  });

  it("skips disabled verification and definite results including customer HTTP 503", () => {
    expect(createAvailabilityNetworkVerifier([])(result)).toBe(result);
    const verify = createAvailabilityNetworkVerifier(refs);
    for (const status of [
      "success",
      "http_status_mismatch",
      "tls_error",
      "security_blocked",
      "redirect_blocked",
      "internal_error"
    ] as const) {
      const observed = {
        ...result,
        status,
        http_status: status === "http_status_mismatch" ? 503 : null
      };
      expect(verify(observed)).toBe(observed);
    }
    expect(request).not.toHaveBeenCalled();
  });
});
