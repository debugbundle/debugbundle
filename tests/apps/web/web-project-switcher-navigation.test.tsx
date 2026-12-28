// @vitest-environment jsdom

import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import {
  getProjectSectionLabel,
  resolveProjectSwitchPath,
  resolveWorkspaceReturnPath,
  sortProjectsForSwitcher
} from "../../../apps/web/src/lib/project-navigation.ts";
import { projectPath } from "../../../apps/web/src/lib/project-url.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

describe("project navigation helpers", () => {
  const projectA = createProject({
    project_id: "10000000-0000-4000-8000-000000000001",
    name: "Checkout API",
    slug: "checkout-api",
    environment_default: "production"
  });
  const projectB = createProject({
    project_id: "10000000-0000-4000-8000-000000000002",
    name: "Marketing Site",
    slug: "marketing-site",
    environment_default: "production"
  });

  it("preserves matching project sections and drops item detail IDs when switching projects", () => {
    const baseB = projectPath(projectB);

    expect(resolveProjectSwitchPath(projectPath(projectA), projectB)).toBe(baseB);
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/incidents`, projectB)).toBe(
      `${baseB}/incidents`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/incidents/inc_42`, projectB)).toBe(
      `${baseB}/incidents`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/security/sec_9`, projectB)).toBe(
      `${baseB}/security`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/improvements/imp_7`, projectB)).toBe(
      `${baseB}/improvements`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/bundles/inc_42`, projectB)).toBe(
      `${baseB}/bundles`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/alerts`, projectB)).toBe(
      `${baseB}/alerts`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/probes`, projectB)).toBe(
      `${baseB}/probes`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/tokens`, projectB)).toBe(
      `${baseB}/tokens`
    );
    expect(resolveProjectSwitchPath(`${projectPath(projectA)}/settings`, projectB)).toBe(
      `${baseB}/settings`
    );
  });

  it("preserves analytics sub-tabs while stripping analytics detail IDs", () => {
    const baseA = projectPath(projectA);
    const baseB = projectPath(projectB);

    expect(resolveProjectSwitchPath(`${baseA}/analytics`, projectB)).toBe(`${baseB}/analytics`);
    expect(resolveProjectSwitchPath(`${baseA}/analytics/funnels`, projectB)).toBe(
      `${baseB}/analytics/funnels`
    );
    expect(resolveProjectSwitchPath(`${baseA}/analytics/journeys/sample_123`, projectB)).toBe(
      `${baseB}/analytics/journeys`
    );
    expect(resolveProjectSwitchPath(`${baseA}/analytics/bundles/new`, projectB)).toBe(
      `${baseB}/analytics/bundles`
    );
  });

  it("maps workspace views to their matching project section and returns back symmetrically", () => {
    const baseB = projectPath(projectB);

    expect(resolveProjectSwitchPath("/incidents", projectB)).toBe(`${baseB}/incidents`);
    expect(resolveProjectSwitchPath("/incidents/inc_42", projectB)).toBe(`${baseB}/incidents`);
    expect(resolveProjectSwitchPath("/improvements", projectB)).toBe(`${baseB}/improvements`);
    expect(resolveProjectSwitchPath("/improvements/reviews/rev_1", projectB)).toBe(
      `${baseB}/improvements`
    );
    expect(resolveProjectSwitchPath("/health-status", projectB)).toBe(`${baseB}/health`);
    expect(resolveProjectSwitchPath("/analytics/workspace", projectB)).toBe(`${baseB}/analytics`);
    expect(resolveProjectSwitchPath("/dashboard", projectB)).toBe(baseB);
    expect(resolveProjectSwitchPath("/reports", projectB)).toBe(baseB);
    expect(resolveProjectSwitchPath("/projects", projectB)).toBe(baseB);

    expect(resolveWorkspaceReturnPath(`${baseB}/incidents`)).toBe("/incidents");
    expect(resolveWorkspaceReturnPath(`${baseB}/incidents/inc_9`)).toBe("/incidents");
    expect(resolveWorkspaceReturnPath(`${baseB}/improvements`)).toBe("/improvements");
    expect(resolveWorkspaceReturnPath(`${baseB}/health`)).toBe("/health-status");
    expect(resolveWorkspaceReturnPath(`${baseB}/analytics/routes`)).toBe("/analytics/workspace");
    expect(resolveWorkspaceReturnPath(baseB)).toBe("/dashboard");
    expect(resolveWorkspaceReturnPath(`${baseB}/webhooks`)).toBe("/dashboard");
    expect(resolveWorkspaceReturnPath(`${baseB}/settings`)).toBe("/dashboard");
  });

  it("resolves section labels including Probes and SDK tokens and sorts projects alphabetically", () => {
    expect(getProjectSectionLabel("/projects/proj_123/probes")).toBe("Probes");
    expect(getProjectSectionLabel("/projects/proj_123/tokens")).toBe("SDK tokens");
    expect(getProjectSectionLabel("/projects/proj_123")).toBe("Overview");

    const sorted = sortProjectsForSwitcher([
      createProject({ project_id: "p3", name: "zeta" }),
      createProject({ project_id: "p1", name: "Alpha" }),
      createProject({ project_id: "p2", name: "beta" })
    ]);
    expect(sorted.map((p) => p.name)).toEqual(["Alpha", "beta", "zeta"]);
  });
});

