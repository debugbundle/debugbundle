import type {
  AnalyticsEventEnvelope,
  CaptureRuleEvaluationResult,
  EventEnvelope,
  NoiseShieldEvaluationResult
} from "../../../../packages/shared-types/src/index.js";
import type { AnalyticsIngestionAdmissionScope } from "../../../../packages/storage/src/analytics-ingestion-admission.js";
import type {
  RawIngestionDecision,
  RawIngestionHold
} from "../../../../packages/storage/src/raw-ingestion-admission.js";
import type {
  PreparedRawEvent,
  RawEventPersistenceOptions
} from "../../../../packages/storage/src/types.js";
import type { ApiDependencies } from "../api-types.js";
import { getAnalyticsQuotaClaimKeysForEvent } from "../analytics-quota.js";

const DEFAULT_INGESTION_PERSIST_CONCURRENCY = 6;

async function runWithBoundedConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        await worker(items[index]!, index);
      }
    })
  );
}

export interface DebugEventToPersist {
  index: number;
  event: EventEnvelope;
  captureRule: CaptureRuleEvaluationResult | null;
  noiseShield: NoiseShieldEvaluationResult | null;
}

export async function persistDebugEvents(input: {
  dependencies: ApiDependencies;
  atomic: ApiDependencies["ingestionPersistence"]["rawAdmission"];
  events: readonly DebugEventToPersist[];
  preparedEvents: ReadonlyMap<
    number,
    { prepared: PreparedRawEvent; decision: RawIngestionDecision }
  >;
  originFor: (index: number) => string;
  persistenceOptions: (
    captureRule: CaptureRuleEvaluationResult | null,
    noiseShield: NoiseShieldEvaluationResult | null,
    eventType: string
  ) => RawEventPersistenceOptions;
}): Promise<{ accepted: number; billingCountedDelta: number }> {
  const { dependencies, atomic, events, preparedEvents, originFor, persistenceOptions } = input;
  let accepted = 0;
  let billingCountedDelta = 0;

  if (
    events.length > 1 &&
    atomic === undefined &&
    dependencies.ingestionPersistence.persistAndEnqueueBatch !== undefined
  ) {
    const byOrigin = new Map<
      string,
      Array<{ event: EventEnvelope; options: RawEventPersistenceOptions }>
    >();
    for (const { index, event, captureRule, noiseShield } of events) {
      const origin = originFor(index);
      const list = byOrigin.get(origin) ?? [];
      list.push({
        event,
        options: persistenceOptions(captureRule, noiseShield, event.event_type)
      });
      byOrigin.set(origin, list);
    }
    for (const [origin, items] of byOrigin) {
      await dependencies.ingestionPersistence.persistAndEnqueueBatch(items, origin);
    }
    return { accepted: events.length, billingCountedDelta: 0 };
  }

  if (atomic !== undefined && events.length > 1 && atomic.persistBatch !== undefined) {
    const batchInputs: Array<{
      prepared: PreparedRawEvent;
      hold?: RawIngestionHold;
      newReservation: boolean;
    }> = [];
    for (const { index, event, captureRule, noiseShield } of events) {
      const prepared = preparedEvents.get(index);
      if (prepared === undefined) {
        await dependencies.ingestionPersistence.persistAndEnqueue(
          event,
          originFor(index),
          persistenceOptions(captureRule, noiseShield, event.event_type)
        );
      } else if (prepared.decision.kind === "held") {
        batchInputs.push({
          prepared: prepared.prepared,
          hold: prepared.decision.admission,
          newReservation: prepared.decision.new_reservation === true
        });
      } else if (prepared.decision.kind === "unmetered") {
        batchInputs.push({ prepared: prepared.prepared, newReservation: false });
      }
    }
    if (batchInputs.length > 0) {
      const chargedFlags = await atomic.persistBatch(
        batchInputs.map(({ prepared, hold }) =>
          hold === undefined ? { prepared } : { prepared, hold }
        )
      );
      chargedFlags.forEach((charged, offset) => {
        if (charged && batchInputs[offset]?.newReservation) billingCountedDelta += 1;
      });
    }
    return { accepted: events.length, billingCountedDelta };
  }

  if (atomic !== undefined && events.length > 1) {
    await runWithBoundedConcurrency(
      events,
      DEFAULT_INGESTION_PERSIST_CONCURRENCY,
      async ({ index, event, captureRule, noiseShield }) => {
        const prepared = preparedEvents.get(index);
        if (prepared !== undefined) {
          const { decision } = prepared;
          if (decision.kind === "held") {
            const charged = await atomic.persist(prepared.prepared, decision.admission);
            if (charged && decision.new_reservation) billingCountedDelta += 1;
          } else if (decision.kind === "unmetered") {
            await atomic.persist(prepared.prepared);
          }
        } else {
          await dependencies.ingestionPersistence.persistAndEnqueue(
            event,
            originFor(index),
            persistenceOptions(captureRule, noiseShield, event.event_type)
          );
        }
        accepted += 1;
      }
    );
    return { accepted, billingCountedDelta };
  }

  for (const { index, event, captureRule, noiseShield } of events) {
    const prepared = preparedEvents.get(index);
    if (prepared !== undefined && atomic !== undefined) {
      const { decision } = prepared;
      if (decision.kind === "held") {
        const charged = await atomic.persist(prepared.prepared, decision.admission);
        if (charged && decision.new_reservation) billingCountedDelta += 1;
      } else if (decision.kind === "unmetered") {
        await atomic.persist(prepared.prepared);
      }
    } else {
      await dependencies.ingestionPersistence.persistAndEnqueue(
        event,
        originFor(index),
        persistenceOptions(captureRule, noiseShield, event.event_type)
      );
    }
    accepted += 1;
  }

  return { accepted, billingCountedDelta };
}

export async function persistAcceptedAnalyticsEvents<
  TEntry extends { event: AnalyticsEventEnvelope }
>(input: {
  dependencies: ApiDependencies;
  events: readonly TEntry[];
  scopes: ReadonlyMap<TEntry, AnalyticsIngestionAdmissionScope>;
  persistedClaimKeys: Set<string>;
}): Promise<number> {
  const { dependencies, events, scopes, persistedClaimKeys } = input;
  const persistSingle = dependencies.ingestionPersistence.persistAnalyticsAndEnqueue;
  if (persistSingle === undefined || events.length === 0) {
    return 0;
  }

  const persistBatch = dependencies.ingestionPersistence.persistAnalyticsAndEnqueueBatch;
  if (events.length > 1 && persistBatch !== undefined) {
    await persistBatch(
      events.map((entry) => {
        const scope = scopes.get(entry);
        return {
          event: entry.event,
          projectId: entry.event.project_id!,
          ...(scope === undefined ? {} : { scope })
        };
      })
    );
    for (const entry of events) {
      for (const claimKey of getAnalyticsQuotaClaimKeysForEvent(entry.event)) {
        persistedClaimKeys.add(claimKey);
      }
    }
    return events.length;
  }

  let accepted = 0;
  for (const entry of events) {
    const { event } = entry;
    const scope = scopes.get(entry);
    if (scope === undefined) await persistSingle(event, event.project_id!);
    else await persistSingle(event, event.project_id!, scope);
    for (const claimKey of getAnalyticsQuotaClaimKeysForEvent(event)) {
      persistedClaimKeys.add(claimKey);
    }
    accepted += 1;
  }
  return accepted;
}
