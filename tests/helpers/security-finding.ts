import { randomUUID } from "node:crypto";

export function investigationFixture() {
  const previous_start = "2026-10-12T10:00:00.000Z",
    window_start = "2026-10-12T10:05:00.000Z",
    window_end = "2026-10-12T10:10:00.000Z";
  return {
    id: randomUUID(),
    source_id: randomUUID(),
    source_revoked: false,
    service: "api",
    environment: "production",
    name: "request.unauthorized",
    action: null,
    severity: "high",
    status: "open",
    key_version: 0,
    revision: 1,
    first_at: window_end,
    last_at: window_end,
    window_start,
    window_end,
    total: 14,
    distinct_count: 2,
    largest: 12,
    episode_count: 1,
    reasons: ["sign_in_increase"],
    resolved_at: null,
    snoozed_until: null,
    expected_at: null,
    recurred_at: null,
    alert_delivery_status: "delivered",
    alert_delivery_count: 1,
    nearby_incidents: 0,
    deployment_id: null,
    deployed_at: null,
    rule: {
      version: 1,
      clock: "received_at",
      window_seconds: 300,
      repeat: 20,
      sensitive: { minimum: 10, prior_minimum: 3, multiple: 3 }
    },
    investigation: {
      version: 1,
      evidence_kind: "reported_http",
      count_unit: "responses",
      first_matches: [
        {
          reason: "sign_in_increase",
          window_start,
          window_end,
          total: 14,
          distinct_count: 2,
          largest: 12,
          comparison: {
            category: "sign_in",
            current: 12,
            previous: 4,
            previous_start,
            previous_end: window_start
          }
        }
      ],
      current_source: { revision: 1, enabled: true, limited: false },
      current_request_coverage: {
        preset: "balanced",
        statuses: {
          "401": "selected_routes",
          "403": "inactive",
          "404": "inactive",
          "429": "general"
        },
        rules_present: false
      },
      limitations: ["no_identity", "partial_visibility"],
      next_steps: ["Check session expiry and recent sign-in changes."]
    }
  } as const;
}
