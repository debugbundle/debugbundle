import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

import type {
  AnalyticsEventEnvelope,
  AnalyticsJourneySampleArtifact,
  AnalyticsJourneySampleEvent,
  AnalyticsSettings
} from "../../../packages/shared-types/src/index.js";
import {
  AnalyticsJourneySampleArtifactSchema,
  getTierCapabilities,
  isSelfHostMode
} from "../../../packages/shared-types/src/index.js";
import {
  buildAnalyticsJourneyObjectKey,
  hashAnalyticsSessionSubject,
  type AnalyticsJourneySampleRecord,
  type AnalyticsUsageStore,
  type AnalyticsJourneySampleStore,
  type AnalyticsSettingsStore,
  type BillingStore,
  type ObjectStoreClient,
  type ObjectStoreReader
} from "../../../packages/storage/src/index.js";

const MAX_JOURNEY_EVENTS = 100;
const EDGE_EVENT_COUNT = 50;

export interface AnalyticsJourneySampleCaptureDependencies {
  analyticsSettingsStore: Pick<AnalyticsSettingsStore, "getAnalyticsSettingsByProjectId">;
  analyticsJourneySampleStore: Pick<
    AnalyticsJourneySampleStore,
    | "reserveAnalyticsJourneySample"
    | "recordAnalyticsJourneySample"
    | "deleteAnalyticsJourneySampleForProject"
  >;
  analyticsUsageStore?:
    | Pick<
        AnalyticsUsageStore,
        "claimAnalyticsUsageForOrganization" | "claimCurrentAnalyticsUsage" | "releaseAnalyticsUsageForOrganization"
      >
    | undefined;
  billingStore?: Pick<BillingStore, "getBillingSummaryForOrganization"> | undefined;
  resolveOrganizationIdForProject?: ((projectId: string) => Promise<string | null>) | undefined;
  acquireLease(key: string, ttlSeconds: number): Promise<boolean>;
  releaseLease(key: string): Promise<void>;
  objectStore: Pick<ObjectStoreReader, "getObject"> &
    Pick<ObjectStoreClient, "putObject" | "deleteObject">;
}

export async function maybeCaptureAnalyticsJourneySample(input: {
  project_id: string;
  event: AnalyticsEventEnvelope;
  dependencies: AnalyticsJourneySampleCaptureDependencies | undefined;
}): Promise<{ captured: boolean; reason?: string }> {
  if (input.dependencies === undefined) {
    return { captured: false, reason: "journey_sample_capture_unavailable" };
  }

  const settings = await input.dependencies.analyticsSettingsStore.getAnalyticsSettingsByProjectId(
    input.project_id
  );
  if (settings === null || !settings.enabled) {
    return { captured: false, reason: "analytics_disabled" };
  }
  if (settings.journey_sample_rate <= 0) {
    return { captured: false, reason: "journey_sample_rate_zero" };
  }

  const sampleId = buildAnalyticsJourneySampleId(input.project_id, input.event);
  if (stableUnitFloat(`${input.project_id}:${sampleId}`) >= settings.journey_sample_rate) {
    return { captured: false, reason: "journey_sample_sampled_out" };
  }

  const leaseKey = `leases:analytics-journey:${input.project_id}:${sampleId}`;
  const leaseAcquired = await input.dependencies.acquireLease(leaseKey, 30);
  if (!leaseAcquired) {
    return { captured: false, reason: "journey_sample_update_in_progress" };
  }

  try {
    const objectKey = buildAnalyticsJourneyObjectKey(input.project_id, sampleId);
    const eventSample = toJourneySampleEvent(input.event);
    const existing = await readExistingArtifact(input.dependencies.objectStore, objectKey);
    const artifact = mergeJourneySampleArtifact({
      existing,
      project_id: input.project_id,
      sample_id: sampleId,
      event: input.event,
      eventSample
    });
    const sampleRecord = toJourneySampleRecord({
      project_id: input.project_id,
      event: input.event,
      artifact,
      objectKey,
      settings
    });
    const reservation =
      await input.dependencies.analyticsJourneySampleStore.reserveAnalyticsJourneySample(
        sampleRecord
      );
    const quotaClaim =
      reservation !== "exists"
        ? await claimRetainedJourneySampleQuota({
            project_id: input.project_id,
            sample_id: sampleId,
            dependencies: input.dependencies
          })
        : { allowed: true as const };
    if (!quotaClaim.allowed) {
      await input.dependencies.analyticsJourneySampleStore.deleteAnalyticsJourneySampleForProject({
        project_id: input.project_id,
        sample_id: sampleId
      });
      return { captured: false, reason: "journey_sample_quota_exceeded" };
    }

    const body = gzipSync(Buffer.from(JSON.stringify(artifact), "utf8"));
    try {
      await input.dependencies.objectStore.putObject({
        key: objectKey,
        body,
        contentType: "application/json",
        contentEncoding: "gzip",
        timeoutMs: 20_000
      });
    } catch (error) {
      if (reservation === "exists") throw error;
      let written: Buffer;
      try {
        written = await input.dependencies.objectStore.getObject({
          key: objectKey,
          maxBytes: body.byteLength + 4096,
          timeoutMs: 5000
        });
      } catch (readError) {
        if (isObjectNotFoundError(readError)) {
          await releaseRetainedJourneySampleQuotaBestEffort({
            dependencies: input.dependencies,
            release: quotaClaim.release
          });
          await input.dependencies.analyticsJourneySampleStore
            .deleteAnalyticsJourneySampleForProject({
              project_id: input.project_id,
              sample_id: sampleId
            })
            .catch(() => undefined);
          await input.dependencies.objectStore
            .deleteObject?.({ key: objectKey })
            .catch(() => undefined);
        }
        throw error;
      }
      // A lost write acknowledgement can still leave the exact durable sample.
      if (!written.equals(body)) throw error;
    }
    await input.dependencies.analyticsJourneySampleStore.recordAnalyticsJourneySample(sampleRecord);

    return { captured: true };
  } finally {
    if (leaseAcquired) {
      await input.dependencies.releaseLease(leaseKey).catch(() => undefined);
    }
  }
}

