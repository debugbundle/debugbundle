// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.js";
import { TurnstileWidget } from "../../../apps/web/src/components/system/turnstile-widget.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import {
  createBillingSummary,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

interface RenderedTurnstileHandlers {
  sitekey: string;
  appearance?: "always" | "execute" | "interaction-only";
  action?: string;
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
  "before-interactive-callback"?: () => void;
  "after-interactive-callback"?: () => void;
}

function stubTurnstile() {
  const rendered: RenderedTurnstileHandlers[] = [];
  const reset = vi.fn();
  const remove = vi.fn();
  const renderFn = vi.fn((_container: HTMLElement, options: RenderedTurnstileHandlers) => {
    rendered.push(options);
    return `widget_${rendered.length}`;
  });
  window.turnstile = {
    render: renderFn,
    reset,
    remove
  };
  return { rendered, renderFn, reset, remove };
}

afterEach(() => {
  cleanup();
  resetBrowserSessionClientState();
  delete window.turnstile;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("web app - checkout & signup Turnstile and rate-limit hardening", () => {
  it("renders TurnstileWidget, emits tokens, handles expiry, and resets when resetKey changes", async () => {
    const stub = stubTurnstile();
    const onToken = vi.fn();

    const { rerender } = render(
      <TurnstileWidget
        siteKey="1x00000000000000000000AA"
        action="billing_checkout"
        resetKey={0}
        onToken={onToken}
      />
    );

    await waitFor(() => expect(stub.renderFn).toHaveBeenCalledTimes(1));
    expect(stub.rendered[0]).toMatchObject({
      sitekey: "1x00000000000000000000AA",
      appearance: "interaction-only",
      action: "billing_checkout"
    });
    const widgetContainer = screen.getByTestId("turnstile-widget");
    expect(widgetContainer).toHaveClass("h-0", "opacity-0");
    expect(widgetContainer).toHaveAttribute("aria-hidden", "true");

    act(() => {
      stub.rendered[0]?.["before-interactive-callback"]?.();
    });
    expect(widgetContainer).toHaveClass("space-y-2");
    expect(widgetContainer).not.toHaveClass("h-0");
    expect(widgetContainer).not.toHaveAttribute("aria-hidden");

    act(() => {
      stub.rendered[0]?.callback?.("cf-token-123");
    });
    expect(onToken).toHaveBeenCalledWith("cf-token-123");
    expect(widgetContainer).toHaveClass("h-0", "opacity-0");

    act(() => {
      stub.rendered[0]?.["expired-callback"]?.();
    });
    expect(onToken).toHaveBeenLastCalledWith(null);

    rerender(
      <TurnstileWidget
        siteKey="1x00000000000000000000AA"
        action="billing_checkout"
        resetKey={1}
        onToken={onToken}
      />
    );
    await waitFor(() => expect(stub.reset).toHaveBeenCalledWith("widget_1"));
  });

  it("requires Turnstile on email auth code request and submits the token", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    const stub = stubTurnstile();
    const user = userEvent.setup();
    const requestBodies: unknown[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(401, { error: "invalid_session" });
        }
        if (url.endsWith("/v1/auth/request-code")) {
          requestBodies.push(JSON.parse(typeof init?.body === "string" ? init.body : "{}"));
          return jsonResponse(200, { success: true });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/signup"]} />);

    const emailInput = await screen.findByLabelText(/email address/i);
    await waitFor(() => expect(stub.renderFn).toHaveBeenCalledTimes(1));
    const sendButton = screen.getByRole("button", { name: /^send code$/i });

    await user.type(emailInput, "user@example.com");
    await user.click(sendButton);
    expect(
      await screen.findByText(/complete the security verification check before requesting/i)
    ).toBeInTheDocument();
    expect(requestBodies).toHaveLength(0);

    act(() => {
      stub.rendered[0]?.callback?.("auth-turnstile-token");
    });
    await user.click(sendButton);

    await waitFor(() => expect(requestBodies).toHaveLength(1));
    expect(requestBodies[0]).toEqual({
      email: "user@example.com",
      accepted_terms: true,
      turnstile_token: "auth-turnstile-token"
    });
  });

  it("gates Stripe checkout on Turnstile and shows friendly 429 rate-limit feedback with widget reset", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    const stub = stubTurnstile();
    const user = userEvent.setup();
    const checkoutBodies: unknown[] = [];
    let attempt = 0;
    const assign = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { assign } });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "free" }) });
        }
        if (url.endsWith("/v1/billing")) {
          return jsonResponse(200, {
            billing: createBillingSummary({ plan: "free", billing_state: null })
          });
        }
        if (url.endsWith("/v1/billing/checkout")) {
          attempt += 1;
          checkoutBodies.push(JSON.parse(typeof init?.body === "string" ? init.body : "{}"));
          if (attempt === 1) {
            return jsonResponse(429, { error: "rate_limited" });
          }
          return jsonResponse(200, { url: "https://checkout.stripe.com/ok" });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/billing?plan=solo&interval=month"]} />);

    expect(await screen.findByRole("dialog", { name: /change subscription/i })).toBeInTheDocument();
    await waitFor(() => expect(stub.renderFn).toHaveBeenCalledTimes(1));

    const continueButton = screen.getByRole("button", { name: /continue to stripe/i });
    expect(continueButton).toBeDisabled();

    act(() => {
      stub.rendered[0]?.callback?.("checkout-token-1");
    });
    await waitFor(() => expect(continueButton).toBeEnabled());

    await user.click(continueButton);

    expect(
      await screen.findByText(/too many checkout attempts\. please wait before starting another/i)
    ).toBeInTheDocument();
    expect(stub.reset).toHaveBeenCalledWith("widget_1");
    expect(checkoutBodies[0]).toEqual({
      target_plan: "solo",
      interval: "month",
      turnstile_token: "checkout-token-1"
    });
    expect(continueButton).toBeDisabled();

    act(() => {
      stub.rendered[0]?.callback?.("checkout-token-2");
    });
    await waitFor(() => expect(continueButton).toBeEnabled());
    await user.click(continueButton);

    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/ok"));
    expect(checkoutBodies[1]).toEqual({
      target_plan: "solo",
      interval: "month",
      turnstile_token: "checkout-token-2"
    });
  });

  it("clears the Turnstile token on unmount and hides Turnstile when email is unverified", async () => {
    const stub = stubTurnstile();
    const onToken = vi.fn();

    const { unmount } = render(
      <TurnstileWidget
        siteKey="1x00000000000000000000AA"
        action="billing_checkout"
        onToken={onToken}
      />
    );
    await waitFor(() => expect(stub.renderFn).toHaveBeenCalledTimes(1));
    act(() => {
      stub.rendered[0]?.callback?.("cf-token-unmount");
    });
    expect(onToken).toHaveBeenLastCalledWith("cf-token-unmount");
    unmount();
    expect(onToken).toHaveBeenLastCalledWith(null);
    expect(stub.remove).toHaveBeenCalledWith("widget_1");

    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, {
            session: createSession({ organization_plan: "free", email_verified_at: null })
          });
        }
        if (url.endsWith("/v1/billing")) {
          return jsonResponse(200, {
            billing: createBillingSummary({ plan: "free", billing_state: null })
          });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/billing?plan=solo&interval=month"]} />);
    expect(await screen.findByRole("dialog", { name: /change subscription/i })).toBeInTheDocument();
    expect(screen.queryByTestId("turnstile-widget")).not.toBeInTheDocument();
  });
});
