import { describe, expect, it, vi } from "vitest";

import {
  createMemberApi,
  listMembersCommand,
  listInvitesCommand,
  inviteMemberCommand,
  cancelInviteCommand,
  resendInviteWithAuthCommand,
  updateMemberRoleCommand,
  removeMemberCommand,
  leaveProjectCommand,
  MemberApiError
} from "../../../apps/cli/src/member-commands.js";

const memberFixture = {
  user_id: "usr_abc",
  email: "alice@example.com",
  role: "owner",
  membership_type: "owner",
  created_at: "2026-01-01T00:00:00.000Z"
};

const inviteFixture = {
  invite_id: "inv_xyz",
  project_id: "550e8400-e29b-41d4-a716-446655440000",
  email: "bob@example.com",
  role: "member",
  canceled_at: null,
  expires_at: "2026-01-08T00:00:00.000Z"
};

function stubApi(): ReturnType<typeof createMemberApi> {
  return {
    listMembers: vi.fn().mockResolvedValue({ members: [memberFixture] }),
    listInvites: vi.fn().mockResolvedValue({ invites: [inviteFixture] }),
    inviteMember: vi.fn().mockResolvedValue({ invite: inviteFixture }),
    cancelInvite: vi.fn().mockResolvedValue({ invite: inviteFixture }),
    resendInvite: vi.fn().mockResolvedValue({ invite: inviteFixture }),
    updateMemberRole: vi.fn().mockResolvedValue({ member: { ...memberFixture, role: "member" } }),
    removeMember: vi.fn().mockResolvedValue({ member: memberFixture }),
    leaveProject: vi.fn().mockResolvedValue({ member: { ...memberFixture, role: "member", membership_type: "collaborator" } })
  };
}

describe("member CLI commands", () => {
  it("resends on the saved connection and reports cooldown and provider rejection", async () => {
    const delivery = { invite: inviteFixture };
    const cooldown = { error: "project_invite_resend_cooldown", retry_after_seconds: 23 };
    const request = vi
      .fn()
      .mockResolvedValueOnce({ status: 200, body: delivery })
      .mockResolvedValueOnce({ status: 200, body: delivery })
      .mockResolvedValueOnce({ status: 429, body: cooldown })
      .mockResolvedValueOnce({ status: 429, body: cooldown })
      .mockResolvedValueOnce({
        status: 503,
        body: { error: "project_invite_delivery_rejected", ...delivery }
      });
    const dependencies = {
      readAuthState: vi.fn().mockResolvedValue({
        base_url: "https://selfhost.debugbundle.test",
        bearer_token: "dbundle_mem_saved"
      }),
      createHttpClient: vi.fn().mockReturnValue({ request })
    };
    const input = { projectId: inviteFixture.project_id, inviteId: inviteFixture.invite_id };
    expect(await resendInviteWithAuthCommand(input, dependencies)).toEqual({
      exitCode: 0,
      output: `Invite resent to ${inviteFixture.email}.`
    });
    expect(request).toHaveBeenCalledWith({
      method: "POST",
      path: `/v1/projects/${input.projectId}/invites/${input.inviteId}/resend`,
      bearerToken: "dbundle_mem_saved"
    });
    expect(await resendInviteWithAuthCommand({ ...input, json: true }, dependencies)).toEqual({
      exitCode: 0,
      output: JSON.stringify(delivery)
    });
    expect(await resendInviteWithAuthCommand(input, dependencies)).toEqual({
      exitCode: 1,
      output: "Wait 23 seconds before resending this invitation."
    });
    expect(await resendInviteWithAuthCommand({ ...input, json: true }, dependencies)).toEqual({
      exitCode: 1,
      output: JSON.stringify(cooldown)
    });
    expect(await resendInviteWithAuthCommand(input, dependencies)).toEqual({
      exitCode: 1,
      output: "project_invite_delivery_rejected"
    });
  });

  it("list members returns formatted output", async () => {
    const api = stubApi();
    const result = await listMembersCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", json: false },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(result.output).toContain("usr_abc");
    expect(result.output).toContain("alice@example.com");
  });

  it("list members returns json", async () => {
    const api = stubApi();
    const result = await listMembersCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", json: true },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({ members: [memberFixture] });
  });

  it("list invites returns formatted output", async () => {
    const api = stubApi();
    const result = await listInvitesCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", json: false },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(result.output).toContain("inv_xyz");
    expect(result.output).toContain("bob@example.com");
  });

  it("invite member returns created invite", async () => {
    const api = stubApi();
    const result = await inviteMemberCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "550e8400-e29b-41d4-a716-446655440000",
        email: "bob@example.com",
        role: "member",
        json: true
      },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({ invite: inviteFixture });
    expect(api.inviteMember).toHaveBeenCalledWith({
      bearerToken: "dbundle_mem_x",
      projectId: "550e8400-e29b-41d4-a716-446655440000",
      email: "bob@example.com",
      role: "member"
    });
  });

  it("cancel invite returns cancelled invite", async () => {
    const api = stubApi();
    const result = await cancelInviteCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", inviteId: "inv_xyz", json: true },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({ invite: inviteFixture });
  });

  it("update member role returns updated member", async () => {
    const api = stubApi();
    const result = await updateMemberRoleCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "550e8400-e29b-41d4-a716-446655440000",
        userId: "usr_abc",
        role: "member",
        json: true
      },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({ member: { ...memberFixture, role: "member" } });
  });

  it("remove member returns removed member", async () => {
    const api = stubApi();
    const result = await removeMemberCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", userId: "usr_abc", json: true },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({ member: memberFixture });
  });

  it("leave project returns the removed self membership", async () => {
    const api = stubApi();
    const result = await leaveProjectCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", json: true },
      api
    );

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.output)).toEqual({
      member: { ...memberFixture, role: "member", membership_type: "collaborator" }
    });
  });

  it("maps auth errors correctly", async () => {
    const api = stubApi();
    vi.mocked(api.listMembers).mockRejectedValue(new MemberApiError(401, "invalid_member_token"));

    const result = await listMembersCommand({ bearerToken: "bad", projectId: "550e8400-e29b-41d4-a716-446655440000" }, api);

    expect(result.exitCode).toBe(2);
    expect(result.output).toBe("invalid_member_token");
  });

  it("maps forbidden errors correctly", async () => {
    const api = stubApi();
    vi.mocked(api.listMembers).mockRejectedValue(new MemberApiError(403, "forbidden"));

    const result = await listMembersCommand(
      { bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000" },
      api
    );

    expect(result.exitCode).toBe(3);
    expect(result.output).toBe("forbidden");
  });

  it("maps conflict errors correctly", async () => {
    const api = stubApi();
    vi.mocked(api.inviteMember).mockRejectedValue(new MemberApiError(409, "member_already_exists"));

    const result = await inviteMemberCommand(
      {
        bearerToken: "dbundle_mem_x",
        projectId: "550e8400-e29b-41d4-a716-446655440000",
        email: "dup@example.com",
        role: "member"
      },
      api
    );

    expect(result.exitCode).toBe(5);
    expect(result.output).toBe("member_already_exists");
  });
});

