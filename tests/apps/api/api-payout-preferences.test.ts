import { afterEach, expect, it, vi } from "vitest";
import { createApiServer } from "../../../apps/api/src/server.js";
import { createTokenApiServer } from "../../helpers/api-tokens.js";
import { mockedObject } from "../../helpers/vitest.js";
import type { ApiDependencies } from "../../../apps/api/src/api-types.js";
import { createPayoutManagement } from "../../../packages/referrals/src/payout-management.js";
import type { PayoutPreferenceStore } from "../../../packages/storage/src/payout-preference-store.js";
import type { ReferralLedgerStore } from "../../../packages/storage/src/referral-ledger-store.js";
import type { PayoutEvidenceStore } from "../../../packages/storage/src/payout-evidence-store.js";
import type { PayoutEmailStore } from "../../../packages/storage/src/payout-email-store.js";
import type { PayoutOperatorReadStore } from "../../../packages/storage/src/payout-operator-read-store.js";
import type { ReferralStore } from "../../../packages/storage/src/referral-store.js";
import { PayoutPreferenceError } from "../../../packages/referrals/src/payout-preferences.js";
import { ProgrammeError } from "../../../packages/referrals/src/programme-policy.js";
import { SESSION_COOKIE_NAME, buildCsrfToken } from "../../../packages/auth/src/index.js";
const user = "11111111-1111-4111-8111-111111111111",
  programme = "22222222-2222-4222-8222-222222222222";
