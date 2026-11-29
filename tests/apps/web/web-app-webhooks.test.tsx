// @vitest-environment jsdom

import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import {
  createProject,
  createSession,
  createWebhook,
  createWebhookDelivery,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

afterEach(() => {
  window.localStorage.clear();
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

function mockReads(
  webhooks: () => Response | Promise<Response>,
  deliveries: (url: string) => Response | Promise<Response>
) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.endsWith("/v1/auth/session")) return jsonResponse(200, { session: createSession() });
      if (url.endsWith("/v1/projects"))
        return jsonResponse(200, { projects: [createProject({ organization_plan: "team" })] });
      if (url.includes("/v1/webhooks?")) return webhooks();
      if (/\/v1\/webhooks\/[^/]+\/deliveries\?/.test(url)) return deliveries(url);
      return jsonResponse(200, {
        services: [],
        activations: [],
        channels: [],
        alerts: [],
        rules: [],
        destinations: [],
        checks: []
      });
    })
  );
}

describe("webhook loading and recovery", () => {
  it("paginates endpoints using the shared footer and reads history only for the visible page", async () => {
    const user = userEvent.setup();
    const endpoints = Array.from({ length: 21 }, (_, index) =>
      createWebhook({ webhook_id: `wh_${index}`, url: `https://hooks.example.test/${index}` })
    );
    const deliveries = vi.fn(() => jsonResponse(200, { deliveries: [] }));
    mockReads(() => jsonResponse(200, { webhooks: endpoints }), deliveries);
    render(<App initialEntries={["/projects/proj_123/webhooks"]} />);

    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    const rowsPerPage = screen.getByRole("combobox", { name: "Webhook endpoints rows per page" });
    expect(rowsPerPage).toBeVisible();
    expect(rowsPerPage.closest('[data-slot="card-footer"]')).toHaveClass("mt-auto");
    expect(screen.queryByText(endpoints[20]!.url)).toBeNull();
    await screen.findByText("No delivery attempts yet");
    expect(deliveries).toHaveBeenCalledTimes(20);
    await user.click(screen.getByRole("button", { name: /next/i }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByText(endpoints[20]!.url)).toBeVisible();
    await waitFor(() => expect(deliveries).toHaveBeenCalledTimes(21));
  });

  it("shows a retryable endpoint error instead of leaving skeletons after a failed read", async () => {
    let failing = true;
    mockReads(
      () =>
        failing ? jsonResponse(503, { error: "unavailable" }) : jsonResponse(200, { webhooks: [] }),
      () => jsonResponse(200, { deliveries: [] })
    );
    const user = userEvent.setup();
    const view = render(<App initialEntries={["/projects/proj_123/webhooks"]} />);
    expect(await screen.findByText("Could not load webhook endpoints")).toBeInTheDocument();
    expect(view.container.querySelector('[data-slot="skeleton"]')).toBeNull();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Retry webhook endpoints" }));
    expect(await screen.findByText("No webhook endpoints yet")).toBeInTheDocument();
    expect(screen.getByText("No delivery attempts yet")).toBeInTheDocument();
    expect(screen.queryByLabelText("Endpoint limit")).toBeNull();
    expect(screen.queryByLabelText("Delivery limit per endpoint")).toBeNull();
    expect(screen.queryByLabelText("Test event")).toBeNull();
  });

  it("keeps endpoint configuration visible when delivery history fails and retries that read", async () => {
    let failing = true;
    mockReads(
      () => jsonResponse(200, { webhooks: [createWebhook()] }),
      () =>
        failing
          ? jsonResponse(503, { error: "unavailable" })
          : jsonResponse(200, { deliveries: [createWebhookDelivery()] })
    );
    const user = userEvent.setup();
    render(<App initialEntries={["/projects/proj_123/webhooks"]} />);
    expect(await screen.findByText("Could not load webhook deliveries")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Actions for webhook / })).toBeInTheDocument();
    expect(screen.queryByText("No delivery attempts yet")).toBeNull();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Retry webhook deliveries" }));
    expect(await screen.findByText("delivered")).toBeInTheDocument();
    expect(screen.queryByText("Could not load webhook deliveries")).toBeNull();
  });

  it("does not show an empty delivery history while its read is still pending", async () => {
    let resolveDelivery!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveDelivery = resolve;
    });
    mockReads(
      () => jsonResponse(200, { webhooks: [createWebhook()] }),
      () => pending
    );
    const view = render(<App initialEntries={["/projects/proj_123/webhooks"]} />);
    expect(
      await screen.findByRole("button", { name: /^Actions for webhook / })
    ).toBeInTheDocument();
    expect(screen.queryByText("No delivery attempts yet")).toBeNull();
    view.unmount();
    resolveDelivery(jsonResponse(200, { deliveries: [createWebhookDelivery()] }));
    await waitFor(() => expect(screen.queryByText("delivered")).toBeNull());
  });

  it("retains successful delivery history when another endpoint history fails", async () => {
    mockReads(
      () =>
        jsonResponse(200, {
          webhooks: [createWebhook(), createWebhook({ webhook_id: "wh_other" })]
        }),
      (url) =>
        url.includes("wh_other")
          ? jsonResponse(503, { error: "unavailable" })
          : jsonResponse(200, { deliveries: [createWebhookDelivery()] })
    );
    render(<App initialEntries={["/projects/proj_123/webhooks"]} />);
    expect(await screen.findByText("Could not load webhook deliveries")).toBeInTheDocument();
    expect(screen.getByText("delivered")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Actions for webhook / })).toHaveLength(2);
    expect(screen.queryByText("No delivery attempts yet")).toBeNull();
  });
});
