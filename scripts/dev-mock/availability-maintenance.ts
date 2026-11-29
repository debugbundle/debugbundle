import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AvailabilityMaintenanceWindowInputSchema,
  type AvailabilityMaintenanceWindow
} from "../../packages/shared-types/src/availability-maintenance.js";
import type { MockResponse } from "./api.js";

const root = "/v1/operator/availability-maintenance";
const listQuery = z.strictObject({ limit: z.coerce.number().int().min(1).max(100).default(25) });

/** Windows belong only to this preview. No worker or operator credential is involved. */
export function createMockMaintenance(userId: string, isSignedIn: () => boolean) {
  const earlier = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const windows: AvailabilityMaintenanceWindow[] = [
    {
      id: randomUUID(),
      reason: "Scheduled demo platform update",
      starts_at: earlier(3),
      expires_at: earlier(2),
      ended_at: earlier(2.5),
      created_at: earlier(4),
      created_by_user_id: userId,
      ended_by_user_id: userId
    }
  ];
  return (
    method: string,
    path: string,
    query: URLSearchParams,
    payload?: unknown
  ): MockResponse | undefined => {
    if (path !== root && !path.startsWith(root + "/")) return;
    if (!isSignedIn()) return { status: 401, body: { error: "invalid_session" } };
    if (method === "GET" && path === root + "/access-status")
      return { status: 200, body: { status: "ready" } };
    if (method === "GET" && path === root) {
      const parsed = listQuery.safeParse(Object.fromEntries(query));
      if (!parsed.success) return { status: 400, body: { error: "invalid_query" } };
      return { status: 200, body: { windows: windows.slice(0, parsed.data.limit) } };
    }
    const now = Date.now();
    if (method === "POST" && path === root) {
      const input = AvailabilityMaintenanceWindowInputSchema.safeParse(payload);
      if (!input.success) return { status: 400, body: { error: "invalid_window" } };
      const start = input.data.starts_at ? Date.parse(input.data.starts_at) : now;
      const end = Date.parse(input.data.expires_at);
      if (start < now || end <= start || end - start > 2 * 3_600_000)
        return { status: 400, body: { error: "invalid_window" } };
      if (
        windows.some(
          (w) => start < Date.parse(w.ended_at ?? w.expires_at) && end > Date.parse(w.starts_at)
        )
      )
        return { status: 409, body: { error: "window_overlap" } };
      const window: AvailabilityMaintenanceWindow = {
        id: randomUUID(),
        reason: input.data.reason,
        starts_at: new Date(start).toISOString(),
        expires_at: new Date(end).toISOString(),
        created_at: new Date(now).toISOString(),
        created_by_user_id: userId,
        ended_by_user_id: null,
        ended_at: null
      };
      windows.push(window);
      windows.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
      return { status: 201, body: { window } };
    }
    const endWindow = /^\/([^/]+)\/end$/.exec(path.slice(root.length));
    if (method === "POST" && endWindow) {
      const window = windows.find((w) => w.id === endWindow[1]);
      if (
        !window ||
        window.ended_at ||
        Date.parse(window.starts_at) > now ||
        Date.parse(window.expires_at) <= now
      )
        return { status: 409, body: { error: "window_not_active" } };
      window.ended_at = new Date(now).toISOString();
      window.ended_by_user_id = userId;
      return { status: 200, body: { window } };
    }
    return { status: 501, body: { error: "local_preview_operation_unavailable" } };
  };
}
