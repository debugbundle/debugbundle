import { z } from "zod";
import { nodeFetch } from "../../node-http/src/index.js";
import {
  ACTIVE_REPORT_MODEL_ID,
  actualReportAttemptCost,
  ReportModelUsageSchema,
  type ReportAttemptProfile
} from "./model-cost.js";

const GEMINI_API_KEY_PATTERN = /^(?:AQ\.[A-Za-z0-9_.-]{16,508}|AIza[A-Za-z0-9_-]{20,508})$/;
const GEMINI_HELIUM_VERSION_PATTERN = /^gemini-(?:4-)?helium(?:-(?:\d{3,8}|\d{2}-\d{4}))?$/;
const GEMINI_REFUSAL_REASONS = new Set([
  "SAFETY",
  "RECITATION",
  "PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII"
]);

/** :countTokens under-counts schema/system framing relative to :generateContent
 * promptTokenCount (~580-710 tokens empirically on gemini-helium). Reserve this
 * headroom in preflight so borderline prompts fail before spending budget. */
export const GEMINI_PREFLIGHT_INPUT_OVERHEAD_TOKENS = 800;

export async function boundedJson(response: Response, maxBytes: number): Promise<unknown> {
  const body = response.body;
  if (body === null) throw new Error("report_provider_body_missing");
  const reader = body.getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > maxBytes) throw new Error("report_provider_body_exceeded");
      chunks.push(next.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export const geminiCountTokensSchema = z
  .object({
    totalTokens: z.number().int().positive()
  })
  .passthrough();

const geminiUsageMetadataSchema = z
  .object({
    promptTokenCount: z.number().int().nonnegative(),
    candidatesTokenCount: z.number().int().nonnegative().optional().default(0),
    thoughtsTokenCount: z.number().int().nonnegative().optional().default(0),
    cachedContentTokenCount: z.number().int().nonnegative().optional().default(0),
    totalTokenCount: z.number().int().nonnegative(),
    serviceTier: z.string().max(50).optional()
  })
  .passthrough();

const geminiPartSchema = z
  .object({
    text: z
      .string()
      .max(128 * 1024)
      .optional(),
    thought: z.boolean().optional(),
    functionCall: z.unknown().optional()
  })
  .passthrough();

const geminiCandidateSchema = z
  .object({
    content: z
      .object({
        role: z.literal("model").optional(),
        parts: z.array(geminiPartSchema).max(20).optional().default([])
      })
      .passthrough()
      .optional(),
    finishReason: z.string().max(50).optional()
  })
  .passthrough();

export const geminiResponseSchema = z
  .object({
    responseId: z.string().regex(/^[A-Za-z0-9_-]{1,180}$/),
    modelVersion: z.string().max(128),
    usageMetadata: geminiUsageMetadataSchema.nullable().optional(),
    candidates: z.array(geminiCandidateSchema).max(4).optional().default([]),
    promptFeedback: z
      .object({ blockReason: z.string().max(50).optional() })
      .passthrough()
      .optional()
  })
  .passthrough();

export type GeminiGenerateResponse = z.infer<typeof geminiResponseSchema>;

export function geminiProviderResponseId(responseId: string): string {
  return `resp_gemini_${responseId}`;
}

export function matchesGeminiModelVersion(expected: string, returned: string): boolean {
  if (returned === expected) return true;
  return expected === ACTIVE_REPORT_MODEL_ID && GEMINI_HELIUM_VERSION_PATTERN.test(returned);
}

export function isStandardGeminiServiceTier(serviceTier: string | undefined): boolean {
  return serviceTier === undefined || serviceTier.toLowerCase() === "standard";
}

/** Normalize Gemini usageMetadata into DebugBundle's canonical usage receipt.
 * Gemini bills thoughtsTokenCount at the output rate and includes it in totalTokenCount. */
export function normalizeGeminiUsage(
  raw: GeminiGenerateResponse["usageMetadata"]
): { usage: z.infer<typeof ReportModelUsageSchema>; serviceTier: string | undefined } | null {
  if (!raw) return null;
  const reasoning = raw.thoughtsTokenCount;
  const output = raw.candidatesTokenCount + reasoning;
  const parsed = ReportModelUsageSchema.safeParse({
    input_tokens: raw.promptTokenCount,
    output_tokens: output,
    total_tokens: raw.totalTokenCount,
    input_tokens_details: {
      cached_tokens: raw.cachedContentTokenCount,
      cache_write_tokens: 0,
      cache_write_tokens_details: { ttl_30m_tokens: 0, ttl_12h_tokens: 0 }
    },
    output_tokens_details: { reasoning_tokens: reasoning }
  });
  if (!parsed.success) return null;
  return { usage: parsed.data, serviceTier: raw.serviceTier };
}

export function extractGeminiResponseText(envelope: GeminiGenerateResponse):
  | { ok: true; text: string }
  | {
      ok: false;
      reason:
        | "report_model_refused"
        | "report_output_incomplete"
        | "report_unexpected_model_output"
        | "report_invalid_model_message";
    } {
  if (envelope.promptFeedback?.blockReason) {
    return { ok: false, reason: "report_model_refused" };
  }
  if (envelope.candidates.length !== 1) {
    return { ok: false, reason: "report_unexpected_model_output" };
  }
  const candidate = envelope.candidates[0]!;
  if (candidate.finishReason && GEMINI_REFUSAL_REASONS.has(candidate.finishReason)) {
    return { ok: false, reason: "report_model_refused" };
  }
  if (candidate.finishReason !== "STOP") {
    return { ok: false, reason: "report_output_incomplete" };
  }
  const parts = candidate.content?.parts ?? [];
  if (parts.some((part) => part.functionCall !== undefined)) {
    return { ok: false, reason: "report_unexpected_model_output" };
  }
  const visible = parts.filter((part) => part.thought !== true);
  if (visible.length !== 1 || typeof visible[0]?.text !== "string") {
    return { ok: false, reason: "report_invalid_model_message" };
  }
  return { ok: true, text: visible[0].text };
}

export type GeminiModelTransport = (
  model: typeof ACTIVE_REPORT_MODEL_ID,
  action: "countTokens" | "generateContent",
  body: string,
  timeout: number
) => Promise<Response>;

export type GeminiJsonAttemptResult =
  | { state: "uncertain"; reason: string; maximum_nano_usd: number; elapsed_ms: number }
  | {
      state: "rejected";
      reason: string;
      usage: z.infer<typeof ReportModelUsageSchema>;
      cost_nano_usd: number;
      provider_response_id: string;
      elapsed_ms: number;
    }
  | {
      state: "parsed";
      json: unknown;
      usage: z.infer<typeof ReportModelUsageSchema>;
      cost_nano_usd: number;
      provider_response_id: string;
      elapsed_ms: number;
    };

export async function preflightGeminiInputTokens(
  post: GeminiModelTransport,
  counterBody: string
): Promise<{ counted_tokens: number; estimated_tokens: number }> {
  const response = await post(ACTIVE_REPORT_MODEL_ID, "countTokens", counterBody, 15_000);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`report_preflight_http_${response.status}`);
  }
  const counted = geminiCountTokensSchema.parse(await boundedJson(response, 8192)).totalTokens;
  return {
    counted_tokens: counted,
    estimated_tokens: counted + GEMINI_PREFLIGHT_INPUT_OVERHEAD_TOKENS
  };
}

