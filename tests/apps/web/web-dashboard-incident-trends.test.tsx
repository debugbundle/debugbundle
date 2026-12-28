// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useDashboardInsights } from "../../../apps/web/src/lib/use-dashboard-insights.js";
import { App } from "../../../apps/web/src/app.js";
import { DashboardIncidentStrip } from "../../../apps/web/src/components/system/dashboard-incident-strip.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import {
  createSession,
  createProject,
  createIncident,
  requestUrl,
  jsonResponse
} from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

it("fits project filters to the legend width and expands only the overflow", () => {
  let resize = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(update: () => void) {
        resize = update;
      }
      observe() {}
      disconnect() {}
    }
  );
  const select = vi.fn();
  render(
    <DashboardIncidentStrip
      trends={{
        today: 4,
        days: [],
        week: null,
        month: null,
        month_allowed: false,
        projects: ["One", "Two", "Three", "Four"].map((name) => ({
          project_id: name,
          name,
          count: 1
        }))
      }}
      projects={null}
      actions={{}}
      selected={null}
      select={select}
    />
  );
  const filters = () => screen.getAllByRole("button", { name: /Filter incidents by/ });
  expect(filters()).toHaveLength(4);
  const row = filters()[0]!.parentElement!;
  // JSDOM has no layout. Supply label, gap, disclosure, and container widths separately.
  let rowWidth = 350;
  const width = (el: Element, getWidth: () => number) =>
    vi
      .spyOn(el, "getBoundingClientRect")
      .mockImplementation(() => new DOMRect(0, 0, getWidth(), 36));
  width(row, () => rowWidth);
  row.style.columnGap = "10px";
  filters().forEach((el, i) => width(el, () => [70, 110, 75, 65][i]!));
  width(row.querySelector(':scope > span[aria-hidden="true"]')!, () => 55);
  act(() => resize());
  expect(filters()).toHaveLength(4); // Exact fit, with no space reserved for a disclosure.
  expect(screen.queryByRole("button", { name: /more/ })).toBeNull();
  rowWidth = 345;
  act(() => resize());
  expect(filters()).toHaveLength(3);
  expect(screen.getByRole("button", { name: "+1 more" })).toBeVisible();
  rowWidth = 320; // Three labels fit alone, but only two fit with the disclosure.
  act(() => resize());
  expect(filters()).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "+2 more", expanded: false }));
  expect(filters()).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: /Filter incidents by Four/ }));
  expect(select).toHaveBeenCalledWith("Four");
  fireEvent.click(screen.getByRole("button", { name: "Show less", expanded: true }));
  expect(filters()).toHaveLength(2);
  rowWidth = 400;
  act(() => resize());
  expect(filters()).toHaveLength(4);
  expect(screen.queryByRole("button", { name: /more/ })).toBeNull();
});