function toJourneySampleRecord(input: {
  project_id: string;
  event: AnalyticsEventEnvelope;
  artifact: AnalyticsJourneySampleArtifact;
  objectKey: string;
  settings: Pick<AnalyticsSettings, "sample_retention_days">;
}): AnalyticsJourneySampleRecord {
  return {
    sample_id: input.artifact.sample_id,
    project_id: input.project_id,
    service: input.event.service.name,
    environment: input.event.service.environment,
    session_id_hash: hashAnalyticsIdentifier(input.event.correlation.session_id),
    correlation_session_hash: hashAnalyticsSessionSubject(
      input.project_id,
      input.event.correlation.session_id
    ),
    visitor_id_hash: input.event.correlation.visitor_id_hash,
    analysis_tags: input.artifact.analysis_tags,
    first_seen_at: input.artifact.first_seen_at,
    last_seen_at: input.artifact.last_seen_at,
    dimensions_summary: input.artifact.dimensions_summary,
    has_artifact: true,
    object_key: input.objectKey,
    expires_at: addDays(input.event.occurred_at, input.settings.sample_retention_days),
    created_at: input.event.occurred_at
  };
}

type RetainedJourneySampleQuotaRelease = {
  organization_id: string;
  period_starts_at: string;
  analytics_events: number;
  analytics_sessions: number;
  analytics_journey_samples: number;
  analytics_bundle_generations: number;
  claim_keys?: string[];
};

type RetainedJourneySampleQuotaClaim =
  | { allowed: true; release?: RetainedJourneySampleQuotaRelease }
  | { allowed: false };

async function claimRetainedJourneySampleQuota(input: {
  project_id: string;
  sample_id: string;
  dependencies: AnalyticsJourneySampleCaptureDependencies;
}): Promise<RetainedJourneySampleQuotaClaim> {
  if (
    isSelfHostMode() ||
    input.dependencies.analyticsUsageStore === undefined ||
    input.dependencies.resolveOrganizationIdForProject === undefined
  ) {
    return { allowed: true };
  }

  const organizationId = await input.dependencies.resolveOrganizationIdForProject(input.project_id);
  if (organizationId === null) {
    return { allowed: true };
  }

  const claimKey = `journey:${input.sample_id}`;
  const current = await input.dependencies.analyticsUsageStore.claimCurrentAnalyticsUsage?.({
    organization_id: organizationId,
    claims: [{ claim_key: claimKey, metric: "analytics_journey_samples" }]
  });
  if (current !== undefined) {
    return current.claim.allowed ? {
      allowed: true,
      release: {
        organization_id: organizationId,
        period_starts_at: current.window.starts_at,
        analytics_events: 0,
        analytics_sessions: 0,
        analytics_journey_samples: 1,
        analytics_bundle_generations: 0,
        claim_keys: [claimKey]
      }
    } : { allowed: false };
  }
  if (input.dependencies.billingStore === undefined) return { allowed: true };
  const billingSummary = await input.dependencies.billingStore.getBillingSummaryForOrganization({
    organization_id: organizationId,
    now: new Date().toISOString()
  });
  if (billingSummary === null) {
    return { allowed: true };
  }

  const release: RetainedJourneySampleQuotaRelease = {
    organization_id: organizationId,
    period_starts_at: billingSummary.usage_window.starts_at,
    analytics_events: 0,
    analytics_sessions: 0,
    analytics_journey_samples: 1,
    analytics_bundle_generations: 0
  };
  const capacityUnits = Math.max(1, billingSummary.capacity_units.total);
  const caps = getTierCapabilities(billingSummary.plan);
  const claim = await input.dependencies.analyticsUsageStore.claimAnalyticsUsageForOrganization({
    ...release,
    claims: [{ claim_key: claimKey, metric: "analytics_journey_samples" }],
    limits: {
      monthly_analytics_events: caps.monthly_analytics_events * capacityUnits,
      monthly_analytics_sessions: caps.monthly_analytics_sessions * capacityUnits,
      monthly_analytics_journey_samples: caps.monthly_analytics_journey_samples * capacityUnits,
      monthly_analytics_bundle_generations:
        caps.monthly_analytics_bundle_generations * capacityUnits
    }
  });

  return claim.allowed
    ? {
        allowed: true,
        release: {
          ...release,
          ...(claim.claimed_keys === undefined
            ? {}
            : { claim_keys: [claimKey] })
        }
      }
    : { allowed: false };
}

