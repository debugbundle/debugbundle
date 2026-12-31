import {
  PayoutEmailPayloadSchema,
  type PayoutCancellationReason,
  type PayoutEmailPayload
} from "../../referrals/src/payout-evidence-contracts.js";
import {
  escapeHtml,
  renderEmailButton,
  renderEmailKeyValueList,
  renderEmailLayout,
  renderEmailParagraph
} from "./email-layout.js";

const METHOD_LABELS: Record<string, string> = {
  iban: "Bank transfer (IBAN)",
  wise: "Wise",
  revolut: "Revolut",
  paypal: "PayPal",
  us_ach: "US bank transfer (ACH)"
};

const CANCELLATION_REASON_COPY: Record<PayoutCancellationReason, string> = {
  invalid_destination:
    "The transfer could not be completed with the saved payout destination. Please verify your recipient name and account/tag details.",
  transfer_returned:
    "Our payment provider returned the transfer. Please check your payout details or switch to another supported payout method.",
  creator_updated_details:
    "The prepared payout was cancelled so your updated payout preferences can be used instead.",
  operator_cancelled:
    "The prepared payout was cancelled before funds were sent. Please review your payout preferences or reply if you need help."
};

function formatCurrency(minor: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase()
  }).format(minor / 100);
}

function formatUtcDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  }).format(new Date(iso));
}

export function renderCreatorPayoutEmail(
  raw: PayoutEmailPayload,
  options: {
    appBaseUrl: string;
    brandMarkUrl?: string;
  }
): { subject: string; text: string; html: string } {
  const input = PayoutEmailPayloadSchema.parse(raw);
  const url = new URL(options.appBaseUrl);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("creator_email_invalid_origin");
  }
  const paymentsUrl = new URL("/settings/referrals", url.origin).toString();
  const usdFormatted = `${formatCurrency(input.amount_minor, "usd")} USD`;
  const destinationLabel =
    input.method && input.masked_destination
      ? `${METHOD_LABELS[input.method] ?? input.method} (${input.masked_destination})`
      : (input.masked_destination ?? "Agreed external payout method");

  let subject: string;
  let paragraphs: string[];
  let bodyHtml: string;

  if (input.kind === "payout_paid") {
    subject = `Your DebugBundle payout of ${usdFormatted} has been sent`;
    const intro = `Good news — your referral payout of ${usdFormatted} has been sent.`;
    const rows: Array<{ label: string; value: string }> = [
      { label: "Amount (USD)", value: usdFormatted },
      ...(input.programme_name ? [{ label: "Programme", value: input.programme_name }] : []),
      { label: "Payout destination", value: destinationLabel },
      { label: "Payment reference", value: input.external_reference },
      { label: "Date sent (UTC)", value: formatUtcDate(input.paid_at) }
    ];
    if (input.settled_currency && input.settled_amount_minor) {
      rows.push({
        label: "Settled amount",
        value: `${formatCurrency(input.settled_amount_minor, input.settled_currency)} ${input.settled_currency.toUpperCase()}`
      });
    }
    const evidenceLine = input.has_evidence
      ? "A transfer receipt has been attached and is ready to download from Settings → Referrals → Payments."
      : "You can review the payment record and reference in Settings → Referrals → Payments.";
    const arrivalLine =
      "Depending on your bank or payment provider, funds can take 1–3 business days to appear in your account.";
    paragraphs = [
      intro,
      rows.map((r) => `${r.label}: ${r.value}`).join("\n"),
      ...(input.operator_note ? [`Note: ${input.operator_note}`] : []),
      evidenceLine,
      arrivalLine,
      `View your payments: ${paymentsUrl}`
    ];
    bodyHtml =
      renderEmailParagraph(escapeHtml(intro)) +
      renderEmailKeyValueList(
        rows.map((r) => ({ label: r.label, valueHtml: escapeHtml(r.value) }))
      ) +
      (input.operator_note
        ? renderEmailParagraph(`<strong>Note:</strong> ${escapeHtml(input.operator_note)}`)
        : "") +
      renderEmailParagraph(escapeHtml(evidenceLine)) +
      renderEmailParagraph(escapeHtml(arrivalLine)) +
      renderEmailButton({
        label: input.has_evidence ? "View payment & download receipt" : "View your payments",
        url: paymentsUrl
      });
  } else {
    subject = "Action needed: update your DebugBundle payout details";
    const intro = `We had to cancel a prepared payout of ${usdFormatted} before it completed.`;
    const reassurance = `Your full ${usdFormatted} balance has been safely returned to your Available balance — nothing has been lost.`;
    const reasonText = CANCELLATION_REASON_COPY[input.reason];
    const rows: Array<{ label: string; value: string }> = [
      { label: "Returned balance", value: usdFormatted },
      ...(input.programme_name ? [{ label: "Programme", value: input.programme_name }] : []),
      { label: "Previous destination", value: destinationLabel },
      { label: "Date (UTC)", value: formatUtcDate(input.cancelled_at) }
    ];
    const nextSteps =
      "Open Settings → Referrals → Payments to review or update your payout details so we can re-send your payout promptly.";
    paragraphs = [
      intro,
      reassurance,
      reasonText,
      rows.map((r) => `${r.label}: ${r.value}`).join("\n"),
      nextSteps,
      `Update payout preferences: ${paymentsUrl}`
    ];
    bodyHtml =
      renderEmailParagraph(escapeHtml(intro)) +
      renderEmailParagraph(`<strong>${escapeHtml(reassurance)}</strong>`) +
      renderEmailParagraph(escapeHtml(reasonText)) +
      renderEmailKeyValueList(
        rows.map((r) => ({ label: r.label, valueHtml: escapeHtml(r.value) }))
      ) +
      renderEmailParagraph(escapeHtml(nextSteps)) +
      renderEmailButton({
        label: "Update payout preferences",
        url: paymentsUrl
      });
  }

  subject = subject.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 200);
  return {
    subject,
    text: paragraphs.join("\n\n"),
    html: renderEmailLayout({
      eyebrow: "Referrals",
      title: subject,
      preheader: paragraphs[0]!,
      bodyHtml,
      ...(options.brandMarkUrl ? { brandMarkUrl: options.brandMarkUrl } : {})
    })
  };
}
