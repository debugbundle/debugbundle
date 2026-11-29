import { z } from "zod";

const coverageChannel = z.enum(["email", "slack", "discord", "webhook"]);

export const AlertCoverageQuerySchema = z.strictObject({
  environment: z.string().trim().min(1).max(120),
  service: z.string().trim().max(120),
  severity: z.enum(["low", "medium", "high", "critical"]),
  availability: z.literal("true").optional()
});

const coverageStatus = z.enum(["configured", "paused", "off", "unknown", "unconfigured"]);
export const AlertCoverageSchema = z.strictObject({
  complete: z.boolean(),
  new_incident: z.record(coverageChannel, coverageStatus),
  incident_regressed: z.record(coverageChannel, coverageStatus)
});
export type AlertCoverage = z.infer<typeof AlertCoverageSchema>;
export type AlertCoverageQuery = z.infer<typeof AlertCoverageQuerySchema>;
