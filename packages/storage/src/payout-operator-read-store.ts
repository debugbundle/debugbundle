import { z } from "zod";
import {
  CreatorEarningsBreakdownSchema,
  EnrichedPayoutSchema,
  OperatorHoldsSummarySchema,
  OperatorPartnerReadinessSchema,
  PayoutEmailDeliverySummarySchema,
  PayoutEvidenceSummarySchema,
  type CreatorEarningsBreakdown,
  type EnrichedPayout,
  type OperatorHoldsSummary,
  type OperatorPartnerReadiness
} from "../../referrals/src/payout-evidence-contracts.js";
import { PAYOUT_MINIMUM_USD_MINOR } from "../../referrals/src/payout-preferences.js";
import { PAYOUT_PROGRAMME_JOIN_SQL, REFERRAL_FINANCIAL_HOLD_SQL } from "./referral-payout-scope.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number") return new Date(value).toISOString();
  throw new Error("invalid_timestamp");
}

function toIsoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : toIso(value);
}

export interface PayoutOperatorReadStore {
  listPayoutDetails(input: {
    partner_id?: string;
    status?: "claimed" | "uncertain" | "paid" | "cancelled";
    limit: number;
    before?: string;
    includeOperatorFields: boolean;
  }): Promise<EnrichedPayout[]>;
  getPayoutDetail(batchId: string, includeOperatorFields: boolean): Promise<EnrichedPayout | null>;
  listOperatorPartnerReadiness(input: {
    now: string;
    limit: number;
    before?: string;
    readyOnly?: boolean;
  }): Promise<OperatorPartnerReadiness[]>;
  getCreatorEarningsBreakdown(userId: string, now: string): Promise<CreatorEarningsBreakdown>;
  listOperatorHolds(limit?: number): Promise<OperatorHoldsSummary>;
  dismissOrphanedReconciliationEvent(input: {
    event_id: string;
    operator_user_id: string;
    reason: string;
  }): Promise<void>;
}

const payoutSelectSql = `
  SELECT b.id AS batch_id,b.partner_id,p.code AS partner_code,
    (p.user_id IS NOT NULL) AS account_linked,
    b.currency,b.amount_minor::text,b.status,b.external_reference,
    b.claimed_at::text,b.paid_at::text,b.cancelled_at::text,b.cancellation_reason,
    b.settled_currency,b.settled_amount_minor::text,b.operator_note,
    i.programme_id,
    COALESCE(
      (SELECT v.name FROM offer_programme_versions v WHERE v.programme_id=i.programme_id ORDER BY v.revision DESC LIMIT 1),
      CASE WHEN i.programme_id IS NULL THEN 'Legacy Business referral' END
    ) AS programme_name,
    i.method,i.country,i.currency AS preferred_currency,i.masked_destination
  FROM referral_payout_batches b
  JOIN referral_partners p ON p.id=b.partner_id
  LEFT JOIN referral_payout_instructions i ON i.batch_id=b.id
`;

