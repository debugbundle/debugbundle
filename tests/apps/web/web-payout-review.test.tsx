// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { OperatorPayoutReviewCard } from "../../../apps/web/src/components/system/operator-payout-review-card.js";
import { ReferralHistory } from "../../../apps/web/src/components/system/referral-history.js";
import type { EnrichedPayout } from "../../../packages/referrals/src/payout-evidence-contracts.js";

const batchId = "33333333-3333-4333-8333-333333333333";
const partnerId = "11111111-1111-4111-8111-111111111111";
const programmeId = "22222222-2222-4222-8222-222222222222";
const evidenceId = "44444444-4444-4444-8444-444444444444";

HTMLElement.prototype.hasPointerCapture ??= () => false;
HTMLElement.prototype.setPointerCapture ??= () => {};
HTMLElement.prototype.releasePointerCapture ??= () => {};
HTMLElement.prototype.scrollIntoView ??= () => {};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const basePayout: EnrichedPayout = {
  batch_id: batchId,
  partner_id: partnerId,
  partner_code: "ABCD234567",
  currency: "usd",
  amount_minor: 12500,
  status: "claimed",
  external_reference: null,
  claimed_at: "2026-12-31T09:00:00.000Z",
  paid_at: null,
  cancelled_at: null,
  cancellation_reason: null,
  programme_id: programmeId,
  programme_name: "Creators",
  method: "wise",
  country: "CA",
  preferred_currency: "cad",
  masked_destination: "cr••••@exam",
  settled_currency: null,
  settled_amount_minor: null,
  operator_note: null,
  evidence: [],
  email_deliveries: [],
  account_linked: true
};

it("uploads receipt proof, enables recording without override, and submits settled metadata", async () => {
  const user = userEvent.setup();
  const onUpdated = vi.fn();
  const onNotice = vi.fn();
  const evidence = {
    evidence_id: evidenceId,
    batch_id: batchId,
    filename: "wise-receipt.pdf",
    content_type: "application/pdf" as const,
    byte_size: 2048,
    sha256: "a".repeat(64),
    uploaded_at: "2026-12-31T09:30:00.000Z"
  };
  let recordedPayload: Record<string, unknown> | null = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes(`/v2/referrals/payouts/${batchId}/evidence`) && init?.method === "POST") {
        return Response.json({ evidence });
      }
      if (url.endsWith(`/v2/referrals/payouts/${batchId}/paid`) && init?.method === "POST") {
        recordedPayload = JSON.parse(typeof init.body === "string" ? init.body : "") as Record<
          string,
          unknown
        >;
        return Response.json({
          payout: {
            ...basePayout,
            status: "paid",
            external_reference: "WISE-2026-99",
            paid_at: "2026-12-31T10:00:00.000Z",
            settled_currency: "cad",
            settled_amount_minor: 17150,
            operator_note: "Paid via Wise",
            evidence: [evidence]
          }
        });
      }
      return Response.json({ error: "not_found" }, { status: 404 });
    })
  );

  render(
    <OperatorPayoutReviewCard
      payout={basePayout}
      onClose={vi.fn()}
      onNotice={onNotice}
      onUpdated={onUpdated}
    />
  );

  const file = new File(["%PDF-1.7\nreceipt"], "wise-receipt.pdf", { type: "application/pdf" });
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });

  await screen.findByText("wise-receipt.pdf");
  expect(onNotice).toHaveBeenCalledWith("Uploaded receipt wise-receipt.pdf.");
  // Override checkbox disappears once evidence is attached
  expect(screen.queryByRole("checkbox", { name: /Proceed without uploading/i })).toBeNull();

  await user.type(screen.getByLabelText("External payment reference"), "WISE-2026-99");
  await user.type(screen.getByLabelText("Settled amount sent (optional)"), "171.50");
  await user.type(screen.getByLabelText("Note for creator (optional)"), "Paid via Wise");
  await user.click(screen.getByRole("checkbox", { name: /verified.*exact external payment/i }));
  const recordButton = screen.getByRole("button", { name: "Record external payment" });
  expect(recordButton).toBeEnabled();
  await user.click(recordButton);

  await waitFor(() =>
    expect(onNotice).toHaveBeenCalledWith(
      "External payment recorded and creator notification queued."
    )
  );
  expect(recordedPayload).toEqual({
    external_reference: "WISE-2026-99",
    confirmed_external_payment: true,
    settled_currency: "cad",
    settled_amount_minor: 17150,
    operator_note: "Paid via Wise",
    allow_without_evidence: false
  });
});

