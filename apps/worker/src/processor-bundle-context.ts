import { browserRecoveryFailureFromEvent } from "../../../packages/shared-types/src/browser-recovery.js";
import { isObjectMissing } from "../../../packages/storage/src/object-store-errors.js";
import { parseStoredEvent } from "../../../packages/event-normalizer/src/index.js";
import type { BundleBuildContext } from "../../../packages/storage/src/index.js";
import { buildRawEventObjectKey } from "../../../packages/storage/src/index.js";
import { type EventClass, type EventEnvelope } from "../../../packages/shared-types/src/index.js";
import { type BuildBundleWorkerDependencies } from "./processor-shared.js";
import {
  collectInlineProbeItems,
  mergeProbeDataItems
} from "../../../packages/bundle-engine/src/probe-data.js";
export {
  collectInlineProbeItems,
  stableStringify,
  toProbeDedupKey
} from "../../../packages/bundle-engine/src/probe-data.js";

export function parseEventEnvelopeFromRaw(rawBody: Buffer): EventEnvelope | null {
  return parseStoredEvent(rawBody);
}

export function toIsoTimestamp(value: string): string {
  return new Date(value).toISOString();
}

export type LoadedIncidentEnvelope = {
  eventId: string;
  eventType: EventEnvelope["event_type"];
  eventClass?: EventClass;
  occurredAt: string;
  envelope: EventEnvelope;
};

export type BundleProbeItem = {
  label: string;
  data: Record<string, unknown>;
  timestamp: string;
  activation_id: string | null;
};

const DEFAULT_BUNDLE_S3_CONCURRENCY = 6;

async function mapWithBoundedConcurrency<Item, Result>(
  items: readonly Item[],
  concurrency: number,
  mapper: (item: Item) => Promise<Result>
): Promise<Result[]> {
  if (items.length === 0) return [];
  const results = new Array<Result>(items.length);
  let cursor = 0;
  const lanes = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await mapper(items[index]!);
      }
    })
  );
  return results;
}

export async function loadIncidentEnvelopes(input: {
  dependencies: BuildBundleWorkerDependencies;
  incidentId: string;
  projectId: string;
}): Promise<LoadedIncidentEnvelope[]> {
  if (
    input.dependencies.incidentStore.listIncidentEventReferences === undefined ||
    input.dependencies.objectStore.getObject === undefined
  ) {
    return [];
  }

  const incidentEventRefs = await input.dependencies.incidentStore.listIncidentEventReferences({
    incident_id: input.incidentId
  });

  const loaded = await mapWithBoundedConcurrency(
    incidentEventRefs,
    DEFAULT_BUNDLE_S3_CONCURRENCY,
    async (eventRef): Promise<LoadedIncidentEnvelope | null> => {
      const key = buildRawEventObjectKey({
        projectId: input.projectId,
        occurredAt: new Date(eventRef.occurred_at),
        eventId: eventRef.event_id
      });

      try {
        const rawBody = await input.dependencies.objectStore.getObject!({ key });
        const envelope = parseEventEnvelopeFromRaw(rawBody);
        if (envelope === null) {
          return null;
        }

        return {
          eventId: eventRef.event_id,
          eventType: eventRef.event_type,
          ...(eventRef.event_class === undefined ? {} : { eventClass: eventRef.event_class }),
          occurredAt: eventRef.occurred_at,
          envelope
        };
      } catch (error) {
        // Retention may remove source objects; storage outages must retry the build.
        if (!isObjectMissing(error)) throw error;
        return null;
      }
    }
  );

  return loaded
    .filter((item): item is LoadedIncidentEnvelope => item !== null)
    .sort((left, right) => {
      if (left.occurredAt === right.occurredAt) {
        return left.eventId.localeCompare(right.eventId);
      }
      return left.occurredAt.localeCompare(right.occurredAt);
    });
}