async function hydratePayoutRows(
  db: Queryable,
  rows: Record<string, unknown>[],
  includeOperatorFields: boolean
): Promise<EnrichedPayout[]> {
  if (!rows.length) return [];
  const batchIds = rows.map((row) => String(row["batch_id"]));
  const evidenceRows = (
    await db.query<Record<string, unknown>>(
      `SELECT id,batch_id,filename,content_type,byte_size,sha256,uploaded_at::text
       FROM referral_payout_evidence
       WHERE batch_id = ANY($1::uuid[]) AND removed_at IS NULL
       ORDER BY uploaded_at ASC,id ASC`,
      [batchIds]
    )
  ).rows;
  const evidenceByBatch = new Map<string, z.infer<typeof PayoutEvidenceSummarySchema>[]>();
  for (const row of evidenceRows) {
    const key = String(row["batch_id"]);
    const list = evidenceByBatch.get(key) ?? [];
    list.push(
      PayoutEvidenceSummarySchema.parse({
        evidence_id: row["id"],
        batch_id: row["batch_id"],
        filename: row["filename"],
        content_type: row["content_type"],
        byte_size: Number(row["byte_size"]),
        sha256: row["sha256"],
        uploaded_at: new Date(String(row["uploaded_at"])).toISOString()
      })
    );
    evidenceByBatch.set(key, list);
  }

  const emailsByBatch = new Map<string, z.infer<typeof PayoutEmailDeliverySummarySchema>[]>();
  if (includeOperatorFields) {
    const emailRows = (
      await db.query<Record<string, unknown>>(
        `SELECT id,batch_id,kind,status,attempt,reason,created_at::text,sent_at::text
         FROM referral_payout_email_deliveries
         WHERE batch_id = ANY($1::uuid[])
         ORDER BY created_at DESC,id DESC`,
        [batchIds]
      )
    ).rows;
    for (const row of emailRows) {
      const key = String(row["batch_id"]);
      const list = emailsByBatch.get(key) ?? [];
      if (list.length < 10) {
        list.push(
          PayoutEmailDeliverySummarySchema.parse({
            delivery_id: row["id"],
            kind: row["kind"],
            status: row["status"],
            attempt: Number(row["attempt"]),
            reason: row["reason"] ?? null,
            created_at: toIso(row["created_at"]),
            sent_at: toIsoOrNull(row["sent_at"])
          })
        );
      }
      emailsByBatch.set(key, list);
    }
  }

  return rows.map((row) =>
    EnrichedPayoutSchema.parse({
      batch_id: row["batch_id"],
      partner_id: row["partner_id"],
      ...(includeOperatorFields ? { partner_code: row["partner_code"] } : {}),
      currency: row["currency"],
      amount_minor: Number(row["amount_minor"]),
      status: row["status"],
      external_reference: row["external_reference"] ?? null,
      claimed_at: toIso(row["claimed_at"]),
      paid_at: toIsoOrNull(row["paid_at"]),
      cancelled_at: toIsoOrNull(row["cancelled_at"]),
      cancellation_reason: row["cancellation_reason"] ?? null,
      programme_id: row["programme_id"] ?? null,
      programme_name: row["programme_name"] ?? null,
      method: row["method"] ?? null,
      country: row["country"] ?? null,
      preferred_currency: row["preferred_currency"] ?? null,
      masked_destination: row["masked_destination"] ?? null,
      settled_currency: row["settled_currency"] ?? null,
      settled_amount_minor:
        row["settled_amount_minor"] !== null && row["settled_amount_minor"] !== undefined
          ? Number(row["settled_amount_minor"])
          : null,
      operator_note: row["operator_note"] ?? null,
      evidence: evidenceByBatch.get(String(row["batch_id"])) ?? [],
      ...(includeOperatorFields
        ? {
            email_deliveries: emailsByBatch.get(String(row["batch_id"])) ?? [],
            account_linked: row["account_linked"] === true
          }
        : {})
    })
  );
}

