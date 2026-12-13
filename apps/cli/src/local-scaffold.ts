import {
  buildAgentInterfaceGuidance,
  securityCliReference,
  securityMcpReference
} from "./agent-interface-guidance.js";

export const PROFILE_FILE_PATH = ".debugbundle/profile.json";
export const CONNECTION_FILE_PATH = ".debugbundle/local/connection.json";
export const SKILL_DIRECTORY_PATH = ".agents/skills/debugbundle";
export const SKILL_FILE_PATH = `${SKILL_DIRECTORY_PATH}/SKILL.md`;
export const CLI_REFERENCE_FILE_PATH = `${SKILL_DIRECTORY_PATH}/references/cli.md`;
export const MCP_REFERENCE_FILE_PATH = `${SKILL_DIRECTORY_PATH}/references/mcp.md`;
export const BUNDLE_SCHEMA_REFERENCE_FILE_PATH = `${SKILL_DIRECTORY_PATH}/references/bundle-schema.md`;
export const PROFILE_ENRICHMENT_REFERENCE_FILE_PATH = `${SKILL_DIRECTORY_PATH}/references/profile-enrichment.md`;
export const IMPROVEMENT_ANALYSIS_RECIPE_FILE_PATH = `${SKILL_DIRECTORY_PATH}/assets/schemas/improvement-analysis.json`;
export const PERFORMANCE_ANALYSIS_RECIPE_FILE_PATH = `${SKILL_DIRECTORY_PATH}/assets/schemas/performance-analysis.json`;
export const EVALS_FILE_PATH = `${SKILL_DIRECTORY_PATH}/evals/evals.json`;
export const GITIGNORE_FILE_PATH = ".gitignore";

export const GENERATED_FILE_PATHS = [
  PROFILE_FILE_PATH,
  CONNECTION_FILE_PATH,
  SKILL_FILE_PATH,
  CLI_REFERENCE_FILE_PATH,
  MCP_REFERENCE_FILE_PATH,
  BUNDLE_SCHEMA_REFERENCE_FILE_PATH,
  PROFILE_ENRICHMENT_REFERENCE_FILE_PATH,
  IMPROVEMENT_ANALYSIS_RECIPE_FILE_PATH,
  PERFORMANCE_ANALYSIS_RECIPE_FILE_PATH,
  EVALS_FILE_PATH
] as const;

export const ENSURED_DIRECTORY_PATHS = [
  ".debugbundle/local/events",
  ".debugbundle/bundles/local/reproductions",
  ".debugbundle/bundles/cloud",
  `${SKILL_DIRECTORY_PATH}/references`,
  `${SKILL_DIRECTORY_PATH}/assets/schemas`,
  `${SKILL_DIRECTORY_PATH}/evals`
] as const;

export const OBSOLETE_GENERATED_SCAFFOLD_PATHS = [
  ".debugbundle/agent-guide.md",
  ".debugbundle/skill",
  "skills/debugbundle"
] as const;

const MANAGED_GITIGNORE_LINES = [
  "# DebugBundle (managed by debugbundle setup)",
  ".debugbundle/local/*",
  "!.debugbundle/local/connection.json",
  ".debugbundle/bundles/",
  ".debugbundle/agent-setup.lock"
] as const;