describe("web app - project switcher and adaptive sidebar", () => {
  it("preserves views across workspace -> project -> project -> workspace switches", async () => {
    const user = userEvent.setup();
    const projectA = createProject({
      project_id: "proj_a",
      name: "Checkout API",
      slug: "checkout-api",
      color_tag: "blue",
      environment_default: "production",
      metrics: { open_incidents: 3, regressed_incidents: 1 }
    });
    const projectB = createProject({
      project_id: "proj_b",
      name: "Marketing Site",
      slug: "marketing-site",
      color_tag: "emerald",
      environment_default: "staging",
      metrics: { open_incidents: 0, regressed_incidents: 0 }
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [projectA, projectB] });
        }
        if (url.includes("/v1/incidents")) {
          return jsonResponse(200, { incidents: [], next_cursor: null });
        }
        if (url.endsWith("/alerts")) {
          return jsonResponse(200, { alerts: [] });
        }
        if (url.endsWith("/probes")) {
          return jsonResponse(200, { activations: [] });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/incidents"]} />);

    const trigger = await screen.findByRole("button", { name: /all projects.*switch project/i });
    expect(trigger).toHaveTextContent("All projects");
    await waitFor(() => {
      expect(trigger).toHaveTextContent("2 projects");
    });
    expect(screen.queryByRole("navigation", { name: "Project sections" })).toBeNull();
    expect(screen.getByRole("link", { name: "Documentation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Access tokens" })).toBeInTheDocument();

    // Switch from workspace /incidents into Checkout API -> lands directly on Checkout API /incidents
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: /checkout api/i }));

    const projectNav = await screen.findByRole("navigation", { name: "Project sections" });
    expect(within(projectNav).getByText("Monitor")).toBeInTheDocument();
    expect(within(projectNav).getByText("Automation")).toBeInTheDocument();
    expect(within(projectNav).getByText("Project")).toBeInTheDocument();
    expect(within(projectNav).getByRole("link", { name: "Incidents" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(projectNav).getByRole("link", { name: "SDK tokens" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Documentation" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Access tokens" })).toBeNull();

    // Header shows clean section heading without repeating the project name
    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("heading", { name: "Incidents", level: 1 })
    ).toBeInTheDocument();
    expect(within(header).queryByText("Checkout API")).toBeNull();

    // Navigate to Alerts via adaptive sidebar, then switch to Marketing Site -> stays on Alerts
    await user.click(within(projectNav).getByRole("link", { name: "Alerts" }));
    expect(await screen.findByText("Alert rules")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /project: checkout api/i }));
    await user.click(await screen.findByRole("option", { name: /marketing site/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /project: marketing site/i })).toBeInTheDocument();
    });
    expect(
      within(screen.getByRole("navigation", { name: "Project sections" })).getByRole("link", {
        name: "Alerts"
      })
    ).toHaveAttribute("aria-current", "page");

    // Navigate to Probes and verify header displays "Probes"
    await user.click(
      within(screen.getByRole("navigation", { name: "Project sections" })).getByRole("link", {
        name: "Probes"
      })
    );
    expect(
      within(screen.getByRole("banner")).getByRole("heading", { name: "Probes", level: 1 })
    ).toBeInTheDocument();

    // Return via 1-click "All projects" from Incidents -> returns to Workspace Incidents
    await user.click(
      within(screen.getByRole("navigation", { name: "Project sections" })).getByRole("link", {
        name: "Incidents"
      })
    );
    await user.click(screen.getByRole("link", { name: /^all projects$/i }));

    expect(await screen.findByRole("heading", { name: "Incidents", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Project sections" })).toBeNull();
    expect(screen.getByRole("link", { name: "Documentation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Access tokens" })).toBeInTheDocument();
  });

  it("shows a keyboard-navigable filter when more than 6 projects exist and respects role gates", async () => {
    const user = userEvent.setup();
    const manyProjects = Array.from({ length: 8 }, (_, index) =>
      createProject({
        project_id: `proj_${index + 1}`,
        name: index === 5 ? "Payments Gateway" : `Service ${index + 1}`,
        slug: index === 5 ? "payments-gateway" : `service-${index + 1}`,
        environment_default: index === 5 ? "production" : "staging"
      })
    );

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, {
            session: createSession({ role: "member", organization_plan: "team" })
          });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: manyProjects });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects"]} />);

    const trigger = await screen.findByRole("button", { name: /all projects.*switch project/i });
    await user.click(trigger);

    // Non-owner/non-admin member must not see "New project"
    expect(screen.queryByRole("button", { name: /^new project$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /manage all projects/i })).toBeInTheDocument();

    // Filter input appears automatically (> 6 projects) and Enter selects the filtered match
    const filterInput = screen.getByRole("textbox", { name: /filter projects/i });
    await user.type(filterInput, "payments");
    expect(screen.getByRole("option", { name: /payments gateway/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /service 1/i })).toBeNull();

    await user.keyboard("{Enter}");
    expect(await screen.findByText(/project details/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /project: payments gateway/i })).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByRole("heading", { name: "Overview", level: 1 })
    ).toBeInTheDocument();
  });

  it("recovers from an initial project-list failure via inline retry and supports creating a project from the switcher", async () => {
    const user = userEvent.setup();
    let listAttempts = 0;
    let projects: ReturnType<typeof createProject>[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ role: "owner" }) });
        }
        if (url.endsWith("/v1/projects") && init?.method === undefined) {
          listAttempts += 1;
          if (listAttempts === 1) {
            return jsonResponse(503, { error: "unavailable" });
          }
          return jsonResponse(200, { projects });
        }
        if (url.endsWith("/v1/projects") && init?.method === "POST") {
          const created = createProject({
            project_id: "proj_new",
            name: "Billing API",
            slug: "billing-api"
          });
          projects = [created];
          return jsonResponse(201, { project: created });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/access-tokens"]} />);

    const trigger = await screen.findByRole("button", { name: /all projects.*switch project/i });
    await user.click(trigger);

    const retryButton = await screen.findByRole("button", { name: /could not load projects/i });
    await user.click(retryButton);

    expect(await screen.findByText(/no projects in this workspace yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^new project$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/project name/i), "Billing API");
    await user.click(within(dialog).getByRole("button", { name: /^create project$/i }));

    expect(await screen.findByText(/project details/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /project: billing api/i })).toBeInTheDocument();
  });

  it("hides project sections on a suspended shared project while keeping recovery navigation usable", async () => {
    const user = userEvent.setup();
    const paused = createProject({
      project_id: "proj_paused",
      name: "Paused App",
      slug: "paused-app",
      relationship: "shared",
      sharing_state: "shared_with_you",
      effective_role: "member",
      owner_email: "owner@example.com",
      shared_access_suspended: true
    });
    const active = createProject({
      project_id: "proj_active",
      name: "Active App",
      slug: "active-app"
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession() });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [paused, active] });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects/proj_paused"]} />);

    expect(await screen.findByText(/shared access paused/i)).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Project sections" })).toBeNull();
    expect(screen.getByRole("link", { name: /^all projects$/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /project: paused app/i }));
    await user.click(await screen.findByRole("option", { name: /active app/i }));

    expect(await screen.findByText(/project details/i)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Project sections" })).toBeInTheDocument();
  });

  it("does not auto-focus the filter input on phones, keeps 16px mobile text, and aligns the search icon via InputGroup", async () => {
    const user = userEvent.setup();
    const originalInnerWidth = window.innerWidth;
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes("max-width: 767px") || query.includes("pointer: coarse"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn()
      }))
    });

    try {
      const manyProjects = Array.from({ length: 8 }, (_, index) =>
        createProject({
          project_id: `proj_mob_${index + 1}`,
          name: `Mobile Project ${index + 1}`,
          slug: `mobile-project-${index + 1}`
        })
      );

      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL) => {
          const url = requestUrl(input);
          if (url.endsWith("/v1/auth/session")) {
            return jsonResponse(200, { session: createSession() });
          }
          if (url.endsWith("/v1/projects")) {
            return jsonResponse(200, { projects: manyProjects });
          }
          if (url.includes("/v1/incidents")) {
            return jsonResponse(200, { incidents: [], next_cursor: null });
          }
          return jsonResponse(404, { error: "not_found" });
        })
      );

      render(<App initialEntries={["/incidents"]} />);

      // Open the mobile sidebar sheet, then open the project switcher
      await user.click(await screen.findByRole("button", { name: /toggle sidebar/i }));
      const trigger = await screen.findByRole("button", { name: /all projects.*switch project/i });
      await user.click(trigger);

      const filterInput = await screen.findByRole("textbox", { name: /filter projects/i });
      expect(filterInput).not.toHaveFocus();
      expect(filterInput.className).toContain("text-base");
      expect(filterInput.className).not.toMatch(/(?:^|\s)text-xs(?:\s|$)/);
      expect(filterInput.closest('[data-slot="input-group"]')).not.toBeNull();

      // The popover must portal inside the mobile SheetContent shard so Radix RemoveScroll
      // allows touch scrolling inside the scrollable project list on phones.
      const mobileSidebarSheet = document.querySelector(
        '[data-slot="sidebar"][data-mobile="true"]'
      );
      const popoverContent = document.querySelector('[data-slot="popover-content"]');
      const projectList = document.querySelector('[data-slot="project-switcher-list"]');
      expect(mobileSidebarSheet).not.toBeNull();
      expect(popoverContent).not.toBeNull();
      expect(mobileSidebarSheet!.contains(popoverContent)).toBe(true);
      expect(projectList).not.toBeNull();
      expect(projectList!.className).toContain("overflow-y-auto");
      expect(projectList!.className).toContain("overscroll-contain");
      expect(projectList!.className).toContain("touch-pan-y");
      expect(projectList!.className).toContain("min-h-0");
      expect(projectList!.className).toContain("flex-1");
    } finally {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: originalInnerWidth
      });
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: originalMatchMedia
      });
    }
  });
});
