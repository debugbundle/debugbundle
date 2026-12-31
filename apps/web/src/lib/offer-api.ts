import { z } from "zod";
import { PublicOfferPreviewSchema } from "../../../../packages/referrals/src/programme-policy.js";
import {
  PayoutEvidenceSummarySchema,
  type PayoutEvidenceSummary
} from "../../../../packages/referrals/src/payout-evidence-contracts.js";
const PublicOfferResponseSchema = z.object({ offer: PublicOfferPreviewSchema.nullable() }).strict();
import {
  createOfferApi,
  OfferApiError
} from "../../../../packages/referral-client/src/offer-api.js";
import {
  buildApiUrl,
  buildBrowserSessionHeaders,
  parseAttachmentFilename,
  readJson,
  ApiRequestError
} from "./api-client.js";

export const offerApi = createOfferApi({
  async request({ method, path, body }) {
    const response = await fetch(buildApiUrl(path), {
      method,
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: buildBrowserSessionHeaders(body !== undefined),
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    try {
      return { status: response.status, body: await readJson<unknown>(response) };
    } catch (error) {
      if (error instanceof ApiRequestError) throw new OfferApiError(error.status, error.code);
      throw error;
    }
  }
});
const messages: Record<string, string> = {
  payout_preferences_changed:
    "Payment preferences changed. Reload and review the current details before retrying.",
  payout_context_changed:
    "Your account changed. Reload your referrals before saving payment details.",
  payout_preferences_required:
    "The creator needs to save payout preferences for this programme first.",
  payout_preferences_unavailable:
    "Payment preferences are temporarily unavailable. Please retry or contact support.",
  payout_programme_not_owned:
    "This programme is not available for your creator account. Reload your referrals.",
  payout_operator_required: "Payment review requires separate billing-operator access.",
  payout_instructions_unavailable:
    "The recorded payment instructions could not be verified. Do not send a payment until this is resolved.",
  payout_evidence_required:
    "Upload a transfer receipt (PDF or image) before marking this payout as paid, or confirm that no receipt is available.",
  payout_evidence_too_large: "Receipt file exceeds the 5 MB size limit.",
  payout_evidence_unsupported_type:
    "Unsupported file format. Upload a PDF, PNG, JPEG or WebP receipt.",
  payout_evidence_invalid: "Select a valid non-empty receipt file.",
  payout_evidence_limit_reached: "Maximum of 5 receipt files can be attached to one payout.",
  payout_evidence_immutable: "Receipts cannot be removed after a payout has been finalised.",
  payout_evidence_not_found: "This receipt could not be found.",
  payout_evidence_unavailable:
    "Receipt storage is temporarily unavailable. Please retry in a moment.",
  payout_cancelled: "This payout batch was cancelled and can no longer be modified.",
  payout_cancel_conflict: "This payout batch was already cancelled with a different reason.",
  payout_uncertain_cancel_confirmation_required:
    "Confirm that your payment provider verified no external transfer settled before cancelling an uncertain payout.",
  payout_already_paid: "This payout batch has already been recorded as paid.",
  payout_reference_conflict:
    "This external reference conflicts with an existing payout record. Check the transfer before retrying.",
  payout_email_uncertain:
    "The previous email outcome is uncertain. Verify whether the creator received it before sending another message.",
  payout_email_already_sent: "The payout notification email was already sent.",
  payout_email_not_found: "No payout notification delivery exists for this batch.",
  payout_recipient_unavailable:
    "The creator's account is unlinked or unverified, so a notification email cannot be sent.",
  reconciliation_event_not_found: "This reconciliation event could not be found.",
  reconciliation_event_not_dismissible:
    "This event is linked to a known account or referral record and cannot be dismissed.",
  no_available_commission: "There is no available commission to claim for this programme.",
  payout_already_claimed:
    "A payout for this partner is already active. Finalise or cancel it before preparing a new one.",
  payout_claim_conflict:
    "This payout preparation ID conflicts with an existing batch. Reload and review current payouts.",
  attribution_frozen:
    "An existing offer or checkout has locked attribution. Retry that purchase or contact support.",
  ineligible_customer:
    "This introductory offer is available only before the first eligible paid purchase.",
  invalid_referral_code:
    "This legacy referral code is invalid or is no longer accepting new claims.",
  invalid_offer_code: "This code is invalid or is no longer accepting new claims.",
  creator_code_unavailable: "This code is already in use or reserved. Choose another.",
  creator_code_already_claimed: "Contact support for another code correction.",
  creator_code_changed: "Your preferred code changed. Reload Referrals to review the current code.",
  programme_terms_mismatch: "The terms changed. Reload and review them before joining.",
  programme_claim_limit: "This programme has reached its claim limit.",
  programme_discount_invalid:
    "The discount must leave a positive base invoice for every eligible plan and billing interval. Create a revision with a lower discount.",
  programme_unavailable:
    "This programme is currently unavailable. Saved benefits and earnings remain recorded.",
  programme_payment_setup_failed:
    "The payment discount could not be prepared or verified. The programme was not activated. Retry to check payment setup again.",
  offer_ineligible:
    "This introductory offer is available before your first paid subscription, on its eligible plans.",
  offer_frozen:
    "An existing checkout or payment has locked this offer. Retry that purchase or contact support.",
  offer_context_changed: "The workspace or offer changed. Reload and review the offer again.",
  offer_confirmation_required:
    "The quote changed or expired. Review the offer again before checkout.",
  offer_expired: "This campaign offer has expired. Choose another eligible code or remove it.",
  email_verification_required: "Verify your email address before starting a paid subscription.",
  rate_limited:
    "Too many checkout attempts. Please wait a bit before starting another checkout session.",
  turnstile_token_required:
    "Complete the security verification check before continuing to checkout.",
  turnstile_verification_failed:
    "Security verification failed or expired. Complete the check and try again.",
  paid_purchase_locked:
    "Paid purchase is not yet available. Your saved discount will remain available when purchase unlocks."
};
export function offerErrorMessage(error: unknown): string {
  return error instanceof OfferApiError
    ? (messages[error.code] ?? "The offer could not be confirmed. Retry or contact support.")
    : "Offer details could not be reached. Please retry.";
}

/** Anonymous, exact-Origin hint only; authenticated claims use execute("apply"). */
export async function setSignupOfferHint(
  code: string,
  explicit = false
): Promise<z.infer<typeof PublicOfferPreviewSchema> | null> {
  return mutateSignupOfferHint("POST", { code, explicit_correction: explicit });
}

/** Clears only the anonymous hint; saved workspace benefits are managed in Billing. */
export async function clearSignupOfferHint(): Promise<void> {
  if ((await mutateSignupOfferHint("DELETE")) !== null)
    throw new Error("Offer hint was not cleared");
}

export function payoutEvidenceDownloadUrl(batchId: string, evidenceId: string): string {
  return buildApiUrl(
    `/v2/referrals/payouts/${encodeURIComponent(batchId)}/evidence/${encodeURIComponent(evidenceId)}`
  );
}

/** Download an authenticated receipt via fetch + Blob so session cookies,
 * 401 expiry handling and inline error feedback work cleanly across origins. */
export async function downloadPayoutEvidence(
  batchId: string,
  evidenceId: string,
  fallbackFilename: string
): Promise<void> {
  const response = await fetch(payoutEvidenceDownloadUrl(batchId, evidenceId), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) {
    try {
      await readJson<unknown>(response);
    } catch (error) {
      if (error instanceof ApiRequestError) throw new OfferApiError(error.status, error.code);
      throw error;
    }
    throw new OfferApiError(response.status, "payout_evidence_unavailable");
  }
  const blob = await response.blob();
  const filename =
    parseAttachmentFilename(response.headers.get("Content-Disposition")) ?? fallbackFilename;
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.click();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadPayoutEvidence(
  batchId: string,
  file: File
): Promise<PayoutEvidenceSummary> {
  const headers = buildBrowserSessionHeaders(false);
  headers["Content-Type"] = file.type || "application/octet-stream";
  const url = buildApiUrl(
    `/v2/referrals/payouts/${encodeURIComponent(batchId)}/evidence?filename=${encodeURIComponent(file.name)}`
  );
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
    headers,
    body: file
  });
  try {
    const parsed = z
      .object({ evidence: PayoutEvidenceSummarySchema })
      .strict()
      .parse(await readJson<unknown>(response));
    return parsed.evidence;
  } catch (error) {
    if (error instanceof ApiRequestError) throw new OfferApiError(error.status, error.code);
    throw error;
  }
}

export async function removePayoutEvidence(batchId: string, evidenceId: string): Promise<void> {
  const response = await fetch(
    buildApiUrl(
      `/v2/referrals/payouts/${encodeURIComponent(batchId)}/evidence/${encodeURIComponent(evidenceId)}`
    ),
    {
      method: "DELETE",
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: buildBrowserSessionHeaders(false)
    }
  );
  try {
    await readJson<unknown>(response);
  } catch (error) {
    if (error instanceof ApiRequestError) throw new OfferApiError(error.status, error.code);
    throw error;
  }
}

async function mutateSignupOfferHint(
  method: "POST" | "DELETE",
  body?: { code: string; explicit_correction: boolean }
): Promise<z.infer<typeof PublicOfferPreviewSchema> | null> {
  const response = await fetch(buildApiUrl("/v2/offers/pending"), {
    method,
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: buildBrowserSessionHeaders(body !== undefined),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  try {
    return PublicOfferResponseSchema.parse(await readJson<unknown>(response)).offer;
  } catch (error) {
    if (error instanceof ApiRequestError) throw new OfferApiError(error.status, error.code);
    throw error;
  }
}
