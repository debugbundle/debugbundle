// @vitest-environment jsdom

import { openRowMenu, selectRowAction } from "./web-table-menu-helpers.js";
import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../../../apps/web/src/app.tsx";
import { createDevMockApi } from "../../../scripts/dev-mock/api.js";
import { resetBrowserSessionClientState } from "../../../apps/web/src/lib/api.ts";
import {
  createProject,
  createProjectInvite,
  createProjectMember,
  createSession,
  jsonResponse,
  requestUrl
} from "./web-test-helpers.js";

afterEach(async () => {
  resetBrowserSessionClientState();
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
});

if (typeof HTMLElement !== "undefined" && HTMLElement.prototype.hasPointerCapture === undefined) {
  HTMLElement.prototype.hasPointerCapture = () => false;
}

if (typeof HTMLElement !== "undefined" && HTMLElement.prototype.setPointerCapture === undefined) {
  HTMLElement.prototype.setPointerCapture = () => {};
}

if (
  typeof HTMLElement !== "undefined" &&
  HTMLElement.prototype.releasePointerCapture === undefined
) {
  HTMLElement.prototype.releasePointerCapture = () => {};
}

describe("web app — project sharing", () => {
  const pendingInvite = createProjectInvite();
  const renewedInvite = createProjectInvite({ expires_at: "2026-11-27T12:00:00.000Z" });

  it.each([
    { status: 200, body: { invite: renewedInvite }, message: "Invitation resent.", row: "renewed" },
    {
      status: 503,
      body: { invite: renewedInvite, error: "project_invite_delivery_rejected" },
      message: "The email provider rejected the new invitation. You can resend in one minute.",
      row: "renewed"
    },
    {
      status: 503,
      body: { invite: renewedInvite, error: "project_invite_delivery_unconfirmed" },
      message: "Delivery of the new link could not be confirmed. You can resend in one minute.",
      row: "renewed"
    },
    {
      status: 429,
      body: { error: "project_invite_resend_cooldown" },
      message: "You can resend this invitation in 23 seconds.",
      row: "pending"
    },
    {
      status: 404,
      body: { error: "invite_not_found" },
      message: "This invitation is no longer pending.",
      row: "removed"
    },
    {
      status: 503,
      body: { error: "project_invite_delivery_unavailable" },
      message: "Could not resend the invitation.",
      row: "pending"
    }
  ])(
    "reflects resend outcome $status/$row with the invitation state",
    async ({ status, body, message, row }) => {
      const user = userEvent.setup();
      const project = createProject({
        project_id: pendingInvite.project_id,
        organization_plan: "team",
        effective_role: "owner"
      });
      const resendPath = `/v1/projects/${project.project_id}/invites/${pendingInvite.invite_id}/resend`;
      const response = jsonResponse(status, body);
      if (status === 429) response.headers.set("Retry-After", "23");
      let finishResend!: (value: Response) => void;
      const resend = new Promise<Response>((resolve) => {
        finishResend = resolve;
      });
      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith("/v1/auth/session"))
          return jsonResponse(200, { session: createSession({ organization_plan: "team" }) });
        if (url.endsWith("/v1/projects")) return jsonResponse(200, { projects: [project] });
        if (url.endsWith(`/v1/projects/${project.project_id}/members`))
          return jsonResponse(200, { members: [createProjectMember()] });
        if (url.endsWith(`/v1/projects/${project.project_id}/invites`))
          return jsonResponse(200, { invites: [pendingInvite] });
        if (url.endsWith(resendPath) && init?.method === "POST") return resend;
        return jsonResponse(404, { error: "not_found" });
      });
      vi.stubGlobal("fetch", fetchMock);
      render(<App initialEntries={[`/projects/${project.project_id}/members`]} />);

      const inviteRow = await screen.findByRole("row", { name: new RegExp(pendingInvite.email) });
      const emailCell = within(inviteRow).getAllByRole("cell")[0]!;
      expect(emailCell.querySelector('[data-slot="avatar"]')).toHaveAttribute("data-size", "sm");
      expect(
        within(emailCell).getByText(pendingInvite.email.slice(0, 2).toUpperCase())
      ).toBeVisible();
      const previousExpiry = within(inviteRow).getAllByRole("cell")[2]?.textContent;
      await selectRowAction(user, inviteRow, "Resend invitation");
      const pendingActions = within(await openRowMenu(user, inviteRow));
      expect(
        pendingActions.getByRole("menuitem", { name: "Resend invitation" }).querySelector("svg")
      ).toHaveClass("lucide-send");
      expect(pendingActions.getByRole("menuitem", { name: "Resend invitation" })).toHaveAttribute(
        "aria-disabled",
        "true"
      );
      expect(pendingActions.getByRole("menuitem", { name: "Cancel invite" })).toHaveAttribute(
        "aria-disabled",
        "true"
      );
      await user.keyboard("{Escape}");
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining(resendPath),
        expect.objectContaining({ method: "POST", credentials: "include" })
      );
      finishResend(response);

      expect(await screen.findByText(message)).toBeInTheDocument();
      if (row === "removed") {
        expect(screen.queryByText(pendingInvite.email)).not.toBeInTheDocument();
      } else {
        expect(
          within(await openRowMenu(user, inviteRow)).getByRole("menuitem", {
            name: "Resend invitation"
          })
        ).not.toHaveAttribute("aria-disabled");
        const expiry = within(inviteRow).getAllByRole("cell")[2]?.textContent;
        if (row === "renewed") expect(expiry).not.toBe(previousExpiry);
        else expect(expiry).toBe(previousExpiry);
      }
    }
  );

  it("saves Viewer access through the local preview and retains it when revisiting Members", async () => {
    const api = createDevMockApi();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const result = api.handle(
          init?.method ?? "GET",
          requestUrl(input),
          typeof init?.body === "string" ? JSON.parse(init.body) : undefined
        );
        return jsonResponse(result.status, result.body);
      })
    );
    const user = userEvent.setup();
    const path = "/projects/00000000-0000-4000-8000-000000000001/members";
    const view = render(<App initialEntries={[path]} />);
    const roleActions = within(await openRowMenu(user, "Actions for developer@example.test"));
    const viewer = roleActions.getByRole("menuitem", { name: "Set role to Viewer" });
    expect(viewer.querySelector("svg")).toHaveClass("lucide-eye");
    expect(
      roleActions.getByRole("menuitem", { name: "Set role to Admin" }).querySelector("svg")
    ).toHaveClass("lucide-shield");
    await user.click(viewer);
    await waitFor(() =>
      expect(
        within(screen.getByRole("row", { name: /developer@example.test/i })).getByText("Viewer")
      ).toBeInTheDocument()
    );
    expect(screen.queryByText("Could not update access.")).not.toBeInTheDocument();
    view.unmount();
    render(<App initialEntries={[path]} />);
    expect(
      within(await screen.findByRole("row", { name: /developer@example.test/i })).getByText(
        "Viewer"
      )
    ).toBeInTheDocument();
  });

  it("renders shared project icons in project tables and project breadcrumbs", async () => {
    const sharedProject = createProject({
      project_id: "proj_shared",
      name: "Shared App",
      slug: "shared-app",
      organization_plan: "team",
      relationship: "shared",
      sharing_state: "shared_with_you",
      effective_role: "member",
      owner_email: "owner@example.com"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: "team" })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [sharedProject]
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    const inventoryView = render(<App initialEntries={["/projects"]} />);

    expect(await screen.findByRole("heading", { name: /projects/i, level: 1 })).toBeInTheDocument();
    expect((await screen.findAllByText(/shared app/i)).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(document.querySelectorAll('[aria-label="Shared project"]')).toHaveLength(1);
    });

    inventoryView.unmount();

    render(<App initialEntries={["/projects/proj_shared"]} />);

    expect(await screen.findByText(/project details/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole("navigation", { name: "Project sections" })).getByRole("link", {
        name: /members/i
      })
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelectorAll('[aria-label="Shared project"]')).toHaveLength(1);
    });
  });

  it("renders shared-by-you project icons in project breadcrumbs for owners", async () => {
    const ownedSharedProject = createProject({
      project_id: "proj_owner_shared",
      name: "Owner Shared App",
      slug: "owner-shared-app",
      organization_plan: "team",
      relationship: "owned",
      sharing_state: "shared_by_you",
      effective_role: "owner",
      owner_email: "owner@example.com"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: "team" })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [ownedSharedProject]
        });
      }

      if (url.includes("/v1/incidents?") && url.includes("project_id=proj_owner_shared")) {
        return jsonResponse(200, {
          incidents: [],
          next_cursor: null
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_owner_shared/incidents"]} />);

    expect(await screen.findByText(/project incidents/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelector('[aria-label="Shared by you"]')).toBeInTheDocument();
    });
  });

  it("shows a paused access warning for preserved shared projects on a lower owner tier", async () => {
    const pausedSharedProject = createProject({
      project_id: "proj_paused",
      name: "Paused Shared App",
      slug: "paused-shared-app",
      organization_plan: "free",
      relationship: "shared",
      sharing_state: "shared_with_you",
      effective_role: "member",
      shared_access_suspended: true,
      owner_email: "owner@example.com"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: "team" })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [pausedSharedProject]
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_paused"]} />);

    expect(await screen.findByText(/shared access paused/i)).toBeInTheDocument();
    expect(
      screen.getByText(/owner@example.com's current plan no longer includes project sharing/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Project sections" })).not.toBeInTheDocument();
  });

  it("invites collaborators, updates roles, removes access, and cancels invites from the members tab", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_123",
      name: "Main App",
      organization_plan: "team",
      relationship: "owned",
      effective_role: "owner"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({ organization_plan: "team" })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [project]
        });
      }

      if (url.endsWith("/v1/projects/proj_123/members") && init?.method === undefined) {
        return jsonResponse(200, {
          members: [
            createProjectMember(),
            createProjectMember({
              user_id: "usr_456",
              email: "casey@example.com",
              role: "member",
              membership_type: "collaborator"
            })
          ]
        });
      }

      if (url.endsWith("/v1/projects/proj_123/invites") && init?.method === undefined) {
        return jsonResponse(200, {
          invites: [createProjectInvite()]
        });
      }

      if (url.endsWith("/v1/projects/proj_123/invite") && init?.method === "POST") {
        const body = JSON.parse(init.body as string) as { email: string; role: "admin" | "member" };
        return jsonResponse(201, {
          invite: createProjectInvite({ invite_id: "pinv_456", email: body.email, role: body.role })
        });
      }

      if (url.endsWith("/v1/projects/proj_123/members/usr_456") && init?.method === "PATCH") {
        const body = JSON.parse(init.body as string) as { role: "admin" | "member" };
        return jsonResponse(200, {
          member: createProjectMember({
            user_id: "usr_456",
            email: "casey@example.com",
            role: body.role,
            membership_type: "collaborator"
          })
        });
      }

      if (url.endsWith("/v1/projects/proj_123/members/usr_456") && init?.method === "DELETE") {
        return jsonResponse(200, { success: true });
      }

      if (url.endsWith("/v1/projects/proj_123/invites/pinv_123") && init?.method === "DELETE") {
        return jsonResponse(200, { success: true });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App initialEntries={["/projects/proj_123/members"]} />);

    expect(await screen.findByText(/casey@example.com/i)).toBeInTheDocument();

    const actionsBar = document.querySelector('[data-slot="site-header-actions"]') as HTMLElement;
    await user.click(within(actionsBar).getByRole("button", { name: /invite collaborator/i }));
    await user.type(screen.getByLabelText(/email address/i), "newbie@example.com");
    await user.click(screen.getByRole("button", { name: /send invite/i }));

    expect(await screen.findByText(/newbie@example.com/i)).toBeInTheDocument();

    await selectRowAction(user, "Actions for casey@example.com", "Set role to Admin");
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            requestUrl(input).endsWith("/v1/projects/proj_123/members/usr_456") &&
            init?.method === "PATCH"
        )
      ).toBe(true);
    });

    const pendingInviteRow = screen.getByText(/^pending@example\.com$/i).closest("tr");
    expect(pendingInviteRow).not.toBeNull();
    await selectRowAction(user, pendingInviteRow as HTMLTableRowElement, "Cancel invite");
    await user.click(await screen.findByRole("button", { name: /cancel invite/i }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            requestUrl(input).endsWith("/v1/projects/proj_123/invites/pinv_123") &&
            init?.method === "DELETE"
        )
      ).toBe(true);
    });

    const memberRow = screen.getByText(/^casey@example\.com$/i).closest("tr");
    expect(memberRow).not.toBeNull();
    await selectRowAction(user, memberRow as HTMLTableRowElement, "Remove access");
    await user.click(await screen.findByRole("button", { name: /remove access/i }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            requestUrl(input).endsWith("/v1/projects/proj_123/members/usr_456") &&
            init?.method === "DELETE"
        )
      ).toBe(true);
    });
  });

  it("shows the sharing upgrade notice on the members tab for free and solo projects", async () => {
    for (const plan of ["free", "solo"] as const) {
      const project = createProject({
        project_id: `proj_${plan}`,
        name: `${plan} project`,
        organization_plan: plan,
        relationship: "owned",
        effective_role: "owner"
      });
      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = requestUrl(input);

        if (url.endsWith("/v1/auth/session")) {
          return jsonResponse(200, {
            session: createSession({ organization_plan: plan })
          });
        }

        if (url.endsWith("/v1/projects") && init?.method === undefined) {
          return jsonResponse(200, {
            projects: [project]
          });
        }

        if (
          url.endsWith(`/v1/projects/${project.project_id}/members`) &&
          init?.method === undefined
        ) {
          return jsonResponse(200, {
            members: [createProjectMember()]
          });
        }

        if (
          url.endsWith(`/v1/projects/${project.project_id}/invites`) &&
          init?.method === undefined
        ) {
          return jsonResponse(200, {
            invites: []
          });
        }

        return jsonResponse(404, { error: "not_found" });
      });

      vi.stubGlobal("fetch", fetchMock);

      const view = render(<App initialEntries={[`/projects/${project.project_id}/members`]} />);

      expect(await screen.findByText(/upgrade to share this project/i)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /open billing/i })).toHaveAttribute(
        "href",
        "/billing"
      );
      expect(
        screen.queryByRole("button", { name: /invite collaborator/i })
      ).not.toBeInTheDocument();

      view.unmount();
      vi.unstubAllGlobals();
    }
  });

  it("lets shared collaborators review access and leave from their own row", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_shared",
      name: "Shared App",
      organization_plan: "team",
      relationship: "shared",
      sharing_state: "shared_with_you",
      effective_role: "member",
      owner_email: "owner@example.com"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, {
          session: createSession({
            user_id: "usr_member",
            email: "member@example.com",
            organization_plan: "team",
            role: "member"
          })
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [project]
        });
      }

      if (url.endsWith("/v1/projects/proj_shared/members") && init?.method === undefined) {
        return jsonResponse(200, {
          members: [
            createProjectMember({
              user_id: "usr_owner",
              email: "owner@example.com",
              role: "owner",
              membership_type: "owner"
            }),
            createProjectMember({
              user_id: "usr_member",
              email: "member@example.com",
              role: "member",
              membership_type: "collaborator"
            })
          ]
        });
      }

      if (url.endsWith("/v1/projects/proj_shared/membership") && init?.method === "DELETE") {
        return jsonResponse(200, {
          member: createProjectMember({
            user_id: "usr_member",
            email: "member@example.com",
            role: "member",
            membership_type: "collaborator"
          })
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    const view = render(<App initialEntries={["/projects/proj_shared/members"]} />);

    const ownerEmail = await screen.findByText(/^owner@example\.com$/i);
    expect(ownerEmail).toBeInTheDocument();
    const ownerRow = ownerEmail.closest("tr");
    expect(ownerRow).not.toBeNull();
    expect(screen.queryByRole("heading", { name: /pending invites/i })).not.toBeInTheDocument();
    expect(within(ownerRow as HTMLTableRowElement).queryByRole("button")).not.toBeInTheDocument();

    const memberRow =
      screen
        .getAllByText(/^member@example\.com$/i)
        .find((element) => element.closest("tr"))
        ?.closest("tr") ?? null;
    expect(memberRow).not.toBeNull();
    await selectRowAction(user, memberRow as HTMLTableRowElement, "Leave project");
    await user.click(await screen.findByRole("button", { name: /^leave project$/i }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([input, init]) =>
            requestUrl(input).endsWith("/v1/projects/proj_shared/membership") &&
            init?.method === "DELETE"
        )
      ).toBe(true);
    });

    expect(await screen.findByRole("heading", { name: /projects/i, level: 1 })).toBeInTheDocument();
    view.unmount();
  });

  it("returns email sign-in flows to the invite page and accepts the invite", async () => {
    const user = userEvent.setup();
    const project = createProject({
      project_id: "proj_123",
      name: "Shared App",
      slug: "shared-app",
      organization_plan: "team",
      relationship: "shared",
      sharing_state: "shared_with_you",
      effective_role: "member",
      owner_email: "owner@example.com"
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);

      if (url.endsWith("/v1/auth/session")) {
        return jsonResponse(200, { session: null });
      }

      if (url.endsWith("/v1/auth/request-code") && init?.method === "POST") {
        return jsonResponse(200, {});
      }

      if (url.endsWith("/v1/auth/verify-code") && init?.method === "POST") {
        return jsonResponse(200, {
          session: createSession({ email: "invited@example.com", organization_plan: "team" })
        });
      }

      if (url.endsWith("/v1/auth/project-invite/accept") && init?.method === "POST") {
        return jsonResponse(200, {
          membership: {
            project_id: "proj_123",
            user_id: "usr_123",
            role: "member",
            membership_type: "collaborator"
          }
        });
      }

      if (url.endsWith("/v1/projects") && init?.method === undefined) {
        return jsonResponse(200, {
          projects: [project]
        });
      }

      if (url.includes("/v1/projects/") && url.endsWith("/members") && init?.method === undefined) {
        return jsonResponse(200, {
          members: [
            createProjectMember({
              user_id: "usr_123",
              email: "invited@example.com",
              role: "member",
              membership_type: "collaborator"
            })
          ]
        });
      }

      return jsonResponse(404, { error: "not_found" });
    });

    vi.stubGlobal("fetch", fetchMock);

    const view = render(<App initialEntries={["/login?next=%2Finvite%3Ftoken%3Dtok_123"]} />);

    expect(await screen.findByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign up here/i })).toHaveAttribute(
      "href",
      "/signup?next=%2Finvite%3Ftoken%3Dtok_123"
    );

    await user.type(screen.getByLabelText(/email/i), "invited@example.com");
    await user.click(screen.getByRole("button", { name: /^send code$/i }));

    expect(await screen.findByLabelText(/six-digit code/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/six-digit code/i), "123456");
    await user.click(screen.getByRole("button", { name: /verify code/i }));

    expect(await screen.findByText(/ready to accept invite/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /accept invite/i }));

    expect(await screen.findByText(/shared with you/i)).toBeInTheDocument();
    expect(screen.getByText(/owner@example.com/i)).toBeInTheDocument();
    view.unmount();
  });
});
