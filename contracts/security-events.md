# Application security events v1

Core 1.34.0. Application Security automatically groups eligible accepted server HTTP requests into findings and accepts optional authenticated backend SDK decisions. Findings integrate directly into existing project alert rules (Email, Slack, Discord, HMAC-signed Webhook), Reports and Smart Reports, and Smart Improvements without separate security checkboxes or alert opt-ins. Ordinary `/v1/events`, incident sharing, exports, analytics, GitHub dispatch, bundle generation and SDK defaults do not change. A source attests which integration reported the decision; it cannot verify the application made a correct decision or identify an attacker.

## Automatic request monitoring

Start in **Project → Security**. Existing server installations sending eligible `request_event` records need no new SDK call or source credential once the upgraded worker runs. An installation capturing only exceptions has no request coverage. Balanced capture supplies 429 bursts automatically; 401, 403 and 404 depend on capture policy or route promotion. Browser and mobile client SDKs (`browser`, `react-native`, `android`, `swift`/`ios`) are automatically excluded from `recordRequestSecurity` so client-side network failures never create false server security findings.

On `list`, `request_coverage` shows the resolved server preset and eligibility for 401, 403, 404 and 429 (`general`, `selected_routes`, or `inactive`) plus `rules_present`. Missing settings return `null` without blocking finding triage or source controls.

The normalisation worker checks each accepted server request once after event deduplication. It ignores demoted, sampled or dropped rules, missing server receipts, worker delays or occurrence skew beyond five minutes, unrecognised methods, absolute URLs and paths over 2,048 characters. No observation creates an extra incident, expands capture or makes an enforcement decision. Project-token reports can be fabricated; verify against application logs or an authenticated server source before acting.

| Finding | Default severity | Evidence within five minutes |
| --- | --- | --- |
| `request.rate_limited` | `medium` (`high` on sensitive surge) | At least 12 reported 429s |
| `request.unauthorized` | `medium` (`high` on sensitive surge) | At least 20 reported 401s |
| `request.access_denied` | `medium` (`high` on sensitive surge) | At least 20 reported 403s |
| `request.probe_pattern` | `low` | At least 8 GET 404s across at least 3 probe categories (config files, repository metadata, tooling, DB admin, dependency manifests) |

For 401, 403 and 429, the sign-in category (`POST` ending in `login`, `signin`, `sign-in`, `sign_in` or `wp-login.php`) and privileged category (`admin`, `administrator` or `wp-admin` segment) can also trigger at 10+ reports and ≥3x the prior five minutes (minimum 3 prior). Counts refer to reported responses and categories, never distinct people or devices.

Automatic sources appear on the first eligible observation per canonical project, service and environment (max 20 per project, 2,000 observations/rolling hour, 1-hour retention). Automatic sources have `automatic: true` and no secret. Each source has a single `enabled` (Active/Paused) control. Pausing a source cancels pending alerts for that source and bumps `revision` so delayed jobs are fenced cleanly.

## Lifecycle, severity, and recurrence

Findings are **pattern-grouped** per `(source_id, name, action, key_version, group_key)` (living records, like Incidents and Improvement Opportunities) rather than creating duplicate rows per 5-minute window:

- **Severity (deterministic):**
  - `critical`: `auth.revoked_credential_presented`
  - `high`: `auth.sign_in_failed`, `admin.action_denied`, `framework.decision`, or request findings triggered by `sign_in_increase` / `privileged_increase`
  - `medium`: `request.unauthorized`, `request.access_denied`, `request.rate_limited` (general thresholds)
  - `low`: `request.probe_pattern`
- **Statuses & transitions:**
  - `open`: active finding needing attention.
  - `resolved`: marked resolved by a member (`resolve` / `resolve_many`). Cancels pending unsent alerts. If the pattern recurs after a 5-minute quiet period, the finding automatically reopens (`episode_count += 1`, `recurred_at` set, new alert enqueued).
  - `snoozed`: muted until a future UTC timestamp `snoozed_until` (`snooze`). Cancels pending unsent alerts. Lazy SQL auto-wake projects expired snoozes back to `open` without firing a phantom alert if the pattern stayed quiet; if the pattern recurs after expiry, it reopens and alerts normally.
  - `expected`: acknowledged benign traffic (`expect`), capturing `expected_reasons`. Routine recurrences matching `expected_reasons` stay quiet in `expected`; if a **new or escalated** trigger reason joins, the finding automatically reopens and alerts.
  - `reopen` / `reopen_many`: returns any resolved, snoozed, or expected finding to `open` without firing a synthetic alert.

