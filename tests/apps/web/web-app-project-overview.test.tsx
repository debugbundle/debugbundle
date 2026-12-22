// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

const analyticsSettings = {
  enabled: true,
  privacy_mode: "strict",
  consent_required: true,
  capture_page_views: true,
  capture_route_changes: true,
  capture_actions: true,
  capture_friction_signals: true,
  journey_sample_rate: 0.1,
  raw_retention_days: 7,
  sample_retention_days: 30,
  hourly_retention_days: 90,
  aggregate_retention_months: 24,
  max_saved_funnels: 10,
  max_custom_dimensions: 8,
  approved_custom_dimensions: []
} as const;

function installProjectOverviewFetch(input: {
  plan: "free" | "solo" | "team";
  analyticsAvailable: boolean;
  analyticsEnabled?: boolean;
  projectName?: string;
}): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(request);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: input.plan })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [
            createProject({
              organization_plan: input.plan,
              ...(input.projectName ? { name: input.projectName } : {})
            })
          ]
        });
      }

      if (url.endsWith("/v1/projects/proj_123/analytics-settings")) {
        return jsonResponse(200, {
          access_mode: "manage",
          analytics_available: input.analyticsAvailable,
          settings: {
            ...analyticsSettings,
            enabled: input.analyticsEnabled ?? true
          }
        });
      }

      return jsonResponse(404, { error: "not_found" });
    })
  );
}

async function findSetupSection(): Promise<HTMLDivElement> {
  const section = (await screen.findByText(/setup at a glance/i)).closest("div.border-t");
  expect(section).not.toBeNull();
  await within(section as HTMLDivElement).findByText(/^alerts$/i);
  return section as HTMLDivElement;
}

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

describe("web app - project overview", () => {
  it("organizes project sections in the adaptive sidebar by monitoring, automation, and project groups", async () => {
    const projectName = "Health monitoring and patient workspace";
    installProjectOverviewFetch({ plan: "team", analyticsAvailable: true, projectName });

    render(<App initialEntries={["/projects/proj_123"]} />);

    const projectNav = await screen.findByRole("navigation", { name: "Project sections" });
    expect(
      within(projectNav)
        .getAllByRole("link")
        .map((link) => link.textContent)
    ).toEqual([
      "Overview",
      "Incidents",
      "Bundles",
      "Improvements",
      "Health",
      "Security",
      "Analytics",
      "Alerts",
      "Webhooks",
      "Probes",
      "GitHub",
      "SDK tokens",
      "Members",
      "Settings"
    ]);
    expect(within(projectNav).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: /^all projects$/i })).toBeInTheDocument();
    expect(screen.queryByRole("tablist", { name: "Project sections" })).toBeNull();

    const workspaceContent = document.querySelector('[data-slot="workspace-content"]');
    expect(workspaceContent).toHaveClass("px-(--workspace-inline-gutter)", "py-4", "sm:py-6");
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Overview", level: 1 })).toBeInTheDocument();
    expect(within(header).queryByText(projectName)).toBeNull();
    expect(
      await screen.findByRole("button", { name: new RegExp(`project: ${projectName}`, "i") })
    ).toBeInTheDocument();
  });

  it("orders setup cards and summarizes enabled analytics capture", async () => {
    installProjectOverviewFetch({ plan: "team", analyticsAvailable: true });

    render(<App initialEntries={["/projects/proj_123"]} />);

    const setupSection = await findSetupSection();
    const setupGrid = within(setupSection)
      .getByText(/^alerts$/i)
      .closest("div.grid");
    expect(setupGrid).not.toBeNull();
    expect(
      Array.from((setupGrid as HTMLDivElement).children).map(
        (card) => card.querySelector("p")?.textContent
      )
    ).toEqual([
      "Alerts",
      "Analytics",
      "Health checks",
      "Improvement bundles",
      "Weekly project digest",
      "Capture policy",
      "Probes",
      "Webhooks",
      "GitHub automation"
    ]);

    const analyticsCard = within(setupSection)
      .getByText(/^analytics$/i)
      .closest("div.rounded-lg");
    expect(analyticsCard).not.toBeNull();
    expect(within(analyticsCard as HTMLDivElement).getByText(/^enabled$/i)).toBeInTheDocument();
    expect(
      within(analyticsCard as HTMLDivElement).getByText(/^strict privacy$/i)
    ).toBeInTheDocument();
    expect(
      within(analyticsCard as HTMLDivElement).getByText(
        /^browser analytics capture waits for explicit visitor consent\.$/i
      )
    ).toBeInTheDocument();
  });

  it("shows analytics as available but off on Free projects", async () => {
    installProjectOverviewFetch({
      plan: "free",
      analyticsAvailable: true,
      analyticsEnabled: false
    });

    render(<App initialEntries={["/projects/proj_123"]} />);

    const setupSection = await findSetupSection();
    const analyticsCard = within(setupSection)
      .getByText(/^analytics$/i)
      .closest("div.rounded-lg");
    expect(analyticsCard).not.toBeNull();
    expect(within(analyticsCard as HTMLDivElement).getByText(/^off$/i)).toBeInTheDocument();
    expect(
      within(analyticsCard as HTMLDivElement).getByText(/^strict privacy$/i)
    ).toBeInTheDocument();
  });
});
