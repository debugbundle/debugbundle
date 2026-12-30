import { resolveDocumentationUrl } from "./external-links.js";
import { isProjectPathname, resolveProjectSection } from "./project-navigation.js";

export interface PageHelpDocLink {
  label: string;
  path: string;
}

export interface PageHelpEntry {
  title: string;
  summary: string;
  highlights: readonly string[];
  docsLinks?: readonly PageHelpDocLink[];
}

export function resolvePageHelpDocHref(path: string): string {
  const base = resolveDocumentationUrl().replace(/\/+$/, "");
  const normalized = path.replace(/^\/+/, "");
  return normalized.length === 0 ? base : `${base}/${normalized}`;
}

const WORKSPACE_HELP: Record<string, PageHelpEntry> = {
  "/dashboard": {
    title: "Dashboard",
    summary: "A live operational overview across every project in your workspace.",
    highlights: [
      "Track active incidents, today's attention items, endpoint health, and regressions at a glance.",
      "Compare incident volume against the previous week or month when history is available.",
      "Click any project in Today's incidents by project to filter the table below."
    ],
    docsLinks: [
      { label: "Core concepts", path: "core-concepts" },
      { label: "Quickstart guide", path: "quickstart" }
    ]
  },
  "/incidents": {
    title: "Incidents",
    summary:
      "Grouped runtime errors, crashes, and availability failures across all projects in this workspace.",
    highlights: [
      "Click any project in Open incidents by project to filter the table below.",
      "Events with the same fingerprint are grouped into a single incident to reduce alert fatigue.",
      "Open any incident to inspect its deterministic Debug Bundle, logs, and safe reproduction steps.",
      "Select multiple incidents to resolve or reopen them in bulk."
    ],
    docsLinks: [
      { label: "Incidents guide", path: "incidents" },
      { label: "Debug Bundles", path: "bundles" }
    ]
  },
  "/improvements": {
    title: "Improvements",
    summary:
      "Recurring reliability patterns, warning hotspots, and weekly evidence-backed action plans across your workspace.",
    highlights: [
      "Review recurring warning or slow-endpoint hotspots before they turn into full outages.",
      "Switch to Weekly reviews for synthesized priorities and remediation guidance.",
      "Resolve or snooze items once addressed to keep the queue focused."
    ],
    docsLinks: [{ label: "Improvement bundles", path: "bundles/improvement-bundles" }]
  },
  "/health-status": {
    title: "Health Status",
    summary:
      "Live endpoint health and 30-day verified uptime across every monitored project in this workspace.",
    highlights: [
      "Each bar reflects daily check outcomes; maintenance windows are excluded from verified uptime.",
      "Expand a project row to inspect individual health checks and jump directly into its Health view.",
      "Consecutive failures automatically open linked incidents and reuse your project alert rules."
    ],
    docsLinks: [{ label: "Availability checks", path: "availability-checks" }]
  },
  "/projects": {
    title: "Projects",
    summary: "Create, organize, and switch between monitored applications and services.",
    highlights: [
      "Each project owns its own SDK tokens, capture policy, incidents, alerts, health checks, and analytics.",
      "Add an optional website URL or custom logo so projects are instantly recognizable in the sidebar.",
      "Use the sidebar project switcher to jump between projects while staying on the same section."
    ],
    docsLinks: [
      { label: "Projects & services", path: "project-setup/projects-and-services" },
      { label: "SDK reference", path: "sdks" }
    ]
  },
  "/analytics/workspace": {
    title: "Analytics",
    summary:
      "Cross-project product traffic trends and friction opportunities across your workspace.",
    highlights: [
      "Compare sessions, active visitors, page views, and conversions across analytics-enabled projects.",
      "Inspect cross-project opportunities such as funnel drop-offs or friction spikes.",
      "Open a project's Analytics section to inspect journeys, funnels, and generated analytics bundles."
    ],
    docsLinks: [
      { label: "Product analytics", path: "analytics" },
      { label: "Analytics privacy", path: "analytics/privacy" }
    ]
  },
  "/reports": {
    title: "Reports",
    summary:
      "Scheduled and on-demand reliability digests summarizing incidents, uptime, and priorities across selected projects.",
    highlights: [
      "Create recurring weekly or monthly schedules delivered by email or viewed online and as PDF.",
      "Combine multiple projects into a single executive or engineering digest.",
      "Inspect delivery history and linked evidence directly from each completed report."
    ],
    docsLinks: [{ label: "Smart Reports", path: "smart-reports" }]
  },
  "/billing": {
    title: "Billing",
    summary: "Manage your workspace plan, billing interval, allowance units, and monthly usage.",
    highlights: [
      "Projects remain unlimited; allowance units scale your shared monthly ingestion and bundle capacity.",
      "Monitor current-period usage across events, bundles, alerts, health checks, and reports.",
      "Preview upgrades or interval changes before confirming."
    ],
    docsLinks: [{ label: "Billing & allowances", path: "billing" }]
  },
  "/mcp": {
    title: "AI & MCP",
    summary:
      "Connect Gemini, Claude, ChatGPT, coding editors, and CLI agents to DebugBundle via MCP.",
    highlights: [
      "Copy the hosted remote MCP URL to connect web and desktop AI assistants with OAuth 2.1.",
      "Optionally generate a manual OAuth Client ID and Secret for clients that do not support dynamic registration.",
      "Review and revoke active assistant connections at any time without deleting DebugBundle data."
    ],
    docsLinks: [
      { label: "MCP overview", path: "mcp" },
      { label: "Tokens & scopes", path: "security/tokens" }
    ]
  },
  "/access-tokens": {
    title: "Access tokens",
    summary:
      "Personal member tokens used to authenticate the DebugBundle CLI, MCP server, and REST API.",
    highlights: [
      "Tokens are shown in plaintext once at creation and stored hashed at rest.",
      "Scope tokens to read-only or specific permissions when automating with AI agents or CI.",
      "Revoke unused tokens at any time without affecting SDK ingestion."
    ],
    docsLinks: [
      { label: "Tokens & scopes", path: "security/tokens" },
      { label: "CLI workflow", path: "cli" }
    ]
  },
  "/settings": {
    title: "Settings",
    summary:
      "Manage your account profile, organization details, sign-in methods, and account lifecycle controls.",
    highlights: [
      "Keep your profile avatar, email verification, and connected sign-in methods up to date.",
      "Export your account records or manage connected external integrations.",
      "Account deletion requires explicit confirmation and a one-time email verification code."
    ],
    docsLinks: [{ label: "Security overview", path: "security" }]
  },
  "/settings/people": {
    title: "People",
    summary: "Invite organization teammates, adjust workspace roles, and manage ownership.",
    highlights: [
      "Assign Owner, Admin, or Member roles to control billing and project administration.",
      "Resend or revoke pending invitations before they are accepted.",
      "Transfer organization ownership safely with confirmation."
    ],
    docsLinks: [{ label: "Members & access", path: "api/members" }]
  },
  "/settings/referrals": {
    title: "Referrals",
    summary: "Share DebugBundle with new customers and track referral attribution and payouts.",
    highlights: [
      "Share your referral link and monitor attributed sign-ups and conversions.",
      "Configure payout preferences to receive earned referral balances."
    ],
    docsLinks: [{ label: "Referral programme", path: "referrals" }]
  },
  "/internal/analytics": {
    title: "Internal Analytics",
    summary: "Operator-only aggregate product adoption, ingestion health, and retention metrics.",
    highlights: [
      "All time windows use UTC boundaries for consistent cross-environment comparisons.",
      "Review malformed ingestion rejections and adoption signals without customer PII."
    ]
  },
  "/internal/programmes": {
    title: "Programmes & offers",
    summary: "Operator-only management of referral agreements and introductory billing offers.",
    highlights: [
      "Define versioned offer terms while preserving recorded commitments for existing customers."
    ]
  },
  "/internal/maintenance": {
    title: "Maintenance",
    summary: "Operator-only platform maintenance windows for availability checks.",
    highlights: [
      "Health checks continue running during maintenance, but outcomes are excluded from verified uptime.",
      "Checks during active maintenance cannot open or resolve availability incidents."
    ]
  }
};