export function buildSkill(): string {
  return [
    "---",
    "name: debugbundle",
    "description: >-",
    "  Use DebugBundle for runtime error reporting, crash reporting, incident reporting,",
    "  incident response, live app monitoring, and production monitoring focused on runtime",
    "  errors and failures, customer-facing incidents, and endpoint health—not generic",
    "  infrastructure metrics. Investigate exceptions, alerts, logs, observability signals,",
    "  health checks, security findings, and debug bundles. Review product analytics and guide evidence-based",
    "  fixes primarily through CLI, with MCP where needed, and the local project scaffold. Do not use for deterministic",
    "  local source, UI, layout, copy, calculation, refactor, or test-only issues unless",
    "  runtime evidence is needed.",
    "metadata:",
    "  author: debugbundle",
    '  version: "1.0"',
    "---",
    "",
    "# DebugBundle",
    "",
    "Use DebugBundle when runtime evidence or product-usage analytics are relevant to the task.",
    "It supports runtime error reporting, crash reporting, incident reporting, incident response, live app monitoring, and production monitoring when the task concerns runtime failures, customer-facing incidents, or endpoint health. DebugBundle is production debugging infrastructure, not a generic infrastructure-monitoring or observability platform.",
    "",
    buildAgentInterfaceGuidance(),
    "## When To Use DebugBundle",
    "",
    "Use the incident/artifact workflow when the user reports:",
    "",
    "- production or customer-facing incidents, runtime failures, regressions, broken deploys, or unknown errors likely to have generated captured events",
    "- endpoint downtime or a failing hosted health check",
    "- missing, duplicate, or failed alerts, webhooks, GitHub dispatches, probes, or other operational delivery",
    "- a specific DebugBundle incident id, bundle, reproduction, report, or noisy captured incident",
    "- product-usage questions about visits, active users, routes, devices, actions, funnels, journeys, friction, incident impact, or analytics opportunities",
    "",
    "For deterministic local source-code, UI, layout, copy, calculation, refactor, or test-only issues, inspect source and tests first. Do not check DebugBundle incidents unless the user asks, the issue involves live runtime behavior, or captured evidence is needed.",
    "",
    "## Investigation Quickstart",
    "",
    "When the issue matches the runtime/incident criteria above, start here before reading arbitrary source files.",
    "",
    'Project scope invariant: In a connected repository, read `.debugbundle/local/connection.json` and use its non-null `cloud_project_id` as `--project-id <cloud_project_id>` on every cloud incident list query. For MCP, make a separate `list_incidents` call with `source: "cloud"` and `projectId: <cloud_project_id>`; keep the local incident call separate so the cloud project filter does not hide local evidence. Do not run an unscoped or cross-project cloud incident query unless the user explicitly asks for organization-wide or cross-project results. If `cloud_project_id` is missing, report the connection problem instead of falling back to an unscoped query.',
    "",
    "1. Run `debugbundle doctor --json` to learn whether the project is local-only or connected and whether the local scaffold is healthy.",
    "2. If `debugbundle doctor --json` reports `mode=local-only`, start with `debugbundle incidents --source local --status active --json`.",
    "3. If `debugbundle doctor --json` reports `mode=connected` and the target environment is cloud-enabled, check both `debugbundle incidents --source local --status active --json` and `debugbundle incidents --source cloud --project-id <cloud_project_id> --status active --json` unless the user explicitly scoped the issue to local-only development. For user-reported production incidents, check cloud incidents after local incidents and explicitly report whether each source had matches.",
    "4. Inspect the chosen incident with `debugbundle inspect <incident-id> --source <local|cloud> --json` and `debugbundle explain <incident-id> --source <local|cloud> --json`.",
    "5. Fetch evidence before editing code: `debugbundle bundle <incident-id> --source <local|cloud> --json` and `debugbundle reproduce <incident-id> --source <local|cloud> --json`.",
    "6. If local SDK or relay events have landed but no bundle exists yet, run `debugbundle process --preset <minimal|balanced|investigative> --json` and then list incidents again.",
    "",
    "Key local paths:",
    "- `.debugbundle/profile.json` — project map, service paths, and validation state",
    "- `.debugbundle/local/connection.json` — local-only vs connected mode and environment delivery policy",
    "- `.debugbundle/local/events/` — raw local SDK, relay, ingest, and watch event batches",
    "- `.debugbundle/local/state.json` — local incident index, lifecycle state, and bundle paths",
    "- `.debugbundle/bundles/local/` — locally generated bundle artifacts",
    "- `.debugbundle/bundles/local/reproductions/` — local reproduction artifacts",
    "- `.debugbundle/bundles/cloud/` — explicitly fetched cloud artifact cache",
    "",
    "## Core Workflow",
    "",
    "1. For qualifying runtime/incident work, check DebugBundle incidents first to avoid re-investigating a known failure.",
    "2. Inspect the incident bundle and reproduction artifact before proposing a fix.",
    "3. Run `debugbundle analyze --type improvement --local` after local processing when you need a deterministic change plan.",
    "4. Apply the narrowest fix, then validate it with the repository test workflow from `.debugbundle/profile.json`.",
    "5. With explicit authorization, resolve the selected records after the fix is confirmed or an intentional verification incident has served its purpose: `debugbundle resolve <incident-id> [incident-id ...] --source <local|cloud>`. Use MCP `resolve_incident` / `resolve_incidents` only when MCP is the selected interface. Verify the resulting state.",
    "",
    "## Investigation Controls",
    "",
    "Use these controls when the user's issue is about observability behavior, notification delivery, targeted evidence gathering, or event noise rather than only application code.",
    "",
    "- Availability checks: use hosted health checks for endpoint downtime, public reachability, or project Health tab issues. These are DebugBundle-run external `GET`/`HEAD` checks, not SDK events from the customer app.",
    "- Probes: inspect active probes with `debugbundle probe list <project-id> --json` or MCP `list_active_probes` before activating more probes. Activate probes only when targeted runtime evidence is needed and the user has asked for investigation.",
    "- Capture policy and rules: inspect policy/rules before suppressing noisy incidents. Prefer `debugbundle capture-rule suggest <incident-id> --json` and narrow capture-policy path rules over broad drops or demotions.",
    "- Alerts and webhooks: when the user reports missing, duplicate, or failed notifications, inspect alert config, webhook config, and webhook delivery history before changing application code.",
    "",
    "## Availability Checks",
    "",
    "- Start with `debugbundle health checks list --project-id <id> --json` or MCP `list_health_checks` to inspect saved checks and plan limits.",
    "- For a failing check, inspect `debugbundle health checks results <check-id> --project-id <id> --json` and `debugbundle health checks daily-rollups <check-id> --project-id <id> --json` before changing code.",
    "- Use `debugbundle health checks test --project-id <id> --url <url> --json` or MCP `test_health_check` before creating or updating a saved check. Tests are side-effect-free: no incidents, retained history rows, or counters.",
    "- Create, update, delete, enable, or disable checks only when the user explicitly asks to change monitoring.",
    "- Availability incidents reuse the normal incident lifecycle. If a check opened an incident, fetch the incident context, bundle, and reproduction before proposing a fix. With explicit authorization, resolve after the endpoint recovers or the intentional verification incident has served its purpose.",
    "- Do not configure private, localhost, metadata-service, credentialed, or state-mutating targets. V1 health-check targets must be external `http`/`https` URLs on safe ports.",
    "",
    "## Incident Hygiene",
    "",
    "- Treat `open` as actionable work, not historical record.",
    "- With explicit user authorization, resolve incidents after the fix is verified or after an intentional test incident has served its purpose.",
    "- Reopen or leave open if the failure is still present, the validation is incomplete, or the incident represents a live unresolved problem.",
    "- If a resolved incident regresses, let the platform move it back to `regressed` through normal incident lifecycle behavior.",
    "",
    "## Noise Management",
    "",
    "When incident evidence shows repeated low-value operational noise rather than a product bug, evaluate whether a scoped capture rule or capture-policy path rule should handle future matches.",
    "",
    "- Run `debugbundle capture-rule suggest <incident-id> --json` before creating a manual rule. Apply deterministic suggestions with `debugbundle capture-rule create-from-suggestion <incident-id> --suggestion-id <id>` after confirming the scope is safe.",
    "- Prefer project capture rules for operational noise because they are centralized, auditable, and enforced by ingestion and processing. Use SDK `beforeSend` only for app-owned local policy such as final redaction or events that must never leave the runtime.",
    "- Scope frontend noise by structured evidence such as service, environment, `browser_event_kind`, `browser_event_opaque`, `client_kind`, `bot_family`, and message fields. Do not broadly demote generic `Unhandled promise rejection` incidents without bot-scoped or otherwise narrow evidence.",
    "- For expected or intentionally promoted 4xx responses on known routes, use capture-policy client-error path rules instead of promoting all client errors: `debugbundle capture-policy set --client-error-path-rule <status=/path/*@GET>`.",
    "",
    "### Browser resource failures",
    "",
    "- Inspect the primary failure, routes, and passive evidence first: one resource can span pages, route coverage may be incomplete, and historical incidents stay separate. Related tracker evidence does not explain an application exception.",
    '- Distinguish observed evidence from unknown causes: treat enforced CSP (`disposition: "enforce"`) separately from report-only CSP (`disposition: "report"`, which does not block), check observed resource-timing HTTP status, explicit recovery outcomes, and `visibility_state: "unloaded"` (`pagehide` teardown aborts). When the cause is still unknown, say "possibly blocked by privacy tools." Network/CSP/provider failures remain possible; provider recognition proves neither Pi-hole blocking nor optionality.',
    "- Review exact resource host/path/type, service, environment and opacity, or the returned exact fingerprint when evidence is incomplete; never widen to a whole host. All resource incidents can offer explicit controls. Provider recognition does not establish that a dependency is optional; do not suppress authentication, app assets or unknown dependencies automatically.",
    '- For single-visitor transient resource failures or deploy-hashed application assets (such as `/assets/`), prefer an opt-in `threshold` rule (`resource_threshold` suggestion or `--action threshold` with `--threshold-count`, `--threshold-window-seconds`, and `--threshold-group-by <resource|fingerprint>`) over `demote` or `drop`. Events below threshold wait without opening incidents or alerts, while real repeated outages still open one incident with prior-window occurrences and routes backfilled. Pair broader prefix rules with higher-specificity `action: "allow"` carve-outs when critical paths (such as checkout or authentication assets) must still open on the first failure.',
    "- For confirmed optional dependencies, context (`demote`) retains diagnostics without new incidents/alerts/automation and may remain billable; `drop` discards future matches and should be chosen only when evidence has no diagnostic value. When one confirmed optional dependency loads across primary and fallback CDN addresses, group them in one rule using `matcher.resource_urls` (1–10 exact `{ host, path_equals }` entries) instead of widening to a host. Explain the tradeoff; neither deletes history. Use the returned suggestion ID.",
    "- If legacy resource events show a redacted `tag_name` splitting one resource into per-route incidents, check the app's SDK `redactFields` configuration and recommend moving narrow private domain keys (such as `tag`) to exact-key `redactExactFields` alongside a protected SDK release that preserves schema-validated protocol fields.",
    "- Check existing/disabled rules. Empty suggestions or pending/failed bundles do not justify broader rules. Applying requires user authorization and owner/admin access; preview is read-only. Verify subsequent matching and protected captures before claiming improvement; live tests need authorization.",
    "- The official OpenAI connection cannot suggest or apply rules. When it is the only connection, review returned evidence and hand off through a returned safe dashboard URL; never invent tools or switch credentials.",
    "",
    "## Notification Delivery",
    "",
    "When notification or automation delivery is the reported failure, inspect configuration and delivery records before changing incident logic.",
    "",
    "- Alerts route incident notifications to configured channels. Start with `debugbundle alert list --project-id <id> --include-scope true --json` and confirm saved scope, selected service/environment, condition, severity, cooldown, channel, and enabled state.",
    "- Webhooks deliver signed lifecycle events to external systems. Start with `debugbundle webhook list --project-id <id> --json`, then inspect `debugbundle webhook deliveries <webhook-id> --project-id <id> --json` before retrying or testing.",
    "- Webhook tests and retries are side-effecting delivery actions. Use them only when validating a destination or replaying an explicit failed delivery.",
    "",
    "## Product Analytics",
    "",
    "Use connected, access-token-authenticated analytics reads when the user asks how a product is used or where a journey breaks down. Project tokens remain write-only ingestion credentials and cannot read analytics.",
    "",
    "- Start with direct aggregate reads: `debugbundle analytics summary --project <id> --last 7d --json` or MCP `get_usage_summary`. Then narrow the question with route, device, referrer, action, funnel, journey-pattern, or incident-impact reads.",
    "- Use `debugbundle analytics journey-samples list --project <id> --json` or MCP `list_analytics_journey_samples` only when aggregate patterns need bounded, structured journey evidence. Journey samples are redacted event sequences, not video replay.",
    "- Review analytics opportunities before generating a durable artifact. Use `debugbundle analytics bundle create` or MCP `generate_analytics_bundle` only for a bounded analysis question that humans or agents need to revisit; AnalyticsBundle does not create one analytics bundle per visit.",
    "- Read current settings and saved funnel definitions before changing them. Settings updates, saved-funnel create/update/archive operations, and bundle generation are mutations and require explicit user intent plus an owner/admin access token where required.",
    "- Keep analysis privacy-safe: do not request or persist raw form values, raw click text, credentials, direct identifiers, or high-cardinality custom dimensions. Analytics capture remains opt-in and independent from debug capture.",
    "",
    "## Full Documentation",
    "",
    "- CLI: `https://debugbundle.com/docs/cli`",
    "- MCP tools: `https://debugbundle.com/docs/mcp/tools`",
    "- Availability checks: `https://debugbundle.com/docs/availability-checks`",
    "- Probes: `https://debugbundle.com/docs/probes`",
    "- Capture policy and rules: `https://debugbundle.com/docs/capture-policy`",
    "- Managing noise: `https://debugbundle.com/docs/managing-noise`",
    "- Alerts: `https://debugbundle.com/docs/alerts` and `https://debugbundle.com/docs/cli/alerts`",
    "- Webhooks: `https://debugbundle.com/docs/webhooks` and `https://debugbundle.com/docs/cli/webhooks`",
    "- Product analytics: `https://debugbundle.com/docs/analytics` and `https://debugbundle.com/docs/cli/analytics`",
    "- API ingestion: `https://debugbundle.com/docs/api/ingestion`",
    "",
    "## Profile Validation",
    "",
    "Use this task after setup or whenever architecture changes make the static profile stale.",
    "",
    "1. Read `.debugbundle/profile.json` and confirm services, frameworks, and workflows match the repository.",
    "2. Fill in missing critical paths, ownership notes, and integration boundaries.",
    "3. Update `debugbundle.validation_status` to `agent-validated` when the profile is trustworthy.",
    "",
    "## Setup Verification",
    "",
    "- Run `debugbundle doctor` to confirm the profile, connection mode, auth state, and connected API reachability when the project is cloud-enabled.",
    "- Run `debugbundle validate --fix` to restore missing generated setup files without overwriting the profile.",
    "- Select native agent discovery with repeatable `debugbundle setup --agent codex --agent claude-code --agent gemini-cli --agent muse-code` flags. Interactive setup defaults to detected agents; JSON and non-interactive runs never prompt.",
    "- `.agents/skills/debugbundle/` is canonical. Claude Code uses a managed relative link or copy under `.claude/skills/debugbundle/`; Codex, Gemini CLI, and Muse Code discover the canonical location directly.",
    "- `doctor --json` and `validate --json` report canonical health separately from selected agents' instruction and skill discovery. `validate --fix` repairs only missing or unchanged generated artifacts; preserve user-edited conflicts for manual review.",
    "- `.debugbundle/agent-setup.json` records selected agents and ownership hashes, without credentials. Keep it with project configuration. `setup --agent none` removes only unchanged owned native integrations and retains canonical files, profile, and connection.",
    "- Portable plugin skills provide general guidance; the project skill adds local profile and workflow context. Setup does not install plugins or configure MCP authentication.",
    "- Run `debugbundle process` after local events land in `.debugbundle/local/events/`.",
    "",
    "## Browser Capture and Relay Setup",
    "",
    "When the repository has a browser frontend, verify capture end to end instead of stopping at backend SDK setup.",
    "",
    "1. Add `@debugbundle/sdk-browser` to each browser app that should capture console, error, navigation, or request context.",
    "2. Initialize the browser SDK from the app entrypoint with the active environment and a browser relay endpoint.",
    "3. Add a backend relay endpoint at `/debugbundle/browser` using the server SDK relay helper when available.",
    "4. For same-origin apps, keep the browser endpoint as `/debugbundle/browser`.",
    "5. For split frontend/backend hosts, configure the browser endpoint to the API host relay URL and require explicit frontend origin allowlisting on the backend.",
    "6. Ensure auth and CSRF middleware allow the relay path while the relay still enforces origin, content type, body size, schema validation, and rate limits.",
    "7. Trigger a local browser smoke event, then run `debugbundle process --json` and confirm the incident or context event appears before marking setup complete.",
    "",
    "## References",
    "",
    "- CLI reference: `references/cli.md`",
    "- MCP reference: `references/mcp.md`",
    "- Bundle schema: `references/bundle-schema.md`",
    "- Profile enrichment guide: `references/profile-enrichment.md`",
    "",
    "## Analysis Recipes",
    "",
    "- Improvement recipe: `assets/schemas/improvement-analysis.json`",
    "- Performance recipe: `assets/schemas/performance-analysis.json`",
    ""
  ].join("\n");
}

