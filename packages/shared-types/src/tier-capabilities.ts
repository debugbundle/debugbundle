import {
  BUSINESS_SMART_REPORT_RUNS_PER_MONTH,
  BUSINESS_SMART_REPORT_DEFINITIONS,
  MAX_SMART_REPORT_PROJECTS,
  MAX_SMART_REPORT_RECIPIENTS
} from "./smart-report-limits.js";

/**
 * Tier capabilities — single source of truth for plan-gated features and limits.
 *
 * Route code checks capabilities, not tier names:
 *   const caps = getTierCapabilities(project.organization_plan);
 *   if (!caps.remote_probes) return reply.status(403).send({ error: "upgrade_required" });
 *
 * Adding a tier or moving a feature between tiers = one config change here.
 * Source-of-truth for values: /spec/product.md section 13 (finalized).
 */

export const MAX_BILLING_ADDITIONAL_CAPACITY_UNITS = 99;

/**
 * Standard per-capacity-unit metered allowances shared across all paid tiers
 * (Solo: 3 included units, Team: 15 included units, Business: 30 included units,
 * plus 0–99 purchased extra capacity units).
 *
 * Multiplying these per-unit values by total capacity units produces the
 * organization's pooled allowance limits.
 */
export const CAPACITY_UNIT_ALLOWANCES = {
  monthly_raw_ingested_events: 10_000,
  monthly_bundle_requests: 1_000,
  retained_bundle_cap: 400,
  monthly_remote_activations: 50,
  monthly_analytics_events: 25_000,
  monthly_analytics_sessions: 5_000,
  monthly_analytics_journey_samples: 1_000,
  monthly_analytics_bundle_generations: 100,
  monthly_alert_deliveries: 300,
  monthly_webhook_deliveries: 1_000
} as const;

const NO_SMART_REPORT_CAPABILITIES = {
  smart_reports: false,
  monthly_smart_report_generations: 0,
  max_smart_report_definitions: 0,
  max_smart_report_projects: 0,
  max_smart_report_recipients: 0
} as const;

const TEAM_CAPABILITIES = {
  ...NO_SMART_REPORT_CAPABILITIES,
  smart_reports: true,
  monthly_smart_report_generations: 8,
  max_smart_report_definitions: 2,
  max_smart_report_projects: 5,
  max_smart_report_recipients: 5,
  remote_probes: true,
  github_automation: true,
  slack_integration: true,
  cloud_improvement_bundles: true,
  analytics_bundle: true,
  shared_dashboards: true,
  member_invites: true,
  included_capacity_units: 15,
  max_members: 1_000,
  ingestion_rate_per_min: 10_000,
  retrieval_rate_per_min: 500,
  bundle_retention_days: 90,
  raw_event_retention_days: 30,
  // Per-unit allowance (multiply by included and purchased capacity units)
  ...CAPACITY_UNIT_ALLOWANCES,
  max_analytics_saved_funnels: 50,
  max_analytics_custom_dimensions: 8,
  analytics_hourly_retention_days: 90,
  availability_checks_per_project: 5,
  availability_monitored_projects_per_organization: 20,
  availability_active_checks_per_organization: 20,
  availability_check_min_interval_seconds: 60,
  availability_check_recommended_failure_threshold: 2
} as const;

export const TIER_CAPABILITIES = {
  free: {
    ...NO_SMART_REPORT_CAPABILITIES,
    remote_probes: false,
    github_automation: false,
    slack_integration: false,
    cloud_improvement_bundles: false,
    analytics_bundle: true,
    shared_dashboards: false,
    member_invites: false,
    included_capacity_units: 1,
    max_members: 1,
    ingestion_rate_per_min: 1_000,
    retrieval_rate_per_min: 100,
    bundle_retention_days: 7,
    raw_event_retention_days: 7,
    // Allowance buckets (account-level pool, not per capacity unit)
    monthly_bundle_requests: 100,
    monthly_raw_ingested_events: 4_000,
    retained_bundle_cap: 50,
    monthly_remote_activations: 0,
    monthly_alert_deliveries: 25,
    monthly_webhook_deliveries: 100,
    monthly_analytics_events: 10_000,
    monthly_analytics_sessions: 2_000,
    monthly_analytics_journey_samples: 200,
    monthly_analytics_bundle_generations: 10,
    max_analytics_saved_funnels: 1,
    max_analytics_custom_dimensions: 1,
    analytics_hourly_retention_days: 7,
    availability_checks_per_project: 1,
    availability_monitored_projects_per_organization: 3,
    availability_active_checks_per_organization: 3,
    availability_check_min_interval_seconds: 300,
    availability_check_recommended_failure_threshold: 3
  },
  solo: {
    ...NO_SMART_REPORT_CAPABILITIES,
    smart_reports: true,
    monthly_smart_report_generations: 2,
    max_smart_report_definitions: 1,
    max_smart_report_projects: 3,
    max_smart_report_recipients: 1,
    remote_probes: true,
    github_automation: true,
    slack_integration: false,
    cloud_improvement_bundles: true,
    analytics_bundle: true,
    shared_dashboards: false,
    member_invites: false,
    included_capacity_units: 3,
    max_members: 1,
    ingestion_rate_per_min: 5_000,
    retrieval_rate_per_min: 300,
    bundle_retention_days: 30,
    raw_event_retention_days: 14,
    // Per-unit allowance (multiply by included and purchased capacity units)
    ...CAPACITY_UNIT_ALLOWANCES,
    max_analytics_saved_funnels: 10,
    max_analytics_custom_dimensions: 3,
    analytics_hourly_retention_days: 30,
    availability_checks_per_project: 3,
    availability_monitored_projects_per_organization: 10,
    availability_active_checks_per_organization: 10,
    availability_check_min_interval_seconds: 60,
    availability_check_recommended_failure_threshold: 3
  },
  team: TEAM_CAPABILITIES,
  business: {
    ...TEAM_CAPABILITIES,
    smart_reports: true,
    monthly_smart_report_generations: BUSINESS_SMART_REPORT_RUNS_PER_MONTH,
    max_smart_report_definitions: BUSINESS_SMART_REPORT_DEFINITIONS,
    max_smart_report_projects: MAX_SMART_REPORT_PROJECTS,
    max_smart_report_recipients: MAX_SMART_REPORT_RECIPIENTS,
    included_capacity_units: 30,
    availability_checks_per_project: 10,
    availability_monitored_projects_per_organization: 30,
    availability_active_checks_per_organization: 30
  }
} as const;

