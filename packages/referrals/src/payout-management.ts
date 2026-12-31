import { z } from "zod";
import {
  PAYOUT_COUNTRIES,
  PAYOUT_CURRENCIES,
  PAYOUT_METHODS,
  PAYOUT_MINIMUM_USD_MINOR,
  PrepareProgrammePayoutSchema,
  SavePayoutPreferenceActorSchema,
  PayoutPreferenceError
} from "./payout-preferences.js";
import {
  CancelPayoutSchema,
  RecordPayoutV2Schema,
  type CreatorEarningsBreakdown,
  type EnrichedPayout,
  type OperatorHoldsSummary,
  type OperatorPartnerReadiness,
  type PayoutEmailDeliverySummary,
  type PayoutEvidenceSummary
} from "./payout-evidence-contracts.js";
import type { PayoutPreferenceStore } from "../../storage/src/payout-preference-store.js";
import type { ReferralLedgerStore } from "../../storage/src/referral-ledger-store.js";
import type {
  PayoutEvidenceDownload,
  PayoutEvidenceStore
} from "../../storage/src/payout-evidence-store.js";
import type { PayoutEmailStore } from "../../storage/src/payout-email-store.js";
import type { PayoutOperatorReadStore } from "../../storage/src/payout-operator-read-store.js";
import type { ReferralStore } from "../../storage/src/referral-store.js";

/** Personal payment setup and billing-operator review. Programme/Analytics
 * delegations intentionally grant no authority here. No transfer is initiated. */
export interface PayoutManagement {
  policy(): {
    configured: boolean;
    currencies: (typeof PAYOUT_CURRENCIES)[number][];
    methods: (typeof PAYOUT_METHODS)[number][];
    countries: string[];
    default_currency: "usd";
    routine_minimum_usd_minor: typeof PAYOUT_MINIMUM_USD_MINOR;
  };
  list(userId: string): ReturnType<PayoutPreferenceStore["list"]>;
  save(userId: string, raw: unknown): ReturnType<PayoutPreferenceStore["save"]>;
  balances(userId: string, partnerId: string): ReturnType<PayoutPreferenceStore["balances"]>;
  prepare(userId: string, raw: unknown): ReturnType<ReferralLedgerStore["claim"]>;
  instructions(userId: string, batchId: string): ReturnType<PayoutPreferenceStore["instructions"]>;
  earningsBreakdown(userId: string): Promise<CreatorEarningsBreakdown>;
  listCreatorPayouts(
    userId: string,
    page: { limit: number; before?: string | undefined }
  ): Promise<EnrichedPayout[]>;
  operatorPartners(
    userId: string,
    input: { limit: number; before?: string | undefined; ready_only?: boolean | undefined }
  ): Promise<OperatorPartnerReadiness[]>;
  operatorPayouts(
    userId: string,
    input: {
      limit: number;
      before?: string | undefined;
      partner_id?: string | undefined;
      status?: "claimed" | "uncertain" | "paid" | "cancelled" | undefined;
    }
  ): Promise<EnrichedPayout[]>;
  recordPaymentV2(userId: string, raw: unknown): Promise<EnrichedPayout>;
  cancelPayout(userId: string, raw: unknown): Promise<EnrichedPayout>;
  resendPayoutEmail(userId: string, batchId: string): Promise<PayoutEmailDeliverySummary>;
  operatorHolds(userId: string, limit?: number): Promise<OperatorHoldsSummary>;
  dismissReconciliationHold(
    userId: string,
    raw: { event_id: string; reason: string }
  ): Promise<{ ok: true }>;
  uploadEvidence(
    userId: string,
    input: { batch_id: string; buffer: Buffer; filename?: string | undefined }
  ): Promise<PayoutEvidenceSummary>;
  removeEvidence(userId: string, batchId: string, evidenceId: string): Promise<{ ok: true }>;
  downloadEvidence(
    userId: string,
    batchId: string,
    evidenceId: string
  ): Promise<PayoutEvidenceDownload>;
}