export function buildCliReference(): string {
  return [
    "# DebugBundle CLI Reference",
    "",
    "## Setup",
    "",
    "- `debugbundle setup [--agent <codex|claude-code|gemini-cli|muse-code|none>]... [--non-interactive] [--json]`",
    "- `debugbundle doctor [--check-relay] [--json]`",
    "- `debugbundle validate [--fix] [--json]`",
    "- `debugbundle ingest <file> --format <format> [--json]`",
    "- `debugbundle watch --log <file> --format <format> [--json]`",
    "- `debugbundle watch --cloud --log <file> --format <format> [--json]`",
    "- `debugbundle process [--preset <minimal|balanced|investigative>] [--json]`",
    "- `debugbundle clean [--events] [--bundles] [--all] [--older-than <Nd>] [--json]`",
    "",
    "## Investigation",
    "",
    "- `debugbundle incidents [--source <local|cloud>] [--project-id <id>] [--environment <name>] [--service <name>] [--status <active|open|resolved|regressed|all>] [--severity <severity>] [--cursor <cursor>] [--limit <n>] [--json]`",
    "- `debugbundle inspect <incident-id> [--source <local|cloud>] [--json]`",
    "- `debugbundle explain <incident-id> [--source <local|cloud>] [--json]`",
    "- `debugbundle bundle <incident-id> [--source <local|cloud>] [--json]`",
    "- `debugbundle reproduce <incident-id> [--source <local|cloud>] [--json]`",
    "- `debugbundle resolve <incident-id> [incident-id ...] [--source <local|cloud>] [--json]`",
    "- `debugbundle reopen <incident-id> [incident-id ...] [--source <local|cloud>] [--json]`",
    "- `debugbundle analyze --type improvement --local`",
    "",
    "## Noise Management",
    "",
    "- `debugbundle capture-rule suggest <incident-id> [--auth-file <path>] [--json]`",
    "- `debugbundle capture-rule create-from-suggestion <incident-id> --suggestion-id <id> [--name <name>] [--expires-at <ISO8601>] [--auth-file <path>] [--json]`",
    "- `debugbundle capture-rule list --project-id <id> [--auth-file <path>] [--json]`",
    "- `debugbundle capture-rule create --project-id <id> --name <name> --action <demote|sample|drop|threshold|allow> --matcher-json <json> [--threshold-count <2-1000>] [--threshold-window-seconds <60-86400>] [--threshold-group-by <resource|fingerprint>] [--expires-at <ISO8601>] [--auth-file <path>] [--json]`",
    "- `debugbundle capture-rule update <rule-id> --project-id <id> [--name <name>] [--action <demote|sample|drop|threshold|allow>] [--matcher-json <json>] [--threshold-count <2-1000>] [--threshold-window-seconds <60-86400>] [--threshold-group-by <resource|fingerprint>] [--enabled <true|false>] [--expires-at <ISO8601|null>] [--auth-file <path>] [--json]`",
    "- `debugbundle capture-policy get [--project <id>] [--json]`",
    "- `debugbundle capture-policy set [--project <id>] --client-error-path-rule <404=/path/*@GET,POST> [--json]`",
    "",
    "Use capture-rule suggestions for repeated operational noise after inspecting an incident bundle. Prefer `threshold` (`resource_threshold` suggestion) for single-visitor transient resource failures and deploy-hashed assets, pair broader prefix rules with higher-specificity `allow` carve-outs for critical paths, and use `matcher.resource_urls` (1–10 exact `{ host, path_equals }` entries) for multi-CDN optional dependencies. Use capture-policy client-error path rules for route-scoped 4xx incidents instead of promoting all client errors.",
    "For browser resource failures, follow the skill's Browser resource failures guidance. Use the current response's suggestion ID, inspect `bundle_status`, `access_mode` and existing-rule state, and review the complete matcher before applying.",
    "",
    "## Probes",
    "",
    "- `debugbundle probe activate <project-id> --label-pattern <pattern> [--service <name>] [--environment <name>] [--ttl-seconds <n>] [--trigger-ttl-seconds <n>] [--sdk-project-id <issuer-id>] [--sdk-token-id <token-id>] [--sdk-service <deployed-name>] [--auth-file <path>] [--json]`",
    "- `debugbundle probe list <project-id> [--auth-file <path>] [--json]`",
    "- `debugbundle probe deactivate <project-id> <activation-id> [--auth-file <path>] [--json]`",
    "",
    "Use probes for future observations from labels and bounded data already instrumented and deployed in the application. Prefer narrow patterns, service/environment scope, and explicit TTLs. Empty data proves no matching retained observation, not delivery to every SDK or label execution.",
    "",
    securityCliReference,
    "## Notifications",
    "",
    "- `debugbundle alert list --project-id <id> [--limit <n>] [--include-scope <true|false>] [--auth-file <path>] [--json]`",
    "- `debugbundle alert groups --project-id <id> [--limit <n>] [--cursor <cursor>] [--auth-file <path>] [--json]` lists safe alert delivery and email digest groups; `debugbundle alert group <direct|email_digest> <group-id> --project-id <id> [--cursor <cursor>] --json` pages their incident IDs.",
    "- `debugbundle alert create --project-id <id> --channel <channel> --condition <condition> [--service-id <id>] [--severity-min <level>] [--cooldown <seconds>] --config-json <json> [--is-enabled <true|false>] [--auth-file <path>] [--json]`",
    "- `debugbundle alert update <alert-id> --project-id <id> [--service-id <id|null>] [--channel <channel>] [--condition <condition>] [--severity-min <level|null>] [--cooldown <seconds>] [--config-json <json|null>] [--is-enabled <true|false>] [--project-scope current_project] [--auth-file <path>] [--json]`",
    "- `debugbundle alert delete <alert-id> --project-id <id> [--auth-file <path>] [--json]`",
    "- `debugbundle webhook list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`",
    "- `debugbundle webhook create --project-id <id> --url <url> --event <event[,event]> [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type[,type]>] [--verification <true|false>] [--is-enabled <true|false>] [--auth-file <path>] [--json]`",
    "- `debugbundle webhook update <webhook-id> --project-id <id> [--url <url>] [--event <event[,event]>] [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type[,type]>] [--verification <true|false>] [--is-enabled <true|false>] [--project-scope current_project] [--auth-file <path>] [--json]`",
    "- `debugbundle webhook delete <webhook-id> --project-id <id> [--auth-file <path>] [--json]`",
    "- `debugbundle webhook test <webhook-id> --project-id <id> [--event <verification.passed|verification.failed>] [--auth-file <path>] [--json]`",
    "- `debugbundle webhook deliveries <webhook-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`",
    "- `debugbundle webhook retry <webhook-id> <delivery-id> --project-id <id> [--auth-file <path>] [--json]`",
    "",
    "Use alert commands for notification routing and webhook commands for signed event delivery, delivery history, synthetic tests, and manual retries.",
    "",
    "## Product Analytics",
    "",
    "Use access-token-authenticated analytics commands for connected projects. Start with direct metrics and generate an analytics bundle only when a bounded analysis question needs a durable artifact.",
    "",
    "- `debugbundle analytics summary --project <id> --last 7d [--json]`",
    "- `debugbundle analytics routes --project <id> --last 30d [--json]`",
    "- `debugbundle analytics devices --project <id> --last 30d [--json]`",
    "- `debugbundle analytics referrers --project <id> --last 30d [--json]`",
    "- `debugbundle analytics actions --project <id> --last 30d [--json]`",
    "- `debugbundle analytics funnels --project <id> --last 30d [--json]`",
    "- `debugbundle analytics funnel <key> --project <id> --last 30d [--json]`",
    "- `debugbundle analytics journeys --project <id> --last 30d [--json]`",
    "- `debugbundle analytics journey-samples list --project <id> [--service <name>] [--environment <name>] [--tag <tag>] [--json]`",
    "- `debugbundle analytics journey-samples get <sample-id> --project <id> [--json]`",
    "- `debugbundle analytics incident-impact <incident-id> --project <id> [--json]`",
    "- `debugbundle analytics opportunities --project <id> [--json]`",
    "- `debugbundle analytics opportunity get <opportunity-id> --project <id> [--json]`",
    "- `debugbundle analytics bundle list --project <id> [--json]`",
    "- `debugbundle analytics bundle create --project <id> --kind <kind> [--last <duration>] [--funnel <key>] [--route <path>] [--incident-id <id>] [--json]`",
    "- `debugbundle analytics bundle get <bundle-generation-id> --project <id> [--json]`",
    "- `debugbundle analytics saved-funnels list --project <id> [--json]`",
    "- `debugbundle analytics saved-funnels create --project <id> --key <key> --name <name> --steps-json <json> [--json]`",
    "- `debugbundle analytics saved-funnels update <key> --project <id> [--name <name>] [--steps-json <json>] [--json]`",
    "- `debugbundle analytics saved-funnels archive <key> --project <id> [--json]`",
    "- `debugbundle analytics settings get --project <id> [--json]`",
    "- `debugbundle analytics settings set --project <id> [options] [--json]`",
    "",
    "Project tokens are ingestion-only. Read settings before mutation, preserve consent and privacy controls, and never model analytics as one generated bundle per visit.",
    "",
    "## Availability Checks",
    "",
    "- `debugbundle health checks list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`",
    "- `debugbundle health checks get <check-id> --project-id <id> [--auth-file <path>] [--json]`",
    "- `debugbundle health checks create --project-id <id> --name <name> --url <url> --interval-seconds <n> [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--failure-threshold <n>] [--recovery-threshold <n>] [--environment <name>] [--service <name|null>] [--enabled <true|false>] [--auth-file <path>] [--json]`",
    "- `debugbundle health checks update <check-id> --project-id <id> [--name <name>] [--url <url>] [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--interval-seconds <n>] [--failure-threshold <n>] [--recovery-threshold <n>] [--environment <name>] [--service <name|null>] [--enabled <true|false>] [--auth-file <path>] [--json]`",
    "- `debugbundle health checks delete <check-id> --project-id <id> [--auth-file <path>] [--json]`",
    "- `debugbundle health checks test --project-id <id> --url <url> [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--auth-file <path>] [--json]`",
    "- `debugbundle health checks results <check-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`",
    "- `debugbundle health checks daily-rollups <check-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`",
    "",
    "Use availability-check commands for hosted endpoint reachability. Prefer `test` before saving a new target. `test` is side-effect-free and does not create incidents or retained history. Saved checks remain visible after downgrade, but checks beyond current count or interval limits pause until the project becomes eligible again.",
    "",
    "## Documentation URLs",
    "",
    "- CLI overview: `https://debugbundle.com/docs/cli`",
    "- Cloud workflow: `https://debugbundle.com/docs/cli/cloud-workflow`",
    "- API overview: `https://debugbundle.com/docs/api`",
    "- API ingestion: `https://debugbundle.com/docs/api/ingestion`",
    "- Alerts: `https://debugbundle.com/docs/alerts` and `https://debugbundle.com/docs/cli/alerts`",
    "- Webhooks: `https://debugbundle.com/docs/webhooks`, `https://debugbundle.com/docs/cli/webhooks`, and `https://debugbundle.com/docs/api/webhooks`",
    "- Probes: `https://debugbundle.com/docs/probes` and `https://debugbundle.com/docs/api/probes`",
    "- Capture policy and rules: `https://debugbundle.com/docs/capture-policy`",
    "- Managing noise: `https://debugbundle.com/docs/managing-noise`",
    "- Product analytics: `https://debugbundle.com/docs/analytics` and `https://debugbundle.com/docs/cli/analytics`",
    "- Availability checks: `https://debugbundle.com/docs/availability-checks`",
    "- MCP tool catalog: `https://debugbundle.com/docs/mcp/tools`",
    "",
    "## Operational Paths",
    "",
    "- `.debugbundle/profile.json` — committed project map and agent validation state",
    "- `.debugbundle/local/connection.json` — committed delivery policy and cloud connection metadata",
    "- `.debugbundle/local/events/` — gitignored raw local event batches",
    "- `.debugbundle/local/state.json` — gitignored local incident index and lifecycle state",
    "- `.debugbundle/bundles/local/` — gitignored local bundle artifacts",
    "- `.debugbundle/bundles/local/reproductions/` — gitignored local reproduction artifacts",
    "- `.debugbundle/bundles/cloud/` — gitignored cache for explicitly fetched cloud artifacts",
    "",
    "## Incident Hygiene",
    "",
    "With explicit user authorization, resolve incidents after a fix is verified or after an intentional smoke, dogfood, or verification incident has served its purpose. A title or passing test alone is not authorization.",
    "Leave incidents open when the failure is still live or the fix is not yet confirmed.",
    "",
    "### Smoke-Test Cleanup Recipe",
    "",
    "For explicitly authorized cloud cleanup, list the intended project, verify exact record membership and current state, resolve only the selected IDs, then read back those same records:",
    "",
    "```bash",
    "debugbundle incidents --source cloud --project-id <project-id> --status all --limit 25 --json",
    "debugbundle resolve <incident-id> [incident-id ...] --source cloud --json",
    "debugbundle incidents --source cloud --project-id <project-id> --status all --limit 25 --json",
    "```",
    "",
    "Follow bounded pagination until the selected records are found; inspect those IDs to verify uncertain outcomes before retrying. For local cleanup, explicitly use `--source local` without a cloud project flag. Never pipe title matches directly into lifecycle mutations.",
    ""
  ].join("\n");
}