it.each([320, 375, 1280])(
  "at %i pixels opens today's list while trends load, switches comparisons locally and filters by project",
  async (width) => {
    vi.stubGlobal("innerWidth", width);
    let deliver!: (response: Response) => void;
    const trends = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          deliver = resolve;
        })
    );
    const item = createIncident({
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      title: "Checkout timed out"
    });
    const visited: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        visited.push(url);
        if (url.includes("/v1/incidents/trends?")) return trends();
        if (url.endsWith("/v1/auth/session"))
          return jsonResponse(200, { session: createSession() });
        if (url.endsWith("/v1/projects"))
          return jsonResponse(200, {
            projects: [createProject({ project_id: "p1", name: "Store" })]
          });
        if (url.includes("/availability-checks?"))
          return jsonResponse(200, { checks: [{ check_id: "down", status: "failing" }] });
        if (url.includes("/daily-rollups?")) return jsonResponse(200, { rollups: [] });
        if (url.includes("/v1/improvements?")) return jsonResponse(200, { total_count: 3 });
        if (url.includes("/v1/organizations/org_123/reports?"))
          return jsonResponse(200, {
            next_cursor: null,
            runs: [
              {
                id: "report_123",
                status: "ready",
                published_at: new Date().toISOString(),
                expires_at: new Date(Date.now() + 86_400_000).toISOString()
              }
            ]
          });
        if (url.includes("/v1/incidents?"))
          return jsonResponse(200, { incidents: [item], next_cursor: null });
        return jsonResponse(404, {});
      })
    );
    render(<App initialEntries={["/dashboard"]} />);
    expect(await screen.findByRole("link", { name: "Checkout timed out" })).toBeVisible();
    await waitFor(() => expect(trends).toHaveBeenCalledTimes(1));
    deliver(
      jsonResponse(200, {
        today: 1,
        projects: [{ project_id: "p1", count: 1 }],
        days: [
          { day: "2026-11-25", count: 4 },
          { day: "2026-11-26", count: 2 }
        ],
        month_days: [
          { day: "2026-10-26", count: 1 },
          { day: "2026-11-25", count: 3 },
          { day: "2026-11-26", count: 2 }
        ],
        week: { active_delta: -2, regressed_delta: 0, attention: 3 },
        month: { active_delta: 4, regressed_delta: 1, attention: 0 },
        month_allowed: true
      })
    );
    const active = within(await screen.findByRole("link", { name: /Active incidents/i }));
    await waitFor(() => expect(active.getByText(/2 fewer/)).toBeVisible());
    const health = within(screen.getByRole("link", { name: /Health status today/ }));
    expect(await health.findByText("1 check failing")).toBeVisible();
    const trigger = within(screen.getByRole("banner")).getByRole("combobox", {
      name: "Compare with"
    });
    const chart = screen.getByRole("img", { name: /^Daily incidents.*last 7 days/i });
    expect(trigger).toHaveAttribute("data-size", "default");
    expect(chart).toHaveClass("row-start-1", "sm:row-start-2");
    const weekPath = chart.querySelector("path")?.getAttribute("d");
    fireEvent.keyDown(trigger, { key: "ArrowDown", code: "ArrowDown" });
    expect(await screen.findByRole("option", { name: "7 days ago" })).toBeVisible();
    fireEvent.click(screen.getByRole("option", { name: "1 month ago" }));
    const list = document.getElementById("dashboard-incidents-today")!;
    expect(
      within(list)
        .queryAllByRole("columnheader")
        .map((h) => h.textContent)
    ).toEqual([
      "Incident",
      "Project",
      "Service",
      "Environment",
      "Severity",
      "Status",
      "Occurrences",
      "Last seen"
    ]);
    expect(within(list).getByRole("table").parentElement).toHaveClass("overflow-x-auto");
    const monthChart = screen.getByRole("img", { name: /^Daily incidents.*last month/i });
    expect(monthChart.querySelector("path")?.getAttribute("d")).not.toBe(weekPath);
    const strip = screen.getByRole("heading", { name: "Today’s incidents by project" });
    const lastSummaryCard = screen.getByRole("link", { name: /regressed incidents/i });
    expect(
      lastSummaryCard.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(strip.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await screen.findByRole("link", { name: "3 improvements to review" })).toHaveAttribute(
      "href",
      "/improvements"
    );
    expect(await screen.findByRole("link", { name: "1 new report" })).toHaveAttribute(
      "href",
      "/reports/org_123/report_123"
    );
    expect(active.getByText(/4 more/)).toBeVisible();
    expect(trends).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Filter incidents by Store, 1 incident" }));
    await waitFor(() =>
      expect(
        visited.some((url) => url.includes("project_id=p1") && url.includes("/incidents?"))
      ).toBe(true)
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear project filter" }));
    expect(screen.queryByRole("button", { name: "Clear project filter" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: /regressed incidents/i }));
    await waitFor(() =>
      expect(
        visited.some((url) => url.includes("/incidents?") && url.includes("status=regressed"))
      ).toBe(true)
    );
    if (width >= 768) {
      fireEvent.click(screen.getByRole("link", { name: "Incidents" }));
      await waitFor(() =>
        expect(screen.getByRole("combobox", { name: /Status/ })).toHaveTextContent(
          "Needs attention"
        )
      );
    }
  }
);

it.each([
  { ages: [2, 1, 9], more: false, action: { label: "2 new reports", path: "/reports" } },
  {
    ages: [12, 8],
    more: false,
    action: { label: "Open last report", path: "/reports/org_123/r1" }
  },
  { ages: [2], more: true, action: { label: "1 new report", path: "/reports" } },
  { ages: [1, 2, 3, 4], more: true, action: { label: "4 new reports", path: "/reports" } },
  { ages: [8], more: true, action: { label: "Open reports", path: "/reports" } },
  { ages: [], more: true, action: { label: "Open reports", path: "/reports" } },
  { ages: [], more: false, action: undefined }
])(
  "chooses the report action for $ages days, with more history $more",
  async ({ ages, more, action }) => {
    const reportedAt = (daysAgo: number) =>
      new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    const read = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.includes("/v1/organizations/org_123/reports?")) {
        return jsonResponse(200, {
          next_cursor: more ? "older-page" : null,
          runs: [
            ...ages.map((age, index) => ({
              id: `r${index}`,
              status: index === 0 ? "ready" : "factual_only",
              published_at: reportedAt(age),
              expires_at: reportedAt(-1)
            })),
            {
              id: "expired",
              status: "ready",
              published_at: reportedAt(2),
              expires_at: reportedAt(1)
            },
            { id: "queued", status: "queued", published_at: null, expires_at: reportedAt(-1) }
          ].slice(0, 5)
        });
      }
      return jsonResponse(404, {});
    });
    vi.stubGlobal("fetch", read);
    const session = createSession();
    const { result } = renderHook(() => useDashboardInsights(session, true, 0, "2026-11-28"));
    await waitFor(() =>
      expect(read).toHaveBeenCalledWith(
        expect.stringContaining("/reports?limit=5"),
        expect.anything()
      )
    );
    await waitFor(() => {
      if (action) expect(result.current.actions.report).toMatchObject(action);
      else expect(result.current.actions.report).toBeUndefined();
    });
    expect(
      read.mock.calls.filter(([input]) => requestUrl(input).includes("/reports?"))
    ).toHaveLength(1);
  }
);