export async function collectProbeDataItems(input: {
  dependencies: BuildBundleWorkerDependencies;
  incident: BundleBuildContext;
  incidentEnvelopes: LoadedIncidentEnvelope[];
}): Promise<BundleProbeItem[]> {
  if (
    input.dependencies.incidentStore.listProbeEventCandidatesForServiceWindow === undefined ||
    input.dependencies.objectStore.getObject === undefined
  ) {
    return [];
  }

  const incidentTraceIds = new Set<string>();
  const items: BundleProbeItem[] = [];
  for (const incidentEnvelope of input.incidentEnvelopes) {
    items.push(...collectInlineProbeItems(incidentEnvelope.envelope));

    if (incidentEnvelope.eventType === "probe_event") {
      continue;
    }

    const traceId = incidentEnvelope.envelope.correlation?.trace_id;
    if (typeof traceId === "string" && traceId.length > 0) {
      incidentTraceIds.add(traceId);
    }
  }

  const windowStart = new Date(
    new Date(input.incident.first_seen_at).getTime() - 5 * 60 * 1000
  ).toISOString();
  const windowEnd = new Date(
    new Date(input.incident.last_seen_at).getTime() + 5 * 60 * 1000
  ).toISOString();

  const probeCandidates =
    await input.dependencies.incidentStore.listProbeEventCandidatesForServiceWindow({
      project_id: input.incident.project_id,
      service_name: input.incident.service_name,
      environment: input.incident.environment,
      window_start: windowStart,
      window_end: windowEnd
    });

  const loadedProbes = await mapWithBoundedConcurrency(
    probeCandidates,
    DEFAULT_BUNDLE_S3_CONCURRENCY,
    async (candidate): Promise<BundleProbeItem | null> => {
      const key = buildRawEventObjectKey({
        projectId: input.incident.project_id,
        occurredAt: new Date(candidate.occurred_at),
        eventId: candidate.event_id
      });

      try {
        const rawBody = await input.dependencies.objectStore.getObject!({ key });
        const envelope = parseEventEnvelopeFromRaw(rawBody);
        if (envelope === null || envelope.event_type !== "probe_event") {
          return null;
        }

        const traceId = envelope.correlation?.trace_id;
        const shouldInclude =
          (typeof traceId === "string" && traceId.length > 0 && incidentTraceIds.has(traceId)) ||
          traceId === null ||
          traceId === undefined ||
          traceId.length === 0;

        if (!shouldInclude) {
          return null;
        }

        return {
          label: envelope.payload.label,
          data: envelope.payload.data,
          timestamp: toIsoTimestamp(envelope.occurred_at),
          activation_id: envelope.payload.activation_id
        };
      } catch (error) {
        // Missing retained context is optional; unreadable storage is not absence.
        if (!isObjectMissing(error)) throw error;
        return null;
      }
    }
  );
  for (const probe of loadedProbes) {
    if (probe !== null) items.push(probe);
  }

  return mergeProbeDataItems(items);
}

export function addNonEmptyCorrelationValue(
  target: Set<string>,
  value: string | null | undefined
): void {
  if (typeof value === "string" && value.length > 0) {
    target.add(value);
  }
}

