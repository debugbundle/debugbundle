# DebugBundle CLI Reference

## Setup

- `debugbundle setup [--agent <codex|claude-code|gemini-cli|muse-code|none>]... [--non-interactive] [--json]`
- `debugbundle doctor [--check-relay] [--json]`
- `debugbundle validate [--fix] [--json]`
- `debugbundle ingest <file> --format <format> [--json]`
- `debugbundle watch --log <file> --format <format> [--json]`
- `debugbundle watch --cloud --log <file> --format <format> [--json]`
- `debugbundle process [--preset <minimal|balanced|investigative>] [--json]`
- `debugbundle clean [--events] [--bundles] [--all] [--older-than <Nd>] [--json]`

## Investigation

- `debugbundle incidents [--source <local|cloud>] [--project-id <id>] [--environment <name>] [--service <name>] [--status <active|open|resolved|regressed|all>] [--severity <severity>] [--cursor <cursor>] [--limit <n>] [--json]`
- `debugbundle inspect <incident-id> [--source <local|cloud>] [--json]`
- `debugbundle explain <incident-id> [--source <local|cloud>] [--json]`
- `debugbundle bundle <incident-id> [--source <local|cloud>] [--json]`
- `debugbundle reproduce <incident-id> [--source <local|cloud>] [--json]`
- `debugbundle resolve <incident-id> [incident-id ...] [--source <local|cloud>] [--json]`
- `debugbundle reopen <incident-id> [incident-id ...] [--source <local|cloud>] [--json]`
- `debugbundle analyze --type improvement --local`

## Noise Management

- `debugbundle capture-rule suggest <incident-id> [--auth-file <path>] [--json]`
- `debugbundle capture-rule create-from-suggestion <incident-id> --suggestion-id <id> [--name <name>] [--expires-at <ISO8601>] [--auth-file <path>] [--json]`
- `debugbundle capture-rule list --project-id <id> [--auth-file <path>] [--json]`
- `debugbundle capture-rule create --project-id <id> --name <name> --action <demote|sample|drop|threshold|allow> --matcher-json <json> [--threshold-count <2-1000>] [--threshold-window-seconds <60-86400>] [--threshold-group-by <resource|fingerprint>] [--expires-at <ISO8601>] [--auth-file <path>] [--json]`
- `debugbundle capture-rule update <rule-id> --project-id <id> [--name <name>] [--action <demote|sample|drop|threshold|allow>] [--matcher-json <json>] [--threshold-count <2-1000>] [--threshold-window-seconds <60-86400>] [--threshold-group-by <resource|fingerprint>] [--enabled <true|false>] [--expires-at <ISO8601|null>] [--auth-file <path>] [--json]`
- `debugbundle capture-policy get [--project <id>] [--json]`
- `debugbundle capture-policy set [--project <id>] --client-error-path-rule <404=/path/*@GET,POST> [--json]`

Use capture-rule suggestions for repeated operational noise after inspecting an incident bundle. Prefer `threshold` (`resource_threshold` suggestion) for single-visitor transient resource failures and deploy-hashed assets, pair broader prefix rules with higher-specificity `allow` carve-outs for critical paths, and use `matcher.resource_urls` (1–10 exact `{ host, path_equals }` entries) for multi-CDN optional dependencies. Use capture-policy client-error path rules for route-scoped 4xx incidents instead of promoting all client errors.
For browser resource failures, follow the skill's Browser resource failures guidance. Use the current response's suggestion ID, inspect `bundle_status`, `access_mode` and existing-rule state, and review the complete matcher before applying.

## Probes

- `debugbundle probe activate <project-id> --label-pattern <pattern> [--service <name>] [--environment <name>] [--ttl-seconds <n>] [--trigger-ttl-seconds <n>] [--sdk-project-id <issuer-id>] [--sdk-token-id <token-id>] [--sdk-service <deployed-name>] [--auth-file <path>] [--json]`
- `debugbundle probe list <project-id> [--auth-file <path>] [--json]`
- `debugbundle probe deactivate <project-id> <activation-id> [--auth-file <path>] [--json]`

Use probes for future observations from labels and bounded data already instrumented and deployed in the application. Prefer narrow patterns, service/environment scope, and explicit TTLs. Empty data proves no matching retained observation, not delivery to every SDK or label execution.

## Application security findings

- `debugbundle security list --project <project-id> --json`
- `debugbundle security summary --project <project-id> --json`
- `debugbundle security sources --project <project-id> --json`
- `debugbundle security detail --project <project-id> --input '{"id":"<finding-id>"}' --json`
- `debugbundle security preview --project <project-id> --input '{"scope":{"service":"api","environment":"production","method":"POST","path":"/login","status":403}}' --json`