it("allows operators to cancel a claimed batch and return funds to Available", async () => {
  const user = userEvent.setup();
  const onUpdated = vi.fn();
  const onNotice = vi.fn();
  let cancelPayload: Record<string, unknown> | null = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith(`/v2/referrals/payouts/${batchId}/cancel`) && init?.method === "POST") {
        cancelPayload = JSON.parse(typeof init.body === "string" ? init.body : "") as Record<
          string,
          unknown
        >;
        return Response.json({
          payout: {
            ...basePayout,
            status: "cancelled",
            cancelled_at: "2026-12-31T10:05:00.000Z",
            cancellation_reason: "invalid_destination"
          }
        });
      }
      return Response.json({ error: "not_found" }, { status: 404 });
    })
  );

  render(
    <OperatorPayoutReviewCard
      payout={basePayout}
      onClose={vi.fn()}
      onNotice={onNotice}
      onUpdated={onUpdated}
    />
  );

  await user.click(screen.getByRole("button", { name: "Cancel & release payout" }));
  const confirmCancel = await screen.findByRole("button", { name: "Cancel payout" });
  await user.click(confirmCancel);

  await waitFor(() =>
    expect(onNotice).toHaveBeenCalledWith("Payout cancelled and balance returned to Available.")
  );
  expect(cancelPayload).toEqual({
    reason: "invalid_destination",
    confirmed_no_external_transfer: false,
    notify_creator: true
  });
});

it("shows receipt download links for paid batches in creator history and allows operator review of paid batches", async () => {
  const paidPayout: EnrichedPayout = {
    ...basePayout,
    status: "paid",
    external_reference: "WISE-2026-99",
    paid_at: "2026-12-31T10:00:00.000Z",
    settled_currency: "eur",
    settled_amount_minor: 11480,
    operator_note: "Sent via Wise",
    evidence: [
      {
        evidence_id: evidenceId,
        batch_id: batchId,
        filename: "wise-receipt.pdf",
        content_type: "application/pdf",
        byte_size: 2048,
        sha256: "a".repeat(64),
        uploaded_at: "2026-12-31T09:30:00.000Z"
      }
    ]
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes(`/v2/referrals/payouts/${batchId}/evidence/${evidenceId}`)) {
      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
        status: 200,
        headers: {
          "content-type": "application/pdf",
          "content-disposition": 'attachment; filename="wise-receipt.pdf"'
        }
      });
    }
    return Response.json({ payouts: [paidPayout] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const createObjectUrl = vi.fn(() => "blob:receipt-test");
  const revokeObjectUrl = vi.fn();
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: createObjectUrl,
    revokeObjectURL: revokeObjectUrl
  });
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  const user = userEvent.setup();
  const view = render(<ReferralHistory kind="payouts" />);
  const receiptButton = await screen.findByRole("button", { name: /Receipt/i });
  await user.click(receiptButton);
  await waitFor(() => expect(createObjectUrl).toHaveBeenCalledOnce());
  expect(clickSpy).toHaveBeenCalledOnce();
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:receipt-test");
  expect(screen.getByText(/114\.80 EUR/)).toBeVisible();
  expect(screen.getByText("Sent via Wise")).toBeVisible();
  clickSpy.mockRestore();
  view.unmount();

  const onReview = vi.fn();
  render(<ReferralHistory kind="payouts" operator onReview={onReview} />);
  await user.click(await screen.findByRole("button", { name: `Actions for payment ${batchId}` }));
  await user.click(await screen.findByRole("menuitem", { name: "View details" }));
  expect(onReview).toHaveBeenCalledWith(
    expect.objectContaining({ batch_id: batchId, status: "paid" })
  );
});
