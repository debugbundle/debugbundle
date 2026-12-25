import { z } from "zod";

// ---------------------------------------------------------------------------
// Noise Shield Configuration & Schemas
// ---------------------------------------------------------------------------

export const NOISE_SHIELD_KEYS = [
  "filter_bots_and_crawlers",
  "filter_browser_extensions",
  "filter_opaque_script_errors",
  "filter_browser_quirks_and_legacy",
  "smart_resource_filtering",
  "demote_rate_limit_429",
  "threshold_transient_network_and_chunks"
] as const;

export const NoiseShieldKeySchema = z.enum(NOISE_SHIELD_KEYS);
export type NoiseShieldKey = z.infer<typeof NoiseShieldKeySchema>;

export const NoiseShieldOutcomeValues = ["dropped", "demoted", "thresholded"] as const;
export const NoiseShieldOutcomeSchema = z.enum(NoiseShieldOutcomeValues);
export type NoiseShieldOutcome = z.infer<typeof NoiseShieldOutcomeSchema>;

export interface NoiseShieldSettings {
  filter_bots_and_crawlers: boolean;
  filter_browser_extensions: boolean;
  filter_opaque_script_errors: boolean;
  filter_browser_quirks_and_legacy: boolean;
  smart_resource_filtering: boolean;
  demote_rate_limit_429: boolean;
  threshold_transient_network_and_chunks: boolean;
}

export const NoiseShieldSettingsSchema = z.object({
  filter_bots_and_crawlers: z.boolean(),
  filter_browser_extensions: z.boolean(),
  filter_opaque_script_errors: z.boolean(),
  filter_browser_quirks_and_legacy: z.boolean(),
  smart_resource_filtering: z.boolean(),
  demote_rate_limit_429: z.boolean(),
  threshold_transient_network_and_chunks: z.boolean().default(true)
});

export const DEFAULT_NOISE_SHIELD: NoiseShieldSettings = {
  filter_bots_and_crawlers: true,
  filter_browser_extensions: true,
  filter_opaque_script_errors: true,
  filter_browser_quirks_and_legacy: true,
  smart_resource_filtering: true,
  demote_rate_limit_429: true,
  threshold_transient_network_and_chunks: true
};

/**
 * Browser-safe subset of Noise Shield published via `/v1/sdk/config` and relays.
 * Never suppresses server 4xx/429 (Project Security retains full server visibility)
 * and automatically disables any category covered by an explicit `allow` rule.
 */
export interface ClientNoiseShieldSettings {
  filter_bots_and_crawlers: boolean;
  filter_browser_extensions: boolean;
  filter_opaque_script_errors: boolean;
  filter_browser_quirks_and_legacy: boolean;
  drop_hidden_resources: boolean;
}

export const ClientNoiseShieldSettingsSchema = z.object({
  filter_bots_and_crawlers: z.boolean(),
  filter_browser_extensions: z.boolean(),
  filter_opaque_script_errors: z.boolean(),
  filter_browser_quirks_and_legacy: z.boolean(),
  drop_hidden_resources: z.boolean()
});

export interface NoiseShieldOverrides {
  filter_bots_and_crawlers?: boolean | null | undefined;
  filter_browser_extensions?: boolean | null | undefined;
  filter_opaque_script_errors?: boolean | null | undefined;
  filter_browser_quirks_and_legacy?: boolean | null | undefined;
  smart_resource_filtering?: boolean | null | undefined;
  demote_rate_limit_429?: boolean | null | undefined;
  threshold_transient_network_and_chunks?: boolean | null | undefined;
}

export const NoiseShieldOverridesSchema = z
  .object({
    filter_bots_and_crawlers: z.boolean().nullable().optional(),
    filter_browser_extensions: z.boolean().nullable().optional(),
    filter_opaque_script_errors: z.boolean().nullable().optional(),
    filter_browser_quirks_and_legacy: z.boolean().nullable().optional(),
    smart_resource_filtering: z.boolean().nullable().optional(),
    demote_rate_limit_429: z.boolean().nullable().optional(),
    threshold_transient_network_and_chunks: z.boolean().nullable().optional()
  })
  .strict();

export const NoiseShieldStatItemSchema = z.object({
  shield_key: NoiseShieldKeySchema,
  outcome: NoiseShieldOutcomeSchema,
  event_count: z.number().int().nonnegative(),
  last_sample_title: z.string().nullable(),
  last_matched_at: z.string().datetime().nullable()
});

export type NoiseShieldStatItem = z.infer<typeof NoiseShieldStatItemSchema>;

export const NoiseShieldStatsSummarySchema = z.object({
  window_days: z.number().int().positive(),
  total_filtered: z.number().int().nonnegative(),
  dropped_count: z.number().int().nonnegative(),
  demoted_count: z.number().int().nonnegative(),
  thresholded_count: z.number().int().nonnegative(),
  by_shield: z.array(NoiseShieldStatItemSchema)
});

export type NoiseShieldStatsSummary = z.infer<typeof NoiseShieldStatsSummarySchema>;

export function normalizeNoiseShieldOverrides(
  overrides: NoiseShieldOverrides | null | undefined
): NoiseShieldOverrides | null {
  if (overrides === null || overrides === undefined) {
    return null;
  }

  const normalized: NoiseShieldOverrides = {};
  for (const key of NOISE_SHIELD_KEYS) {
    const value = overrides[key];
    if (typeof value === "boolean") {
      normalized[key] = value;
    }
  }

  return Object.keys(normalized).length === 0 ? null : normalized;
}

export function mergeNoiseShieldOverrides(
  existing: NoiseShieldOverrides | null | undefined,
  patch: NoiseShieldOverrides | null | undefined
): NoiseShieldOverrides | null {
  if (patch === null) {
    return null;
  }
  if (patch === undefined) {
    return normalizeNoiseShieldOverrides(existing);
  }

  const merged: NoiseShieldOverrides = { ...(existing ?? {}) };
  for (const key of NOISE_SHIELD_KEYS) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) {
      const value = patch[key];
      if (value === null || value === undefined) {
        delete merged[key];
      } else {
        merged[key] = value;
      }
    }
  }

  return normalizeNoiseShieldOverrides(merged);
}

export function resolveNoiseShield(
  overrides: NoiseShieldOverrides | null | undefined
): NoiseShieldSettings {
  return {
    filter_bots_and_crawlers:
      overrides?.filter_bots_and_crawlers ?? DEFAULT_NOISE_SHIELD.filter_bots_and_crawlers,
    filter_browser_extensions:
      overrides?.filter_browser_extensions ?? DEFAULT_NOISE_SHIELD.filter_browser_extensions,
    filter_opaque_script_errors:
      overrides?.filter_opaque_script_errors ?? DEFAULT_NOISE_SHIELD.filter_opaque_script_errors,
    filter_browser_quirks_and_legacy:
      overrides?.filter_browser_quirks_and_legacy ??
      DEFAULT_NOISE_SHIELD.filter_browser_quirks_and_legacy,
    smart_resource_filtering:
      overrides?.smart_resource_filtering ?? DEFAULT_NOISE_SHIELD.smart_resource_filtering,
    demote_rate_limit_429:
      overrides?.demote_rate_limit_429 ?? DEFAULT_NOISE_SHIELD.demote_rate_limit_429,
    threshold_transient_network_and_chunks:
      overrides?.threshold_transient_network_and_chunks ??
      DEFAULT_NOISE_SHIELD.threshold_transient_network_and_chunks
  };
}