export function createPayoutManagement(input: {
  store: PayoutPreferenceStore;
  ledger: ReferralLedgerStore;
  partners?: ReferralStore;
  evidenceStore?: PayoutEvidenceStore;
  emailStore?: PayoutEmailStore;
  readStore?: PayoutOperatorReadStore;
  isOperator(userId: string): Promise<boolean>;
  now?: () => string;
}): PayoutManagement {
  const now = input.now ?? (() => new Date().toISOString());
  async function operator(userId: string): Promise<void> {
    z.uuid().parse(userId);
    if (!(await input.isOperator(userId)))
      throw new PayoutPreferenceError("payout_operator_required");
  }
  function requireReadStore(): PayoutOperatorReadStore {
    if (!input.readStore) throw new PayoutPreferenceError("payout_preferences_unavailable");
    return input.readStore;
  }
  function requireEvidenceStore(): PayoutEvidenceStore {
    if (!input.evidenceStore) throw new PayoutPreferenceError("payout_evidence_unavailable");
    return input.evidenceStore;
  }
  function requireEmailStore(): PayoutEmailStore {
    if (!input.emailStore) throw new PayoutPreferenceError("payout_preferences_unavailable");
    return input.emailStore;
  }
  return {
    policy() {
      return {
        configured: input.store.configured,
        currencies: [...PAYOUT_CURRENCIES],
        methods: [...PAYOUT_METHODS],
        countries: [...PAYOUT_COUNTRIES],
        default_currency: "usd" as const,
        routine_minimum_usd_minor: PAYOUT_MINIMUM_USD_MINOR
      };
    },
    list(userId: string) {
      return input.store.list(z.uuid().parse(userId));
    },
    save(userId: string, request: unknown) {
      const { expected_user_id, ...preference } = SavePayoutPreferenceActorSchema.parse(request);
      if (expected_user_id !== userId) throw new PayoutPreferenceError("payout_context_changed");
      return input.store.save(z.uuid().parse(userId), preference);
    },
    async balances(userId: string, partnerId: string) {
      await operator(userId);
      return input.store.balances(partnerId, now());
    },
    async prepare(userId: string, raw: unknown) {
      await operator(userId);
      if (!input.store.configured)
        throw new PayoutPreferenceError("payout_preferences_unavailable");
      const request = PrepareProgrammePayoutSchema.parse(raw);
      return input.ledger.claim({ ...request, operator_user_id: userId, now: now() });
    },
    async instructions(userId: string, batchId: string) {
      await operator(userId);
      return input.store.instructions(batchId);
    },
    async earningsBreakdown(userId: string) {
      return requireReadStore().getCreatorEarningsBreakdown(z.uuid().parse(userId), now());
    },
    async listCreatorPayouts(userId, page) {
      const uid = z.uuid().parse(userId);
      const partner = input.partners ? await input.partners.getPartner({ user_id: uid }) : null;
      if (!partner) return [];
      return requireReadStore().listPayoutDetails({
        partner_id: partner.partner_id,
        limit: page.limit,
        ...(page.before === undefined ? {} : { before: page.before }),
        includeOperatorFields: false
      });
    },
    async operatorPartners(userId, raw) {
      await operator(userId);
      return requireReadStore().listOperatorPartnerReadiness({
        now: now(),
        limit: raw.limit,
        ...(raw.before === undefined ? {} : { before: raw.before }),
        ...(raw.ready_only === undefined ? {} : { readyOnly: raw.ready_only })
      });
    },
    async operatorPayouts(userId, raw) {
      await operator(userId);
      return requireReadStore().listPayoutDetails({
        limit: raw.limit,
        ...(raw.before === undefined ? {} : { before: raw.before }),
        ...(raw.partner_id === undefined ? {} : { partner_id: raw.partner_id }),
        ...(raw.status === undefined ? {} : { status: raw.status }),
        includeOperatorFields: true
      });
    },
    async recordPaymentV2(userId, raw) {
      await operator(userId);
      const request = RecordPayoutV2Schema.parse(raw);
      await input.ledger.recordPayment({
        batch_id: request.batch_id,
        operator_user_id: userId,
        now: now(),
        external_reference: request.external_reference,
        ...(request.settled_currency === undefined
          ? {}
          : { settled_currency: request.settled_currency }),
        ...(request.settled_amount_minor === undefined
          ? {}
          : { settled_amount_minor: request.settled_amount_minor }),
        ...(request.operator_note === undefined ? {} : { operator_note: request.operator_note }),
        require_evidence: !request.allow_without_evidence
      });
      const detail = await requireReadStore().getPayoutDetail(request.batch_id, true);
      if (!detail) throw new PayoutPreferenceError("payout_not_found");
      return detail;
    },
    async cancelPayout(userId, raw) {
      await operator(userId);
      const request = CancelPayoutSchema.parse(raw);
      await input.ledger.cancelPayout({
        batch_id: request.batch_id,
        operator_user_id: userId,
        now: now(),
        reason: request.reason,
        confirmed_no_external_transfer: request.confirmed_no_external_transfer,
        notify_creator: request.notify_creator
      });
      const detail = await requireReadStore().getPayoutDetail(request.batch_id, true);
      if (!detail) throw new PayoutPreferenceError("payout_not_found");
      return detail;
    },
    async resendPayoutEmail(userId, batchId) {
      await operator(userId);
      return requireEmailStore().resendForBatch(z.uuid().parse(batchId));
    },
    async operatorHolds(userId, limit) {
      await operator(userId);
      return requireReadStore().listOperatorHolds(limit);
    },
    async dismissReconciliationHold(userId, raw) {
      await operator(userId);
      await requireReadStore().dismissOrphanedReconciliationEvent({
        event_id: raw.event_id,
        operator_user_id: userId,
        reason: raw.reason
      });
      return { ok: true as const };
    },
    async uploadEvidence(userId, raw) {
      await operator(userId);
      return requireEvidenceStore().upload({
        batch_id: raw.batch_id,
        operator_user_id: userId,
        buffer: raw.buffer,
        ...(raw.filename === undefined ? {} : { filename: raw.filename })
      });
    },
    async removeEvidence(userId, batchId, evidenceId) {
      await operator(userId);
      await requireEvidenceStore().remove({
        batch_id: batchId,
        evidence_id: evidenceId,
        operator_user_id: userId
      });
      return { ok: true as const };
    },
    async downloadEvidence(userId, batchId, evidenceId) {
      const uid = z.uuid().parse(userId);
      const isOp = await input.isOperator(uid);
      return requireEvidenceStore().download({
        batch_id: batchId,
        evidence_id: evidenceId,
        actor_user_id: uid,
        is_operator: isOp
      });
    }
  };
}