async function releaseRetainedJourneySampleQuotaBestEffort(input: {
  dependencies: AnalyticsJourneySampleCaptureDependencies;
  release: RetainedJourneySampleQuotaRelease | undefined;
}): Promise<void> {
  if (input.release === undefined || input.dependencies.analyticsUsageStore === undefined) {
    return;
  }

  await input.dependencies.analyticsUsageStore
    .releaseAnalyticsUsageForOrganization(input.release)
    .catch(() => undefined);
}

export function buildAnalyticsJourneySampleId(
  projectId: string,
  event: AnalyticsEventEnvelope
): string {
  const day = getUtcDay(event.occurred_at);
  const hex = createHash("sha256")
    .update(`${projectId}\0${event.correlation.session_id}\0${day}`, "utf8")
    .digest("hex")
    .slice(0, 32)
    .split("");

  hex[12] = "5";
  const variant = Number.parseInt(hex[16]!, 16);
  hex[16] = ((variant & 0x3) | 0x8).toString(16);

  return `${hex.slice(0, 8).join("")}-${hex.slice(8, 12).join("")}-${hex.slice(12, 16).join("")}-${hex.slice(16, 20).join("")}-${hex.slice(20, 32).join("")}`;
}

function mergeJourneySampleArtifact(input: {
  existing: AnalyticsJourneySampleArtifact | null;
  project_id: string;
  sample_id: string;
  event: AnalyticsEventEnvelope;
  eventSample: AnalyticsJourneySampleEvent;
}): AnalyticsJourneySampleArtifact {
  const eventsById = new Map<string, AnalyticsJourneySampleEvent>();
  for (const event of input.existing?.events ?? []) {
    eventsById.set(event.event_id, event);
  }
  eventsById.set(input.eventSample.event_id, input.eventSample);

  const events = trimJourneyEvents([...eventsById.values()].sort(compareJourneyEvents));
  const firstSeenAt = events[0]?.occurred_at ?? input.event.occurred_at;
  const lastSeenAt = events.at(-1)?.occurred_at ?? input.event.occurred_at;
  const analysisTags = mergeTags(
    input.existing?.analysis_tags ?? [],
    buildAnalysisTags(input.event)
  );

  return {
    schema_version: "analytics_journey_sample.v1",
    sample_id: input.sample_id,
    project_id: input.project_id,
    service: input.event.service.name,
    environment: input.event.service.environment,
    session_id_hash: hashAnalyticsIdentifier(input.event.correlation.session_id),
    visitor_id_hash:
      input.event.correlation.visitor_id_hash ?? input.existing?.visitor_id_hash ?? null,
    first_seen_at: firstSeenAt,
    last_seen_at: lastSeenAt,
    analysis_tags: analysisTags,
    dimensions_summary: {
      ...(input.existing?.dimensions_summary ?? {}),
      ...buildDimensionsSummary(input.event)
    },
    events
  };
}

