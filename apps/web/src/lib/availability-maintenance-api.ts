import { z } from "zod";
import {
  AvailabilityMaintenanceWindowSchema,
  type AvailabilityMaintenanceAction,
  type AvailabilityMaintenanceWindow,
  type AvailabilityMaintenanceWindowInput
} from "../../../../packages/shared-types/src/availability-maintenance.js";
import { buildApiUrl, buildBrowserSessionHeaders, readJson } from "./api-client.js";

async function request(suffix: string, body?: unknown): Promise<unknown> {
  const response = await fetch(buildApiUrl(`/v1/operator/availability-maintenance${suffix}`), {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: buildBrowserSessionHeaders(body !== undefined),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return response.status === 204 ? undefined : readJson(response);
}

export async function getMaintenanceAccess(): Promise<"ready" | "email_auth_required"> {
  return z
    .object({ status: z.enum(["ready", "email_auth_required"]) })
    .parse(await request("/access-status")).status;
}
export async function listMaintenanceWindows(): Promise<AvailabilityMaintenanceWindow[]> {
  return z
    .object({ windows: z.array(AvailabilityMaintenanceWindowSchema) })
    .parse(await request("")).windows;
}
export async function startMaintenanceWindow(
  input: AvailabilityMaintenanceWindowInput
): Promise<void> {
  await request("", input);
}
export async function endMaintenanceWindow(id: string): Promise<void> {
  await request(`/${encodeURIComponent(id)}/end`, {});
}
export async function issueMaintenanceAccess(
  memberTokenId: string,
  actions: AvailabilityMaintenanceAction[]
): Promise<{ proof: string; expires_at: string }> {
  return z
    .object({ proof: z.string(), expires_at: z.iso.datetime() })
    .parse(await request("/delegations", { member_token_id: memberTokenId, actions }));
}
export async function revokeMaintenanceAccess(proof: string): Promise<void> {
  await request("/delegations/revoke", { proof });
}
