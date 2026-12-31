// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { CountLineChart } from "../../../apps/web/src/components/system/count-line-chart.js";
import { ThemeProvider } from "../../../apps/web/src/lib/theme.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

const analyticsSettings = {
  enabled: true,
  privacy_mode: "strict",
  consent_required: false,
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
  max_custom_dimensions: 0,
  approved_custom_dimensions: []
} as const;

if (typeof HTMLElement !== "undefined") {
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.setPointerCapture ??= () => {};
  HTMLElement.prototype.releasePointerCapture ??= () => {};
}

async function chooseSelectOption(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  optionName: string
): Promise<void> {
  const trigger = screen.getByLabelText(label);
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown", code: "ArrowDown" });
  await user.click(await screen.findByRole("option", { name: optionName }));
}

async function chooseCustomScopeValue(
  user: ReturnType<typeof userEvent.setup>,
  label: "Service" | "Environment",
  value: string
): Promise<void> {
  await chooseSelectOption(user, label, `Custom ${label.toLowerCase()}`);
  await user.type(screen.getByRole("textbox", { name: `Custom ${label.toLowerCase()}` }), value);
}

function installOverviewFetch(
  input: {
    plan?: "free" | "solo" | "team";
    enabled?: boolean;
    empty?: boolean;
    conversions?: number;
    failMetricsOnce?: boolean;
    failRoutes?: boolean;
    available?: boolean;
    summaryReady?: Promise<void>;
  } = {}
): { metricsRequests: () => number; requestedUrls: () => string[] } {
  let metricsRequests = 0;
  const requestedUrls: string[] = [];
  const plan = input.plan ?? "solo";

  vi.stubGlobal(
    "fetch",
    vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(request);
      requestedUrls.push(url);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: createSession({ organization_plan: plan }) });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, { projects: [createProject({ organization_plan: plan })] });
      }

      if (url.endsWith("/v1/projects/proj_123/analytics-settings")) {
        return jsonResponse(200, {
          access_mode: "manage",
          analytics_available: input.available ?? true,
          settings: { ...analyticsSettings, enabled: input.enabled ?? true }
        });
      }

      if (!input.empty && url.includes("/v1/analytics/series?")) {
        return jsonResponse(200, usageSeries);
      }

      if (url.includes("/v1/analytics/summary?")) {
        metricsRequests += 1;
        if (input.failMetricsOnce && metricsRequests === 1) {
          return jsonResponse(503, { error: "unavailable" });
        }
        const response = jsonResponse(200, {
          summary: {
            project_id: "proj_123",
            from: "2026-06-10T00:00:00.000Z",
            to: "2026-07-10T00:00:00.000Z",
            granularity: "day",
            service: null,
            environment: null,
            sessions: input.empty ? 0 : 1280,
            pageviews: input.empty ? 0 : 4860,
            active_visitors: input.empty ? 0 : 940,
            new_visitors: input.empty ? 0 : 610,
            returning_visitors: input.empty ? 0 : 330,
            exits: input.empty ? 0 : 720,
            conversions: input.empty ? 0 : (input.conversions ?? 146),
            ...(input.empty
              ? {}
              : {
                  bounces: 180,
                  bounce_rate: 0.25,
                  avg_session_duration_ms: 84_000,
                  pages_per_session: 3.8,
                  converting_sessions: input.conversions ?? 146,
                  conversion_rate: (input.conversions ?? 146) / 1280
                })
          },
          ...(input.empty ? {} : { series: usageSeries }),
          breakdowns: {
            device_types: input.empty ? [] : [{ value: "mobile", sessions: 720, pageviews: 2910 }],
            browsers: [],
            os: [],
            languages: [],
            countries: input.empty ? [] : [{ value: "GB", sessions: 640, pageviews: 2430 }],
            referrers: input.empty ? [] : [{ value: "github.com", sessions: 320, pageviews: 1120 }],
            auth_states: []
          }
        });
        return input.summaryReady?.then(() => response) ?? response;
      }

      if (url.includes("/v1/analytics/routes?")) {
        if (input.failRoutes) {
          return jsonResponse(503, { error: "unavailable" });
        }
        return jsonResponse(200, {
          window: {
            project_id: "proj_123",
            from: "2026-06-10T00:00:00.000Z",
            to: "2026-07-10T00:00:00.000Z",
            granularity: "day",
            service: null,
            environment: null
          },
          routes: input.empty
            ? []
            : [
                {
                  route_key: "/checkout",
                  pageviews: 830,
                  unique_sessions: 510,
                  entrances: 210,
                  exits: 160,
                  bounces: 42,
                  linked_incident_sessions: 18
                }
              ]
        });
      }

      if (url.includes("/v1/analytics/opportunities?")) {
        return jsonResponse(200, {
          opportunities: input.empty
            ? []
            : [
                {
                  opportunity_id: "11111111-1111-4111-8111-111111111111",
                  project_id: "proj_123",
                  project_name: "Main App",
                  project_color_tag: null,
                  service: null,
                  environment: null,
                  kind: "funnel_dropoff",
                  status: "open",
                  severity: "high",
                  confidence: 0.91,
                  title: "Checkout completion drops after shipping",
                  summary: "Sessions leave after the shipping step.",
                  evidence: {},
                  related_incident_ids: [],
                  related_deploy_ids: [],
                  first_detected_at: "2026-07-09T00:00:00.000Z",
                  last_detected_at: "2026-07-10T00:00:00.000Z",
                  resolved_at: null,
                  snoozed_until: null,
                  bundle_generation_id: null,
                  bundle_status: "not_requested",
                  bundle_created_at: null,
                  bundle_updated_at: null,
                  bundle_failure_reason: null
                }
              ],
          next_cursor: null
        });
      }

      return jsonResponse(404, { error: "not_found" });
    })
  );

  return { metricsRequests: () => metricsRequests, requestedUrls: () => requestedUrls };
}