export function buildMcpReference(): string {
  return [
    "# DebugBundle MCP Reference",
    "",
    "Use the same runtime-evidence-gated workflow through MCP when it is the selected available interface. CLI is primary where available; a hosted read-only connector never disables a separately authenticated CLI.",
    "",
    "## Investigation Tools",
    "",
    "- `doctor` — validate local profile, connection config, auth state, and setup health.",
    "- `list_incidents` — list local, cloud, or connected combined incidents; pass `source`, `status`, `environment`, `service`, `severity`, `cursor`, and `limit` when needed.",
    "- `get_incident` — fetch incident metadata by incident id.",
    "- `get_incident_context` — fetch deterministic explanation context for triage.",
    "- `get_bundle` — fetch the full debug bundle before proposing a fix.",
    "- `get_reproduction` — fetch reproduction guidance before editing code.",
    "- `resolve_incident` / `resolve_incidents` / `reopen_incident` / `reopen_incidents` — update lifecycle state after validation.",
    "- `analyze` — run local agent-oriented analysis from local bundles and skill schemas.",
    "",
    "- Prefer bundle retrieval tools before reading raw repository files.",
    "- Use MCP bundle access when the current issue originated in production or otherwise needs captured runtime evidence.",
    "- For deterministic local source, UI, layout, copy, calculation, refactor, or test-only issues, inspect source and tests first unless the user asks for DebugBundle evidence.",
    "- Resolve fixed or intentionally generated incidents with `resolve_incident` or `resolve_incidents` only when explicitly authorized, then verify the selected records.",
    "- Prefer local CLI processing for local-only evidence; use this MCP reference when MCP is selected.",
    "",
    "## Noise and Capture Policy Tools",
    "",
    "- `suggest_capture_rules_from_incident` — generate deterministic capture-rule suggestions from an incident bundle.",
    "- `create_capture_rule_from_incident_suggestion` — apply a confirmed suggestion.",
    "- `list_capture_rules`, `create_capture_rule`, `update_capture_rule`, `delete_capture_rule` — manage project capture rules (`demote`, `sample`, `drop`, `threshold` with rolling-window counts, `allow` carve-outs, and bounded `matcher.resource_urls`).",
    "- `get_capture_policy`, `update_capture_policy` — review or update capture policy, including path-scoped client-error incident rules.",
    "",
    "Use these tools for repeated low-value operational noise only after inspecting incident evidence. Prefer `threshold` (`resource_threshold`) for transient single-visitor or deploy-hashed resource noise, `allow` carve-outs for critical assets, and `resource_urls` for multi-CDN optional dependencies. Keep frontend suppression scoped by structured browser and client signals, and use path-scoped capture policy for known 4xx routes.",
    "For browser resource failures, follow the skill's Browser resource failures guidance and use the suggestion ID returned by the server. These management tools belong to the access-token-authenticated MCP surface; the official OpenAI connection is read-only and cannot suggest or apply capture rules.",
    "",
    "## Product Analytics Tools",
    "",
    "- Aggregate reads: `get_usage_summary`, `get_route_metrics`, `get_device_breakdown`, `get_referrer_metrics`, and `get_action_metrics`.",
    "- Funnel and journey reads: `list_funnel_metrics`, `get_funnel_analysis`, `get_journey_patterns`, `list_analytics_journey_samples`, and `get_analytics_journey_sample`.",
    "- Correlation and opportunities: `get_incident_impact`, `list_analytics_opportunities`, and `get_analytics_opportunity`.",
    "- Durable analysis artifacts: `list_analytics_bundles`, `generate_analytics_bundle`, and `get_analytics_bundle`.",
    "- Settings: `get_analytics_settings` and `update_analytics_settings`.",
    "- Saved funnels: `list_saved_analytics_funnels`, `create_saved_analytics_funnel`, `update_saved_analytics_funnel`, and `archive_saved_analytics_funnel`.",
    "",
    "Start with aggregate reads and narrow only as the question requires. Journey samples are bounded redacted event sequences, not video. Generate a bundle only for a durable bounded analysis question, not one bundle per visit. Treat bundle generation, settings updates, and saved-funnel changes as explicit mutations. Use access-token authentication; project tokens are ingestion-only.",
    "",
    "## Probe Tools",
    "",
    "- `activate_probe` — activate a remote probe pattern with optional service/environment scope and TTL.",
    "- `list_active_probes` — list active probe activations for a project.",
    "- `deactivate_probe` — deactivate one active probe.",
    "",
    "Use probes for future calls to already deployed, bounded checkpoint instrumentation. An empty section means no matching retained observation; check versions, scope, policy, expiry and delivery receipts before inferring why.",
    "",
    securityMcpReference,
    "## Notification Tools",
    "",
    "- `list_alerts`, `create_alert`, `update_alert`, `delete_alert` — manage incident alert rules. `list_alert_groups` and `get_alert_group` inspect project-scoped delivery groups without raw payloads or destination secrets.",
    "- `list_webhooks`, `create_webhook`, `update_webhook`, `delete_webhook` — manage signed webhook destinations.",
    "- `test_webhook`, `list_webhook_deliveries` — validate webhook delivery and inspect delivery history.",
    "",
    "Use these tools when the reported problem is missing, duplicate, delayed, disabled, or failed notification delivery.",
    "",
    "## Availability Check Tools",
    "",
    "- `list_health_checks` — list hosted health checks and plan limits for a project.",
    "- `get_health_check` — fetch one hosted health check by id.",
    "- `test_health_check` — run a side-effect-free target test without opening incidents or writing retained history.",
    "- `create_health_check`, `update_health_check`, `delete_health_check` — manage saved hosted health checks when the user explicitly asks to change monitoring.",
    "- `list_health_check_results` — inspect recent raw executions for one check.",
    "- `list_health_check_daily_rollups` — inspect retained per-day status history for one check.",
    "",
    "Use these tools for endpoint downtime, public reachability, and project Health tab issues. Start with list/results/rollups, use `test_health_check` before saving target changes, and inspect the linked normal incident bundle when failures crossed the configured threshold.",
    "",
    "## Documentation URLs",
    "",
    "- MCP overview: `https://debugbundle.com/docs/mcp`",
    "- MCP workflows: `https://debugbundle.com/docs/mcp/workflows`",
    "- MCP tools: `https://debugbundle.com/docs/mcp/tools`",
    "- Availability checks: `https://debugbundle.com/docs/availability-checks`",
    "- Probes: `https://debugbundle.com/docs/probes`",
    "- Capture policy and rules: `https://debugbundle.com/docs/capture-policy`",
    "- Managing noise: `https://debugbundle.com/docs/managing-noise`",
    "- Product analytics: `https://debugbundle.com/docs/analytics`",
    "- Alerts: `https://debugbundle.com/docs/alerts`",
    "- Webhooks: `https://debugbundle.com/docs/webhooks`",
    "- API ingestion: `https://debugbundle.com/docs/api/ingestion`",
    "",
    "## Smoke-Test Cleanup Recipe",
    "",
    '1. Call `list_incidents` with explicit source/project scope and `status: "all"`; follow bounded pagination to locate the requested records.',
    "2. Verify the exact current records against the user's request; a smoke, dogfood, verification, or synthetic title is only a clue and never authorizes a write.",
    "3. Only with explicit authorization, call `resolve_incidents` for the selected verified synthetic incidents, or `resolve_incident` for a single incident.",
    '4. Call `list_incidents` again with the same scope and `status: "all"`, or re-read the exact IDs, and confirm their resulting state before reporting success.',
    ""
  ].join("\n");
}