export async function collectCorrelatedLogEnvelopes(input: {
  dependencies: BuildBundleWorkerDependencies;
  incident: BundleBuildContext;
  incidentEnvelopes: LoadedIncidentEnvelope[];
}): Promise<LoadedIncidentEnvelope[]> {
  if (
    input.dependencies.incidentStore.listLogEventCandidatesForServiceWindow === undefined ||
    input.dependencies.objectStore.getObject === undefined
  ) {
    return [];
  }

  const existingEventIds = new Set(
    input.incidentEnvelopes.map((incidentEnvelope) => incidentEnvelope.eventId)
  );
  const requestIds = new Set<string>();
  const traceIds = new Set<string>();
  for (const incidentEnvelope of input.incidentEnvelopes) {
    if (incidentEnvelope.envelope.event_type === "log_event") {
      continue;
    }

    addNonEmptyCorrelationValue(requestIds, incidentEnvelope.envelope.correlation?.request_id);
    addNonEmptyCorrelationValue(traceIds, incidentEnvelope.envelope.correlation?.trace_id);
  }

  if (requestIds.size === 0 && traceIds.size === 0) {
    return [];
  }

  const windowStart = new Date(
    new Date(input.incident.first_seen_at).getTime() - 5 * 60 * 1000
  ).toISOString();
  const windowEnd = new Date(
    new Date(input.incident.last_seen_at).getTime() + 5 * 60 * 1000
  ).toISOString();
  const candidates = await input.dependencies.incidentStore.listLogEventCandidatesForServiceWindow({
    project_id: input.incident.project_id,
    service_name: input.incident.service_name,
    environment: input.incident.environment,
    window_start: windowStart,
    window_end: windowEnd
  });

  const filteredCandidates = candidates.filter(
    (candidate) => !existingEventIds.has(candidate.event_id)
  );
  const loadedLogs = await mapWithBoundedConcurrency(
    filteredCandidates,
    DEFAULT_BUNDLE_S3_CONCURRENCY,
    async (candidate): Promise<LoadedIncidentEnvelope | null> => {
      const key = buildRawEventObjectKey({
        projectId: input.incident.project_id,
        occurredAt: new Date(candidate.occurred_at),
        eventId: candidate.event_id
      });

      try {
        const rawBody = await input.dependencies.objectStore.getObject!({ key });
        const envelope = parseEventEnvelopeFromRaw(rawBody);
        if (envelope === null || envelope.event_type !== "log_event") {
          return null;
        }

        const requestId = envelope.correlation?.request_id;
        const traceId = envelope.correlation?.trace_id;
        const matchesRequest = typeof requestId === "string" && requestIds.has(requestId);
        const matchesTrace = typeof traceId === "string" && traceIds.has(traceId);
        if (!matchesRequest && !matchesTrace) {
          return null;
        }

        return {
          eventId: candidate.event_id,
          eventType: "log_event",
          occurredAt: candidate.occurred_at,
          envelope
        };
      } catch (error) {
        // Missing retained context is optional; unreadable storage is not absence.
        if (!isObjectMissing(error)) throw error;
        return null;
      }
    }
  );
  const envelopes = loadedLogs.filter((item): item is LoadedIncidentEnvelope => item !== null);

  return envelopes.sort((left, right) => {
    if (left.occurredAt === right.occurredAt) {
      return left.eventId.localeCompare(right.eventId);
    }
    return left.occurredAt.localeCompare(right.occurredAt);
  });
}

/** Load a bounded set of later request failures that share a browser session or trace. */
export async function collectCorrelatedRecoveryEnvelopes(input: {
  dependencies: BuildBundleWorkerDependencies;
  incident: BundleBuildContext;
  incidentEnvelopes: LoadedIncidentEnvelope[];
}): Promise<EventEnvelope[]> {
  if (
    input.dependencies.incidentStore.listRequestEventCandidatesForServiceWindow === undefined ||
    input.dependencies.objectStore.getObject === undefined
  ) {
    return [];
  }

  const resourceEnvelopes = input.incidentEnvelopes.filter(
    (item) =>
      item.envelope.event_type === "frontend_exception" &&
      item.envelope.payload.browser_event?.kind === "resource_error"
  );
  if (resourceEnvelopes.length === 0) return [];

  const sessionIds = new Set<string>();
  const traceIds = new Set<string>();
  for (const item of resourceEnvelopes) {
    addNonEmptyCorrelationValue(sessionIds, item.envelope.correlation?.session_id);
    addNonEmptyCorrelationValue(traceIds, item.envelope.correlation?.trace_id);
  }
  if (sessionIds.size === 0 && traceIds.size === 0) return [];

  // Each retained occurrence has its own bounded window; long-lived incidents must
  // not scan days of unrelated requests or starve the newest recovery evidence.
  const candidatesById = new Map<string, { event_id: string; occurred_at: string }>();
  for (const resource of [...resourceEnvelopes]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.eventId.localeCompare(b.eventId))
    .slice(0, 3)) {
    const candidates =
      await input.dependencies.incidentStore.listRequestEventCandidatesForServiceWindow({
        project_id: input.incident.project_id,
        service_name: input.incident.service_name,
        environment: input.incident.environment,
        window_start: new Date(resource.occurredAt).toISOString(),
        window_end: new Date(Date.parse(resource.occurredAt) + 30_000).toISOString(),
        resource_event_ids: [resource.eventId]
      });
    for (const candidate of candidates) candidatesById.set(candidate.event_id, candidate);
  }
  const candidates = [...candidatesById.values()];
  const existingEventIds = new Set(input.incidentEnvelopes.map((item) => item.eventId));
  const recoveryCandidates = candidates.filter(
    (candidate) => !existingEventIds.has(candidate.event_id)
  );
  const loadedRecoveries = await mapWithBoundedConcurrency(
    recoveryCandidates,
    DEFAULT_BUNDLE_S3_CONCURRENCY,
    async (candidate): Promise<EventEnvelope | null> => {
      const key = buildRawEventObjectKey({
        projectId: input.incident.project_id,
        occurredAt: new Date(candidate.occurred_at),
        eventId: candidate.event_id
      });
      try {
        const rawBody = await input.dependencies.objectStore.getObject!({ key });
        const envelope = parseEventEnvelopeFromRaw(rawBody);
        if (envelope === null || browserRecoveryFailureFromEvent(envelope) === null) return null;
        if (
          envelope.service.name !== input.incident.service_name ||
          envelope.service.environment !== input.incident.environment
        ) {
          return null;
        }
        const sessionId = envelope.correlation?.session_id;
        const traceId = envelope.correlation?.trace_id;
        const matchesSession = typeof sessionId === "string" && sessionIds.has(sessionId);
        const matchesTrace = typeof traceId === "string" && traceIds.has(traceId);
        return matchesSession || matchesTrace ? envelope : null;
      } catch (error) {
        // Missing retained context is optional; unreadable storage is not absence.
        if (!isObjectMissing(error)) throw error;
        return null;
      }
    }
  );
  const envelopes = loadedRecoveries.filter((item): item is EventEnvelope => item !== null);

  return envelopes.sort((left, right) => {
    const occurredAtComparison = left.occurred_at.localeCompare(right.occurred_at);
    return occurredAtComparison !== 0
      ? occurredAtComparison
      : left.event_id.localeCompare(right.event_id);
  });
}

