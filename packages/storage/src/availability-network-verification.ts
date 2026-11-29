import { isIP } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { assertAlertOutboundTarget, fetchGuardedOutbound } from "./alert-outbound-guard.js";
import {
  classifyNetworkError,
  type AvailabilityCheckExecutionResult,
  type AvailabilityCheckResultStatus
} from "./availability-check-executor.js";

// Operators supply public references on independent networks. Customer checks
// cannot select these destinations or supply data to the verification request.
export const availabilityNetworkReferences = z
  .string()
  .default("")
  .transform((value, ctx) => {
    if (!value.trim()) return [];
    try {
      const urls = value.split(",").map((entry) => assertAlertOutboundTarget(entry.trim()));
      const hosts = urls.map((url) => url.hostname.replace(/\.$/, ""));
      if (
        urls.length === 2 &&
        new Set(hosts).size === 2 &&
        urls.every(
          (url) =>
            url.protocol === "https:" &&
            !url.port &&
            !url.search &&
            !url.hash &&
            !isIP(url.hostname.replace(/^\[|\]$/g, ""))
        )
      ) {
        return urls.map((url) => url.href);
      }
    } catch {
      // Avoid echoing an invalid configuration that may contain credentials.
    }
    ctx.addIssue({
      code: "custom",
      message:
        "Configure two distinct public HTTPS reference hosts without credentials, query strings or fragments."
    });
    return z.NEVER;
  });

function isNetworkFailure(status: AvailabilityCheckResultStatus): boolean {
  return status === "dns_error" || status === "connection_error" || status === "timeout";
}

async function probeFailedToConnect(url: string, signal: AbortSignal): Promise<boolean> {
  try {
    // Every HTTP status proves connectivity, including a refused HEAD or a redirect.
    await fetchGuardedOutbound(url, { method: "HEAD", credentials: "omit", signal }, "fresh");
    return false;
  } catch (error) {
    return signal.aborted || isNetworkFailure(classifyNetworkError(error).status);
  }
}

export function createAvailabilityNetworkVerifier(references: readonly string[]) {
  let pending: Promise<boolean> | undefined;
  let nextRoundAt = 0;

  async function verifyWorker(): Promise<boolean> {
    // Coalesce bursts across projects. Each new group gets a fresh observation,
    // including the first group after an outage or a previously healthy round.
    const wait = nextRoundAt - performance.now();
    if (wait > 0) await delay(wait);
    nextRoundAt = performance.now() + 1000;
    const finished = new AbortController();
    const signal = AbortSignal.any([finished.signal, AbortSignal.timeout(3000)]);
    const failures = await Promise.all(
      references.map(async (url) => {
        const failed = await probeFailedToConnect(url, signal);
        // A single reachable or inconclusive reference rules out a confirmed
        // worker outage. Release the other socket without waiting for its timeout.
        if (!failed) finished.abort();
        return failed;
      })
    );
    return failures.every(Boolean);
  }

  return (
    result: AvailabilityCheckExecutionResult
  ): AvailabilityCheckExecutionResult | Promise<AvailabilityCheckExecutionResult> => {
    if (references.length !== 2 || !isNetworkFailure(result.status)) return result;
    pending ??= verifyWorker().finally(() => {
      pending = undefined;
    });
    return pending.then((impaired) => {
      if (!impaired) return result;
      return {
        ...result,
        status: "internal_error",
        error_kind: "monitor_network_unverified",
        error_message: `DebugBundle could not reach either network reference after a ${result.status} result. Endpoint health is unverified.`
      };
    });
  };
}
