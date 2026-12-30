import { randomUUID } from "node:crypto";
import type { EventClass } from "../../shared-types/src/index.js";
import type { BillingUsageWindow } from "./billing-allowance-window.js";
import type { BillingUsageMetric } from "./billing-store.js";
import { readBillingUsageContext } from "./billing-usage-context.js";
import { buildBillableIncidentEventsPredicateSql } from "./helpers.js";
import { countsTowardMonthlyIngestAllowance } from "./ingestion-analytics.js";
import type { NormalizeEventsJob } from "./queue-types.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";
import { createWorkerJobStore } from "./worker-job-store.js";

export interface RawIngestionCandidate {
  event_class: EventClass;
  job: NormalizeEventsJob;
  body_sha256: string;
}

export interface RawIngestionHold extends Record<string, unknown> {
  id: string;
  organization_id: string;
  job: NormalizeEventsJob;
  body_sha256: string;
}

export type RawIngestionDecision =
  | { kind: "held"; admission: RawIngestionHold; new_reservation?: true }
  | { kind: "unmetered" | "already_queued" | "quota" | "conflict" };

export type RawIngestionAllowance = BillingUsageMetric & BillingUsageWindow;

export interface RawIngestionAdmissionStore {
  reserve(
    organizationId: string,
    candidates: RawIngestionCandidate[]
  ): Promise<{
    allowance: RawIngestionAllowance;
    decisions: RawIngestionDecision[];
  }>;
  mayWrite(hold: RawIngestionHold): Promise<boolean>;
  isQueued(hold: RawIngestionHold): Promise<boolean>;
  commit(hold: RawIngestionHold): Promise<"queued" | "already_queued" | "released">;
  commitBatch?(
    holds: readonly RawIngestionHold[]
  ): Promise<Array<"queued" | "already_queued" | "released">>;
  release(hold: RawIngestionHold): Promise<boolean>;
  claimDue(limit: number): Promise<RawIngestionHold[]>;
}

export const RAW_INGESTION_PUT_TIMEOUT_MS = 30_000;
const HOLD_SECONDS = 180;

type ExistingAdmission = RawIngestionHold & {
  project_id: string;
  event_id: string;
  state: "held" | "queued";
};

async function lockAccount(tx: Queryable, organizationId: string): Promise<void> {
  await tx.query("SELECT id FROM organizations WHERE id=$1 FOR NO KEY UPDATE", [organizationId]);
}

export async function readRawIngestionUsage(
  tx: Queryable,
  organizationId: string,
  window: BillingUsageWindow,
  plan: string
): Promise<number> {
  // Fast path: once org_usage_counters is seeded for the active billing window,
  // reserve() maintains it atomically under lockAccount(). Avoid a 3-table
  // incident_events join on every ingestion request.
  const counterResult = await tx.query<{ raw_ingested_events: number | string }>(
    `SELECT raw_ingested_events
     FROM org_usage_counters
     WHERE organization_id=$1 AND period_starts_at=$2::timestamptz
     LIMIT 1`,
    [organizationId, window.starts_at]
  );
  if (counterResult.rows[0] !== undefined) {
    return Number(counterResult.rows[0].raw_ingested_events ?? 0);
  }

  const predicate = buildBillableIncidentEventsPredicateSql({
    planSql: "$4::text",
    eventClassSql: "ie.event_class"
  });
  const result = await tx.query<{ count: number }>(
    `SELECT count(*)::int AS count
     FROM incident_events ie
     JOIN incidents i ON i.id=ie.incident_id
     JOIN projects p ON p.id=i.project_id
     WHERE p.organization_id=$1
       AND (${predicate})
       AND ie.occurred_at >= $2::timestamptz
       AND ie.occurred_at < $3::timestamptz`,
    [organizationId, window.starts_at, window.ends_at, plan]
  );
  return result.rows[0]?.count ?? 0;
}