In `detail`, read `investigation.evidence_kind` and `count_unit`. Compare each reason’s `first_matches` window with the latest counts. Missing or null evidence is unknown. Check `current_source`, `current_request_coverage`, `limitations` and `next_steps`. Corroborate timing before inferring cause.
`list` supports `--status open|resolved|snoozed|expected|all`, `--limit`, and `--offset` (or `--input`); `detail` also accepts `--id <finding-id>`. `summary` counts open findings and highest severity from the past 30 days. `sources` reads source status only. Use static paths without identifiers. Preview checks incident coverage without changing capture or confirming delivery.
Only with explicit authorization, use `resolve`, `resolve_many`, `reopen`, `reopen_many`, `expect`, or `snooze --id <id> --until <ISO8601>` to triage findings, or `configure --id <id> --enabled <true|false>` and permanent `revoke --id <id>` (verified owner/admin with `project:admin` scope). Create or rotate credentials in Project → Security.

## Notifications

- `debugbundle alert list --project-id <id> [--limit <n>] [--include-scope <true|false>] [--auth-file <path>] [--json]`
- `debugbundle alert groups --project-id <id> [--limit <n>] [--cursor <cursor>] [--auth-file <path>] [--json]` lists safe alert delivery and email digest groups; `debugbundle alert group <direct|email_digest> <group-id> --project-id <id> [--cursor <cursor>] --json` pages their incident IDs.
- `debugbundle alert create --project-id <id> --channel <channel> --condition <condition> [--service-id <id>] [--severity-min <level>] [--cooldown <seconds>] --config-json <json> [--is-enabled <true|false>] [--auth-file <path>] [--json]`
- `debugbundle alert update <alert-id> --project-id <id> [--service-id <id|null>] [--channel <channel>] [--condition <condition>] [--severity-min <level|null>] [--cooldown <seconds>] [--config-json <json|null>] [--is-enabled <true|false>] [--project-scope current_project] [--auth-file <path>] [--json]`
- `debugbundle alert delete <alert-id> --project-id <id> [--auth-file <path>] [--json]`
- `debugbundle webhook list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`
- `debugbundle webhook create --project-id <id> --url <url> --event <event[,event]> [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type[,type]>] [--verification <true|false>] [--is-enabled <true|false>] [--auth-file <path>] [--json]`
- `debugbundle webhook update <webhook-id> --project-id <id> [--url <url>] [--event <event[,event]>] [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type[,type]>] [--verification <true|false>] [--is-enabled <true|false>] [--project-scope current_project] [--auth-file <path>] [--json]`
- `debugbundle webhook delete <webhook-id> --project-id <id> [--auth-file <path>] [--json]`
- `debugbundle webhook test <webhook-id> --project-id <id> [--event <verification.passed|verification.failed>] [--auth-file <path>] [--json]`
- `debugbundle webhook deliveries <webhook-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`
- `debugbundle webhook retry <webhook-id> <delivery-id> --project-id <id> [--auth-file <path>] [--json]`

Use alert commands for notification routing and webhook commands for signed event delivery, delivery history, synthetic tests, and manual retries.

## Product Analytics

Use access-token-authenticated analytics commands for connected projects. Start with direct metrics and generate an analytics bundle only when a bounded analysis question needs a durable artifact.

- `debugbundle analytics summary --project <id> --last 7d [--json]`
- `debugbundle analytics routes --project <id> --last 30d [--json]`
- `debugbundle analytics devices --project <id> --last 30d [--json]`
- `debugbundle analytics referrers --project <id> --last 30d [--json]`
- `debugbundle analytics actions --project <id> --last 30d [--json]`
- `debugbundle analytics funnels --project <id> --last 30d [--json]`
- `debugbundle analytics funnel <key> --project <id> --last 30d [--json]`
- `debugbundle analytics journeys --project <id> --last 30d [--json]`
- `debugbundle analytics journey-samples list --project <id> [--service <name>] [--environment <name>] [--tag <tag>] [--json]`
- `debugbundle analytics journey-samples get <sample-id> --project <id> [--json]`
- `debugbundle analytics incident-impact <incident-id> --project <id> [--json]`
- `debugbundle analytics opportunities --project <id> [--json]`
- `debugbundle analytics opportunity get <opportunity-id> --project <id> [--json]`
- `debugbundle analytics bundle list --project <id> [--json]`
- `debugbundle analytics bundle create --project <id> --kind <kind> [--last <duration>] [--funnel <key>] [--route <path>] [--incident-id <id>] [--json]`
- `debugbundle analytics bundle get <bundle-generation-id> --project <id> [--json]`
- `debugbundle analytics saved-funnels list --project <id> [--json]`
- `debugbundle analytics saved-funnels create --project <id> --key <key> --name <name> --steps-json <json> [--json]`
- `debugbundle analytics saved-funnels update <key> --project <id> [--name <name>] [--steps-json <json>] [--json]`
- `debugbundle analytics saved-funnels archive <key> --project <id> [--json]`
- `debugbundle analytics settings get --project <id> [--json]`
- `debugbundle analytics settings set --project <id> [options] [--json]`