export function createPayoutOperatorReadStore(db: Queryable): PayoutOperatorReadStore {
  return {
    async listPayoutDetails(raw) {
      const input = z
        .object({
          partner_id: z.uuid().optional(),
          status: z.enum(["claimed", "uncertain", "paid", "cancelled"]).optional(),
          limit: z.number().int().min(1).max(100),
          before: z.uuid().optional(),
          includeOperatorFields: z.boolean()
        })
        .strict()
        .parse(raw);
      const rows = (
        await db.query<Record<string, unknown>>(
          `${payoutSelectSql}
           WHERE ($1::uuid IS NULL OR b.partner_id=$1)
             AND ($2::text IS NULL OR b.status=$2)
             AND ($3::uuid IS NULL OR (b.claimed_at,b.id)<(
               SELECT cursor.claimed_at,cursor.id FROM referral_payout_batches cursor
               WHERE cursor.id=$3 AND ($1::uuid IS NULL OR cursor.partner_id=$1)
             ))
           ORDER BY b.claimed_at DESC,b.id DESC LIMIT $4`,
          [input.partner_id ?? null, input.status ?? null, input.before ?? null, input.limit]
        )
      ).rows;
      return hydratePayoutRows(db, rows, input.includeOperatorFields);
    },

    async getPayoutDetail(batchId, includeOperatorFields) {
      z.uuid().parse(batchId);
      const rows = (
        await db.query<Record<string, unknown>>(`${payoutSelectSql} WHERE b.id=$1`, [batchId])
      ).rows;
      return (await hydratePayoutRows(db, rows, includeOperatorFields))[0] ?? null;
    },

    async listOperatorPartnerReadiness(raw) {
      const input = z
        .object({
          now: z.string().datetime(),
          limit: z.number().int().min(1).max(100),
          before: z.uuid().optional(),
          readyOnly: z.boolean().optional()
        })
        .strict()
        .parse(raw);
      const rows = (
        await db.query<{
          partner_id: string;
          code: string;
          account_linked: boolean;
          contact_email: string | null;
          pending_minor: string;
          available_minor: string;
          claimed_minor: string;
          paid_minor: string;
          configured_programmes_count: string;
          missing_preferences_programmes_count: string;
          has_active_batch: boolean;
        }>(
          `WITH partner_balances AS (
            SELECT p.id AS partner_id,p.code,(p.user_id IS NOT NULL) AS account_linked,
              CASE WHEN u.email_verified_at IS NOT NULL THEN u.email ELSE NULL END AS contact_email,
              COALESCE(SUM(l.amount_minor) FILTER (
                WHERE b.id IS NULL AND NOT (l.amount_minor<0 OR (NOT i.payout_held AND ${REFERRAL_FINANCIAL_HOLD_SQL} AND l.available_at<=$2::timestamptz))
              ),0) AS pending_minor,
              COALESCE(SUM(l.amount_minor) FILTER (
                WHERE b.id IS NULL AND (l.amount_minor<0 OR (NOT i.payout_held AND ${REFERRAL_FINANCIAL_HOLD_SQL} AND l.available_at<=$2::timestamptz))
              ),0) AS available_minor,
              COALESCE(SUM(l.amount_minor) FILTER (WHERE b.status IN ('claimed','uncertain')),0) AS claimed_minor,
              COALESCE(SUM(l.amount_minor) FILTER (WHERE b.status='paid'),0) AS paid_minor,
              EXISTS(SELECT 1 FROM referral_payout_batches ab WHERE ab.partner_id=p.id AND ab.status IN ('claimed','uncertain')) AS has_active_batch,
              (SELECT count(DISTINCT v.programme_id)
                FROM offer_creator_memberships m
                JOIN offer_programme_versions v ON v.id=m.version_id
                JOIN referral_payout_preferences pref ON pref.partner_id=p.id AND pref.programme_id=v.programme_id
                WHERE m.partner_id=p.id) AS configured_programmes_count,
              (SELECT count(DISTINCT v.programme_id)
                FROM offer_creator_memberships m
                JOIN offer_programme_versions v ON v.id=m.version_id
                LEFT JOIN referral_payout_preferences pref ON pref.partner_id=p.id AND pref.programme_id=v.programme_id
                WHERE m.partner_id=p.id AND pref.programme_id IS NULL) AS missing_preferences_programmes_count
            FROM referral_partners p
            LEFT JOIN users u ON u.id=p.user_id
            JOIN referral_commission_ledger l ON l.partner_id=p.id
            JOIN referral_invoice_balances i ON i.invoice_id=l.invoice_id
            LEFT JOIN referral_payout_entries e ON e.ledger_entry_id=l.id
            LEFT JOIN referral_payout_batches b ON b.id=e.batch_id
            WHERE ($1::uuid IS NULL OR p.id<$1)
            GROUP BY p.id,p.code,p.user_id,u.email,u.email_verified_at
          )
          SELECT partner_id,code,account_linked,contact_email,
            pending_minor::text,available_minor::text,claimed_minor::text,paid_minor::text,
            configured_programmes_count::text,missing_preferences_programmes_count::text,has_active_batch
          FROM partner_balances
          WHERE ($3::boolean IS NOT TRUE OR (
            available_minor >= $4 AND NOT has_active_batch
            AND (configured_programmes_count > 0 OR missing_preferences_programmes_count = 0)
          ))
          ORDER BY partner_id DESC LIMIT $5`,
          [
            input.before ?? null,
            input.now,
            input.readyOnly === true,
            PAYOUT_MINIMUM_USD_MINOR,
            input.limit
          ]
        )
      ).rows;
      return rows.map((row) => {
        const available = Number(row.available_minor);
        const configured = Number(row.configured_programmes_count);
        const missing = Number(row.missing_preferences_programmes_count);
        const emailParsed = row.contact_email
          ? z.string().email().safeParse(row.contact_email)
          : null;
        return OperatorPartnerReadinessSchema.parse({
          partner_id: row.partner_id,
          code: row.code,
          balance: {
            currency: "usd",
            pending_minor: Number(row.pending_minor),
            available_minor: available,
            claimed_minor: Number(row.claimed_minor),
            paid_minor: Number(row.paid_minor)
          },
          account_linked: row.account_linked === true,
          contact_email: emailParsed?.success ? emailParsed.data : null,
          configured_programmes_count: configured,
          missing_preferences_programmes_count: missing,
          ready_for_routine_payout:
            available >= PAYOUT_MINIMUM_USD_MINOR &&
            !row.has_active_batch &&
            (configured > 0 || missing === 0),
          has_active_batch: row.has_active_batch === true
        });
      });
    },

    async getCreatorEarningsBreakdown(userId, now) {
      z.uuid().parse(userId);
      z.string().datetime().parse(now);
      const partner = (
        await db.query<{ id: string }>(
          `SELECT p.id FROM referral_partners p JOIN users u ON u.id=p.user_id
           WHERE p.user_id=$1 AND u.email_verified_at IS NOT NULL`,
          [userId]
        )
      ).rows[0];
      if (!partner) {
        return CreatorEarningsBreakdownSchema.parse({
          balance: null,
          earliest_pending_available_at: null,
          has_held_invoices: false,
          has_reconciliation_hold: false,
          programmes: []
        });
      }
      const rows = (
        await db.query<{
          programme_id: string | null;
          name: string;
          pending_minor: string;
          available_minor: string;
          claimed_minor: string;
          paid_minor: string;
          earliest_pending_available_at: string | null;
          has_held_invoices: boolean;
          has_reconciliation_hold: boolean;
        }>(
          `SELECT payout_version.programme_id,
             COALESCE(MAX(payout_version.name),'Legacy Business referral') AS name,
             COALESCE(SUM(l.amount_minor) FILTER (
               WHERE b.id IS NULL AND NOT (l.amount_minor<0 OR (NOT i.payout_held AND ${REFERRAL_FINANCIAL_HOLD_SQL} AND l.available_at<=$2::timestamptz))
             ),0)::text AS pending_minor,
             COALESCE(SUM(l.amount_minor) FILTER (
               WHERE b.id IS NULL AND (l.amount_minor<0 OR (NOT i.payout_held AND ${REFERRAL_FINANCIAL_HOLD_SQL} AND l.available_at<=$2::timestamptz))
             ),0)::text AS available_minor,
             COALESCE(SUM(l.amount_minor) FILTER (WHERE b.status IN ('claimed','uncertain')),0)::text AS claimed_minor,
             COALESCE(SUM(l.amount_minor) FILTER (WHERE b.status='paid'),0)::text AS paid_minor,
             MIN(l.available_at) FILTER (
               WHERE b.id IS NULL AND l.amount_minor>0 AND NOT i.payout_held AND l.available_at>$2::timestamptz
             )::text AS earliest_pending_available_at,
             BOOL_OR(b.id IS NULL AND l.amount_minor>0 AND i.payout_held) AS has_held_invoices,
             BOOL_OR(b.id IS NULL AND l.amount_minor>0 AND NOT (${REFERRAL_FINANCIAL_HOLD_SQL})) AS has_reconciliation_hold
           FROM referral_commission_ledger l
           JOIN referral_invoice_balances i ON i.invoice_id=l.invoice_id
           ${PAYOUT_PROGRAMME_JOIN_SQL}
           LEFT JOIN referral_payout_entries e ON e.ledger_entry_id=l.id
           LEFT JOIN referral_payout_batches b ON b.id=e.batch_id
           WHERE l.partner_id=$1
           GROUP BY payout_version.programme_id
           ORDER BY payout_version.programme_id NULLS FIRST LIMIT 100`,
          [partner.id, now]
        )
      ).rows;
      const preferences = (
        await db.query<Record<string, unknown>>(
          `SELECT programme_id,revision,method,country,currency,masked_destination,updated_at::text
           FROM referral_payout_preferences WHERE partner_id=$1 LIMIT 100`,
          [partner.id]
        )
      ).rows;
      const prefByProgramme = new Map(
        preferences.map((row) => [
          String(row["programme_id"]),
          {
            programme_id: String(row["programme_id"]),
            revision: String(row["revision"]),
            method: row["method"],
            country: row["country"],
            currency: row["currency"],
            masked_destination: row["masked_destination"],
            updated_at: new Date(String(row["updated_at"])).toISOString()
          }
        ])
      );

      let pending = 0;
      let available = 0;
      let claimed = 0;
      let paid = 0;
      let earliestPending: string | null = null;
      let hasHeld = false;
      let hasReconHold = false;

      const programmes = rows.map((row) => {
        const p = Number(row.pending_minor);
        const a = Number(row.available_minor);
        const c = Number(row.claimed_minor);
        const d = Number(row.paid_minor);
        pending += p;
        available += a;
        claimed += c;
        paid += d;
        if (row.has_held_invoices) hasHeld = true;
        if (row.has_reconciliation_hold) hasReconHold = true;
        if (row.earliest_pending_available_at) {
          const iso = new Date(row.earliest_pending_available_at).toISOString();
          if (earliestPending === null || iso < earliestPending) earliestPending = iso;
        }
        return {
          programme_id: row.programme_id,
          name: row.name,
          pending_minor: p,
          available_minor: a,
          claimed_minor: c,
          paid_minor: d,
          preference: row.programme_id ? (prefByProgramme.get(row.programme_id) ?? null) : null
        };
      });

      return CreatorEarningsBreakdownSchema.parse({
        balance: {
          currency: "usd",
          pending_minor: pending,
          available_minor: available,
          claimed_minor: claimed,
          paid_minor: paid
        },
        earliest_pending_available_at: earliestPending,
        has_held_invoices: hasHeld,
        has_reconciliation_hold: hasReconHold,
        programmes
      });
    },

    async listOperatorHolds(limit = 50) {
      const bounded = Math.max(1, Math.min(100, Math.trunc(limit)));
      const events = (
        await db.query<{
          event_id: string;
          event_type: string;
          resource_type: string;
          organization_external_id: string | null;
          dispatch_generation: number;
          created_at: string;
          next_dispatch_at: string;
          dismissible: boolean;
        }>(
          `SELECT r.event_id,r.event_type,r.resource_type,r.organization_external_id,
             r.dispatch_generation,r.created_at::text,r.next_dispatch_at::text,
             (
               r.organization_external_id IS NULL
               AND (
                 r.provider_customer_id IS NULL OR NOT EXISTS (
                   SELECT 1 FROM organizations o WHERE o.stripe_customer_id=r.provider_customer_id
                 )
               )
               AND (
                 r.provider_customer_id IS NULL OR NOT EXISTS (
                   SELECT 1 FROM referral_receipt_snapshots s WHERE s.provider_customer_id=r.provider_customer_id
                 )
               )
             ) AS dismissible
           FROM referral_reconciliation_events r
           WHERE r.status='pending'
           ORDER BY (r.organization_external_id IS NULL) DESC,r.created_at ASC,r.event_id ASC
           LIMIT $1`,
          [bounded]
        )
      ).rows;
      const heldInvoices = (
        await db.query<{ total: string }>(
          `SELECT count(*)::text AS total FROM referral_invoice_balances WHERE payout_held`,
          []
        )
      ).rows[0];
      return OperatorHoldsSummarySchema.parse({
        global_payout_hold_active: events.some((event) => event.organization_external_id === null),
        pending_reconciliation_events: events.map((event) => ({
          event_id: event.event_id,
          event_type: event.event_type,
          resource_type: event.resource_type,
          organization_external_id: event.organization_external_id,
          dispatch_generation: event.dispatch_generation,
          created_at: new Date(event.created_at).toISOString(),
          next_dispatch_at: new Date(event.next_dispatch_at).toISOString(),
          blocks_all_partners: event.organization_external_id === null,
          dismissible: event.dismissible === true
        })),
        held_invoices_count: Number(heldInvoices?.total ?? 0)
      });
    },

    async dismissOrphanedReconciliationEvent(raw) {
      const input = z
        .object({
          event_id: z.string().min(1).max(255),
          operator_user_id: z.uuid(),
          reason: z.string().trim().min(3).max(300)
        })
        .strict()
        .parse(raw);
      await runInTransaction(db, async (tx) => {
        const row = (
          await tx.query<{
            event_id: string;
            status: string;
            organization_external_id: string | null;
            provider_customer_id: string | null;
          }>(
            `SELECT event_id,status,organization_external_id,provider_customer_id
             FROM referral_reconciliation_events WHERE event_id=$1 FOR UPDATE`,
            [input.event_id]
          )
        ).rows[0];
        if (!row) throw new Error("reconciliation_event_not_found");
        if (row.status !== "pending") return;
        // Never allow dismissing an event linked to any known organization or referral receipt history.
        if (row.organization_external_id !== null) {
          throw new Error("reconciliation_event_not_dismissible");
        }
        if (row.provider_customer_id !== null) {
          const linked = (
            await tx.query<{ linked: boolean }>(
              `SELECT (
                 EXISTS(SELECT 1 FROM organizations WHERE stripe_customer_id=$1)
                 OR EXISTS(SELECT 1 FROM referral_receipt_snapshots WHERE provider_customer_id=$1)
                 OR EXISTS(SELECT 1 FROM referral_reconciliation_events WHERE provider_customer_id=$1 AND organization_external_id IS NOT NULL)
               ) AS linked`,
              [row.provider_customer_id]
            )
          ).rows[0]?.linked;
          if (linked) throw new Error("reconciliation_event_not_dismissible");
        }
        await tx.query(
          `INSERT INTO referral_reconciliation_dismissals(event_id,operator_user_id,reason)
           VALUES($1,$2,$3)`,
          [input.event_id, input.operator_user_id, input.reason]
        );
        await tx.query(
          `UPDATE referral_reconciliation_events SET status='completed',completed_at=now()
           WHERE event_id=$1 AND status='pending'`,
          [input.event_id]
        );
      });
    }
  };
}
