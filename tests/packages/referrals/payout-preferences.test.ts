import { expect, it, vi } from "vitest";
import { sanitizeTelemetry } from "../../../packages/redaction/src/index.js";
import { REFERRAL_PAYOUT_REDACT_FIELDS } from "../../../packages/referrals/src/payout-privacy.js";
it("conceals payment details in structured telemetry and captured body text without losing standard secret protection", () => {
  const details = {
    holder: "Private Recipient",
    destination: "@private",
    iban: "DE89370400440532013000",
    wisetag: "@wisesecret",
    revtag: "@revsecret",
    encrypted_details: "encv1.private",
    password: "password-secret",
    authorization: "Bearer private-secret"
  };
  const output = sanitizeTelemetry(
    {
      request_body: { details },
      breadcrumbs: [{ data: { request_body: JSON.stringify({ details }) } }]
    },
    { additionalKeys: REFERRAL_PAYOUT_REDACT_FIELDS }
  );
  expect(output.ok).toBe(true);
  expect(JSON.stringify(output)).not.toMatch(
    /Private Recipient|@private|DE893704|@wisesecret|@revsecret|encv1.private|password-secret|private-secret/
  );
});
import {
  PayoutDetailsSchema,
  maskPayoutDestination,
  PAYOUT_CURRENCIES,
  PAYOUT_MINIMUM_USD_MINOR
} from "../../../packages/referrals/src/payout-preferences.js";
const details = {
  method: "iban",
  holder: "Owen Far",
  country: "MT",
  currency: "usd",
  destination: "DE89 3704 0044 0532 0130 00"
};
it("normalises valid payment instructions and provides all approved currencies", () => {
  expect(PayoutDetailsSchema.parse(details).destination).toBe("DE89370400440532013000");
  expect(PAYOUT_CURRENCIES).toEqual(["usd", "eur", "gbp", "cad", "aud"]);
  expect(PAYOUT_MINIMUM_USD_MINOR).toBe(5000);
  for (const method of ["wise", "revolut"])
    expect(
      PayoutDetailsSchema.parse({ ...details, method, destination: " @owen.far " }).destination
    ).toBe("@owen.far");
});
it("rejects bad checksums, tags, unsupported destinations and control characters", () => {
  for (const change of [
    { destination: "DE00370400440532013000" },
    { method: "wise", destination: "https://wise.com/owen" },
    { method: "revolut", destination: "ab" },
    { country: "RU" },
    { country: "UA" },
    { currency: "jpy" },
    { holder: "Owen\nFar" },
    { password: "never accept credentials" }
  ])
    expect(PayoutDetailsSchema.safeParse({ ...details, ...change }).success).toBe(false);
});
it("always conceals part of a destination, including very short payment tags", () => {
  expect(maskPayoutDestination("DE89370400440532013000")).toBe("••••3000");
  expect(maskPayoutDestination("@abc")).toBe("••••c");
  expect(maskPayoutDestination("creator@example.com")).toBe("cr••••@exam");
  expect(maskPayoutDestination("a@b.co")).toBe("a••••@b.co");
});

import {
  PAYOUT_METHODS,
  validUsRoutingNumber,
  validBicSwift,
  isIbanCountry
} from "../../../packages/referrals/src/payout-preferences.js";
import {
  CancelPayoutSchema,
  RecordPayoutV2Schema,
  detectPayoutEvidenceContentType,
  sanitizePayoutEvidenceFilename
} from "../../../packages/referrals/src/payout-evidence-contracts.js";
import { deliverPayoutEmail } from "../../../packages/referrals/src/payout-email-delivery.js";
import { ReportEmailTransportError } from "../../../packages/email/src/ses-transport.js";
import type { PayoutEmailStore } from "../../../packages/storage/src/payout-email-store.js";

