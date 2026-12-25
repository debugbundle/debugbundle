// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { ProjectColorTagPicker } from "../../../apps/web/src/components/system/project-color-tag-picker.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import {
  createIncident,
  createProject,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

if (typeof HTMLElement !== "undefined") {
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.setPointerCapture ??= () => {};
  HTMLElement.prototype.releasePointerCapture ??= () => {};
}

describe("ProjectColorTagPicker", () => {
  it("renders the selected checkmark centered inside the color swatch with contrast-aware colors", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ProjectColorTagPicker value="lime" onChange={onChange} />);

    const limeButton = screen.getByRole("button", { name: "Set color tag to Lime" });
    expect(limeButton).toHaveAttribute("aria-pressed", "true");
    // Single inner swatch span containing the checkmark (no floating corner overlay span)
    expect(limeButton.children).toHaveLength(1);
    const limeCheck = limeButton.querySelector("svg");
    expect(limeCheck).not.toBeNull();
    expect(limeCheck).toHaveClass("text-zinc-950");

    rerender(<ProjectColorTagPicker value="blue" onChange={onChange} />);
    const blueButton = screen.getByRole("button", { name: "Set color tag to Blue" });
    expect(blueButton.children).toHaveLength(1);
    expect(blueButton.querySelector("svg")).toHaveClass("text-white");
  });
});