const usageSeries = {
  bucket_seconds: 86_400,
  points: [
    {
      starts_at: "2026-07-09T00:00:00.000Z",
      sessions: 12,
      active_visitors: 11,
      pageviews: 27,
      conversions: 3
    },
    {
      starts_at: "2026-07-10T00:00:00.000Z",
      sessions: 17,
      active_visitors: 16,
      pageviews: 31,
      conversions: 4
    }
  ]
};

describe("web app - project analytics overview", () => {
  it("shows delayed metric placeholders while the first summary is pending and replaces them with usage", async () => {
    let releaseSummary!: () => void;
    const summaryReady = new Promise<void>((resolve) => {
      releaseSummary = resolve;
    });
    installOverviewFetch({ summaryReady });
    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    try {
      const loading = await screen.findByLabelText("Loading analytics overview");
      expect(loading.closest('[aria-busy="true"]')).toBeInTheDocument();
      expect(loading).toHaveAttribute("data-slot", "analytics-overview-placeholder");
      expect(loading.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThanOrEqual(4);
      expect(screen.queryByText("1,280")).not.toBeInTheDocument();
      releaseSummary();
      expect(await screen.findByText("1,280")).toBeInTheDocument();
      expect(screen.queryByLabelText("Loading analytics overview")).not.toBeInTheDocument();
    } finally {
      releaseSummary();
    }
  });

  it("places one Analytics project link in the Monitor sidebar group and opens the overview", async () => {
    const user = userEvent.setup();
    installOverviewFetch();

    render(<App initialEntries={["/projects/proj_123"]} />);

    const projectNav = await screen.findByRole("navigation", { name: "Project sections" });
    const improvementsLink = within(projectNav).getByRole("link", { name: "Improvements" });
    const analyticsLink = within(projectNav).getByRole("link", { name: "Analytics" });
    const alertsLink = within(projectNav).getByRole("link", { name: "Alerts" });
    expect(
      improvementsLink.compareDocumentPosition(analyticsLink) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      analyticsLink.compareDocumentPosition(alertsLink) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    await user.click(analyticsLink);

    const overviewHeading = await screen.findByRole("heading", { name: "Analytics overview" });
    const overviewCard = overviewHeading.closest('[data-slot="card"]');
    expect(overviewCard).not.toBeNull();
    expect(overviewHeading).toHaveClass("text-base");
    expect(
      within(overviewCard as HTMLElement).getByRole("button", { name: "Refresh" })
    ).toBeInTheDocument();
    expect(analyticsLink).toHaveAttribute("aria-current", "page");
    const filters = screen.getByRole("group", { name: "Primary project analytics filters" });
    expect(filters).toHaveClass("justify-end");
    expect(within(filters).getByText("Time window")).toHaveClass("sr-only");
  });

  it("shows aggregate usage and compact route, device, and opportunity previews", async () => {
    installOverviewFetch();

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    const sessions = await screen.findByText("1,280");
    expect(sessions.parentElement?.parentElement).toHaveClass(
      "grid-cols-2",
      "sm:grid-cols-3",
      "lg:grid-cols-5"
    );
    const analyticsTabs = screen.getByRole("tablist", { name: "Analytics sections" });
    expect(analyticsTabs.closest('[data-slot="tabs-scroll-area"]')).toHaveClass(
      "overflow-x-auto",
      "max-md:mx-[calc(-1*var(--workspace-inline-gutter,0px))]"
    );
    expect(screen.getByText("4,860")).toBeInTheDocument();
    expect(screen.getByText("940")).toBeInTheDocument();
    expect(screen.getByText("146")).toBeInTheDocument();
    expect(screen.getByText("3.8 pages / session")).toBeInTheDocument();
    const kpiGrid = sessions.parentElement?.parentElement as HTMLElement;
    expect(within(kpiGrid).getByText("25.0%")).toBeInTheDocument();
    expect(within(kpiGrid).getByText("Avg 1m 24s")).toBeInTheDocument();
    expect(within(kpiGrid).getByText("11.4% of sessions")).toBeInTheDocument();
    expect(screen.getByText("/checkout")).toBeInTheDocument();
    expect(screen.getByText("Mobile")).toBeInTheDocument();
    expect(screen.getByText("github.com")).toBeInTheDocument();
    expect(screen.getByText("United Kingdom (GB)")).toBeInTheDocument();
    for (const name of [
      "Traffic over time",
      "Top routes",
      "Top referrers",
      "Top countries",
      "Devices"
    ]) {
      expect(screen.getByRole("region", { name })).toHaveClass("bg-background/60");
    }
    const devices = screen.getByRole("region", { name: "Devices" });
    expect(within(devices).getByRole("columnheader", { name: "% of total" })).toBeInTheDocument();
    expect(within(devices).getByText("56.3%")).toBeInTheDocument();
    expect(screen.getByText(/checkout completion drops after shipping/i)).toBeInTheDocument();
  });

  it("supports click-to-filter on overview breakdown rows and chart Split by selection", async () => {
    const user = userEvent.setup();
    const state = installOverviewFetch();
    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    await screen.findByText("1,280");
    await user.click(screen.getByRole("button", { name: "Filter by source github.com" }));
    await waitFor(() =>
      expect(state.requestedUrls().some((url) => url.includes("referrer=github.com"))).toBe(true)
    );
    expect(
      screen.getByRole("button", { name: "Remove Referrer: github.com filter" })
    ).toBeInTheDocument();

    await chooseSelectOption(user, "Split chart by", "Split by country");
    await waitFor(() =>
      expect(state.requestedUrls().some((url) => url.includes("breakdown_by=country"))).toBe(true)
    );
  });

  it("uses one summary series for every metric and exposes exact chart values", async () => {
    const user = userEvent.setup();
    const state = installOverviewFetch();
    render(<App initialEntries={["/projects/proj_123/analytics"]} />);
    expect(
      await screen.findByRole("img", { name: "Sessions over time (UTC)" })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "Traffic metric" }));
    await user.click(await screen.findByRole("option", { name: "Conversions" }));
    expect(screen.getByRole("img", { name: "Conversions over time (UTC)" })).toBeInTheDocument();
    await user.click(screen.getByLabelText("Use left and right arrows to inspect chart values"));
    await user.keyboard("{ArrowLeft}");
    const values = within(
      screen.getByLabelText("Use left and right arrows to inspect chart values")
    ).getByRole("status");
    expect(values).toHaveTextContent("Conversions 3");
    expect(values).toHaveTextContent("2026");
    expect(state.requestedUrls().filter((url) => url.includes("include_series=true"))).toHaveLength(
      1
    );
  });

  it("places hover values next to the selected date and flips inside the right edge", () => {
    const context = {
      scale: vi.fn(),
      measureText: () => ({ width: 7 }),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      setLineDash: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn()
    };
    const canvas = HTMLCanvasElement.prototype;
    vi.spyOn(canvas, "clientWidth", "get").mockReturnValue(400);
    vi.spyOn(canvas, "clientHeight", "get").mockReturnValue(160);
    vi.spyOn(canvas, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    try {
      const { rerender } = render(
        <ThemeProvider forcedTheme="dark">
          <CountLineChart
            label="Daily sessions"
            dates={["Nov 18", "Nov 19", "Nov 20"]}
            series={[{ label: "Sessions", values: [12, 17, 10] }]}
            presentation="detail"
            interactive
          />
        </ThemeProvider>
      );
      expect(context.arc).toHaveBeenCalledTimes(3);
      expect(context.lineTo).not.toHaveBeenCalledWith(19, 136);
      expect(context.fillText).not.toHaveBeenCalledWith(
        "0",
        expect.any(Number),
        expect.any(Number)
      );
      const chart = screen.getByLabelText("Use left and right arrows to inspect chart values");
      expect(chart.querySelector("[aria-hidden='true']")).toBeNull();
      fireEvent(chart, new MouseEvent("pointermove", { bubbles: true, clientX: 22 }));
      expect(within(chart).getByRole("status")).toHaveTextContent("Nov 18");
      expect(within(chart).getByRole("status")).toHaveStyle({ left: "27px" });
      expect(chart.querySelector('[aria-hidden="true"]')).toHaveStyle({ left: "19px" });
      expect(chart.querySelector(".ring-foreground")).toHaveStyle({ left: "19px" });

      fireEvent(chart, new MouseEvent("pointermove", { bubbles: true, clientX: 380 }));
      expect(within(chart).getByRole("status")).toHaveTextContent("Nov 20");
      expect(within(chart).getByRole("status")).toHaveStyle({ right: "30px" });
      expect(chart.querySelector('[aria-hidden="true"]')).toHaveStyle({ left: "378px" });

      fireEvent.pointerLeave(chart);
      expect(within(chart).queryByRole("status")).toBeNull();

      context.arc.mockClear();
      rerender(
        <ThemeProvider forcedTheme="dark">
          <CountLineChart
            label="Daily sessions"
            dates={Array.from({ length: 30 }, (_, index) => `Nov ${index + 1}`)}
            series={[{ label: "Sessions", values: Array.from({ length: 30 }, () => 5) }]}
            presentation="detail"
            interactive
          />
        </ThemeProvider>
      );
      expect(context.arc).toHaveBeenCalledTimes(30);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("uses the lightweight seven-day series only when project analytics is enabled", async () => {
    const state = installOverviewFetch();
    render(<App initialEntries={["/projects/proj_123"]} />);
    expect(
      await screen.findByRole("img", { name: "Sessions over time (UTC)" })
    ).toBeInTheDocument();
    const incidents = screen.getByRole("heading", { name: "Incidents · Last 7 days" });
    const sessions = screen.getByRole("heading", { name: "Sessions · Last 7 days" });
    const chartRow = sessions.closest('[data-slot="card"]')?.parentElement;
    expect(chartRow).toContainElement(incidents);
    expect(chartRow).toHaveClass("gap-4", "md:gap-6", "lg:grid-cols-2");
    expect(screen.getByRole("link", { name: "View incidents" })).toHaveAttribute(
      "href",
      "/projects/proj_123/incidents"
    );
    expect(
      state.requestedUrls().filter((url) => url.includes("/v1/analytics/series?"))
    ).toHaveLength(1);
    expect(state.requestedUrls().some((url) => url.includes("/v1/analytics/summary?"))).toBe(false);
  });

  it("applies bounded time, service, and environment filters to aggregate reads", async () => {
    const user = userEvent.setup();
    const state = installOverviewFetch();

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    await screen.findByText("1,280");
    expect(screen.queryByLabelText("Service")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More filters" }));
    await chooseCustomScopeValue(user, "Service", "storefront");
    await chooseSelectOption(user, "Environment", "staging");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => {
      expect(
        state
          .requestedUrls()
          .some(
            (url) =>
              url.includes("/v1/analytics/summary?") &&
              url.includes("service=storefront") &&
              url.includes("environment=staging") &&
              url.includes("last=30d")
          )
      ).toBe(true);
    });
    const serviceFilter = screen.getByRole("button", {
      name: "Remove Service: storefront filter"
    });
    const filterControls = screen.getByRole("group", {
      name: "Project analytics filter controls"
    });
    const primaryFilterControls = within(filterControls).getByRole("group", {
      name: "Primary project analytics filters"
    });
    expect(
      within(primaryFilterControls).getByRole("button", { name: /more filters.*2/i })
    ).toBeInTheDocument();
    const appliedFilterList = within(filterControls).getByLabelText("Applied filters");
    expect(serviceFilter).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove Environment: staging filter" })
    ).toBeInTheDocument();
    expect(within(primaryFilterControls).getByLabelText("Time window")).toBeInTheDocument();
    expect(
      within(primaryFilterControls).getByRole("button", { name: "Reset filters" })
    ).toBeInTheDocument();
    expect(
      primaryFilterControls.compareDocumentPosition(appliedFilterList) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("applies the visible time window without opening secondary filters", async () => {
    const user = userEvent.setup();
    const state = installOverviewFetch();

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    await screen.findByText("1,280");
    const toolbar = screen
      .getByRole("tablist", { name: "Analytics sections" })
      .closest('[data-slot="tabs-toolbar"]') as HTMLElement;
    const filters = within(toolbar).getByRole("group", {
      name: "Primary project analytics filters"
    });
    expect(filters).toHaveClass("max-md:pt-2", "max-sm:w-full", "max-sm:[&>button]:grow");
    expect(filters.parentElement).toHaveClass("max-sm:w-full");
    expect(
      within(filters).getByLabelText("Time window").closest('[data-slot="field"]')
    ).toHaveClass("max-sm:flex-[2_1_9rem]");
    expect(within(toolbar).getByRole("button", { name: "More filters" })).toBeInTheDocument();
    await chooseSelectOption(user, "Time window", "Last 7 days");

    await waitFor(() => {
      const summaryUrls = state
        .requestedUrls()
        .filter((url) => url.includes("/v1/analytics/summary?"));
      expect(summaryUrls.at(-1)).toContain("last=7d");
    });
    expect(screen.queryByText("More analytics filters")).not.toBeInTheDocument();
  });

  it("opens analytics settings and scrolls the document to the expanded card when capture is disabled", async () => {
    const user = userEvent.setup();
    const state = installOverviewFetch({ enabled: false });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const scrollY = vi.spyOn(window, "scrollY", "get").mockReturnValue(120);
    const getBounds = HTMLElement.prototype.getBoundingClientRect;
    const cardBounds = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.id === "analytics-settings" && this.getAttribute("data-state") === "open") {
          this.style.scrollMarginTop = "16px";
          return new DOMRect(0, 640, 800, 920);
        }
        return getBounds.call(this);
      });

    try {
      render(<App initialEntries={["/projects/proj_123/analytics"]} />);

      expect(
        await screen.findByRole("heading", { name: /analytics capture is off/i })
      ).toBeInTheDocument();
      const action = screen.getByRole("link", { name: /open analytics settings/i });
      expect(action).toHaveAttribute("href", "/projects/proj_123/settings#analytics-settings");
      expect(screen.queryByText("1,280")).toBeNull();
      expect(state.metricsRequests()).toBe(0);

      await user.click(action);
      const trigger = await screen.findByRole("button", { name: "Product analytics" });
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 744 }));
      expect(trigger).toHaveFocus();
    } finally {
      cardBounds.mockRestore();
      scrollY.mockRestore();
      scrollTo.mockRestore();
    }
  });

  it("shows project guidance when analytics is unavailable", async () => {
    const state = installOverviewFetch({ plan: "free", available: false });

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    expect(await screen.findByText(/product analytics unavailable/i)).toBeInTheDocument();
    expect(state.metricsRequests()).toBe(0);
  });

  it("shows an explicit empty state after enabled analytics returns no usage", async () => {
    installOverviewFetch({ empty: true });

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    expect(await screen.findByText(/no analytics activity in this window/i)).toBeInTheDocument();
    expect(
      screen.getByText(/analytics starts after opted-in browser capture/i)
    ).toBeInTheDocument();
  });

  it("preserves summary metrics when a secondary preview is unavailable", async () => {
    installOverviewFetch({ failRoutes: true });

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    expect(await screen.findByText("1,280")).toBeInTheDocument();
    expect(screen.getByText(/some analytics previews are unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/route preview unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/checkout completion drops after shipping/i)).toBeInTheDocument();
  });

  it("retries aggregate reads without reloading the project", async () => {
    const user = userEvent.setup();
    const state = installOverviewFetch({ failMetricsOnce: true });

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    expect(await screen.findByText(/could not load analytics overview/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry analytics overview" }));

    expect(await screen.findByText("1,280")).toBeInTheDocument();
    await waitFor(() => expect(state.metricsRequests()).toBe(2));
  });

  it("explains how conversions are populated and links to Flows when conversions are zero", async () => {
    installOverviewFetch({ conversions: 0 });

    render(<App initialEntries={["/projects/proj_123/analytics"]} />);

    expect(await screen.findByText("1,280")).toBeInTheDocument();
    expect(screen.getByText(/convert\(\)/i)).toBeInTheDocument();
    const flowsLinks = screen.getAllByRole("link", { name: "Flows" });
    expect(
      flowsLinks.some((link) => link.getAttribute("href") === "/projects/proj_123/analytics/flows")
    ).toBe(true);
  });
});
