import { z } from "zod";
import {
  OFFER_OPERATIONS,
  OfferApiError,
  type OfferApi,
  type OfferOperation
} from "../../../packages/referral-client/src/offer-api.js";

const mappings = [
  ["get_referral_payout_policy", "payout_policy"],
  ["get_creator_payout_preferences", "payout_preferences"],
  ["save_creator_payout_preferences", "save_payout_preferences"],
  ["get_referral_programme_payout_balances", "payout_balances"],
  ["prepare_referral_programme_payout", "prepare_payout"],
  ["get_referral_payout_instructions", "payout_instructions"],
  ["get_creator_earnings_breakdown", "earnings_breakdown"],
  ["list_creator_payout_history", "list_payouts"],
  ["list_referral_operator_partner_readiness", "operator_partners"],
  ["list_referral_operator_payout_details", "operator_payouts"],
  ["record_referral_payout_v2", "record_payout"],
  ["cancel_referral_payout", "cancel_payout"],
  ["resend_referral_payout_email", "resend_payout_email"],
  ["list_referral_operator_holds", "operator_holds"],
  ["dismiss_referral_reconciliation_hold", "dismiss_reconciliation_hold"],
  ["get_offer_capabilities", "capabilities"],
  ["list_offer_programmes", "programmes"],
  ["preview_offer", "context"],
  ["get_creator_programme", "creator"],
  ["join_creator_programme", "join"],
  ["claim_creator_code", "code"],
  ["get_creator_code_status", "creator_code_status"],
  ["get_creator_referral_analytics", "creator_analytics"],
  ["get_customer_offer", "customer"],
  ["apply_customer_offer", "apply"],
  ["remove_customer_offer", "remove"],
  ["preview_offer_purchase", "quote"],
  ["checkout_offer_purchase", "checkout"],
  ["retry_signup_offer", "retry_signup"],
  ["get_offer_programme_performance", "operator_performance"],
  ["list_offer_operator_programmes", "operator_programmes"],
  ["list_offer_operator_codes", "operator_codes"],
  ["list_offer_operator_claims", "operator_claims"],
  ["list_offer_operator_grants", "operator_grants"],
  ["create_offer_programme_draft", "draft"],
  ["configure_offer_provider", "provider"],
  ["set_offer_programme_state", "state"],
  ["create_offer_promotion_code", "promotion_code"],
  ["correct_creator_code", "correct_code"],
  ["block_offer_code", "block_code"],
  ["grant_early_offer_purchase", "early_grant"],
  ["revoke_early_offer_purchase", "revoke_grant"],
  ["revoke_offer_claim", "revoke_claim"]
] as const satisfies readonly (readonly [string, OfferOperation])[];
export const OFFER_MCP_TOOL_NAMES = mappings.map(([name]) => name);
const descriptions: Record<OfferOperation, string> = {
  payout_policy:
    "Read fixed recipient-country, method and settlement-currency choices. Accounting remains in USD.",
  payout_preferences:
    "Read your own accepted programmes and masked payout preferences. Never returns bank destinations.",
  save_payout_preferences:
    "Save your own per-programme payment instructions after explicit user request. Sensitive personal data: never copy it into logs, reports or public content. Requires the exact last-read revision; no transfer occurs.",
  payout_balances:
    "Read available USD earnings and masked setup by programme as a billing-authorised payout operator. Programme delegation grants no payout authority.",
  prepare_payout:
    "Reserve available earnings for exactly one programme and freeze its payment instructions after explicit operator request. Retain and reuse claim_id on retry. Does not initiate a bank transfer.",
  payout_instructions:
    "Explicitly reveal sensitive frozen instructions for one prepared payout as a billing-authorised operator. Audited; never copy details into logs, reports, public output or unrelated tool calls.",
  earnings_breakdown:
    "Read your personal referral earnings breakdown by programme, earliest pending clearance date and hold indicators.",
  list_payouts:
    "List your own enriched referral payout history including masked destination, paid date, settlement notes and attached receipt metadata.",
  operator_partners:
    "List partner payout readiness, verified creator contact emails, preference setup status and routine-payout eligibility as a billing operator.",
  operator_payouts:
    "List enriched operator payout batches with status filter, uploaded receipt metadata and creator notification delivery status.",
  record_payout:
    "Record an externally completed payment with optional settled currency/amount/note as a billing operator. Requires uploaded transfer evidence unless allow_without_evidence is explicitly true; atomically queues the creator's payout confirmation email. Does not initiate a transfer.",
  cancel_payout:
    "Cancel an unpaid claimed or uncertain payout batch as a billing operator, releasing ledger entries back to Available and optionally emailing the creator to update payout details. Cancelling an uncertain batch requires confirmed_no_external_transfer=true.",
  resend_payout_email:
    "Queue a retry for a failed or skipped creator payout email notification as a billing operator. Never resends uncertain deliveries automatically.",
  operator_holds:
    "Inspect pending Stripe reconciliation events and held invoices affecting creator payout availability as a billing operator.",
  dismiss_reconciliation_hold:
    "Dismiss a provably orphaned non-referral Stripe reconciliation event blocking payouts as a billing operator with an audited reason.",
  capabilities: "Read supported versioned offer capabilities.",
  programmes:
    "List public active or scheduled referral and introductory programmes with their exact terms.",
  context:
    "Preview the cheapest eligible public offer, retaining the presented referral code and preferring referrals on price ties. Supply target_plan and interval together for an exact invoice comparison. A preview does not establish eligibility or save a discount.",
  quote:
    "Read-only quote for the current Owner's selected plan and interval. Set include_public_offers=true to discover eligible promotions without a saved claim, preserving any creator; otherwise quote the saved offer. Creates no claim or provider session. Amounts exclude tax, calculated at Checkout.",
  checkout:
    "Start or reconcile the exact signed quoted offer only after explicit human purchase confirmation. May create the confirmed introductory claim and a provider Checkout Session; never call merely to inspect pricing.",
  creator: "Read your own creator programme, branded code, legacy code and share link.",
  join: "Join a versioned referral programme only after the human accepts its exact terms version.",
  code: "Reserve a branded creator code after an explicit request. For a one-time replacement supply the expected current code. Earlier links stay with the same creator.",
  creator_code_status: "Check whether your preferred branded creator code can be replaced.",
  creator_analytics:
    "Read your aggregate link visits, attributed accounts, first paid referrals and net commission over 7, 30 or 90 UTC days. Returns no customer records.",
  customer: "Read the verified Owner's current workspace offer and pending public hint.",
  apply:
    "Apply a code to the expected workspace before Checkout. Replacement needs explicit human confirmation; prior paying customers are ineligible.",
  remove:
    "Remove an unreserved customer discount after explicit confirmation. Retains referring partner and history; does not change an issued Checkout.",
  retry_signup:
    "Retry only the current verified signup's already persisted offer intent. Does not claim a newly encountered cookie for an arbitrary account.",
  operator_performance:
    "Read a UTC claim-cohort report of verified cash, actual invoice discounts, commission and reversals. Includes observation coverage; it is not authority to pay.",
  operator_programmes:
    "List programme versions as an explicitly delegated DebugBundle operator, not an ordinary workspace Owner.",
  operator_codes:
    "Page public code ownership and programme bindings as a delegated operator. Filter version_id to read a programme's saved codes. No private customer identity or credentials.",
  operator_claims:
    "Page minimal customer offer states by public code, workspace or version as a delegated operator.",
  operator_grants:
    "Page early-purchase approval history as a delegated operator. Reasons are private operator support data.",
  draft:
    "Create an immutable programme draft or revision as a delegated operator. For a promotion, supply promotion_code to save the chosen public code atomically with the draft; conflicts leave neither record saved. Does not activate or publish it.",
  provider:
    "Bind a verified existing Stripe base-only coupon to a draft. Performs read-only provider validation, not coupon creation or payment.",
  state:
    "Change programme lifecycle only after explicit operator instruction. Activation/scheduling automatically prepares or verifies the Stripe discount and freezes terms; it creates no charge. Pausing preserves owed benefits.",
  promotion_code:
    "Reserve an introductory promotion code for one programme version. No stacking or reassignment.",
  correct_code:
    "Correct a creator alias with explicit operator authority and reason. Old aliases remain bound to the same creator.",
  block_code:
    "Block or unblock a public offer code with explicit operator authority and reason. Preserves code ownership, saved claims and financial history.",
  early_grant:
    "Grant one identified offer claim early-purchase permission with explicit operator instruction, reason and expiry. Public codes alone never bypass the wait.",
  revoke_grant:
    "Revoke new early-purchase admission. Cannot revoke an already-issued provider session or undo payment.",
  revoke_claim:
    "Record substantiated offer revocation with explicit operator instruction and reason. Cannot rewrite consumed invoices or earned commission."
};
export const OFFER_MCP_TOOL_CATALOG = mappings.map(([name, key]) => ({
  name,
  group: "referrals" as const,
  annotations: {
    readOnlyHint: OFFER_OPERATIONS[key].read,
    destructiveHint: !OFFER_OPERATIONS[key].read,
    idempotentHint: OFFER_OPERATIONS[key].read,
    openWorldHint: (
      [
        "customer",
        "quote",
        "checkout",
        "apply",
        "retry_signup",
        "provider",
        "state"
      ] as readonly OfferOperation[]
    ).includes(key)
  },
  read: OFFER_OPERATIONS[key].read,
  description: descriptions[key],
  inputSchema: OFFER_OPERATIONS[key].input.safeExtend({
    bearerToken: z.string().min(1),
    ...(OFFER_OPERATIONS[key].operator
      ? { operatorAuthorization: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }
      : {})
  })
}));
export function createOfferMcpTools(
  api: OfferApi
): Record<
  (typeof OFFER_MCP_TOOL_NAMES)[number],
  (input: Record<string, unknown>) => Promise<unknown>
> {
  return Object.fromEntries(
    mappings.map(([name, key]) => [
      name,
      async (raw: Record<string, unknown>) => {
        try {
          const auth = z
            .object({
              bearerToken: z.string().min(1),
              operatorAuthorization: z
                .string()
                .regex(/^[A-Za-z0-9_-]{43}$/)
                .optional()
            })
            .parse(raw);
          const input = { ...raw };
          delete input["bearerToken"];
          delete input["operatorAuthorization"];
          if (OFFER_OPERATIONS[key].operator && !auth.operatorAuthorization)
            throw new Error("operator_authorization_required");
          return await api.execute(key, input, {
            bearerToken: auth.bearerToken,
            ...(auth.operatorAuthorization ? { operatorProof: auth.operatorAuthorization } : {})
          });
        } catch (error) {
          throw new Error(
            `mcp_tool_error:${error instanceof OfferApiError ? error.code : "invalid_offer_input"}`
          );
        }
      }
    ])
  ) as Record<
    (typeof OFFER_MCP_TOOL_NAMES)[number],
    (input: Record<string, unknown>) => Promise<unknown>
  >;
}