Project tokens are ingestion-only. Read settings before mutation, preserve consent and privacy controls, and never model analytics as one generated bundle per visit.

## Availability Checks

- `debugbundle health checks list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`
- `debugbundle health checks get <check-id> --project-id <id> [--auth-file <path>] [--json]`
- `debugbundle health checks create --project-id <id> --name <name> --url <url> --interval-seconds <n> [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--failure-threshold <n>] [--recovery-threshold <n>] [--environment <name>] [--service <name|null>] [--enabled <true|false>] [--auth-file <path>] [--json]`
- `debugbundle health checks update <check-id> --project-id <id> [--name <name>] [--url <url>] [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--interval-seconds <n>] [--failure-threshold <n>] [--recovery-threshold <n>] [--environment <name>] [--service <name|null>] [--enabled <true|false>] [--auth-file <path>] [--json]`
- `debugbundle health checks delete <check-id> --project-id <id> [--auth-file <path>] [--json]`
- `debugbundle health checks test --project-id <id> --url <url> [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--auth-file <path>] [--json]`
- `debugbundle health checks results <check-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`
- `debugbundle health checks daily-rollups <check-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]`

Use availability-check commands for hosted endpoint reachability. Prefer `test` before saving a new target. `test` is side-effect-free and does not create incidents or retained history. Saved checks remain visible after downgrade, but checks beyond current count or interval limits pause until the project becomes eligible again.

## Documentation URLs

- CLI overview: `https://debugbundle.com/docs/cli`
- Cloud workflow: `https://debugbundle.com/docs/cli/cloud-workflow`
- API overview: `https://debugbundle.com/docs/api`
- API ingestion: `https://debugbundle.com/docs/api/ingestion`
- Alerts: `https://debugbundle.com/docs/alerts` and `https://debugbundle.com/docs/cli/alerts`
- Webhooks: `https://debugbundle.com/docs/webhooks`, `https://debugbundle.com/docs/cli/webhooks`, and `https://debugbundle.com/docs/api/webhooks`
- Probes: `https://debugbundle.com/docs/probes` and `https://debugbundle.com/docs/api/probes`
- Capture policy and rules: `https://debugbundle.com/docs/capture-policy`
- Managing noise: `https://debugbundle.com/docs/managing-noise`
- Product analytics: `https://debugbundle.com/docs/analytics` and `https://debugbundle.com/docs/cli/analytics`
- Availability checks: `https://debugbundle.com/docs/availability-checks`
- MCP tool catalog: `https://debugbundle.com/docs/mcp/tools`

## Operational Paths

- `.debugbundle/profile.json` — committed project map and agent validation state
- `.debugbundle/local/connection.json` — committed delivery policy and cloud connection metadata
- `.debugbundle/local/events/` — gitignored raw local event batches
- `.debugbundle/local/state.json` — gitignored local incident index and lifecycle state
- `.debugbundle/bundles/local/` — gitignored local bundle artifacts
- `.debugbundle/bundles/local/reproductions/` — gitignored local reproduction artifacts
- `.debugbundle/bundles/cloud/` — gitignored cache for explicitly fetched cloud artifacts

## Incident Hygiene

With explicit user authorization, resolve incidents after a fix is verified or after an intentional smoke, dogfood, or verification incident has served its purpose. A title or passing test alone is not authorization.
Leave incidents open when the failure is still live or the fix is not yet confirmed.

### Smoke-Test Cleanup Recipe

For explicitly authorized cloud cleanup, list the intended project, verify exact record membership and current state, resolve only the selected IDs, then read back those same records:

```bash
debugbundle incidents --source cloud --project-id <project-id> --status all --limit 25 --json
debugbundle resolve <incident-id> [incident-id ...] --source cloud --json
debugbundle incidents --source cloud --project-id <project-id> --status all --limit 25 --json
```

Follow bounded pagination until the selected records are found; inspect those IDs to verify uncertain outcomes before retrying. For local cleanup, explicitly use `--source local` without a cloud project flag. Never pipe title matches directly into lifecycle mutations.
