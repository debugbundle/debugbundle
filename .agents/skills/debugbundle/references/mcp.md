# DebugBundle MCP Reference

Use the same runtime-evidence-gated workflow through MCP when it is the selected available interface. CLI is primary where available; a hosted read-only connector never disables a separately authenticated CLI.

## Investigation Tools

- `doctor` — validate local profile, connection config, auth state, and setup health.
- `list_incidents` — list local, cloud, or connected combined incidents; pass `source`, `status`, `environment`, `service`, `severity`, `cursor`, and `limit` when needed.
- `get_incident` — fetch incident metadata by incident id.
- `get_incident_context` — fetch deterministic explanation context for triage.
- `get_bundle` — fetch the full debug bundle before proposing a fix.
- `get_reproduction` — fetch reproduction guidance before editing code.
- `resolve_incident` / `resolve_incidents` / `reopen_incident` / `reopen_incidents` — update lifecycle state after validation.
- `analyze` — run local agent-oriented analysis from local bundles and skill schemas.

- Prefer bundle retrieval tools before reading raw repository files.
- Use MCP bundle access when the current issue originated in production or otherwise needs captured runtime evidence.
- For deterministic local source, UI, layout, copy, calculation, refactor, or test-only issues, inspect source and tests first unless the user asks for DebugBundle evidence.
- Resolve fixed or intentionally generated incidents with `resolve_incident` or `resolve_incidents` only when explicitly authorized, then verify the selected records.
- Prefer local CLI processing for local-only evidence; use this MCP reference when MCP is selected.

## Noise and Capture Policy Tools

- `suggest_capture_rules_from_incident` — generate deterministic capture-rule suggestions from an incident bundle.
- `create_capture_rule_from_incident_suggestion` — apply a confirmed suggestion.
- `list_capture_rules`, `create_capture_rule`, `update_capture_rule`, `delete_capture_rule` — manage project capture rules (`demote`, `sample`, `drop`, `threshold` with rolling-window counts, `allow` carve-outs, and bounded `matcher.resource_urls`).
- `get_capture_policy`, `update_capture_policy` — review or update capture policy, including path-scoped client-error incident rules.

Use these tools for repeated low-value operational noise only after inspecting incident evidence. Prefer `threshold` (`resource_threshold`) for transient single-visitor or deploy-hashed resource noise, `allow` carve-outs for critical assets, and `resource_urls` for multi-CDN optional dependencies. Keep frontend suppression scoped by structured browser and client signals, and use path-scoped capture policy for known 4xx routes.
For browser resource failures, follow the skill's Browser resource failures guidance and use the suggestion ID returned by the server. These management tools belong to the access-token-authenticated MCP surface; the official OpenAI connection is read-only and cannot suggest or apply capture rules.

## Product Analytics Tools

- Aggregate reads: `get_usage_summary`, `get_route_metrics`, `get_device_breakdown`, `get_referrer_metrics`, and `get_action_metrics`.
- Funnel and journey reads: `list_funnel_metrics`, `get_funnel_analysis`, `get_journey_patterns`, `list_analytics_journey_samples`, and `get_analytics_journey_sample`.
- Correlation and opportunities: `get_incident_impact`, `list_analytics_opportunities`, and `get_analytics_opportunity`.
- Durable analysis artifacts: `list_analytics_bundles`, `generate_analytics_bundle`, and `get_analytics_bundle`.
- Settings: `get_analytics_settings` and `update_analytics_settings`.
- Saved funnels: `list_saved_analytics_funnels`, `create_saved_analytics_funnel`, `update_saved_analytics_funnel`, and `archive_saved_analytics_funnel`.

Start with aggregate reads and narrow only as the question requires. Journey samples are bounded redacted event sequences, not video. Generate a bundle only for a durable bounded analysis question, not one bundle per visit. Treat bundle generation, settings updates, and saved-funnel changes as explicit mutations. Use access-token authentication; project tokens are ingestion-only.

## Probe Tools