describe("web app - header actions, help drawer, workspace digests, and settings polish", () => {
  it("moves page descriptions into the top-right help drawer and portals page actions into SiteHeader", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_1",
      name: "Storefront",
      slug: "storefront",
      color_tag: "lime"
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [project] });
        }
        if (url.endsWith("/tokens")) {
          return jsonResponse(200, { tokens: [] });
        }
        if (url.includes("/agent-tokens")) {
          return jsonResponse(200, { tokens: [] });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects"]} />);

    const banner = await screen.findByRole("banner");
    const createBtn = await within(banner).findByRole("button", { name: /create project/i });
    expect(createBtn.closest('[data-slot="site-header-actions"]')).not.toBeNull();
    // Loose description is removed from the page body
    expect(screen.queryByText("Create and manage projects in this workspace.")).toBeNull();

    // Clicking the info icon opens the contextual help drawer with description and docs links
    await user.click(within(banner).getByRole("button", { name: /about projects/i }));
    const drawer = await screen.findByRole("dialog", { name: "Projects" });
    expect(drawer).toHaveTextContent("Create and manage projects in this workspace.");
    expect(within(drawer).getByText("What you can do here")).toBeInTheDocument();
    const docsLink = within(drawer).getByRole("link", { name: /projects & services/i });
    expect(docsLink.getAttribute("href")).toContain("/docs/project-setup/projects-and-services");

    // Close drawer and navigate into SDK tokens to verify ProjectTabActions portals into SiteHeader
    await user.click(within(drawer).getByRole("button", { name: "Done" }));
    await user.click(screen.getByText("Storefront"));
    const projectNav = await screen.findByRole("navigation", { name: "Project sections" });
    await user.click(within(projectNav).getByRole("link", { name: "SDK tokens" }));

    expect(
      await within(screen.getByRole("banner")).findByRole("button", {
        name: /create project token/i
      })
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByRole("heading", { name: "SDK tokens", level: 1 })
    ).toBeInTheDocument();
    expect(within(screen.getByRole("banner")).queryByText("Storefront")).toBeNull();
  });

  it("renders multi-project colored traffic chart on Workspace Analytics and supports metric/timeframe switching", async () => {
    const user = userEvent.setup();
    const storefront = createProject({
      project_id: "11111111-1111-4111-8111-111111111111",
      name: "Storefront",
      slug: "storefront",
      color_tag: "lime"
    });
    const merchant = createProject({
      project_id: "22222222-2222-4222-8222-222222222222",
      name: "Merchant Portal",
      slug: "merchant-portal",
      color_tag: "blue"
    });
    const fulfilment = createProject({
      project_id: "33333333-3333-4333-8333-333333333333",
      name: "Fulfilment API",
      slug: "fulfilment-api",
      color_tag: "orange"
    });
    const seriesUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [storefront, merchant, fulfilment] });
        }
        if (url.includes("/analytics-settings")) {
          const enabled = !url.includes(fulfilment.project_id);
          return jsonResponse(200, {
            access_mode: "manage",
            analytics_available: true,
            settings: { enabled }
          });
        }
        if (url.includes("/v1/analytics/series?")) {
          seriesUrls.push(url);
          const isMerchant = url.includes(merchant.project_id);
          return jsonResponse(200, {
            bucket_seconds: 86400,
            points: [
              {
                starts_at: "2026-12-20T00:00:00.000Z",
                sessions: isMerchant ? 40 : 100,
                active_visitors: isMerchant ? 30 : 80,
                pageviews: isMerchant ? 120 : 300,
                conversions: isMerchant ? 4 : 10
              },
              {
                starts_at: "2026-12-21T00:00:00.000Z",
                sessions: isMerchant ? 55 : 120,
                active_visitors: isMerchant ? 42 : 95,
                pageviews: isMerchant ? 160 : 350,
                conversions: isMerchant ? 6 : 12
              }
            ]
          });
        }
        if (url.includes("/v1/analytics/opportunities")) {
          return jsonResponse(200, { opportunities: [], next_cursor: null, total_count: 0 });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/analytics/workspace"]} />);

    const region = await screen.findByRole("region", { name: "Traffic across projects" });
    expect(
      await within(region).findByText("2 of 3 projects with analytics enabled")
    ).toBeInTheDocument();
    expect(within(region).getByText("2 / 3")).toBeInTheDocument();
    expect(within(region).getByText("315")).toBeInTheDocument(); // 100+120+40+55 sessions

    // Legend buttons for both analytics-enabled projects with totals; Fulfilment API excluded
    const storefrontChip = within(region).getByRole("button", { name: /storefront.*220/i });
    const merchantChip = within(region).getByRole("button", { name: /merchant portal.*95/i });
    expect(within(region).queryByText("Fulfilment API")).toBeNull();

    // Solo-toggle Storefront
    await user.click(storefrontChip);
    expect(storefrontChip).toHaveAttribute("aria-pressed", "true");
    expect(merchantChip).toHaveAttribute("aria-pressed", "false");

    // Switch metric dropdown to Page views
    const metricTrigger = within(region).getByLabelText("Traffic metric");
    metricTrigger.focus();
    fireEvent.keyDown(metricTrigger, { key: "ArrowDown", code: "ArrowDown" });
    await user.click(await screen.findByRole("option", { name: "Page views" }));
    expect(
      await within(region).findByRole("button", { name: /storefront.*650/i })
    ).toBeInTheDocument();

    // Switch timeframe dropdown to Last 30 days
    const timeframeTrigger = within(region).getByLabelText("Timeframe");
    timeframeTrigger.focus();
    fireEvent.keyDown(timeframeTrigger, { key: "ArrowDown", code: "ArrowDown" });
    await user.click(await screen.findByRole("option", { name: "Last 30 days" }));
    await waitFor(() => {
      expect(seriesUrls.some((url) => url.includes("last=30d"))).toBe(true);
    });
  });

  it("simplifies project details labels and harmonizes destructive card rings on Project Settings and Account Settings", async () => {
    const project = createProject({
      project_id: "proj_1",
      name: "Storefront",
      slug: "storefront",
      website_url: "https://storefront.example.test",
      environment_default: "production",
      icon_source: "favicon",
      icon_url: "/v1/projects/proj_1/icon?v=1"
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [project] });
        }
        if (url.includes("/capture-policy")) {
          return jsonResponse(200, {
            access_mode: "manage",
            policy: {
              capture_request_events: false,
              capture_diagnostic_context: true,
              immediate_client_error_statuses: [],
              immediate_client_error_path_rules: []
            },
            limits: { max_immediate_client_error_path_rules: 20 }
          });
        }
        if (url.includes("/noise-shield")) {
          return jsonResponse(200, { access_mode: "manage", enabled: false, rules: [] });
        }
        if (url.includes("/capture-rules")) {
          return jsonResponse(200, { access_mode: "manage", rules: [] });
        }
        if (url.includes("/improvement-settings")) {
          return jsonResponse(200, {
            access_mode: "manage",
            cloud_automation_available: true,
            settings: {
              improvement_bundle_auto_generate: false,
              improvement_bundle_sensitivity: "balanced"
            }
          });
        }
        if (url.includes("/analytics-settings")) {
          return jsonResponse(200, {
            access_mode: "manage",
            analytics_available: false,
            settings: { enabled: false }
          });
        }
        if (
          url.includes("/weekly-report") ||
          url.includes("/notifications") ||
          url.includes("/slack")
        ) {
          return jsonResponse(200, {
            channels: [],
            destinations: [],
            settings: { enabled: false }
          });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    const { unmount } = render(<App initialEntries={["/projects/proj_1/settings"]} />);

    const projectDetailsHeading = await screen.findByText("Project details");
    const projectDetailsCard = projectDetailsHeading.closest('[data-slot="card"]') as HTMLElement;
    expect(projectDetailsCard).not.toBeNull();
    expect(within(projectDetailsCard).getByText("Default environment")).toBeInTheDocument();
    expect(within(projectDetailsCard).getByText("Production")).toBeInTheDocument();
    expect(within(projectDetailsCard).queryByText("Logo")).toBeNull();
    expect(within(projectDetailsCard).queryByText("Initials fallback")).toBeNull();
    expect(screen.queryByText("Project default environment")).toBeNull();
    expect(screen.queryByText("Website URL")).toBeNull();
    expect(screen.getByRole("link", { name: /storefront\.example\.test/i })).toBeInTheDocument();

    const avatarRow = projectDetailsCard.querySelector('[data-slot="project-avatar"]')?.parentElement;
    expect(avatarRow).not.toBeNull();
    expect(within(avatarRow!).getByText("Name")).toBeInTheDocument();
    expect(within(avatarRow!).getByText("Storefront")).toBeInTheDocument();
    const detailGrid = avatarRow?.nextElementSibling as HTMLElement | null;
    expect(detailGrid).toHaveClass("grid", "sm:grid-cols-2");
    expect(detailGrid?.children).toHaveLength(4);
    expect(detailGrid?.children[0]).toHaveTextContent(/Slug/i);
    expect(detailGrid?.children[1]).toHaveTextContent(/Default environment.*Production/i);
    expect(detailGrid?.children[2]).toHaveTextContent(/Created/i);
    expect(detailGrid?.children[3]).toHaveTextContent(/Updated/i);

    const destructiveCard = screen.getByText("Destructive actions").closest('[data-slot="card"]');
    expect(destructiveCard).toHaveClass("ring-destructive/20", "bg-destructive/5");
    expect(destructiveCard).not.toHaveClass("border-destructive/25");

    unmount();

    render(<App initialEntries={["/settings"]} />);
    const deleteAccountTitle = await screen.findByText("Delete account", {
      selector: '[data-slot="card-title"]'
    });
    const deleteAccountCard = deleteAccountTitle.closest('[data-slot="card"]');
    expect(deleteAccountCard).toHaveClass("ring-destructive/20", "bg-destructive/5");
    expect(deleteAccountCard).not.toHaveClass("border-destructive/25");
  });

  it("shows Parent > actual item title breadcrumbs on bundle and incident detail routes without redundant generic labels", async () => {
    const project = createProject({
      project_id: "proj_1",
      name: "Storefront",
      slug: "storefront"
    });
    const incident = createIncident({
      incident_id: "inc_42",
      project_id: "proj_1",
      project_name: "Storefront",
      title: "Carrier webhook delivery timed out"
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [project] });
        }
        if (url.endsWith("/v1/incidents/inc_42")) {
          return jsonResponse(200, { incident });
        }
        if (url.endsWith("/v1/incidents/inc_42/bundle")) {
          return jsonResponse(200, { status: "pending" });
        }
        if (url.endsWith("/v1/incidents/inc_42/reproduction")) {
          return jsonResponse(200, { status: "pending" });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    const { unmount } = render(<App initialEntries={["/projects/proj_1/bundles/inc_42"]} />);
    const bundleHeader = await screen.findByRole("banner");
    const bundleNav = within(bundleHeader).getByRole("navigation", { name: "breadcrumb" });
    expect(within(bundleNav).getByRole("link", { name: "Bundles" })).toBeInTheDocument();
    expect(
      await within(bundleNav).findByText("Carrier webhook delivery timed out")
    ).toHaveAttribute("title", "Carrier webhook delivery timed out");
    expect(within(bundleNav).queryByText("Bundle")).toBeNull();
    unmount();

    const { unmount: unmountIncident } = render(
      <App initialEntries={["/projects/proj_1/incidents/inc_42"]} />
    );
    const incidentHeader = await screen.findByRole("banner");
    const incidentNav = within(incidentHeader).getByRole("navigation", { name: "breadcrumb" });
    expect(within(incidentNav).getByRole("link", { name: "Incidents" })).toBeInTheDocument();
    expect(
      await within(incidentNav).findByText("Carrier webhook delivery timed out")
    ).toBeInTheDocument();
    expect(within(incidentNav).queryByText("Incident")).toBeNull();
    unmountIncident();

    render(<App initialEntries={["/improvements/reviews/11111111-1111-4111-8111-111111111111"]} />);
    const reviewHeader = await screen.findByRole("banner");
    const reviewNav = within(reviewHeader).getByRole("navigation", { name: "breadcrumb" });
    expect(within(reviewNav).getByRole("link", { name: "Improvements" })).toHaveAttribute(
      "href",
      "/improvements"
    );
    expect(within(reviewNav).getByRole("link", { name: "Weekly reviews" })).toHaveAttribute(
      "href",
      "/improvements/reviews"
    );
  });
});
