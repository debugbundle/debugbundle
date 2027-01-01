import { sanitizeUnicodeText } from "../../event-normalizer/src/unicode-safety.js";
import type { Queryable } from "./types.js";

export interface ProcessedEventStore {
  hasProcessedEvent(projectId: string, eventId: string): Promise<boolean>;
  upsertProcessedEvent(input: {
    event_id: string;
    project_id: string;
    event_type: string;
    fingerprint: string;
    normalized_message: string;
  }): Promise<{ inserted: boolean }>;
}

export function createProcessedEventStore(db: Queryable): ProcessedEventStore {
  return {
    async hasProcessedEvent(projectId, eventId) {
      const { rows } = await db.query(
        "SELECT 1 FROM processed_events WHERE project_id = $1 AND event_id = $2",
        [projectId, eventId]
      );
      return rows.length > 0;
    },
    async upsertProcessedEvent(input: {
      event_id: string;
      project_id: string;
      event_type: string;
      fingerprint: string;
      normalized_message: string;
    }): Promise<{ inserted: boolean }> {
      const result = await db.query(
        `INSERT INTO processed_events (event_id, project_id, event_type, fingerprint, normalized_message, processed_at)
        VALUES ($1, $2, $3, $4, $5, now()) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
        [
          input.event_id,
          input.project_id,
          sanitizeUnicodeText(input.event_type),
          sanitizeUnicodeText(input.fingerprint),
          sanitizeUnicodeText(input.normalized_message)
        ]
      );
      return { inserted: result.rows.length > 0 };
    }
  };
}
