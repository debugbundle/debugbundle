// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createImprovement } from "../../helpers/web-improvements.js";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function findStatusFilterTrigger(id: string): Promise<HTMLElement> {
  await waitFor(() => {
    expect(document.getElementById(id)).not.toBeNull();
  });

  return document.getElementById(id) as HTMLElement;
}

async function chooseStatusFilterOption(
  user: ReturnType<typeof userEvent.setup>,
  triggerId: string,
  optionName: RegExp | string
): Promise<void> {
  const trigger = await findStatusFilterTrigger(triggerId);
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown", code: "ArrowDown" });
  await user.click(await screen.findByRole("option", { name: optionName }));
}

function getImprovementLinks(): HTMLAnchorElement[] {
  return screen
    .getAllByRole("link")
    .filter(
      (element): element is HTMLAnchorElement =>
        element instanceof HTMLAnchorElement &&
        /\/improvements\/imp_/.test(element.getAttribute("href") ?? "")
    );
}

describe("web app — improvements", () => {
  it("shows an upgrade notice on the workspace improvements page for free plans without calling hosted improvement routes", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "free" }) });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/improvements"]} />);

    expect(await screen.findByText(/upgrade to unlock hosted improvements/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open billing/i })).toHaveAttribute("href", "/billing");
    expect(
      fetchMock.mock.calls.some(([input]) => requestUrl(input).includes("/v1/improvements"))
    ).toBe(false);
  });

  it("renders the workspace improvements page", async () => {
    const improvement = createImprovement({ project_color_tag: "violet" });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession() });
        }

        if (url.includes("/v1/improvements?")) {
          return jsonResponse(200, { improvements: [improvement], next_cursor: null });
        }

        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/improvements"]} />);

    expect(
      await screen.findByText(/warning hotspot: payment provider warning/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/repeated warning log pattern detected/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^environment$/i })).toBeInTheDocument();
    expect(screen.getByText(/^production$/i)).toBeInTheDocument();
    expect(screen.getAllByText(/^open$/i).length).toBeGreaterThan(0);
    expect(document.querySelector('[data-project-color-tag="violet"]')).not.toBeNull();
  });

  it("supports workspace improvement sorting across the visible columns", async () => {
    const user = userEvent.setup();
    const improvements = [
      createImprovement({
        improvement_id: "imp_alpha",
        project_id: "proj_alpha",
        project_name: "Zeta App",
        project_slug: "zeta-app",
        service_name: "checkout-api",
        environment: "staging",
        kind: "warning_hotspot",
        status: "open",
        severity: "high",
        title: "Zeta warning hotspot",
        occurrence_count: 8,
        last_detected_at: "2026-05-18T12:30:00.000Z"
      }),
      createImprovement({
        improvement_id: "imp_beta",
        project_id: "proj_beta",
        project_name: "Alpha App",
        project_slug: "alpha-app",
        service_name: "auth-api",
        environment: "development",
        kind: "recurring_incident",
        status: "snoozed",
        severity: "low",
        title: "Alpha recurring incident",
        occurrence_count: 2,
        last_detected_at: "2026-05-18T11:30:00.000Z"
      }),
      createImprovement({
        improvement_id: "imp_gamma",
        project_id: "proj_gamma",
        project_name: "Delta App",
        project_slug: "delta-app",
        service_name: "billing-api",
        environment: "production",
        kind: "post_deploy_regression",
        status: "resolved",
        severity: "critical",
        title: "Delta regression follow-up",
        occurrence_count: 15,
        last_detected_at: "2026-05-18T10:30:00.000Z"
      })
    ];
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
      }

      if (url.includes("/v1/improvements?")) {
        const request = new URL(url, "https://app.debugbundle.test");
        const status = request.searchParams.get("status");

        if (status === "open") {
          return jsonResponse(200, { improvements: [improvements[0]], next_cursor: null });
        }

        return jsonResponse(200, { improvements, next_cursor: null });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/improvements"]} />);

    await screen.findByText(/zeta warning hotspot/i);
    await chooseStatusFilterOption(user, "workspace-improvements-status-filter", /all statuses/i);

    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^zeta warning hotspot$/i);
    });

    await user.click(screen.getByRole("button", { name: /^improvement$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^project$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^service$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^environment$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^severity$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^status$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^zeta warning hotspot$/i);
    });

    await user.click(screen.getByRole("button", { name: /^occurrences$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = requestUrl(input);
        return (
          url.includes("/v1/improvements?") &&
          !new URL(url, "https://app.debugbundle.test").searchParams.has("status")
        );
      })
    ).toBe(true);
  });

  it("renders the workspace empty states for resolved, snoozed, and all-status filters", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
      }

      if (url.includes("/v1/improvements?")) {
        const request = new URL(url, "https://app.debugbundle.test");
        const status = request.searchParams.get("status");

        if (status === "open") {
          return jsonResponse(200, { improvements: [createImprovement()], next_cursor: null });
        }

        return jsonResponse(200, { improvements: [], next_cursor: null });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/improvements"]} />);

    await screen.findByText(/warning hotspot: payment provider warning/i);

    await chooseStatusFilterOption(user, "workspace-improvements-status-filter", /^resolved$/i);
    expect(await screen.findByText(/no resolved improvements/i)).toBeInTheDocument();

    await chooseStatusFilterOption(user, "workspace-improvements-status-filter", /^snoozed$/i);
    expect(await screen.findByText(/no snoozed improvements/i)).toBeInTheDocument();

    await chooseStatusFilterOption(user, "workspace-improvements-status-filter", /all statuses/i);
    expect(await screen.findByText(/no improvements captured yet/i)).toBeInTheDocument();
  });

  it("shows an upgrade notice on the project improvements tab for free plans without calling hosted improvement routes", async () => {
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "free"
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "free" }) });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [project] });
      }

      if (url.endsWith("/v1/projects/proj_123/capture-policy/404-suggestions")) {
        return jsonResponse(200, { coverage: "all_requests", suggestions: [] });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_123/improvements"]} />);

    expect(await screen.findByText(/upgrade to unlock hosted improvements/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Project sections" })).getByRole("link", {
        name: /improvements/i
      })
    ).toHaveAttribute("aria-current", "page");
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Post-deploy 404 suggestions" }));
    expect(await screen.findByText("No routes met the evidence threshold.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Review capture policy" })).toHaveAttribute(
      "href",
      "/projects/proj_123/settings#capture-policy"
    );
    expect(
      fetchMock.mock.calls.some(([input]) => requestUrl(input).includes("/v1/improvements"))
    ).toBe(false);
  });

  it("renders the project improvements tab", async () => {
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "solo"
    });
    const improvement = createImprovement();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [project] });
        }
        if (url.includes("/v1/improvements?") && url.includes("project_id=proj_123")) {
          return jsonResponse(200, { improvements: [improvement], next_cursor: null });
        }

        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects/proj_123/improvements"]} />);

    expect(await screen.findByText(/project improvements/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Project sections" })).getByRole("link", {
        name: /improvements/i
      })
    ).toHaveAttribute("aria-current", "page");
    expect(
      await screen.findByText(/warning hotspot: payment provider warning/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^environment$/i })).toBeInTheDocument();
    expect(screen.getByText(/^production$/i)).toBeInTheDocument();
  });

  it("shows the project improvements empty state when a filter has no matches", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "solo"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [project] });
      }
      if (
        url.includes("/v1/improvements?") &&
        url.includes("project_id=proj_123") &&
        url.includes("status=open")
      ) {
        return jsonResponse(200, { improvements: [createImprovement()], next_cursor: null });
      }
      if (
        url.includes("/v1/improvements?") &&
        url.includes("project_id=proj_123") &&
        url.includes("status=resolved")
      ) {
        return jsonResponse(200, { improvements: [], next_cursor: null });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_123/improvements"]} />);

    await screen.findByText(/warning hotspot: payment provider warning/i);

    await chooseStatusFilterOption(user, "project-improvements-status-filter", /^resolved$/i);

    expect(await screen.findByText(/no improvements for this filter/i)).toBeInTheDocument();
    expect(
      screen.getByText(/hosted analysis has enough signal for this project/i)
    ).toBeInTheDocument();
  });

  it("supports project improvement sorting across the visible columns", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "solo"
    });
    const improvements = [
      createImprovement({
        improvement_id: "imp_project_alpha",
        service_name: "checkout-api",
        environment: "staging",
        kind: "warning_hotspot",
        status: "open",
        severity: "high",
        title: "Zeta warning hotspot",
        occurrence_count: 8,
        last_detected_at: "2026-05-18T12:30:00.000Z"
      }),
      createImprovement({
        improvement_id: "imp_project_beta",
        service_name: "auth-api",
        environment: "development",
        kind: "recurring_incident",
        status: "snoozed",
        severity: "low",
        title: "Alpha recurring incident",
        occurrence_count: 2,
        last_detected_at: "2026-05-18T11:30:00.000Z"
      }),
      createImprovement({
        improvement_id: "imp_project_gamma",
        service_name: "billing-api",
        environment: "production",
        kind: "post_deploy_regression",
        status: "resolved",
        severity: "critical",
        title: "Delta regression follow-up",
        occurrence_count: 15,
        last_detected_at: "2026-05-18T10:30:00.000Z"
      })
    ];
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: "solo" }) });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [project] });
      }
      if (url.includes("/v1/improvements?") && url.includes("project_id=proj_123")) {
        const request = new URL(url, "https://app.debugbundle.test");
        const status = request.searchParams.get("status");

        if (status === "open") {
          return jsonResponse(200, { improvements: [improvements[0]], next_cursor: null });
        }

        return jsonResponse(200, { improvements, next_cursor: null });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_123/improvements"]} />);

    await screen.findByText(/zeta warning hotspot/i);
    await chooseStatusFilterOption(user, "project-improvements-status-filter", /all statuses/i);

    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^zeta warning hotspot$/i);
    });

    await user.click(screen.getByRole("button", { name: /^improvement$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^service$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^environment$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^severity$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });

    await user.click(screen.getByRole("button", { name: /^status$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^zeta warning hotspot$/i);
    });

    await user.click(screen.getByRole("button", { name: /^occurrences$/i }));
    await waitFor(() => {
      expect(getImprovementLinks()[0]).toHaveTextContent(/^alpha recurring incident$/i);
    });
  });

  it("shows open improvements by project on the workspace improvements page and filters by project on click", async () => {
    const user = userEvent.setup();
    const projectHealth = createProject({
      project_id: "proj_health",
      name: "Healthbrain HCP",
      slug: "healthbrain-hcp",
      color_tag: "sky",
      metrics: { open_improvements: 9 }
    });
    const projectCore = createProject({
      project_id: "proj_core",
      name: "DebugBundle",
      slug: "debugbundle",
      color_tag: "yellow",
      metrics: { open_improvements: 3 }
    });
    const projectQuiet = createProject({
      project_id: "proj_quiet",
      name: "Quiet Service",
      slug: "quiet-service",
      color_tag: "emerald",
      metrics: { open_improvements: 0 }
    });

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        requestedUrls.push(url);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [projectCore, projectQuiet, projectHealth] });
        }
        if (url.includes("/v1/improvements?") && init?.method === undefined) {
          const parsed = new URL(url, "https://app.debugbundle.test");
          const filteredProjectId = parsed.searchParams.get("project_id");
          const items =
            filteredProjectId === projectCore.project_id
              ? [
                  createImprovement({
                    improvement_id: "imp_core",
                    project_id: projectCore.project_id,
                    project_name: projectCore.name,
                    title: "Core slow request"
                  })
                ]
              : [
                  createImprovement({
                    improvement_id: "imp_health",
                    project_id: projectHealth.project_id,
                    project_name: projectHealth.name,
                    title: "HCP query bottleneck"
                  })
                ];
          return jsonResponse(200, { improvements: items, next_cursor: null, total_count: 12 });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/improvements"]} />);

    const digest = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-slot="workspace-improvements-digest"]');
      expect(el).not.toBeNull();
      return el!;
    });

    expect(within(digest).getByText("Open improvements by project")).toBeInTheDocument();

    // Project color dots render without an extra translucent border halo
    const dots = Array.from(
      document.querySelectorAll<HTMLElement>('[data-slot="project-color-tag-dot"]')
    );
    expect(dots.length).toBeGreaterThan(0);
    for (const dot of dots) {
      expect(dot.className).not.toMatch(/\bborder\b/);
    }

    const legendButtons = within(digest).getAllByRole("button", { pressed: false });
    expect(legendButtons).toHaveLength(2);
    expect(legendButtons[0]).toHaveTextContent("Healthbrain HCP");
    expect(legendButtons[0]).toHaveTextContent("9");
    expect(legendButtons[1]).toHaveTextContent("DebugBundle");
    expect(legendButtons[1]).toHaveTextContent("3");
    expect(within(digest).queryByText("Quiet Service")).toBeNull();

    // Clicking a project legend entry filters the improvements request by project_id
    await user.click(legendButtons[1]!);
    expect(await screen.findByText("Core slow request")).toBeInTheDocument();
    expect(
      requestedUrls.some(
        (url) =>
          url.includes("/v1/improvements?") && url.includes(`project_id=${projectCore.project_id}`)
      )
    ).toBe(true);

    // Clicking "Show all projects" clears the project filter
    await user.click(within(digest).getByRole("button", { name: /show all projects/i }));
    expect(await screen.findByText("HCP query bottleneck")).toBeInTheDocument();
  });
});
