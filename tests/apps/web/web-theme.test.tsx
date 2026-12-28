// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { ReportKpiStrip } from "../../../apps/web/src/components/system/report-visual-primitives.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { THEME_STORAGE_KEY } from "../../../apps/web/src/lib/theme.tsx";
import { dailyStateClassName } from "../../../apps/web/src/pages/project-health-page-utils.ts";
import { jsonResponse, requestUrl } from "./web-test-helpers.js";

function stubMatchMedia(matches: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    }))
  });
}

afterEach(() => {
  cleanup();
  resetBrowserSessionClientState();
  window.localStorage.clear();
  document.documentElement.className = "";
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("web app - theme bootstrap", () => {
  it("applies the system dark theme before React mounts when no theme preference is stored", async () => {
    stubMatchMedia(true);
    vi.resetModules();

    await import("../../../apps/web/src/lib/theme-init.ts");

    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("uses the system dark preference on the login route when no theme override is stored", async () => {
    stubMatchMedia(true);
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (requestUrl(input).endsWith("/v1/auth/session")) {
          return jsonResponse(401, { error: "invalid_session" });
        }

        return jsonResponse(200, { success: true });
      })
    );

    render(<App initialEntries={["/login"]} />);

    expect(
      await screen.findByRole("heading", { name: /continue to debugbundle/i })
    ).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("keeps an explicit stored light preference on auth routes even when the system prefers dark", async () => {
    stubMatchMedia(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (requestUrl(input).endsWith("/v1/auth/session")) {
          return jsonResponse(401, { error: "invalid_session" });
        }

        return jsonResponse(200, { success: true });
      })
    );

    render(<App initialEntries={["/signup"]} />);

    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("defines distinct light and dark tokens for chart, semantic, and skeleton colors", () => {
    const css = readFileSync(resolve(process.cwd(), "apps/web/src/styles/globals.css"), "utf8");
    const rootBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    const darkBlock = /\.dark\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";

    function readToken(block: string, name: string): string | null {
      const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
      return match?.[1]?.trim() ?? null;
    }

    for (const token of [
      "--chart-1",
      "--chart-2",
      "--chart-3",
      "--chart-4",
      "--chart-5",
      "--info",
      "--warning",
      "--success",
      "--skeleton"
    ]) {
      const lightValue = readToken(rootBlock, token);
      const darkValue = readToken(darkBlock, token);
      expect(lightValue, `missing ${token} in :root`).not.toBeNull();
      expect(darkValue, `missing ${token} in .dark`).not.toBeNull();
      expect(lightValue, `${token} should adapt between light and dark themes`).not.toBe(darkValue);
    }

    // Light-mode primary chart accent must stay dark enough for clear contrast on white cards.
    const lightChart1 = readToken(rootBlock, "--chart-1")!;
    const lightnessMatch = /oklch\(\s*([0-9.]+)/.exec(lightChart1);
    expect(Number(lightnessMatch?.[1] ?? 1)).toBeLessThanOrEqual(0.6);

    // Health daily badge classes must keep legible foreground colors in dark mode too.
    const minorClass = dailyStateClassName(
      {
        check_id: "chk_1",
        project_id: "proj_1",
        day: "2026-12-28",
        state: "degraded",
        total_checks: 10,
        successful_checks: 9,
        failed_checks: 1,
        degraded_checks: 1,
        avg_duration_ms: 120,
        first_checked_at: "2026-12-28T00:00:00.000Z",
        last_checked_at: "2026-12-28T12:00:00.000Z",
        downtime_seconds: 60,
        incident_ids: []
      },
      2
    );
    expect(minorClass).toContain("dark:text-warning");

    // Report/review KPI cards use the uniform Card ring without extra top borders.
    const { container } = render(
      <ReportKpiStrip
        items={[
          { id: "a", label: "New incidents", value: "2", detail: "Period total", tone: "neutral" },
          {
            id: "b",
            label: "Recorded resolutions",
            value: "51",
            detail: "Resolved",
            tone: "positive"
          },
          { id: "c", label: "Open critical / high", value: "6", detail: "Active", tone: "warning" }
        ]}
      />
    );
    for (const card of Array.from(container.querySelectorAll('[data-slot="card"]'))) {
      expect(card.className).not.toMatch(/\bborder-t-/);
    }
  });
});
