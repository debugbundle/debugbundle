import {
  createPayoutManagement,
  type PayoutManagement
} from "../../../packages/referrals/src/payout-management.js";
import { createPayoutPreferenceStore } from "../../../packages/storage/src/payout-preference-store.js";
import { createReferralLedgerStore } from "../../../packages/storage/src/referral-ledger-store.js";
import { createPayoutEvidenceStore } from "../../../packages/storage/src/payout-evidence-store.js";
import { createPayoutEmailStore } from "../../../packages/storage/src/payout-email-store.js";
import { createPayoutOperatorReadStore } from "../../../packages/storage/src/payout-operator-read-store.js";
import { createReferralStore } from "../../../packages/storage/src/referral-store.js";
import type {
  ObjectStoreClient,
  ObjectStoreReader
} from "../../../packages/storage/src/object-store-types.js";
import type { Queryable } from "../../../packages/storage/src/types.js";
import type { ReferralFinance } from "../../../packages/referrals/src/referral-finance.js";

export function createDefaultPayoutPreferences(input: {
  db: Queryable;
  finance: ReferralFinance;
  encryptionKey?: string;
  referralSecret?: string;
  objectStoreWriter?: ObjectStoreClient;
  objectStoreReader?: ObjectStoreReader;
}): PayoutManagement {
  const evidenceStore =
    input.objectStoreWriter && input.objectStoreReader
      ? createPayoutEvidenceStore({
          db: input.db,
          objectStoreWriter: input.objectStoreWriter,
          objectStoreReader: input.objectStoreReader
        })
      : undefined;
  const partners = input.referralSecret
    ? createReferralStore(input.db, { identityHashSecret: input.referralSecret })
    : undefined;
  return createPayoutManagement({
    store: createPayoutPreferenceStore({
      db: input.db,
      ...(input.encryptionKey ? { encryptionKey: input.encryptionKey } : {})
    }),
    ledger: createReferralLedgerStore(
      input.db,
      input.encryptionKey ? { payoutEncryptionKey: input.encryptionKey } : {}
    ),
    ...(partners ? { partners } : {}),
    ...(evidenceStore ? { evidenceStore } : {}),
    emailStore: createPayoutEmailStore(input.db),
    readStore: createPayoutOperatorReadStore(input.db),
    async isOperator(userId) {
      return (await input.finance.earnings(userId)).operator_access;
    }
  });
}
