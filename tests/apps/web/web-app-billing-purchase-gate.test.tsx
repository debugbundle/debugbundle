// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../../../apps/web/src/app.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import {
  createBillingSummary,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

afterEach(() => {
  cleanup();
  resetBrowserSessionClientState();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function preview(
  activeTrial: boolean,
  options: { now?: string; emailVerifiedAt?: string | null } = {}
) {
  const now = options.now ?? "2026-10-22T15:00:00Z";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url.endsWith("/v1/auth/session"))
      return jsonResponse(200, {
        session: createSession(
          options.emailVerifiedAt === undefined
            ? {}
            : { email_verified_at: options.emailVerifiedAt }
        )
      });
    if (url.endsWith("/v1/billing"))
      return jsonResponse(200, {
        billing: createBillingSummary({
          plan: activeTrial ? "solo" : "free",
          billing_state: activeTrial ? "trialing" : null,
          stripe_customer_id: null,
          trial: {
            available: !activeTrial,
            active: activeTrial,
            plan: activeTrial ? "solo" : null,
            started_at: activeTrial ? "2026-10-22T15:00:00Z" : null,
            ends_at: activeTrial ? "2026-11-05T15:00:00Z" : null,
            used_at: activeTrial ? "2026-10-22T15:00:00Z" : null,
            converted_at: null,
            expired_at: null,
            days_remaining: activeTrial ? 14 : null
          }
        })
      });
    return jsonResponse(404, { error: "not_found" });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<App initialEntries={["/billing"]} />);
  return fetchMock;
}

it("allows a verified first-time Free account to either start a 14-day trial or subscribe immediately", async () => {
  const fetchMock = preview(false);
  expect(
    await screen.findByText(/start a paid-plan trial before you subscribe/i)
  ).toBeInTheDocument();
  expect(screen.queryByText("Paid subscriptions")).toBeNull();
  expect(screen.queryByText(/paid subscriptions unlock/i)).toBeNull();
  expect(screen.getByRole("button", { name: "Start Solo trial" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Upgrade to Solo" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Upgrade to Team" })).toBeEnabled();
  expect(
    fetchMock.mock.calls.some(([url]) => requestUrl(url).endsWith("/v1/billing/checkout"))
  ).toBe(false);
});

it("allows immediate paid conversion and tier switching on day 0 of an active trial", async () => {
  preview(true);
  expect(await screen.findByRole("button", { name: "Convert to Solo paid" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Try Team" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Try Business" })).toBeEnabled();
  expect(screen.queryByText("Paid subscriptions")).toBeNull();
  expect(screen.queryByText(/paid subscriptions unlock/i)).toBeNull();
  expect(screen.queryByRole("link", { name: "Contact us" })).toBeNull();
});

it("disables paid checkout controls and prompts for email verification when the owner email is unverified", async () => {
  preview(false, { emailVerifiedAt: null });
  expect(
    await screen.findByText(/verify your email address before subscribing/i)
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Start Solo trial" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Upgrade to Solo" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Upgrade to Team" })).toBeDisabled();
});

it("disables trial conversion when the owner email is unverified while keeping trial tier switching available", async () => {
  preview(true, { emailVerifiedAt: null });
  expect(
    await screen.findByText(/verify your email address before subscribing/i)
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Convert to Solo paid" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Try Team" })).toBeEnabled();
});
