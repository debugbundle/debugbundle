// @vitest-environment jsdom
import { investigationFixture } from "../../helpers/security-finding.js";
import { randomUUID } from "node:crypto";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, it, expect, vi } from "vitest";
import { MemoryRouter } from "../../../node_modules/.pnpm/node_modules/react-router-dom/dist/index.js";
import { ApiRequestError } from "../../../apps/web/src/lib/api-client.js";
import {
  securityAccessLost,
  securityErrorMessage
} from "../../../apps/web/src/lib/api-security.js";
import { SecurityCard as SecurityContent } from "../../../apps/web/src/components/system/security-card.js";

function renderSecurityCard(
  options: {
    canTriageSecurity?: boolean;
    canManageSecuritySources?: boolean;
  } = {}
) {
  return render(
    <MemoryRouter initialEntries={["/projects/p/security"]}>
      <SecurityContent
        projectId="p"
        environment="production"
        projectPath="/projects/p"
        canTriageSecurity={options.canTriageSecurity ?? true}
        canManageSecuritySources={options.canManageSecuritySources ?? true}
      />
    </MemoryRouter>
  );
}

function createFetchMock(
  securityResponses: Response[],
  services: Array<{ service_id: string; name: string; environment: string }> = [
    { service_id: randomUUID(), name: "api", environment: "production" }
  ]
) {
  const securityBodies: Record<string, unknown>[] = [];
  const fetchMock = vi
    .fn()
    .mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/services")) {
        return Promise.resolve(Response.json({ services }));
      }
      const rawBody = init?.body;
      if (typeof rawBody === "string") {
        securityBodies.push(JSON.parse(rawBody) as Record<string, unknown>);
      }
      return Promise.resolve(securityResponses.shift() ?? Response.json({}));
    });
  return { fetchMock, securityBodies };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("renders empty state, retries on error, and displays coverage and alerts links without security checkboxes", async () => {
  const { fetchMock, securityBodies } = createFetchMock([
    Response.json({ error: "unavailable" }, { status: 503 }),
    Response.json({
      sources: [],
      findings: [],
      total_count: 0,
      more: false,
      request_coverage: {
        preset: "balanced",
        statuses: {
          "401": "inactive",
          "403": "selected_routes",
          "404": "inactive",
          "429": "general"
        },
        rules_present: true
      }
    })
  ]);
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  renderSecurityCard();

  expect(await screen.findByText(/temporarily unavailable/i)).toBeTruthy();
  await user.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText(/No security findings need attention/)).toBeTruthy();
  expect(screen.getByText(/HTTP 429: general/)).toBeTruthy();
  expect(screen.getByText(/HTTP 403: selected routes/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /project alert rules/i })).toHaveAttribute(
    "href",
    "/projects/p/alerts"
  );
  expect(screen.getByRole("link", { name: /adjust capture policy/i })).toHaveAttribute(
    "href",
    "/projects/p/settings"
  );
  expect(securityBodies).toHaveLength(2);
});