describe("member inline API client", () => {
  it("sends correct requests for all operations", async () => {
    const mockRequest = vi.fn()
      .mockResolvedValueOnce({ status: 200, body: { members: [memberFixture] } })
      .mockResolvedValueOnce({ status: 200, body: { invites: [inviteFixture] } })
      .mockResolvedValueOnce({ status: 201, body: { invite: inviteFixture } })
      .mockResolvedValueOnce({ status: 200, body: { invite: inviteFixture } })
      .mockResolvedValueOnce({ status: 200, body: { member: memberFixture } })
      .mockResolvedValueOnce({ status: 200, body: { member: memberFixture } })
      .mockResolvedValueOnce({ status: 200, body: { member: memberFixture } });

    const api = createMemberApi({ request: mockRequest });

    await api.listMembers({ bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000" });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "GET",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/members",
      bearerToken: "dbundle_mem_x"
    });

    await api.listInvites({ bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000" });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "GET",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/invites",
      bearerToken: "dbundle_mem_x"
    });

    await api.inviteMember({
      bearerToken: "dbundle_mem_x",
      projectId: "550e8400-e29b-41d4-a716-446655440000",
      email: "bob@test.com",
      role: "member"
    });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "POST",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/invite",
      bearerToken: "dbundle_mem_x",
      body: { email: "bob@test.com", role: "member" }
    });

    await api.cancelInvite({
      bearerToken: "dbundle_mem_x",
      projectId: "550e8400-e29b-41d4-a716-446655440000",
      inviteId: "inv_123"
    });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "DELETE",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/invites/inv_123",
      bearerToken: "dbundle_mem_x"
    });

    await api.updateMemberRole({
      bearerToken: "dbundle_mem_x",
      projectId: "550e8400-e29b-41d4-a716-446655440000",
      userId: "usr_abc",
      role: "admin"
    });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "PATCH",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/members/usr_abc",
      bearerToken: "dbundle_mem_x",
      body: { role: "admin" }
    });

    await api.removeMember({ bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000", userId: "usr_abc" });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "DELETE",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/members/usr_abc",
      bearerToken: "dbundle_mem_x"
    });

    await api.leaveProject({ bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000" });
    expect(mockRequest).toHaveBeenCalledWith({
      method: "DELETE",
      path: "/v1/projects/550e8400-e29b-41d4-a716-446655440000/membership",
      bearerToken: "dbundle_mem_x"
    });
  });

  it("throws MemberApiError on non-success responses", async () => {
    const mockRequest = vi.fn().mockResolvedValue({ status: 403, body: { error: "forbidden" } });
    const api = createMemberApi({ request: mockRequest });

    await expect(
      api.listMembers({ bearerToken: "dbundle_mem_x", projectId: "550e8400-e29b-41d4-a716-446655440000" })
    ).rejects.toThrow("member_api_error: 403:forbidden");
  });
});
