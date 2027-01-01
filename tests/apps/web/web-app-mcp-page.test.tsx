// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

const PROJECT_A = "33333333-3333-4333-8333-333333333333";
const PROJECT_B = "44444444-4444-4444-8444-444444444444";

afterEach(() => {
  cleanup();
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("web app - AI & MCP onboarding and custom OAuth consent", () => {
  it("renders hosted Remote MCP URL, client tabs, unified connections, and manual OAuth client creation on /mcp", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession() });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }
      if (url.endsWith("/v1/mcp/config")) {
        return jsonResponse(200, {
          custom_mcp_enabled: true,
          custom_mcp_url: "https://mcp.debugbundle.com/mcp",
          openai_mcp_enabled: true,
          openai_mcp_url: "https://mcp.debugbundle.com/mcp"
        });
      }
      if (url.endsWith("/v1/mcp/connections")) {
        return jsonResponse(200, {
          connections: [
            {
              grant_id: "11111111-1111-4111-8111-111111111111",
              client_id: "dbundle_oc_gemini",
              client_name: "Gemini Web",
              client_type: "dcr",
              organization_name: "Acme Org",
              product_scopes: ["debugbundle:projects:read", "debugbundle:incidents:read"],
              project_ids: [PROJECT_A],
              consented_at: "2026-12-20T10:00:00.000Z",
              expires_at: "2027-03-20T10:00:00.000Z",
              revoked_at: null,
              status: "active"
            },
            {
              grant_id: "11111111-1111-4111-8111-111111111112",
              client_id: "dbundle_oc_antigravity",
              client_name: "Antigravity",
              client_type: "dcr",
              organization_name: "Acme Org",
              product_scopes: [
                "debugbundle:projects:read",
                "debugbundle:incidents:read",
                "debugbundle:incidents:write"
              ],
              project_ids: null,
              consented_at: "2026-12-22T10:00:00.000Z",
              expires_at: "2027-03-22T10:00:00.000Z",
              revoked_at: null,
              status: "active"
            }
          ]
        });
      }
      if (url.endsWith("/v1/openai/connections")) {
        return jsonResponse(200, {
          connections: [
            {
              grant_id: "22222222-2222-4222-8222-222222222222",
              client_name: "ChatGPT and Codex",
              organization_name: "Acme Org",
              product_scopes: ["debugbundle:projects:read"],
              consented_at: "2026-12-18T10:00:00.000Z",
              expires_at: "2027-03-18T10:00:00.000Z",
              revoked_at: null,
              status: "active"
            }
          ]
        });
      }
      if (url.endsWith("/v1/mcp/oauth-clients") && (init?.method ?? "GET") === "GET") {
        return jsonResponse(200, { clients: [] });
      }
      if (url.endsWith("/v1/mcp/oauth-clients") && init?.method === "POST") {
        const parsedBody = JSON.parse(typeof init.body === "string" ? init.body : "{}") as {
          redirect_uri?: string;
        };
        if (parsedBody.redirect_uri === "https://invalid.example.test/cb") {
          return jsonResponse(400, { error: "invalid_redirect_uri" });
        }
        return jsonResponse(201, {
          client: {
            client_id: "dbundle_oc_manual123456",
            client_name: "Gemini",
            redirect_uris: ["https://gemini.google.com/oauth2/callback"],
            created_at: "2026-12-30T10:00:00.000Z"
          },
          client_secret: "dbundle_ocs_onetime_secret_value"
        });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/mcp"]} />);

    const urlInput = await screen.findByLabelText(/remote mcp server url/i);
    expect(urlInput).toHaveValue("https://mcp.debugbundle.com/mcp");

    expect(screen.getByRole("tab", { name: /^gemini$/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^claude$/i })).toBeInTheDocument();
    const chatGptTab = screen.getByRole("tab", { name: /^chatgpt$/i });
    expect(chatGptTab).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /cursor \/ vs code/i })).toBeInTheDocument();

    await user.click(chatGptTab);
    expect(screen.getByRole("link", { name: /install debugbundle in chatgpt/i })).toHaveAttribute(
      "href",
      "https://chatgpt.com/plugins/plugin_asdk_app_6ac3a285ec848191a61ae75159bc7bba"
    );

    // CLI / REST tab stays scoped to CLI and Bearer auth without Remote MCP OAuth banner or URL field
    await user.click(screen.getByRole("tab", { name: /cli \/ rest/i }));
    expect(screen.queryByLabelText(/remote mcp server url/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/oauth defaults to read-only/i)).not.toBeInTheDocument();
    expect(screen.getByText(/npx @debugbundle\/cli setup/i)).toBeInTheDocument();

    // Antigravity / Cursor / VS Code tab switches cleanly between Remote OAuth and Local stdio
    await user.click(screen.getByRole("tab", { name: /cursor \/ vs code/i }));
    expect(screen.getByText(/oauth defaults to read-only/i)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /local stdio/i }));
    expect(screen.queryByText(/oauth defaults to read-only/i)).not.toBeInTheDocument();
    expect(screen.getByText(/@debugbundle\/mcp/i)).toBeInTheDocument();

    // Copy button copies the snippet cleanly
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true
    });
    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    expect(writeText).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("tab", { name: /^gemini$/i }));

    expect((await screen.findAllByText("Gemini Web")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Antigravity").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Read & manage").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Read-only").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ChatGPT and Codex").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: /need a manual oauth client id/i }));
    const nameInput = screen.getByLabelText(/client name/i);
    const redirectInput = screen.getByLabelText(/oauth callback \/ redirect url/i);
    // Whitespace client name with valid URL exercises inline empty-field validation
    await user.clear(nameInput);
    await user.type(nameInput, "   ");
    await user.type(redirectInput, "https://invalid.example.test/cb");
    await user.click(screen.getByRole("button", { name: /generate oauth credentials/i }));
    expect(
      await screen.findByText(/enter a client name and the exact https callback url/i)
    ).toBeInTheDocument();

    // Server invalid_redirect_uri error displays inline guidance
    await user.clear(nameInput);
    await user.type(nameInput, "Gemini");
    await user.click(screen.getByRole("button", { name: /generate oauth credentials/i }));
    expect(
      await screen.findByText(/callback url must be a valid public https url/i)
    ).toBeInTheDocument();

    await user.clear(redirectInput);
    await user.type(redirectInput, "https://gemini.google.com/oauth2/callback");
    await user.click(screen.getByRole("button", { name: /generate oauth credentials/i }));

    expect(await screen.findByText("dbundle_ocs_onetime_secret_value")).toBeInTheDocument();
    expect(screen.getAllByText("dbundle_oc_manual123456").length).toBeGreaterThan(0);
  });

  it("hides hosted remote URL and shows local stdio instructions when custom_mcp_enabled is false", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession() });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [] });
      }
      if (url.endsWith("/v1/mcp/config")) {
        return jsonResponse(200, {
          custom_mcp_enabled: false,
          custom_mcp_url: "https://mcp.debugbundle.com/mcp",
          openai_mcp_enabled: false,
          openai_mcp_url: "https://mcp.debugbundle.com/mcp"
        });
      }
      if (url.endsWith("/v1/openai/connections")) {
        return jsonResponse(404, { error: "not_found" });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/mcp"]} />);

    expect(
      await screen.findByText(/hosted remote mcp is not enabled on this deployment/i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/remote mcp server url/i)).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /claude code/i })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^gemini$/i })).not.toBeInTheDocument();
  });

  it("handles unauthenticated login handoff and project-scoped consent on /oauth/custom-consent", async () => {
    const user = userEvent.setup();
    const interactionId = "dbundle_oint_1234567890abcdef";
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(401, { error: "invalid_session" });
      }
      if (url.endsWith(`/v1/mcp/oauth/interaction/${interactionId}`)) {
        return jsonResponse(200, {
          interaction: {
            interaction_id: interactionId,
            client_name: "Gemini Web",
            client_type: "dcr",
            redirect_host: "gemini.google.com",
            requested_scopes: ["debugbundle:projects:read", "debugbundle:reports:read"],
            expires_at: "2026-12-30T18:00:00.000Z",
            authentication_required: true
          }
        });
      }
      return jsonResponse(404, { error: "not_found" });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(
      <App initialEntries={[`/oauth/custom-consent?interaction=${interactionId}`]} />
    );

    const signIn = await screen.findByRole("link", { name: /sign in to continue/i });
    expect(signIn).toHaveAttribute(
      "href",
      `/login?next=${encodeURIComponent(`/oauth/custom-consent?interaction=${interactionId}`)}`
    );
    unmount();

    // Authenticated consent with project selection disables multi-project saved reports scope
    const submittedBodies: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession() });
        }
        if (
          url.endsWith(`/v1/mcp/oauth/interaction/${interactionId}`) &&
          (init?.method ?? "GET") === "GET"
        ) {
          return jsonResponse(200, {
            interaction: {
              interaction_id: interactionId,
              client_name: "Gemini Web",
              client_type: "dcr",
              redirect_host: "gemini.google.com",
              organization_name: "Acme Org",
              requested_scopes: ["debugbundle:projects:read", "debugbundle:reports:read"],
              projects: [
                { project_id: PROJECT_A, name: "Checkout API", color_tag: "blue" },
                { project_id: PROJECT_B, name: "Storefront Web", color_tag: "emerald" }
              ],
              expires_at: "2026-12-30T18:00:00.000Z",
              authentication_required: false
            }
          });
        }
        if (url.endsWith(`/v1/mcp/oauth/interaction/${interactionId}`) && init?.method === "POST") {
          submittedBodies.push(JSON.parse(typeof init.body === "string" ? init.body : "{}"));
          return jsonResponse(200, {
            redirect_url: "https://gemini.google.com/callback?code=abc"
          });
        }
        return jsonResponse(200, {});
      })
    );
    const assignMock = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, assign: assignMock },
      writable: true
    });

    render(<App initialEntries={[`/oauth/custom-consent?interaction=${interactionId}`]} />);

    expect(await screen.findByText("Acme Org")).toBeInTheDocument();
    const reportsCheckbox = screen.getByRole("checkbox", {
      name: /saved smart reports and schedules/i
    });
    expect(reportsCheckbox).toBeEnabled();

    await user.click(screen.getByRole("radio", { name: /selected projects/i }));
    expect(reportsCheckbox).toBeDisabled();

    // Deselect Project B so only Project A is approved
    await user.click(screen.getByRole("checkbox", { name: "Storefront Web" }));
    await user.click(screen.getByRole("button", { name: /allow access/i }));

    await waitFor(() => {
      expect(submittedBodies).toEqual([
        {
          decision: "allow",
          scopes: ["debugbundle:projects:read"],
          project_ids: [PROJECT_A]
        }
      ]);
    });
  });

  it("supports opting into Full management access on /oauth/custom-consent with warning notice and audit disclosure", async () => {
    const user = userEvent.setup();
    const interactionId = "dbundle_oint_fullmgmt1234567890";
    const submittedBodies: unknown[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession() });
        }
        if (
          url.endsWith(`/v1/mcp/oauth/interaction/${interactionId}`) &&
          (init?.method ?? "GET") === "GET"
        ) {
          return jsonResponse(200, {
            interaction: {
              interaction_id: interactionId,
              client_name: "Antigravity",
              client_type: "dcr",
              redirect_host: "localhost:8787",
              organization_name: "Acme Org",
              requested_scopes: [
                "debugbundle:projects:read",
                "debugbundle:incidents:read",
                "debugbundle:artifacts:read",
                "debugbundle:improvements:read",
                "debugbundle:analytics:read",
                "debugbundle:health:read",
                "debugbundle:reports:read",
                "debugbundle:security:read",
                "debugbundle:automation:read",
                "debugbundle:incidents:write",
                "debugbundle:security:write",
                "debugbundle:monitoring:write",
                "debugbundle:automation:write",
                "debugbundle:reports:write"
              ],
              projects: [{ project_id: PROJECT_A, name: "Checkout API", color_tag: "blue" }],
              expires_at: "2026-12-30T18:00:00.000Z",
              authentication_required: false
            }
          });
        }
        if (url.endsWith(`/v1/mcp/oauth/interaction/${interactionId}`) && init?.method === "POST") {
          submittedBodies.push(JSON.parse(typeof init.body === "string" ? init.body : "{}"));
          return jsonResponse(200, {
            redirect_url: "http://localhost:8787/callback?code=full"
          });
        }
        return jsonResponse(200, {});
      })
    );
    const assignMock = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, assign: assignMock },
      writable: true
    });

    render(<App initialEntries={[`/oauth/custom-consent?interaction=${interactionId}`]} />);

    // Defaults to read-only notice
    expect(await screen.findByText(/read-only connection/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^allow access$/i })).toBeInTheDocument();

    // Switching to Full management expands management scopes and displays warning notice
    await user.click(screen.getByRole("radio", { name: /full management/i }));
    expect(await screen.findByText(/management access enabled/i)).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /triage incidents, improvements, and remote probes/i })
    ).toBeChecked();

    // Switching back to Read-only clears management scopes and restores standard button label
    await user.click(screen.getByRole("radio", { name: /read-only/i }));
    expect(await screen.findByText(/read-only connection/i)).toBeInTheDocument();

    // Opt back into Full management and submit
    await user.click(screen.getByRole("radio", { name: /full management/i }));
    expect(await screen.findByText(/management access enabled/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /allow management access/i }));

    await waitFor(() => {
      expect(submittedBodies).toHaveLength(1);
      const body = submittedBodies[0] as { decision: string; scopes: string[]; project_ids: null };
      expect(body.decision).toBe("allow");
      expect(body.project_ids).toBeNull();
      expect(body.scopes).toContain("debugbundle:incidents:write");
      expect(body.scopes).toContain("debugbundle:security:write");
      expect(body.scopes).toContain("debugbundle:monitoring:write");
      expect(body.scopes).toContain("debugbundle:automation:write");
      expect(body.scopes).toContain("debugbundle:reports:write");
    });
  });
});
