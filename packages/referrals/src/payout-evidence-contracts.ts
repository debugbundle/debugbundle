import { z } from "zod";
import {
  PAYOUT_CURRENCIES,
  PAYOUT_METHODS,
  PayoutPreferenceSummarySchema
} from "./payout-preferences.js";
import { ReferralCodeSchema } from "./referral-contracts.js";
import { ReferralBalanceSchema, ReferralPayoutRecordSchema } from "./referral-ledger-contracts.js";

export const MAX_PAYOUT_EVIDENCE_BYTES = 5 * 1024 * 1024;
export const MAX_PAYOUT_EVIDENCE_PER_BATCH = 5;
export const ALLOWED_PAYOUT_EVIDENCE_CONTENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp"
] as const;
export type PayoutEvidenceContentType = (typeof ALLOWED_PAYOUT_EVIDENCE_CONTENT_TYPES)[number];

const EXTENSION_BY_TYPE: Record<PayoutEvidenceContentType, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp"
};

/** Inspect binary magic bytes; never trust caller-supplied Content-Type headers. */
export function detectPayoutEvidenceContentType(buffer: Buffer): PayoutEvidenceContentType | null {
  if (buffer.length < 4 || buffer.length > MAX_PAYOUT_EVIDENCE_BYTES) return null;
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "application/pdf";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/** Produce a safe ASCII attachment filename whose extension always matches detected bytes. */
export function sanitizePayoutEvidenceFilename(
  raw: string | undefined,
  contentType: PayoutEvidenceContentType
): string {
  const ext = EXTENSION_BY_TYPE[contentType];
  const baseRaw = (raw ?? "payout-receipt")
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.[A-Za-z0-9]{1,8}$/, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const stem = baseRaw && baseRaw.length > 0 ? baseRaw : "payout-receipt";
  return `${stem}${ext}`;
}

export const PAYOUT_CANCELLATION_REASONS = [
  "invalid_destination",
  "transfer_returned",
  "creator_updated_details",
  "operator_cancelled"
] as const;
export type PayoutCancellationReason = (typeof PAYOUT_CANCELLATION_REASONS)[number];

export const PayoutEvidenceSummarySchema = z
  .object({
    evidence_id: z.uuid(),
    batch_id: z.uuid(),
    filename: z.string().min(1).max(120),
    content_type: z.enum(ALLOWED_PAYOUT_EVIDENCE_CONTENT_TYPES),
    byte_size: z.number().int().positive().max(MAX_PAYOUT_EVIDENCE_BYTES),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    uploaded_at: z.string().datetime()
  })
  .strict();
export type PayoutEvidenceSummary = z.infer<typeof PayoutEvidenceSummarySchema>;

export const PayoutEmailDeliverySummarySchema = z
  .object({
    delivery_id: z.uuid(),
    kind: z.enum(["payout_paid", "payout_cancelled"]),
    status: z.enum(["queued", "claimed", "sending", "sent", "uncertain", "skipped", "failed"]),
    attempt: z.number().int().min(0),
    reason: z.string().max(120).nullable(),
    created_at: z.string().datetime(),
    sent_at: z.string().datetime().nullable()
  })
  .strict();
export type PayoutEmailDeliverySummary = z.infer<typeof PayoutEmailDeliverySummarySchema>;

const moneyPositive = z.number().int().safe().min(1).max(1_000_000_000_000);

export const EnrichedPayoutSchema = z
  .object({
    batch_id: z.uuid(),
    partner_id: z.uuid(),
    partner_code: ReferralCodeSchema.optional(),
    currency: z.literal("usd"),
    amount_minor: moneyPositive,
    status: z.enum(["claimed", "uncertain", "paid", "cancelled"]),
    external_reference: z.string().min(1).max(200).nullable(),
    claimed_at: z.string().datetime(),
    paid_at: z.string().datetime().nullable(),
    cancelled_at: z.string().datetime().nullable(),
    cancellation_reason: z.enum(PAYOUT_CANCELLATION_REASONS).nullable(),
    programme_id: z.uuid().nullable(),
    programme_name: z.string().min(1).max(100).nullable(),
    method: z.enum(PAYOUT_METHODS).nullable(),
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable(),
    preferred_currency: z.enum(PAYOUT_CURRENCIES).nullable(),
    masked_destination: z.string().min(1).max(12).nullable(),
    settled_currency: z.enum(PAYOUT_CURRENCIES).nullable(),
    settled_amount_minor: moneyPositive.nullable(),
    operator_note: z.string().min(1).max(500).nullable(),
    evidence: z.array(PayoutEvidenceSummarySchema).max(MAX_PAYOUT_EVIDENCE_PER_BATCH),
    email_deliveries: z.array(PayoutEmailDeliverySummarySchema).max(10).optional(),
    account_linked: z.boolean().optional()
  })
  .strict();
export type EnrichedPayout = z.infer<typeof EnrichedPayoutSchema>;

export const RecordPayoutV2BaseSchema = z
  .object({
    batch_id: z.uuid(),
    external_reference: ReferralPayoutRecordSchema.shape.external_reference,
    confirmed_external_payment: z.literal(true),
    settled_currency: z.enum(PAYOUT_CURRENCIES).optional(),
    settled_amount_minor: moneyPositive.optional(),
    operator_note: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
      .optional(),
    allow_without_evidence: z.boolean().default(false)
  })
  .strict();
export const RecordPayoutV2Schema = RecordPayoutV2BaseSchema.refine(
  (value) => (value.settled_currency === undefined) === (value.settled_amount_minor === undefined),
  { message: "settled_currency_and_amount_must_both_be_provided" }
);
export type RecordPayoutV2Input = z.infer<typeof RecordPayoutV2Schema>;

export const CancelPayoutSchema = z
  .object({
    batch_id: z.uuid(),
    reason: z.enum(PAYOUT_CANCELLATION_REASONS),
    confirmed_no_external_transfer: z.boolean().default(false),
    notify_creator: z.boolean().default(true)
  })
  .strict();
export type CancelPayoutInput = z.infer<typeof CancelPayoutSchema>;

export const OperatorPartnerReadinessSchema = z
  .object({
    partner_id: z.uuid(),
    code: ReferralCodeSchema,
    balance: ReferralBalanceSchema,
    account_linked: z.boolean(),
    contact_email: z.string().email().nullable(),
    configured_programmes_count: z.number().int().min(0),
    missing_preferences_programmes_count: z.number().int().min(0),
    ready_for_routine_payout: z.boolean(),
    has_active_batch: z.boolean()
  })
  .strict();
export type OperatorPartnerReadiness = z.infer<typeof OperatorPartnerReadinessSchema>;

export const OperatorReconciliationEventHoldSchema = z
  .object({
    event_id: z.string().min(1).max(255),
    event_type: z.string().min(1).max(100),
    resource_type: z.string().min(1).max(60),
    organization_external_id: z.uuid().nullable(),
    dispatch_generation: z.number().int().min(0),
    created_at: z.string().datetime(),
    next_dispatch_at: z.string().datetime(),
    blocks_all_partners: z.boolean(),
    dismissible: z.boolean()
  })
  .strict();
export type OperatorReconciliationEventHold = z.infer<typeof OperatorReconciliationEventHoldSchema>;

export const OperatorHoldsSummarySchema = z
  .object({
    global_payout_hold_active: z.boolean(),
    pending_reconciliation_events: z.array(OperatorReconciliationEventHoldSchema).max(100),
    held_invoices_count: z.number().int().min(0)
  })
  .strict();
export type OperatorHoldsSummary = z.infer<typeof OperatorHoldsSummarySchema>;

export const CreatorEarningsProgrammeSchema = z
  .object({
    programme_id: z.uuid().nullable(),
    name: z.string().min(1).max(100),
    pending_minor: z.number().int().safe(),
    available_minor: z.number().int().safe(),
    claimed_minor: z.number().int().safe(),
    paid_minor: z.number().int().safe(),
    preference: PayoutPreferenceSummarySchema.nullable()
  })
  .strict();
export type CreatorEarningsProgramme = z.infer<typeof CreatorEarningsProgrammeSchema>;

export const CreatorEarningsBreakdownSchema = z
  .object({
    balance: ReferralBalanceSchema.nullable(),
    earliest_pending_available_at: z.string().datetime().nullable(),
    has_held_invoices: z.boolean(),
    has_reconciliation_hold: z.boolean(),
    programmes: z.array(CreatorEarningsProgrammeSchema).max(100)
  })
  .strict();
export type CreatorEarningsBreakdown = z.infer<typeof CreatorEarningsBreakdownSchema>;

export const PayoutEmailPayloadSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("payout_paid"),
      batch_id: z.uuid(),
      amount_minor: moneyPositive,
      currency: z.literal("usd"),
      external_reference: z.string().min(1).max(200),
      paid_at: z.string().datetime(),
      programme_name: z.string().min(1).max(100).nullable(),
      method: z.enum(PAYOUT_METHODS).nullable(),
      masked_destination: z.string().min(1).max(12).nullable(),
      preferred_currency: z.enum(PAYOUT_CURRENCIES).nullable(),
      settled_currency: z.enum(PAYOUT_CURRENCIES).nullable(),
      settled_amount_minor: moneyPositive.nullable(),
      operator_note: z.string().min(1).max(500).nullable(),
      has_evidence: z.boolean()
    })
    .strict(),
  z
    .object({
      kind: z.literal("payout_cancelled"),
      batch_id: z.uuid(),
      amount_minor: moneyPositive,
      currency: z.literal("usd"),
      cancelled_at: z.string().datetime(),
      reason: z.enum(PAYOUT_CANCELLATION_REASONS),
      programme_name: z.string().min(1).max(100).nullable(),
      method: z.enum(PAYOUT_METHODS).nullable(),
      masked_destination: z.string().min(1).max(12).nullable()
    })
    .strict()
]);
export type PayoutEmailPayload = z.infer<typeof PayoutEmailPayloadSchema>;
