import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import {
  enqueueAdmittedAnalyticsEvent,
  enqueueAdmittedAnalyticsEventsBatch,
  type AnalyticsIngestionAdmissionScope
} from "./analytics-ingestion-admission.js";
import {
  RAW_INGESTION_PUT_TIMEOUT_MS,
  type RawIngestionAdmissionStore
} from "./raw-ingestion-admission.js";
import {
  requiresEvidenceReceipt,
  type EvidenceIngestionReceiptStore
} from "./evidence-ingestion-receipt.js";
import type { WorkerJobStore } from "./worker-job-store.js";

import {
  deriveIncidentTitle,
  fingerprintVersion,
  inferMatchedFields,
  sanitizeEvent
} from "../../event-normalizer/src/index.js";
import {
  normalizeResourceRoute,
  inferFrontendExceptionSeverity,
  type AnalyticsEventEnvelope,
  normalizeImmediateClientErrorStatuses,
  normalizeImmediateClientErrorPathRules,
  type EventEnvelope
} from "../../shared-types/src/index.js";
import type { AccountAnalyticsStore } from "./account-analytics-store.js";
import type {
  AnalyticsIngestionPersistenceService,
  AnalyticsQueueClient
} from "./analytics-ingestion-jobs.js";
import {
  buildAnalyticsRawEventObjectKey,
  buildRawEventObjectKey,
  hashToken,
  inferEventLogLevel,
  inferSeverity
} from "./helpers.js";
import type {
  IncidentFrequencyCounter,
  IngestionMetadataService,
  IngestionPersistenceService,
  MemberAuthService,
  MetadataStore,
  ObjectStoreClient,
  PersistEventMetadataInput,
  PreparedRawEvent,
  RawEventPersistenceOptions,
  QueueClient,
  Queryable,
  ResolveMemberResult,
  ResolveProjectResult,
  UpsertIncidentResult
} from "./types.js";

interface CreateIngestionMetadataServiceInput {
  frequencyCounter?: IncidentFrequencyCounter;
  accountAnalyticsStore?: Pick<AccountAnalyticsStore, "recordMetricDeltas">;
  resolveOrganizationIdForProject?: (projectId: string) => Promise<string | null>;
}

