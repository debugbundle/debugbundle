import { ProjectColorTagSchema } from "./project-color-tags.js";
import { z } from "zod";

export const IncidentTrendsQuerySchema = z
  .object({
    project_id: z.string().guid().optional(),
    timezone: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[A-Za-z0-9_+/-]+$/)
      .default("UTC")
  })
  .strict();

const count = z.number().int().nonnegative();
const comparison = z.object({
  active_delta: z.number().int(),
  regressed_delta: z.number().int(),
  attention: count.nullable()
});
const dailyCount = z.object({ day: z.iso.date(), count: count.nullable() });
export const IncidentTrendsSchema = z.object({
  today: count,
  active: count.optional(),
  regressed: count.optional(),
  projects: z.array(
    z.object({
      project_id: z.string(),
      name: z.string().optional(),
      color_tag: ProjectColorTagSchema.nullable().optional(),
      count
    })
  ),
  days: z.array(dailyCount).max(7),
  month_days: z.array(dailyCount).max(32).nullish(),
  week: comparison.nullable(),
  month: comparison.nullable(),
  month_allowed: z.boolean()
});
export type IncidentTrends = z.infer<typeof IncidentTrendsSchema>;
