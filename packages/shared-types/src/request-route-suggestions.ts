import { z } from "zod";
import { isLowValueExternalProbeRequestFailure404 } from "./request-failure-noise.js";

export const RequestRouteMethodSchema = z.enum([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS"
]);

export function isReviewableRequestRoute(path: string, headers?: Record<string, unknown>): boolean {
  return (
    path.length <= 160 &&
    /^\/(?:[A-Za-z][A-Za-z0-9_-]{0,31}(?:\/[A-Za-z][A-Za-z0-9_-]{0,31})*\/?)?$/.test(path) &&
    !/^\/(?:admin|administrator|login|logincheck|remote\/logincheck)\/?$/i.test(path) &&
    !isLowValueExternalProbeRequestFailure404({
      routeTemplate: path,
      httpMethod: "GET",
      responseStatus: 404,
      ...(headers ? { headers } : {})
    })
  );
}

export const RequestRouteSuggestionSchema = z
  .object({
    route: z.string().refine((path) => isReviewableRequestRoute(path)),
    method: RequestRouteMethodSchema,
    service: z.string(),
    environment: z.string(),
    deployed_at: z.string().datetime(),
    prior_success_at: z.string().datetime(),
    first_404_at: z.string().datetime(),
    last_404_at: z.string().datetime(),
    retained_404_count: z.number().int().min(3),
    already_promoted: z.boolean(),
    policy_scope: z.literal("project")
  })
  .strict();

export const RequestRouteSuggestionsSchema = z
  .object({
    coverage: z.enum(["all_requests", "limited"]),
    suggestions: z.array(RequestRouteSuggestionSchema).max(20)
  })
  .strict();
export type RequestRouteSuggestion = z.infer<typeof RequestRouteSuggestionSchema>;
export type RequestRouteSuggestions = z.infer<typeof RequestRouteSuggestionsSchema>;
