// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { ReportKpiStrip } from "../../../apps/web/src/components/system/report-visual-primitives.tsx";
import { ThemeToggle } from "../../../apps/web/src/components/system/theme-toggle.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { ThemeProvider, THEME_STORAGE_KEY } from "../../../apps/web/src/lib/theme.tsx";
import { dailyStateClassName } from "../../../apps/web/src/pages/project-health-page-utils.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

function stubMatchMedia(initialMatches: boolean): { change: (nextMatches: boolean) => void } {
  let matches = initialMatches;
  const listeners = new Set<() => void>();

  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      get matches() {
        return matches;
      },
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_type: string, listener: () => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => false
    }))
  });

  return {
    change(nextMatches: boolean) {
      matches = nextMatches;
      for (const listener of listeners) {
        listener();
      }
    }
  };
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

describe("web app - user menu theme switcher", () => {
  function renderAuthenticatedApp() {
    vi.stubGlobal("innerWidth", 1280);
    const session = createSession({
      email: "owen@example.com",
      role: "owner",
      organization_id: "11111111-1111-4111-8111-111111111111",
      organization_plan: "team"
    });
    const project = createProject({
      project_id: "22222222-2222-4222-8222-222222222222",
      organization_id: session.organization_id
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [project] });
        }
        if (url.includes("/v1/member/tokens")) {
          return jsonResponse(200, { tokens: [] });
        }
        if (url.includes("/v1/health-status") || url.includes("/v1/availability")) {
          return jsonResponse(200, { projects: [], summary: { failing_checks: 0 } });
        }
        if (url.includes("/v1/internal")) {
          return jsonResponse(403, { error: "forbidden" });
        }
        return jsonResponse(200, {});
      })
    );

    return render(<App initialEntries={["/access-tokens"]} />);
  }

  it("renders inline Light / Dark / System theme choices inside the user menu and updates theme live", async () => {
    const media = stubMatchMedia(true);
    const user = userEvent.setup();
    renderAuthenticatedApp();

    await user.click(await screen.findByRole("button", { name: /owen@example\.com/i }));

    const radioGroup = await screen.findByRole("radiogroup", { name: "Theme" });
    const lightRadio = within(radioGroup).getByRole("radio", { name: "Light" });
    const darkRadio = within(radioGroup).getByRole("radio", { name: "Dark" });
    const systemRadio = within(radioGroup).getByRole("radio", { name: "System" });

    // Defaults to System and follows the OS dark preference.
    expect(systemRadio).toHaveAttribute("aria-checked", "true");
    expect(lightRadio).toHaveAttribute("aria-checked", "false");
    expect(darkRadio).toHaveAttribute("aria-checked", "false");
    expect(document.documentElement).toHaveClass("dark");

    // Switching to Light persists and applies light theme while keeping the menu open.
    await user.click(lightRadio);
    expect(lightRadio).toHaveAttribute("aria-checked", "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeVisible();

    // Switching to Dark persists and applies dark theme.
    await user.click(darkRadio);
    expect(darkRadio).toHaveAttribute("aria-checked", "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");

    // Switching back to System follows live OS preference changes.
    await user.click(systemRadio);
    expect(systemRadio).toHaveAttribute("aria-checked", "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
    expect(document.documentElement).toHaveClass("dark");

    act(() => media.change(false));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("supports keyboard arrow, Home, and End navigation across the inline theme radio group", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    renderAuthenticatedApp();

    await user.click(await screen.findByRole("button", { name: /owen@example\.com/i }));
    const radioGroup = await screen.findByRole("radiogroup", { name: "Theme" });
    const lightRadio = within(radioGroup).getByRole("radio", { name: "Light" });
    const darkRadio = within(radioGroup).getByRole("radio", { name: "Dark" });
    const systemRadio = within(radioGroup).getByRole("radio", { name: "System" });

    systemRadio.focus();
    fireEvent.keyDown(systemRadio, { key: "ArrowRight" });
    expect(lightRadio).toHaveFocus();
    expect(lightRadio).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(lightRadio, { key: "ArrowRight" });
    expect(darkRadio).toHaveFocus();
    expect(darkRadio).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(darkRadio, { key: "End" });
    expect(systemRadio).toHaveFocus();
    expect(systemRadio).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(systemRadio, { key: "Home" });
    expect(lightRadio).toHaveFocus();
    expect(lightRadio).toHaveAttribute("aria-checked", "true");

    fireEvent.keyDown(lightRadio, { key: "ArrowLeft" });
    expect(systemRadio).toHaveFocus();
    expect(systemRadio).toHaveAttribute("aria-checked", "true");
  });

  it("syncs theme changes made in another browser tab via storage events", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    renderAuthenticatedApp();

    await user.click(await screen.findByRole("button", { name: /owen@example\.com/i }));
    const radioGroup = await screen.findByRole("radiogroup", { name: "Theme" });

    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: THEME_STORAGE_KEY,
          newValue: "dark"
        })
      );
    });

    expect(within(radioGroup).getByRole("radio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(document.documentElement).toHaveClass("dark");
  });

  it("falls back safely when localStorage is blocked", async () => {
    stubMatchMedia(true);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    const user = userEvent.setup();
    renderAuthenticatedApp();

    await user.click(await screen.findByRole("button", { name: /owen@example\.com/i }));
    const radioGroup = await screen.findByRole("radiogroup", { name: "Theme" });
    expect(within(radioGroup).getByRole("radio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "true"
    );

    await user.click(within(radioGroup).getByRole("radio", { name: "Light" }));
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("supports Light, Dark, and System in the standalone ThemeToggle dropdown", async () => {
    stubMatchMedia(true);
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Light" }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "System" }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
    expect(document.documentElement).toHaveClass("dark");
  });
});
