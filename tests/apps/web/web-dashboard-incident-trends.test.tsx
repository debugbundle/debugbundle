// @vitest-environment jsdom
import { fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useDashboardInsights } from "../../../apps/web/src/lib/use-dashboard-insights.js";
import { App } from "../../../apps/web/src/app.js";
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
