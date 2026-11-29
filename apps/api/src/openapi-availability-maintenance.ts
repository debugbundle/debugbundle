import {
  AvailabilityMaintenanceActionSchema,
  AvailabilityMaintenanceDelegationSchema,
  AvailabilityMaintenanceWindowInputSchema,
  AvailabilityMaintenanceWindowSchema
} from "../../../packages/shared-types/src/availability-maintenance.js";
import { browserSessionAuth, component, type OperationSpec, z } from "./openapi-model.js";
import { apiError } from "./openapi-components.js";

export function availabilityMaintenanceOperations(): OperationSpec[] {
  const root = "/v1/operator/availability-maintenance";
  const windowResponse = component(
    "AvailabilityMaintenanceWindowResponse",
    z.object({
      window: AvailabilityMaintenanceWindowSchema
    })
  );
  const operatorAuth: NonNullable<OperationSpec["security"]> = [
    ...browserSessionAuth,
    { memberBearerToken: [], availabilityMaintenanceAuthorization: [] }
  ];
  const operatorErrors = {
    "400": { description: "The request failed validation.", schema: apiError },
    "404": { description: "Maintenance operator access is unavailable.", schema: apiError },
    "429": { description: "The request is rate limited.", schema: apiError }
  };
  const tag = ["Availability Maintenance"];
  return [
    {
      method: "get",
      path: root,
      operationId: "listAvailabilityMaintenanceWindows",
      summary: "List platform maintenance windows",
      tags: tag,
      security: operatorAuth,
      query: z.object({ limit: z.coerce.number().int().min(1).max(100).default(25) }),
      responses: {
        ...operatorErrors,
        "200": {
          description: "Private operator history.",
          schema: component(
            "AvailabilityMaintenanceWindows",
            z.object({
              windows: z.array(AvailabilityMaintenanceWindowSchema)
            })
          )
        }
      }
    },
    {
      method: "post",
      path: root,
      operationId: "startAvailabilityMaintenanceWindow",
      summary: "Schedule or start a bounded maintenance window",
      tags: tag,
      security: operatorAuth,
      requestBody: component(
        "AvailabilityMaintenanceWindowInput",
        AvailabilityMaintenanceWindowInputSchema
      ),
      responses: {
        ...operatorErrors,
        "201": { description: "The window was recorded.", schema: windowResponse },
        "409": { description: "The window overlaps another window.", schema: apiError }
      }
    },
    {
      method: "post",
      path: `${root}/{id}/end`,
      operationId: "endAvailabilityMaintenanceWindow",
      summary: "End an active maintenance window",
      tags: tag,
      security: operatorAuth,
      params: z.object({ id: z.uuid() }),
      responses: {
        ...operatorErrors,
        "200": { description: "The effective end was recorded.", schema: windowResponse },
        "409": { description: "The window is no longer active.", schema: apiError }
      }
    },
    {
      method: "get",
      path: `${root}/access-status`,
      operationId: "getAvailabilityMaintenanceAccess",
      summary: "Check browser operator access",
      tags: tag,
      security: browserSessionAuth,
      responses: {
        ...operatorErrors,
        "200": {
          description: "Operator readiness for the current browser session.",
          schema: component(
            "AvailabilityMaintenanceAccess",
            z.object({
              status: z.enum(["ready", "email_auth_required"])
            })
          )
        }
      }
    },
    {
      method: "post",
      path: `${root}/delegations`,
      operationId: "issueAvailabilityMaintenanceDelegation",
      summary: "Issue an action-scoped maintenance proof",
      tags: tag,
      security: browserSessionAuth,
      requestBody: component(
        "AvailabilityMaintenanceDelegationInput",
        AvailabilityMaintenanceDelegationSchema
      ),
      responses: {
        ...operatorErrors,
        "201": {
          description: "Single disclosure of a temporary proof for the selected member token.",
          schema: component(
            "AvailabilityMaintenanceDelegation",
            z.object({
              proof: z.string(),
              expires_at: z.iso.datetime(),
              actions: z.array(AvailabilityMaintenanceActionSchema)
            })
          )
        }
      }
    },
    {
      method: "post",
      path: `${root}/delegations/revoke`,
      operationId: "revokeAvailabilityMaintenanceDelegation",
      summary: "Revoke a maintenance proof",
      tags: tag,
      security: browserSessionAuth,
      requestBody: component(
        "AvailabilityMaintenanceRevokeInput",
        z.object({
          proof: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
        })
      ),
      responses: { ...operatorErrors, "204": { description: "The proof is revoked." } }
    }
  ];
}
