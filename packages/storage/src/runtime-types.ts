export interface IncidentFrequencySnapshot {
  occurrences_1m: number;
  occurrences_5m: number;
  occurrences_1h: number;
  occurrences_24h: number;
  baseline_1h_per_5m: number;
  spike_ratio_5m_to_1h: number;
  has_sufficient_baseline: boolean;
  is_spiking: boolean;
}

export interface IncidentFrequencyCounter {
  recordOccurrence(
    input: {
      incident_id: string;
      event_id: string;
      occurred_at: string;
    },
    snapshotStore?: Queryable
  ): Promise<IncidentFrequencySnapshot>;
}

export interface RequestAnomalyCounter {
  recordObservation(input: {
    anomaly_key: string;
    event_id: string;
    occurred_at: string;
  }): Promise<IncidentFrequencySnapshot>;
}

export interface FrequencySnapshotStore {
  persistIncidentFrequencySnapshot(input: {
    incident_id: string;
    occurred_at: string;
    occurrences_1m: number;
    occurrences_5m: number;
    occurrences_1h: number;
    occurrences_24h: number;
    baseline_1h_per_5m: number;
    spike_ratio_5m_to_1h: number;
    has_sufficient_baseline: boolean;
    is_spiking: boolean;
  }): Promise<void>;
}

export interface QueryResult<Row> {
  rows: Row[];
  rowCount?: number | null;
}

export interface Queryable {
  query<Row extends Record<string, unknown>>(
    sql: string,
    params: unknown[]
  ): Promise<QueryResult<Row>>;
  transaction?<Result>(callback: (db: Queryable) => Promise<Result>): Promise<Result>;
}

export interface BuildRawEventObjectKeyInput {
  projectId: string;
  eventId: string;
  occurredAt: Date;
}

export interface CreateS3ObjectStoreClientInput {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}