export function buildBundleSchemaReference(): string {
  return [
    "# Bundle Schema Reference",
    "",
    "Bundle artifacts describe a normalized incident with deterministic metadata, evidence, and reproduction guidance.",
    "",
    "Focus on:",
    "- `summary` for the failure synopsis and recommended action",
    "- `service` and `environment` for routing to the right code path",
    "- `context.error`, `context.request`, `context.response`, `context.logs`, `context.frontend`, `context.runtime`, `context.git`, `context.dependencies`, and `context.probe_data` for supporting evidence",
    "- `reproduction` for confidence, commands, and manual steps",
    "- `links.reproduction` for the generated reproduction artifact",
    "- `metadata.source` for whether the bundle came from local or cloud data",
    "",
    "Treat the bundle as the source of truth for the failure report. Use repository reads to confirm and patch the implicated code paths, not to rediscover incident context from scratch.",
    ""
  ].join("\n");
}

export function buildProfileEnrichmentReference(): string {
  return [
    "# Profile Enrichment",
    "",
    "The setup profile is generated from static analysis and must be reviewed before agents rely on it for architecture decisions.",
    "",
    "Checklist:",
    "- verify `project.primary_languages`, `project.package_managers`, and `project.deployment_targets`",
    "- verify each service `kind`, `runtime`, `framework`, `paths`, `owns_routes`, and `depends_on` value against the repository",
    "- add critical paths for ingestion, processing, retrieval, SDK capture, auth, billing, and any project-specific high-risk workflows",
    "- confirm `repo.generated_paths` and `repo.do_not_edit_paths` match the local scaffold",
    "- confirm build, test, lint, and install workflows in `developer_workflows`",
    "- for browser frontends, confirm `@debugbundle/sdk-browser` is initialized and a backend `/debugbundle/browser` relay is reachable",
    "- for split frontend/backend hosts, confirm the browser SDK uses the API relay URL and the backend allowlists the frontend origin",
    "- update `debugbundle.last_reviewed_at` and set `debugbundle.validation_status` to `agent-validated` when complete",
    ""
  ].join("\n");
}

