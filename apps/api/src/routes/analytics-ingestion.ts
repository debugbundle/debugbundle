import {
  AnalyticsEventEnvelopeSchema,
  getTierCapabilities,
  isAutomatedAnalyticsHeaders,
  type AnalyticsEventEnvelope,
  type AnalyticsSettings
} from "../../../../packages/shared-types/src/index.js";
import { protectAnalyticsEvent } from "../../../../packages/event-normalizer/src/index.js";
import type { ApiDependencies } from "../api-types.js";

const INVALID_COUNTRY_SENTINELS = new Set(["XX", "T1", "A1", "A2", "O1", "ZZ"]);
const EDGE_COUNTRY_HEADERS = [
  "cloudfront-viewer-country",
  "cf-ipcountry",
  "x-vercel-ip-country",
  "fly-client-country"
] as const;

function normalizeCountryCode(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized) || INVALID_COUNTRY_SENTINELS.has(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Extract an ISO 3166-1 alpha-2 country code from trusted edge CDN headers.
 * Must only be called when the immediate proxy peer is explicitly trusted.
 */
export function extractTrustedEdgeCountryCode(
  headers: Record<string, string | string[] | undefined>
): string | null {
  for (const headerName of EDGE_COUNTRY_HEADERS) {
    const raw = headers[headerName];
    const candidate = Array.isArray(raw) ? raw[0] : raw;
    const country = normalizeCountryCode(candidate);
    if (country !== null) {
      return country;
    }
  }
  return null;
}

function applyAnalyticsCountryCode(
  event: AnalyticsEventEnvelope,
  edgeCountryCode: string | null | undefined
): AnalyticsEventEnvelope {
  const authoritative = normalizeCountryCode(edgeCountryCode);
  const resolved = authoritative ?? normalizeCountryCode(event.payload.dimensions.country_code);
  if (resolved === event.payload.dimensions.country_code) {
    return event;
  }
  return {
    ...event,
    payload: {
      ...event.payload,
      dimensions: {
        ...event.payload.dimensions,
        country_code: resolved
      }
    }
  };
}

export type ValidAnalyticsEvent = { index: number; event: AnalyticsEventEnvelope };

export function isAnalyticsEventCandidate(candidate: unknown): boolean {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    (candidate as Record<string, unknown>)["event_type"] === "analytics_event"
  );
}

export function parseAnalyticsEventCandidate(input: {
  candidate: unknown;
  index: number;
  projectId: string;
}):
  | { event: ValidAnalyticsEvent; error?: never }
  | { event?: never; error: { index: number; reason: string } } {
  const validation = AnalyticsEventEnvelopeSchema.safeParse(input.candidate);
  if (!validation.success) {
    const invalidDimension = validation.error.issues.some((issue) =>
      issue.path.map((segment) => String(segment)).includes("custom_dimensions")
    );

    return {
      error: {
        index: input.index,
        reason: invalidDimension ? "analytics_invalid_dimension" : "analytics_invalid_event"
      }
    };
  }

  return {
    event: {
      index: input.index,
      event: omitAnalyticsProjectToken(validation.data, input.projectId)
    }
  };
}

