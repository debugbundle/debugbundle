// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../../../apps/web/src/app.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import { createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";

const base = "/v1/operator/availability-maintenance";
const id = "11111111-1111-4111-8111-111111111111";
const tokenId = "22222222-2222-4222-8222-222222222222";
const proof = "p".repeat(43);
const hour = 3600_000;

function showMaintenance(
  fetchMaintenance: (request: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): void {
  vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(request);
    if (url.includes(base)) return fetchMaintenance(request, init);
    if (url.endsWith("/auth/session")) return jsonResponse(200, { session: createSession() });
    if (url.includes("/projects")) return jsonResponse(200, { projects: [] });
    return jsonResponse(404, { error: "not_found" });
  });
  render(<App initialEntries={["/operator/availability-maintenance"]} />);
}

afterEach(() => {
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

it("uses the signed-in operator hints without extra access reads", async () => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (request: RequestInfo | URL) => {
    const url = requestUrl(request);
    requests.push(url);
    if (url.endsWith("/auth/session"))
      return jsonResponse(200, {
        session: { ...createSession(), internal_access: { maintenance: "ready" } }
      });
    if (url.endsWith(base)) return jsonResponse(200, { windows: [] });
    return jsonResponse(404, { error: "not_found" });
  });
  render(<App initialEntries={["/internal/maintenance"]} />);
  expect(await screen.findByRole("link", { name: "Internal" })).toBeInTheDocument();
  expect(await screen.findByText("No maintenance windows.")).toBeInTheDocument();
  expect(requests.some((url) => url.endsWith("/access-status"))).toBe(false);
});

it("prompts for verified email before loading private windows", async () => {
  const fetchFixture = vi
    .fn()
    .mockResolvedValue(jsonResponse(200, { status: "email_auth_required" }));
  showMaintenance(fetchFixture);
  expect(await screen.findByText("Continue with email")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Send code" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Internal" })).toHaveAttribute("href", "/internal");
  expect(screen.queryByRole("tab", { name: "Internal Analytics" })).toBeNull();
  expect(fetchFixture).toHaveBeenCalledTimes(1);
});

it("retries the operator read and keeps a rejected schedule draft until the correction succeeds", async () => {
  const user = userEvent.setup();
  const now = Date.now();
  const timestamp = (offset: number): string => new Date(now + offset).toISOString();
  const active = {
    id,
    starts_at: timestamp(-1000),
    expires_at: timestamp(hour),
    ended_at: null,
    reason: "Active window",
    created_by_user_id: id,
    ended_by_user_id: null,
    created_at: timestamp(-1000)
  };
  let firstRead = true;
  let starts = 0;
  let ended = false;
  const fetchFixture = vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(request);
    if (url.endsWith(`${base}/access-status`)) {
      if (firstRead) {
        firstRead = false;
        return jsonResponse(503, { error: "temporary" });
      }
      return jsonResponse(200, { status: "ready" });
    }
    if (url.endsWith(`${base}/${id}/end`)) {
      ended = true;
      return jsonResponse(200, {
        window: { ...active, ended_at: timestamp(0), ended_by_user_id: id }
      });
    }
    if (url.endsWith(base) && init?.method === "POST") {
      starts++;
      return starts === 1
        ? jsonResponse(409, { error: "window_overlap" })
        : jsonResponse(201, { window: active });
    }
    if (url.endsWith(base))
      return jsonResponse(200, {
        windows: [{ ...active, ...(ended ? { ended_at: timestamp(0), ended_by_user_id: id } : {}) }]
      });
    throw new Error("unexpected maintenance request");
  });
  showMaintenance(fetchFixture);
  await user.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText("Active window")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Start time (optional)"), {
    target: { value: "2026-11-28T10:00" }
  });
  fireEvent.change(screen.getByLabelText("Expiry time"), { target: { value: "2026-11-28T11:00" } });
  await user.type(screen.getByLabelText("Reason"), "Monitoring maintenance");
  await user.click(screen.getByRole("button", { name: "Schedule maintenance" }));
  expect(await screen.findByText("The interval overlaps an existing window.")).toBeInTheDocument();
  expect(screen.getByLabelText("Reason")).toHaveValue("Monitoring maintenance");
  await user.click(screen.getByRole("button", { name: "Schedule maintenance" }));
  expect(await screen.findByText("Maintenance window saved.")).toBeInTheDocument();
  expect(screen.getByLabelText("Reason")).toHaveValue("");
  await user.click(await screen.findByRole("button", { name: "End maintenance" }));
  expect(await screen.findByText("Maintenance ended.")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("button", { name: "End maintenance" })).toBeNull());
});

it("issues a proof for the selected actions and clears it when revocation returns an empty response", async () => {
  const user = userEvent.setup();
  const fetchFixture = vi.fn(async (request: RequestInfo | URL) => {
    const url = requestUrl(request);
    if (url.endsWith(`${base}/access-status`)) return jsonResponse(200, { status: "ready" });
    if (url.endsWith(`${base}/delegations`))
      return jsonResponse(201, { proof, expires_at: new Date(Date.now() + 900_000).toISOString() });
    if (url.endsWith(`${base}/delegations/revoke`)) return new Response(null, { status: 204 });
    if (url.endsWith(base)) return jsonResponse(200, { windows: [] });
    throw new Error("unexpected maintenance request");
  });
  showMaintenance(fetchFixture);
  await user.type(await screen.findByLabelText("Member token ID"), tokenId);
  await user.click(screen.getByLabelText("Start or end maintenance"));
  await user.click(screen.getByRole("button", { name: "Issue temporary access" }));
  expect(await screen.findByLabelText("Temporary proof")).toHaveValue(proof);
  await user.click(screen.getByRole("button", { name: "Revoke access" }));
  await waitFor(() => expect(screen.queryByLabelText("Temporary proof")).toBeNull());
  expect(screen.queryByText("The requested access change failed.")).toBeNull();
});