it("supports expanded payout methods (PayPal, US ACH, Wise email, optional IBAN BIC) and redacts new fields", () => {
  expect(PAYOUT_METHODS).toEqual(["iban", "wise", "revolut", "paypal", "us_ach"]);
  expect(isIbanCountry("DE")).toBe(true);
  expect(isIbanCountry("US")).toBe(false);
  expect(validUsRoutingNumber("021000021")).toBe(true);
  expect(validUsRoutingNumber("021000022")).toBe(false);
  expect(validBicSwift("COBADEFFXXX")).toBe(true);
  expect(validBicSwift("BAD")).toBe(false);

  // PayPal
  expect(
    PayoutDetailsSchema.parse({
      method: "paypal",
      holder: "Alex Creator",
      country: "US",
      currency: "usd",
      destination: " Alex@Creator.IO "
    })
  ).toMatchObject({ method: "paypal", destination: "alex@creator.io" });
  expect(
    PayoutDetailsSchema.safeParse({
      method: "paypal",
      holder: "Alex",
      country: "US",
      currency: "usd",
      destination: "@not-an-email"
    }).success
  ).toBe(false);

  // Wise accepts either @wisetag or email
  expect(
    PayoutDetailsSchema.parse({
      method: "wise",
      holder: "Alex Creator",
      country: "AU",
      currency: "aud",
      destination: "Alex@Wise.Test"
    }).destination
  ).toBe("alex@wise.test");

  // US ACH requires country=US, valid ABA routing number and 4-17 digit account number
  expect(
    PayoutDetailsSchema.parse({
      method: "us_ach",
      holder: "Alex Creator",
      country: "US",
      currency: "usd",
      routing_number: "021-000-021",
      destination: "1234 5678 9012"
    })
  ).toMatchObject({
    method: "us_ach",
    routing_number: "021000021",
    destination: "123456789012"
  });
  for (const invalidAch of [
    { country: "CA", routing_number: "021000021", destination: "12345678" },
    { country: "US", routing_number: "021000022", destination: "12345678" },
    { country: "US", destination: "12345678" },
    { country: "US", routing_number: "021000021", destination: "123" }
  ]) {
    expect(
      PayoutDetailsSchema.safeParse({
        method: "us_ach",
        holder: "Alex",
        currency: "usd",
        ...invalidAch
      }).success
    ).toBe(false);
  }

  // IBAN with optional BIC/SWIFT & country length validation
  expect(
    PayoutDetailsSchema.parse({
      ...details,
      bic: " cobadeffxxx "
    }).bic
  ).toBe("COBADEFFXXX");
  expect(PayoutDetailsSchema.safeParse({ ...details, bic: "INVALID" }).success).toBe(false);
  // German IBAN must be 22 chars; 20-char DE IBAN fails even if mod97 happened to match
  expect(
    PayoutDetailsSchema.safeParse({ ...details, destination: "DE8937040044053201" }).success
  ).toBe(false);

  // Redaction covers bic, routing_number, paypal
  const redacted = sanitizeTelemetry(
    {
      request_body: {
        bic: "COBADEFFXXX",
        routing_number: "021000021",
        paypal: "secret@paypal.test"
      }
    },
    { additionalKeys: REFERRAL_PAYOUT_REDACT_FIELDS }
  );
  expect(JSON.stringify(redacted)).not.toMatch(/COBADEFFXXX|021000021|secret@paypal\.test/);
});

