import { z } from "zod";
import {
  CapturePresetSchema,
  shouldCaptureEvent,
  type ResolvedCapturePolicy
} from "./capture-policy.js";
import { isLowValueExternalProbeRequestFailure404 } from "./request-failure-noise.js";

const eligibility = z.enum(["general", "selected_routes", "inactive"]);
export const RequestSecurityCoverageSchema = z.object({
  preset: CapturePresetSchema,
  statuses: z.object({
    "401": eligibility,
    "403": eligibility,
    "404": eligibility,
    "429": eligibility
  }),
  rules_present: z.boolean()
});

// Show policy eligibility separately from SDK observations. A status-only check
// intentionally has no path and cannot activate a route-specific exception.
export function requestSecurityCoverage(
  policy: ResolvedCapturePolicy,
  rulesPresent: boolean
): z.infer<typeof RequestSecurityCoverageSchema> {
  const state = (status: number): z.infer<typeof eligibility> => {
    if (shouldCaptureEvent(policy, "request_event", { response_status: status })) return "general";
    return policy.immediate_client_error_path_rules.some((r) => r.status_code === status)
      ? "selected_routes"
      : "inactive";
  };
  return {
    preset: policy.preset,
    rules_present: rulesPresent,
    statuses: { "401": state(401), "403": state(403), "404": state(404), "429": state(429) }
  };
}

const windowRule = { version: 1, clock: "received_at", window_seconds: 300 } as const;
const sensitive = { minimum: 10, prior_minimum: 3, multiple: 3 } as const;
export const REQUEST_PRESETS_V1 = {
  "request.unauthorized": { ...windowRule, repeat: 20, sensitive },
  "request.access_denied": { ...windowRule, repeat: 20, sensitive },
  "request.rate_limited": { ...windowRule, repeat: 12, sensitive },
  "request.probe_pattern": { ...windowRule, repeat: 8, distinct: 3 }
} as const;
export type RequestFindingName = keyof typeof REQUEST_PRESETS_V1;
type Category =
  | "sign_in"
  | "privileged"
  | "other"
  | "configuration"
  | "repository"
  | "tooling"
  | "database"
  | "dependencies";
type Observation = { name: RequestFindingName; category: Category };

// Read only the path and method. Emit a closed vocabulary, even for hostile paths.
// A repeated miss for a single file or a generic crawler is never enough.
export function classifyRequestSecurity(
  method: string,
  path: string,
  status: number
): Observation | null {
  if (status !== 401 && status !== 403 && status !== 429 && status !== 404) return null;
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 2048) return null;
  const verb = method.toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(verb)) return null;
  const route = (path.split(/[?#]/, 1)[0] ?? "").toLowerCase().replace(/\/+$/, "");
  if (status === 404) {
    if (
      !isLowValueExternalProbeRequestFailure404({
        httpMethod: verb,
        routeTemplate: route,
        responseStatus: status
      })
    )
      return null;
    let category: Category;
    if (route === "/.env" || route === "/wp-config.php") category = "configuration";
    else if (/^\/\.(git|svn)\//.test(route)) category = "repository";
    else if (route.startsWith("/vendor/phpunit/") || route === "/__debug__/render_panel")
      category = "tooling";
    else if (/^\/(phpmyadmin|pma)\//.test(route)) category = "database";
    else if (["/composer.lock", "/composer.json", "/package-lock.json"].includes(route))
      category = "dependencies";
    else return null;
    return { name: "request.probe_pattern", category };
  }
  const name =
    status === 429
      ? "request.rate_limited"
      : status === 403
        ? "request.access_denied"
        : "request.unauthorized";
  if (verb === "POST" && /\/(login|sign[-_]?in|wp-login\.php)$/.test(route))
    return { name, category: "sign_in" };
  if (/\/(admin|administrator|wp-admin)(\/|$)/.test(route)) return { name, category: "privileged" };
  return { name, category: "other" };
}

export type CategoryCount = { category: string; n: number; previous: number };
export function requestSecurityReasons(
  name: RequestFindingName,
  counts: readonly CategoryCount[]
): string[] {
  const total = counts.reduce((sum, c) => sum + c.n, 0);
  if (name === "request.probe_pattern") {
    const rule = REQUEST_PRESETS_V1[name];
    return total >= rule.repeat && counts.filter((c) => c.n > 0).length >= rule.distinct
      ? ["multiple_probe_families"]
      : [];
  }
  const rule = REQUEST_PRESETS_V1[name];
  const reasons: string[] = [];
  if (total >= rule.repeat)
    reasons.push(
      name === "request.unauthorized"
        ? "unauthorized_burst"
        : name === "request.access_denied"
          ? "denial_burst"
          : "rate_limit_burst"
    );
  for (const c of counts) {
    if (
      (c.category === "sign_in" || c.category === "privileged") &&
      c.n >= rule.sensitive.minimum &&
      c.previous >= rule.sensitive.prior_minimum &&
      c.n >= rule.sensitive.multiple * c.previous
    )
      reasons.push(c.category + "_increase");
  }
  return reasons;
}