## Unified alerting

Security findings route automatically through **existing enabled project alert rules** (`Email`, `Slack`, `Discord`, and HMAC-SHA256-signed `Webhook`)—there is no separate security email card or per-source notification checkbox:

- **Default coverage:** `medium`, `high`, and `critical` findings automatically match enabled `new_incident`, `severity_threshold` (respecting `severity_lifecycle_scope`), and (on recurring episodes) `incident_regressed` rules matching the finding's `service`, `environment`, `severity_min`, and `slack_integration` plan gate.
- **Dedicated condition (`security_finding`):** Rules configured with `condition_type: "security_finding"` match security findings of any configured severity, including `low`-severity `request.probe_pattern` findings (which stay quiet on general incident rules by default).
- **Noise control & deduplication:** Cross-rule destination deduplication (`UNIQUE(finding_id, episode_number, channel, destination_key)`) guarantees at most one delivery per destination per episode even when multiple rules match. Per-rule `cooldown_seconds` and `notification_preferences` (including quiet/paused and daily email preferences) are enforced. Concurrent email findings batch cleanly into a single digest email (default 10s short window, or scheduled daily summary) and consume 1 alert delivery.
- **Allowance protection:** Security alerts share `monthly_alert_deliveries` (`alert_delivery_usage.security = true`, with `accounted_at` clamped strictly inside `[starts_at, ends_at)`) with a protective security share sub-cap of **20% of the monthly limit (minimum 5, capped at the monthly limit)** so security bursts can never exhaust incident alerting capacity. Standard 80% and 100% operational allowance notices fire when thresholds cross.
- **Improvement Opportunities remain completely outside alert delivery** to preserve alert allowance budgets.
- Notification links open `/projects/{projectId}/security/{findingId}`. Legacy `/projects/{projectId}/security?finding={findingId}` and `/projects/{projectId}/alerts?security={findingId}` links redirect automatically.

## Reports, Smart Reports, and Smart Improvements

- **Reports & Smart Reports:** Immutable numeric facts in `report_security_facts` (12-month retention, zero PII/paths/refs) record period-over-period counts (`opened`, `recurred`, `resolved`) alongside bounded open finding highlights. Reports omit the Application Security section automatically when a project has zero security activity. Backwards compatibility is preserved strictly: `GET .../document?version=1`, `?version=2`, and OpenAI MCP `get_report_content` preserve their exact legacy/frozen shapes; `version=3` (used by Web and `report-client`), HTML, PDF, and report emails render the Application Security section and verified source links (`/sources/s1` → `303 /projects/{projectId}/security/{findingId}`). Business Smart Reports (AI mode) pass redacted security trends into narrative generation and mask service names, environments, and finding labels in `restricted` mode.
- **Smart Improvements (Weekly Reviews):** `/plan` (`ReviewPlanDocument`) includes deterministic, server-owned `security_recommendations` (revoked credential reuse, recurring bursts, repeatedly expected patterns, rate-limited sources, and inactive 401/403 coverage) while keeping `/bundle` (`improvement_review.v1`) completely unchanged.

## Server contract

`POST /v1/security/events` uses JSON and `Authorization: Bearer <security source secret>` over HTTPS. No browser origin, session cookie, project token, member or agent credential is accepted. Send a strict `{"events":[...]}` object with 1–25 items, at most 32 KiB.

```json
{"events":[{"schema_version":1,"event_id":"c0bb3744-d8ea-4c12-8d4e-4e32412fa875","occurred_at":"2026-12-12T09:00:00Z","name":"auth.sign_in_failed","account_ref":{"key_version":1,"digest":"384daec88bf9ab16f35e05ca7b50954529d67e194db4d0cf6458c12c045a0da5"}}]}
```

