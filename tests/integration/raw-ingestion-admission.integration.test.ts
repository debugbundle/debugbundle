import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getTierCapabilities } from "../../packages/shared-types/src/tier-capabilities.js";
import { createPostgresRawIngestionAdmissionStore } from "../../packages/storage/src/raw-ingestion-admission.js";
import { reconcileRawIngestionAdmissions } from "../../packages/storage/src/raw-ingestion-reconciliation.js";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import { seedConsolidationProjects } from "../helpers/consolidation-projects.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration
} from "../helpers/integration-setup.js";

runIntegration("account raw ingestion admission", () => {
  const pool = createIntegrationPool();
  const db = createQueryable(pool);
  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });
  afterAll(async () => pool.end());

  it("holds the final unit across project writers, compensates an absent write and enqueues a winner once", async () => {
    const f = await seedConsolidationProjects(pool, db);
    const store = createPostgresRawIngestionAdmissionStore(db);
    const now = new Date();
    const startsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const tier = getTierCapabilities("team");
    const limit = tier.monthly_raw_ingested_events * tier.included_capacity_units;
    await pool.query(
      `INSERT INTO org_usage_counters(organization_id,period_starts_at,raw_ingested_events)
        VALUES($1,$2,$3)`,
      [f.organizationId, startsAt, limit - 1]
    );
    const candidate = (project_id: string) => ({
      event_class: "incident_signal" as const,
      body_sha256: "a".repeat(64),
      job: {
        event_id: randomUUID(),
        project_id,
        object_key: `raw-events/${project_id}/2026/11/27/01/${randomUUID()}.json.gz`
      }
    });
    const entries = [candidate(f.source), candidate(f.target)];
    const reserve = (e: (typeof entries)[number]) => store.reserve(f.organizationId, [e]);
    const results = await Promise.all(entries.map(reserve));
    expect(results.map((result) => result.decisions[0]?.kind).sort()).toEqual(["held", "quota"]);
    const [held] = results.flatMap((result) =>
      result.decisions.filter((decision) => decision.kind === "held")
    );
    if (held?.kind !== "held") throw new Error("fixture_missing_hold");
    await pool.query(
      "UPDATE raw_ingestion_admissions SET expires_at=clock_timestamp(),reconcile_after=clock_timestamp() WHERE id=$1",
      [held.admission.id]
    );
    const expired = (await store.claimDue(1))[0];
    expect(expired?.id).toBe(held.admission.id);
    expect(await store.release(expired!)).toBe(true);
    const retry = await reserve(entries[0]!);
    const accepted = retry.decisions[0];
    if (accepted?.kind !== "held") throw new Error("fixture_missing_retry");
    expect(await store.commit(accepted.admission)).toBe("queued");
    expect(await store.commit(accepted.admission)).toBe("already_queued");
    const replay = await reserve(entries[0]!);
    expect(replay.decisions[0]?.kind).toBe("already_queued");
    const queued = (
      await pool.query(
        "SELECT payload FROM worker_jobs WHERE job_name='normalize-events' AND project_id=$1",
        [entries[0]!.job.project_id]
      )
    ).rows;
    expect(queued).toEqual([
      { payload: expect.objectContaining({ event_id: entries[0]!.job.event_id }) }
    ]);
  });

  it("recovers a stored event after an acknowledgement loss while retaining an uncertain hold", async () => {
    const f = await seedConsolidationProjects(pool, db);
    const store = createPostgresRawIngestionAdmissionStore(db);
    const body = Buffer.from("protected fixture evidence");
    const eventId = randomUUID();
    const uncertainId = randomUUID();
    const candidate = (id: string) => ({
      body_sha256: createHash("sha256").update(body).digest("hex"),
      event_class: "incident_signal" as const,
      job: {
        event_id: id,
        project_id: f.source,
        object_key: `raw-events/${f.source}/2026/11/27/01/${id}.json.gz`
      }
    });
    const { decisions } = await store.reserve(f.organizationId, [
      candidate(eventId),
      candidate(uncertainId)
    ]);
    const holds = decisions.flatMap((decision) =>
      decision.kind === "held" ? [decision.admission] : []
    );
    expect(holds).toHaveLength(2);
    await pool.query(
      "UPDATE raw_ingestion_admissions SET expires_at=now(),reconcile_after=now() WHERE id=ANY($1::uuid[])",
      [holds.map((hold) => hold.id)]
    );
    await expect(
      reconcileRawIngestionAdmissions(store, {
        async getObject({ key }) {
          if (key === holds[0]?.job.object_key) return body;
          throw new Error("storage_unreachable");
        }
      })
    ).rejects.toThrow("raw_admission_reconciliation_retry");
    expect(await store.isQueued(holds[0]!)).toBe(true);
    expect(
      (await store.reserve(f.organizationId, [candidate(uncertainId)])).decisions[0]
    ).toMatchObject({
      kind: "held",
      admission: { id: holds[1]?.id }
    });
    await pool.query("UPDATE raw_ingestion_admissions SET reconcile_after=now() WHERE id=$1", [
      holds[1]?.id
    ]);
    await reconcileRawIngestionAdmissions(store, {
      getObject: async () => {
        throw new Error("s3_object_not_found");
      }
    });
    expect((await store.reserve(f.organizationId, [candidate(eventId)])).allowance.used).toBe(1);
  });
});
