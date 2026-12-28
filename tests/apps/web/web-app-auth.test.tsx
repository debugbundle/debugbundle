// @vitest-environment jsdom

import { selectRowAction } from "./web-table-menu-helpers.js";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import {
  buildApiUrl,
  resetBrowserSessionClientState,
  resolveApiBaseUrl,
  resolveApiResourceUrl
} from "../../../apps/web/src/lib/api.ts";
import {
  resolveDocumentationUrl,
  resolvePublicContactUrl,
  resolvePublicHomeUrl,
  resolvePublicPrivacyUrl,
  resolvePublicTermsUrl
} from "../../../apps/web/src/lib/external-links.ts";
import {
  createBillingSummary,
  createMemberTokenRecord,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

afterEach(() => {
  cleanup();
  resetBrowserSessionClientState();
  window.localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("web app - auth routes", () => {
  it("can submit and advance the auth form after a translator replaces the button label", async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        return requestUrl(input).endsWith("/v1/auth/session")
          ? jsonResponse(200, { session: null })
          : new Promise<Response>((resolve) => {
              finish = resolve;
            });
      })
    );
    render(<App initialEntries={["/login"]} />);
    const button = await screen.findByRole("button", { name: "Send code" });
    await userEvent.type(screen.getByRole("textbox", { name: /email/i }), "owner@example.com");
    const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode()!;
    const translated = document.createElement("font");
    translated.textContent = "Translated label";
    text.parentNode!.replaceChild(translated, text);
    await userEvent.click(button);
    expect(button).toBeDisabled();
    finish(new Response(JSON.stringify({ success: true }), { status: 200 }));
    expect(await screen.findByRole("button", { name: "Verify code" })).toBeInTheDocument();
  });

  it("shows a retryable session failure rather than treating an unavailable session as signed out", async () => {
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new TypeError("Failed to fetch"))
          : jsonResponse(200, { session: null });
      })
    );

    render(<App initialEntries={["/login"]} />);
    expect(await screen.findByText("Your session could not be loaded")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send code" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Send code" })).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it("resolves hosted auth URLs through VITE_API_URL while preserving local relative paths", () => {
    expect(resolveApiBaseUrl({})).toBe("");
    expect(buildApiUrl("/v1/auth/session", {})).toBe("/v1/auth/session");

    expect(resolveApiBaseUrl({ VITE_API_URL: " https://api.debugbundle.com/ " })).toBe(
      "https://api.debugbundle.com"
    );
    expect(buildApiUrl("/v1/auth/session", { VITE_API_URL: "https://api.debugbundle.com/" })).toBe(
      "https://api.debugbundle.com/v1/auth/session"
    );
    expect(
      buildApiUrl("/v1/auth/github/start", { VITE_API_URL: "https://api.debugbundle.com" })
    ).toBe("https://api.debugbundle.com/v1/auth/github/start");
    expect(
      resolveApiResourceUrl("/v1/account/avatar", { VITE_API_URL: "https://api.debugbundle.com/" })
    ).toBe("https://api.debugbundle.com/v1/account/avatar");
    expect(
      resolveApiResourceUrl("https://cdn.example.test/avatar.png", {
        VITE_API_URL: "https://api.debugbundle.com/"
      })
    ).toBe("https://cdn.example.test/avatar.png");
  });

  it("resolves documentation links by environment and supports explicit overrides", () => {
    expect(
      resolveDocumentationUrl(
        { DEV: false, MODE: "production" },
        new URL("https://app.debugbundle.com/dashboard")
      )
    ).toBe("https://debugbundle.com/docs");

    expect(
      resolveDocumentationUrl(
        {
          DEV: false,
          MODE: "production",
          VITE_DOCUMENTATION_URL: "https://docs.example.test/custom"
        },
        new URL("https://app.debugbundle.com/dashboard")
      )
    ).toBe("https://docs.example.test/custom");

    const prodEnv = { DEV: false, MODE: "production" };
    const prodLocation = new URL("https://app.debugbundle.com/login");
    expect(resolvePublicHomeUrl(prodEnv, prodLocation)).toBe("https://debugbundle.com/");
    expect(resolvePublicTermsUrl(prodEnv, prodLocation)).toBe("https://debugbundle.com/terms/");
    expect(resolvePublicPrivacyUrl(prodEnv, prodLocation)).toBe("https://debugbundle.com/privacy/");
    expect(resolvePublicContactUrl(prodEnv, prodLocation)).toBe("https://debugbundle.com/contact/");

    const localEnv = { DEV: true, MODE: "development" };
    const localLocation = new URL("http://localhost:5291/login");
    expect(resolvePublicHomeUrl(localEnv, localLocation)).toBe("http://localhost:5292/");
    expect(resolvePublicTermsUrl(localEnv, localLocation)).toBe("http://localhost:5292/terms/");
    expect(resolvePublicPrivacyUrl(localEnv, localLocation)).toBe("http://localhost:5292/privacy/");
    expect(resolvePublicContactUrl(localEnv, localLocation)).toBe("http://localhost:5292/contact/");
  });

  it.each([
    ["/login", /continue to debugbundle/i, /pick up right where your investigation left off/i],
    ["/signup", /^create your account$/i, /turn production errors into agent-ready debug bundles/i]
  ])(
    "renders the public auth route %s with split brand context",
    async (path, heading, brandHeadline) => {
      const fetchMock = vi.fn((input: RequestInfo | URL) => {
        if (requestUrl(input).endsWith("/v1/auth/session")) {
          return jsonResponse(401, { error: "invalid_session" });
        }

        return jsonResponse(200, { success: true });
      });

      vi.stubGlobal("fetch", fetchMock);

      render(<App initialEntries={[path]} />);

      const title = await screen.findByRole("heading", { name: heading });
      expect(title.closest(".min-h-screen")).toHaveClass("px-4", "sm:px-6");
      const brandAside = screen.getByRole("complementary", { name: /debugbundle overview/i });
      expect(within(brandAside).getByRole("heading", { name: brandHeadline })).toBeInTheDocument();
      expect(within(brandAside).getByText("Built for coding agents")).toBeInTheDocument();
      expect(within(brandAside).getByText("Application security included")).toBeInTheDocument();
      expect(within(brandAside).getByText("Redacted before sharing")).toBeInTheDocument();
      const brandLogoLink = within(brandAside).getByRole("link", { name: "DebugBundle" });
      const homeFooterLink = within(brandAside).getByRole("link", { name: "debugbundle.com" });
      expect(brandLogoLink).toHaveAttribute("href", "http://localhost:5292/");
      expect(brandLogoLink).not.toHaveAttribute("target");
      expect(homeFooterLink).toHaveAttribute("href", "http://localhost:5292/");
      expect(homeFooterLink).not.toHaveAttribute("target");
      expect(brandAside.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
        0
      );
      expect(screen.getByRole("link", { name: /continue with github/i })).toHaveAttribute(
        "data-size",
        "lg"
      );
      expect(screen.getByRole("button", { name: "Send code" })).toHaveAttribute("data-size", "lg");
      expect(screen.getByText(/continue with email/i)).toBeInTheDocument();
      expect(
        screen.queryByRole("checkbox", { name: /allow this signup to be linked/i })
      ).toBeNull();
    }
  );

  it.each(["/login", "/signup"])(
    "places GitHub auth above email with an 'or' divider on %s",
    async (path) => {
      const fetchMock = vi.fn((input: RequestInfo | URL) => {
        if (requestUrl(input).endsWith("/v1/auth/session")) {
          return jsonResponse(401, { error: "invalid_session" });
        }

        return jsonResponse(200, { success: true });
      });

      vi.stubGlobal("fetch", fetchMock);

      render(<App initialEntries={[path]} />);

      const githubLink = await screen.findByRole("link", { name: /continue with github/i });
      const emailInput = await screen.findByLabelText(/email address/i);

      expect(screen.getByText(/^or$/i)).toBeInTheDocument();
      expect(
        githubLink.compareDocumentPosition(emailInput) & Node.DOCUMENT_POSITION_FOLLOWING
      ).not.toBe(0);
    }
  );

  it("redirects to login with a toast when a protected request returns invalid_session", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession()
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/billing"]} />);

    expect(
      await screen.findByRole("heading", { name: /continue to debugbundle/i })
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/your session expired\. please sign in again\./i)
    ).toBeInTheDocument();
  });

  it("redirects unknown signed-out routes back to login", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (requestUrl(input).endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/does-not-exist"]} />);

    expect(
      await screen.findByRole("heading", { name: /continue to debugbundle/i })
    ).toBeInTheDocument();
  });

  it("redirects the retired organization route to projects", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: "solo" })
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary({ plan: "solo" }) });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/organization"]} />);

    expect(await screen.findByRole("heading", { name: /projects/i, level: 1 })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /organization/i, level: 1 })
    ).not.toBeInTheDocument();
  });

  it("requests and verifies an email code from the login screen before landing on the dashboard", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      if (url.endsWith("/v1/auth/request-code")) {
        expect(init?.method).toBe("POST");
        expect(init?.credentials).toBe("include");
        expect(init?.headers).toEqual({ "Content-Type": "application/json" });
        expect(init?.body).toBe(
          JSON.stringify({ email: "owen@example.com", accepted_terms: true })
        );
        return jsonResponse(200, { success: true });
      }

      if (url.endsWith("/v1/auth/verify-code")) {
        expect(init?.method).toBe("POST");
        expect(init?.credentials).toBe("include");
        expect(init?.headers).toEqual({
          "Content-Type": "application/json",
          Accept: "application/json; profile=debugbundle-internal"
        });
        expect(init?.body).toBe(JSON.stringify({ email: "owen@example.com", code: "123456" }));
        return jsonResponse(200, {
          session: createSession()
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary() });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/login"]} />);

    await user.type(await screen.findByLabelText(/email address/i), "owen@example.com");
    await user.click(screen.getByRole("button", { name: /^send code$/i }));

    expect(await screen.findByRole("heading", { name: /check your inbox/i })).toBeInTheDocument();
    expect(await screen.findByLabelText(/six-digit code/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /continue with github/i })).toBeNull();
    expect(screen.queryByLabelText(/email address/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /sign up here/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^verify code$/i })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/six-digit code/i), "123456");
    await user.click(screen.getByRole("button", { name: /^verify code$/i }));

    await screen.findByRole("dialog", { name: "Welcome to DebugBundle" });
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("heading", { name: /incidents today/i })).toBeInTheDocument();
  });

  it("validates the email field before requesting a code", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (requestUrl(input).endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      return jsonResponse(200, { success: true });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/login"]} />);

    const emailInput = await screen.findByLabelText(/email address/i);
    await user.click(screen.getByRole("button", { name: /^send code$/i }));

    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText(/enter your email address to receive a sign-in code/i)
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) => requestUrl(input).endsWith("/v1/auth/request-code"))
    ).toBe(false);
  });

  it("validates the verification code before submitting", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      if (url.endsWith("/v1/auth/request-code")) {
        expect(init?.body).toBe(
          JSON.stringify({ email: "owen@example.com", accepted_terms: true })
        );
        return jsonResponse(200, { success: true });
      }

      return jsonResponse(200, { success: true });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/login"]} />);

    await user.type(await screen.findByLabelText(/email address/i), "owen@example.com");
    await user.click(screen.getByRole("button", { name: /^send code$/i }));

    const codeInput = await screen.findByLabelText(/six-digit code/i);
    await user.click(screen.getByRole("button", { name: /^verify code$/i }));

    expect(codeInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/enter the six-digit code from your email/i)).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) => requestUrl(input).endsWith("/v1/auth/verify-code"))
    ).toBe(false);
  });

  it("shows documentation in the sidebar and keeps the user menu focused on account actions", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession()
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary() });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/dashboard"]} />);

    await screen.findByRole("dialog", { name: "Welcome to DebugBundle" });
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("heading", { name: /incidents today/i })).toBeInTheDocument();

    const documentationLink = screen.getByRole("link", { name: "Documentation" });
    expect(documentationLink).toHaveAttribute("href", "http://localhost:5292/docs");
    expect(documentationLink).toHaveAttribute("target", "_blank");
    await user.click(screen.getByRole("button", { name: /owen@example.com/i }));
    expect(screen.queryByRole("menuitem", { name: /documentation/i })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /^settings$/i })).toBeNull();
  });

  it("uses the same OTP flow on signup and keeps the legal links visible", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      if (url.endsWith("/v1/auth/request-code")) {
        expect(init?.body).toBe(
          JSON.stringify({ email: "owen@example.com", accepted_terms: true })
        );
        return jsonResponse(200, { success: true });
      }

      if (url.endsWith("/v1/auth/verify-code")) {
        expect(init?.body).toBe(JSON.stringify({ email: "owen@example.com", code: "654321" }));
        return jsonResponse(200, {
          session: createSession()
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary() });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/signup"]} />);

    expect(
      (await screen.findByRole("link", { name: /terms of service/i })).getAttribute("href")
    ).toBe("http://localhost:5292/terms/");
    expect(screen.getByRole("link", { name: /privacy policy/i }).getAttribute("href")).toBe(
      "http://localhost:5292/privacy/"
    );

    await user.type(screen.getByLabelText(/email address/i), "owen@example.com");
    await user.click(screen.getByRole("button", { name: /^send code$/i }));
    await user.type(await screen.findByLabelText(/six-digit code/i), "654321");
    await user.click(screen.getByRole("button", { name: /^verify code$/i }));

    await screen.findByRole("dialog", { name: "Welcome to DebugBundle" });
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("heading", { name: /incidents today/i })).toBeInTheDocument();
  });

  it("shows a recoverable GitHub auth callback state when oauth exchange fails", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (requestUrl(input).endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      return jsonResponse(200, { success: true });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/auth/github/callback?error=oauth_exchange_failed"]} />);

    expect(
      await screen.findByRole("heading", { name: /continue with github/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/github sign-in could not be completed/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /continue with github/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to login/i })).toBeInTheDocument();
  });

  it("shows a recoverable GitHub auth callback state when no browser session is created", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (requestUrl(input).endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      return jsonResponse(200, { success: true });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/auth/github/callback"]} />);

    expect(await screen.findByText(/no active browser session was created/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /continue with github/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to login/i })).toBeInTheDocument();
  });

  it("blocks first member-token creation for unverified sessions", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ email_verified_at: null })
        });
      }

      if (url.split("?")[0]?.endsWith("/v1/member/tokens")) {
        return jsonResponse(200, { tokens: [] });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/access-tokens"]} />);

    expect(await screen.findByRole("heading", { name: /access tokens/i })).toBeInTheDocument();
    expect(
      screen.getByText(/complete email sign-in again to verify this address/i)
    ).toBeInTheDocument();
    expect(await screen.findByText(/no access tokens yet/i)).toBeInTheDocument();

    const createButtons = screen.getAllByRole("button", { name: /create access token/i });
    expect(createButtons.length).toBeGreaterThan(0);
    createButtons.forEach((button) => {
      expect(button).toBeDisabled();
    });
  });

  it("creates an access token for verified sessions and reveals the plaintext once", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_id: "11111111-1111-4111-8111-111111111111" })
        });
      }

      if (url.split("?")[0]?.endsWith("/v1/member/tokens") && init?.method === undefined) {
        return jsonResponse(200, {
          tokens: [createMemberTokenRecord()]
        });
      }

      if (url.endsWith("/v1/member/tokens") && init?.method === "POST") {
        expect(init.credentials).toBe("include");
        expect(JSON.parse(init.body as string)).toEqual({
          label: "CI automation",
          scope: {
            mode: "organization",
            organization_id: "11111111-1111-4111-8111-111111111111",
            permissions: ["project:read", "project:write", "project:admin"]
          },
          expires_at: expect.any(String)
        });

        return jsonResponse(201, {
          token: {
            ...createMemberTokenRecord({ token_id: "tok_456", label: "CI automation" }),
            plaintext: "dbundle_mem_secret_123"
          }
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/access-tokens"]} />);

    expect(await screen.findByRole("heading", { name: /access tokens/i })).toBeInTheDocument();
    expect(await screen.findByText(/local mcp/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /create access token/i }));
    await user.type(await screen.findByLabelText(/token label/i), "CI automation");
    expect(screen.getByRole("radio", { name: /current workspace/i })).toBeChecked();
    await user.click(screen.getByRole("button", { name: /^create token$/i }));

    const revealRegion = await screen.findByRole("region", { name: /new token secret/i });
    expect(within(revealRegion).getByText(/dbundle_mem_secret_123/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/ci automation/i)).toBeInTheDocument();
    });
  });

  it("updates the settings page copy for email-code sign-in", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession()
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, {
          billing: createBillingSummary()
        });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/settings"]} />);

    expect(await screen.findByRole("heading", { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.queryByText("ses_123")).toBeNull();
    expect(screen.queryByRole("heading", { name: /verification status/i })).toBeNull();
    expect(screen.getByText(/^Email code$/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /change password/i })).toBeNull();
    expect(screen.getByRole("heading", { name: /account data export/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /email access/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /optional visit analytics/i })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /share optional visit analytics/i })).toBeNull();
  });

  it("supports resending codes and switching back to the email step", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }

      if (url.endsWith("/v1/auth/request-code")) {
        expect(init?.body).toBe(
          JSON.stringify({ email: "owen@example.com", accepted_terms: true })
        );
        return jsonResponse(200, { success: true });
      }

      return jsonResponse(200, { success: true });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/login"]} />);

    await user.type(await screen.findByLabelText(/email address/i), "owen@example.com");
    await user.click(screen.getByRole("button", { name: /^send code$/i }));
    expect(await screen.findByLabelText(/six-digit code/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^verify code$/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /resend code/i }));
    await user.click(screen.getByRole("button", { name: /use a different email/i }));

    expect(screen.queryByLabelText(/six-digit code/i)).toBeNull();
    expect(
      fetchMock.mock.calls.filter(([input]) => requestUrl(input).endsWith("/v1/auth/request-code"))
    ).toHaveLength(2);
  });

  it("shows GitHub-only settings copy when email auth is unavailable", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({
            auth_methods: {
              email: false,
              github: true
            }
          })
        });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, {
          billing: createBillingSummary()
        });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/settings"]} />);

    expect(await screen.findByRole("heading", { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByText(/this account currently relies on github only/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /account data export/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /email access/i })).toBeNull();
  });

  it("downloads the account export from settings", async () => {
    const user = userEvent.setup();
    const createObjectUrlMock = vi.fn(() => "blob:test-url");
    const revokeObjectUrlMock = vi.fn();
    const clickMock = vi.fn();
    const originalCreateElement = document.createElement.bind(document);

    vi.stubGlobal("URL", {
      createObjectURL: createObjectUrlMock,
      revokeObjectURL: revokeObjectUrlMock
    });

    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName === "a") {
        element.click = clickMock;
      }
      return element;
    }) as typeof document.createElement);

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession() });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary() });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      if (url.endsWith("/v1/account/export")) {
        return new Response(JSON.stringify({ organization_id: "org_123" }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Content-Disposition": 'attachment; filename="debugbundle-account-export.json"'
          }
        });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/settings"]} />);

    await user.click(await screen.findByRole("button", { name: /download export/i }));

    await waitFor(() => {
      expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
    });
    expect(clickMock).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlMock).toHaveBeenCalledWith("blob:test-url");
  });

  it("deletes the account from settings and returns to the email auth screen", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession() });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary() });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      if (url.endsWith("/v1/account/delete/request-otp") && init?.method === "POST") {
        expect(init.headers).toEqual({
          "Content-Type": "application/json",
          "X-CSRF-Token": "csrf-token-123"
        });
        expect(init.body).toBe(JSON.stringify({ confirmation_text: "Delete my account" }));

        return jsonResponse(200, { success: true });
      }

      if (url.endsWith("/v1/account") && init?.method === "DELETE") {
        expect(init.headers).toEqual({
          "Content-Type": "application/json",
          "X-CSRF-Token": "csrf-token-123"
        });
        expect(init.body).toBe(
          JSON.stringify({
            confirmation_text: "Delete my account",
            otp: "123456"
          })
        );

        return jsonResponse(200, {
          account: {
            deleted_at: "2026-03-17T12:00:00.000Z",
            organization_id: "org_123",
            user_deleted: true
          }
        });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/settings"]} />);

    await user.click(await screen.findByRole("button", { name: /delete account/i }));

    const dialog = await screen.findByRole("alertdialog");
    await user.type(
      within(dialog).getByLabelText(/type the confirmation phrase/i),
      "Delete my account"
    );
    await user.click(within(dialog).getByRole("button", { name: /send email code/i }));
    await user.type(await within(dialog).findByLabelText(/email verification code/i), "123456");
    await user.click(within(dialog).getByRole("button", { name: /^delete account$/i }));

    expect(
      await screen.findByRole("heading", { name: /continue to debugbundle/i })
    ).toBeInTheDocument();
  });

  it("imports a gravatar avatar from settings with an explicit user action", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession() });
      }

      if (url.endsWith("/v1/billing")) {
        return jsonResponse(200, { billing: createBillingSummary() });
      }

      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }

      if (url.endsWith("/v1/account/avatar/import-gravatar") && init?.method === "POST") {
        expect(init.headers).toEqual({
          "X-CSRF-Token": "csrf-token-123"
        });

        return jsonResponse(200, {
          avatar: {
            source: "gravatar",
            avatar_url: "/v1/account/avatar",
            updated_at: "2026-03-17T12:00:00.000Z"
          }
        });
      }

      return jsonResponse(200, { tokens: [] });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/settings"]} />);

    expect(await screen.findByText(/initials fallback active/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /import from gravatar/i }));
    expect(await screen.findByText(/cached profile avatar active/i)).toBeInTheDocument();
  });

  it("signs out from the authenticated shell and revokes access tokens", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession() });
      }

      if (url.split("?")[0]?.endsWith("/v1/member/tokens") && init?.method === undefined) {
        return jsonResponse(200, { tokens: [createMemberTokenRecord()] });
      }

      if (url.endsWith("/v1/member/tokens/tok_123/revoke") && init?.method === "POST") {
        return jsonResponse(200, { token: { token_id: "tok_123" } });
      }

      if (url.endsWith("/v1/auth/logout") && init?.method === "POST") {
        return jsonResponse(200, { success: true });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/access-tokens"]} />);

    expect(await screen.findByRole("heading", { name: /access tokens/i })).toBeInTheDocument();
    await selectRowAction(user, /^Actions for token /, "Revoke");
    await user.click(await screen.findByRole("button", { name: /revoke token/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/v1\/member\/tokens\/tok_123\/revoke$/),
        expect.objectContaining({ method: "POST" })
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    await user.click(screen.getByRole("button", { name: /owen@example.com/i }));
    await user.click(await screen.findByRole("menuitem", { name: /log out/i }));

    expect(
      await screen.findByRole("heading", { name: /continue to debugbundle/i })
    ).toBeInTheDocument();
  });
});