const preference = {
  programme_id: programme,
  revision: programme,
  method: "wise",
  country: "CA",
  currency: "cad",
  masked_destination: "••••vate",
  updated_at: "2026-11-16T00:00:00.000Z"
};
const details = {
  method: "wise",
  country: "CA",
  currency: "cad",
  holder: "Private Recipient",
  destination: "@private"
};
const payload = {
  programme_id: programme,
  expected_revision: null,
  expected_user_id: user,
  details
};
const bearer = { authorization: "Bearer dbundle_mem_test" };
const apps: ReturnType<typeof createTokenApiServer>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});
function setup(configured = true) {
  const store = mockedObject<PayoutPreferenceStore>({
    configured,
    list: vi.fn().mockResolvedValue([{ programme_id: programme, name: "Creators", preference }]),
    save: vi.fn().mockResolvedValue(preference),
    balances: vi.fn().mockResolvedValue([]),
    instructions: vi.fn().mockResolvedValue({
      batch_id: programme,
      partner_id: user,
      programme_id: programme,
      revision: programme,
      details
    })
  });
  const ledger = mockedObject<ReferralLedgerStore>({
    claim: vi.fn().mockRejectedValue(new Error("no_available_commission"))
  });
  const operator = vi.fn().mockResolvedValue(false),
    audit = vi.fn().mockResolvedValue(undefined),
    member = vi
      .fn()
      .mockResolvedValue({ member_id: user, organization_id: programme, role: "owner" });
  const service = createPayoutManagement({
    store,
    ledger,
    isOperator: operator,
    now: () => "2026-11-16T00:00:00.000Z"
  });
  const session = vi.fn().mockResolvedValue({
    session_id: programme,
    user_id: user,
    organization_id: programme,
    email: "owner@example.test",
    email_verified_at: "2026-11-16T00:00:00.000Z",
    session_auth_method: "email_code",
    role: "owner",
    created_at: "2026-11-01T00:00:00.000Z",
    expires_at: "2027-01-01T00:00:00.000Z",
    revoked_at: null
  });
  const app = createTokenApiServer({
    payoutPreferences: service,
    memberAuth: mockedObject<ApiDependencies["memberAuth"]>({ resolveMemberByTokenHash: member }),
    webAuth: { resolveSessionByToken: session },
    auditLogging: { createAuditLog: audit }
  });
  apps.push(app);
  return { app, store, ledger, operator, audit, member, session };
}
it("requires member authentication on all payout surfaces and returns private masked creator data", async () => {
  const f = setup();
  const list = await f.app.inject({ url: "/v2/referrals/payout-preferences", headers: bearer });
  expect(list.statusCode).toBe(200);
  expect(list.headers["cache-control"]).toBe("private, no-store");
  expect(list.json()).toEqual({
    user_id: user,
    programmes: [{ programme_id: programme, name: "Creators", preference }]
  });
  expect(list.body).not.toMatch(/Private Recipient|@private/);
  f.member.mockResolvedValue(null);
  f.session.mockResolvedValue(null);
  for (const [method, url] of [
    ["GET", "/v2/referrals/payout-policy"],
    ["GET", "/v2/referrals/payout-preferences"],
    ["POST", "/v2/referrals/payout-preferences"],
    ["GET", `/v2/referrals/payout-balances?partner_id=${user}`],
    ["POST", "/v2/referrals/payouts/prepare"],
    ["GET", `/v2/referrals/payouts/${programme}/instructions`]
  ] as const)
    expect(
      (
        await f.app.inject({
          method,
          url,
          headers: bearer,
          ...(method === "POST" ? { payload: {} } : {})
        })
      ).statusCode
    ).toBe(401);
});
it("requires CSRF, exact identity, validated input and revision while auditing no sensitive fields", async () => {
  const f = setup(),
    cookie = `${SESSION_COOKIE_NAME}=payout-session`,
    request = {
      method: "POST" as const,
      url: "/v2/referrals/payout-preferences",
      payload,
      headers: { cookie }
    };
  expect((await f.app.inject(request)).statusCode).toBe(403);
  expect(f.store.save).not.toHaveBeenCalled();
  const headers = { cookie, "x-csrf-token": buildCsrfToken("payout-session") };
  expect((await f.app.inject({ ...request, headers })).statusCode).toBe(200);
  expect(f.store.save).toHaveBeenCalledExactlyOnceWith(user, {
    programme_id: programme,
    expected_revision: null,
    details
  });
  expect(JSON.stringify(f.audit.mock.calls)).not.toMatch(/Private Recipient|@private|destination/);
  expect(
    (
      await f.app.inject({
        ...request,
        headers,
        payload: { ...payload, expected_user_id: programme }
      })
    ).json()
  ).toEqual({ error: "payout_context_changed" });
  expect(
    (
      await f.app.inject({
        ...request,
        headers,
        payload: { ...payload, details: { ...details, destination: "https://bad" } }
      })
    ).statusCode
  ).toBe(400);
  vi.mocked(f.store.save)
    .mockRejectedValueOnce(new PayoutPreferenceError("payout_preferences_changed"))
    .mockRejectedValueOnce(new ProgrammeError("operator_authorization_required"))
    .mockRejectedValueOnce(new Error("raw-private-provider-secret"));
  expect((await f.app.inject({ ...request, headers })).statusCode).toBe(409);
  expect((await f.app.inject({ ...request, headers })).statusCode).toBe(403);
  const failed = await f.app.inject({ ...request, headers });
  expect(failed.statusCode).toBe(503);
  expect(failed.body).not.toContain("raw-private");
});
it("denies programme delegation and workspace ownership finance authority; explicit operators reveal audited frozen instructions", async () => {
  const f = setup(),
    url = `/v2/referrals/payouts/${programme}/instructions`;
  expect(
    (
      await f.app.inject({
        url,
        headers: { ...bearer, "x-offer-operator-authorization": "a".repeat(43) }
      })
    ).statusCode
  ).toBe(403);
  expect(f.store.instructions).not.toHaveBeenCalled();
  f.operator.mockResolvedValue(true);
  const response = await f.app.inject({ url, headers: bearer });
  expect(response.statusCode).toBe(200);
  expect(response.json().instructions.details).toEqual(details);
  expect(response.headers["cache-control"]).toBe("private, no-store");
  expect(f.audit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "referral.payout_instructions",
      status: "success",
      metadata: {}
    })
  );
  expect(JSON.stringify(f.audit.mock.calls)).not.toContain("@private");
  expect(
    (
      await f.app.inject({
        url: `/v2/referrals/payout-balances?partner_id=${user}`,
        headers: bearer
      })
    ).json()
  ).toEqual({ programmes: [] });
  const prepare = await f.app.inject({
    method: "POST",
    url: "/v2/referrals/payouts/prepare",
    headers: bearer,
    payload: {
      partner_id: user,
      programme_id: programme,
      preference_revision: programme,
      claim_id: programme
    }
  });
  expect(prepare.statusCode).toBe(409);
  expect(f.ledger.claim).toHaveBeenCalledWith({
    partner_id: user,
    programme_id: programme,
    preference_revision: programme,
    claim_id: programme,
    operator_user_id: user,
    now: "2026-11-16T00:00:00.000Z"
  });
});
it("keeps existing finance usable when new payment setup is unconfigured", async () => {
  const f = setup(false);
  f.operator.mockResolvedValue(true);
  expect(
    (await f.app.inject({ url: "/v2/referrals/payout-policy", headers: bearer })).json()
  ).toMatchObject({
    configured: false,
    currencies: ["usd", "eur", "gbp", "cad", "aud"],
    routine_minimum_usd_minor: 5000
  });
  expect(
    (
      await f.app.inject({
        method: "POST",
        url: "/v2/referrals/payouts/prepare",
        headers: bearer,
        payload: {
          partner_id: user,
          programme_id: programme,
          preference_revision: programme,
          claim_id: programme
        }
      })
    ).statusCode
  ).toBe(503);
  expect(f.ledger.claim).not.toHaveBeenCalled();
});

