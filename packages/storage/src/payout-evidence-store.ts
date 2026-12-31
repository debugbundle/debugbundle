import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  MAX_PAYOUT_EVIDENCE_BYTES,
  MAX_PAYOUT_EVIDENCE_PER_BATCH,
  PayoutEvidenceSummarySchema,
  detectPayoutEvidenceContentType,
  sanitizePayoutEvidenceFilename,
  type PayoutEvidenceContentType,
  type PayoutEvidenceSummary
} from "../../referrals/src/payout-evidence-contracts.js";
import type { ObjectStoreClient, ObjectStoreReader } from "./object-store-types.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

export interface PayoutEvidenceDownload {
  evidence: PayoutEvidenceSummary;
  body: Buffer;
}

export interface PayoutEvidenceStore {
  upload(input: {
    batch_id: string;
    operator_user_id: string;
    buffer: Buffer;
    filename?: string;
  }): Promise<PayoutEvidenceSummary>;
  remove(input: { batch_id: string; evidence_id: string; operator_user_id: string }): Promise<void>;
  list(batchId: string): Promise<PayoutEvidenceSummary[]>;
  download(input: {
    batch_id: string;
    evidence_id: string;
    actor_user_id: string;
    is_operator: boolean;
  }): Promise<PayoutEvidenceDownload>;
}

function mapSummary(row: Record<string, unknown>): PayoutEvidenceSummary {
  return PayoutEvidenceSummarySchema.parse({
    evidence_id: row["id"],
    batch_id: row["batch_id"],
    filename: row["filename"],
    content_type: row["content_type"],
    byte_size: Number(row["byte_size"]),
    sha256: row["sha256"],
    uploaded_at: new Date(String(row["uploaded_at"])).toISOString()
  });
}

export function buildPayoutEvidenceObjectKey(input: {
  partner_id: string;
  batch_id: string;
  evidence_id: string;
}): string {
  return `payout-evidence/${input.partner_id}/${input.batch_id}/${input.evidence_id}`;
}

/** S3-backed proof-of-payment store. Validates binary magic bytes and SHA-256
 * hashes; never writes S3 objects inside DB transactions. */