export function createPostgresRawIngestionAdmissionStore(
  db: Queryable
): RawIngestionAdmissionStore {
  return {
    async reserve(organizationId, candidates) {
      return runInTransaction(db, async (tx) => {
        await lockAccount(tx, organizationId);
        const clock = await tx.query<{ now: Date }>("SELECT clock_timestamp() AS now", []);
        const now = clock.rows[0]?.now;
        if (now === undefined) throw new Error("raw_admission_clock_unavailable");
        const context = await readBillingUsageContext(tx, { organization_id: organizationId, now });
        if (context === null) throw new Error("raw_admission_billing_unavailable");

        const allowance = {
          ...context.usageWindow,
          used: await readRawIngestionUsage(tx, organizationId, context.usageWindow, context.plan),
          limit: context.capabilities.monthly_raw_ingested_events * context.totalCapacityUnits
        };
        const prior = await tx.query<ExistingAdmission>(
          `WITH requested AS (
             SELECT * FROM unnest($2::uuid[],$3::uuid[]) AS requested(project_id,event_id)
           )
           SELECT a.id,a.organization_id,a.project_id,a.event_id,a.state,a.job,a.body_sha256
           FROM raw_ingestion_admissions a JOIN requested r USING (project_id,event_id)
           WHERE a.organization_id=$1
           UNION ALL
           SELECT NULL,$1,pe.project_id,pe.event_id,'queued',NULL,NULL
           FROM processed_events pe JOIN requested r USING (project_id,event_id)
           JOIN projects p ON p.id=pe.project_id AND p.organization_id=$1`,
          [
            organizationId,
            candidates.map((e) => e.job.project_id),
            candidates.map((e) => e.job.event_id)
          ]
        );
        const claimKey = (job: Pick<NormalizeEventsJob, "project_id" | "event_id">): string =>
          `${job.project_id}:${job.event_id}`;
        const existing = new Map(prior.rows.map((row) => [claimKey(row), row]));
        const decisions: RawIngestionDecision[] = [];
        const newHolds: RawIngestionHold[] = [];
        for (const candidate of candidates) {
          const key = claimKey(candidate.job);
          const settled = existing.get(key);
          if (settled !== undefined) {
            decisions.push(
              settled.state === "queued"
                ? { kind: "already_queued" }
                : settled.body_sha256 === candidate.body_sha256
                  ? { kind: "held", admission: settled }
                  : { kind: "conflict" }
            );
          } else if (!countsTowardMonthlyIngestAllowance(context.plan, candidate.event_class)) {
            decisions.push({ kind: "unmetered" });
          } else if (allowance.used + newHolds.length >= allowance.limit) {
            decisions.push({ kind: "quota" });
          } else {
            const id = randomUUID();
            const job = {
              ...candidate.job,
              object_key: candidate.job.object_key.replace(/\.json\.gz$/, `.${id}.json.gz`)
            };
            const hold = {
              id,
              organization_id: organizationId,
              job,
              body_sha256: candidate.body_sha256
            };
            newHolds.push(hold);
            decisions.push({ kind: "held", admission: hold, new_reservation: true });
            existing.set(key, {
              ...hold,
              project_id: job.project_id,
              event_id: job.event_id,
              state: "held"
            });
          }
        }
        if (newHolds.length === 0) return { allowance, decisions };

        const inserted = await tx.query<{ id: string }>(
          `WITH scoped_projects AS MATERIALIZED (
                SELECT id FROM projects WHERE organization_id=$1
                  AND id=ANY($4::uuid[]) ORDER BY id FOR KEY SHARE
              )
            INSERT INTO raw_ingestion_admissions(id,organization_id,project_id,event_id,period_starts_at,
              job,body_sha256,expires_at,reconcile_after)
            SELECT r.id,$1,r.project_id,r.event_id,$2::timestamptz,r.job,r.body_sha256,
              clock_timestamp()+make_interval(secs=>$3),clock_timestamp()+make_interval(secs=>$3)
            FROM unnest($5::uuid[],$4::uuid[],$6::uuid[],$7::jsonb[],$8::text[])
              AS r(id,project_id,event_id,job,body_sha256)
            JOIN scoped_projects p ON p.id=r.project_id RETURNING raw_ingestion_admissions.id`,
          [
            organizationId,
            allowance.starts_at,
            HOLD_SECONDS,
            newHolds.map((hold) => hold.job.project_id),
            newHolds.map((hold) => hold.id),
            newHolds.map((hold) => hold.job.event_id),
            newHolds.map((hold) => JSON.stringify(hold.job)),
            newHolds.map((hold) => hold.body_sha256)
          ]
        );
        if (inserted.rows.length !== newHolds.length)
          throw new Error("raw_admission_origin_unavailable");
        await tx.query(
          `INSERT INTO org_usage_counters(organization_id,period_starts_at,raw_ingested_events)
            VALUES($1,$2,$3)
            ON CONFLICT(organization_id,period_starts_at) DO UPDATE
              SET raw_ingested_events=GREATEST(org_usage_counters.raw_ingested_events+$4,$3),
                updated_at=clock_timestamp()`,
          [organizationId, allowance.starts_at, allowance.used + newHolds.length, newHolds.length]
        );
        return { allowance, decisions };
      });
    },
    async mayWrite(hold) {
      const result = await db.query<{ id: string }>(
        `SELECT id FROM raw_ingestion_admissions
          WHERE id=$1 AND state='held' AND expires_at>clock_timestamp()+interval '1 minute'`,
        [hold.id]
      );
      return result.rows[0] !== undefined;
    },
    async isQueued(hold) {
      const result = await db.query<{ id: string }>(
        "SELECT id FROM raw_ingestion_admissions WHERE id=$1 AND state='queued'",
        [hold.id]
      );
      return result.rows[0] !== undefined;
    },
    async commit(hold) {
      return runInTransaction(db, async (tx) => {
        await lockAccount(tx, hold.organization_id);
        const existing = await tx.query<{
          state: "held" | "queued";
          job: NormalizeEventsJob;
          period_starts_at: string;
        }>(
          `SELECT state,job,period_starts_at::text FROM raw_ingestion_admissions
            WHERE id=$1 AND organization_id=$2 FOR UPDATE`,
          [hold.id, hold.organization_id]
        );
        const row = existing.rows[0];
        if (row === undefined) return "released";
        if (row.state === "queued") return "already_queued";
        const scope = await tx.query<{ id: string }>(
          "SELECT id FROM projects WHERE id=$1 AND organization_id=$2 FOR KEY SHARE",
          [row.job.project_id, hold.organization_id]
        );
        if (scope.rows[0] === undefined) {
          await releaseRawIngestionHold(tx, hold);
          return "released";
        }
        await createWorkerJobStore(tx).enqueue("normalize-events", row.job);
        await tx.query(
          `UPDATE raw_ingestion_admissions SET state='queued',job=NULL,body_sha256=NULL WHERE id=$1`,
          [hold.id]
        );
        await tx.query(
          `INSERT INTO project_usage_counters(project_id,period_starts_at,raw_ingested_events)
            VALUES($1,$2,1) ON CONFLICT(project_id,period_starts_at) DO UPDATE
            SET raw_ingested_events=project_usage_counters.raw_ingested_events+1,updated_at=clock_timestamp()`,
          [row.job.project_id, row.period_starts_at]
        );
        return "queued";
      });
    },
    async commitBatch(holds) {
      if (holds.length === 0) return [];
      if (holds.length === 1) return [await this.commit(holds[0]!)];
      const outcomes = new Array<"queued" | "already_queued" | "released">(holds.length).fill(
        "released"
      );
      const byOrg = new Map<string, Array<{ index: number; hold: RawIngestionHold }>>();
      holds.forEach((hold, index) => {
        const list = byOrg.get(hold.organization_id) ?? [];
        list.push({ index, hold });
        byOrg.set(hold.organization_id, list);
      });

      for (const [organizationId, entries] of byOrg) {
        await runInTransaction(db, async (tx) => {
          await lockAccount(tx, organizationId);
          const uniqueIds = [...new Set(entries.map(({ hold }) => hold.id))];
          const existing = await tx.query<{
            id: string;
            state: "held" | "queued";
            job: NormalizeEventsJob | null;
            period_starts_at: string;
          }>(
            `SELECT id::text AS id, state, job, period_starts_at::text
             FROM raw_ingestion_admissions
             WHERE id = ANY($1::uuid[]) AND organization_id = $2
             ORDER BY id
             FOR UPDATE`,
            [uniqueIds, organizationId]
          );
          const rowById = new Map(existing.rows.map((row) => [row.id, row]));

          const heldProjectIds = [
            ...new Set(
              existing.rows
                .filter((row) => row.state === "held" && row.job !== null)
                .map((row) => row.job!.project_id)
            )
          ];
          const validProjects =
            heldProjectIds.length === 0
              ? new Set<string>()
              : new Set(
                  (
                    await tx.query<{ id: string }>(
                      `SELECT id::text AS id
                       FROM projects
                       WHERE id = ANY($1::uuid[]) AND organization_id = $2
                       ORDER BY id
                       FOR KEY SHARE`,
                      [heldProjectIds, organizationId]
                    )
                  ).rows.map((row) => row.id)
                );

          const toCommit: Array<{
            id: string;
            job: NormalizeEventsJob;
            period_starts_at: string;
          }> = [];
          const seenHeldIds = new Set<string>();
          for (const { index, hold } of entries) {
            const row = rowById.get(hold.id);
            if (row === undefined) {
              outcomes[index] = "released";
              continue;
            }
            if (row.state === "queued" || seenHeldIds.has(hold.id)) {
              outcomes[index] = "already_queued";
              continue;
            }
            if (row.job === null || !validProjects.has(row.job.project_id)) {
              await releaseRawIngestionHold(tx, hold);
              rowById.delete(hold.id);
              outcomes[index] = "released";
              continue;
            }
            seenHeldIds.add(hold.id);
            toCommit.push({ id: row.id, job: row.job, period_starts_at: row.period_starts_at });
            outcomes[index] = "queued";
          }

          if (toCommit.length === 0) return;
          const jobStore = createWorkerJobStore(tx);
          if (jobStore.enqueueBatch !== undefined) {
            await jobStore.enqueueBatch(
              toCommit.map((entry) => ({ name: "normalize-events", input: entry.job }))
            );
          } else {
            for (const entry of toCommit) {
              await jobStore.enqueue("normalize-events", entry.job);
            }
          }
          await tx.query(
            `UPDATE raw_ingestion_admissions
             SET state='queued', job=NULL, body_sha256=NULL
             WHERE id = ANY($1::uuid[])`,
            [toCommit.map((entry) => entry.id)]
          );
          const counterIncrements = new Map<
            string,
            { project_id: string; period_starts_at: string; delta: number }
          >();
          for (const entry of toCommit) {
            const key = `${entry.job.project_id}\0${entry.period_starts_at}`;
            const current = counterIncrements.get(key);
            if (current === undefined) {
              counterIncrements.set(key, {
                project_id: entry.job.project_id,
                period_starts_at: entry.period_starts_at,
                delta: 1
              });
            } else {
              current.delta += 1;
            }
          }
          const counters = [...counterIncrements.values()];
          await tx.query(
            `INSERT INTO project_usage_counters(project_id, period_starts_at, raw_ingested_events)
             SELECT c.project_id, c.period_starts_at, c.delta
             FROM unnest($1::uuid[], $2::timestamptz[], $3::int[])
               AS c(project_id, period_starts_at, delta)
             ON CONFLICT(project_id, period_starts_at) DO UPDATE
               SET raw_ingested_events = project_usage_counters.raw_ingested_events + EXCLUDED.raw_ingested_events,
                   updated_at = clock_timestamp()`,
            [
              counters.map((c) => c.project_id),
              counters.map((c) => c.period_starts_at),
              counters.map((c) => c.delta)
            ]
          );
        });
      }
      return outcomes;
    },
    async release(hold) {
      return runInTransaction(db, async (tx) => {
        await lockAccount(tx, hold.organization_id);
        const due = await tx.query<{ id: string }>(
          "SELECT id FROM raw_ingestion_admissions WHERE id=$1 AND expires_at<=clock_timestamp() FOR UPDATE",
          [hold.id]
        );
        if (due.rows[0] === undefined) return false;
        const released = await releaseRawIngestionHold(tx, hold);
        if (released) {
          await createWorkerJobStore(tx).enqueue("delete-retained-object", {
            project_id: hold.job.project_id,
            key: hold.job.object_key
          });
        }
        return released;
      });
    },
    async claimDue(limit) {
      const result = await db.query<RawIngestionHold>(
        `WITH due AS (
           SELECT id FROM raw_ingestion_admissions
           WHERE state='held' AND expires_at<=clock_timestamp() AND reconcile_after<=clock_timestamp()
           ORDER BY reconcile_after,id LIMIT $1 FOR UPDATE SKIP LOCKED
         )
         UPDATE raw_ingestion_admissions a SET reconcile_after=clock_timestamp()+interval '1 minute'
         FROM due WHERE a.id=due.id
         RETURNING a.id,a.organization_id,a.job,a.body_sha256`,
        [limit]
      );
      return result.rows;
    }
  };
}

async function releaseRawIngestionHold(tx: Queryable, hold: RawIngestionHold): Promise<boolean> {
  const result = await tx.query<{ id: string }>(
    `WITH released AS (
        DELETE FROM raw_ingestion_admissions WHERE id=$1 AND organization_id=$2 AND state='held'
        RETURNING id,organization_id,period_starts_at
      ), decremented AS (
        UPDATE org_usage_counters u SET raw_ingested_events=GREATEST(0,u.raw_ingested_events-1),
          updated_at=clock_timestamp()
        FROM released r WHERE u.organization_id=r.organization_id AND u.period_starts_at=r.period_starts_at
      ) SELECT id FROM released`,
    [hold.id, hold.organization_id]
  );
  return result.rows[0] !== undefined;
}