it("supports bulk resolution for members and hides admin source controls for non-admins", async () => {
  const item = investigationFixture();
  const { fetchMock, securityBodies } = createFetchMock([
    Response.json({ sources: [], findings: [item], total_count: 1, more: false }),
    Response.json({ ok: true, updated: 1 }),
    Response.json({ sources: [], findings: [], total_count: 0, more: false })
  ]);
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();

  renderSecurityCard({ canTriageSecurity: true, canManageSecuritySources: false });
  expect(await screen.findByText("Unauthorized requests (401)")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add server source" })).toBeNull();

  await user.click(screen.getByRole("checkbox", { name: /Select Unauthorized requests/i }));
  await user.click(screen.getByRole("button", { name: "Mark selected resolved" }));

  expect(securityBodies[1]).toEqual({
    op: "resolve_many",
    ids: [item.id]
  });
});

it("lets verified admins create a server source via project scope dropdowns, reveal its one-time token, and pause/resume a source", async () => {
  const sourceId = randomUUID();
  const secret = "dbundle_sec_" + "1".repeat(64);
  const activeSource = {
    id: sourceId,
    service: "billing-api",
    environment: "production",
    enabled: true,
    automatic: true,
    revoked: false,
    limited: false,
    received: 12,
    unknown_refs: 0,
    last_received_at: new Date().toISOString()
  };
  const { fetchMock, securityBodies } = createFetchMock(
    [
      Response.json({ sources: [], findings: [], total_count: 0, more: false }),
      Response.json({ id: randomUUID(), secret }),
      Response.json({ sources: [activeSource], findings: [], total_count: 0, more: false }),
      Response.json({ ok: true }),
      Response.json({
        sources: [{ ...activeSource, enabled: false }],
        findings: [],
        total_count: 0,
        more: false
      })
    ],
    [
      { service_id: randomUUID(), name: "billing-api", environment: "production" },
      { service_id: randomUUID(), name: "worker", environment: "staging" }
    ]
  );
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();

  renderSecurityCard({ canTriageSecurity: true, canManageSecuritySources: true });
  await user.click(await screen.findByRole("button", { name: "Add server source" }));
  expect(screen.getByRole("combobox", { name: "Service" })).toHaveTextContent("billing-api");
  expect(screen.getByRole("combobox", { name: "Environment" })).toHaveTextContent("production");
  await user.click(screen.getByRole("button", { name: "Create source" }));

  expect(securityBodies[1]).toEqual({
    op: "create",
    service: "billing-api",
    environment: "production"
  });
  expect(await screen.findByText(secret)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Hide token" }));
  expect(screen.queryByText(secret)).toBeNull();

  await user.click(await screen.findByRole("button", { name: "Pause" }));
  expect(securityBodies[3]).toEqual({
    op: "configure",
    id: sourceId,
    enabled: false
  });
  expect(await screen.findByRole("button", { name: "Resume" })).toBeTruthy();
});

it("validates preview paths, recovers from rate limits and describes configured destinations", async () => {
  const none = {
    email: "unconfigured",
    slack: "unconfigured",
    discord: "unconfigured",
    webhook: "unconfigured"
  };
  const { fetchMock, securityBodies } = createFetchMock([
    Response.json({ sources: [], findings: [], total_count: 0, more: false }),
    Response.json({ error: "limited" }, { status: 429 }),
    Response.json({
      state: "threshold",
      eligible: true,
      count: 10,
      window_seconds: 300,
      group_by: "route",
      incident_status: "resolved",
      rule_id: null,
      action: null,
      preview_id: "preview",
      coverage: {
        complete: true,
        new_incident: { ...none, email: "configured" },
        incident_regressed: none
      }
    })
  ]);
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  renderSecurityCard({ canManageSecuritySources: false });
  await user.click(await screen.findByRole("button", { name: "Check route coverage" }));
  const path = screen.getByLabelText("Route path");
  const check = screen.getByRole("button", { name: "Check coverage" });
  await user.clear(path);
  await user.type(path, "relative");
  await user.click(check);
  expect(await screen.findByText(/absolute path/)).toBeInTheDocument();
  expect(securityBodies).toHaveLength(1);
  await user.clear(path);
  await user.type(path, "/wp-login.php");
  await user.click(check);
  expect(await screen.findByText(/Too many requests. Wait a moment/)).toBeInTheDocument();
  await user.click(check);
  expect(await screen.findByText(/10 events in 300s grouped by route/)).toBeInTheDocument();
  expect(screen.getByText(/next qualifying match can reopen it/)).toBeInTheDocument();
  expect(screen.getByText("New incident alerts: email (configured)")).toBeInTheDocument();
  expect(screen.getByText("Regression alerts: no matching destination")).toBeInTheDocument();
  expect(securityBodies.slice(1)).toEqual(
    Array(2).fill({
      op: "preview",
      scope: {
        service: "api",
        environment: "production",
        method: "POST",
        status: 401,
        path: "/wp-login.php"
      }
    })
  );
});

it("rotates the server token once and only revokes the source after confirmation", async () => {
  const source = {
    id: randomUUID(),
    service: "api",
    environment: "production",
    enabled: true,
    automatic: false,
    revoked: false,
    limited: false,
    received: 2,
    unknown_refs: 0,
    last_received_at: null
  };
  const overview = { sources: [source], findings: [], total_count: 0, more: false };
  const secret = "dbundle_sec_" + "2".repeat(64);
  const { fetchMock, securityBodies } = createFetchMock([
    Response.json(overview),
    Response.json({ id: source.id, secret }),
    Response.json(overview),
    Response.json({ ok: true }),
    Response.json({ ...overview, sources: [{ ...source, enabled: false, revoked: true }] })
  ]);
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  renderSecurityCard();
  const heading = await screen.findByText("Monitoring and sources");
  if (!screen.queryByRole("button", { name: "Rotate" })) await user.click(heading);
  await user.click(await screen.findByRole("button", { name: "Rotate" }));
  expect(await screen.findByText(secret)).toBeInTheDocument();
  expect(securityBodies[1]).toEqual({ op: "rotate", id: source.id });
  await user.click(screen.getByRole("button", { name: "Hide token" }));
  await user.click(await screen.findByRole("button", { name: "Revoke api (production)" }));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(securityBodies).toHaveLength(3);
  await user.click(screen.getByRole("button", { name: "Revoke api (production)" }));
  await user.click(screen.getByRole("button", { name: "Revoke api (production)" }));
  await waitFor(() => expect(securityBodies[3]).toEqual({ op: "revoke", id: source.id }));
  expect((await screen.findAllByText("Revoked")).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: "Rotate" })).toBeNull();
  expect(screen.queryByText(secret)).toBeNull();
});

it.each([
  [400, "invalid_snooze_until", "valid future date"],
  [400, "bad_input", "Check your input"],
  [401, "unauthorized", "Sign in again"],
  [403, "verified_security_admin_required", "verified project owner"],
  [403, "canonical_project_required", "active canonical project"],
  [403, "forbidden", "project role"],
  [404, "finding_not_found", "older than 30 days"],
  [404, "missing_route", "unavailable in this installation"],
  [409, "conflict", "active source limits"],
  [429, "limited", "Too many requests"],
  [501, "unimplemented", "unavailable in this installation"],
  [503, "outage", "temporarily unavailable"],
  [500, "internal_failure", "Could not complete"]
] as const)("maps %s %s to actionable security feedback", (status, code, message) => {
  const error = new ApiRequestError(code, status);
  expect(securityErrorMessage(error)).toContain(message);
  expect(securityAccessLost(error)).toBe(status === 401);
});

it("clears access on invalid sessions and hides unexpected transport details", () => {
  const expired = new Error("invalid_session");
  expect(securityAccessLost(expired)).toBe(true);
  expect(securityErrorMessage(expired)).toContain("Sign in again");
  expect(securityErrorMessage(new Error("private response"))).not.toContain("private response");
});
