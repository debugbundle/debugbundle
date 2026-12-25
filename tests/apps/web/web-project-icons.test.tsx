// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { ProjectAvatar } from "../../../apps/web/src/components/system/project-avatar.tsx";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

describe("ProjectAvatar component", () => {
  it("renders icon image, falls back to neutral 2-letter initials on error, and retries when icon_updated_at changes", () => {
    const { container, rerender } = render(
      <ProjectAvatar
        project={{
          project_id: "proj_1",
          name: "Checkout API",
          color_tag: "blue",
          icon_url: "/v1/projects/proj_1/icon?v=1",
          icon_updated_at: "2026-12-22T00:00:00.000Z"
        }}
      />
    );

    const avatarSlot = container.querySelector('[data-slot="project-avatar"]') as HTMLElement;
    expect(avatarSlot).not.toHaveClass("border", "border-border/60", "bg-background");
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toContain("/v1/projects/proj_1/icon?v=1");
    expect(img).toHaveClass("object-contain");

    // Broken image falls back cleanly to 2-letter initials inheriting the project color tag
    fireEvent.error(img!);
    expect(container.querySelector("img")).toBeNull();
    const fallback = container.querySelector('[data-slot="project-avatar"]') as HTMLElement;
    expect(fallback.textContent).toBe("CA");
    expect(fallback).toHaveStyle({ backgroundColor: "rgb(59, 130, 246)" });
    expect(fallback).toHaveClass("text-white");

    // Light project color tags use dark ink for contrast
    rerender(
      <ProjectAvatar
        project={{
          project_id: "proj_lime",
          name: "Storefront",
          color_tag: "lime",
          icon_url: null
        }}
      />
    );
    const limeFallback = container.querySelector('[data-slot="project-avatar"]') as HTMLElement;
    expect(limeFallback).toHaveStyle({ backgroundColor: "rgb(132, 204, 22)" });
    expect(limeFallback).toHaveClass("text-zinc-950");

    // Projects without a color tag keep the neutral muted fallback
    rerender(
      <ProjectAvatar
        project={{
          project_id: "proj_plain",
          name: "Plain App",
          color_tag: null,
          icon_url: null
        }}
      />
    );
    const plainFallback = container.querySelector('[data-slot="project-avatar"]') as HTMLElement;
    expect(plainFallback).toHaveClass("bg-muted", "text-foreground");

    // New icon_updated_at resets the failed state and tries the new URL
    rerender(
      <ProjectAvatar
        project={{
          project_id: "proj_1",
          name: "Checkout API",
          color_tag: "blue",
          icon_url: "/v1/projects/proj_1/icon?v=2",
          icon_updated_at: "2026-12-22T00:01:00.000Z"
        }}
      />
    );
    expect(container.querySelector("img")?.getAttribute("src")).toContain(
      "/v1/projects/proj_1/icon?v=2"
    );
  });
});