| Decision | Default severity | Reference | Extra field | Five-minute preset |
| --- | --- | --- | --- | --- |
| `framework.decision` | `high` | None | `action`: `sign_in_failed`, `access_denied`, `account_locked`, `csrf_rejected` | 20, 10, 3, or 10 reports |
| `auth.sign_in_failed` | `high` | `account_ref` optional | None | 10 for one known account, or 30 across 15 known accounts |
| `admin.action_denied` | `high` | `actor_ref` required | `action`: `data_export`, `role_change`, `api_key_create` | 5 for one actor + action |
| `auth.revoked_credential_presented` | `critical` | `credential_ref` required | None | First confirmed presentation of a revoked credential |

References use `key_version` (1–65535) and a 64-hex lowercase HMAC-SHA-256 digest of `debugbundle.security.v1\0<version>\0<purpose>\0<tenant>\0<id>` with a 32-byte (64-hex) `referenceKey`. `referenceKey`, `reference_key`, and `dbundle_sec_*` secrets are redacted by core `@debugbundle/redaction` and all 10 native SDK redactors (`INV-3`).

`202` returns indexed receipts (`accepted`, `duplicate`, `stale`, `invalid`, `conflict`, `limited`). Durably stored `stale` receipts are not counted as dropped.

## SDK capability, safety, and reliability parity

All 9 server SDKs support both referenced decisions (requiring `referenceKey`, `keyVersion`, `tenant`) and **identity-free mode** (omitting `referenceKey`/`keyVersion`/`tenant` when only calling `frameworkDecision(...)` or anonymous `signInFailed()`). Node also supports path-prefixed `.../v1/events` URLs, explicit `allowInsecureHttp` for loopback testing, immediate batch flushing at 25 queued events, `onDiagnostic` reporting for invalid security config, and automatic request capture inside `createNextHandlerWrapper`.

| Surface | Applicability | Factory / API | Identity-free mode | Redaction (`dbundle_sec_` + `referenceKey`/`reference_key`) | Verification |
| --- | --- | --- | --- | --- | --- |
| Node, Express, Fastify, Next.js (`@debugbundle/sdk-node`) | Applicable (built-in queue & HTTPS sender) | `debugbundle.security.*` | `security: { sourceSecret }` | Core `@debugbundle/redaction` | Unit + Docker integration + package smoke |
| Python, Flask, Django, FastAPI (`sdks/debugbundle-python`) | Applicable (local encoder + Django hooks) | `debugbundle.security(...)` | `debugbundle.security()` | `redaction.py` | Pytest vector, hook validation & privacy tests |
| PHP, Laravel, Symfony (`sdks/debugbundle-php`) | Applicable (local encoder + Laravel/Symfony hooks) | `DebugBundle::security(...)` | `DebugBundle::security()` | `TelemetryPrivacy.php` | PHPUnit vector, hook validation & privacy tests |
| WordPress (`sdks/debugbundle-wordpress`) | Applicable (PHP helper + `wp_login_failed` hook) | `Plugin::security(...)` | `Plugin::security()` | Inherits PHP SDK; browser asset bundle rebuilt on release | PHPUnit overlay & hook guard tests |
| Go, net/http, Echo, Gin (`sdks/debugbundle-go`) | Applicable (local encoder) | `debugbundle.Security(...)` / `SecurityFramework()` | `SecurityFramework()` | `redaction.go` + `telemetry.go` | `go test` vector & privacy tests |
| Java, Servlet, JAX-RS, Spring (`sdks/debugbundle-java`) | Applicable (local encoder) | `DebugBundle.security(...)` | `DebugBundle.security()` | `TelemetryPrivacy.java` + `DebugBundleConfig.java` | JUnit vector & privacy tests |
| Ruby, Rails, Rack, Sidekiq (`sdks/debugbundle-ruby`) | Applicable (local encoder) | `DebugBundle.security(...)` | `DebugBundle.security` | `redaction.rb` + `telemetry_privacy.rb` | RSpec vector & privacy tests |
| .NET, ASP.NET Core (`sdks/debugbundle-dotnet`) | Applicable (local encoder) | `DebugBundle.Security(...)` | `DebugBundle.Security()` | `DebugBundleRedactor.cs` + `TelemetryPrivacy.cs` | xUnit vector & privacy tests |
| Rust, Tower, Axum, Actix (`sdks/debugbundle-rust`) | Applicable (local encoder) | `debugbundle::security(...)` / `security_framework()` | `security_framework()` | `privacy.rs` | `cargo test` vector & privacy tests |
| Browser, Android, Swift, React Native, Relays | Client-only — no security sender; excluded from `recordRequestSecurity` | Inapplicable | Inapplicable | Covered across `@debugbundle/redaction`, Kotlin, Swift (case-sensitive token regex), and RN TS | Native privacy unit tests; release rebuild required for `@debugbundle/redaction` & WP browser assets |

