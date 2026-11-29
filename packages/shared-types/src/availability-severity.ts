import { z } from "zod";

export const AvailabilityIncidentSeveritySchema = z.enum(["medium", "high", "critical"]);
export type AvailabilityIncidentSeverity = z.infer<typeof AvailabilityIncidentSeveritySchema>;

export function defaultAvailabilityIncidentSeverity(
  environment: string
): AvailabilityIncidentSeverity {
  return ["prod", "production"].includes(environment.trim().toLowerCase()) ? "critical" : "high";
}
