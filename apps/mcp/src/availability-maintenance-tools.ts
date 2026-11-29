import { z } from "zod";
import { AvailabilityMaintenanceWindowInputSchema } from "../../../packages/shared-types/src/availability-maintenance.js";
import type { createAvailabilityMaintenanceClient } from "../../cli/src/availability-maintenance-client.js";

const auth = z.object({
  bearerToken: z.string().min(1),
  operatorAuthorization: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
});
const list = auth.extend({ limit: z.number().int().min(1).max(100).optional() });
const start = auth.extend({ window: AvailabilityMaintenanceWindowInputSchema });
const end = auth.extend({ windowId: z.uuid() });
export const AVAILABILITY_MAINTENANCE_MCP_TOOL_NAMES = [
  "list_availability_maintenance_windows",
  "start_availability_maintenance_window",
  "end_availability_maintenance_window"
] as const;
export const AVAILABILITY_MAINTENANCE_MCP_TOOL_CATALOG = [
  {
    name: AVAILABILITY_MAINTENANCE_MCP_TOOL_NAMES[0],
    group: "health_checks",
    description:
      "List platform availability maintenance windows with a maintenance operator delegation.",
    inputSchema: list,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: AVAILABILITY_MAINTENANCE_MCP_TOOL_NAMES[1],
    group: "health_checks",
    description:
      "Start a platform maintenance window after operator approval. Requires a maintenance manage delegation.",
    inputSchema: start,
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false
    }
  },
  {
    name: AVAILABILITY_MAINTENANCE_MCP_TOOL_NAMES[2],
    group: "health_checks",
    description:
      "End an active platform maintenance window after operator approval. Requires a maintenance manage delegation.",
    inputSchema: end,
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false
    }
  }
] as const;

export function createAvailabilityMaintenanceMcpTools(
  api: ReturnType<typeof createAvailabilityMaintenanceClient>
): Record<
  (typeof AVAILABILITY_MAINTENANCE_MCP_TOOL_NAMES)[number],
  (raw: Record<string, unknown>) => Promise<unknown>
> {
  return {
    async list_availability_maintenance_windows(raw) {
      const input = list.parse(raw);
      return api.list(
        { bearerToken: input.bearerToken, operatorProof: input.operatorAuthorization },
        input.limit
      );
    },
    async start_availability_maintenance_window(raw) {
      const input = start.parse(raw);
      return api.start(
        { bearerToken: input.bearerToken, operatorProof: input.operatorAuthorization },
        input.window
      );
    },
    async end_availability_maintenance_window(raw) {
      const input = end.parse(raw);
      return api.end(
        { bearerToken: input.bearerToken, operatorProof: input.operatorAuthorization },
        input.windowId
      );
    }
  };
}