async function readExistingArtifact(
  objectStore: Pick<ObjectStoreReader, "getObject">,
  objectKey: string
): Promise<AnalyticsJourneySampleArtifact | null> {
  try {
    const compressed = await objectStore.getObject({ key: objectKey });
    const parsed = JSON.parse(gunzipSync(compressed).toString("utf8")) as unknown;
    const artifact = AnalyticsJourneySampleArtifactSchema.safeParse(parsed);
    if (artifact.success) {
      return artifact.data;
    }
    throw new Error("analytics_journey_sample_artifact_invalid");
  } catch (error) {
    if (isObjectNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

function toJourneySampleEvent(event: AnalyticsEventEnvelope): AnalyticsJourneySampleEvent {
  return {
    event_id: event.event_id,
    occurred_at: event.occurred_at,
    kind: event.payload.kind,
    route: event.payload.route ?? null,
    previous_route: event.payload.previous_route ?? null,
    signal: event.payload.signal ?? null,
    trace_id: event.correlation.trace_id,
    deploy_id: event.correlation.deploy_id,
    dimensions: event.payload.dimensions,
    custom_dimensions: event.payload.custom_dimensions ?? {}
  };
}

function buildAnalysisTags(event: AnalyticsEventEnvelope): string[] {
  const tags = [event.payload.kind, `auth:${event.payload.dimensions.auth_state}`];
  const routeKey = event.payload.route?.normalized_path ?? event.payload.route?.path ?? null;
  const previousRouteKey =
    event.payload.previous_route?.normalized_path ?? event.payload.previous_route?.path ?? null;
  if (routeKey !== null) {
    tags.push(`route:${routeKey}`);
  }
  if (event.payload.kind === "route_change" && previousRouteKey !== null && routeKey !== null) {
    tags.push(`transition:${previousRouteKey}->${routeKey}`);
  }
  if (event.payload.signal?.action_key != null) {
    tags.push(`action:${event.payload.signal.action_key}`);
  }
  if (event.payload.signal?.funnel_key != null) {
    tags.push(`funnel:${event.payload.signal.funnel_key}`);
  }
  if (event.payload.signal?.conversion_key != null) {
    tags.push(`conversion:${event.payload.signal.conversion_key}`);
  }
  if (event.payload.signal?.marker_key != null) {
    tags.push(`marker:${event.payload.signal.marker_key}`);
  }

  return tags.map((tag) => tag.slice(0, 120));
}

function mergeTags(existing: string[], next: string[]): string[] {
  return [...new Set([...existing, ...next])]
    .sort((left, right) => left.localeCompare(right))
    .slice(0, 50);
}

function buildDimensionsSummary(
  event: AnalyticsEventEnvelope
): AnalyticsJourneySampleArtifact["dimensions_summary"] {
  return {
    auth_state: event.payload.dimensions.auth_state,
    device_type: event.payload.dimensions.device_type,
    browser_family: event.payload.dimensions.browser_family,
    os_family: event.payload.dimensions.os_family,
    language: event.payload.dimensions.language,
    locale: event.payload.dimensions.locale,
    viewport_bucket: event.payload.dimensions.viewport_bucket,
    referrer_domain: event.payload.dimensions.referrer_domain,
    utm_source: event.payload.dimensions.utm_source,
    utm_medium: event.payload.dimensions.utm_medium,
    utm_campaign: event.payload.dimensions.utm_campaign,
    country_code: event.payload.dimensions.country_code,
    region_code: event.payload.dimensions.region_code,
    custom_dimensions: event.payload.custom_dimensions ?? {}
  };
}

function trimJourneyEvents(events: AnalyticsJourneySampleEvent[]): AnalyticsJourneySampleEvent[] {
  if (events.length <= MAX_JOURNEY_EVENTS) {
    return events;
  }

  return [...events.slice(0, EDGE_EVENT_COUNT), ...events.slice(events.length - EDGE_EVENT_COUNT)];
}

function compareJourneyEvents(
  left: AnalyticsJourneySampleEvent,
  right: AnalyticsJourneySampleEvent
): number {
  const timestampCompare = left.occurred_at.localeCompare(right.occurred_at);
  return timestampCompare === 0 ? left.event_id.localeCompare(right.event_id) : timestampCompare;
}

function hashAnalyticsIdentifier(value: string): string {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

function stableUnitFloat(seed: string): number {
  const hex = createHash("sha256").update(seed, "utf8").digest("hex").slice(0, 13);
  return Number.parseInt(hex, 16) / 0x10_0000_0000_0000;
}

function getUtcDay(occurredAt: string): string {
  return occurredAt.slice(0, 10);
}

function addDays(isoTimestamp: string, days: AnalyticsSettings["sample_retention_days"]): string {
  const date = new Date(isoTimestamp);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

function isObjectNotFoundError(error: unknown): boolean {
  return error instanceof Error && error.message.includes("s3_object_not_found");
}