**Release packaging note:** `sdks/debugbundle-js` pins published `@debugbundle/redaction@2.8.0` until the next package release. Publish `@debugbundle/redaction` first (and bump `tests/fixtures/privacy-conformance.json` + WordPress bundled browser assets) before releasing dependent JS/WordPress distributions.

## Project security protocol (`POST /v1/projects/{id}/security`)

Responses always send `Cache-Control: no-store` and stay bound to the canonical project (`canonical_project_required` otherwise).

- **Reads** (`summary`, `sources`, `list`, `detail`, `preview`): any canonical project member (`owner`, `admin`, `member`, `viewer`) via browser session or member token with read access.
- **Finding triage** (`resolve`, `resolve_many`, `reopen`, `reopen_many`, `expect`, `snooze`): canonical project `owner`, `admin`, or `member` (`viewer` and read-only tokens rejected with `403`).
- **Source administration** (`configure`, `revoke`, `create`, `rotate`): verified `owner` or `admin` only (`verified_security_admin_required`). `create` and `rotate` require an interactive browser session; `configure` and `revoke` accept interactive sessions or project-scoped `project:admin` tokens.

| `op` | Request fields | Result |
| --- | --- | --- |
| `summary` | none | `{ open_count, high_or_critical_open_count, total_count }` over 30 days |
| `sources` | none | `{ sources }` (max 50) |
| `list` | optional `status` (`open\|resolved\|snoozed\|expected\|all`), `limit` (1–100), `offset` | `{ request_coverage, sources, findings, total_count, more }` |
| `detail` | `id` | Finding with `investigation` v1 (`404 finding_not_found` if missing/expired) |
| `preview` | `scope` (`service`, `environment`, `method`, `path` allowing `.` except `..`, `status`: `401\|403\|429`) | Stateless capture & alert coverage evaluation |
| `resolve` / `resolve_many` | `id` / `ids` (1–100) | `{ ok: true, updated }` (suppresses pending alerts; `404` on unknown single `id`) |
| `reopen` / `reopen_many` | `id` / `ids` (1–100) | `{ ok: true, updated }` |
| `expect` | `id` | `{ ok: true }` (captures `expected_reasons`, suppresses pending alerts) |
| `snooze` | `id`, `snoozed_until` (future ISO 8601 UTC, max 365 days) | `{ ok: true }` (`400 invalid_snooze_until` if invalid/past) |
| `configure` | `id`, `enabled` (boolean) | `{ ok: true }` (pausing cancels pending alerts and bumps `revision`) |
| `create` / `rotate` / `revoke` | scope or `id` | One-time `{ id, secret }` (interactive only) or `{ ok: true }` |

CLI: `debugbundle security <op> --project <uuid> [--id <uuid>] [--ids <csv>] [--status <status>] [--limit <n>] [--offset <n>] [--until <ISO8601>] [--enabled <true|false>] [--input '<json>'] --json`.
Ordinary MCP (`group: "security"`): `get_project_security` (`readOnlyHint: true`) and `manage_project_security`. Hosted OpenAI MCP (`INV-26`) and restricted 5-tool agent mode expose neither tool.

## Storage and operations

Apply forward migration `202612130001_add_application_security` through the checksum-checked runner (`db-migrate`) before starting the API or worker. Empty-schema bootstrap (`db-bootstrap`) is never used as an upgrade path. API and worker readiness checks verify the migration ledger and required tables, indexes, columns, and constraints (`securitySchemaAvailable`).

Tables added: `security_sources`, `security_receipts` (7d retention), `security_request_observations` (1h retention), `security_findings` (30d retention, pattern-grouped), `security_alert_deliveries` (30d retention), `report_security_facts` (366d retention), and `alert_delivery_usage.security` (`boolean NOT NULL DEFAULT false`). Retain additive tables on rollback. Legacy consolidated origins cannot ingest or emit security findings; recreate sources on the canonical project. Project deletion cascades.