it("reserves the dashboard incident strip while loading and hydrates synchronously on return without layout collapse", async () => {
  vi.stubGlobal("innerWidth", 1280);
  let deliverTrends!: (response: Response) => void;
  let trendsCalls = 0;
  const item = createIncident({
    first_seen_at: new Date().toISOString(),
    last_seen_at: new Date().toISOString(),
    title: "Checkout timed out"
  });

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.endsWith("/v1/auth/session")) return jsonResponse(200, { session: createSession() });
      if (url.endsWith("/v1/projects"))
        return jsonResponse(200, {
          projects: [
            createProject({
              project_id: "p1",
              name: "Store",
              metrics: { open_incidents: 4, regressed_incidents: 1, attention_incidents_today: 2 }
            })
          ]
        });
      if (url.includes("/v1/incidents/trends?")) {
        trendsCalls += 1;
        if (trendsCalls === 1) {
          return new Promise<Response>((resolve) => {
            deliverTrends = resolve;
          });
        }
        return jsonResponse(200, {
          today: 2,
          projects: [{ project_id: "p1", count: 2 }],
          days: [
            { day: "2026-11-25", count: 4 },
            { day: "2026-11-26", count: 2 }
          ],
          month_days: [
            { day: "2026-10-26", count: 1 },
            { day: "2026-11-26", count: 2 }
          ],
          week: { active_delta: -2, regressed_delta: 0, attention: 3 },
          month: { active_delta: 4, regressed_delta: 1, attention: 0 },
          month_allowed: true
        });
      }
      if (url.includes("/availability-checks?"))
        return jsonResponse(200, { checks: [{ check_id: "ok", status: "passing" }] });
      if (url.includes("/daily-rollups?")) return jsonResponse(200, { rollups: [] });
      if (url.includes("/v1/improvements?")) return jsonResponse(200, { total_count: 3 });
      if (url.includes("/v1/organizations/org_123/reports?"))
        return jsonResponse(200, {
          next_cursor: null,
          runs: [
            {
              id: "report_123",
              status: "ready",
              published_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 86_400_000).toISOString()
            }
          ]
        });
      if (url.includes("/v1/incidents?"))
        return jsonResponse(200, { incidents: [item], next_cursor: null });
      return jsonResponse(404, {});
    })
  );

  const { container } = render(<App initialEntries={["/dashboard"]} />);

  expect(await screen.findByRole("link", { name: "Checkout timed out" })).toBeVisible();
  await waitFor(() => expect(trendsCalls).toBe(1));

  // While trends are still in flight, the strip reserves its 3-column card slot instead of collapsing to 0px
  expect(screen.getByRole("link", { name: "3 improvements to review" })).toBeVisible();
  const stripCard = screen
    .getByRole("link", { name: "3 improvements to review" })
    .closest('[data-slot="card"]');
  expect(stripCard).not.toBeNull();
  expect(stripCard).toHaveClass("lg:grid", "lg:grid-cols-3");
  expect(stripCard?.querySelector('[data-slot="skeleton"]')).not.toBeNull();

  deliverTrends(
    jsonResponse(200, {
      today: 2,
      projects: [{ project_id: "p1", count: 2 }],
      days: [
        { day: "2026-11-25", count: 4 },
        { day: "2026-11-26", count: 2 }
      ],
      month_days: [
        { day: "2026-10-26", count: 1 },
        { day: "2026-11-26", count: 2 }
      ],
      week: { active_delta: -2, regressed_delta: 0, attention: 3 },
      month: { active_delta: 4, regressed_delta: 1, attention: 0 },
      month_allowed: true
    })
  );

  expect(
    await screen.findByRole("heading", { name: "Today’s incidents by project" })
  ).toBeVisible();

  // Navigate to Incidents and back to Dashboard: insights, strip, sparkline and header control render synchronously
  fireEvent.click(screen.getByRole("link", { name: "Incidents" }));
  expect(await screen.findByRole("heading", { name: /incident inventory/i })).toBeVisible();

  fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
  expect(screen.getByRole("heading", { name: "Today’s incidents by project" })).toBeVisible();
  expect(screen.getByRole("link", { name: "3 improvements to review" })).toBeVisible();
  expect(screen.getByRole("link", { name: "1 new report" })).toBeVisible();
  expect(screen.getByRole("img", { name: /^Daily incidents.*last 7 days/i })).toBeVisible();
  expect(
    within(screen.getByRole("banner")).getByRole("combobox", { name: "Compare with" })
  ).toBeVisible();
  expect(container.querySelector('[data-slot="dashboard-incident-strip-placeholder"]')).toBeNull();
  expect(container.querySelector('[data-slot="table-placeholder"]')).toBeNull();
});
