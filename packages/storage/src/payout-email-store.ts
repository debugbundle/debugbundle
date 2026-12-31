import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  PayoutEmailPayloadSchema,
  PayoutEmailDeliverySummarySchema,
  type PayoutEmailPayload,
  type PayoutEmailDeliverySummary
} from "../../referrals/src/payout-evidence-contracts.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

export type PayoutEmailClaim = {
  id: string;
  batch_id: string;
  token: string;
  attempt: number;
  payload: PayoutEmailPayload;
};

/** Queue a payout notification atomically inside the caller's financial transaction.
 * Duplicate batch_id + kind + dedupe_key inserts are idempotent. */
export async function queuePayoutEmail(
  tx: Queryable,
  input: {
    batch_id: string;
    partner_id: string;
    user_id: string | null;
    dedupe_key: string;
    payload: PayoutEmailPayload;
  }
): Promise<string> {
  const payload = PayoutEmailPayloadSchema.parse(input.payload);
  const id = randomUUID();
  const inserted = (
    await tx.query<{ id: string }>(
      `INSERT INTO referral_payout_email_deliveries(id,batch_id,partner_id,user_id,kind,dedupe_key,payload)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
       ON CONFLICT(batch_id,kind,dedupe_key) DO NOTHING RETURNING id`,
      [
        id,
        input.batch_id,
        input.partner_id,
        input.user_id,
        payload.kind,
        input.dedupe_key,
        JSON.stringify(payload)
      ]
    )
  ).rows[0];
  if (inserted) return inserted.id;
  return (
    await tx.query<{ id: string }>(
      `SELECT id FROM referral_payout_email_deliveries WHERE batch_id=$1 AND kind=$2 AND dedupe_key=$3`,
      [input.batch_id, payload.kind, input.dedupe_key]
    )
  ).rows[0]!.id;
}

export interface PayoutEmailStore {
  claim(): Promise<PayoutEmailClaim | null>;
  start(claim: PayoutEmailClaim): Promise<string | null>;
  finish(
    claim: PayoutEmailClaim,
    result: { state: "sent" | "rejected" | "uncertain"; provider_message_id?: string | null }
  ): Promise<void>;
  listForBatch(batchId: string): Promise<PayoutEmailDeliverySummary[]>;
  resendForBatch(batchId: string): Promise<PayoutEmailDeliverySummary>;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number") return new Date(value).toISOString();
  throw new Error("invalid_timestamp");
}

function toIsoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : toIso(value);
}

function mapDelivery(row: Record<string, unknown>): PayoutEmailDeliverySummary {
  return PayoutEmailDeliverySummarySchema.parse({
    delivery_id: row["id"],
    kind: row["kind"],
    status: row["status"],
    attempt: Number(row["attempt"]),
    reason: row["reason"] ?? null,
    created_at: toIso(row["created_at"]),
    sent_at: toIsoOrNull(row["sent_at"])
  });
}