- `activate_probe` — activate a remote probe pattern with optional service/environment scope and TTL.
- `list_active_probes` — list active probe activations for a project.
- `deactivate_probe` — deactivate one active probe.

Use probes for future calls to already deployed, bounded checkpoint instrumentation. An empty section means no matching retained observation; check versions, scope, policy, expiry and delivery receipts before inferring why.

## Application security findings (ordinary developer MCP)

- `get_project_security` takes `projectId` and `operation`. Start with `{"op":"list","status":"open"}`. Use `summary` for open counts or `sources` for monitoring status only. Use `detail` with a finding `id` or `preview` with a route `scope`.
In `detail`, read `investigation.evidence_kind` and `count_unit`. Compare each reason’s `first_matches` window with the latest counts. Missing or null evidence is unknown. Check `current_source`, `current_request_coverage`, `limitations` and `next_steps`. Corroborate timing before inferring cause.
- `manage_project_security` requires explicit authorization for finding triage (`resolve`, `resolve_many`, `reopen`, `reopen_many`, `expect`, `snooze`) or source administration (`configure` with `enabled`, or permanent `revoke`).

Canonical project members can read findings and members with write access can triage findings; source administration requires a verified project owner or administrator with project-scoped `project:admin` access. Hosted OpenAI MCP and restricted agent-read mode expose neither tool. Create and rotate credentials only in Project → Security.

## Notification Tools

- `list_alerts`, `create_alert`, `update_alert`, `delete_alert` — manage incident alert rules. `list_alert_groups` and `get_alert_group` inspect project-scoped delivery groups without raw payloads or destination secrets.
- `list_webhooks`, `create_webhook`, `update_webhook`, `delete_webhook` — manage signed webhook destinations.
- `test_webhook`, `list_webhook_deliveries` — validate webhook delivery and inspect delivery history.

Use these tools when the reported problem is missing, duplicate, delayed, disabled, or failed notification delivery.

## Availability Check Tools

- `list_health_checks` — list hosted health checks and plan limits for a project.
- `get_health_check` — fetch one hosted health check by id.
- `test_health_check` — run a side-effect-free target test without opening incidents or writing retained history.
- `create_health_check`, `update_health_check`, `delete_health_check` — manage saved hosted health checks when the user explicitly asks to change monitoring.
- `list_health_check_results` — inspect recent raw executions for one check.
- `list_health_check_daily_rollups` — inspect retained per-day status history for one check.

Use these tools for endpoint downtime, public reachability, and project Health tab issues. Start with list/results/rollups, use `test_health_check` before saving target changes, and inspect the linked normal incident bundle when failures crossed the configured threshold.

## Documentation URLs

- MCP overview: `https://debugbundle.com/docs/mcp`
- MCP workflows: `https://debugbundle.com/docs/mcp/workflows`
- MCP tools: `https://debugbundle.com/docs/mcp/tools`
- Availability checks: `https://debugbundle.com/docs/availability-checks`
- Probes: `https://debugbundle.com/docs/probes`
- Capture policy and rules: `https://debugbundle.com/docs/capture-policy`
- Managing noise: `https://debugbundle.com/docs/managing-noise`
- Product analytics: `https://debugbundle.com/docs/analytics`
- Alerts: `https://debugbundle.com/docs/alerts`
- Webhooks: `https://debugbundle.com/docs/webhooks`
- API ingestion: `https://debugbundle.com/docs/api/ingestion`

## Smoke-Test Cleanup Recipe

1. Call `list_incidents` with explicit source/project scope and `status: "all"`; follow bounded pagination to locate the requested records.
2. Verify the exact current records against the user's request; a smoke, dogfood, verification, or synthetic title is only a clue and never authorizes a write.
3. Only with explicit authorization, call `resolve_incidents` for the selected verified synthetic incidents, or `resolve_incident` for a single incident.
4. Call `list_incidents` again with the same scope and `status: "all"`, or re-read the exact IDs, and confirm their resulting state before reporting success.
