import {
  parseAlertOccurrenceContext,
  type AlertOccurrenceContext,
  type EventEnvelope
} from "../../shared-types/src/index.js";

/**
 * Extract optional verified occurrence metadata for immediate alerts.
 * Uses only structured fields (never raw paths, query strings, or user-agent parsing).
 */
export function extractVerifiedOccurrenceContext(input: {
  event: EventEnvelope;
  route_template: string | null;
  http_method?: string | null;
}): AlertOccurrenceContext | undefined {
  const { event } = input;

  if (event.event_type === "frontend_exception") {
    return parseAlertOccurrenceContext({
      route: input.route_template,
      browser: event.payload.browser?.name,
      os: event.payload.device?.os?.name,
      device_type: event.payload.device?.device_type
    });
  }

  if (event.event_type === "backend_exception") {
    const method = input.http_method?.trim().toUpperCase() ?? "";
    const route = method.length > 0 && method !== "UNKNOWN" ? input.route_template : undefined;
    return parseAlertOccurrenceContext({ route });
  }

  if (event.event_type === "request_event" && "device" in event.payload) {
    return parseAlertOccurrenceContext({
      os: event.payload.device.os.name,
      device_type: event.payload.device.device_type
    });
  }

  if (event.event_type === "log_event" && "device" in event.payload) {
    return parseAlertOccurrenceContext({
      os: event.payload.device.os.name,
      device_type: event.payload.device.device_type
    });
  }

  return undefined;
}