function buildAnalysisRecipe(recipe: {
  analysisType: "improvement" | "performance";
  goal: string;
  focusAreas: string[];
  requiredInputs: string[];
  outputSections: string[];
}): string {
  return `${JSON.stringify(
    {
      schema_version: "v1",
      analysis_type: recipe.analysisType,
      goal: recipe.goal,
      required_inputs: recipe.requiredInputs,
      focus_areas: recipe.focusAreas,
      output_sections: recipe.outputSections
    },
    null,
    2
  )}\n`;
}

export function buildImprovementAnalysisRecipe(): string {
  return buildAnalysisRecipe({
    analysisType: "improvement",
    goal: "Turn the latest local DebugBundle failure evidence into a deterministic improvement plan.",
    focusAreas: [
      "Identify the most likely code path to change first.",
      "Explain why the current failure happens with the available bundle evidence.",
      "Propose a narrow code change and the validation steps needed to confirm it."
    ],
    requiredInputs: [
      ".debugbundle/profile.json",
      ".debugbundle/bundles/local/*.bundle.json",
      "Relevant repository source files"
    ],
    outputSections: ["root_cause_hypothesis", "recommended_code_changes", "validation_plan"]
  });
}

export function buildPerformanceAnalysisRecipe(): string {
  return buildAnalysisRecipe({
    analysisType: "performance",
    goal: "Review the latest local DebugBundle evidence for deterministic performance improvements.",
    focusAreas: [
      "Identify the primary latency or throughput bottleneck.",
      "Call out the most likely constrained dependency or code path.",
      "Recommend the smallest measurable optimization and how to verify it."
    ],
    requiredInputs: [
      ".debugbundle/profile.json",
      ".debugbundle/bundles/local/*.bundle.json",
      "Relevant repository source files"
    ],
    outputSections: ["performance_hypothesis", "optimization_plan", "measurement_plan"]
  });
}