export function createIngestionMetadataService(
  store: MetadataStore,
  options: CreateIngestionMetadataServiceInput = {}
): IngestionMetadataService {
  return {
    async resolveProjectByTokenHash(tokenHash: string): Promise<ResolveProjectResult | null> {
      return store.resolveProjectByTokenHash(tokenHash);
    },

    async resolveProjectFromToken(token: string): Promise<ResolveProjectResult | null> {
      return store.resolveProjectByTokenHash(hashToken(token));
    },

    async persistEventMetadata(input: PersistEventMetadataInput): Promise<UpsertIncidentResult> {
      const severity =
        input.event.event_type === "frontend_exception"
          ? inferFrontendExceptionSeverity(input.event)
          : inferSeverity(input.event.event_type);
      const incident = await store.upsertIncident({
        event_id: input.event.event_id,
        event_type: input.event.event_type,
        project_id: input.projectId,
        service_name: input.event.service.name,
        environment: input.event.service.environment,
        fingerprint: input.fingerprint,
        fingerprint_version: fingerprintVersion(input.normalizedEvent),
        matched_fields: inferMatchedFields(input.normalizedEvent),
        title: deriveIncidentTitle(input.normalizedEvent),
        severity,
        occurred_at: input.event.occurred_at,
        ...(input.event.event_type === "deploy_metadata"
          ? {
              deploy_metadata: {
                commit_sha: input.event.payload.commit_sha,
                version: input.event.payload.version,
                branch: input.event.payload.branch,
                deployed_at: input.event.payload.deployed_at
              }
            }
          : {})
      });

      const resourceRoute =
        input.normalizedEvent.resource_type === undefined
          ? null
          : normalizeResourceRoute(input.normalizedEvent.route_template);
      await store.insertIncidentEvent({
        incident_id: incident.incident_id,
        event_id: input.event.event_id,
        event_type: input.event.event_type,
        occurred_at: input.event.occurred_at,
        is_sampled: true,
        ...(resourceRoute === null ? {} : { resource_route: resourceRoute }),
        level: inferEventLogLevel(input.event)
      });

      let markedSpiking = false;
      if (options.frequencyCounter !== undefined) {
        if (incident.duplicate_event !== true) {
          const frequency = await options.frequencyCounter.recordOccurrence({
            incident_id: incident.incident_id,
            event_id: input.event.event_id,
            occurred_at: input.event.occurred_at
          });

          if (frequency.has_sufficient_baseline && frequency.is_spiking) {
            markedSpiking = await store.markIncidentSpiking({
              incident_id: incident.incident_id,
              detected_at: input.event.occurred_at
            });
          }
        }
      }

      if (
        options.accountAnalyticsStore !== undefined &&
        options.resolveOrganizationIdForProject !== undefined
      ) {
        const deltas: Partial<
          Record<
            | "incidents_opened"
            | "incidents_regressed"
            | "incident_occurrences"
            | "incident_occurrences_high_severity"
            | "incident_occurrences_critical_severity"
            | "incidents_auto_detected_spiking",
            number
          >
        > = {};

        if (incident.duplicate_event !== true) {
          deltas["incident_occurrences"] = 1;
          if (severity === "high") {
            deltas["incident_occurrences_high_severity"] = 1;
          }
          if (severity === "critical") {
            deltas["incident_occurrences_critical_severity"] = 1;
          }
          if (incident.created_now ?? incident.occurrence_count === 1) {
            deltas["incidents_opened"] = 1;
          }
          if (incident.regressed_now) {
            deltas["incidents_regressed"] = 1;
          }
        }

        if (markedSpiking) {
          deltas["incidents_auto_detected_spiking"] = 1;
        }

        if (Object.keys(deltas).length > 0) {
          const organizationId = await options.resolveOrganizationIdForProject(input.projectId);
          if (organizationId !== null) {
            await options.accountAnalyticsStore.recordMetricDeltas({
              organization_id: organizationId,
              occurred_at: input.event.occurred_at,
              source: "incident_persist",
              dedupe_key: `incident_persist:${incident.incident_id}:${input.event.event_id}`,
              deltas
            });
          }
        }
      }

      return incident;
    }
  };
}

export function createMemberAuthService(
  store: Pick<MetadataStore, "resolveMemberByTokenHash">
): MemberAuthService {
  return {
    async resolveMemberByTokenHash(tokenHash: string): Promise<ResolveMemberResult | null> {
      return store.resolveMemberByTokenHash(tokenHash);
    },

    async resolveMemberFromToken(token: string): Promise<ResolveMemberResult | null> {
      return store.resolveMemberByTokenHash(hashToken(token));
    }
  };
}

const gzipAsync = promisify(gzip);
const SANITIZED_EVENTS = new WeakSet<EventEnvelope>();

/**
 * Mark an EventEnvelope instance as already sanitized at the HTTP ingestion boundary
 * so downstream storage layers skip redundant deep traversal while keeping direct
 * callers fail-closed (INV-3).
 */
export function markEventSanitized(event: EventEnvelope): EventEnvelope {
  SANITIZED_EVENTS.add(event);
  return event;
}

function ensureSanitizedEvent(event: EventEnvelope): EventEnvelope {
  if (SANITIZED_EVENTS.has(event)) {
    return event;
  }
  const protectedEvent = sanitizeEvent(event);
  SANITIZED_EVENTS.add(protectedEvent);
  return protectedEvent;
}

const DEFAULT_BATCH_PUT_CONCURRENCY = 6;

interface CreateIngestionPersistenceServiceInput {
  objectStore: ObjectStoreClient;
  queue: QueueClient;
  workerJobStore?: Pick<WorkerJobStore, "enqueue" | "enqueueBatch">;
  evidenceReceipts?: EvidenceIngestionReceiptStore;
  rawAdmission?: RawIngestionAdmissionStore;
  analyticsAdmissionDb?: Queryable;
}

