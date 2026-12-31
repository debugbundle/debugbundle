import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration
} from "../helpers/integration-setup.js";
import {
  resetOfferIntegrationSchema,
  createOfferTestUser,
  createOfferTestAccount,
  createOfferTestProgramme
} from "../helpers/offer-integration.js";
import { createOfferProgrammeStore } from "../../packages/storage/src/offer-programme-store.js";
import { createPayoutPreferenceStore } from "../../packages/storage/src/payout-preference-store.js";
import { payoutPreferenceSchemaAvailable } from "../../packages/storage/src/payout-preference-schema.js";
import { referralLedgerSchemaAvailable } from "../../packages/storage/src/referral-ledger-schema.js";
import {
  PAYOUT_SYSTEM_MIGRATION,
  payoutSystemSchemaAvailable
} from "../../packages/storage/src/payout-system-schema.js";
import { createReferralLedgerStore } from "../../packages/storage/src/referral-ledger-store.js";
import { createPayoutEvidenceStore } from "../../packages/storage/src/payout-evidence-store.js";
import { createPayoutEmailStore } from "../../packages/storage/src/payout-email-store.js";
import { createPayoutOperatorReadStore } from "../../packages/storage/src/payout-operator-read-store.js";
import { deliverPayoutEmail } from "../../packages/referrals/src/payout-email-delivery.js";
import { ReportEmailTransportError } from "../../packages/email/src/ses-transport.js";
import {
  assertStorageSchemaMigrationsApplied,
  migrateStorageSchema
} from "../../packages/storage/src/schema-migrations.js";
import { readOfferAccountExport } from "../../packages/storage/src/offer-account-export.js";
import type { ReferralReceiptSnapshot } from "../../packages/referrals/src/referral-ledger-contracts.js";
import type { ObjectStoreReader } from "../../packages/storage/src/types.js";
type PayoutObjectStoreWriter = Parameters<typeof createPayoutEvidenceStore>[0]["objectStoreWriter"];

function createMemoryObjectStore(): {
  objects: Map<string, Buffer>;
  writer: PayoutObjectStoreWriter;
  reader: ObjectStoreReader;
} {
  const objects = new Map<string, Buffer>();
  const writer: PayoutObjectStoreWriter = {
    async putObject({ key, body }) {
      objects.set(key, Buffer.isBuffer(body) ? Buffer.from(body) : Buffer.from(body));
    },
    async deleteObject({ key }) {
      objects.delete(key);
    }
  };
  const reader: ObjectStoreReader = {
    async getObject({ key, maxBytes }) {
      const buf = objects.get(key);
      if (!buf) throw new Error("object_not_found");
      if (maxBytes !== undefined && buf.length > maxBytes) {
        throw new Error("object_too_large");
      }
      return Buffer.from(buf);
    }
  };
  return { objects, writer, reader };
}

