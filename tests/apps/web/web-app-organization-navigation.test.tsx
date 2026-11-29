// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { resolveDocumentationUrl } from "../../../apps/web/src/lib/external-links.js";
import { describe, afterEach, expect, it, vi } from "vitest";
import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import {
  createBillingSummary,
  createProject,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

describe("organization navigation", () => {
  it("redirects the retired organization route back to projects", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession()
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject(),
            createProject({
              project_id: "proj_456",
              name: "Worker",
              slug: "worker",
              relationship: "shared",
              sharing_state: "shared_by_you"
            })
          ]
        });
      }

      if (url.endsWith("/v1/billing") && init?.method === undefined) {
        return jsonResponse(200, {
          billing: createBillingSummary({
            plan: "team",
            active_projects: 2,
            capacity_units: {
              total: 17,
              included: 15,
              additional_purchased: 2,
              pending_reduction: null
            }
          })
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/organization"]} />);

    expect(await screen.findByRole("heading", { name: /projects/i, level: 1 })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /organization/i, level: 1 })
    ).not.toBeInTheDocument();
  });

  it("does not show an organization entry in the app sidebar", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ role: "member" })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [createProject()]
        });
      }

      if (url.endsWith("/v1/billing") && init?.method === undefined) {
        return jsonResponse(403, { error: "forbidden" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects"]} />);

    await screen.findByRole("heading", { name: /projects/i, level: 1 });
    expect(screen.queryByRole("link", { name: /^organization$/i })).not.toBeInTheDocument();
  });

  it("shows Documentation in the sidebar and keeps Billing in the account menu", async () => {
    const session = createSession();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) return jsonResponse(200, { session });
        if (url.endsWith("/v1/projects")) return jsonResponse(200, { projects: [] });
        return jsonResponse(404, { error: "not_found" });
      })
    );

    const user = userEvent.setup();
    render(<App initialEntries={["/projects"]} />);
    const docs = await screen.findByRole("link", { name: "Documentation" });
    expect(docs).toHaveAttribute("href", resolveDocumentationUrl());
    expect(docs).toHaveAttribute("target", "_blank");
    const group = docs.closest('[data-sidebar="group"]');
    expect(group).toHaveClass("w-full");
    expect(group?.querySelector('[data-sidebar="separator"]')).toHaveClass("w-36");
    expect(docs).toHaveClass("w-full");
    expect(screen.getByRole("link", { name: "Access tokens" })).toHaveClass("w-full");
    expect(screen.queryByText("Management", { exact: true })).toBeNull();
    expect(screen.queryByRole("link", { name: "Billing" })).toBeNull();

    await user.click(screen.getByRole("button", { name: new RegExp(session.email, "i") }));
    expect(await screen.findByRole("menuitem", { name: "Billing" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Documentation" })).toBeNull();
  });

  it("keeps the organization entry hidden outside the Team tier as well", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: "free" })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [createProject({ organization_plan: "free" })]
        });
      }

      if (url.endsWith("/v1/billing") && init?.method === undefined) {
        return jsonResponse(403, { error: "forbidden" });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/organization"]} />);

    expect(await screen.findByRole("heading", { name: /projects/i, level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^organization$/i })).not.toBeInTheDocument();
  });
});
