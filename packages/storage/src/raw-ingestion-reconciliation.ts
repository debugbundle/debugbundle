import { createHash } from "node:crypto";
import { EVENT_INGESTION_MAX_BODY_BYTES } from "../../shared-types/src/index.js";
import { isObjectMissing } from "./object-store-errors.js";
import type { ObjectStoreReader } from "./object-store-types.js";
import type { RawIngestionAdmissionStore } from "./raw-ingestion-admission.js";

export async function reconcileRawIngestionAdmissions(
  store: RawIngestionAdmissionStore,
  objects: ObjectStoreReader
): Promise<void> {
  const holds = await store.claimDue(20);
  const results = await Promise.allSettled(
    holds.map(async (hold) => {
      let body: Buffer;
      try {
        body = await objects.getObject({
          key: hold.job.object_key,
          maxBytes: EVENT_INGESTION_MAX_BODY_BYTES + 4096,
          timeoutMs: 10_000
        });
      } catch (error) {
        if (!isObjectMissing(error)) throw error;
        await store.release(hold);
        return;
      }
      if (createHash("sha256").update(body).digest("hex") === hold.body_sha256) {
        await store.commit(hold);
      } else {
        await store.release(hold);
      }
    })
  );
  if (results.some((result) => result.status === "rejected")) {
    throw new Error("raw_admission_reconciliation_retry");
  }
}
