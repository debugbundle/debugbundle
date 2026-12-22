import {
  createGeminiModelTransport,
  preflightGeminiInputTokens,
  executeGeminiJsonAttempt
} from "./model-transport.js";
import { z } from "zod";
import {
  ACTIVE_REPORT_MODEL_ID,
  ReportModelUsageSchema,
  type ReportAttemptProfile,
  type ReportModelId
} from "./model-cost.js";
import { validateReportNarrative, type ReportNarrative } from "./model-narrative.js";
import { buildReportModelRequest } from "./model-request.js";
import { redactReportData } from "./report-redaction.js";
import { containsReportIdentity, ReportIdentitySetSchema } from "./report-identity.js";
import type { ReportSecuritySummary } from "./report-security.js";

type Usage = z.infer<typeof ReportModelUsageSchema>;
type Settled = {
  usage: Usage;
  cost_nano_usd: number;
  provider_response_id: string;
  elapsed_ms: number;
};
export type ReportModelAttemptOutcome =
  | (Settled &
      ({ state: "succeeded"; narrative: ReportNarrative } | { state: "rejected"; reason: string }))
  | { state: "uncertain"; reason: string; maximum_nano_usd: number; elapsed_ms: number };
export interface PreparedReportModelAttempt {
  input_tokens: number;
  profile: ReportAttemptProfile;
  request_hash: string;
  maximum_nano_usd: number;
  run(beforeSend: () => Promise<void>): Promise<ReportModelAttemptOutcome>;
}
export interface ReportModelClient {
  prepare(input: {
    model: ReportModelId;
    facts: unknown;
    security?: ReportSecuritySummary | undefined;
    identities?: readonly string[];
  }): Promise<PreparedReportModelAttempt>;
}
export class ReportModelInputLimitError extends Error {
  constructor(
    readonly input_tokens: number,
    readonly maximum_input_tokens: number
  ) {
    super("report_input_limit_exceeded");
    this.name = "ReportModelInputLimitError";
  }
}
const validationReasons = new Set([
  "report_untrusted_link",
  "report_numeric_prose",
  "report_unsafe_prose",
  "report_unknown_reference",
  "report_claim_not_supported",
  "report_priority_not_supported",
  "report_priority_missing",
  "report_coverage_missing"
]);

/** Fixed-origin, bounded, single-attempt Gemini transport. The caller authorises
 * the whole scope before preflight and durably reserves each attempt in beforeSend.
 * Unknown outcomes retain that reservation; this client never retries. */
export function createReportModelClient(input: {
  apiKey: string;
  fetch?: typeof globalThis.fetch;
}): ReportModelClient {
  const post = createGeminiModelTransport(input);
  return {
    async prepare(raw) {
      const identities = ReportIdentitySetSchema.parse(raw.identities ?? []);
      if (raw.model !== ACTIVE_REPORT_MODEL_ID)
        throw new Error("report_model_profile_not_selected");
      const prepared = buildReportModelRequest(raw);
      let preflight: { counted_tokens: number; estimated_tokens: number };
      try {
        preflight = await preflightGeminiInputTokens(post, prepared.counter_body);
      } catch (error) {
        if (error instanceof Error && /^report_preflight_http_\d{3}$/.test(error.message))
          throw error;
        throw new Error("report_input_preflight_failed");
      }
      if (preflight.estimated_tokens > prepared.profile.max_input_tokens)
        throw new ReportModelInputLimitError(
          preflight.estimated_tokens,
          prepared.profile.max_input_tokens
        );
      let used = false;
      return {
        input_tokens: preflight.counted_tokens,
        profile: Object.freeze({ ...prepared.profile }),
        request_hash: prepared.request_hash,
        maximum_nano_usd: prepared.maximum_nano_usd,
        async run(beforeSend) {
          if (used) throw new Error("report_attempt_already_used");
          used = true;
          await beforeSend();
          const attempt = await executeGeminiJsonAttempt(post, {
            profile: prepared.profile,
            body: prepared.body,
            maximum_nano_usd: prepared.maximum_nano_usd
          });
          if (attempt.state !== "parsed") return attempt;
          const settled: Settled = {
            usage: attempt.usage,
            cost_nano_usd: attempt.cost_nano_usd,
            provider_response_id: attempt.provider_response_id,
            elapsed_ms: attempt.elapsed_ms
          };
          try {
            const narrative = validateReportNarrative(prepared.facts, attempt.json);
            // Readers withhold a whole report if mandatory privacy projection
            // changes its prose. Reject before persisting a successful receipt,
            // so unsafe output leaves a readable factual report, never a false ready.
            if (
              JSON.stringify(redactReportData(narrative)) !== JSON.stringify(narrative) ||
              (prepared.facts.privacy_mode === "restricted" &&
                containsReportIdentity(narrative, identities))
            )
              throw new Error("report_unsafe_prose");
            return { ...settled, state: "succeeded", narrative };
          } catch (error) {
            return {
              ...settled,
              state: "rejected",
              reason:
                error instanceof Error && validationReasons.has(error.message)
                  ? error.message
                  : "report_invalid_narrative"
            };
          }
        }
      };
    }
  };
}
