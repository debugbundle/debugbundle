# @debugbundle/cli

## Noise Shield and session thresholds

Use `debugbundle capture-policy get --project <id> [--json]` to inspect resolved **Noise Shield** defaults and 7-day filtered counts, and `debugbundle capture-policy set --project <id> --noise-shield <key=true|false|null>` (or `--noise-shield-json <json|null>`) to toggle individual shields or restore defaults. Capture rules also support distinct-session threshold counting via `--threshold-count-mode <events|distinct_sessions>`.

## Unified 14-day trial switching

Use `debugbundle billing trial switch --plan <solo|team|business> [--auth-file <path>] [--json]` to switch an active 14-day no-card trial between Solo, Team, and Business without resetting `trial_ends_at`. Use `debugbundle billing get --json` to inspect current allowances, trial state, and USD catalog pricing. Switching requires explicit owner/billing confirmation.

## Application security

Check `debugbundle --help` for `security` and open **Project → Security**. See [Application Security](https://debugbundle.com/docs/application-security/) for detection thresholds, lifecycle, unified alerting, and server SDK integration.

Check `request_coverage` and any `limited` sources before interpreting counts. Automatic sources monitor eligible captured server requests without a credential. Only server sources support rotation or revocation. Use `summary` to count open, high/critical, and total findings over 30 days, or `sources` to check monitoring status. Each source uses a single `--enabled <true|false>` control (`configure`). Qualifying medium, high, and critical findings automatically use your existing project alert rules (or configure an alert rule with `--condition security_finding` to include low-severity probes).

Use `debugbundle security list --project <id> [--status open|resolved|snoozed|expected|all] --json` for findings and sources. Other actions are `detail`, `preview`, `resolve`, `resolve_many`, `reopen`, `reopen_many`, `expect`, `snooze` (`--until <ISO8601>`), `configure` (`--enabled <true|false>`), and `revoke`. Use `--id`, `--ids`, `--status`, `--limit`, `--offset`, `--until`, `--enabled`, or `--input <json>`.

Use `detail` for the full investigation record. Compare `investigation.first_matches` with the latest counts, read `limitations` and verify `next_steps` before inferring a cause. Missing evidence is unknown.

Canonical project members can read findings and members with write access can triage findings (`resolve`, `reopen`, `expect`, `snooze`). Source pause/resume (`configure`) and `revoke` require a verified owner or administrator with a project-scoped `project:admin` token. Issue and rotate one-time server source secrets interactively in **Project → Security** and keep secrets out of automation prompts and command arguments.

## Local artifact safety in 1.19.4

Retained bundle and reproduction paths must stay in their canonical local artifact
directories. Unsafe metadata returns `invalid_local_artifact_path` without reading,
rewriting or deleting unrelated files. Symlinked files/directories fail closed.
Normal local stores and their existing size allowance are preserved; local state
and processing writes use guarded atomic replacement. This supersedes earlier clients.

## Cloud cache safety in 1.19.3

Upgrade to 1.19.3 for incident-ID validation before cloud requests and cache writes.
Unsafe IDs return `invalid_incident_id`; UUIDs and existing opaque IDs remain supported.
Cloud cache reads, writes and retention reject symbolic links; writes use guarded
atomic replacement. This corrects a path traversal present in earlier clients.

## Installation guidance in 1.19.2

Prefer one project per system across service repositories, reuse existing connections, and keep separate projects for different access or privacy policies. Inspect existing projects before first-time connect; name matching does not infer system membership.

## Local correlation safety in 1.19.1

Trace correlation crosses services only within the same project and environment.
If an older cache contains mixed retained source events, reads and incremental
processing fail with `local_incident_scope_mismatch`. Preserve the local store,
then explicitly rebuild from its retained event files using
`debugbundle process --preset <minimal|balanced|investigative>` with the desired
capture preset. This rebuild regenerates local incident/artifact state; it does
not change cloud records or the retained event files.

The Rust integration also accepts canonical SDK arrays with an absent
or null `project_id`. Within that repository's local store these use the local-only
unassigned namespace `00000000-0000-0000-0000-000000000000`. Explicit project IDs
and environments stay isolated. Processing preserves the SDK file bytes and does
not infer a cloud project, connection or permission from the unassigned namespace.

Connected `doctor` diagnostics check API health and saved access-token authentication with a one-incident probe restricted to `cloud_project_id`. Missing or blank connected project scope fails before any request. Incident contents are discarded and are not included in the report. Local-only diagnostics make no cloud request.

In a connected workspace, `debugbundle incidents` and `--source cloud` default
their cloud requests to the connection's `cloud_project_id`. `--project-id <id>`
overrides that default. All cloud pages retain the selected project; local
evidence keeps its existing selection. An unusable connected project returns
`invalid_local_connection_config` before a list request: pass the intended
`--project-id` or repair the connection. Account-wide reads remain supported
outside a connected workspace.

Command-line interface for DebugBundle.

Notification preferences support account and project scopes, personal email or shared
destinations, per-channel pause/resume, and daily email with local time and timezone.
Use `debugbundle --help` and the [notification CLI guide](https://debugbundle.com/docs/cli/alerts/).

## Installation

```sh
npm install -g @debugbundle/cli
```

Supported Node.js versions: 22.x through 26.x.

An unreadable response, connection loss, or server error during an
incident/improvement lifecycle write reports `mutation_outcome_unconfirmed`.
JSON output includes `outcome: "unknown"` and `retry_safe: false`; exit code 1
means confirmation is unavailable, not that the write failed. Check the current
state with a read before retrying. The CLI does not automatically repeat writes.
A confirmed cloud result remains successful if only the local cache update fails;
the incident carries `cache_warning: "cloud_cache_update_unavailable"`.
`doctor` exits 1 when its report contains errors; warning-only reports still
exit 0. `doctor --auth-file <path>` can check an explicit saved login.

Check the installed CLI version with `debugbundle --version` or `debugbundle -v`.

Or install it as a project development dependency:

```sh
npm install --save-dev @debugbundle/cli
```

## Quick start

```sh
debugbundle setup --non-interactive
debugbundle doctor --privacy
debugbundle verify local
debugbundle verify cloud --project-id <id> --trigger-5xx
debugbundle verify cloud --project-id <id> --trigger-4xx 403
debugbundle process
debugbundle incidents
debugbundle explain <incident-id> --source cloud
```

## Rust setup

Rust setup detects Cargo binary packages and virtual or
mixed workspaces, including aliased/inherited Axum and Actix Web dependencies.
It records Cargo workflows and provides SDK feature, logger composition,
middleware and native relay instructions in human output and JSON
`suggested_actions`. Rust source and Cargo manifests remain unchanged.
Rust SDK 1.0.0 is released on [crates.io](https://crates.io/crates/debugbundle/1.0.0). See the [Rust SDK guide](https://debugbundle.com/docs/sdks/rust/) for installation and framework examples.

Discovery reads bounded manifests without running Cargo or build scripts. It
avoids target/vendor/generated SDK trees, symlinks and outside workspace members;
libraries without binary targets are not registered as backend deployables.
Review the static profile, especially target-specific/optional dependencies or
large/deep workspaces. Name backend services such as `checkout-api` separately
from a browser's `checkout-web`; Rust relay defaults preserve the browser service.

## Agent-aware setup

```sh
debugbundle setup --agent codex --agent claude-code --agent gemini-cli --agent muse-code --non-interactive
debugbundle doctor --json
debugbundle validate --fix --json
```

Interactive setup offers detected agents as defaults. Repeat `--agent` to select integrations explicitly; JSON/non-interactive runs never prompt or infer new agents. Saved selections are reused. Codex, Gemini CLI, and Muse Code discover `.agents/skills/debugbundle/` directly. Claude Code receives a relative link under `.claude/skills/debugbundle/`, with an owned copy fallback when links are unavailable. Only selected native instruction files are managed; existing references/imports are preserved.

Keep `.debugbundle/agent-setup.json` with the canonical skill. It stores ownership hashes and selection, without credentials. Doctor and validate report canonical health separately from native discovery. Repair refreshes unchanged generated artifacts and preserves user edits for manual review. Repeated setup preserves the reviewed profile and cloud connection. Unknown legacy files are retained; exact known 1.10.0 templates can upgrade safely.

`debugbundle setup --agent none --non-interactive` removes only unchanged owned native integrations while retaining the canonical skill and configuration. Edited conflicts remain and require review. A stale `.debugbundle/agent-setup.lock` may be removed only after confirming no setup/repair is running.

Muse Code uses `--agent muse-code` (the agent executable is `muse`). It respects Muse's existing instruction precedence, creates `AGENTS.md` only when no supported instruction file exists, and shares owned blocks safely with other agents. Detection uses `.muse` project evidence; `AGENTS.md` alone does not select Muse. Trust the repository in Muse before expecting project skills to load, then check with `muse skills list --source project --json`.

Portable plugin skills complement the project's profile and workflows. Setup does not install plugins, configure MCP, or change authentication. Project plugin settings are hints; doctor does not prove a running agent loaded the skill. Restart/reload the agent after setup. See [the full contract and rollback guidance](https://github.com/debugbundle/debugbundle/blob/main/spec/agent-aware-cli-setup.md).

## Configuration

The CLI reads local project configuration from `.debugbundle/` and can use access-token authentication for connected cloud operations. Use `debugbundle connect` to configure cloud access, or pass `--auth-file` to commands that support explicit auth state.

## Public status pages

Owners can publish selected health checks from their own projects through a stable public link:

```sh
debugbundle health status get --project-id <id> --json
debugbundle health status options --project-id <id> --json
debugbundle health status save --project-id <id> --settings-json '<settings>' --json
debugbundle health status preview --project-id <id> --json
```

Settings contain `title`, `enabled` and explicit `projects` entries with `project_id`
and `check_ids`. Save with `enabled: false` to unpublish while retaining the URL.
Only selected names and aggregate availability are public; endpoint URLs and
diagnostics stay private. New checks remain private. Use access-token authentication
and publish only on the owner's instruction. See the
[status-page guide](https://debugbundle.com/docs/availability-checks/).

## AnalyticsBundle

Public project flows support customer-defined acquisition and activation steps across sites,
auth pages and apps. Read definitions and aggregate reports with:

```bash
debugbundle analytics flows list --project <project-id> --json
debugbundle analytics flows report --project <project-id> --key onboarding --window 30d --json
```

Owners/admins can use `analytics flows save --project <project-id> --definition-json '<JSON>'`
and `analytics flows archive --project <project-id> --key onboarding`. See the
[flow contract](https://debugbundle.com/docs/api/analytics/#public-acquisition-and-activation-flows)
for definitions, capture, full UTC day report windows, and partial coverage.

Analytics commands require connected access-token authentication and a project with AnalyticsBundle enabled. They query aggregate rollups or request an asynchronous analysis artifact; they do not read raw analytics events.

```sh
debugbundle analytics filter-options --project <project-id> --last 7d --json
debugbundle analytics summary --project <project-id> --last 7d
debugbundle analytics devices --project <project-id> --last 7d
debugbundle analytics journeys --project <project-id> --last 7d
debugbundle analytics opportunities --project <project-id>
debugbundle analytics opportunities --all-projects
debugbundle analytics bundle create --project <project-id> --kind journey_friction --last 7d
debugbundle analytics bundle list --project <project-id>
debugbundle analytics bundle list --all-projects
debugbundle analytics saved-funnels list --project <project-id>
debugbundle analytics saved-funnels create --project <project-id> --key signup --name "Signup" --steps-json '[{"step_key":"landing","display_name":"Landing"},{"step_key":"complete","display_name":"Complete"}]'
```

`analytics filter-options` lists observed route/dimension choices for the selected time, granularity and service/environment. Each set has bounded `values` and a `truncated` marker; current approved custom keys are included. Empty sets have no usable choices. Unsafe literals are omitted instead of changed. This read does not generate a bundle or consume generation quota.

Use `debugbundle analytics settings get --project <project-id>` to inspect availability and capture/retention settings. Owners and admins can enable it with `debugbundle analytics settings set --project <project-id> --enabled true`; Team projects can additionally manage approved custom dimensions. Saved funnels are reusable project definitions, not per-visit bundles; members can list them and owners/admins can create, update, or archive them within the independent tier cap. Project tokens remain SDK-ingestion-only and cannot read analytics.

## Documentation

Full CLI documentation: https://debugbundle.com/docs/cli

For `ingest` and `watch`, the [log ingestion guide](https://debugbundle.com/docs/cli/log-ingestion/) covers native logger formats, NDJSON conversion and accepted input examples.

## License

Apache-2.0
