// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, it, expect, vi } from "vitest";
import {
  pendingGithubFinding,
  projectLoginPath
} from "../../../apps/web/src/lib/security-finding-link.js";
import { App } from "../../../apps/web/src/app.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.js";
import { createProject, createSession, jsonResponse, requestUrl } from "./web-test-helpers.js";
import { investigationFixture } from "../../helpers/security-finding.js";

afterEach(() => {
  cleanup();
  sessionStorage.removeItem(authReturnKey);
  resetBrowserSessionClientState();
  vi.unstubAllGlobals();
});

const finding = investigationFixture();
const projectId = "00000000-0000-4000-8000-000000000003";
const authReturnKey = "debugbundle.auth.security_finding";

function signedOutLink(path: string) {
  const calls: unknown[] = [];
  let signedIn = false;
  vi.stubGlobal(
    "fetch",
    vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(request);
      if (url.endsWith("/v1/auth/request-code")) return jsonResponse(200, { success: true });
      if (url.endsWith("/v1/auth/verify-code")) signedIn = true;
      if (url.endsWith("/v1/auth/session") || url.endsWith("/v1/auth/verify-code"))
        return signedIn
          ? jsonResponse(200, { session: createSession() })
          : jsonResponse(401, { error: "invalid_session" });
      if (url.endsWith("/v1/projects"))
        return jsonResponse(200, { projects: [createProject({ project_id: projectId })] });
      if (
        url.endsWith("/v1/projects/" + projectId + "/security") &&
        typeof init?.body === "string"
      ) {
        const op = JSON.parse(init.body) as { op: string };
        calls.push(op);
        return jsonResponse(
          200,
          op.op === "detail"
            ? finding
            : { findings: [finding], sources: [], total_count: 1, more: false }
        );
      }
      return jsonResponse(404, { error: "not_found" });
    })
  );
  render(<App initialEntries={["/projects/" + projectId + path]} />);
  return {
    calls,
    signIn: () => {
      signedIn = true;
    }
  };
}

it.each(["/security/", "/security?finding=", "/alerts?security="])(
  "restores a signed-out finding link after email sign-in (%s)",
  async (path) => {
    const user = userEvent.setup();
    const suffix = path === "/security/" ? finding.id : finding.id + "&other=discarded";
    const { calls } = signedOutLink(path + suffix);
    await user.type(await screen.findByLabelText(/email address/i), "demo@example.test");
    expect(calls).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^send code$/i }));
    await user.type(await screen.findByLabelText(/six-digit code/i), "123456");
    await user.click(screen.getByRole("button", { name: /^verify code$/i }));
    expect(await screen.findByText(/14 reported HTTP 401/)).toBeInTheDocument();
    expect(calls).toContainEqual({ op: "detail", id: finding.id });
  }
);

it("keeps a finding link local across a simulated GitHub callback and clears the return path", async () => {
  const { calls, signIn } = signedOutLink("/security/" + finding.id);
  const github = await screen.findByRole("link", { name: /continue with github/i });
  expect(github.getAttribute("href")).not.toContain(finding.id);
  github.addEventListener("click", (event) => event.preventDefault());
  await userEvent.setup().click(github);
  expect(sessionStorage.getItem(authReturnKey)).toContain(finding.id);
  cleanup();
  resetBrowserSessionClientState();
  signIn();
  render(<App initialEntries={["/auth/github/callback"]} />);
  expect(await screen.findByText(/14 reported HTTP 401/)).toBeInTheDocument();
  expect(sessionStorage.getItem(authReturnKey)).toBeNull();
  expect(calls).toContainEqual({ op: "detail", id: finding.id });
});

it("limits sign-in returns to valid, unexpired project finding IDs", () => {
  const query = "?finding=" + finding.id;
  expect(projectLoginPath({ pathname: "/projects/other/security", search: query })).toBe("/login");
  expect(projectLoginPath({ pathname: "/projects/" + projectId + "/alerts", search: query })).toBe(
    "/login"
  );
  expect(
    projectLoginPath({ pathname: "/projects/" + projectId + "/security", search: "?finding=bad" })
  ).toBe("/login");
  expect(
    projectLoginPath({ pathname: "/projects/" + projectId + "/security/" + finding.id, search: "" })
  ).toBe(
    "/login?next=" + encodeURIComponent("/projects/" + projectId + "/security/" + finding.id)
  );
  for (const stored of [
    "invalid",
    JSON.stringify({ project: projectId, finding: finding.id, expires: Date.now() - 1 }),
    JSON.stringify({ project: "/other", finding: finding.id, expires: Date.now() + 10000 })
  ]) {
    sessionStorage.setItem(authReturnKey, stored);
    expect(pendingGithubFinding()).toBeNull();
  }
});