export function createPayoutEmailStore(db: Queryable): PayoutEmailStore {
  return {
    async claim(): Promise<PayoutEmailClaim | null> {
      return runInTransaction(db, async (tx) => {
        await tx.query(
          `WITH stale AS (SELECT id FROM referral_payout_email_deliveries
            WHERE status IN ('claimed','sending') AND lease_until<=clock_timestamp()
            ORDER BY lease_until,id LIMIT 100 FOR UPDATE SKIP LOCKED)
          UPDATE referral_payout_email_deliveries d
            SET status=CASE WHEN d.status='sending' THEN 'uncertain' ELSE 'queued' END,
                reason=CASE WHEN d.status='sending' THEN 'send_acknowledgement_missing' ELSE 'claim_expired' END,
                token=NULL,lease_until=NULL
          FROM stale WHERE d.id=stale.id`,
          []
        );
        await tx.query(
          `WITH expired AS (SELECT id FROM referral_payout_email_deliveries
            WHERE status='queued' AND created_at<clock_timestamp()-interval '14 days'
            LIMIT 100 FOR UPDATE SKIP LOCKED)
          UPDATE referral_payout_email_deliveries d
            SET status='skipped',reason='notification_expired'
          FROM expired WHERE d.id=expired.id`,
          []
        );
        const token = randomUUID();
        const row = (
          await tx.query<{
            id: string;
            batch_id: string;
            token: string;
            attempt: number;
            payload: unknown;
          }>(
            `WITH due AS (SELECT id FROM referral_payout_email_deliveries
              WHERE status='queued' AND next_attempt_at<=clock_timestamp()
              ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED)
            UPDATE referral_payout_email_deliveries d
              SET status='claimed',token=$1,attempt=attempt+1,lease_until=clock_timestamp()+interval '2 minutes'
            FROM due WHERE d.id=due.id RETURNING d.id,d.batch_id,d.token,d.attempt,d.payload`,
            [token]
          )
        ).rows[0];
        if (!row) return null;
        const parsed = PayoutEmailPayloadSchema.safeParse(row.payload);
        if (!parsed.success) {
          await tx.query(
            `UPDATE referral_payout_email_deliveries
              SET status='failed',reason='invalid_payload',token=NULL,lease_until=NULL WHERE id=$1`,
            [row.id]
          );
          return null;
        }
        return { ...row, payload: parsed.data };
      });
    },
    async start(claim: PayoutEmailClaim): Promise<string | null> {
      z.uuid().parse(claim.id);
      z.uuid().parse(claim.token);
      return runInTransaction(db, async (tx) => {
        const row = (
          await tx.query<{ email: string; user_id: string }>(
            `SELECT u.email,u.id AS user_id
             FROM referral_payout_email_deliveries d
             JOIN referral_partners p ON p.id=d.partner_id
             JOIN users u ON u.id=p.user_id AND u.email_verified_at IS NOT NULL
             WHERE d.id=$1 AND d.token=$2 AND d.status='claimed' AND d.lease_until>clock_timestamp()
               AND (d.user_id IS NULL OR d.user_id=p.user_id)
             FOR SHARE OF u,p`,
            [claim.id, claim.token]
          )
        ).rows[0];
        if (!row || !z.email().safeParse(row.email).success) {
          await tx.query(
            `UPDATE referral_payout_email_deliveries
              SET status='skipped',reason='recipient_unavailable',token=NULL,lease_until=NULL
              WHERE id=$1 AND token=$2 AND status='claimed'`,
            [claim.id, claim.token]
          );
          return null;
        }
        const sent = await tx.query(
          `UPDATE referral_payout_email_deliveries
            SET status='sending',lease_until=clock_timestamp()+interval '2 minutes'
            WHERE id=$1 AND token=$2 AND status='claimed' AND lease_until>clock_timestamp()
            RETURNING id`,
          [claim.id, claim.token]
        );
        return sent.rows.length ? row.email : null;
      });
    },
    async finish(
      claim: PayoutEmailClaim,
      result: { state: "sent" | "rejected" | "uncertain"; provider_message_id?: string | null }
    ): Promise<void> {
      const provider = z
        .string()
        .regex(/^[A-Za-z0-9:_-]{1,255}$/)
        .nullish()
        .parse(result.provider_message_id);
      await db.query(
        `UPDATE referral_payout_email_deliveries SET
          status=CASE WHEN $3='sent' THEN 'sent' WHEN $3='uncertain' THEN 'uncertain' WHEN attempt>=5 THEN 'failed' ELSE 'queued' END,
          reason=CASE WHEN $3='sent' THEN NULL ELSE $3 END,
          sent_at=CASE WHEN $3='sent' THEN clock_timestamp() ELSE NULL END,
          provider_message_id=$4,
          next_attempt_at=clock_timestamp()+make_interval(secs=>LEAST(3600,30*power(4,LEAST(attempt-1,4)))::integer),
          token=NULL,lease_until=NULL
        WHERE id=$1 AND token=$2 AND status='sending'`,
        [claim.id, claim.token, result.state, provider ?? null]
      );
    },
    async listForBatch(batchId: string): Promise<PayoutEmailDeliverySummary[]> {
      z.uuid().parse(batchId);
      const rows = (
        await db.query<Record<string, unknown>>(
          `SELECT id,kind,status,attempt,reason,created_at::text,sent_at::text
           FROM referral_payout_email_deliveries
           WHERE batch_id=$1 ORDER BY created_at DESC,id DESC LIMIT 10`,
          [batchId]
        )
      ).rows;
      return rows.map(mapDelivery);
    },
    async resendForBatch(batchId: string): Promise<PayoutEmailDeliverySummary> {
      z.uuid().parse(batchId);
      return runInTransaction(db, async (tx) => {
        const latest = (
          await tx.query<Record<string, unknown>>(
            `SELECT d.id,d.batch_id,d.partner_id,d.user_id,d.kind,d.payload,d.status,d.attempt,d.reason,d.created_at::text,d.sent_at::text
             FROM referral_payout_email_deliveries d
             WHERE d.batch_id=$1 ORDER BY d.created_at DESC,d.id DESC LIMIT 1 FOR UPDATE`,
            [batchId]
          )
        ).rows[0];
        if (!latest) throw new Error("payout_email_not_found");
        const status = String(latest["status"]);
        // Never blindly resend an uncertain delivery or an already queued/sent notification.
        if (status === "uncertain") throw new Error("payout_email_uncertain");
        if (status === "sent") throw new Error("payout_email_already_sent");
        if (status === "queued" || status === "claimed" || status === "sending") {
          return mapDelivery(latest);
        }
        const partner = (
          await tx.query<{ user_id: string | null }>(
            `SELECT p.user_id FROM referral_partners p
             JOIN users u ON u.id=p.user_id AND u.email_verified_at IS NOT NULL
             WHERE p.id=$1`,
            [latest["partner_id"]]
          )
        ).rows[0];
        if (!partner?.user_id) throw new Error("payout_recipient_unavailable");
        const id = randomUUID();
        const dedupeKey = `resend:${id}`;
        const row = (
          await tx.query<Record<string, unknown>>(
            `INSERT INTO referral_payout_email_deliveries(id,batch_id,partner_id,user_id,kind,dedupe_key,payload)
             VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
             RETURNING id,kind,status,attempt,reason,created_at::text,sent_at::text`,
            [
              id,
              latest["batch_id"],
              latest["partner_id"],
              partner.user_id,
              latest["kind"],
              dedupeKey,
              JSON.stringify(latest["payload"])
            ]
          )
        ).rows[0]!;
        return mapDelivery(row);
      });
    }
  };
}
