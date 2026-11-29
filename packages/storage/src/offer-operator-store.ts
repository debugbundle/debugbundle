import {
  OfferOperatorActionSchema,
  isOfferOperatorAllowed,
  type OfferOperatorAction
} from "../../referrals/src/offer-operator-contracts.js";
import { ProgrammeError } from "../../referrals/src/programme-policy.js";
import { createScopedOperatorStore, type ScopedOperatorStore } from "./scoped-operator-store.js";
import type { Queryable } from "./types.js";

export type OfferOperatorStore = ScopedOperatorStore<OfferOperatorAction>;

export function createOfferOperatorStore(
  db: Queryable,
  allowedEmails: readonly string[]
): OfferOperatorStore {
  const allowed = new Set(allowedEmails.map((email) => email.trim().toLowerCase()));
  return createScopedOperatorStore(db, {
    table: "offer_operator_delegations",
    actions: OfferOperatorActionSchema,
    maxActions: 4,
    isAllowed: (email) => isOfferOperatorAllowed(email, allowed),
    unauthorized: () => new ProgrammeError("operator_authorization_required")
  });
}
