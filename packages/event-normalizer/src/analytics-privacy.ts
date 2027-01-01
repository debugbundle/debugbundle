import { sanitizeTelemetry } from "../../redaction/src/index.js";
import {
  AnalyticsEventEnvelopeSchema,
  type AnalyticsEventEnvelope
} from "../../shared-types/src/index.js";
import { sanitizeUnicodeValue } from "./unicode-safety.js";

/** Preserve validated aggregation identities only when their scalar values need no masking. */
export function protectAnalyticsEvent(
  event: AnalyticsEventEnvelope
): AnalyticsEventEnvelope | null {
  const cleanEvent = sanitizeUnicodeValue(event);
  for (const value of Object.values(cleanEvent.correlation)) {
    if (typeof value !== "string") continue;
    const checked = sanitizeTelemetry(value);
    if (!checked.ok || checked.value !== value) return null;
  }
  const protectedEvent = sanitizeTelemetry(cleanEvent);
  if (
    !protectedEvent.ok ||
    protectedEvent.value === null ||
    Array.isArray(protectedEvent.value) ||
    typeof protectedEvent.value !== "object"
  )
    return null;
  const validated = AnalyticsEventEnvelopeSchema.safeParse({
    ...protectedEvent.value,
    correlation: cleanEvent.correlation
  });
  return validated.success ? validated.data : null;
}