it("enforces evidence security, receipt upload/download/remove, v2 record/cancel, resend and hold dismissal", async () => {
  const batchId = "33333333-3333-4333-8333-333333333333";
  const evidenceId = "44444444-4444-4444-8444-444444444444";
  const deliveryId = "55555555-5555-4555-8555-555555555555";
  const pdfBytes = Buffer.from("%PDF-1.7\nreceipt-body");
  const evidenceSummary = {
    evidence_id: evidenceId,
    batch_id: batchId,
    filename: "transfer-receipt.pdf",
    content_type: "application/pdf" as const,
    byte_size: pdfBytes.length,
    sha256: "a".repeat(64),
    uploaded_at: "2026-12-31T10:00:00.000Z"
  };
  const enriched = {
    batch_id: batchId,
    partner_id: user,
    partner_code: "ABCD234567",
    currency: "usd" as const,
    amount_minor: 12500,
    status: "paid" as const,
    external_reference: "WISE-2026-01",
    claimed_at: "2026-12-31T09:00:00.000Z",
    paid_at: "2026-12-31T10:00:00.000Z",
    cancelled_at: null,
    cancellation_reason: null,
    programme_id: programme,
    programme_name: "Creators",
    method: "wise" as const,
    country: "CA",
    preferred_currency: "cad" as const,
    masked_destination: "••••vate",
    settled_currency: "cad" as const,
    settled_amount_minor: 17120,
    operator_note: "Paid via Wise",
    evidence: [evidenceSummary],
    email_deliveries: [
      {
        delivery_id: deliveryId,
        kind: "payout_paid" as const,
        status: "queued" as const,
        attempt: 0,
        reason: null,
        created_at: "2026-12-31T10:00:00.000Z",
        sent_at: null
      }
    ],
    account_linked: true
  };
  const store = mockedObject<PayoutPreferenceStore>({
    configured: true,
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn(),
    balances: vi.fn().mockResolvedValue([]),
    instructions: vi.fn().mockResolvedValue(null)
  });
  const ledger = mockedObject<ReferralLedgerStore>({
    claim: vi.fn(),
    recordPayment: vi.fn().mockResolvedValue(enriched),
    cancelPayout: vi.fn().mockResolvedValue({
      ...enriched,
      status: "cancelled",
      paid_at: null,
      cancelled_at: "2026-12-31T10:05:00.000Z",
      cancellation_reason: "invalid_destination"
    })
  });
  const evidenceStore = mockedObject<PayoutEvidenceStore>({
    upload: vi.fn().mockResolvedValue(evidenceSummary),
    remove: vi.fn().mockResolvedValue(undefined),
    download: vi.fn().mockResolvedValue({
      evidence: evidenceSummary,
      body: pdfBytes
    })
  });
  const emailStore = mockedObject<PayoutEmailStore>({
    claim: vi.fn(),
    start: vi.fn(),
    finish: vi.fn(),
    listForBatch: vi.fn().mockResolvedValue(enriched.email_deliveries),
    resendForBatch: vi.fn().mockResolvedValue(enriched.email_deliveries[0])
  });
  const cancelledEnriched = {
    ...enriched,
    status: "cancelled" as const,
    paid_at: null,
    cancelled_at: "2026-12-31T10:05:00.000Z",
    cancellation_reason: "invalid_destination" as const
  };
  const readStore = mockedObject<PayoutOperatorReadStore>({
    listPayoutDetails: vi.fn().mockResolvedValue([enriched]),
    getPayoutDetail: vi
      .fn()
      .mockResolvedValueOnce(enriched)
      .mockResolvedValueOnce(cancelledEnriched),
    listOperatorPartnerReadiness: vi.fn().mockResolvedValue([
      {
        partner_id: user,
        code: "ABCD234567",
        balance: {
          currency: "usd",
          available_minor: 12500,
          pending_minor: 0,
          claimed_minor: 0,
          paid_minor: 0
        },
        account_linked: true,
        contact_email: "creator@example.test",
        configured_programmes_count: 1,
        missing_preferences_programmes_count: 0,
        ready_for_routine_payout: true,
        has_active_batch: false
      }
    ]),
    getCreatorEarningsBreakdown: vi.fn().mockResolvedValue({
      balance: {
        currency: "usd",
        available_minor: 12500,
        pending_minor: 2000,
        claimed_minor: 0,
        paid_minor: 5000
      },
      earliest_pending_available_at: "2027-01-15T00:00:00.000Z",
      has_held_invoices: false,
      has_reconciliation_hold: false,
      programmes: []
    }),
    listOperatorHolds: vi.fn().mockResolvedValue({
      global_payout_hold_active: true,
      pending_reconciliation_events: [
        {
          event_id: "evt_orphan_123",
          event_type: "invoice.paid",
          resource_type: "invoice",
          organization_external_id: null,
          dispatch_generation: 5,
          created_at: "2026-12-30T00:00:00.000Z",
          next_dispatch_at: "2026-12-31T10:05:00.000Z",
          blocks_all_partners: true,
          dismissible: true
        }
      ],
      held_invoices_count: 0
    }),
    dismissOrphanedReconciliationEvent: vi.fn().mockResolvedValue(undefined)
  });
  const partners = mockedObject<ReferralStore>({
    getPartner: vi.fn().mockResolvedValue({ partner_id: user, code: "ABCD234567" })
  });
  const operator = vi.fn().mockResolvedValue(false);
  const audit = vi.fn().mockResolvedValue(undefined);
  const member = vi
    .fn()
    .mockResolvedValue({ member_id: user, organization_id: programme, role: "owner" });
  const service = createPayoutManagement({
    store,
    ledger,
    partners,
    evidenceStore,
    emailStore,
    readStore,
    isOperator: operator,
    now: () => "2026-12-31T10:00:00.000Z"
  });
  const app = createTokenApiServer({
    payoutPreferences: service,
    memberAuth: mockedObject<ApiDependencies["memberAuth"]>({ resolveMemberByTokenHash: member }),
    auditLogging: { createAuditLog: audit }
  });
  apps.push(app);

  // Non-operator cannot upload, delete, record, cancel, or inspect holds
  expect(
    (
      await app.inject({
        method: "POST",
        url: `/v2/referrals/payouts/${batchId}/evidence?filename=receipt.pdf`,
        headers: { ...bearer, "content-type": "application/pdf" },
        payload: pdfBytes
      })
    ).statusCode
  ).toBe(403);
  expect(
    (await app.inject({ url: "/v2/referrals/operator/holds", headers: bearer })).statusCode
  ).toBe(403);

  // Creator CAN download their own receipt with strict security headers
  const creatorDownload = await app.inject({
    method: "GET",
    url: `/v2/referrals/payouts/${batchId}/evidence/${evidenceId}`,
    headers: bearer
  });
  expect(creatorDownload.statusCode).toBe(200);
  expect(creatorDownload.headers["content-type"]).toBe("application/pdf");
  expect(creatorDownload.headers["x-content-type-options"]).toBe("nosniff");
  expect(creatorDownload.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
  expect(creatorDownload.headers["cache-control"]).toBe("private, no-store");
  expect(creatorDownload.headers["content-disposition"]).toBe(
    'attachment; filename="transfer-receipt.pdf"'
  );
  expect(creatorDownload.rawPayload).toEqual(pdfBytes);

  // Creator can fetch earnings breakdown and enriched payout history
  expect(
    (await app.inject({ url: "/v2/referrals/earnings/breakdown", headers: bearer })).statusCode
  ).toBe(200);
  expect(
    (await app.inject({ url: "/v2/referrals/payouts?limit=10", headers: bearer })).statusCode
  ).toBe(200);

  // Operator actions succeed (including application/octet-stream when browsers omit File.type)
  operator.mockResolvedValue(true);
  const uploaded = await app.inject({
    method: "POST",
    url: `/v2/referrals/payouts/${batchId}/evidence?filename=receipt.pdf`,
    headers: { ...bearer, "content-type": "application/octet-stream" },
    payload: pdfBytes
  });
  expect(uploaded.statusCode).toBe(200);
  expect(uploaded.json()).toEqual({ evidence: evidenceSummary });
  expect(audit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "referral.payout_evidence_upload",
      target_id: batchId,
      status: "success"
    })
  );

  // Oversized receipt > 5 MiB returns 413
  const oversized = await app.inject({
    method: "POST",
    url: `/v2/referrals/payouts/${batchId}/evidence?filename=big.pdf`,
    headers: { ...bearer, "content-type": "application/pdf" },
    payload: Buffer.alloc(5 * 1024 * 1024 + 16, 0x41)
  });
  expect(oversized.statusCode).toBe(413);

  // Record payment v2
  const recorded = await app.inject({
    method: "POST",
    url: `/v2/referrals/payouts/${batchId}/paid`,
    headers: bearer,
    payload: {
      external_reference: "WISE-2026-01",
      confirmed_external_payment: true,
      settled_currency: "cad",
      settled_amount_minor: 17120,
      operator_note: "Paid via Wise"
    }
  });
  expect(recorded.statusCode).toBe(200);
  expect(recorded.json().payout.external_reference).toBe("WISE-2026-01");
  expect(audit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "referral.record_payout",
      target_id: batchId
    })
  );

  // Cancel payout v2
  const cancelled = await app.inject({
    method: "POST",
    url: `/v2/referrals/payouts/${batchId}/cancel`,
    headers: bearer,
    payload: {
      reason: "invalid_destination",
      confirmed_no_external_transfer: true,
      notify_creator: true
    }
  });
  expect(cancelled.statusCode).toBe(200);
  expect(cancelled.json().payout.status).toBe("cancelled");

  // Resend payout email
  const resent = await app.inject({
    method: "POST",
    url: `/v2/referrals/payouts/${batchId}/resend-email`,
    headers: bearer,
    payload: {}
  });
  expect(resent.statusCode).toBe(200);
  expect(resent.json().delivery.delivery_id).toBe(deliveryId);

  // Operator partners (ready_only query coercion) & holds + dismiss
  const partnersRes = await app.inject({
    url: "/v2/referrals/operator/partners?ready_only=true&limit=20",
    headers: bearer
  });
  expect(partnersRes.statusCode).toBe(200);
  expect(readStore.listOperatorPartnerReadiness).toHaveBeenCalledWith({
    now: "2026-12-31T10:00:00.000Z",
    readyOnly: true,
    limit: 20
  });
  const holdsRes = await app.inject({ url: "/v2/referrals/operator/holds", headers: bearer });
  expect(holdsRes.statusCode).toBe(200);
  expect(holdsRes.json().global_payout_hold_active).toBe(true);
  const dismissed = await app.inject({
    method: "POST",
    url: "/v2/referrals/operator/holds/dismiss",
    headers: bearer,
    payload: { event_id: "evt_orphan_123", reason: "Verified non-referral orphan event" }
  });
  expect(dismissed.statusCode).toBe(200);
  expect(readStore.dismissOrphanedReconciliationEvent).toHaveBeenCalledWith({
    event_id: "evt_orphan_123",
    operator_user_id: user,
    reason: "Verified non-referral orphan event"
  });

  // Remove evidence
  const removed = await app.inject({
    method: "DELETE",
    url: `/v2/referrals/payouts/${batchId}/evidence/${evidenceId}`,
    headers: bearer
  });
  expect(removed.statusCode).toBe(200);
  expect(removed.json()).toEqual({ ok: true });
});