runIntegration(
  "payout lifecycle, proof-of-payment evidence, payout emails and orphan holds",
  () => {
    const pool = createIntegrationPool(),
      db = createQueryable(pool);
    const encryptionKey = Buffer.alloc(32, 23).toString("base64url");
    const prefStore = createPayoutPreferenceStore({ db, encryptionKey });
    const ledger = createReferralLedgerStore(db, { payoutEncryptionKey: encryptionKey });
    const emailStore = createPayoutEmailStore(db);
    const readStore = createPayoutOperatorReadStore(db);
    const programmes = createOfferProgrammeStore(db, {
      identityHashSecret: "payout-lifecycle-test-identity-secret-thirty-two"
    });
    const now = "2026-12-10T00:00:00.000Z";

    let creator: string, operator: string, stranger: string, programmeId: string;
    let memoryStore: ReturnType<typeof createMemoryObjectStore>;
    let evidenceStore: ReturnType<typeof createPayoutEvidenceStore>;

    beforeEach(async () => {
      await resetOfferIntegrationSchema(db);
      creator = await createOfferTestUser(db);
      operator = await createOfferTestUser(db);
      stranger = await createOfferTestUser(db);
      const programme = await createOfferTestProgramme(programmes, operator);
      programmeId = programme.programme_id;
      await programmes.creators.join({
        user_id: creator,
        version_id: programme.version_id,
        terms_version: programme.policy.terms_version
      });
      memoryStore = createMemoryObjectStore();
      evidenceStore = createPayoutEvidenceStore({
        db,
        objectStoreWriter: memoryStore.writer,
        objectStoreReader: memoryStore.reader
      });
    });

    afterAll(async () => pool.end());

    async function createEarnedCommission(amountMinor = 10000) {
      const owner = await createOfferTestUser(db);
      const org = await createOfferTestAccount(db, owner);
      const profile = await programmes.creators.read(creator);
      const code = "CREATOR20";
      await programmes.creators.claimCode({ user_id: creator, code });
      await programmes.claims.apply({
        organization_id: org,
        actor_user_id: owner,
        code,
        source: "manual",
        explicit_correction: false,
        provider_customer_id_checked: null,
        provider_previously_paid: false
      });
      await db.query("UPDATE organizations SET stripe_customer_id=$2 WHERE id=$1", [
        org,
        `cus_${org}`
      ]);
      const row = (
        await db.query("SELECT owner_identity_hash FROM offer_claims WHERE organization_id=$1", [
          org
        ])
      ).rows[0]!;
      const facts: ReferralReceiptSnapshot = {
        organization_external_id: org,
        owner_identity_hash: String(row["owner_identity_hash"]),
        provider_customer_id: `cus_${org}`,
        observed_at: "2026-11-16T00:00:00.000Z",
        invoices: [
          {
            invoice_id: `in_${org}`,
            currency: "usd",
            lines: [
              {
                id: "base",
                plan: "team",
                kind: "plan",
                net_amount_minor: amountMinor,
                tax_amount_minor: 0,
                service_starts_at: "2026-11-01T00:00:00.000Z",
                service_ends_at: "2026-12-01T00:00:00.000Z"
              }
            ],
            payments: [
              {
                payment_id: `pay_${org}`,
                cash_minor: amountMinor,
                collected_at: "2026-11-02T00:00:00.000Z",
                provider_available_at: "2026-11-04T00:00:00.000Z"
              }
            ],
            refunds: [],
            disputed: false,
            base_discount_minor: 0
          }
        ]
      };
      await ledger.reconcile(facts);
      return { partnerId: profile!.partner_id, org, facts };
    }

    it("preserves all earlier readiness checks alongside the new payout-system migration and supports PayPal and US ACH preferences", async () => {
      expect(await referralLedgerSchemaAvailable(db)).toBe(true);
      expect(await payoutPreferenceSchemaAvailable(db)).toBe(true);
      expect(await payoutSystemSchemaAvailable(db)).toBe(true);
      await assertStorageSchemaMigrationsApplied(db);

      const ach = await prefStore.save(creator, {
        programme_id: programmeId,
        expected_revision: null,
        details: {
          method: "us_ach",
          holder: "Alex Creator",
          country: "US",
          currency: "usd",
          routing_number: "021000021",
          destination: "123456789012"
        }
      });
      expect(ach).toMatchObject({
        method: "us_ach",
        country: "US",
        masked_destination: "••••9012"
      });

      const paypal = await prefStore.save(creator, {
        programme_id: programmeId,
        expected_revision: ach.revision,
        details: {
          method: "paypal",
          holder: "Alex Creator",
          country: "US",
          currency: "usd",
          destination: "creator@paypal.example"
        }
      });
      expect(paypal).toMatchObject({ method: "paypal", masked_destination: "cr••••@payp" });

      // Dropping a payout-system guard fails readiness cleanly and re-applying restores it
      await db.query("DROP TRIGGER referral_payout_evidence_guard ON referral_payout_evidence", []);
      expect(await payoutSystemSchemaAvailable(db)).toBe(false);
      await expect(assertStorageSchemaMigrationsApplied(db)).rejects.toThrow();
      await db.query("DELETE FROM storage_migration_ledger WHERE id=$1", [
        PAYOUT_SYSTEM_MIGRATION.id
      ]);
      expect((await migrateStorageSchema(db)).applied).toEqual([PAYOUT_SYSTEM_MIGRATION.id]);
      expect(await payoutSystemSchemaAvailable(db)).toBe(true);
      await assertStorageSchemaMigrationsApplied(db);
    });

    it("cancels and releases a claimed/uncertain batch cleanly, re-claims after preference update, requires evidence, delivers payout emails, and enforces immutability", async () => {
      const earned = await createEarnedCommission(10000);
      const savedIban = await prefStore.save(creator, {
        programme_id: programmeId,
        expected_revision: null,
        details: {
          method: "iban",
          holder: "Alex Creator",
          country: "DE",
          currency: "eur",
          destination: "DE89370400440532013000",
          bic: "COBADEFFXXX"
        }
      });

      // 1. Prepare batch, mark uncertain, verify cancel requires explicit confirmation
      const firstBatchId = randomUUID();
      const firstBatch = await ledger.claim({
        partner_id: earned.partnerId,
        programme_id: programmeId,
        preference_revision: savedIban.revision,
        claim_id: firstBatchId,
        operator_user_id: operator,
        now
      });
      expect(firstBatch.amount_minor).toBe(5000);
      await ledger.markUncertain({ batch_id: firstBatchId, operator_user_id: operator, now });
      await expect(
        ledger.cancelPayout({
          batch_id: firstBatchId,
          operator_user_id: operator,
          now,
          reason: "invalid_destination",
          confirmed_no_external_transfer: false,
          notify_creator: true
        })
      ).rejects.toThrow("payout_uncertain_cancel_confirmation_required");

      // 2. Cancel with confirmation: entries archived immutably, released to Available, payout_cancelled email queued
      const cancelled = await ledger.cancelPayout({
        batch_id: firstBatchId,
        operator_user_id: operator,
        now,
        reason: "invalid_destination",
        confirmed_no_external_transfer: true,
        notify_creator: true
      });
      expect(cancelled.status).toBe("cancelled");

      // Archive row exists and is immutable
      const archived = await db.query(
        "SELECT * FROM referral_payout_cancelled_entries WHERE batch_id=$1",
        [firstBatchId]
      );
      expect(archived.rows).toHaveLength(1);
      await expect(
        db.query("DELETE FROM referral_payout_cancelled_entries WHERE batch_id=$1", [firstBatchId])
      ).rejects.toThrow("referral_financial_record_immutable");

      // Evidence upload on cancelled batch is blocked
      await expect(
        evidenceStore.upload({
          batch_id: firstBatchId,
          operator_user_id: operator,
          buffer: Buffer.from("%PDF-1.7\nrejected"),
          filename: "receipt.pdf"
        })
      ).rejects.toThrow("payout_cancelled");

      // Balance returned 100% to Available; v1 listPayouts hides cancelled while v2 listPayoutDetails exposes it
      const afterCancelBalance = await ledger.balance(earned.partnerId, now);
      expect(afterCancelBalance.available_minor).toBe(5000);
      expect(afterCancelBalance.claimed_minor).toBe(0);
      expect(await ledger.listPayouts({ partner_id: earned.partnerId, limit: 10 })).toEqual([]);
      const v2ListAfterCancel = await readStore.listPayoutDetails({
        partner_id: earned.partnerId,
        limit: 10,
        includeOperatorFields: true
      });
      expect(v2ListAfterCancel[0]).toMatchObject({
        batch_id: firstBatchId,
        status: "cancelled",
        cancellation_reason: "invalid_destination"
      });

      // Deliver payout_cancelled email once
      const sendMail = vi.fn().mockResolvedValue({ provider_message_id: "ses_cancel_1" });
      await expect(
        deliverPayoutEmail({
          store: emailStore,
          transport: { send: sendMail },
          appBaseUrl: "https://app.debugbundle.test"
        })
      ).resolves.toEqual({ processed: true });
      expect(sendMail).toHaveBeenCalledOnce();
      expect(sendMail.mock.calls[0]![0]).toMatchObject({
        to: [`${creator}@example.test`],
        subject: "Action needed: update your DebugBundle payout details"
      });

      // 3. Creator switches to Wise email, operator prepares second batch on the released entries
      const savedWise = await prefStore.save(creator, {
        programme_id: programmeId,
        expected_revision: savedIban.revision,
        details: {
          method: "wise",
          holder: "Alex Creator",
          country: "DE",
          currency: "eur",
          destination: "alex@wise.example"
        }
      });
      const secondBatchId = randomUUID();
      const secondBatch = await ledger.claim({
        partner_id: earned.partnerId,
        programme_id: programmeId,
        preference_revision: savedWise.revision,
        claim_id: secondBatchId,
        operator_user_id: operator,
        now
      });
      expect(secondBatch.amount_minor).toBe(5000);

      // 4. Evidence required by default; invalid file rejected without leaking S3 object
      await expect(
        ledger.recordPayment({
          batch_id: secondBatchId,
          operator_user_id: operator,
          now,
          external_reference: "WISE-2026-100",
          require_evidence: true
        })
      ).rejects.toThrow("payout_evidence_required");

      await expect(
        evidenceStore.upload({
          batch_id: secondBatchId,
          operator_user_id: operator,
          buffer: Buffer.from("<svg><script>alert(1)</script></svg>"),
          filename: "evil.svg"
        })
      ).rejects.toThrow("payout_evidence_unsupported_type");
      expect(memoryStore.objects.size).toBe(0);

      // Upload valid receipt, remove it while unpaid, then re-upload
      const pdfBytes = Buffer.from("%PDF-1.7\nverified-wise-transfer-receipt");
      const tempEvidence = await evidenceStore.upload({
        batch_id: secondBatchId,
        operator_user_id: operator,
        buffer: pdfBytes,
        filename: "temp.pdf"
      });
      expect(memoryStore.objects.size).toBe(1);
      await evidenceStore.remove({
        batch_id: secondBatchId,
        evidence_id: tempEvidence.evidence_id,
        operator_user_id: operator
      });
      expect(memoryStore.objects.size).toBe(0);

      const finalEvidence = await evidenceStore.upload({
        batch_id: secondBatchId,
        operator_user_id: operator,
        buffer: pdfBytes,
        filename: "wise-transfer-100.pdf"
      });
      expect(memoryStore.objects.size).toBe(1);

      // 5. Record payment with settled metadata + receipt proof -> succeeds and queues payout_paid email atomically
      await ledger.recordPayment({
        batch_id: secondBatchId,
        operator_user_id: operator,
        now,
        external_reference: "WISE-2026-100",
        settled_currency: "eur",
        settled_amount_minor: 4620,
        operator_note: "Paid via Wise in EUR",
        require_evidence: true
      });

      // Cannot cancel a paid batch, and cannot remove or mutate evidence once paid
      await expect(
        ledger.cancelPayout({
          batch_id: secondBatchId,
          operator_user_id: operator,
          now,
          reason: "operator_cancelled",
          confirmed_no_external_transfer: true,
          notify_creator: false
        })
      ).rejects.toThrow("payout_already_paid");
      await expect(
        evidenceStore.remove({
          batch_id: secondBatchId,
          evidence_id: finalEvidence.evidence_id,
          operator_user_id: operator
        })
      ).rejects.toThrow("payout_evidence_immutable");
      await expect(
        db.query("DELETE FROM referral_payout_evidence WHERE id=$1", [finalEvidence.evidence_id])
      ).rejects.toThrow("referral_payout_evidence_immutable");

      // Creator downloads verified receipt; unrelated user receives not_found; tampered S3 bytes fail closed
      const creatorDownload = await evidenceStore.download({
        batch_id: secondBatchId,
        evidence_id: finalEvidence.evidence_id,
        actor_user_id: creator,
        is_operator: false
      });
      expect(creatorDownload.body).toEqual(pdfBytes);
      await expect(
        evidenceStore.download({
          batch_id: secondBatchId,
          evidence_id: finalEvidence.evidence_id,
          actor_user_id: stranger,
          is_operator: false
        })
      ).rejects.toThrow("payout_evidence_not_found");
      const operatorDownload = await evidenceStore.download({
        batch_id: secondBatchId,
        evidence_id: finalEvidence.evidence_id,
        actor_user_id: operator,
        is_operator: true
      });
      expect(operatorDownload.body).toEqual(pdfBytes);

      // Tamper check
      const key = Array.from(memoryStore.objects.keys())[0]!;
      memoryStore.objects.set(key, Buffer.from("%PDF-1.7\ntampered"));
      await expect(
        evidenceStore.download({
          batch_id: secondBatchId,
          evidence_id: finalEvidence.evidence_id,
          actor_user_id: creator,
          is_operator: false
        })
      ).rejects.toThrow("payout_evidence_corrupted");
      memoryStore.objects.set(key, pdfBytes);

      // 6. Deliver payout_paid email (test rejection -> resend -> sent!)
      const rejectSend = vi.fn().mockRejectedValue(new ReportEmailTransportError("rejected"));
      for (let i = 0; i < 5; i++) {
        await db.query(
          "UPDATE referral_payout_email_deliveries SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE status='queued'",
          []
        );
        await deliverPayoutEmail({
          store: emailStore,
          transport: { send: rejectSend },
          appBaseUrl: "https://app.debugbundle.test"
        });
      }
      const failedHistory = await emailStore.listForBatch(secondBatchId);
      expect(failedHistory[0]!.status).toBe("failed");

      // Operator resends failed payout email and it succeeds
      const resent = await emailStore.resendForBatch(secondBatchId);
      expect(resent.status).toBe("queued");
      const paidSend = vi.fn().mockResolvedValue({ provider_message_id: "ses_paid_1" });
      await deliverPayoutEmail({
        store: emailStore,
        transport: { send: paidSend },
        appBaseUrl: "https://app.debugbundle.test"
      });
      expect(paidSend).toHaveBeenCalledOnce();
      expect(paidSend.mock.calls[0]![0]).toMatchObject({
        to: [`${creator}@example.test`],
        subject: "Your DebugBundle payout of $50.00 USD has been sent"
      });
      expect(paidSend.mock.calls[0]![0].text).toContain("€46.20 EUR");
      expect(paidSend.mock.calls[0]![0].text).toContain("Paid via Wise in EUR");
      // Cannot resend an already-sent payout email
      await expect(emailStore.resendForBatch(secondBatchId)).rejects.toThrow(
        "payout_email_already_sent"
      );

      // 7. Account export includes evidence & email history without leaking S3 keys or provider IDs
      const evidenceExport = await readOfferAccountExport(db, {
        section: "creator_payout_evidence",
        user_id: creator,
        organization_id: earned.org,
        as_of: "2027-01-01T00:00:00.000Z",
        after: null,
        limit: 10
      });
      expect(evidenceExport.items).toHaveLength(1);
      expect(JSON.stringify(evidenceExport)).not.toContain("payout-evidence/");

      const emailExport = await readOfferAccountExport(db, {
        section: "creator_payout_email_history",
        user_id: creator,
        organization_id: earned.org,
        as_of: "2027-01-01T00:00:00.000Z",
        after: null,
        limit: 10
      });
      expect(emailExport.items.length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(emailExport)).not.toContain("ses_paid_1");
      expect(JSON.stringify(emailExport)).not.toContain("alex@wise.example");
    });

    it("reports partner readiness and earnings breakdown, refuses to dismiss bound events, and lifts global holds on orphaned events", async () => {
      const earned = await createEarnedCommission(10000);
      await prefStore.save(creator, {
        programme_id: programmeId,
        expected_revision: null,
        details: {
          method: "paypal",
          holder: "Alex Creator",
          country: "US",
          currency: "usd",
          destination: "alex@paypal.example"
        }
      });

      // Partner readiness shows ready_for_routine_payout = true
      const readyList = await readStore.listOperatorPartnerReadiness({
        now,
        limit: 25,
        readyOnly: true
      });
      expect(readyList).toHaveLength(1);
      expect(readyList[0]).toMatchObject({
        partner_id: earned.partnerId,
        account_linked: true,
        contact_email: `${creator}@example.test`,
        ready_for_routine_payout: true,
        has_active_batch: false
      });

      // Insert a bound reconciliation event (linked to earned.org) AND an orphaned unbound event
      await db.query(
        `INSERT INTO referral_reconciliation_events
         (event_id,event_type,resource_type,resource_id,organization_external_id,owner_identity_hash,provider_customer_id,livemode,provider_created_at,status)
       VALUES
         ('evt_bound_1','invoice.paid','invoice','in_bound',$1,$2,'cus_bound',false,now(),'pending'),
         ('evt_orphan_1','invoice.paid','invoice','in_orphan',NULL,NULL,'cus_unmatched',false,now(),'pending')`,
        [earned.org, earned.facts.owner_identity_hash]
      );

      // Global hold freezes partner's available balance
      const heldBalance = await ledger.balance(earned.partnerId, now);
      expect(heldBalance.available_minor).toBe(0);
      expect(heldBalance.pending_minor).toBe(5000);

      const breakdown = await readStore.getCreatorEarningsBreakdown(creator, now);
      expect(breakdown.has_reconciliation_hold).toBe(true);
      expect(breakdown.programmes).toHaveLength(1);

      const holds = await readStore.listOperatorHolds(25);
      expect(holds.global_payout_hold_active).toBe(true);
      const boundHold = holds.pending_reconciliation_events.find(
        (e) => e.event_id === "evt_bound_1"
      );
      const orphanHold = holds.pending_reconciliation_events.find(
        (e) => e.event_id === "evt_orphan_1"
      );
      expect(boundHold?.dismissible).toBe(false);
      expect(orphanHold?.dismissible).toBe(true);

      // Refuses to dismiss the bound event!
      await expect(
        readStore.dismissOrphanedReconciliationEvent({
          event_id: "evt_bound_1",
          operator_user_id: operator,
          reason: "Should fail because org is bound"
        })
      ).rejects.toThrow("reconciliation_event_not_dismissible");

      // Dismisses the provably orphaned event and creates an immutable audit record
      await readStore.dismissOrphanedReconciliationEvent({
        event_id: "evt_orphan_1",
        operator_user_id: operator,
        reason: "Confirmed non-referral customer event"
      });
      await expect(
        db.query("DELETE FROM referral_reconciliation_dismissals WHERE event_id='evt_orphan_1'", [])
      ).rejects.toThrow("referral_financial_record_immutable");

      // Global hold is now lifted (only bound event for earned.org remains, wait - mark bound processed to confirm full release)
      const holdsAfter = await readStore.listOperatorHolds(25);
      expect(holdsAfter.global_payout_hold_active).toBe(false);
      await db.query(
        "UPDATE referral_reconciliation_events SET status='completed',completed_at=now() WHERE event_id='evt_bound_1'",
        []
      );
      const releasedBalance = await ledger.balance(earned.partnerId, now);
      expect(releasedBalance.available_minor).toBe(5000);
    });
  }
);
