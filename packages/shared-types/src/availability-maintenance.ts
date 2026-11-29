import { z } from "zod";

export const AvailabilityMaintenanceWindowInputSchema = z
  .object({
    starts_at: z.iso.datetime({ offset: true }).optional(),
    expires_at: z.iso.datetime({ offset: true }),
    reason: z.string().trim().min(3).max(500)
  })
  .strict();

export const AvailabilityMaintenanceWindowSchema = z
  .object({
    id: z.uuid(),
    starts_at: z.iso.datetime(),
    expires_at: z.iso.datetime(),
    ended_at: z.iso.datetime().nullable(),
    reason: z.string(),
    created_by_user_id: z.uuid(),
    ended_by_user_id: z.uuid().nullable(),
    created_at: z.iso.datetime()
  })
  .strict();

export const AvailabilityMaintenanceActionSchema = z.enum(["read", "manage"]);
export const AvailabilityMaintenanceDelegationSchema = z
  .object({
    member_token_id: z.uuid(),
    actions: z
      .array(AvailabilityMaintenanceActionSchema)
      .min(1)
      .max(2)
      .refine((actions) => new Set(actions).size === actions.length)
  })
  .strict();

export type AvailabilityMaintenanceAction = z.infer<typeof AvailabilityMaintenanceActionSchema>;
export type AvailabilityMaintenanceWindow = z.infer<typeof AvailabilityMaintenanceWindowSchema>;
export type AvailabilityMaintenanceWindowInput = z.infer<
  typeof AvailabilityMaintenanceWindowInputSchema
>;