export function createIngestionPersistenceService(
  input: CreateIngestionPersistenceServiceInput
): IngestionPersistenceService & AnalyticsIngestionPersistenceService {
  const analyticsQueue = input.queue as typeof input.queue & AnalyticsQueueClient;

  async function prepareRawEvent(
    event: EventEnvelope,
    projectId: string,
    options?: RawEventPersistenceOptions
  ): Promise<PreparedRawEvent> {
    const objectKey = buildRawEventObjectKey({
      projectId,
      eventId: event.event_id,
      occurredAt: new Date(event.occurred_at)
    });

    // The storage boundary also protects direct callers that bypass the HTTP adapter.
    const protectedEvent = ensureSanitizedEvent(event);
    let receipt: string | undefined;
    if (requiresEvidenceReceipt(protectedEvent)) {
      if (!input.evidenceReceipts) throw new Error("evidence_receipts_unavailable");
      const claim = await input.evidenceReceipts.claim(
        projectId,
        protectedEvent,
        options?.receivedAt ?? new Date().toISOString()
      );
      if (!claim.matches) throw new Error("evidence_receipt_conflict");
      receipt = claim.received_at;
    }
    const body = await gzipAsync(Buffer.from(JSON.stringify(protectedEvent), "utf8"));

    const effectiveReceivedAt = receipt ?? options?.receivedAt;
    return {
      body,
      job: {
        project_id: projectId,
        event_id: event.event_id,
        object_key: objectKey,
        ...(effectiveReceivedAt === undefined ? {} : { received_at: effectiveReceivedAt }),
        ...(options?.capturePreset === undefined ? {} : { capture_preset: options.capturePreset }),
        ...(options?.requestRouteEvidence === undefined
          ? {}
          : { request_route_evidence: true as const }),
        ...(options?.immediateClientErrorStatuses === undefined
          ? {}
          : {
              immediate_client_error_statuses: normalizeImmediateClientErrorStatuses(
                options.immediateClientErrorStatuses
              )
            }),
        ...(options?.immediateClientErrorPathRules === undefined
          ? {}
          : {
              immediate_client_error_path_rules: normalizeImmediateClientErrorPathRules(
                options.immediateClientErrorPathRules
              )
            }),
        ...(options?.captureRule === undefined ? {} : { capture_rule: options.captureRule }),
        ...(options?.noiseShield === undefined ? {} : { noise_shield: options.noiseShield })
      }
    };
  }

  async function persistPreparedRawEvent(
    prepared: PreparedRawEvent,
    hold?: import("./raw-ingestion-admission.js").RawIngestionHold
  ): Promise<boolean> {
    const admission = input.rawAdmission;
    if (hold !== undefined) {
      if (admission === undefined) throw new Error("raw_admission_unavailable");
      if (createHash("sha256").update(prepared.body).digest("hex") !== hold.body_sha256)
        throw new Error("raw_admission_body_mismatch");
      if (!(await admission.mayWrite(hold))) {
        if (await admission.isQueued(hold)) return false;
        throw new Error("raw_admission_pending_reconciliation");
      }
    }

    await input.objectStore.putObject({
      key: hold?.job.object_key ?? prepared.job.object_key,
      body: prepared.body,
      contentType: "application/json",
      contentEncoding: "gzip",
      ...(hold === undefined ? {} : { timeoutMs: RAW_INGESTION_PUT_TIMEOUT_MS })
    });
    if (hold !== undefined && admission !== undefined) {
      const committed = await admission.commit(hold);
      if (committed === "released") throw new Error("raw_admission_released");
      return committed === "queued";
    }
    if (input.workerJobStore !== undefined) {
      await input.workerJobStore.enqueue("normalize-events", prepared.job);
    } else {
      await input.queue.enqueue("normalize-events", prepared.job);
    }
    return false;
  }

  async function persistPreparedRawEventsBatch(
    items: ReadonlyArray<{
      prepared: PreparedRawEvent;
      hold?: import("./raw-ingestion-admission.js").RawIngestionHold;
    }>
  ): Promise<boolean[]> {
    if (items.length === 0) return [];
    if (items.length === 1) {
      return [await persistPreparedRawEvent(items[0]!.prepared, items[0]!.hold)];
    }

    const admission = input.rawAdmission;
    const results = new Array<boolean>(items.length).fill(false);
    const uploadedHolds: Array<{
      index: number;
      hold: import("./raw-ingestion-admission.js").RawIngestionHold;
    }> = [];
    const uploadedUnmetered: PreparedRawEvent[] = [];

    let cursor = 0;
    const concurrency = Math.min(DEFAULT_BATCH_PUT_CONCURRENCY, items.length);
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (cursor < items.length) {
          const index = cursor++;
          const { prepared, hold } = items[index]!;
          if (hold !== undefined) {
            if (admission === undefined) throw new Error("raw_admission_unavailable");
            if (createHash("sha256").update(prepared.body).digest("hex") !== hold.body_sha256)
              throw new Error("raw_admission_body_mismatch");
            if (!(await admission.mayWrite(hold))) {
              if (await admission.isQueued(hold)) {
                results[index] = false;
                continue;
              }
              throw new Error("raw_admission_pending_reconciliation");
            }
          }

          await input.objectStore.putObject({
            key: hold?.job.object_key ?? prepared.job.object_key,
            body: prepared.body,
            contentType: "application/json",
            contentEncoding: "gzip",
            ...(hold === undefined ? {} : { timeoutMs: RAW_INGESTION_PUT_TIMEOUT_MS })
          });

          if (hold !== undefined) {
            uploadedHolds.push({ index, hold });
          } else {
            uploadedUnmetered.push(prepared);
          }
        }
      })
    );

    if (uploadedHolds.length > 0 && admission !== undefined) {
      uploadedHolds.sort((left, right) => left.index - right.index);
      const outcomes =
        admission.commitBatch !== undefined
          ? await admission.commitBatch(uploadedHolds.map((entry) => entry.hold))
          : await Promise.all(uploadedHolds.map((entry) => admission.commit(entry.hold)));
      for (let offset = 0; offset < outcomes.length; offset++) {
        const outcome = outcomes[offset]!;
        if (outcome === "released") throw new Error("raw_admission_released");
        results[uploadedHolds[offset]!.index] = outcome === "queued";
      }
    }

    if (uploadedUnmetered.length > 0) {
      if (input.workerJobStore?.enqueueBatch !== undefined) {
        await input.workerJobStore.enqueueBatch(
          uploadedUnmetered.map((entry) => ({ name: "normalize-events", input: entry.job }))
        );
      } else {
        for (const entry of uploadedUnmetered) {
          if (input.workerJobStore !== undefined) {
            await input.workerJobStore.enqueue("normalize-events", entry.job);
          } else {
            await input.queue.enqueue("normalize-events", entry.job);
          }
        }
      }
    }

    return results;
  }

  return {
    ...(input.analyticsAdmissionDb === undefined ? {} : { durableAnalyticsIngestion: true }),
    ...(input.rawAdmission === undefined
      ? {}
      : {
          rawAdmission: {
            reserve: input.rawAdmission.reserve.bind(input.rawAdmission),
            prepare: prepareRawEvent,
            persist: persistPreparedRawEvent,
            persistBatch: persistPreparedRawEventsBatch
          }
        }),
    ...(input.evidenceReceipts === undefined
      ? {}
      : {
          async claimEvidenceReceipt(event: EventEnvelope, projectId: string, receivedAt: string) {
            if (!requiresEvidenceReceipt(event)) {
              return { received_at: receivedAt, matches: true };
            }
            const protectedEvent = ensureSanitizedEvent(event);
            return input.evidenceReceipts!.claim(projectId, protectedEvent, receivedAt);
          }
        }),
    async persistAndEnqueue(event, projectId, options) {
      const prepared = await prepareRawEvent(event, projectId, options);
      await persistPreparedRawEvent(prepared);
      return { object_key: prepared.job.object_key };
    },

    async persistAndEnqueueBatch(items, projectId) {
      if (items.length === 0) {
        return [];
      }
      const prepared = new Array<PreparedRawEvent>(items.length);
      let cursor = 0;
      const concurrency = Math.min(DEFAULT_BATCH_PUT_CONCURRENCY, items.length);
      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          while (cursor < items.length) {
            const index = cursor++;
            const item = items[index]!;
            const next = await prepareRawEvent(item.event, projectId, item.options);
            await input.objectStore.putObject({
              key: next.job.object_key,
              body: next.body,
              contentType: "application/json",
              contentEncoding: "gzip"
            });
            prepared[index] = next;
          }
        })
      );

      if (input.workerJobStore?.enqueueBatch !== undefined) {
        await input.workerJobStore.enqueueBatch(
          prepared.map((entry) => ({
            name: "normalize-events",
            input: entry.job
          }))
        );
      } else {
        for (const entry of prepared) {
          await input.queue.enqueue("normalize-events", entry.job);
        }
      }

      return prepared.map((entry) => ({ object_key: entry.job.object_key }));
    },

    async persistAnalyticsAndEnqueue(
      event: AnalyticsEventEnvelope,
      projectId: string,
      scope?: AnalyticsIngestionAdmissionScope
    ): Promise<{ object_key: string }> {
      const objectKey = buildAnalyticsRawEventObjectKey({
        projectId,
        eventId: event.event_id,
        occurredAt: new Date(event.occurred_at)
      });

      const body = await gzipAsync(Buffer.from(JSON.stringify(event), "utf8"));

      await input.objectStore.putObject({
        key: objectKey,
        body,
        contentType: "application/json",
        contentEncoding: "gzip",
        ...(scope === undefined ? {} : { timeoutMs: RAW_INGESTION_PUT_TIMEOUT_MS })
      });

      const job = {
        project_id: projectId,
        event_id: event.event_id,
        object_key: objectKey
      };
      if (scope !== undefined && input.analyticsAdmissionDb !== undefined) {
        await enqueueAdmittedAnalyticsEvent(input.analyticsAdmissionDb, scope, job);
      } else if (input.workerJobStore !== undefined) {
        await input.workerJobStore.enqueue("aggregate-analytics-events", job);
      } else {
        await analyticsQueue.enqueue("aggregate-analytics-events", job);
      }

      return {
        object_key: objectKey
      };
    },

    async persistAnalyticsAndEnqueueBatch(items): Promise<Array<{ object_key: string }>> {
      if (items.length === 0) return [];
      if (items.length === 1) {
        const single = items[0]!;
        return [
          await this.persistAnalyticsAndEnqueue(single.event, single.projectId, single.scope)
        ];
      }

      const uploaded = new Array<{
        job: { project_id: string; event_id: string; object_key: string };
        scope?: AnalyticsIngestionAdmissionScope;
      }>(items.length);

      let cursor = 0;
      const concurrency = Math.min(DEFAULT_BATCH_PUT_CONCURRENCY, items.length);
      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          while (cursor < items.length) {
            const index = cursor++;
            const item = items[index]!;
            const objectKey = buildAnalyticsRawEventObjectKey({
              projectId: item.projectId,
              eventId: item.event.event_id,
              occurredAt: new Date(item.event.occurred_at)
            });
            const body = await gzipAsync(Buffer.from(JSON.stringify(item.event), "utf8"));
            await input.objectStore.putObject({
              key: objectKey,
              body,
              contentType: "application/json",
              contentEncoding: "gzip",
              ...(item.scope === undefined ? {} : { timeoutMs: RAW_INGESTION_PUT_TIMEOUT_MS })
            });
            uploaded[index] = {
              job: {
                project_id: item.projectId,
                event_id: item.event.event_id,
                object_key: objectKey
              },
              ...(item.scope === undefined ? {} : { scope: item.scope })
            };
          }
        })
      );

      const scoped: Array<{
        scope: AnalyticsIngestionAdmissionScope;
        job: { project_id: string; event_id: string; object_key: string };
      }> = [];
      const unscoped: Array<{ project_id: string; event_id: string; object_key: string }> = [];
      for (const entry of uploaded) {
        if (entry.scope !== undefined && input.analyticsAdmissionDb !== undefined) {
          scoped.push({ scope: entry.scope, job: entry.job });
        } else {
          unscoped.push(entry.job);
        }
      }

      if (scoped.length > 0 && input.analyticsAdmissionDb !== undefined) {
        await enqueueAdmittedAnalyticsEventsBatch(input.analyticsAdmissionDb, scoped);
      }
      if (unscoped.length > 0) {
        if (input.workerJobStore?.enqueueBatch !== undefined) {
          await input.workerJobStore.enqueueBatch(
            unscoped.map((job) => ({ name: "aggregate-analytics-events", input: job }))
          );
        } else if (input.workerJobStore !== undefined) {
          for (const job of unscoped) {
            await input.workerJobStore.enqueue("aggregate-analytics-events", job);
          }
        } else {
          for (const job of unscoped) {
            await analyticsQueue.enqueue("aggregate-analytics-events", job);
          }
        }
      }

      return uploaded.map((entry) => ({ object_key: entry.job.object_key }));
    }
  };
}