export function createPayoutEvidenceStore(input: {
  db: Queryable;
  objectStoreWriter: ObjectStoreClient;
  objectStoreReader: ObjectStoreReader;
}): PayoutEvidenceStore {
  const { db, objectStoreWriter, objectStoreReader } = input;
  return {
    async upload(raw) {
      const batchId = z.uuid().parse(raw.batch_id);
      const operatorId = z.uuid().parse(raw.operator_user_id);
      if (!Buffer.isBuffer(raw.buffer) || raw.buffer.length === 0) {
        throw new Error("payout_evidence_invalid");
      }
      if (raw.buffer.length > MAX_PAYOUT_EVIDENCE_BYTES) {
        throw new Error("payout_evidence_too_large");
      }
      const contentType: PayoutEvidenceContentType | null = detectPayoutEvidenceContentType(
        raw.buffer
      );
      if (contentType === null) {
        throw new Error("payout_evidence_unsupported_type");
      }
      const filename = sanitizePayoutEvidenceFilename(raw.filename, contentType);
      const sha256 = createHash("sha256").update(raw.buffer).digest("hex");

      const batch = (
        await db.query<{ partner_id: string; status: string; existing_count: string }>(
          `SELECT b.partner_id,b.status,
             (SELECT count(*)::text FROM referral_payout_evidence e
              WHERE e.batch_id=b.id AND e.removed_at IS NULL) AS existing_count
           FROM referral_payout_batches b WHERE b.id=$1`,
          [batchId]
        )
      ).rows[0];
      if (!batch) throw new Error("payout_not_found");
      if (batch.status === "cancelled") throw new Error("payout_cancelled");
      if (Number(batch.existing_count) >= MAX_PAYOUT_EVIDENCE_PER_BATCH) {
        throw new Error("payout_evidence_limit_reached");
      }

      const evidenceId = randomUUID();
      const objectKey = buildPayoutEvidenceObjectKey({
        partner_id: batch.partner_id,
        batch_id: batchId,
        evidence_id: evidenceId
      });

      await objectStoreWriter.putObject({
        key: objectKey,
        body: raw.buffer,
        contentType
      });

      try {
        return await runInTransaction(db, async (tx) => {
          const locked = (
            await tx.query<{ status: string }>(
              `SELECT status FROM referral_payout_batches WHERE id=$1 FOR UPDATE`,
              [batchId]
            )
          ).rows[0];
          if (!locked) throw new Error("payout_not_found");
          if (locked.status === "cancelled") throw new Error("payout_cancelled");
          const countRow = (
            await tx.query<{ total: string }>(
              `SELECT count(*)::text AS total FROM referral_payout_evidence
               WHERE batch_id=$1 AND removed_at IS NULL`,
              [batchId]
            )
          ).rows[0];
          if (Number(countRow?.total ?? 0) >= MAX_PAYOUT_EVIDENCE_PER_BATCH) {
            throw new Error("payout_evidence_limit_reached");
          }
          const inserted = (
            await tx.query<Record<string, unknown>>(
              `INSERT INTO referral_payout_evidence(id,batch_id,object_key,filename,content_type,byte_size,sha256,uploaded_by)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8)
               RETURNING id,batch_id,filename,content_type,byte_size,sha256,uploaded_at::text`,
              [
                evidenceId,
                batchId,
                objectKey,
                filename,
                contentType,
                raw.buffer.length,
                sha256,
                operatorId
              ]
            )
          ).rows[0]!;
          return mapSummary(inserted);
        });
      } catch (error) {
        await objectStoreWriter.deleteObject?.({ key: objectKey }).catch(() => undefined);
        throw error;
      }
    },

    async remove(raw) {
      const batchId = z.uuid().parse(raw.batch_id);
      const evidenceId = z.uuid().parse(raw.evidence_id);
      const operatorId = z.uuid().parse(raw.operator_user_id);
      const removedKey = await runInTransaction(db, async (tx) => {
        const row = (
          await tx.query<{ status: string; object_key: string; removed_at: string | null }>(
            `SELECT b.status,e.object_key,e.removed_at::text
             FROM referral_payout_evidence e
             JOIN referral_payout_batches b ON b.id=e.batch_id
             WHERE e.id=$1 AND e.batch_id=$2 FOR UPDATE OF b,e`,
            [evidenceId, batchId]
          )
        ).rows[0];
        if (!row || row.removed_at !== null) throw new Error("payout_evidence_not_found");
        if (row.status === "paid" || row.status === "cancelled") {
          throw new Error("payout_evidence_immutable");
        }
        await tx.query(
          `UPDATE referral_payout_evidence SET removed_at=now(),removed_by=$2
           WHERE id=$1 AND removed_at IS NULL`,
          [evidenceId, operatorId]
        );
        return row.object_key;
      });
      await objectStoreWriter.deleteObject?.({ key: removedKey }).catch(() => undefined);
    },

    async list(batchId) {
      z.uuid().parse(batchId);
      const rows = (
        await db.query<Record<string, unknown>>(
          `SELECT id,batch_id,filename,content_type,byte_size,sha256,uploaded_at::text
           FROM referral_payout_evidence
           WHERE batch_id=$1 AND removed_at IS NULL
           ORDER BY uploaded_at ASC,id ASC LIMIT $2`,
          [batchId, MAX_PAYOUT_EVIDENCE_PER_BATCH]
        )
      ).rows;
      return rows.map(mapSummary);
    },

    async download(raw) {
      const batchId = z.uuid().parse(raw.batch_id);
      const evidenceId = z.uuid().parse(raw.evidence_id);
      const actorUserId = z.uuid().parse(raw.actor_user_id);
      const row = (
        await db.query<
          Record<string, unknown> & { object_key: string; owner_user_id: string | null }
        >(
          `SELECT e.id,e.batch_id,e.object_key,e.filename,e.content_type,e.byte_size,e.sha256,e.uploaded_at::text,
             p.user_id AS owner_user_id
           FROM referral_payout_evidence e
           JOIN referral_payout_batches b ON b.id=e.batch_id
           JOIN referral_partners p ON p.id=b.partner_id
           WHERE e.id=$1 AND e.batch_id=$2 AND e.removed_at IS NULL`,
          [evidenceId, batchId]
        )
      ).rows[0];
      if (!row) throw new Error("payout_evidence_not_found");
      if (!raw.is_operator && row.owner_user_id !== actorUserId) {
        throw new Error("payout_evidence_not_found");
      }
      const evidence = mapSummary(row);
      const body = await objectStoreReader.getObject({
        key: row.object_key,
        maxBytes: MAX_PAYOUT_EVIDENCE_BYTES
      });
      const actualHash = createHash("sha256").update(body).digest("hex");
      if (actualHash !== evidence.sha256) {
        throw new Error("payout_evidence_corrupted");
      }
      return { evidence, body };
    }
  };
}