const PROJECT_SECTION_HELP: Record<string, PageHelpEntry> = {
  overview: {
    title: "Project overview",
    summary:
      "Live incident pulse, 7-day trend charts, uptime strip, and setup coverage for this project.",
    highlights: [
      "Review active incidents, today's activity, health status, and regressions for this project.",
      "Inspect the 30-day verified uptime bar and security summary at a glance.",
      "Verify which capture, alerting, and automation surfaces are configured below."
    ],
    docsLinks: [
      { label: "Projects & services", path: "project-setup/projects-and-services" },
      { label: "How DebugBundle works", path: "how-it-works" }
    ]
  },
  incidents: {
    title: "Project incidents",
    summary: "Grouped runtime failures and availability incidents scoped to this project.",
    highlights: [
      "Filter by status, environment, or service to focus on active regressions.",
      "Open an incident to inspect its deterministic Debug Bundle, stack frames, and logs.",
      "Promote noisy recurring browser or client errors into capture rules right from an incident."
    ],
    docsLinks: [{ label: "Incidents guide", path: "incidents" }]
  },
  bundles: {
    title: "Debug Bundles",
    summary:
      "Deterministic, redacted diagnostic bundles generated automatically from project incidents.",
    highlights: [
      "Each bundle packages error context, stack traces, recent logs, and reproduction hints.",
      "Secrets and PII are redacted before storage so bundles are safe to share with agents or teammates.",
      "Download JSON bundles or fetch them directly through the CLI and MCP server."
    ],
    docsLinks: [
      { label: "Debug Bundles", path: "bundles" },
      { label: "Bundle schema", path: "bundles/schema" }
    ]
  },
  improvements: {
    title: "Project improvements",
    summary: "Proactive reliability improvements and warning hotspots detected for this project.",
    highlights: [
      "Surface repeated warning logs, slow patterns, and recurring non-fatal errors.",
      "Open any item to inspect its improvement bundle and evidence summary."
    ],
    docsLinks: [{ label: "Improvement bundles", path: "bundles/improvement-bundles" }]
  },
  health: {
    title: "Health checks",
    summary: "Scheduled HTTP availability checks and optional public status page for this project.",
    highlights: [
      "Poll critical endpoints on an interval and open standard incidents when failures cross your threshold.",
      "Inspect 30-day daily uptime rollups and recent probe results.",
      "Publish a clean public status page from the Public status button."
    ],
    docsLinks: [{ label: "Availability checks", path: "availability-checks" }]
  },
  security: {
    title: "Application security",
    summary:
      "Runtime security watch findings detected from suspicious request patterns on this project.",
    highlights: [
      "Review open findings prioritized by severity and confidence.",
      "Triage, acknowledge, or resolve findings directly from the detail view."
    ],
    docsLinks: [{ label: "Application security", path: "application-security" }]
  },
  analytics: {
    title: "Project analytics",
    summary:
      "Privacy-first product usage metrics, routes, funnels, user flows, and friction opportunities.",
    highlights: [
      "Track sessions, active visitors, page views, conversions, devices, and referrers.",
      "Configure saved funnels and multi-step flows to pinpoint drop-off steps.",
      "Generate bounded analytics bundles for deep agent-assisted investigation."
    ],
    docsLinks: [
      { label: "Product analytics", path: "analytics" },
      { label: "Analytics privacy", path: "analytics/privacy" }
    ]
  },
  alerts: {
    title: "Alert rules",
    summary: "Route incident lifecycle notifications to email, Slack, or custom webhook endpoints.",
    highlights: [
      "Filter rules by environment, service, minimum severity, or incident lifecycle event.",
      "Configure cooldown windows to prevent duplicate alert storms.",
      "Send test deliveries to verify destination configuration."
    ],
    docsLinks: [{ label: "Alert rules", path: "alerts" }]
  },
  webhooks: {
    title: "Webhooks",
    summary:
      "HMAC-SHA256 signed event webhooks for triggering external workflows and CI/agent pipelines.",
    highlights: [
      "Subscribe to bundle creation, incident lifecycle, and verification events.",
      "Verify every delivery using the signing secret shown at creation.",
      "Inspect delivery logs and retry failed payloads."
    ],
    docsLinks: [
      { label: "Webhooks guide", path: "webhooks" },
      { label: "Signature verification", path: "webhooks/verification" }
    ]
  },
  probes: {
    title: "Diagnostic probes",
    summary: "Time-boxed live diagnostic probes for capturing targeted runtime traces on demand.",
    highlights: [
      "Activate bounded label patterns for a specific service and environment without redeploying.",
      "Probes automatically expire after their configured window to avoid ongoing overhead."
    ],
    docsLinks: [{ label: "Diagnostic probes", path: "probes" }]
  },
  github: {
    title: "GitHub automation",
    summary:
      "Connect a GitHub repository and dispatch workflows automatically on matching bundles.",
    highlights: [
      "Link this project to its repository to trigger automated triage or fix pipelines.",
      "Review recent dispatch deliveries and retry any failed runs."
    ],
    docsLinks: [{ label: "Agent workflows", path: "agent-workflows" }]
  },
  tokens: {
    title: "SDK tokens",
    summary:
      "Write-only ingestion tokens used by DebugBundle SDKs and browser relays to send events.",
    highlights: [
      "Project tokens can only ingest events and can never read incidents or account settings.",
      "Restrict browser tokens with Allowed Origins to prevent unauthorized cross-origin ingestion.",
      "Rotate or revoke tokens anytime without losing historical data."
    ],
    docsLinks: [
      { label: "Tokens & security", path: "security/tokens" },
      { label: "SDK setup", path: "sdks" }
    ]
  },
  members: {
    title: "Project members",
    summary: "Share this project with collaborators and manage per-project roles and invitations.",
    highlights: [
      "Invite teammates with Admin, Member, or Viewer permissions scoped to this project.",
      "Resend or cancel pending invitations and revoke access at any time."
    ],
    docsLinks: [{ label: "Members & access", path: "api/members" }]
  },
  settings: {
    title: "Project settings",
    summary:
      "Configure project identity, logo, capture policy, Noise Shield, notifications, and retention.",
    highlights: [
      "Edit the project name, slug, website URL, logo, color tag, and default environment.",
      "Tune Capture Policy, Noise Shield, and Capture Rules to filter out noisy third-party traffic.",
      "Manage weekly digests, Smart Improvements, and Analytics settings in one place."
    ],
    docsLinks: [
      { label: "Capture policy", path: "capture-policy" },
      { label: "Managing noise", path: "managing-noise" }
    ]
  }
};