export async function selectAcceptedAnalyticsEvents(input: {
  dependencies: ApiDependencies;
  events: ValidAnalyticsEvent[];
  organizationId: string | undefined;
  organizationPlan: string | undefined;
  projectId: string;
  analyticsAvailable: boolean;
  userAgent?: string | undefined;
  secChUa?: string | undefined;
  purpose?: string | undefined;
  secPurpose?: string | undefined;
  edgeCountryCode?: string | null | undefined;
}): Promise<{
  acceptedEvents: ValidAnalyticsEvent[];
  errors: Array<{ index: number; reason: string }>;
}> {
  if (input.events.length === 0) {
    return { acceptedEvents: [], errors: [] };
  }

  // Known web crawlers, headless browsers (including Sec-CH-UA HeadlessChrome), and
  // speculative prefetch/prerender requests should not distort visitor/session rollups.
  // Server-relay HTTP clients (Node/Go/Python/etc.) classify as non-bot.
  if (
    isAutomatedAnalyticsHeaders({
      userAgent: input.userAgent,
      secChUa: input.secChUa,
      purpose: input.purpose,
      secPurpose: input.secPurpose
    })
  ) {
    return {
      acceptedEvents: [],
      errors: input.events.map(({ index }) => ({ index, reason: "analytics_bot_filtered" }))
    };
  }

  const analyticsSettings =
    input.dependencies.analyticsSettingsManagement === undefined
      ? null
      : await input.dependencies.analyticsSettingsManagement.getAnalyticsSettingsForProject({
          organization_id: input.organizationId ?? "",
          project_id: input.projectId
        });
  const analyticsPersistenceAvailable =
    input.dependencies.ingestionPersistence.persistAnalyticsAndEnqueue !== undefined;

  if (
    analyticsSettings === null ||
    !analyticsSettings.enabled ||
    !input.analyticsAvailable ||
    !analyticsPersistenceAvailable
  ) {
    return {
      acceptedEvents: [],
      errors: input.events.map(({ index }) => ({ index, reason: "analytics_disabled" }))
    };
  }

  const acceptedEvents: ValidAnalyticsEvent[] = [];
  const errors: Array<{ index: number; reason: string }> = [];
  for (const entry of input.events) {
    const settingsRejection = getAnalyticsSettingsRejection(entry.event, analyticsSettings);
    if (settingsRejection !== "ok") {
      errors.push({ index: entry.index, reason: settingsRejection });
      continue;
    }
    const dimensionValidation = validateAnalyticsCustomDimensions({
      event: entry.event,
      settings: analyticsSettings,
      organizationPlan: input.organizationPlan
    });
    if (dimensionValidation !== "ok") {
      errors.push({ index: entry.index, reason: dimensionValidation });
      continue;
    }

    const protectedEvent = protectAnalyticsEvent(
      applyAnalyticsCountryCode(
        enforceAnalyticsPrivacy(entry.event, analyticsSettings),
        input.edgeCountryCode
      )
    );
    if (protectedEvent === null) {
      errors.push({ index: entry.index, reason: "analytics_privacy_unavailable" });
      continue;
    }
    acceptedEvents.push({ ...entry, event: protectedEvent });
  }

  return { acceptedEvents, errors };
}

function omitAnalyticsProjectToken(
  event: AnalyticsEventEnvelope,
  projectId: string
): AnalyticsEventEnvelope {
  const sanitized = { ...event, project_id: projectId };
  delete sanitized.project_token;
  return sanitized;
}

function getAnalyticsSettingsRejection(
  event: AnalyticsEventEnvelope,
  settings: AnalyticsSettings
): "ok" | "analytics_consent_required" | "analytics_capture_disabled" {
  if (settings.consent_required && !event.payload.privacy.consent_granted) {
    return "analytics_consent_required";
  }

  const captureEnabled =
    event.payload.kind === "page_view"
      ? settings.capture_page_views
      : event.payload.kind === "route_change"
        ? settings.capture_route_changes
        : event.payload.kind === "action"
          ? settings.capture_actions
          : event.payload.kind === "journey_marker"
            ? settings.capture_friction_signals
            : true;
  return captureEnabled ? "ok" : "analytics_capture_disabled";
}

function enforceAnalyticsPrivacy(
  event: AnalyticsEventEnvelope,
  settings: AnalyticsSettings
): AnalyticsEventEnvelope {
  const modeOrder = { strict: 0, standard: 1, custom: 2 } as const;
  const effectiveMode =
    modeOrder[event.payload.privacy.mode] <= modeOrder[settings.privacy_mode]
      ? event.payload.privacy.mode
      : settings.privacy_mode;
  return {
    ...event,
    correlation: {
      ...event.correlation,
      ...(effectiveMode === "strict" ? { visitor_id_hash: null, user_id_hash: null } : {})
    },
    payload: {
      ...event.payload,
      privacy: {
        ...event.payload.privacy,
        mode: effectiveMode
      }
    }
  };
}

function getAnalyticsCustomDimensionKeys(event: AnalyticsEventEnvelope): string[] {
  return Object.keys(event.payload.custom_dimensions ?? {});
}

function validateAnalyticsCustomDimensions(input: {
  event: AnalyticsEventEnvelope;
  settings: AnalyticsSettings;
  organizationPlan: string | undefined;
}): "ok" | "analytics_invalid_dimension" {
  const customDimensionKeys = getAnalyticsCustomDimensionKeys(input.event);
  if (customDimensionKeys.length === 0) {
    return "ok";
  }

  const tierLimit = getTierCapabilities(input.organizationPlan).max_analytics_custom_dimensions;
  const effectiveLimit = Math.min(input.settings.max_custom_dimensions, tierLimit);
  if (effectiveLimit === 0) {
    return "analytics_invalid_dimension";
  }
  if (customDimensionKeys.length > effectiveLimit) {
    return "analytics_invalid_dimension";
  }

  const approvedDimensions = new Set(input.settings.approved_custom_dimensions);
  return customDimensionKeys.every((dimension) => approvedDimensions.has(dimension))
    ? "ok"
    : "analytics_invalid_dimension";
}
