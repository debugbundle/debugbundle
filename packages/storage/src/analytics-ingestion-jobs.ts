import type { AnalyticsEventEnvelope } from "../../shared-types/src/index.js";
import type { AnalyticsIngestionAdmissionScope } from "./analytics-ingestion-admission.js";

export interface AggregateAnalyticsEventsJob {
  project_id: string;
  event_id: string;
  object_key: string;
}

export interface AnalyticsQueueClient {
  enqueue(
    jobName: "aggregate-analytics-events",
    payload: AggregateAnalyticsEventsJob
  ): Promise<void>;
}

export interface AnalyticsIngestionPersistenceService {
  durableAnalyticsIngestion?: boolean;
  persistAnalyticsAndEnqueue(
    event: AnalyticsEventEnvelope,
    projectId: string,
    scope?: AnalyticsIngestionAdmissionScope
  ): Promise<{ object_key: string }>;
  persistAnalyticsAndEnqueueBatch?(
    items: ReadonlyArray<{
      event: AnalyticsEventEnvelope;
      projectId: string;
      scope?: AnalyticsIngestionAdmissionScope;
    }>
  ): Promise<Array<{ object_key: string }>>;
}
