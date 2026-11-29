import { randomUUID } from "node:crypto";
import type {
  AvailabilityMaintenanceWindow,
  AvailabilityMaintenanceWindowInput
} from "../../shared-types/src/availability-maintenance.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

type MaintenanceWindowRow = Omit<
  AvailabilityMaintenanceWindow,
  "starts_at" | "expires_at" | "ended_at" | "created_at"
> & {
  starts_at: Date;
  expires_at: Date;
  ended_at: Date | null;
  created_at: Date;
};

function toWindow(row: MaintenanceWindowRow): AvailabilityMaintenanceWindow {
  return {
    ...row,
    starts_at: row.starts_at.toISOString(),
    expires_at: row.expires_at.toISOString(),
    ended_at: row.ended_at?.toISOString() ?? null,
    created_at: row.created_at.toISOString()
  };
}

export type AvailabilityMaintenanceErrorCode =
  | "invalid_window"
  | "window_overlap"
  | "window_not_active";
export class AvailabilityMaintenanceError extends Error {
  constructor(readonly code: AvailabilityMaintenanceErrorCode) {
    super(code);
  }
}

export interface AvailabilityMaintenanceStore {
  list(limit: number): Promise<AvailabilityMaintenanceWindow[]>;
  start(
    input: AvailabilityMaintenanceWindowInput & { actor_user_id: string }
  ): Promise<AvailabilityMaintenanceWindow>;
  end(input: { id: string; actor_user_id: string }): Promise<AvailabilityMaintenanceWindow>;
}

async function lockMaintenanceClock(tx: Queryable): Promise<void> {
  await tx.query(
    "SELECT pg_advisory_xact_lock(hashtext('debugbundle_availability_maintenance'),0)",
    []
  );
}

export function createAvailabilityMaintenanceStore(db: Queryable): AvailabilityMaintenanceStore {
  return {
    async list(limit) {
      const result = await db.query<MaintenanceWindowRow>(
        "SELECT * FROM availability_maintenance_windows ORDER BY starts_at DESC,id DESC LIMIT $1",
        [limit]
      );
      return result.rows.map(toWindow);
    },
    async start(input) {
      try {
        return await runInTransaction(db, async (tx) => {
          await lockMaintenanceClock(tx);
          const result = await tx.query<MaintenanceWindowRow>(
            `WITH time AS MATERIALIZED (SELECT clock_timestamp() AS now),
              proposed AS (SELECT now,COALESCE($2::timestamptz,now) AS starts_at FROM time)
              INSERT INTO availability_maintenance_windows(id,starts_at,expires_at,reason,created_by_user_id)
              SELECT $1,starts_at,$3,$4,$5 FROM proposed
              WHERE starts_at>=now AND $3::timestamptz>starts_at
                AND $3::timestamptz<=starts_at+interval '2 hours'
              RETURNING *`,
            [
              randomUUID(),
              input.starts_at ?? null,
              input.expires_at,
              input.reason,
              input.actor_user_id
            ]
          );
          const row = result.rows[0];
          if (row === undefined) throw new AvailabilityMaintenanceError("invalid_window");
          return toWindow(row);
        });
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "23P01"
        )
          throw new AvailabilityMaintenanceError("window_overlap");
        throw error;
      }
    },
    async end(input) {
      return runInTransaction(db, async (tx) => {
        await lockMaintenanceClock(tx);
        const result = await tx.query<MaintenanceWindowRow>(
          `WITH time AS MATERIALIZED (SELECT clock_timestamp() AS now)
            UPDATE availability_maintenance_windows
            SET ended_at=time.now,ended_by_user_id=$2 FROM time
            WHERE id=$1 AND starts_at<time.now AND expires_at>time.now AND ended_at IS NULL
            RETURNING availability_maintenance_windows.*`,
          [input.id, input.actor_user_id]
        );
        const row = result.rows[0];
        if (row === undefined) throw new AvailabilityMaintenanceError("window_not_active");
        return toWindow(row);
      });
    }
  };
}
