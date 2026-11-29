import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { createPostgresMetadataStore } from "../../packages/storage/src/index.js";
import { createObjectNamespaceCleanup } from "../../packages/storage/src/object-namespace-cleanup.js";
import { fenceObjectNamespaceWrites } from "../../packages/storage/src/object-namespace-writer.js";
import { createPostgresRawIngestionAdmissionStore } from "../../packages/storage/src/raw-ingestion-admission.js";
import type {
  ObjectStoreClient,
  ObjectStoreReader,
  ObjectStorePrefixDeleter
} from "../../packages/storage/src/object-store-types.js";
import { seedConsolidationProjects } from "./consolidation-projects.js";
import { createQueryable, seedOwnedProject } from "./integration-setup.js";

export type NamespaceTestObjects = ObjectStoreClient &
  ObjectStoreReader &
  Required<Pick<ObjectStorePrefixDeleter, "deletePrefixPage">>;

/** Run the same durable state assertions with real S3 and the database-only transport. */
export function registerObjectNamespaceDeletionCases(
  pool: Pool,
  objects: NamespaceTestObjects
): void {
  const db = createQueryable(pool);
  it("reconciles a pending charge once when deleting merged origins with a writer in flight", async () => {
    const merged = await seedConsolidationProjects(pool, db);
    const neighbor = await seedConsolidationProjects(pool, db);
    await merged.consolidate();
    const admissions = createPostgresRawIngestionAdmissionStore(db);
    const payload = { body: Buffer.from("{}"), contentType: "application/json" };
    const eventId = randomUUID();
    const candidate = (projectId: string) => ({
      event_class: "incident_signal" as const,
      body_sha256: createHash("sha256").update(payload.body).digest("hex"),
      job: {
        project_id: projectId,
        event_id: eventId,
        object_key: `raw-events/${projectId}/${eventId}.json.gz`
      }
    });
    const reserve = async (organization: string, project: string) => {
      const { decisions } = await admissions.reserve(organization, [candidate(project)]);
      const first = decisions[0];
      if (first?.kind !== "held") throw new Error("fixture_expected_hold");
      return first.admission;
    };
    const pending = await reserve(merged.organizationId, merged.target);
    const independent = await reserve(neighbor.organizationId, neighbor.target);
    const writer = fenceObjectNamespaceWrites(db, objects);
    const sourceKey = candidate(merged.source).job.object_key;
    for (const key of [sourceKey, pending.job.object_key, independent.job.object_key]) {
      await writer.putObject({ ...payload, key });
    }
    expect(await admissions.commit(independent)).toBe("queued");
    const metadata = createPostgresMetadataStore(db);
    await expect(
      metadata.deleteProjectForUser!({
        user_id: merged.userId,
        project_id: merged.target
      })
    ).resolves.not.toBeNull();
    await writer.putObject({ ...payload, key: pending.job.object_key });
    const restarted = createPostgresRawIngestionAdmissionStore(db);
    expect(await Promise.all([admissions.commit(pending), restarted.commit(pending)])).toEqual([
      "released",
      "released"
    ]);
    expect((await restarted.reserve(merged.organizationId, [])).allowance.used).toBe(0);
    expect((await restarted.reserve(neighbor.organizationId, [])).allowance.used).toBe(1);
    expect(await restarted.commit(independent)).toBe("already_queued");
    const queued = await pool.query<{ project_id: string }>(
      "SELECT project_id FROM worker_jobs WHERE job_name='normalize-events' AND payload->>'event_id'=$1",
      [eventId]
    );
    expect(queued.rows).toEqual([{ project_id: neighbor.target }]);

    const origins = [merged.source, merged.target];
    const onFailure = vi.fn();
    const cleanup = createObjectNamespaceCleanup({ db, objects, onFailure });
    for (let step = 0; step < 60; step++) {
      await pool.query(
        "UPDATE object_namespace_deletions SET next_attempt_at=clock_timestamp() WHERE scope_id=ANY($1::uuid[]) AND completed_at IS NULL",
        [origins]
      );
      if (!(await cleanup()).processed) break;
    }
    const receipts = await pool.query<{ scope_id: string }>(
      "SELECT scope_id FROM object_namespace_deletions WHERE scope_id=ANY($1::uuid[]) AND completed_at IS NOT NULL",
      [origins]
    );
    expect(onFailure).not.toHaveBeenCalled();
    expect(receipts.rows.map((row) => row.scope_id).sort()).toEqual(origins.sort());
    const freshWriter = fenceObjectNamespaceWrites(db, objects);
    for (const key of [sourceKey, pending.job.object_key]) {
      await expect(freshWriter.putObject({ ...payload, key })).rejects.toThrow(
        "object_namespace_deleted"
      );
      await expect(objects.getObject({ key })).rejects.toThrow("s3_object_not_found");
    }
    await expect(objects.getObject({ key: independent.job.object_key })).resolves.toEqual(
      payload.body
    );
  });

  it("retains the cleanup obligation across deletion and clears late writes without touching a neighbor", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const neighborId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Object deletion",
      organizationSlug: `object-deletion-${organizationId}`,
      projectName: "Delete me",
      projectSlug: `delete-me-${projectId}`,
      organizationPlan: "team"
    });
    const key = `raw-events/${projectId}/event.json`;
    const neighborKey = `raw-events/${neighborId}/event.json`;
    const payload = { body: Buffer.from("{}"), contentType: "application/json" };
    const writer = fenceObjectNamespaceWrites(db, objects);
    await writer.putObject({ ...payload, key });
    await objects.putObject({ ...payload, key: neighborKey });
    const metadata = createPostgresMetadataStore(db);
    await expect(
      metadata.deleteProjectForUser!({ user_id: ownerUserId, project_id: projectId })
    ).resolves.not.toBeNull();

    const receipt = await pool.query<{ next_attempt_at: Date }>(
      "SELECT next_attempt_at FROM object_namespace_deletions WHERE scope_kind='project' AND scope_id=$1",
      [projectId]
    );
    expect(receipt.rows[0]?.next_attempt_at.getTime()).toBeGreaterThan(Date.now() + 120_000);
    await expect(
      fenceObjectNamespaceWrites(db, objects).putObject({ ...payload, key })
    ).rejects.toThrow("object_namespace_deleted");
    await writer.putObject({ ...payload, key });
    const onFailure = vi.fn();
    const failingCleanup = createObjectNamespaceCleanup({
      db,
      objects: {
        deletePrefixPage: vi.fn().mockRejectedValue(new Error("s3_batch_delete_incomplete"))
      },
      onFailure
    });
    await pool.query(
      "UPDATE object_namespace_deletions SET next_attempt_at=clock_timestamp() WHERE scope_id=$1",
      [projectId]
    );
    expect((await failingCleanup()).processed).toBe(true);
    const pending = await pool.query(
      "SELECT completed_at, last_error FROM object_namespace_deletions WHERE scope_id=$1",
      [projectId]
    );
    expect(pending.rows[0]).toEqual({ completed_at: null, last_error: "object_cleanup_failed" });
    expect(onFailure).toHaveBeenCalledWith({ scopeKind: "project", attempts: 1 });
    onFailure.mockClear();

    const cleanup = createObjectNamespaceCleanup({ db, objects, onFailure });
    for (let step = 0; step < 20; step += 1) {
      // Advance the claim and verification clocks in this disposable database.
      await pool.query(
        "UPDATE object_namespace_deletions SET next_attempt_at=clock_timestamp() WHERE scope_id=$1 AND completed_at IS NULL",
        [projectId]
      );
      if (!(await cleanup()).processed) break;
    }
    expect(onFailure).not.toHaveBeenCalled();
    const completed = await pool.query(
      "SELECT completed_at IS NOT NULL AS complete FROM object_namespace_deletions WHERE scope_id=$1",
      [projectId]
    );
    expect(completed.rows[0]).toEqual({ complete: true });
    await expect(objects.getObject({ key })).rejects.toThrow();
    await expect(objects.getObject({ key: neighborKey })).resolves.toEqual(payload.body);
  });
}
