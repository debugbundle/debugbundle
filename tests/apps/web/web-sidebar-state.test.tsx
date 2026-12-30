// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import {
  readStoredSidebarOpen,
  SIDEBAR_STATE_STORAGE_KEY,
  writeStoredSidebarOpen
} from "../../../apps/web/src/lib/sidebar-state.js";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

function mockAuthenticatedWorkspace(): void {
  const session = createSession({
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
      if (url.endsWith(`/v1/projects/${project.project_id}`)) {
        return jsonResponse(200, { project });
      }
      if (url.endsWith("/v1/projects")) {
        return jsonResponse(200, { projects: [project] });
      }
      if (url.includes("/v1/member/tokens")) {
        return jsonResponse(200, { tokens: [] });
      }
      if (url.includes("/v1/incidents")) {
        return jsonResponse(200, { incidents: [], next_cursor: null });
      }
      if (url.includes("/availability-checks")) {
        return jsonResponse(200, { checks: [] });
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
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("innerWidth", 1280);
});

afterEach(() => {
  cleanup();
  resetBrowserSessionClientState();
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("sidebar-state storage helpers", () => {
  it("returns null when unset or invalid and parses expanded/collapsed values", () => {
    expect(readStoredSidebarOpen()).toBeNull();

    window.localStorage.setItem(SIDEBAR_STATE_STORAGE_KEY, "unexpected");
    expect(readStoredSidebarOpen()).toBeNull();

    writeStoredSidebarOpen(false);
    expect(window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)).toBe("collapsed");
    expect(readStoredSidebarOpen()).toBe(false);

    writeStoredSidebarOpen(true);
    expect(window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)).toBe("expanded");
    expect(readStoredSidebarOpen()).toBe(true);
  });

  it("handles missing window or blocked localStorage without throwing", () => {
    expect(readStoredSidebarOpen(null)).toBeNull();
    expect(() => writeStoredSidebarOpen(false, null)).not.toThrow();

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });

    expect(readStoredSidebarOpen()).toBeNull();
    expect(() => writeStoredSidebarOpen(false)).not.toThrow();
  });
});

describe("web app - sidebar collapse persistence", () => {
  it("persists collapsed and expanded states across full app remounts (page refreshes)", async () => {
    const user = userEvent.setup();
    mockAuthenticatedWorkspace();

    const firstMount = render(<App initialEntries={["/access-tokens"]} />);
    const toggle = await screen.findByRole("button", { name: "Toggle Sidebar" });
    const sidebar = firstMount.container.querySelector('[data-slot="sidebar"]');
    expect(sidebar).toHaveAttribute("data-state", "expanded");

    // Collapse the sidebar and verify localStorage is written.
    await user.click(toggle);
    expect(sidebar).toHaveAttribute("data-state", "collapsed");
    expect(window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)).toBe("collapsed");

    // In compact icon mode, the project switcher drops its border width so 32px icons/favicons align without clipping.
    const switcherTrigger = firstMount.container.querySelector(
      '[data-slot="project-switcher-trigger"]'
    );
    expect(switcherTrigger).toHaveClass(
      "group-data-[collapsible=icon]:border-0",
      "group-data-[collapsible=icon]:justify-center"
    );
    const allProjectsIcon = switcherTrigger?.querySelector("span[aria-hidden='true']");
    expect(allProjectsIcon).not.toHaveClass("border");

    // Simulate a page refresh by unmounting and remounting the app cleanly.
    firstMount.unmount();
    resetBrowserSessionClientState();
    const secondMount = render(<App initialEntries={["/access-tokens"]} />);
    const refreshedToggle = await screen.findByRole("button", { name: "Toggle Sidebar" });
    const refreshedSidebar = secondMount.container.querySelector('[data-slot="sidebar"]');
    expect(refreshedSidebar).toHaveAttribute("data-state", "collapsed");

    // Expand again and verify the expanded preference persists on the next refresh.
    await user.click(refreshedToggle);
    expect(refreshedSidebar).toHaveAttribute("data-state", "expanded");
    expect(window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)).toBe("expanded");

    secondMount.unmount();
    resetBrowserSessionClientState();
    const thirdMount = render(<App initialEntries={["/access-tokens"]} />);
    await screen.findByRole("button", { name: "Toggle Sidebar" });
    expect(thirdMount.container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      "data-state",
      "expanded"
    );
  });

  it("persists sidebar collapse toggled via keyboard shortcut (Ctrl/Cmd+B)", async () => {
    mockAuthenticatedWorkspace();

    const firstMount = render(<App initialEntries={["/access-tokens"]} />);
    await screen.findByRole("button", { name: "Toggle Sidebar" });
    expect(firstMount.container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      "data-state",
      "expanded"
    );

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(firstMount.container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      "data-state",
      "collapsed"
    );
    expect(window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)).toBe("collapsed");

    firstMount.unmount();
    resetBrowserSessionClientState();
    const secondMount = render(<App initialEntries={["/access-tokens"]} />);
    await screen.findByRole("button", { name: "Toggle Sidebar" });
    expect(secondMount.container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      "data-state",
      "collapsed"
    );
  });

  it("does not overwrite desktop collapsed state when toggling the mobile drawer", async () => {
    writeStoredSidebarOpen(false);
    vi.stubGlobal("innerWidth", 375);
    const user = userEvent.setup();
    mockAuthenticatedWorkspace();

    render(<App initialEntries={["/access-tokens"]} />);
    const toggle = await screen.findByRole("button", { name: "Toggle Sidebar" });
    await user.click(toggle);

    expect(window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)).toBe("collapsed");
  });

  it("keeps collapsed project section labels non-interactive so the All projects back link stays clickable", async () => {
    writeStoredSidebarOpen(false);
    const user = userEvent.setup();
    mockAuthenticatedWorkspace();

    const view = render(
      <App initialEntries={["/projects/22222222-2222-4222-8222-222222222222/incidents"]} />
    );

    const backLink = await screen.findByRole("link", { name: "All projects" });
    expect(view.container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      "data-state",
      "collapsed"
    );

    const groupLabels = Array.from(
      view.container.querySelectorAll('[data-slot="sidebar-group-label"]')
    );
    expect(groupLabels.length).toBeGreaterThan(0);
    for (const label of groupLabels) {
      expect(label).toHaveClass(
        "group-data-[collapsible=icon]:pointer-events-none",
        "group-data-[collapsible=icon]:select-none"
      );
    }

    await user.click(backLink);
    expect(await screen.findByRole("link", { name: "Dashboard" })).toBeInTheDocument();
  });
});