export type TierName = keyof typeof TIER_CAPABILITIES;

/** Structural type for tier capabilities — widened from const literals for extensibility. */
export interface TierCapabilities {
  readonly smart_reports: boolean;
  readonly monthly_smart_report_generations: number;
  readonly max_smart_report_definitions: number;
  readonly max_smart_report_projects: number;
  readonly max_smart_report_recipients: number;
  readonly remote_probes: boolean;
  readonly github_automation: boolean;
  readonly slack_integration: boolean;
  readonly cloud_improvement_bundles: boolean;
  readonly analytics_bundle: boolean;
  readonly shared_dashboards: boolean;
  readonly member_invites: boolean;
  readonly included_capacity_units: number;
  readonly max_members: number;
  readonly ingestion_rate_per_min: number;
  readonly retrieval_rate_per_min: number;
  readonly bundle_retention_days: number;
  readonly raw_event_retention_days: number;
  readonly monthly_bundle_requests: number;
  readonly monthly_raw_ingested_events: number;
  readonly retained_bundle_cap: number;
  readonly monthly_remote_activations: number;
  readonly monthly_alert_deliveries: number;
  readonly monthly_webhook_deliveries: number;
  readonly monthly_analytics_events: number;
  readonly monthly_analytics_sessions: number;
  readonly monthly_analytics_journey_samples: number;
  readonly monthly_analytics_bundle_generations: number;
  readonly max_analytics_saved_funnels: number;
  readonly max_analytics_custom_dimensions: number;
  readonly analytics_hourly_retention_days: number;
  readonly availability_checks_per_project: number;
  readonly availability_monitored_projects_per_organization: number;
  readonly availability_active_checks_per_organization: number;
  readonly availability_check_min_interval_seconds: number;
  readonly availability_check_recommended_failure_threshold: number;
}

/**
 * Self-host mode: all features unlocked, all limits effectively unlimited.
 * Activated by setting SELFHOST_MODE=true in the environment.
 * Auth and security remain fully enforced — only billing/quota gates are bypassed.
 */
const SELFHOST_CAPABILITIES: TierCapabilities = {
  smart_reports: true,
  monthly_smart_report_generations: 1_000_000,
  max_smart_report_definitions: 100,
  max_smart_report_projects: MAX_SMART_REPORT_PROJECTS,
  max_smart_report_recipients: MAX_SMART_REPORT_RECIPIENTS,
  remote_probes: true,
  github_automation: true,
  slack_integration: true,
  cloud_improvement_bundles: true,
  analytics_bundle: true,
  shared_dashboards: true,
  member_invites: true,
  included_capacity_units: 1_000_000,
  max_members: 1_000,
  ingestion_rate_per_min: 1_000_000,
  retrieval_rate_per_min: 100_000,
  bundle_retention_days: 36_500,
  raw_event_retention_days: 36_500,
  monthly_bundle_requests: 1_000_000_000,
  monthly_raw_ingested_events: 1_000_000_000,
  retained_bundle_cap: 1_000_000,
  monthly_remote_activations: 1_000_000,
  monthly_alert_deliveries: 1_000_000,
  monthly_webhook_deliveries: 1_000_000,
  monthly_analytics_events: 1_000_000_000,
  monthly_analytics_sessions: 1_000_000_000,
  monthly_analytics_journey_samples: 1_000_000_000,
  monthly_analytics_bundle_generations: 1_000_000_000,
  max_analytics_saved_funnels: 100,
  max_analytics_custom_dimensions: 20,
  analytics_hourly_retention_days: 365,
  availability_checks_per_project: 1_000_000,
  availability_monitored_projects_per_organization: 1_000_000,
  availability_active_checks_per_organization: 1_000_000,
  availability_check_min_interval_seconds: 30,
  availability_check_recommended_failure_threshold: 3
};

/** Whether the instance is running in self-host mode (all tier limits bypassed). */
export function isSelfHostMode(): boolean {
  return typeof process !== "undefined" && process.env["SELFHOST_MODE"] === "true";
}

/** Resolve a plan string to its capabilities. Unknown plans fall back to free. */
export function getTierCapabilities(plan: string | undefined): TierCapabilities {
  if (isSelfHostMode()) {
    return SELFHOST_CAPABILITIES;
  }
  if (plan !== undefined && Object.hasOwn(TIER_CAPABILITIES, plan)) {
    return TIER_CAPABILITIES[plan as TierName];
  }
  return TIER_CAPABILITIES.free;
}

/** Business product features are unlocked on self-host; roles and scope still apply. */
export function hasBusinessEntitlement(plan: string | undefined, selfHosted = false): boolean {
  return plan === "business" || selfHosted;
}
/** Reports are available on paid plans; AI remains separately Business-only. */
export function hasReportEntitlement(plan: string | undefined, selfHosted = false): boolean {
  return selfHosted || plan === "solo" || plan === "team" || plan === "business";
}
