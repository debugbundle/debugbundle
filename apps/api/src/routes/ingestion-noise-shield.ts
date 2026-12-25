import type { FastifyBaseLogger } from "fastify";
import {
  evaluateNoiseShield,
  type CaptureRuleEvaluationResult,
  type EventClass,
  type NoiseShieldEvaluationResult,
  type NoiseShieldKey,
  type NoiseShieldOutcome,
  type ResolvedCapturePolicy
} from "../../../../packages/shared-types/src/index.js";
import type { NoiseShieldStore } from "../../../../packages/storage/src/index.js";
import type { redactEvent } from "../api-helpers.js";

export interface NoiseShieldHitRecord {
  event_index: number;
  project_id: string;
  shield_key: NoiseShieldKey;
  outcome: NoiseShieldOutcome;
  sample_title: string;
  matched_at: string;
  count?: number;
}

/**
 * Evaluate built-in Noise Shield defaults only when no explicit capture rule matched.
 * Explicit capture rules (`allow`, `demote`, `sample`, `threshold`, `drop`) always take
 * precedence so operators retain deterministic override authority.
 */
export function evaluateEventNoiseShield(input: {
  event: ReturnType<typeof redactEvent>;
  capturePolicy: ResolvedCapturePolicy;
  captureRule: CaptureRuleEvaluationResult | null;
}): NoiseShieldEvaluationResult | null {
  if (input.captureRule !== null) {
    return null;
  }

  return evaluateNoiseShield({
    event_type: input.event.event_type,
    payload: input.event.payload as Record<string, unknown>,
    policy: input.capturePolicy
  });
}

export function applyNoiseShieldEventClass(input: {
  event_class: EventClass;
  noise_shield: NoiseShieldEvaluationResult | null;
}): EventClass {
  if (input.noise_shield?.outcome === "demoted") {
    return "context_signal";
  }
  return input.event_class;
}

export async function recordNoiseShieldHitsBestEffort(input: {
  store: Pick<NoiseShieldStore, "recordNoiseShieldEvent" | "recordNoiseShieldEventsBatch"> | undefined;
  log: FastifyBaseLogger;
  hits: readonly NoiseShieldHitRecord[];
}): Promise<void> {
  if (input.store === undefined || input.hits.length === 0) {
    return;
  }

  if (input.store.recordNoiseShieldEventsBatch !== undefined) {
    try {
      await input.store.recordNoiseShieldEventsBatch(
        input.hits.map((hit) => ({
          project_id: hit.project_id,
          shield_key: hit.shield_key,
          outcome: hit.outcome,
          sample_title: hit.sample_title,
          matched_at: hit.matched_at,
          ...(hit.count === undefined ? {} : { count: hit.count })
        }))
      );
    } catch {
      input.log.warn({ count: input.hits.length }, "noise_shield_stats_record_failed");
    }
    return;
  }

  const results = await Promise.allSettled(
    input.hits.map((hit) =>
      input.store!.recordNoiseShieldEvent({
        project_id: hit.project_id,
        shield_key: hit.shield_key,
        outcome: hit.outcome,
        sample_title: hit.sample_title,
        matched_at: hit.matched_at,
        ...(hit.count === undefined ? {} : { count: hit.count })
      })
    )
  );

  if (results.some((result) => result.status === "rejected")) {
    input.log.warn({ count: input.hits.length }, "noise_shield_stats_record_failed");
  }
}