it("detects allowed receipt magic bytes and rejects unsafe or forged file types", () => {
  expect(detectPayoutEvidenceContentType(Buffer.from("%PDF-1.7\nreceipt"))).toBe("application/pdf");
  expect(
    detectPayoutEvidenceContentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ).toBe("image/png");
  expect(detectPayoutEvidenceContentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(
    detectPayoutEvidenceContentType(
      Buffer.from([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
    )
  ).toBe("image/webp");
  for (const unsafe of [
    Buffer.alloc(0),
    Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"),
    Buffer.from("<html><body>phish</body></html>"),
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
    Buffer.from("plain text pretending to be pdf")
  ]) {
    expect(detectPayoutEvidenceContentType(unsafe)).toBeNull();
  }
  expect(sanitizePayoutEvidenceFilename("../../evil\r\nreceipt.pdf", "application/pdf")).toBe(
    "evil-receipt.pdf"
  );
  expect(sanitizePayoutEvidenceFilename("   ", "image/png")).toBe("payout-receipt.png");
});

it("validates paired settlement fields and cancellation confirmation contracts", () => {
  const batch = "11111111-1111-4111-8111-111111111111";
  expect(
    RecordPayoutV2Schema.safeParse({
      batch_id: batch,
      external_reference: "WISE-001",
      confirmed_external_payment: true,
      settled_currency: "eur"
    }).success
  ).toBe(false);
  expect(
    RecordPayoutV2Schema.safeParse({
      batch_id: batch,
      external_reference: "WISE-001",
      confirmed_external_payment: true,
      settled_currency: "eur",
      settled_amount_minor: 9240
    }).success
  ).toBe(true);
  expect(
    CancelPayoutSchema.safeParse({
      batch_id: batch,
      reason: "invalid_destination",
      confirmed_no_external_transfer: false,
      notify_creator: true
    }).success
  ).toBe(true);
});

it("delivers payout emails with a committed send fence and never auto-resends uncertain outcomes", async () => {
  const delivery = {
    id: "11111111-1111-4111-8111-111111111111",
    batch_id: "22222222-2222-4222-8222-222222222222",
    partner_id: "33333333-3333-4333-8333-333333333333",
    user_id: "55555555-5555-4555-8555-555555555555",
    token: "44444444-4444-4444-8444-444444444444",
    attempt: 1,
    kind: "payout_paid" as const,
    payload: {
      kind: "payout_paid" as const,
      batch_id: "22222222-2222-4222-8222-222222222222",
      amount_minor: 12500,
      currency: "usd" as const,
      external_reference: "WISE-123",
      paid_at: "2026-12-31T10:00:00.000Z",
      programme_name: "Creators",
      method: "wise" as const,
      masked_destination: "cr••••@exam",
      preferred_currency: "eur" as const,
      settled_currency: "eur" as const,
      settled_amount_minor: 11450,
      operator_note: "Paid via Wise",
      has_evidence: true
    }
  };
  const finished: unknown[] = [];
  const store: PayoutEmailStore = {
    claim: async () => delivery,
    start: async () => "creator@example.test",
    finish: async (_claim, outcome) => {
      finished.push(outcome);
    },
    listForBatch: async () => [],
    resendForBatch: async () => {
      throw new Error("unused");
    }
  };
  const sent = await deliverPayoutEmail({
    store,
    transport: { send: async () => ({ provider_message_id: "ses-msg-1" }) },
    appBaseUrl: "https://app.debugbundle.test"
  });
  expect(sent).toEqual({ processed: true });
  expect(finished[0]).toEqual({ state: "sent", provider_message_id: "ses-msg-1" });

  // Uncertain transport outcome marks uncertain and surfaces attention without retry
  const uncertain = await deliverPayoutEmail({
    store,
    transport: {
      send: async () => {
        throw new ReportEmailTransportError("uncertain");
      }
    },
    appBaseUrl: "https://app.debugbundle.test"
  });
  expect(uncertain).toEqual({
    processed: true,
    attention: { delivery_id: delivery.id, state: "uncertain" }
  });
  expect(finished[1]).toEqual({ state: "uncertain" });

  // Explicit rejection marks rejected for bounded retry
  const rejected = await deliverPayoutEmail({
    store,
    transport: {
      send: async () => {
        throw new ReportEmailTransportError("rejected");
      }
    },
    appBaseUrl: "https://app.debugbundle.test"
  });
  expect(rejected).toEqual({
    processed: true,
    attention: { delivery_id: delivery.id, state: "rejected" }
  });
  expect(finished[2]).toEqual({ state: "rejected" });

  // When start returns null (unverified email / unlinked account), transport is never invoked
  const sendSpy = vi.fn();
  const noEmail = await deliverPayoutEmail({
    store: { ...store, start: async () => null },
    transport: { send: sendSpy },
    appBaseUrl: "https://app.debugbundle.test"
  });
  expect(noEmail).toEqual({ processed: true });
  expect(sendSpy).not.toHaveBeenCalled();
});