describe("web app - org icon, project website URL, and logo management", () => {
  it("renders framed building icon on the organization switcher and project avatars with website host in the project switcher", async () => {
    const user = userEvent.setup();
    const projectWithIcon = createProject({
      project_id: "proj_store",
      name: "Storefront",
      slug: "storefront",
      website_url: "https://shop.acme.example",
      icon_url: "/v1/projects/proj_store/icon?v=100",
      icon_source: "favicon",
      icon_updated_at: "2026-12-22T00:00:00.000Z"
    });
    const projectWithoutIcon = createProject({
      project_id: "proj_api",
      name: "Fulfilment API",
      slug: "fulfilment-api",
      website_url: null,
      icon_url: null,
      icon_source: null,
      icon_updated_at: null
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, {
            session: createSession({
              organization_id: "00000000-0000-4000-8000-000000000001",
              organization_plan: "business"
            })
          });
        }
        if (url.endsWith("/v1/organizations")) {
          return jsonResponse(200, {
            organizations: [
              {
                organization_id: "00000000-0000-4000-8000-000000000001",
                name: "Acme Engineering",
                plan: "business",
                role: "owner"
              },
              {
                organization_id: "00000000-0000-4000-8000-000000000002",
                name: "Northstar Labs",
                plan: "business",
                role: "admin"
              }
            ]
          });
        }
        if (url.endsWith("/v1/projects")) {
          return jsonResponse(200, { projects: [projectWithIcon, projectWithoutIcon] });
        }
        if (url.includes("/v1/incidents")) {
          return jsonResponse(200, { incidents: [], next_cursor: null });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects"]} />);

    const orgTrigger = await screen.findByRole("button", { name: /acme engineering/i });
    expect(orgTrigger.querySelector("svg")).not.toBeNull();
    await user.click(orgTrigger);
    expect(await screen.findByRole("menuitem", { name: /northstar labs/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");

    const projectTrigger = await screen.findByRole("button", {
      name: /all projects.*switch project/i
    });
    await user.click(projectTrigger);

    const storefrontOption = await screen.findByRole("option", { name: /storefront/i });
    expect(storefrontOption).toHaveTextContent("shop.acme.example");
    expect(storefrontOption.querySelector("img")?.getAttribute("src")).toContain(
      "/v1/projects/proj_store/icon?v=100"
    );

    const apiOption = screen.getByRole("option", { name: /fulfilment api/i });
    expect(apiOption.querySelector('[data-slot="project-avatar"]')?.textContent).toBe("FA");
  });

  it("validates optional Website URL on create and sends normalized website_url when provided", async () => {
    const user = userEvent.setup();
    const createBodies: unknown[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects") && method === "GET") {
          return jsonResponse(200, { projects: [] });
        }
        if (url.endsWith("/v1/projects") && method === "POST") {
          const rawBody = typeof init?.body === "string" ? init.body : "{}";
          const parsed = JSON.parse(rawBody) as Record<string, unknown>;
          createBodies.push(parsed);
          return jsonResponse(201, {
            project: createProject({
              project_id: "proj_new",
              name: typeof parsed["name"] === "string" ? parsed["name"] : "Brand App",
              slug: typeof parsed["slug"] === "string" ? parsed["slug"] : "brand-app",
              website_url: typeof parsed["website_url"] === "string" ? parsed["website_url"] : null,
              icon_url: "/v1/projects/proj_new/icon"
            })
          });
        }
        if (
          url.includes("/v1/incidents") ||
          url.includes("/availability-checks") ||
          url.includes("/analytics") ||
          url.includes("/security")
        ) {
          return jsonResponse(200, {
            incidents: [],
            checks: [],
            settings: { enabled: false },
            analytics_available: false,
            open_count: 0,
            high_or_critical_open_count: 0
          });
        }
        return jsonResponse(404, { error: "not_found" });
      })
    );

    render(<App initialEntries={["/projects"]} />);

    await user.click(await screen.findByRole("button", { name: /create project/i }));
    const dialog = await screen.findByRole("dialog", { name: /create project/i });

    await user.type(within(dialog).getByLabelText(/project name/i), "Brand App");
    await user.type(within(dialog).getByLabelText(/website url/i), "http://127.0.0.1");
    await user.click(within(dialog).getByRole("button", { name: /create project/i }));

    expect(
      await within(dialog).findByText(/enter a valid public website url/i)
    ).toBeInTheDocument();
    expect(createBodies).toHaveLength(0);

    const urlInput = within(dialog).getByLabelText(/website url/i);
    await user.clear(urlInput);
    await user.type(urlInput, "brand.example.com/");
    await user.click(within(dialog).getByRole("button", { name: /create project/i }));

    await waitFor(() => {
      expect(createBodies).toHaveLength(1);
    });
    expect(createBodies[0]).toMatchObject({
      name: "Brand App",
      slug: "brand-app",
      website_url: "https://brand.example.com"
    });
  });

  it("uploads, refreshes, and removes a project logo and edits website_url in Project Settings", async () => {
    const user = userEvent.setup();
    let projectState = createProject({
      project_id: "proj_1",
      name: "Checkout API",
      slug: "checkout-api",
      website_url: "https://checkout.example.com",
      icon_url: null,
      icon_source: null,
      icon_updated_at: "2026-12-22T00:00:00.000Z"
    });

    const patchPayloads: unknown[] = [];
    let uploadCount = 0;
    let refreshCount = 0;
    let deleteCount = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        }
        if (url.endsWith("/v1/projects") && method === "GET") {
          return jsonResponse(200, { projects: [projectState] });
        }
        if (url.endsWith("/v1/projects/proj_1/icon") && method === "POST") {
          uploadCount += 1;
          projectState = {
            ...projectState,
            icon_source: "custom",
            icon_updated_at: "2026-12-22T01:00:00.000Z",
            icon_url: "/v1/projects/proj_1/icon?v=1001"
          };
          return jsonResponse(200, { project: projectState });
        }
        if (url.endsWith("/v1/projects/proj_1/icon/refresh") && method === "POST") {
          refreshCount += 1;
          projectState = {
            ...projectState,
            icon_source: "favicon",
            icon_updated_at: "2026-12-22T02:00:00.000Z",
            icon_url: "/v1/projects/proj_1/icon?v=1002"
          };
          return jsonResponse(200, { saved: true, project: projectState });
        }
        if (url.endsWith("/v1/projects/proj_1/icon") && method === "DELETE") {
          deleteCount += 1;
          projectState = {
            ...projectState,
            icon_source: null,
            icon_updated_at: "2026-12-22T03:00:00.000Z",
            icon_url: null
          };
          return jsonResponse(200, { project: projectState });
        }
        if (url.endsWith("/v1/projects/proj_1") && method === "PATCH") {
          const rawBody = typeof init?.body === "string" ? init.body : "{}";
          const parsed = JSON.parse(rawBody) as Record<string, unknown>;
          patchPayloads.push(parsed);
          projectState = {
            ...projectState,
            website_url:
              "website_url" in parsed
                ? ((parsed["website_url"] as string | null) ?? null)
                : (projectState.website_url ?? null)
          };
          return jsonResponse(200, { project: projectState });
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

    render(<App initialEntries={["/projects/proj_1/settings"]} />);

    await user.click(await screen.findByRole("button", { name: /edit project/i }));
    const dialog = await screen.findByRole("dialog", { name: /edit project details/i });

    // 1) Upload custom logo
    const fileInput = within(dialog).getByLabelText(/project logo file/i);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "logo.png", {
      type: "image/png"
    });
    await user.upload(fileInput, pngFile);

    await waitFor(() => {
      expect(uploadCount).toBe(1);
    });
    expect(within(dialog).getByRole("button", { name: /change logo/i })).toBeInTheDocument();
    // Live-synced into sidebar project switcher trigger (Radix sets aria-hidden on background while modal is open)
    expect(
      document.querySelector('[data-slot="project-switcher-trigger"] img')?.getAttribute("src")
    ).toContain("/v1/projects/proj_1/icon?v=1001");

    // 2) Fetch from site
    await user.click(within(dialog).getByRole("button", { name: /fetch from site/i }));
    await waitFor(() => {
      expect(refreshCount).toBe(1);
    });
    expect(
      document.querySelector('[data-slot="project-switcher-trigger"] img')?.getAttribute("src")
    ).toContain("/v1/projects/proj_1/icon?v=1002");

    // 3) Remove logo
    await user.click(within(dialog).getByRole("button", { name: /^remove$/i }));
    await waitFor(() => {
      expect(deleteCount).toBe(1);
    });
    expect(document.querySelector('[data-slot="project-switcher-trigger"] img')).toBeNull();

    // 4) Clear Website URL and save partial PATCH
    const websiteInput = within(dialog).getByLabelText(/website url/i);
    await user.clear(websiteInput);
    await user.click(within(dialog).getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(patchPayloads).toEqual([{ website_url: null }]);
    });
  });
});