export function resolvePageHelp(pathname: string, pageDescription?: string | null): PageHelpEntry {
  const cleanPath = pathname.replace(/\/$/, "") || "/";

  let base: PageHelpEntry;
  if (isProjectPathname(cleanPath)) {
    const section = resolveProjectSection(cleanPath);
    base = PROJECT_SECTION_HELP[section] ?? PROJECT_SECTION_HELP["overview"]!;
  } else if (cleanPath.startsWith("/analytics/workspace")) {
    base = WORKSPACE_HELP["/analytics/workspace"]!;
  } else if (cleanPath.startsWith("/improvements")) {
    base = WORKSPACE_HELP["/improvements"]!;
  } else if (cleanPath.startsWith("/reports")) {
    base = WORKSPACE_HELP["/reports"]!;
  } else if (cleanPath.startsWith("/incidents")) {
    base = WORKSPACE_HELP["/incidents"]!;
  } else if (cleanPath.startsWith("/settings/referrals")) {
    base = WORKSPACE_HELP["/settings/referrals"]!;
  } else if (cleanPath.startsWith("/settings/people")) {
    base = WORKSPACE_HELP["/settings/people"]!;
  } else {
    base = WORKSPACE_HELP[cleanPath] ?? {
      title: "DebugBundle",
      summary: "Runtime error monitoring, deterministic Debug Bundles, and product analytics.",
      highlights: [
        "Switch between workspace-wide views and project-specific sections from the sidebar.",
        "Open Documentation for SDK, CLI, MCP, and API references."
      ],
      docsLinks: [{ label: "Documentation", path: "" }]
    };
  }

  const trimmedDescription = pageDescription?.trim();
  if (trimmedDescription && trimmedDescription.length > 0) {
    return {
      ...base,
      summary: trimmedDescription
    };
  }

  return base;
}