/** Shared single-attempt Gemini JSON execution: enforces fixed model/tier,
 * usage consistency, cost ceiling, refusal/truncation classification, and JSON parse. */
export async function executeGeminiJsonAttempt(
  post: GeminiModelTransport,
  input: {
    profile: ReportAttemptProfile;
    body: string;
    maximum_nano_usd: number;
  }
): Promise<GeminiJsonAttemptResult> {
  const started = Date.now();
  const uncertain = (reason: string): GeminiJsonAttemptResult => ({
    state: "uncertain",
    reason,
    maximum_nano_usd: input.maximum_nano_usd,
    elapsed_ms: Date.now() - started
  });
  let envelope: GeminiGenerateResponse;
  try {
    const response = await post(ACTIVE_REPORT_MODEL_ID, "generateContent", input.body, 55_000);
    if (!response.ok) {
      await response.body?.cancel();
      return uncertain(`report_provider_http_${response.status}`);
    }
    const parsed = geminiResponseSchema.safeParse(await boundedJson(response, 256 * 1024));
    if (!parsed.success) return uncertain("report_usage_unavailable");
    envelope = parsed.data;
  } catch {
    return uncertain("report_provider_outcome_unknown");
  }
  const normalized = normalizeGeminiUsage(envelope.usageMetadata);
  if (normalized === null) return uncertain("report_usage_unavailable");
  const { usage, serviceTier } = normalized;
  if (
    !matchesGeminiModelVersion(input.profile.model, envelope.modelVersion) ||
    !isStandardGeminiServiceTier(serviceTier) ||
    usage.input_tokens > input.profile.max_input_tokens ||
    usage.output_tokens > input.profile.max_output_tokens
  )
    return uncertain("report_unexpected_billing_profile");
  const cost = actualReportAttemptCost({
    model: input.profile.model,
    regional_processing: input.profile.regional_processing,
    usage
  });
  if (cost > input.maximum_nano_usd) return uncertain("report_usage_out_of_bounds");
  const settled = {
    usage,
    cost_nano_usd: cost,
    provider_response_id: geminiProviderResponseId(envelope.responseId),
    elapsed_ms: Date.now() - started
  };
  const extracted = extractGeminiResponseText(envelope);
  if (!extracted.ok) return { ...settled, state: "rejected", reason: extracted.reason };
  try {
    return { ...settled, state: "parsed", json: JSON.parse(extracted.text) as unknown };
  } catch {
    return { ...settled, state: "rejected", reason: "report_invalid_json" };
  }
}

/** Shared fixed-origin bounded Gemini transport. Each product owns its own durable
 * admission, immutable receipts, validation and independent budget. */
export function createGeminiModelTransport(input: {
  apiKey: string;
  fetch?: typeof globalThis.fetch;
}): GeminiModelTransport {
  const apiKey = input.apiKey.trim();
  if (!GEMINI_API_KEY_PATTERN.test(apiKey)) throw new Error("report_invalid_api_key");
  const fetch = input.fetch ?? nodeFetch;
  async function post(
    model: typeof ACTIVE_REPORT_MODEL_ID,
    action: "countTokens" | "generateContent",
    body: string,
    timeout: number
  ): Promise<Response> {
    return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${action}`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
      body,
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(timeout)
    });
  }
  return post;
}