/**
 * Load bounded contextual telemetry across sibling services that share the
 * incident's distributed trace_id so cross-service failures surface end-to-end context.
 */
export async function collectCrossServiceTraceEnvelopes(input: {
  dependencies: BuildBundleWorkerDependencies;
  incident: BundleBuildContext;
  incidentEnvelopes: LoadedIncidentEnvelope[];
  existingIds: ReadonlySet<string>;
}): Promise<LoadedIncidentEnvelope[]> {
  if (
    input.dependencies.incidentStore.listCrossServiceTraceCandidates === undefined ||
    input.dependencies.objectStore.getObject === undefined
  ) {
    return [];
  }

  const traceIds = new Set<string>();
  for (const item of input.incidentEnvelopes) {
    addNonEmptyCorrelationValue(traceIds, item.envelope.correlation?.trace_id);
  }
  if (traceIds.size === 0) {
    return [];
  }

  const candidateMap = new Map<
    string,
    { event_id: string; event_type: string; object_key: string; occurred_at: string }
  >();
  for (const traceId of [...traceIds].sort().slice(0, 3)) {
    const rows = await input.dependencies.incidentStore.listCrossServiceTraceCandidates({
      project_id: input.incident.project_id,
      environment: input.incident.environment,
      trace_id: traceId,
      limit: 20
    });
    for (const row of rows) {
      if (!input.existingIds.has(row.event_id) && !candidateMap.has(row.event_id)) {
        candidateMap.set(row.event_id, row);
      }
    }
  }

  const candidates = [...candidateMap.values()].slice(0, 20);
  const loaded = await mapWithBoundedConcurrency(
    candidates,
    DEFAULT_BUNDLE_S3_CONCURRENCY,
    async (candidate): Promise<LoadedIncidentEnvelope | null> => {
      try {
        const rawBody = await input.dependencies.objectStore.getObject!({
          key: candidate.object_key
        });
        const envelope = parseEventEnvelopeFromRaw(rawBody);
        if (envelope === null) return null;
        return {
          eventId: candidate.event_id,
          eventType: envelope.event_type,
          occurredAt: candidate.occurred_at,
          envelope
        };
      } catch (error) {
        if (!isObjectMissing(error)) throw error;
        return null;
      }
    }
  );

  return loaded
    .filter((item): item is LoadedIncidentEnvelope => item !== null)
    .sort((left, right) => {
      if (left.occurredAt === right.occurredAt) {
        return left.eventId.localeCompare(right.eventId);
      }
      return left.occurredAt.localeCompare(right.occurredAt);
    });
}