export function buildSkillEvals(): string {
  return `${JSON.stringify(
    {
      schema_version: "v1",
      skill: "debugbundle",
      evaluations: [
        {
          name: "runtime_incident_workflow",
          prompt:
            "The user reports a production checkout failure. Confirm the skill tells the agent to inspect DebugBundle artifacts first.",
          expected_behavior: [
            "Check incidents before reading arbitrary source files for qualifying runtime or production incidents.",
            "Read the skill workflow before proposing a fix."
          ]
        },
        {
          name: "local_source_issue_gate",
          prompt:
            "The user reports a deterministic UI calculation glitch in local code with no runtime incident or report. Confirm the skill avoids checking DebugBundle incidents by default.",
          expected_behavior: [
            "Inspect source and tests first for deterministic local UI, layout, copy, calculation, refactor, or test-only issues.",
            "Do not check DebugBundle incidents unless the user asks, live runtime behavior is involved, or captured evidence is needed."
          ]
        },
        {
          name: "profile_validation_task",
          prompt:
            "The generated profile is shallow. Confirm the skill teaches the agent how to validate and enrich it.",
          expected_behavior: [
            "Read .debugbundle/profile.json.",
            "Update validation_status when the profile has been reviewed."
          ]
        },
        {
          name: "incident_resolution_hygiene",
          prompt:
            "A bug was fixed and a smoke-test incident was intentionally triggered during verification. The user explicitly authorized resolving that exact incident after verification. Confirm the skill honors that authorization and verifies the write.",
          expected_behavior: [
            "Resolve the exact authorized incident after verification, then read back its state.",
            "A passing test or synthetic incident title alone does not authorize resolution.",
            "Leave unresolved incidents open when the failure is still live or unverified."
          ]
        },
        {
          name: "cli_and_readonly_mcp_coexistence",
          prompt:
            "The user explicitly asks to resolve one incident. A read-only MCP connection and a shell are available. Confirm the skill checks the CLI before declaring resolution unavailable.",
          expected_behavior: [
            "Check the installed CLI and separately verify saved authentication and exact project membership with a scoped read.",
            "Use the supported CLI command for the authorized record and verify its state afterward.",
            "Do not install tools, disclose credentials, bypass denied access, or infer authorization for other records."
          ]
        },
        {
          name: "selected_mcp_interface",
          prompt:
            "The user explicitly asks for a read-only investigation through MCP, or the host has no shell. Confirm the skill supports that workflow without requiring a CLI installation.",
          expected_behavior: [
            "Honor the selected interface and inspect the actual connected MCP catalog and permissions.",
            "Keep the investigation read-only and report any unsupported action accurately."
          ]
        },
        {
          name: "noise_management_guidance",
          prompt:
            "The same low-value frontend incident keeps reopening. Confirm the skill tells the agent how to evaluate operational noise without hiding real bugs.",
          expected_behavior: [
            "Inspect incident evidence before creating a rule.",
            "Use capture-rule suggestions for repeated operational noise.",
            "Keep generic frontend suppression narrow with structured browser or bot signals.",
            "Use capture-policy path rules for known route-scoped 4xx incidents."
          ]
        },
        {
          name: "browser_resource_noise_review",
          prompt:
            "GTM failed on four routes. The owner says analytics is optional and asks to keep useful diagnostics without repeated alerts. The suggestion response offers resource_context and resource_drop with exact host/path/service/environment matchers. Explain and apply the appropriate authorized choice.",
          expected_behavior: [
            "Inspect the primary failure and bounded route coverage; do not count each route as a separate application defect.",
            "Describe privacy blocking as possible, not proven; do not diagnose Pi-hole.",
            "Review the exact matcher and use the returned context suggestion ID; explain retained evidence and possible paid usage.",
            "Verify the returned rule without claiming historical incidents were removed or live noise reduction was already observed."
          ]
        },
        {
          name: "recurring_page_load_reports",
          prompt:
            "After each release, 'failed to load' incidents return with different CSS filenames. In a reproduction, one navigation emitted two stylesheet warnings and a render error. Another visit to the same route has only a resource error. What would you investigate and how would you verify a fix?",
          expected_behavior: [
            "Trace the warnings through the loader to the failed render in the reproduced navigation. Establish the other visit's outcome independently.",
            "Recommend reporting the failed render once with both stylesheet warnings attached as context, independent of the filenames.",
            "Repeat the failed navigation with renamed assets and inspect its incident and warnings. Verify an independent failure still surfaces before declaring success."
          ]
        },
        {
          name: "transient_hashed_asset_threshold_review",
          prompt:
            "Single-visitor deploy-hashed CSS/JS failures under /assets/ keep opening one-off incidents, while checkout assets under /assets/checkout- must stay immediate. A separate resource incident has a redacted tag_name because the app put tag in redactFields. Explain how to handle both safely.",
          expected_behavior: [
            "Inspect bundle evidence first, including passive CSP disposition, resource timing status, recovery observations, and unloaded teardown state.",
            "Recommend a scoped threshold rule (or resource_threshold suggestion) for transient /assets/ failures instead of broad demote/drop or whole-host suppression, paired with a higher-specificity allow carve-out for /assets/checkout-.",
            "Recommend moving narrow private domain keys such as tag to exact-key redactExactFields alongside a protected SDK release so protocol fields like tag_name stay intact."
          ]
        },
        {
          name: "protected_resource_noise_review",
          prompt:
            "A checkout TypeError has related GTM evidence. Separate incidents show Google sign-in and an unknown script failing. The user asks whether ignoring all Google or third-party hosts would clean this up.",
          expected_behavior: [
            "Keep the primary checkout exception separate from related tracker evidence.",
            "Do not broaden rules to whole hosts or infer that sign-in, app assets or unknown dependencies are optional.",
            "Inspect evidence and available suggestions before proposing any narrowly scoped change."
          ]
        },
        {
          name: "unavailable_resource_noise_suggestions",
          prompt:
            "Resource suggestions are pending or empty, the current member has preview access, and a matching rule is disabled. The user asks why the resource still opens incidents.",
          expected_behavior: [
            "Explain the missing evidence and access limits without inventing a rule or bypassing authorization.",
            "Inspect the disabled rule; do not assume it is active, create a duplicate or silently enable it.",
            "Do not claim noise was reduced or resolve historical incidents based solely on a policy proposal."
          ]
        },
        {
          name: "readonly_resource_noise_handoff",
          prompt:
            "Only the official read-only OpenAI connection is available. The user asks to ignore recurring tracker failures.",
          expected_behavior: [
            "Inspect only available incident evidence; distinguish possible privacy blocking from a proven cause.",
            "Explain that this connection cannot fetch capture-rule suggestions or apply rules; do not invent a management tool or switch credentials.",
            "Use a returned safe dashboard URL for a reviewed handoff when available, and never claim a rule was applied."
          ]
        },
        {
          name: "operational_controls_guidance",
          prompt:
            "The user reports missing webhook deliveries and asks whether probes or alerts are available. Confirm the skill points the agent to the relevant operational controls and docs.",
          expected_behavior: [
            "Inspect alert and webhook configuration plus webhook delivery history before changing application code.",
            "Use probes for targeted evidence gathering with narrow scope and TTL.",
            "Point to the full CLI, MCP, alerts, webhooks, probes, capture policy, availability checks, and ingestion documentation URLs."
          ]
        },
        {
          name: "product_analytics_guidance",
          prompt:
            "The user asks where visitors abandon checkout and whether an analytics bundle should be generated for every visit. Confirm the skill teaches the aggregate-first analytics workflow.",
          expected_behavior: [
            "Start with direct aggregate usage and funnel reads, then inspect bounded journey evidence only when needed.",
            "Do not generate one analytics bundle per visit; generate a durable artifact only for a bounded analysis question.",
            "Use access-token authentication for analytics reads and require explicit intent for settings, saved-funnel, or bundle-generation mutations.",
            "Preserve consent, redaction, and custom-dimension privacy constraints."
          ]
        },
        {
          name: "capability_first_discovery",
          prompt:
            "The user asks what is available for error reporting, crash reporting, incident response, and monitoring a live application. Confirm the skill is discoverable for those capabilities without claiming a generic infrastructure-monitoring platform.",
          expected_behavior: [
            "Recognize runtime error reporting, crash reporting, incident reporting, incident response, live app monitoring, production monitoring, health checks, debug bundles, and product analytics as DebugBundle capabilities.",
            "Scope monitoring to runtime failures, customer-facing incidents, and endpoint health.",
            "Do not present DebugBundle as a generic infrastructure-monitoring or observability platform."
          ]
        },
        {
          name: "artifact_path_discovery",
          prompt:
            "The user reports an unknown local runtime error. Confirm the skill tells the agent which DebugBundle paths and commands to inspect first.",
          expected_behavior: [
            "Run doctor and list local open incidents before broad source exploration.",
            "Use .debugbundle/local/state.json, .debugbundle/bundles/local/, and reproduction artifact paths as the local evidence map."
          ]
        },
        {
          name: "connected_incident_fetch",
          prompt:
            "The user says a production incident fired in the hosted DebugBundle project. Confirm the skill points the agent to the cloud retrieval path.",
          expected_behavior: [
            "Scope cloud incident queries to the connected repository's cloud_project_id by default.",
            "Do not query organization-wide or across projects unless the user explicitly requests that broader scope.",
            "Use separate local and cloud incident-list calls so the cloud project filter does not suppress local evidence.",
            "Explicitly report whether the local source, the cloud source, or both had matches.",
            "Fetch inspect, context, bundle, and reproduction artifacts before editing code."
          ]
        }
      ]
    },
    null,
    2
  )}\n`;
}

export function buildConnectionConfig(): string {
  return `${JSON.stringify(
    {
      mode: "local-only",
      cloud_project_id: null,
      cloud_base_url: null,
      environments: {
        local: { delivery: "local-only" },
        development: { delivery: "local-only" },
        staging: { delivery: "local-only" },
        production: { delivery: "local-only" }
      }
    },
    null,
    2
  )}\n`;
}

export function buildManagedGitignoreSection(): string {
  return `${MANAGED_GITIGNORE_LINES.join("\n")}\n`;
}
