import { z } from "zod";
import {
  PAYOUT_CURRENCIES,
  PAYOUT_METHODS,
  PayoutStoredDetailsSchema,
  PayoutPreferenceSummarySchema,
  CreatorPayoutProgrammeSchema,
  PayoutProgrammeBalanceSchema,
  SavePayoutPreferenceActorSchema,
  PrepareProgrammePayoutSchema
} from "../../referrals/src/payout-preferences.js";
import {
  CancelPayoutSchema,
  CreatorEarningsBreakdownSchema,
  EnrichedPayoutSchema,
  OperatorHoldsSummarySchema,
  OperatorPartnerReadinessSchema,
  PayoutEmailDeliverySummarySchema,
  RecordPayoutV2BaseSchema
} from "../../referrals/src/payout-evidence-contracts.js";
import { ReferralPayoutSchema } from "../../referrals/src/referral-ledger-contracts.js";

const instructions = z
  .object({
    batch_id: z.uuid(),
    partner_id: z.uuid(),
    programme_id: z.uuid(),
    revision: z.uuid(),
    details: PayoutStoredDetailsSchema
  })
  .strict();

const pageQuery = z
  .object({
    limit: z.number().int().min(1).max(100).default(25),
    before: z.uuid().optional()
  })
  .strict();

// Billing-operator endpoints use their own allowlist. The programme delegation
// bit is false so a programme proof can never substitute for that authority.
export const PAYOUT_OPERATIONS = {
  payout_policy: {
    method: "GET",
    path: "/v2/referrals/payout-policy",
    input: z.object({}).strict(),
    response: z
      .object({
        configured: z.boolean(),
        currencies: z.array(z.enum(PAYOUT_CURRENCIES)),
        methods: z.array(z.enum(PAYOUT_METHODS)),
        countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(250),
        default_currency: z.literal("usd"),
        routine_minimum_usd_minor: z.literal(5000)
      })
      .strict(),
    read: true,
    operator: false
  },
  payout_preferences: {
    method: "GET",
    path: "/v2/referrals/payout-preferences",
    input: z.object({}).strict(),
    response: z
      .object({ user_id: z.uuid(), programmes: z.array(CreatorPayoutProgrammeSchema).max(100) })
      .strict(),
    read: true,
    operator: false
  },
  save_payout_preferences: {
    method: "POST",
    path: "/v2/referrals/payout-preferences",
    input: SavePayoutPreferenceActorSchema,
    response: z.object({ preference: PayoutPreferenceSummarySchema }).strict(),
    read: false,
    operator: false
  },
  payout_balances: {
    method: "GET",
    path: "/v2/referrals/payout-balances",
    input: z.object({ partner_id: z.uuid() }).strict(),
    response: z.object({ programmes: z.array(PayoutProgrammeBalanceSchema).max(100) }).strict(),
    read: true,
    operator: false
  },
  prepare_payout: {
    method: "POST",
    path: "/v2/referrals/payouts/prepare",
    input: PrepareProgrammePayoutSchema,
    response: z.object({ payout: ReferralPayoutSchema }).strict(),
    read: false,
    operator: false
  },
  payout_instructions: {
    method: "GET",
    path: "/v2/referrals/payouts/:batch_id/instructions",
    input: z.object({ batch_id: z.uuid() }).strict(),
    response: z.object({ instructions: instructions.nullable() }).strict(),
    read: true,
    operator: false
  },
  earnings_breakdown: {
    method: "GET",
    path: "/v2/referrals/earnings/breakdown",
    input: z.object({}).strict(),
    response: CreatorEarningsBreakdownSchema,
    read: true,
    operator: false
  },
  list_payouts: {
    method: "GET",
    path: "/v2/referrals/payouts",
    input: pageQuery,
    response: z.object({ payouts: z.array(EnrichedPayoutSchema).max(100) }).strict(),
    read: true,
    operator: false
  },
  operator_partners: {
    method: "GET",
    path: "/v2/referrals/operator/partners",
    input: pageQuery.extend({
      ready_only: z.boolean().optional()
    }),
    response: z.object({ partners: z.array(OperatorPartnerReadinessSchema).max(100) }).strict(),
    read: true,
    operator: false
  },
  operator_payouts: {
    method: "GET",
    path: "/v2/referrals/operator/payouts",
    input: pageQuery.extend({
      partner_id: z.uuid().optional(),
      status: z.enum(["claimed", "uncertain", "paid", "cancelled"]).optional()
    }),
    response: z.object({ payouts: z.array(EnrichedPayoutSchema).max(100) }).strict(),
    read: true,
    operator: false
  },
  record_payout: {
    method: "POST",
    path: "/v2/referrals/payouts/:batch_id/paid",
    input: RecordPayoutV2BaseSchema,
    response: z.object({ payout: EnrichedPayoutSchema }).strict(),
    read: false,
    operator: false
  },
  cancel_payout: {
    method: "POST",
    path: "/v2/referrals/payouts/:batch_id/cancel",
    input: CancelPayoutSchema,
    response: z.object({ payout: EnrichedPayoutSchema }).strict(),
    read: false,
    operator: false
  },
  resend_payout_email: {
    method: "POST",
    path: "/v2/referrals/payouts/:batch_id/resend-email",
    input: z.object({ batch_id: z.uuid() }).strict(),
    response: z.object({ delivery: PayoutEmailDeliverySummarySchema }).strict(),
    read: false,
    operator: false
  },
  operator_holds: {
    method: "GET",
    path: "/v2/referrals/operator/holds",
    input: z
      .object({
        limit: z.number().int().min(1).max(100).default(50)
      })
      .strict(),
    response: OperatorHoldsSummarySchema,
    read: true,
    operator: false
  },
  dismiss_reconciliation_hold: {
    method: "POST",
    path: "/v2/referrals/operator/holds/dismiss",
    input: z
      .object({
        event_id: z.string().min(1).max(255),
        reason: z.string().trim().min(3).max(300)
      })
      .strict(),
    response: z.object({ ok: z.literal(true) }).strict(),
    read: false,
    operator: false
  }
} as const;