function mount(
  path: string,
  role: "viewer" | "owner" | "member" | "admin" = "owner",
  verified = true,
  summary: { open_count: number; high_or_critical_open_count: number; total_count: number } | null = {
    open_count: 6,
    high_or_critical_open_count: 2,
    total_count: 10
  }
) {
  const calls: unknown[] = [];
  const source = {
    id: finding.source_id,
    automatic: true,
    enabled: true,
    limited: false,
    service: "api",
    environment: "production",
    revoked: false,
    received: 14,
    unknown_refs: 0,
    last_received_at: null
  };
  vi.stubGlobal(
    "fetch",
    vi.fn((request: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(request);
      if (url.endsWith("/v1/auth/session"))
        return jsonResponse(200, {
          session: createSession(verified ? {} : { email_verified_at: null })
        });
      if (url.endsWith("/v1/projects"))
        return jsonResponse(200, { projects: [createProject({ effective_role: role })] });
      if (url.endsWith("/v1/projects/proj_123/security")) {
        if (typeof init?.body !== "string") throw new Error("Missing security request body");
        const op = JSON.parse(init.body) as { op: string };
        calls.push(op);
        if (op.op === "summary")
          return summary === null
            ? jsonResponse(503, { error: "security_unavailable" })
            : jsonResponse(200, summary);
        if (op.op === "detail") return jsonResponse(200, finding);
        if (op.op === "sources") return jsonResponse(200, { sources: [{ ...source }] });
        if (op.op === "resolve" || op.op === "reopen" || op.op === "expect" || op.op === "snooze")
          return jsonResponse(200, { ok: true, updated: 1 });
        return jsonResponse(200, {
          sources: [source],
          total_count: 1,
          more: false,
          findings: [finding]
        });
      }
      if (url.endsWith("/alerts")) return jsonResponse(200, { alerts: [] });
      return jsonResponse(404, { error: "not_found" });
    })
  );
  render(<App initialEntries={["/projects/proj_123" + path]} />);
  return calls;
}

it("shows Overview security summary to members, opens dedicated detail route, and removes standalone Security email card from Alerts", async () => {
  const user = userEvent.setup();
  const calls = mount("", "member");
  expect(await screen.findByText(/6 open findings needing attention/)).toBeInTheDocument();
  expect(screen.getByText(/2 high\/critical/)).toBeInTheDocument();
  expect(calls).toEqual([{ op: "summary" }]);

  await user.click(screen.getByRole("link", { name: "View security" }));
  expect(await screen.findByText("Unauthorized requests (401)")).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Security" })).toHaveAttribute("aria-selected", "true");

  await user.click(screen.getByRole("link", { name: /Open Unauthorized requests/i }));
  expect(await screen.findByText(/14 reported HTTP 401/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark resolved" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Snooze 7 days" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark expected" })).toBeInTheDocument();

  await user.click(screen.getByRole("tab", { name: "Alerts" }));
  expect(await screen.findByText("Alert rules")).toBeInTheDocument();
  expect(screen.queryByText("Security email")).toBeNull();
});

it("allows viewers to inspect security findings read-only without triage or admin actions", async () => {
  mount("/security/" + finding.id, "viewer");
  expect(await screen.findByText(/14 reported HTTP 401/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Mark resolved" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Mark expected" })).toBeNull();
});

it.each(["/alerts?security=", "/security?finding="])(
  "redirects legacy %s links directly to the dedicated security detail route",
  async (path) => {
    const calls = mount(path + finding.id, "admin");
    expect(await screen.findByText(/14 reported HTTP 401/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Security" })).toHaveAttribute("aria-selected", "true");
    expect(calls).toContainEqual({ op: "detail", id: finding.id });
  }
);
