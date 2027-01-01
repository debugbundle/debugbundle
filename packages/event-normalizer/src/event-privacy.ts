import { sanitizeBrowserStackUrls } from "../../redaction/src/browser-stack.js";
import { sanitizeTelemetry } from "../../redaction/src/index.js";
import type { EventEnvelope } from "../../shared-types/src/index.js";
import { validateEvent } from "./index.js";
import { sanitizeExceptionEvidenceUrls, withoutAddedEvidence } from "./evidence-privacy.js";
import { sanitizeUnicodeValue } from "./unicode-safety.js";

/** Preserve protocol identities only when their scalar values pass the mandatory policy. */
export function sanitizeEvent(event: EventEnvelope): EventEnvelope {
  const cleanEvent = sanitizeUnicodeValue(event);
  const fallback = (): EventEnvelope => {
    const reduced = withoutAddedEvidence(cleanEvent, true);
    if (reduced === null) throw new Error("unsafe_event");
    try {
      return sanitizeEvent(reduced);
    } catch {
      // Even the small limitation marker must yield to an admissible original.
      return sanitizeEvent(withoutAddedEvidence(cleanEvent, false)!);
    }
  };
  for (const value of [
    cleanEvent.schema_version,
    cleanEvent.sdk_name,
    cleanEvent.sdk_version,
    ...Object.values(cleanEvent.correlation ?? {})
  ]) {
    if (typeof value !== "string") continue;
    const checked = sanitizeTelemetry(value);
    if (!checked.ok || checked.value !== value) throw new Error("unsafe_event");
  }
  const candidate =
    cleanEvent.event_type === "frontend_exception" || cleanEvent.event_type === "backend_exception"
      ? {
          ...cleanEvent,
          payload: {
            ...cleanEvent.payload,
            stack:
              cleanEvent.event_type === "frontend_exception"
                ? sanitizeBrowserStackUrls(cleanEvent.payload.stack)
                : cleanEvent.payload.stack,
            ...(cleanEvent.payload.exception_evidence === undefined
              ? {}
              : {
                  exception_evidence: sanitizeExceptionEvidenceUrls(
                    cleanEvent.payload.exception_evidence
                  )
                })
          }
        }
      : cleanEvent;
  const sanitized = sanitizeTelemetry({
    payload: candidate.payload,
    context: candidate.context ?? {},
    service: candidate.service
  });
  if (
    !sanitized.ok ||
    sanitized.value === null ||
    Array.isArray(sanitized.value) ||
    typeof sanitized.value !== "object"
  ) {
    return fallback();
  }
  const reparsed = validateEvent({
    ...candidate,
    payload: sanitized.value["payload"],
    service: sanitized.value["service"],
    ...(candidate.context === undefined ? {} : { context: sanitized.value["context"] })
  });
  if (!reparsed.success) return fallback();
  const safeEvent = { ...reparsed.data };
  delete safeEvent.project_token;
  return safeEvent;
}
