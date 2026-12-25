/**
 * Zero-dependency browser entrypoint for `@debugbundle/sdk-browser`.
 * Imports NO runtime `zod` schemas so browser bundles stay small and tree-shakeable.
 */

export { truncateUtf8, withinUtf8Budget } from "./evidence-bounds.js";
export { DiagnosticCaptureBudget } from "./diagnostic-capture-budget.js";
export {
  browserResourceLocation,
  describeBrowserResource,
  describeBrowserResourceInterruption,
  type BrowserResource,
  type BrowserResourceInterruptionEvidence
} from "./browser-resource.js";
export { identifyBrowserResourceProvider } from "./browser-resource-providers.js";

export const EVENT_INGESTION_MAX_BODY_BYTES = 256 * 1024;
export const EVENT_ENVELOPE_MAX_WIRE_BYTES = EVENT_INGESTION_MAX_BODY_BYTES - 13;

export const EXCEPTION_EVIDENCE_LIMITS = {
  max_nodes: 8,
  max_depth: 4,
  max_frames_per_node: 32,
  max_stack_bytes: 16 * 1024,
  max_message_bytes: 4 * 1024,
  max_total_bytes: 32 * 1024
} as const;

export const CLIENT_NOISE_SHIELD_DEFAULTS = {
  filter_bots_and_crawlers: true,
  filter_browser_extensions: true,
  filter_opaque_script_errors: true,
  filter_browser_quirks_and_legacy: true,
  drop_hidden_resources: true
} as const;

export interface ClientNoiseShieldSettings {
  filter_bots_and_crawlers: boolean;
  filter_browser_extensions: boolean;
  filter_opaque_script_errors: boolean;
  filter_browser_quirks_and_legacy: boolean;
  drop_hidden_resources: boolean;
}

export type { EventEnvelope } from "./event-envelope.js";
export type {
  CapturePreset,
  CaptureLogs,
  CaptureRequestEvents,
  CaptureBreadcrumbs,
  CaptureProbeEvents,
  ImmediateClientErrorPathRule,
  ResolvedCapturePolicy
} from "./capture-policy.js";
export type { CaptureRule } from "./capture-rule-schemas.js";
export type { EvidenceCapabilities } from "./evidence-capabilities.js";
export type { EvidenceFrame, ExceptionEvidenceV1 } from "./exception-evidence.js";
export type { NoiseShieldKey, NoiseShieldSettings } from "./noise-shield-schemas.js";
