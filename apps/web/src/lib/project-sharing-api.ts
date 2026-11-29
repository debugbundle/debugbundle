import {
  buildApiUrl,
  buildBrowserSessionHeaders,
  clearDashboardReads,
  readJson as readProjectSharingJson
} from "./api-client.js";

export interface ProjectMemberRecord {
  user_id: string;
  email: string;
  role: "owner" | "admin" | "member" | "viewer";
  membership_type: "owner" | "collaborator";
  created_at: string;
  avatar_url: string | null;
}

export interface ProjectInviteRecord {
  invite_id: string;
  project_id: string;
  email: string;
  role: "admin" | "member" | "viewer";
  invited_by_user_id: string;
  accepted_at: string | null;
  canceled_at: string | null;
  expires_at: string;
  created_at: string;
}

export interface AcceptedProjectInviteRecord {
  project_id: string;
  user_id: string;
  role: "owner" | "admin" | "member" | "viewer";
  membership_type?: "owner" | "collaborator";
}

export async function listProjectMembers(projectId: string): Promise<ProjectMemberRecord[]> {
  const body = await readProjectSharingJson<{ members: ProjectMemberRecord[] }>(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/members`), {
      credentials: "include"
    })
  );

  return body.members;
}

export async function listProjectInvites(projectId: string): Promise<ProjectInviteRecord[]> {
  const body = await readProjectSharingJson<{ invites: ProjectInviteRecord[] }>(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/invites`), {
      credentials: "include"
    })
  );

  return body.invites;
}

export async function inviteProjectMember(
  projectId: string,
  payload: { email: string; role: "admin" | "member" | "viewer" }
): Promise<ProjectInviteRecord> {
  const body = await readProjectSharingJson<{ invite: ProjectInviteRecord }>(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/invite`), {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(payload)
    })
  );

  return body.invite;
}

export async function updateProjectMemberRole(
  projectId: string,
  userId: string,
  role: "admin" | "member" | "viewer"
): Promise<ProjectMemberRecord> {
  const body = await readProjectSharingJson<{ member: ProjectMemberRecord }>(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/members/${userId}`), {
      method: "PATCH",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({ role })
    })
  );

  clearDashboardReads();
  return body.member;
}

export async function removeProjectMember(projectId: string, userId: string): Promise<void> {
  await readProjectSharingJson(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/members/${userId}`), {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
  clearDashboardReads();
}

export async function leaveProjectMembership(projectId: string): Promise<void> {
  await readProjectSharingJson(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/membership`), {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
  clearDashboardReads();
}

export async function cancelProjectInvite(projectId: string, inviteId: string): Promise<void> {
  await readProjectSharingJson(
    await fetch(buildApiUrl(`/v1/projects/${projectId}/invites/${inviteId}`), {
      method: "DELETE",
      credentials: "include",
      headers: buildBrowserSessionHeaders()
    })
  );
}

export async function resendProjectInvite(
  projectId: string,
  inviteId: string
): Promise<{
  invite: ProjectInviteRecord;
  delivery: "accepted" | "rejected" | "unconfirmed";
}> {
  const response = await fetch(buildApiUrl(`/v1/projects/${projectId}/invites/${inviteId}/resend`), {
    method: "POST",
    credentials: "include",
    headers: buildBrowserSessionHeaders()
  });
  if (response.status === 503) {
    const body = await response.clone().json().catch(() => null) as {
      error?: string;
      invite?: ProjectInviteRecord;
    } | null;
    if (body?.invite && (body.error === "project_invite_delivery_rejected" ||
      body.error === "project_invite_delivery_unconfirmed")) {
      return {
        invite: body.invite,
        delivery: body.error === "project_invite_delivery_rejected" ? "rejected" : "unconfirmed"
      };
    }
  }
  const body = await readProjectSharingJson<{ invite: ProjectInviteRecord }>(response);
  return { invite: body.invite, delivery: "accepted" };
}

export async function acceptProjectInvite(token: string): Promise<AcceptedProjectInviteRecord> {
  const body = await readProjectSharingJson<{ membership: AcceptedProjectInviteRecord }>(
    await fetch(buildApiUrl("/v1/auth/project-invite/accept"), {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify({ token })
    })
  );

  clearDashboardReads();
  return body.membership;
}