it("coexists with hosted OpenAI and Custom MCP application/octet-stream parsers", async () => {
  const batchId = "33333333-3333-4333-8333-333333333333";
  const pdfBytes = Buffer.from("%PDF-1.7\nhosted-coexistence-receipt");
  const uploadEvidence = vi.fn().mockResolvedValue({
    evidence_id: "44444444-4444-4444-8444-444444444444",
    batch_id: batchId,
    filename: "receipt.pdf",
    content_type: "application/pdf",
    byte_size: pdfBytes.length,
    sha256: "b".repeat(64),
    uploaded_at: "2026-12-31T10:00:00.000Z"
  });
  const deps = mockedObject<ApiDependencies>({
    memberAuth: mockedObject<ApiDependencies["memberAuth"]>({
      resolveMemberByTokenHash: vi.fn().mockResolvedValue({
        member_id: user,
        organization_id: "org_1"
      })
    }),
    payoutPreferences: {
      uploadEvidence
    } as unknown as ApiDependencies["payoutPreferences"]
  });

  type ServerOptions = NonNullable<Parameters<typeof createApiServer>[1]>;
  const app = createApiServer(deps, {
    openAiMcp: {
      expectedHost: "mcp.debugbundle.com",
      resourceUrl: "https://mcp.debugbundle.com/mcp",
      verifyAccessToken: vi.fn().mockResolvedValue(null),
      listTools: () => [],
      callTool: vi.fn()
    } as unknown as NonNullable<ServerOptions["openAiMcp"]>,
    openAiOAuth: {
      issuer: "https://api.debugbundle.com",
      consentUiBaseUrl: "https://app.debugbundle.com",
      publicOrigin: "https://api.debugbundle.com",
      provider: {
        callback: () => (_req: unknown, res: { end(): void }) => res.end()
      },
      connectionStore: {},
      reviewerStore: {}
    } as unknown as NonNullable<ServerOptions["openAiOAuth"]>,
    customMcp: {
      resourceUrl: "https://mcp.debugbundle.com/custom",
      issuerUrl: "https://api.debugbundle.com/custom-oauth",
      store: {}
    } as unknown as NonNullable<ServerOptions["customMcp"]>,
    customOAuth: {
      issuer: "https://api.debugbundle.com/custom-oauth",
      consentUiBaseUrl: "https://app.debugbundle.com",
      publicOrigin: "https://api.debugbundle.com",
      store: {}
    } as unknown as NonNullable<ServerOptions["customOAuth"]>
  });
  apps.push(app);
  await expect(app.ready()).resolves.toBeDefined();

  // Evidence upload still parses multi-byte application/octet-stream buffers cleanly.
  const uploaded = await app.inject({
    method: "POST",
    url: `/v2/referrals/payouts/${batchId}/evidence?filename=receipt.pdf`,
    headers: {
      ...bearer,
      "content-type": "application/octet-stream"
    },
    payload: pdfBytes
  });
  expect(uploaded.statusCode).toBe(200);
  expect(uploadEvidence).toHaveBeenCalledWith(
    user,
    expect.objectContaining({ batch_id: batchId, buffer: pdfBytes, filename: "receipt.pdf" })
  );

  // Root /mcp application/octet-stream parser remains intact for OAuth discovery probes.
  const mcpProbe = await app.inject({
    method: "POST",
    url: "/mcp",
    headers: {
      host: "mcp.debugbundle.com",
      "x-forwarded-host": "mcp.debugbundle.com",
      "x-forwarded-proto": "https",
      "x-debugbundle-surface": "openai-mcp",
      "content-type": "application/octet-stream"
    },
    payload: Buffer.alloc(0)
  });
  expect(mcpProbe.statusCode).toBe(401);
});
