# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project follows Semantic Versioning once production is reached.

## [Unreleased]

## [1.45.1] - 2027-01-01

### Changed

- Streamline the **AI & MCP** (`/mcp`) connection card (`apps/web/src/components/system/mcp-connect-card.tsx`) by placing client tabs first, removing the persistent bordered OAuth notice banner, scoping the Remote MCP Server URL and 1-line read-only default helper to browser-connector tabs (`Gemini`, `Claude`, `ChatGPT`), and keeping `CLI / REST` and `Local stdio` free of OAuth consent clutter.
- Upgrade Storefront `dev-mock` checkout evidence (`scripts/dev-mock/checkout.json`, `scripts/dev-mock/incident-bundles.ts`) to observed SDK throw-site exception evidence with retained inputs and probe context, and replace the periodic analytics chart series (`scripts/dev-mock/analytics.ts`) with a realistic non-periodic 30-day traffic pattern.

## [1.45.0] - 2027-01-01

### Added

- Expand hosted **Custom Remote MCP** (`https://mcp.debugbundle.com/mcp`, alias `/custom`) to complete cloud read parity (39 read tools across 9 read scopes by default) plus opt-in full-stack management (+13 consolidated management tools across 5 write scopes: `incidents:write`, `security:write`, `monitoring:write`, `automation:write`, `reports:write`, 52 total tools) while keeping the official OpenAI ChatGPT plugin (25 read-only tools) and `dbundle_agent_*` tokens (5 read tools) strictly unchanged (`packages/auth`, `packages/mcp-core`, `packages/storage`, `apps/api`).
- Add `custom_oauth` `ProjectJobInitiator` authorization in `packages/storage/src/project-job-authorization.ts` and `report-read-authorization.ts` so worker jobs queued from Custom Remote MCP fail closed if the grant is revoked, narrowed, or lacks required write/org-wide scopes or live project roles.
- Enforce live RBAC and scoped `dbundle_mem_*` token-policy intersection (`SEC-25`), `SEC-27` SSRF guardrails on alerts, webhooks, and health checks, `SEC-23a` secret non-leakage on webhooks and probes, `SEC-24` audit logs (`actor_type: "custom_oauth" | "member_token"`), and `30/min` write rate limits (`SEC-35`) across all Custom Remote MCP management operations.
- Update `/oauth/custom-consent` with a **Read-only** (default) vs **Full management** access-level toggle, collapsible opt-in management scopes, and dynamic risk disclosure, and update **AI & MCP** (`/mcp`) with **Read or manage** status, **Antigravity / Cursor / VS Code** remote OAuth setup, **Read & manage** vs **Read-only** connection badges, and CLI quickstart guidance (`apps/web`, `scripts/dev-mock/custom-mcp.ts`).

### Fixed

- Sanitize NUL code units (`U+0000`) and unpaired UTF-16 surrogates across event normalization, analytics privacy, evidence context, metadata grouping, processed events, ingestion diagnostics, and durable worker job payloads (`packages/event-normalizer/src/unicode-safety.ts`, `packages/storage`) so malformed Unicode never fails PostgreSQL UTF-8 or JSONB persistence.
- Throw `oidc-provider`'s `errors.InvalidTarget` in `packages/auth/src/openai-oidc-configuration.ts` when an unauthorized OAuth `resource` indicator is requested so `/oauth/authorize` and `/oauth/token` return structured `400 invalid_target` responses instead of `500`.
- Refine synthetic Storefront `dev-mock` alert rules and grouped delivery fixtures, replace expired `2027-01-01` fixture timestamps in `tests/apps/web/web-offer-inventories.test.tsx`, and sync `tests/infrastructure/rust-sdk-release.test.ts` with `sdks.json` Rust SDK `1.3.7`.

## [1.44.2] - 2026-12-31

### Fixed

- Wrap `POST /v1/analytics/flows/:id/:key/withdraw` in `flowError` handling (`apps/api/src/routes/analytics-flows.ts`) so non-existent flow keys return `404 analytics_flow_not_found` (matching `start`, `step`, `handoff`, and `arrive`) instead of throwing uncaught `500` `not_found` backend exceptions.
- Prune >90-day-old `project_invites` rows across both active and consolidated legacy projects inside a scoped transaction in `pruneExpiredOperationalRecords` (`packages/storage/src/operational-retention.ts`), skipping active project merges and temporarily scoping transaction-local `debugbundle.project_deletion_origins` only for expired consolidated invite origins so `cleanup-retention` no longer trips `project_consolidated` while preserving the consolidation guard for normal writes and deletes.

## [1.44.1] - 2026-12-31

### Fixed

- Remove inherited root `application/octet-stream` content-type parser inside the encapsulated `payout-evidence` Fastify plugin scope (`apps/api/src/routes/payout-evidence.ts`) before registering the multi-byte receipt upload parser so hosted API startup with OpenAI/Custom MCP enabled never throws `FST_ERR_CTP_ALREADY_PRESENT`, while preserving the root 1-byte `/mcp` and `/custom` OAuth discovery parser.

## [1.44.0] - 2026-12-31

### Added

- Unify hosted Remote MCP onto the canonical `https://mcp.debugbundle.com/mcp` endpoint and `https://api.debugbundle.com/oauth/*` authorization server via client-ID and Bearer token-prefix multiplexing (`apps/api/src/openai-oauth-http.ts`, `apps/api/src/custom-oauth-http.ts`, `apps/api/src/openai-mcp-http.ts`, `apps/api/src/custom-mcp-http.ts`, `packages/mcp-core/src/custom-mcp-server.ts`): advertises `registration_endpoint` (`/oauth/register`), `["private_key_jwt", "none", "client_secret_post", "client_secret_basic"]`, and RFC 9728 `/.well-known/oauth-protected-resource/mcp`; keeps OpenAI's CIMD `private_key_jwt` flow and live ChatGPT/Codex grants untouched; preserves `/custom` and `/custom-oauth/*` as permanent backwards-compatible aliases; adds additive migration `202612310001_unify_mcp_oauth_resource` with fail-closed startup validation and `UNIFIED_MCP_AUTH_ENABLED=false` kill switch.
- Add referral payout evidence upload/review, safe batch cancellation & ledger release, expanded payout methods (PayPal, US ACH alongside IBAN/Wise/Revolut), payout lifecycle emails, and orphan reconciliation dismissal audit with additive migration `202612310002_add_referral_payout_evidence_and_lifecycle` and fail-closed startup validation (`packages/storage/src/payout-system-schema.ts`, `apps/api/src/routes/payout-evidence.ts`, `apps/web/src/components/system/operator-payout-review-card.tsx`).
- Expand product analytics filtering, server-side bot/prerender filtering (`Sec-CH-UA`, headless/prefetch/prerender headers, modern crawlers), and analytics overview/metrics parity across HTTP API, `@debugbundle/shared-types` `3.18.0`, `@debugbundle/cli` `1.39.0`, `@debugbundle/mcp` `1.39.0`, `@debugbundle/openclaw-plugin` `1.39.0`, and dashboard UI.

### Changed

- Promote `https://mcp.debugbundle.com/mcp` as the single canonical Remote MCP URL in **Dashboard → AI & MCP** and public documentation.
- Sync `sdks.json` Rust SDK version to `1.3.7` and override transitive `ws` to `8.23.4` in `pnpm-workspace.yaml`.

## [1.43.1] - 2026-12-30

### Changed

- Batch raw error/incident ingestion and analytics ingestion persistence (`apps/api/src/routes/ingestion-persistence.ts`, `packages/storage/src/raw-ingestion-admission.ts`, `packages/storage/src/analytics-ingestion-admission.ts`, `packages/storage/src/ingestion-services.ts`): upload gzipped S3 payloads with bounded concurrency (6), commit held raw admissions and admitted analytics claims in a single PostgreSQL transaction per organization/billing window via `enqueueBatch`, and read active-window raw ingestion usage directly from `org_usage_counters` once seeded instead of repeating a 3-table `incident_events` join on every request.
- Combine per-event analytics unique-subject checks (`hour` + `day`) into a single PostgreSQL `unnest` CTE roundtrip (`packages/storage/src/analytics-rollup-uniques.ts`) and isolate `aggregate-analytics-events`, `build-analytics-bundle`, and `evaluate-analytics-opportunities` onto their own worker lane (`apps/worker/src/analytics-lane.ts`) so analytics bursts never stall real-time incident normalization or alerting.
- Tighten ephemeral retention windows while keeping all documented rollups and customer-facing reports intact (`packages/storage/src/retention-store.ts`, `packages/storage/src/operational-retention.ts`, `packages/storage/src/availability-check-store.ts`): prune `analytics_usage_claims` past 60 days (committed rows only), `analytics_ingestion_ledger` past 30 days once raw S3 objects are deleted, unlinked daily `analytics_rollup_uniques` past 30 days (retaining incident-linked funnel/transition rows for `aggregate_retention_months`), settled `raw_ingestion_admissions` past 30 days, and ephemeral `account_metric_events` past 45 days (preserving `account_metric_periods` totals and lifecycle markers); parallelize retention S3 object deletions with bounded concurrency (8) and bound availability result purges to 1,000 rows per 5-minute pass.
- Add additive forward PostgreSQL migration `202612300002_add_ingestion_analytics_retention_indexes` with 5 retention indexes (`availability_check_results_completed_at_idx`, `account_metric_events_occurred_at_idx`, `raw_ingestion_admissions_queued_expiry_idx`, `analytics_ingestion_ledger_prune_idx`, `analytics_rollup_uniques_prune_idx`) and fail-closed startup readiness validation.

### Fixed

- Classify `CUSTOM_MCP_OAUTH_TABLES` as `unchanged_account` in `packages/storage/src/project-merge-inventory.ts` so project consolidation inventory checks stay complete alongside the 1.43.0 Custom MCP OAuth tables.

## [1.43.0] - 2026-12-30

### Added

- Add an isolated hosted **Custom Remote MCP** endpoint (`https://mcp.debugbundle.com/custom`, feature-gated via `CUSTOM_MCP_ENABLED`) with a dedicated OAuth 2.1 authorization server (`https://api.debugbundle.com/custom-oauth`, RFC 8414 discovery across all three issuer path variants, RFC 9728 resource metadata, bounded RFC 7591 Dynamic Client Registration for public and confidential PKCE `S256` clients, user-managed manual OAuth clients, per-project consent scoping, and 90-day sliding refresh rotation with immediate family revocation on replay), plus direct Bearer support for read-permitted `dbundle_mem_*` and single-project `dbundle_agent_*` tokens — without altering the frozen official OpenAI Plugin (`/mcp`, `/oauth/*`).
- Add additive forward Postgres migration `202612300001_add_custom_mcp_oauth` (`custom_oauth_clients`, `custom_oauth_interactions`, `custom_oauth_grants`, `custom_oauth_authorization_codes`, `custom_oauth_access_tokens`, `custom_oauth_refresh_tokens`) with fail-closed startup validation and bounded worker expiry cleanup.
- Add the dashboard **AI & MCP** onboarding and connection-management page (`/mcp`), the Custom OAuth consent page (`/oauth/custom-consent`), and local `dev-mock` handlers (`scripts/dev-mock/custom-mcp.ts`) with setup flows for Gemini, Claude, ChatGPT (including direct official plugin install link), Claude Code, Codex, Cursor / VS Code, and CLI / REST.

### Changed

- Consolidate OpenAI Plugin connection listing and revocation into the unified **Connected AI assistants** section under **AI & MCP** (`/mcp#connected-assistants`) and update the OpenAI consent revocation link accordingly.

## [1.42.4] - 2026-12-30

### Fixed

- Decouple hosted OpenAI OAuth refresh tokens from ephemeral 14-day browser OIDC sessions (`expiresWithSession: false`, with on-read normalization for pre-existing refresh tokens) so active ChatGPT, Codex, and OpenAI plugin scanner connections are no longer disconnected every 14 days.
- Move hosted OpenAI OAuth refresh families and grants to a 90-day sliding inactivity window (rotating once 33% / ~30 days elapses, without `oidc-provider`’s default 1-year rotation cutoff), atomically extending both `oauth_authorization_grants.expires_at` and the encrypted `Grant` artifact’s `expires_at`/`payload.exp` in the same Postgres transaction with `FOR UPDATE` grant lock ordering matching revocation, and self-healing legacy grants whose expiry trails their current refresh token.
- Keep temporary synthetic reviewer grants fixed and non-sliding at 30 days (including when `OPENAI_REVIEWER_ACCESS_ENABLED=false` while `OPENAI_REVIEWER_USER_ID` is set).

## [1.42.3] - 2026-12-30

### Fixed

- Guard GitHub OAuth token exchange against ByteString header errors and transient upstream fetch failures (`POST /v1/auth/github/token/exchange`), classifying upstream GitHub rate limits (`429`, `slow_down`, `403` with `x-ratelimit-remaining: 0`) as `429 { error: "rate_limited" }` with clamped `Retry-After` on device flow start and backing off cleanly on device polling instead of returning `503`.
- Split CLI GitHub OAuth routes into `apps/api/src/routes/auth-github-cli.ts` and extract shared streaming hosted dogfooding transport into `packages/node-http/src/dogfooding-transport.ts` with `controller.abort()` cleanup and bounded request timeouts.
- Respect route-specific `bodyLimit` values in `registerApiContentLengthLimit`, normalize gzip/chunked 413 responses, and add null/timeout guards across GitHub, Slack, avatar, and worker notification HTTP calls.
- Upgrade dogfooding SDK pins to `@debugbundle/sdk-node@3.7.5` and `@debugbundle/sdk-browser@3.7.5` (skipping Fastify 4xx capture, preserving Node 24+ stack metadata, and covering browser `exception-evidence` branches).

## [1.42.2] - 2026-12-30

### Fixed

- Remove the collapsed `1px` border width on the compact sidebar project switcher trigger (`group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:justify-center`) and drop the redundant border on the `All projects` icon tile so project favicons and icons align cleanly without clipping in compact mode.
- Add `group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:select-none` to `SidebarGroupLabel` so hidden collapsed section headings (`Monitor`, `Automation`, `Project`) no longer overlap and block clicks or hover tooltips on the `← All projects` back link and preceding sidebar buttons (`Analytics`, `GitHub`).

## [1.42.1] - 2026-12-29

### Added

- Persist desktop sidebar expanded/collapsed state across reloads and keyboard toggles (`Ctrl/Cmd+B`) in `apps/web` (`sidebar-state.ts`, `SIDEBAR_STATE_STORAGE_KEY`) without letting mobile drawer toggles overwrite desktop preference.
- Add `## Trust, privacy, and pricing` links (`/security/`, `/privacy/`, `/docs/security/`, `/docs/security/redaction/`, `/pricing/`) to the generated `llms.txt` artifact and a concise **Privacy, Hosting & Trust** summary to `README.md`.

### Changed

- Upgrade the web dashboard theme switcher to support explicit **Light**, **Dark**, and **System** modes across both the standalone `ThemeToggle` dropdown and an inline icon radio row (`ThemeMenuSection`) inside the account menu.
- Guard theme `localStorage` reads/writes against restricted browser storage and synchronize theme changes across tabs via `storage` events.

## [1.42.0] - 2026-12-28

### Added

- Add additive `metrics.open_improvements` (`integer >= 0`, default `0`) to project list, detail, and update responses (`GET /v1/projects`, `GET /v1/projects/:id`, `PATCH /v1/projects/:id`), OpenAPI, storage, and `project-management-client`, reusing the visible-open and 404 scanner-noise SQL predicates shared with the improvements inventory (`@debugbundle/cli` `1.38.1`, `@debugbundle/mcp` `1.38.1`, `@debugbundle/openclaw-plugin` `1.38.1`).
- Add the `Open improvements by project` top breakdown bar (`WorkspaceImprovementsDigest`, sharing `WorkspaceProjectDigest` with Incidents) on the workspace Improvements page with `?status=` and `?project_id=` URL sync and preserved filters across Opportunities and Weekly reviews tabs.
- Add dedicated layout-matched loading placeholders (`TablePlaceholder`, `StatCardsPlaceholder`, `HealthStatusPlaceholder`, `DetailPagePlaceholder`, `AnalyticsOverviewPlaceholder`, `AnalyticsLayoutPlaceholder`, `AnalyticsAudiencesPlaceholder`, `WorkspaceAnalyticsPlaceholder`, `ProjectSectionPlaceholder`, `BillingPagePlaceholder`, `ReportsPagePlaceholder`, `SettingsCardPlaceholder`, `DashboardIncidentStripPlaceholder`, `WorkspaceProjectDigestPlaceholder`, `ChartPlaceholder`) and session-scoped SWR cache hydration (`peekDashboardJson`, `peekCachedView`, `writeCachedView`) across Dashboard, Project Overview, Analytics, Health Status, Incidents, Improvements, Reviews, and Settings views.

### Changed

- Remove top border accents from main heading cards and KPI tiles in Reports and Weekly Improvement Reviews across the web dashboard, standalone HTML/PDF exports, and email templates so cards use a uniform border frame matching Dashboard's stat cards.
- Add distinct light and dark CSS tokens for charts (`--chart-1`..`--chart-5`), semantic statuses (`--info`, `--warning`, `--warning-foreground`, `--success`), and skeletons (`--skeleton`), tighten light-mode warning accents, fix `sidebar-border` oklch usage, and improve dark-mode contrast for minor daily health badges.
- Remove the secondary colored border around `ProjectColorTagDot` (`data-slot="project-color-tag-dot"`).
- Lock `SectionCards` row height, show height-matched inline skeletons instead of `"—"` / `"Loading…"`, synchronously hydrate `useDashboardInsights` and `WorkspaceProjectsProvider` without `setTimeout(0)`, keep previous table/chart rows softly dimmed during filter/timeframe transitions, and lower the default deferred-skeleton reveal delay to `150ms` (`delayMs={0}` on cold Dashboard/Overview blocks).

### Fixed

- Enable touch scrolling inside the mobile project switcher popover by portaling `PopoverContent` into the enclosing mobile sidebar Sheet (`[data-slot="sidebar"][data-mobile="true"]`), bounding popover height to `--radix-popover-content-available-height`, and applying `overscroll-contain touch-pan-y` to `[data-slot="project-switcher-list"]`.
- Invalidate `/v1/projects` cache entries on improvement resolve/reopen/snooze and invalidate dependent `setup-summary`, `overview-health`, and `workspace-traffic` cached views on settings and availability-check mutations.

## [1.41.2] - 2026-12-28

### Fixed

- Remove `Content-Type: application/json` (`buildBrowserSessionHeaders(true)`) from bodyless `DELETE /v1/weekly-report-channels/:id` and `POST /v1/projects/:id/agent-tokens/:id/revoke` browser requests so Fastify no longer rejects them with HTTP `400` empty-JSON-body errors.

## [1.41.1] - 2026-12-28

### Changed

- Switch the workspace Incidents project breakdown bar (`WorkspaceIncidentsDigest`) from today's trends to all-time open and regressed incident counts (`Open incidents by project`) synced with workspace project refreshes and bulk actions.

### Fixed

- Fix `build-bundle` worker failures caused by querying nonexistent `project_github_repos.repo_full_name` in `getDeploymentForServiceAt`; compose `pgr.repo_owner || '/' || pgr.repo_name` across merged project origins and map `github_repo_full_name` onto `configuredDeploy.repo` so `context.git.repo` and `context.suspect_deploy.compare_url` populate.
- Classify `incident_context_events` (`CORE_EFFICIENCY_AND_CONTEXT_TABLES`) as `retained_origin` in `PROJECT_MERGE_TABLE_DISPOSITIONS` so project merges pass inventory completeness checks.
- Map `oidc-provider` `SessionNotFound` errors on `/oauth/interaction/:uid` (`GET`/`POST`) to HTTP `400 oauth_interaction_invalid` instead of HTTP `503 oauth_consent_unavailable`, while keeping backend outages failing closed with `503`.
- Default `ALERT_ENVIRONMENT_WRITES_ENABLED` to `true` in API defaults and self-host Compose/env templates while keeping `ALERT_ENVIRONMENT_WRITES_ENABLED=false` as an explicit kill-switch during upgrades from older runtimes.
- Prevent the project switcher search input from auto-focusing on mobile/coarse-pointer devices, align its search and clear icons with `InputGroup`, and ensure mobile inputs stay at least `16px` (`text-base`) across the project switcher, capture policy custom fields, and OTP input to prevent iOS Safari auto-zoom.

## [1.41.0] - 2026-12-25

### Added

- Add compiled production ESM runtime build (`scripts/build-runtime.mjs`, `npm run runtime:build`) compiling API, Worker, migration runner, PDF child, and outbound guard directly for Node 24 without `tsx` or dev dependencies.
- Add forward migration `202612250001_add_core_indexes_context_events_and_secret_columns` with hot query indexes, TTL-indexed `incident_context_events` for log/probe/cross-service trace correlation, additive encrypted webhook/alert signing-secret columns, and regression/flapping tracking.
- Add Noise Shield #7 (`threshold_transient_network_and_chunks`) and negotiated `client_noise_shield` in `GET /v1/sdk/config` with zero-raw-write `error_suppressed` rollup accounting in `POST /v1/events` (`@debugbundle/shared-types` `3.17.0`, `@debugbundle/redaction` `2.10.0`).
- Add `v5` cross-runtime exception fingerprinting (with `v1`–`v4` aliases), additive `BundleV1` enrichments (`application_context`, `occurrence_delta`, `timeline`, `suspect_deploy` with GitHub compare URL, expanded dependency inference, impact estimates, embedded `reproduction` v2), and `--compact` / `compact: true` agent briefs across API, CLI (`@debugbundle/cli` `1.38.0`), and MCP (`@debugbundle/mcp` `1.38.0`, `@debugbundle/openclaw-plugin` `1.38.0`).
- Add zero-dependency local Source Map v3 VLQ resolution (`--source-maps [<dir>]`) on `debugbundle explain` and `debugbundle bundle`.
- Add bounded streaming `Content-Encoding: gzip` support on `POST /v1/events`, 15-second LRU hot ingestion read caching with immediate mutation/revocation invalidation, direct Postgres `worker_jobs` batch enqueue with Redis pub/sub wakeup, and out-of-transaction worker S3 prefetch.
- Add AES-256-GCM envelope encryption for webhook/alert signing secrets, AWS S3 SSE-S3 on uploads, bounded operational retention (`AUDIT_LOG_RETENTION_DAYS=90`), and zero-Zod `@debugbundle/shared-types/browser-lite` export.

### Changed

- Harden `@debugbundle/redaction` `2.10.0` with acronym CamelCase splitting, DB/broker connection-string scrubbing, expanded provider/PEM/SSN/form-urlencoded detection, targeted percent-decode, benign metadata preservation, and `"sideEffects": false`.
- Decouple worker periodic delivery schedulers onto independent intervals, consolidate DB/Redis pools, move full schema verification to startup while keeping `/ready` lightweight, and escalate alert cooldowns on flapping incidents.
- Remove frame backgrounds and borders whenever a project icon is visible across the dashboard, remove the `Logo` / `Initials fallback` row from Project details in favor of a full-width icon + name row above a 2×2 metadata grid, and capitalize `Default environment` display labels.

### Fixed

- Lock down `GET /v1/account/export` column allowlists so signing secrets, token hashes, and webhook ciphertexts are never exported; enforce `sanitizeEvent()` and `0o700`/`0o600` permissions on local CLI `.events.json` and `state.json`.
- Fix Noise Shield confirmed HTTP >= 400 resource bypass (`resource_observations.items[]`), same-site CDN subdomain classification, `deploy_metadata` non-incident guard, `get_logs` filtering, case-insensitive `Host` lookup in `repro-engine`, spike baseline math, and stale-client regression filtering.

## [1.40.0] - 2026-12-22

### Added

- Add additive optional `unlinked_completions` to `AnalyticsFlowReportSchema` (top-level and per `sources[]` row) and rank flow sources by linked starts plus unlinked completions (`@debugbundle/shared-types` `3.16.0`, `@debugbundle/cli` `1.37.0`, `@debugbundle/mcp` `1.37.0`, `@debugbundle/openclaw-plugin` `1.37.0`).
- Add server-side crawler and headless User-Agent filtering for `analytics_event` ingestion (non-retryable `analytics_bot_filtered` rejection before quota or persistence) and public flow capture (`200 { ignored: true }`, keeping `withdraw` allowed) without affecting debug capture or server relays.
- Signal newly created accounts via `created_user` on `POST /v1/auth/verify-code` (for the first-party browser profile `application/json; profile=debugbundle-internal` only) and `?signup=1` on `GET /v1/auth/github/callback` so internal dogfooding emits `account_created` conversions accurately.
- Adopt `@debugbundle/sdk-browser` `3.6.0` and `@debugbundle/sdk-node` `3.6.0` in core and the web dashboard for tab-scoped standard sessions, manual SPA `routeChange()` transitions, expanded UA parsing, and client-side bot filtering.

### Changed

- Surface unlinked completions in the Analytics Flows summary line and `Sources` table, keep the Analytics Overview KPI row uniform 2-line height with a zero-conversion hint line below the grid, and clarify `Capture semantic actions` copy in Project Analytics Settings.
- Use project color-tag hex backgrounds with contrast-aware ink on fallback `ProjectAvatar` initials, sharing `usesDarkProjectColorTagInk` with `ProjectColorTagPicker`.
- Replace hardcoded internal web flow source attribution with sanitized `utm_source` → external referrer hostname → tab-carried attribution → `"direct"`, rejecting sensitive/token/card patterns and clearing on withdrawal.

### Fixed

- Defer initial internal web `auth_state` context and route view until session resolution finishes, eliminating `"unknown"` auth-state pageview races.
- Add `account_created` conversion tracking guarded against unmount races and double-firing on both email verification and GitHub OAuth signups.

## [1.39.1] - 2026-12-22

### Fixed

- Restore `packages/storage/src/project-configuration-guard-schema.ts` to match the applied `202611030002_add_project_consolidation` migration checksum; keep the updated `projects_consolidation_guard` trigger strictly in the new forward migration `202612220001_add_project_website_url_and_icons`.

## [1.39.0] - 2026-12-22

### Added

- Add optional `website_url` and S3-backed project logos/favicons (`POST /v1/projects/:id/icon`, refresh, delete, and authenticated serving with `nosniff` + sandbox CSP) across storage, API, OpenAPI, `project-management-client`, and the dashboard (`@debugbundle/shared-types` `3.15.0`, `@debugbundle/cli` `1.36.0`, `@debugbundle/mcp` `1.36.0`, `@debugbundle/openclaw-plugin` `1.36.0`).
- Add an adaptive project switcher and 3-group project sidebar (`Monitor`, `Automation`, `Project`) replacing the multi-tab project bar, with framed organization icons and 1-click return to workspace views.
- Add contextual top-right help drawers (`PageHelpDrawer`) with verified documentation links and portal workspace/project page actions into the top-right header across views.
- Add multi-project colored traffic chart on workspace Analytics (`Traffic across projects`) and a project breakdown filter bar (`Today's incidents by project`) on workspace Incidents.
- Add a 6-box OTP verification input (`InputOTP`) for email sign-in verification.

### Changed

- Migrate Smart Reports and Weekly Improvement Reviews AI generation to Gemini Helium (`gemini-helium`), updating model schemas, pricing, evaluation tooling, and `mcp-core` report schema enums.
- Redesign Smart Reports and Weekly Improvement Reviews across web UI, HTML/PDF downloads, and email (including tighter mobile email padding, visual summary cards, and semantic color treatments for positive notices and partial health checks).
- Polish dashboard UX: full-width vertical stacking for Webhooks and Members table pairs, sticky bottom bulk-selection bars without layout shift, multi-level `Parent > Item` breadcrumbs (including `Improvements > Weekly reviews > <project>`), simplified workspace Analytics (redirecting legacy `/analytics/workspace/bundles` to `/analytics/workspace`), centered color-tag checkmarks, streamlined Project Details, and harmonized destructive card rings.

### Fixed

- Fix the dashboard setup guide falsely reporting notifications as unconfigured when notification channels are already active (`DashboardSetupFacts.notifications`).
- Suppress routine 4xx OpenAI OAuth operational signals from internal error alerts.
- Split `packages/storage/src/types.ts` into `runtime-types.ts` with barrel re-exports.

### Upgrade

- Apply the forward migration `202612220001_add_project_website_url_and_icons` before starting the API and worker (runtime readiness fails closed if missing). Retain the additive schema if rolling back.
- Set `SMART_REPORT_AI_API_KEY` and `SMART_IMPROVEMENTS_AI_API_KEY` to a Gemini API key supporting `gemini-helium` before enabling AI report/review generation.

## [1.38.0] - 2026-12-17

### Changed

- Update the USD billing catalog to Solo $19/mo ($180/yr), Team $49/mo ($468/yr), and Business $99/mo ($948/yr), with extra capacity units at $5/mo ($48/yr) across all paid tiers (`Save 20% with yearly billing`).
- Standardize paid capacity unit allowances across Solo (3 units), Team (15 units), and Business (30 units) via shared `CAPACITY_UNIT_ALLOWANCES` (`+10,000` ingested events, `+1,000` bundle requests, `+400` retained bundles, `+50` remote activations, `+25,000` analytics events, `+5,000` analytics sessions, `+1,000` journey samples, `+100` analytics bundles, `+300` alert deliveries, `+1,000` webhooks per unit).
- Raise Free tier allowances to `4,000` monthly ingested error events and `10,000` analytics events / `2,000` sessions / `200` journey samples / `10` analytics bundles per month.
- Align hosted endpoint health check caps to `3 / 10 / 20 / 30` active checks and `3 / 10 / 20 / 30` monitored projects across Free, Solo, Team, and Business while preserving existing checks safely without deletion.

### Removed

- Remove unused `BillingPurchaseNotice` trial-wait banner component superseded by immediate verified-owner checkout.

## [1.37.0] - 2026-12-17

### Added

- Surface verified, sanitized occurrence context (`Observed on` route template, verified OS, browser, and device type — omitting `"unknown"` and never parsing raw user agents) on immediate email, Slack, Discord, and v1 custom alert-webhook notifications without bundle fetches, while omitting conflicting occurrence context in grouped digests and preserving legacy v0 webhook payloads.

### Changed

- Improve unclear incident titles (`Ma`, `Script error.`, `[object Object]`, `Unknown error`) across hosted, direct-storage, and local CLI (`@debugbundle/cli` `1.35.0`) processing while preserving raw redacted event/bundle evidence, `normalized_message`, fingerprints, and existing stored titles across repeats, spikes, and regressions.
- Format failed `request_event` incident titles with verified method, safe route template, and HTTP status (e.g. `POST /orders/{id} failed (HTTP 500)`) without altering `v2` fingerprints.
- Render bounded, HTML-escaped incident summaries in immediate alert emails and formatted `condition_type` labels with `allowed_mentions: { parse: [] }` in Discord alerts.

### Fixed

- Preserve numeric/bracketed log prefixes (such as `[404] Product not found`), HTTP status codes (`403`, `502 Bad Gateway`), fault codes (`EIO`), and non-Latin short text in incident titles while stripping unsafe control, ANSI escape, and Unicode BiDi characters.
- Harden Noise Shield `filter_opaque_script_errors` (`@debugbundle/shared-types` `3.14.0`) to ignore browser SDK fallback `onerror` wrapper frames while keeping any real non-SDK frame eligible for triage.
- The generated `llms.txt` now links to [DebugBundle for ChatGPT](https://debugbundle.com/docs/mcp/openai-plugin/) under its published name. Refreshing the site’s documentation index preserves the new label.
- Update `vite` override to `>=8.1.7` (`8.1.7` / `8.4.4`) to resolve `GHSA-p4f5-76q4-ffq7`.

## [1.36.1] - 2026-12-15

### Fixed

- Prevent long request paths, hostnames and asset directories from causing HTTP 500 errors when previewing or creating capture rules. Generated names and labels can now use an ellipsis. Suggestions preserve the complete matching conditions and omit any rule whose conditions exceed the supported limits.

## [1.36.0] - 2026-12-14

### Added

- Enable six built-in **Noise Shield** filters by default across browser and backend ingestion (suppressing automated `webdriver` bots, non-actionable third-party/extension/localhost resource noise, transient 15-minute sub-threshold failures requiring 3 distinct sessions for scripts/styles or 5 for media, and expected `429` rate limits demoted to context while preserving security tracking), with per-project controls and 7-day filtered counters via API, CLI (`capture-policy get/set --noise-shield`), ordinary MCP (`get_capture_policy`/`update_capture_policy`), and Project Settings.
- Support session-distinct capture rule threshold counting (`threshold_count_mode`: `"events" | "distinct_sessions"`) and add `v4` route-independent frontend exception grouping with `:slug`, URL/query/hash stripping, and high-entropy ID normalization (`route_template`) for JS/Ruby/Python/Go/Rust/PHP/Java/.NET SDKs.
- Show a noise-triggered footer hint in incident alert and digest emails when three or more alert emails hit the same project within 24 hours, linking to `/projects/:id/settings#notifications` (or `/settings#notifications` for account daily digests) and `/docs/managing-noise`.

### Changed

- Arrange Billing **Allowance capacity** metrics in a 2×2 card grid and declutter Account Settings (`Notifications` collapsible with `#notifications` deep-link expansion, `OpenAI connections` in the primary column, compact `Profile` with inline verification badge, and streamlined telemetry/export/deletion cards) while running hosted first-party dogfooding analytics automatically whenever configured.

### Fixed

- Render email table horizontal dividers on dedicated `colspan="2"` `<td>` rows under `border-collapse: separate` with light color-scheme hints so Apple Mail does not darken dividers unpredictably.

### Upgrade

- Apply the forward migration `202612140001_add_noise_shield_and_session_thresholds` before starting the API and worker. Retain the additive schema if rolling back the application.

## [1.35.0] - 2026-12-14

### Added

- Support switching between Solo, Team, and Business during an active 14-day no-card trial without resetting `trial_ends_at` via `POST /v1/billing/trial/plan`, `debugbundle billing trial switch`, MCP `switch_trial_plan`, and OpenClaw `debugbundle_switch_trial_plan`, with downgrade cleanup on lower-tier switches.
- Retain retired Stripe Price IDs through `STRIPE_LEGACY_*_PRICE_IDS` configuration so existing grandfathered subscriptions remain readable across webhooks, sync, and upgrades while keeping retired prices unpurchasable for new checkouts.
- Enforce optional Cloudflare Turnstile server-side verification (`TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`, rejecting Cloudflare dummy test secrets when `NODE_ENV=production`) on `/v1/auth/request-code`, `/v1/billing/checkout`, and `/v2/offers/checkout`, alongside `payment_method_options.card.request_three_d_secure: "any"` on Stripe Checkout Sessions.

### Changed

- Update the USD billing catalog to Solo $19/mo ($192/yr), Team $49/mo ($468/yr), and Business $149/mo ($1,488/yr), and update extra capacity units to $5/mo ($48/yr) across all paid plans.
- Unify the one-time no-card trial at 14 days across Solo, Team, and Business with 3-day and 1-day expiry reminder emails (`trial_ending_soon_3d_email` and `trial_ending_soon_1d_email`), and permit immediate conversion to any paid tier once the owner's email is verified (removing the temporary 7-day wait).

### Security

- Enforce strict sliding-window checkout admission limits of 3 requests/hour per user account and 5 requests/hour per IP on `/v1/billing/checkout` and `/v2/offers/checkout`, returning `429 rate_limited` with `Retry-After` and audit logging before billing provider or Turnstile calls.

## [1.34.0] - 2026-12-13

### Added

- Investigate patterns in eligible server request failures and optional backend decisions under Project → Security. Triage findings through the dashboard, API, CLI or developer MCP.
- Route qualifying findings through existing project alerts. Include security trends in Reports v3 and preventative recommendations in Smart Improvements. Older report formats remain available.
- Use the split sign-in and onboarding views, with offers shown when detected. The local demo opens on Storefront.

### Security

- Redact security source secrets and reference keys in telemetry. Keep backend decisions separate from ordinary events.

### Upgrade

- Apply the forward migration `202612130001_add_application_security` before starting the API and worker. Retain the additive schema if rolling back the application.

## [1.33.2] - 2026-12-06

### Fixed

- Make the dashboard's incident legend show every project that fits and format uptime displayed as 100% without decimal places.
- Include allow and threshold rules in weekly improvement review context and record terminal review failures consistently.
- Acknowledge a missing raw event only when its project and event have a committed processing receipt.
- Let updated DebugBundle clients adopt unchanged legacy managed instructions while protecting local edits.

### Security

- Update cross-spawn, React Router and ws. Use maintained OpenClaw development tooling that removes the affected tar dependency.

## [1.33.1] - 2026-11-29

### Fixed

- Keep table action menus visible and clickable at the right edge while their column is horizontally clipped.
- Restore Health table cell sizing, padding and full selected-row backgrounds.
- Shorten Dashboard and Project Overview card captions while comparison history accumulates.

## [1.33.0] - 2026-11-29

### Added

- Preview alert coverage, filter rules by environment and set incident severity per availability check.
- Review incident trends and per-project counts on the dashboard, resend pending project invites and compare post-deploy 404 suggestions in Project Improvements, with expandable evidence for each route.
- Parse Pino and Go slog JSON in the CLI and convert other supported backend logger formats to DebugBundle NDJSON.
- Add bounded operator maintenance windows and verify ambiguous network failures before counting a customer outage. Add rollout controls for durable object cleanup and atomic monthly usage admission.

### Fixed

- CLI, ordinary MCP and OpenClaw 1.30.1 report GitHub status successfully before a GitHub App or project repository is connected.

## [1.32.1] - 2026-11-26

### Changed

- Adopt the published Node and Browser 3.3.0 SDKs in DebugBundle's API, worker and dashboard capture. The public site adopts Browser 3.3.0 in its companion checkout.
- Refresh the repository profile and add Docker-backed project-guidance maintenance commands.

## [1.32.0] - 2026-11-25

### Added

- Open or reopen browser resource incidents after a configurable rolling threshold and retain routes from the qualifying window. Allow higher-specificity rules to surface critical resources immediately.
- Manage threshold, allow, and multi-URL capture rules in the API, CLI, ordinary MCP, and dashboard. Existing clients keep their compatible rule responses.
- Add exact-key redaction alongside the existing segment-aware policy and preserve validated SDK protocol fields.

### Fixed

- Keep independently received browser resource failures distinct in local CLI processing and distinguish unload, CSP, timing, recovery, and visibility evidence in hosted incident summaries.

## [1.31.0] - 2026-11-21

### Added

- Show each creator's referral activity for 7, 30 or 90 days, including link visits, referred accounts, first paid referrals and net commission.
- Manage the preferred code from the joined programme card and replace a branded code once while keeping its earlier links valid. Add creator resources and a downloadable kit.
- Add creator analytics and code-management commands and tools to the CLI and ordinary MCP.

### Fixed

- Refresh dashboard incidents and summary cards quietly when the tab regains focus. Reuse recent management reads and invalidate them after relevant writes or access changes.
- Preserve alert-group access and notification-preference behavior across project consolidation.
- Rate-limit Gravatar imports and project invitation acceptance.
- Send OpenAI reviewer expiry reminders at 14, 7 and 1 day and escalate at expiry.
- Refine signup spacing, offer copy and USD labels.

## [1.30.1] - 2026-11-19

- Keep shared tab rows horizontally scrollable while preventing vertical scrollbars.
- Render underline indicators only for line-style tabs and reserve their full height.

## [1.30.0] - 2026-11-19

- Choose a custom promotional code during programme creation and save the draft
  and code atomically. Show saved revision codes and retain existing reservation
  and generated-code behavior for installed clients.
- Add opt-in organisation People avatar metadata and protected per-person image
  reads across API, CLI and ordinary MCP; retain default response fields and access rules.
- Reveal table bulk actions and mixed-state header selection after the first row
  selection, reuse shared checkboxes and preserve keyboard focus when controls disappear.
- Add People profile pictures with initials fallback and refine selection-column spacing.
- Publish independently versioned CLI/MCP/OpenClaw 1.28.0 and shared-types 3.8.0;
  retain redaction, SDKs and editor-plugin versions.

## [1.29.0] - 2026-11-19

- Add optional plan/interval public-offer comparison and explicit no-claim quote
  discovery across API, CLI and ordinary MCP. Preserve existing request defaults,
  lowest eligible invoice pricing, referral ties and frozen creator agreements.
- Recheck removed/expired claims under transaction locks before confirmed checkout;
  recover definitive pre-admission rejection without replacing uncertain attempts.
- Repair current promotion publication through an ordered data migration, retaining
  existing codes, claims, commercial policies, provider bindings and financial data.
- Group programme revision history and archives, keep pending drafts editable and
  use native local date/time fields with UTC storage and DST validation.
- Consolidate local review services in Compose and preserve local data and previews.
- Publish independently versioned CLI/MCP/OpenClaw 1.27.0; retain unchanged SDKs,
  shared packages, editor plugins and restricted hosted OpenAI distribution.

## [1.28.1] - 2026-11-18

- Keep API and MCP startup available as the temporary OpenAI reviewer credential
  approaches or passes expiry. Preserve its exact deadline and deny expired
  reviewer authorization before provider interaction or grant creation.

## [1.28.0] - 2026-11-17

- Bound vulnerable repeated-extglob patterns in the core/site build dependency,
  with exact installed-file verification and timeout-based audit regressions.
- Add configurable affiliate programmes and promotions, branded creator codes,
  trial-safe saved discounts and all-plan commission accounting through API, CLI,
  standard MCP and the dashboard. Preserve existing Business referral agreements.
- Add encrypted per-programme payout preferences and manually reviewed payout
  preparation, plus enrolment, first-purchase and conditional daily creator emails.
- Add compact creator/admin programme views, offer pricing, an affiliate page and
  introduction article with programme-specific commercial terms.
- Renew active browser sessions within the bounded session policy, preserve
  sign-in return paths, prevent stale session requests from restoring signed-out
  state and improve session-expiry and app-update notifications.
- Ship ordered additive migrations for programmes, payout preferences and creator
  email delivery. Hosted activation requires compatible candidate and rollback
  readers; SDK and existing public client contracts remain compatible.

## [1.27.2] - 2026-11-15

- Adopt the corrected Node/Browser 3.2.4 SDKs in DebugBundle's hosted runtime
  and app. Preserve application hook redaction during optional-evidence overflow,
  complete malformed-return validation and contain sanitised local diagnostics.
- Qualify all thirteen maintained SDK/plugin surfaces and publish their eligible
  independent fixes, with native roots preceding React Native and PHP/Browser
  preceding WordPress. Python 3.0.0 explicitly versions the optional diagnostic
  callback timing change and supplies a migration guide.
- Align public SDK safety guidance, current install versions and audit evidence.
  Core APIs, event schemas, persisted data and configuration remain compatible.

## [1.27.1] - 2026-11-15

- Standardise SDK installation and initialization examples, catalogue order and
  package tables across the README and public documentation. Preserve explicit
  framework setup, delivery modes and client lifetime requirements.
- Enforce the shared documentation pattern with cross-SDK contract checks and
  register the independently qualified Rust 1.0.1 documentation patch.
- Runtime APIs, event schemas and persisted data are unchanged.

## [1.27.0] - 2026-11-14

### CLI documentation follow-up

- CLI 1.25.1 corrects the remaining Rust candidate/unpublished wording in its public npm README; runtime behaviour is unchanged. The CLI release gate now verifies stable Rust discovery and package guidance.

- Add Rust Cargo package/workspace discovery and native logging, Axum, Actix Web
  and browser-relay setup guidance. Preserve application source and existing project
  bindings; qualify the independent Rust 1.0.0 crate before advertising it.
- Read Rust stack frames and protected inline probe evidence consistently in local
  CLI processing and the worker. Prevent delayed context jobs from overwriting a
  newer bundle generation's primary recovery evidence.
- Use shared responsive table footers and exact filtered totals across project and
  workspace inventories, retained analytics samples and weekly reviews. Add optional
  first-page analytics count metadata with predecessor fallback in CLI/MCP reads.
- Improve notification schedule help, incident log-level filtering, Discord channel
  labelling and billing-email whitespace without changing notification delivery,
  permissions, billing amounts or saved preferences.
- Register Rust in the coordinated release train and gate canonical core releases
  on the advertised stable crate's metadata, index and downloaded checksum. Keep
  independent SDK version tags and trusted-publishing qualification.

## [1.26.0] - 2026-11-12

- Align MCP ecosystem verification with ClawHub's documented VirusTotal retirement.
  Require completed clean ClawScan outcomes and moderation, record the retired
  signal explicitly, and preserve adverse historical evidence and discovery gates.

- Show a right-aligned red `!` beside Health Status for current confirmed outages,
  with visible background refresh, recovery clearing and account/workspace isolation.

- Show the shared success toast after weekly-review settings are persisted, without
  false success on failed validation, failed saves or stale view completions.

- Keep report history as a scrollable table on phones, improve saved-report action/date
  wrapping and remove blank checkmark space from unselected toggles.

- Move dashboard Access tokens to `/access-tokens` without a legacy route alias.
  Align page actions with descriptions and default button sizing, append exact
  filtered totals to inventory titles, and offer weekly-review enablement in the
  eligible Owner empty state through the existing consent/settings flow.
- Add first-page `include_total_count=true` metadata to incident, improvement and
  analytics-opportunity reads while preserving default installed-client responses.

- Prevent welcome dismissal from flashing the setup guide during its exit animation,
  and use standard small-button icon metrics for shared Refresh controls.

- Simplify dashboard setup modals to the copy action and shared Refresh control.
  Show a bordered, shaded Setup guide sidebar row with centred progress and no next-step subtitle.

- Default new/replacement Access tokens to Current workspace with Read, Write and
  Project settings selected where the issuing role permits; keep People management opt-in.
  Add optional analytics setup, clearer selected-toggle checkmarks and consistent
  metadata-dot spacing across the dashboard.

- Add a first-visit dashboard welcome with a copyable agent prompt, Access tokens
  link and dismissible setup progress. Keep the guide in the account menu, show
  eligible optional improvements/report steps, and preserve existing CLI/auth flows.

- Rename public Member token wording to Access tokens across the dashboard,
  CLI and integration descriptions. Preserve existing credentials, commands,
  configuration keys, schemas and permissions; no token replacement is needed.

- Distinguish paid-plan Reports from Business Smart Reports in dashboard labels
  and agent guidance, preserving existing report interfaces and entitlements.

- Extend weekly improvement reviews with bounded capture/configuration evidence,
  recurring-failure priorities, safe noise checks, measured flow investigations
  and explicit verification. Reviews guide changes without applying them.
- Add a saved plan read through API, CLI, ordinary MCP and the existing review
  view. Preserve the released bundle export, schedule, consent and separate budget.
- Add the forward migration for the bounded evidence snapshot. Qualify the
  changed prompt through the existing quality gate with concrete monitor/retry
  comparisons and rejection of duplicated investigation checks.
- Include repeated incident delivery across accepted alert rules, keep large
  linked groups deterministic, and reject reordered duplicate AI checks.

## [1.25.0] - 2026-11-11

- Refine Improvements navigation, member and People actions, role labels, token
  actions and the sidebar; correct Viewer changes in the local preview fixture.

- Add intentional factual Solo monthly and Team weekly/monthly reports, with
  zero AI requests/spend and explicit v2 document negotiation for new clients.
- Protect restricted report input/prose against known project identity and prevent
  older cached PDFs from bypassing the current safe content projection.
- Add opt-in Team/Business weekly project improvement reviews with bounded linked
  evidence, independent quotas, durable single-attempt accounting, Owner consent,
  API/CLI/ordinary MCP parity and a compact Improvements view. New review AI
  requires the separately qualified operator profile; existing customers remain
  opt-in with explicit Owner consent.
- Add the public Analytics page and navigation. Existing Business report/digest,
  opportunity and restricted-agent contracts remain supported. See
  [Smart Products](spec/smart-products.md) for migrations, limits and compatibility.

## [1.24.0] - 2026-11-10

### Added

- Observed analytics filter choices through the dashboard, API, CLI and ordinary
  MCP, scoped to the authorised project, time window and service/environment.
  Empty or unavailable choices stay disabled; existing selections are retained.
- Allowlisted Smart Report rejection diagnostics stored separately from immutable
  AI receipt hashes. Apply `202611090001_add_report_model_diagnostics` before
  starting the updated API and worker; historical unknown reasons remain unknown.

### Fixed

- Match generated Smart Report claims to supporting evidence in the provider
  schema while retaining strict validation, factual fallback, access controls and
  AI budgets. Unsafe narrative falls back to facts without an automatic paid retry.
- Preserve bounded multilingual report evidence and avoid a burst of scheduled
  reports when the scheduler resumes after an outage.
- Automatically display completed reports, explain factual-only and failed states,
  and prepare/download PDFs through one button with inline progress.

### Changed

- Put report history and priorities first, with compact status details and clearer
  comparison spacing. Reuse shared empty states and responsive project details.
- Use consistent analytics flow and bundle dialogs, compact filters and aligned
  actions while preserving background list state and existing permissions.

## [1.23.0] - 2026-11-09

- Set Solo to $5/month or $48/year, Team to $19/month or $192/year and Business
  to $59/month or $588/year. Extra units are $1/$10 for Solo and $3/$30 for
  Team/Business (monthly/yearly). Annual plan headlines are exactly $4/$16/$49 per month.

### Added

- Business at $59/month or $588/year, monthly/yearly offers and matching capacity,
  fixed organisation roles, scoped member credentials and account-wide people limits.
- Business-only referral attribution, first eligible base-invoice benefit,
  collected-cash commission accounting, reversal/availability holds and manual
  payout records; no automatic transfers.
- Opt-in Smart Reports with bounded consented history, shared monthly generation
  and AI budgets, scheduled runs, private canonical HTML/PDF and receipt-backed
  email overviews. Add the same management operations to API, CLI and ordinary MCP.
- Additive forward migrations, safe account export/deletion, Business-aware hosted
  rollback guards and documented local qualification. Sales, generation and email
  remain default-off until separately authorised release configuration.

### Changed

- Include Business in the existing one-time 30-day trial and add explicitly
  consented read-only saved reports to ChatGPT without changing existing grants.
- Enforce trial deadlines in report collection and preserve self-hosted
  organisation/report features through forward migrations and live role checks.
- Refine pricing with an annual default, monthly equivalents, grouped comparison
  and collapsible FAQs backed by the canonical catalogue.
- Apply conservative Team/Business analytics and tier-specific health limits;
  preserve saved history, legacy monthly billing, existing SDK interfaces and
  ordinary debugging/weekly digest behaviour outside the approved scope.
- Extend mandatory acceptance-credential redaction across maintained SDK source
  candidates without automatically publishing or updating any consumer.

## [1.22.1] - 2026-11-06

### Fixed

- Keep module/classloader/version-prefixed Java stderr continuation lines as stored context instead of independent generic incidents and alerts. Coordinate SDK native logger evidence corrections; see `spec/multiline-exception-capture.md`. No historical incident mutation or fingerprint algorithm change.

- Adopt published Node/Browser 3.2.1 in DebugBundle dogfooding after registry qualification. Keep independent client and shared package versions unchanged.

## [1.22.0] - 2026-11-05

### Fixed

- Align the agent credential creation button with existing card-header actions.
- Show retained alert coverage accurately in the dashboard and restrict service
  selection to the saved scope. Add opt-in scope reads through API, CLI and MCP
  while preserving existing response shapes, filters and delivery behaviour.
  Preserve confirmed saves/deletes and complete rule lists during overlapping reads.

## [1.21.0] - 2026-11-04

### Fixed

- Scope local full-stack trace correlation by project and environment. Reject
  retained mixed-source caches before reads or incremental processing; an explicit
  preset rebuild regenerates scoped artifacts from retained events. CLI, MCP and
  OpenClaw 1.19.1 supersede the initial 1.19.0 distribution attempt.

### Added

- Add logical services with repository context and environments inside one
  project, plus checked API/CLI/MCP consolidation without a Product/Group layer
  or a new tier requirement. Preserve existing IDs, tokens, evidence and scopes.
- Add a secret-free adoption manifest and checked one-repository CLI preview/apply,
  preserving local service names, credentials, custom profile data and caches.
- Add two forward migrations, readiness guards and bounded cutover/recovery
  qualification. Apply remains disabled by default. Release, live consolidation,
  consumer adoption and deployed-runtime acceptance are separate gates.
- Preserve daily-notification rule scopes and canonical recipient membership, and recheck pauses changed during delivery preparation.
- Release CLI/MCP/OpenClaw 1.19.0 and shared-types 3.1.0 independently; existing SDK wire formats and installed credentials remain compatible.

## Earlier independently published client releases

### CLI/MCP/OpenClaw 1.19.4 — 2026-11-05

- Constrain retained local bundle/reproduction metadata to the intended artifact
  directories before reads, rebuilds or cleanup. Reject absolute/traversing paths
  and symbolic links, preserve invalid retained state for review, and use guarded
  file reads and atomic local state/processing writes without lowering the existing
  state-size allowance. This supersedes 1.19.3 and earlier clients.
- Reject unsafe improvement/project route IDs before HTTP dispatch as well.
- Extend emitted/installed plugin regressions to malicious local metadata and links;
  align the distribution ledger and developer pins, including Gemini 1.4.4.

### CLI/MCP/OpenClaw 1.19.3 — 2026-11-05

- Fix cloud artifact cache path traversal: validate incident IDs before requests
  and cache side effects, reject symbolic links and use bounded reads and atomic
  compare-before-replace writes. Preserve UUIDs, opaque IDs, tool schemas and
  confirmed remote mutation outcomes. This supersedes 1.19.2 and earlier clients.
- Qualify unsafe IDs in the emitted and normally installed OpenClaw artifact.
  Align developer integrations with the corrected MCP package, including Gemini 1.4.3.

### CLI/MCP/OpenClaw 1.19.2 — 2026-11-05

- Default installation guidance to one project per system across service repositories. Preserve existing connections and policy boundaries; explain name-based connect and keep project merging explicit.
- Align Codex 1.5.1, Claude Code 1.19.2 and Gemini CLI 1.4.2 with MCP 1.19.2. Prepare the independent OpenAI 1.0.3 skill candidate without changing its hosted read-only contract.

### CLI 1.18.2 and MCP/OpenClaw 1.18.3 — 2026-11-03

- Restrict the connected `doctor` authentication probe to its configured project
  with a one-incident limit. Invalid scope fails before any network request.
- Disclose connected-mode health/authentication reads in doctor tool metadata and
  qualify the emitted/installed plugin's actual diagnostic requests.

### CLI 1.18.1 and MCP/OpenClaw 1.18.2 — 2026-11-03

- Fix native ESM loading of bundled CommonJS HTTP dependencies with Node's
  `createRequire`, preserving the pinned HTTP client and existing tool schemas.
- Scope CLI/MCP/OpenClaw cloud incident listings to the connected project by
  default, retaining explicit project selection and local evidence. Missing
  connected scope fails closed instead of requesting account-wide incidents.
- Add emitted-bundle runtime verification, compressed scoped pagination,
  approval and invalid-scope checks to OpenClaw preflight, plus a Node 22/24/26
  runtime target. Validate the packed artifact through a clean installed OpenClaw
  host before publication.

### MCP/OpenClaw packaging 1.18.1

- Correct the portable ClawHub skill's installer pins to MCP 1.18.1 and CLI 1.18.0,
  with a regression against the coordinated package manifests. Refresh the direct
  MCP install example. Use ClawHub 0.25.0 for plugin inspection/publication and
  its supported 0.22.0 multipart skill publisher after upload-ticket HTTP 500s.
- Prepare a fresh immutable OpenClaw 1.18.1 attempt after the platform scanner
  failed retained 1.18.0. Preserve tool schemas, authentication and native
  per-call approvals; exact-version security acceptance remains mandatory.

## [1.20.0] - 2026-11-01

### Security

- Migrate maintained core schemas to upstream Zod 4.6.7 and replace the old JSON
  Schema converter with native export. Shared-types uses its own major3.0 version
  for exported Zod API changes; preserve event/Bundle v1, MCP/OpenClaw inputs,
  legacy UUID shapes, partial records and CLI profile diagnostics. Registry adoption of the published
  Node/Browser 3.2 family removes active legacy Zod 3 and its workspace patch registrations.

### Added

- Add evidence quality: bounded exception graphs, normalized runtime frames, explicit recovery/resource context, complete-path capability negotiation, additive storage migration and scoped late-context rebuilds. Bundles retain primary capture identity and distinguish capture times from artifact updates. Ordinary and restricted readers expose appropriately scoped interpretation. Existing SDKs, fingerprints and stored history remain compatible; whole-family qualification and the owner-authorised rollout are recorded in the release handoff.

### Changed

- Adopt published SDK dependencies for DebugBundle-owned app/API/site dogfooding and pin MCP 1.18 in independently versioned Codex 1.4.1, Gemini 1.3.1 and Claude 1.18 developer packages.

### Fixed

- Preserve local diagnostic payload identity across processing-state rebuilds, so
  edited event files cannot turn rejected context into recovery evidence. Retain
  compatibility with timestamp-only local receipt ledgers.

## [1.19.3] - 2026-10-24

### Security

- Update body-parser 2.x paths to 2.4.0 and Undici 8.x paths to 8.12.2 for newly reported denial-of-service findings. Preserve the verified legacy Zod backport and existing audit severity gates.

### Changed

- Supersede the blocked 1.19.2 candidate. Its tag remains immutable; its canonical release audit failed before publication or deployment. This release includes the session/billing recovery and stable loading-label fixes described below.

## [1.19.2] - Unpublished (release audit blocked)

### Security

- Backport early collection-bound validation to Zod 3.25.76 while retaining its public schema API, including its bundled v4 compatibility entry. Pin standalone Zod 4 dependencies to upstream 4.6.6. Audit gates account for GHSA-mrhx-c7xc-m3w5 only after every active legacy installation passes patch/file hashes and semantic checks; other findings retain the existing severity threshold. The registry still flags the legacy version. Unbounded collections are unchanged.

### Fixed

- Failed browser-session reads display an explicit retry state rather than an unhandled rejection or an inferred signed-out state. Concurrent retries share one request; explicit session refresh keeps its rejection contract and existing session.
- Billing reads and Checkout-return polling handle network failures, preserve loaded data and the original Checkout context, and support retry without creating another purchase. The extracted hook retains the existing billing helper exports.
- Pending buttons and auth submission labels retain a stable element around translated text, avoiding DOM insertion/removal errors when browser tools displace text nodes. Translation remains available and ordinary exceptions remain captured.

## [1.19.1] - 2026-10-23

### Fixed

- The billing paid-unlock notice appears only after a trial has started and while the first-payment waiting period remains locked.
- API proxy trust rejects missing or non-string socket peer addresses without throwing, preserving the exact immediate-peer allowlist and preventing disconnected requests from causing a secondary HTTP 500.
- OpenAI plugin candidate 1.0.2 explicitly selects CIMD OAuth registration in the portal ZIP, retaining the existing `private_key_jwt` provider policy, scopes, skill and twenty-three read-only tools. The owner observed successful portal authorization and a clean tool scan; reviewer execution, submission and publication remain separate gates.
- Added a local OpenAI registration diagnostic archive to test a distinct plugin identity without changing the canonical release or hosted authentication; an unqualified portable-format experiment is rejected.

## [1.19.0] - 2026-10-22

### Added

- Confirmed paid Solo-to-Team upgrades on the existing subscription, with prorated invoice previews, retained purchased capacity and hosted payment/authentication recovery.
- Team-to-Solo changes scheduled for renewal, with confirmation of retained capacity, feature changes and the effective date. API and source CLI/MCP adapters share the billing service.
- A temporary seven-day wait from the start of the existing 30-day no-card trial before a first paid purchase. Direct Free-to-paid requests follow the same server-side rule. The billing page shows the unlock time and a contact link for earlier-purchase requests; existing paid management remains available.

### Fixed

- Reserve Checkout and subscription mutations durably, reuse open sessions and provider idempotency keys, and fence stale writers. Preserve uncertain payments instead of replacing attempts based on age.
- Resolve authoritative subscription periods from current Stripe item periods and supported invoice fallbacks in either webhook order.
- Keep previous entitlements while upgrade or capacity payment is pending, and commit billing notifications atomically with webhook state.
- Preserve cancellation and resubscription without allowing a second recurring Checkout for a linked non-terminal subscription.

### Security

- Require a verified owner email before Checkout and upgrade previews. Add organisation and client-IP admission limits, with forwarding headers trusted only from explicitly configured immediate proxies.
- Limit newly issued Checkout sessions to one hour and request supported 3D Secure authentication. These controls do not revoke historical URLs or guarantee issuer authentication.

### Upgrade

- Apply the four additive `202610220001` through `202610220004` billing migrations before dependent runtime activation; readiness fails closed when required migrations are missing.
- Deploy a billing-notification-compatible worker before enabling the new API producer and retain a compatible worker for rollback. Existing billing snapshots and provider settings are not automatically repaired or changed.
- Independently published CLI, MCP, OpenClaw, shared JS and SDK package versions are unchanged by the hosted release; source adapters require their own package release to reach registry installations.

## [1.18.1] - 2026-10-22

### Fixed

- Accept bounded billing lifecycle email deliveries through the existing worker transport and retry path. This compatibility release preserves the existing billing API producer and schema so a subsequent billing rollout can safely transition worker generations.

### Security

- Update vulnerable transitive MCP SDK dependencies to 1.32.1 and Vite tooling to 8.1.6. Preserve unrelated locked dependency versions.

## [1.18.0] - 2026-10-19

### Added

- Account and project notification preferences with personal email and privileged shared-channel scopes, inherited delivery modes, channel-specific pauses and resume. Support 24 hours, seven days, custom deadlines or an indefinite pause across existing and future projects.
- Daily incident emails at a configurable local time and IANA timezone, grouped by project and limited to newly opened or regressed incidents that remain unresolved. Health-check outage alerts retain immediate priority in daily mode; explicit off/pause controls and health-check pause exceptions remain available.
- Matching API, CLI and ordinary MCP controls, with OpenClaw permissions preserved. Hosted read-only and restricted catalogs remain unchanged.
- Additive migration `202610180001_add_notification_preferences` with durable daily queues, recipient filtering, retention-independent allowance accounting, and readiness checks. Apply `db:migrate` before activating the new API and worker; never bootstrap an installed database.

### Improved

- Align daily scheduling with weekly-report controls; use collapsed project notification settings and consistent account card spacing. Add a two-project daily-email preview to the local system-email catalog.
- Show progress on shared submit controls and prevent overlapping creation requests while preserving drafts and retry behavior.
- Preserve cooldowns across daily/live transitions, fence retries and schedule changes, and defer late incidents beyond emails already sending or completed without losing their queue references.

### Distribution

- Shared types/redaction 2.6.0 and CLI/MCP/OpenClaw 1.17.0 carry the new notification contracts and controls. Developer-plugin pins follow verified MCP publication. No SDK or hosted OpenAI plugin release is required.

## CLI / MCP / OpenClaw [1.16.1] - 2026-10-17

### Security

- Correct OpenClaw agent-token creation/revocation to require explicit optional-tool opt-in. New capabilities default to optional until reviewed, and optional calls require native allow-once approval with denial on timeout. Align the declared OpenClaw minimum with the already-supported 2026.6.9 host baseline; upgrade older hosts before installing this security correction. API, CLI, MCP tool schemas and authentication remain unchanged.
- Remove unused server/compiler imports from the OpenClaw artifact and reject their reintroduction during packaging. Retain credential authentication and telemetry redaction.
- Require completed, exact-version clean ClawHub security outcomes for both the skill and plugin before release acceptance, including partial publications. Preserve all scanner findings and fail closed on Review, pending, missing or blocked results.
- Require native build/artifact checks, permission/compatibility regressions, ClawHub package inspection and dry-run validation before OpenClaw publication. Persist each accepted publication receipt independently.

## [1.17.0] - 2026-10-17

### Improved

- Expand browser resource recognition to 18 common analytics, advertising and tag-provider families, including Google tag / Analytics, Hotjar, Cloudflare Web Analytics, Segment, Mixpanel, Amplitude, PostHog and Plausible. Recognition improves labels without changing default capture, severity or fingerprints.
- Offer explicit Keep as context and Stop capturing controls for unknown providers and application resources too. New rules match exact host/path/type/service/environment/opacity, with a fingerprint fallback that retains available service/environment restrictions when evidence is incomplete. Require scope review and preserve existing hidden-preload controls.
- Clarify Reduce noise actions, scope and paused-rule states, and prevent late saves from updating a different incident after navigation. Detect existing legacy resource rules without duplicating, changing or re-enabling them.
- Update public documentation and generated/distributed agent guidance. Existing API routes, CLI commands and MCP tools remain compatible; no SDK options, database migration or automatic customer-rule changes are introduced.

### Distribution

- Shared types/redaction 2.5.0 and CLI/MCP/OpenClaw 1.16.0 carry the resource recognition and guidance updates. Developer plugin pins are promoted after registry verification. No SDK release is required.

## [1.16.1] - 2026-10-10

### Fixed

- Save public status visibility immediately when enabling or disabling. First enable validates and publishes the initial settings; subsequent toggles preserve unsaved title/project/check edits for the explicit save action. Pending saves show the share-link input, prevent competing changes and restore saved visibility after failures.
- Rename the saved-preview action to Preview status page and focus its heading on opening, keeping daily details available through deliberate keyboard focus without automatically opening the first tooltip.

Independent CLI, MCP, shared, SDK and plugin versions remain unchanged. No database migration or public interface change.

## [1.16.0] - 2026-10-10

### Added

- Opt-in public multi-project status pages with custom title, explicit project/check selection, copyable stable link, owner preview and unpublish controls in Project Health.
- Reuse accessible Health Status rows and 30-day uptime/history for a credential-free, sanitized public projection, with freshness and paused coverage shown explicitly and a Powered by DebugBundle link.
- Add publication settings/options/preview API, `health status` CLI commands and four ordinary/local-auth MCP tools; OpenClaw keeps publishing optional. Hosted read-only and restricted catalogs remain unchanged.
- Add forward migration `202610080001_add_public_status_pages` and readiness requirements. Run `db:migrate` before activating new runtime code; bootstrap is not an upgrade path.

### Fixed

- Make public status pages follow device light/dark settings at startup and while open without changing dashboard preferences; add the existing small clickable footer logo above the underlined Powered by DebugBundle attribution with increased spacing. Fix adjacent daily tooltip movement in all shared health views while retaining keyboard access and ordinary tooltip behavior.
- Open public status settings from a Health toolbar button beside Create health check in the shared form modal. Add a read-only share URL with an inline copy icon, searchable project/check multi-selects, compact selection summaries, the enable switch and a scrollable saved-preview dialog. Preserve explicit selections, pagination and keyboard focus.
- Simulate public status settings, preview, publishing and unpublishing in the local dashboard mock; use valid project/check UUIDs so strict forms work without weakening production validation.
- Keep shared Health Status history labels on their recorded UTC day for visitors in every timezone.
- Refresh publication choices after health-check edits and revalidate public pages when returning to a background tab.
- Lock selected projects in a consistent order to prevent concurrent reciprocal status-page saves from deadlocking.
- Preserve installed databases during local/self-host startup: automatic bootstrap skips populated schemas before forward migration, and local startup no longer resets volumes after schema errors.
- Keep self-host analytics smoke events inside its current-day reporting window instead of emitting an expired fixed fixture date.

### Distribution

- Shared types and redaction 2.4.0, CLI/MCP/OpenClaw 1.15.0. Redaction follows the paired shared-package release without a sanitization change; SDK packages remain 3.1.0.
- Codex 1.3.0, Claude Code 1.15.0 and Gemini 1.2.0 adopt the published MCP tools through independently versioned updates. The ordinary catalog has 134 tools; hosted OAuth retains 23 read-only tools and the project-agent profile retains five.
- Existing installations and public interfaces remain compatible. The additive public-status migration precedes new API/worker activation; public pages remain disabled until explicitly published by their owner.

## [1.15.0] - 2026-10-07

### Added

- Complete CLI webhook test-event selection and add MCP/OpenClaw `test_webhook_event` for all existing event types, retaining the legacy verification-only MCP tool.
- Add ordinary/local-auth MCP `verify_app_event` and its OpenClaw projection for real SDK-driven hosted proof, preserving the frozen `verify_cloud` contract and restricted catalogs.
- Add owner-only organization GitHub disconnect to CLI, ordinary/local-auth MCP, OpenClaw and the dashboard, preserving browser installation state validation.
- Add existing API-backed dashboard analytics actions/sample inventory and complete filters, incident context/logs, scoped agent credential lifecycle, webhook management, weekly channel options and custom improvement snooze.
- Add CLI webhook update `--filters-json` for explicit filter replacement and clearing; reject ambiguous combinations with individual filter flags.

### Fixed

- Accept the existing synthetic lifecycle test envelopes in the shared webhook payload parser while retaining the legacy verification schema and emitted payloads.
- Preserve GitHub rule event arrays, enabled state and legacy scopes in the dashboard; allow member creators to manage their rules and retain cleanup after downgrade.
- Support exact alert cooldowns, severity clearing and Discord; expose delivery options, one-time signing keys and grouped delivery inspection using existing dashboard patterns.
- Reuse capture-rule creation controls for full editing and preserve untouched expiry precision.
- Allow CLI capture-rule updates to clear an existing expiry with `--expires-at null` while preserving omission and timestamp behavior.

### Distribution

- Shared types and redaction 2.3.0, CLI/MCP/OpenClaw 1.14.0. Redaction follows the paired shared-package release without changing sanitization behavior; SDK packages remain 3.1.0.
- Developer plugin pins adopt the verified MCP release through independently versioned updates. The ordinary catalog has 130 tools; hosted OAuth retains 23 read-only tools and the project-agent profile retains five.
- Existing interfaces and persisted data remain compatible. No database migration is required.

## [1.14.1] - 2026-10-07

### Fixed

- Bound incident titles to the exception summary across hosted and local processing, retain full incident evidence, and clamp long detail headings to two lines.
- Include incident titles in Slack alerts, remove the alert-group footer link, and separate metadata pairs into readable rows.
- Show measured 30-day uptime across health checks and projects, preserve confirmed daily outages through recovery, and mark legacy one-hour outages red with accurate downtime labels.
- Show total pages consistently, refresh cursor chains safely, and preserve strict installed analytics readers through opt-in totals.
- Align shared button icons and text, use accessible tooltip icon actions in tables, improve off-state switch contrast, reduce incident metric card spacing, and align analytics actions with headings.
- Recover webhook pages from partial load failures with retry and cleanup protection.

### Added

- Browser-scoped clearing and review of failed GitHub delivery rows without deleting server history.
- Opt-in, loopback-only populated development preview with synthetic management, billing, health and analytics data and actions. Production builds exclude fixtures and mock telemetry is disabled.

### Security

- Refresh audited Fastify, Undici, MCP SDK, browser routing and transitive dependency ranges to patched versions. Public interfaces, authentication scopes and SDK package releases remain unchanged.

### Distribution

- Shared types and redaction 2.2.1, CLI/MCP/OpenClaw 1.13.1. Redaction is version-aligned without a behavior change; SDK versions and independently versioned developer plugin pins remain unchanged.
- Existing public interfaces and persisted data remain compatible. No database migration is required; deploy API changes before updated web assets.

## [1.14.0] - 2026-10-05

### Added

- Public project acquisition and activation flows with two to eight ordered steps, exact origins, expiring hashed contexts and single-use cross-origin handoffs. Customer sites, blogs, dedicated auth pages and apps share the same contract.
- Aggregate step, drop-off, timing, source and previous-period reports with explicit unlinked coverage, available through the project Analytics Flows page, API, CLI 1.13.0, MCP 1.13.0 and OpenClaw 1.13.0.
- Additive migration `202610030001_add_public_analytics_flows`, enforced before API/worker readiness, with bounded retention and project deletion cleanup.
- Browser SDK 3.1.0 adoption and optional DebugBundle site/app consumers of the public flow API. Shared JS 2.2.0 exports the flow schemas; the redaction package is version-aligned without a behavior change.

### Fixed

- Preserve analytics withdrawal across queued delivery and concurrent account creation correctness.

### Release notes

- Existing APIs, saved funnels and installed debug capture remain compatible. Flow observations are explicitly instrumented and do not independently prove backend business outcomes. Backend SDK flow helpers are not added.

## [1.13.4] - 2026-09-26

### Reliability

- Adopt JavaScript SDK 3.0.3 for API, worker and app capture, including strict Node HTTP acknowledgements and bounded server-failure retry hints.
- Align SDK acknowledgement, retry, privacy and caller-safety contracts with the qualified transport patches.
- Define and verify public missing-route 404 behavior; hosted edge configuration remains in the private cloud repository.

## [1.13.3] - 2026-09-25

### Reliability

- Adopt JavaScript SDK 3.0.2 for API/worker/app dogfooding, including bounded browser lifecycle ownership, canonical direct acknowledgements, shared unload budgets, and bounded retry/flush handling.
- Clarify default SDK redaction and optional application-hook responsibility in browser delivery contracts and documentation.

### Added

- Add a native Gemini CLI extension with the published local-auth MCP server, shared investigation skill, deterministic standalone archive, disposable native smoke, and dedicated setup documentation. Public installation uses the separate `debugbundle/debugbundle-gemini` repository; gallery indexing remains an independently verified gate.

## [1.13.2] - 2026-09-25

### Reliability

- Keep monitor-internal health-check failures as operator signals without changing customer endpoint status, uptime, or incident thresholds; classify wrapped endpoint failures as real checks and aggregate monitor-fault reporting.
- Align the hosted API, worker, and app dogfooding installs with the published JavaScript SDK 3.0.0 release.

## [1.13.1] - 2026-09-25

### Reliability

- Fix the hosted guarded HTTP transport to use Undici's fetch with its matching dispatcher. The previous mixed implementation made health checks and guarded notification sends fail immediately in the Node 24 hosted runtime after the 1.13.0 rollout; private-address and redirect protections remain in place.

### Release tooling

- Use the packed MCP candidate version inside the disposable native Codex smoke while the public Codex plugin remains pinned to the last published MCP release. The corrected MCP and OpenClaw companion candidate is 1.12.1; the failed 1.12.0 tag remains immutable and unpublished.

### Distribution

- Advance the Codex and Claude Code repository plugins and portable ClawHub skill to published MCP 1.12.1, and pin the portable CLI install to published CLI 1.12.0. Existing local-auth and plugin settings remain unchanged.

## [1.13.0] - 2026-09-25

### Added

- Reconstruct bounded redirected Java stack traces before incident creation, so one exception produces one incident while unrelated failures remain separate.
- Add durable, project-scoped alert groups with API, CLI, and MCP inspection and stable group links for direct notifications. Slack, Discord, and alert webhooks coalesce related initial notifications without suppressing distinct failures or escalation.

### Reliability

- Preserve grouped alert delivery ownership and retry state across provider failures without consuming another notification quota or creating duplicate direct sends. Existing lifecycle webhook event identities remain intact.
- Require both additive alert migrations before starting the API or worker; migration and readiness checks fail closed when either is absent.

### Security

- Direct alert, signed lifecycle-webhook, weekly Slack report, connected-Slack test, and availability-check sends now validate the address used by the socket and reject private/reserved destinations and unsafe ports. Alert create/update also rejects unsafe literal targets; webhooks do not follow redirects, while availability checks revalidate each redirect. Previously configured blocked targets remain stored but delivery fails until the owner changes the URL to a direct public endpoint.
- Updated API, CLI, and MCP clients can opt into signed custom alert-webhook creation with `signing: "hmac_sha256_v1"`. The exact JSON body receives a per-rule HMAC-SHA256 signature, with its secret shown only on creation or explicit rotation. Every custom webhook is signed, including legacy rules upgraded atomically before delivery. Legacy clients keep their strict response/body shape until opted in or rotated; an explicit payload-version column and forward migration preserve that boundary without exposing keys in readable config.

## [1.12.0] - 2026-09-23

### Agent interface routing

- All generated and distributed skills share CLI-first routing with explicit user-choice and MCP-only fallbacks. Codex plugin 1.1.0 and Claude Code plugin 1.11.0 use MCP 1.11.0 after registry verification.
- A cross-agent contract and automatic skill parity gate carry this requirement into future Gemini, Muse, and other plugins.

### OpenAI plugin skill

- Plugin candidate 1.0.1 checks the independently authenticated local CLI before reporting an authorized change unavailable, verifies project/record scope, and confirms results after writes. Hosted MCP tools and OAuth permissions remain read-only and unchanged.

### Package distribution

- MCP/OpenClaw 1.11.0 and shared-types/redaction 2.1.0 distribute the additive schemas and evidence behavior. SDK package versions remain unchanged; the shared redaction artifact stays behavior-compatible.

### Added

- Exact browser page visibility, document readiness, target tag and bounded link-attribute capture matchers, with server enforcement that preserves older SDK rule precedence.
- Resource burst alert coalescing with independent per-resource cooldowns, configurable project/recipient email digest windows, and opt-in project cooldowns per immediate-channel rule.
- Low-severity classification and reviewed demotion suggestions for hidden, incomplete speculative link failures; visible and ordinary first-party asset failures retain their existing treatment.
- Correlated failed refresh/retry/signed-URL requests and network breadcrumbs in resource diagnosis, including late context-only 404s that refresh an existing bundle without creating another incident.

### Fixed

- Serialize concurrent cooldown checks before their database read snapshot, retain distinct digest incidents, reject blank lifecycle matchers and malformed recovery methods, and display complete matcher scopes in CLI/dashboard summaries.
- Preserve API-configured digest/cooldown options when dashboard users edit an alert destination.

### CLI agent-aware setup

- CLI 1.11.0 adds explicit/repeatable agent selection and interactive defaults for Codex, Claude Code, and Gemini CLI. One canonical project skill backs native discovery; no separate skill package or installer dependency is added.
- Muse Code is a first-class setup target (`--agent muse-code`), reusing the canonical skill and Muse's native instruction precedence. Shared instruction ownership preserves guidance when another agent remains selected. A pinned, offline native Muse discovery check gates CI and CLI publication.
- Doctor/validate report per-agent discovery; safe repair, exact legacy-template upgrades, copy fallback, and removal use ownership hashes. Repeated setup preserves profiles, cloud connections, user instructions, and edited skills.
- Preserve user gitignore rules on repeat setup, reject unsafe/non-regular or invalid UTF-8 local files, retain unknown copy directories during removal, and return structured JSON diagnostics for malformed local state. The installed-package gate verifies upgrades from published CLI 1.10.0.
- Rollback: remove unchanged native integrations with `setup --agent none` before reverting the CLI if desired. Canonical skills/configuration remain compatible; older setup/repair lacks ownership protection. See `spec/agent-aware-cli-setup.md`.

### Deployment

- Apply additive migration `202609220001_add_browser_recovery_context` before starting the new API/worker. It adds an expiring, project-scoped correlation-reference index and an optional alert burst key; readiness rejects a missing migration. Existing rows, incident fingerprints, Bundle v1 artifacts, signed lifecycle webhook payloads and SDK installs remain compatible.
- Core runtime and site rollout, and independently versioned CLI/MCP/shared-package publication, remain separate release actions. No customer capture rules or historical incident data are changed automatically.

## [1.11.0] - 2026-09-21

### Fixed

- CLI 1.10.0 fixes compressed HTTP/2 response decoding on Node 26.0.0 by pairing fetch with its bundled Undici dispatcher. Existing Node 22–26 support is preserved and exact-version installed-consumer tests cover the regression.
- Incident and improvement lifecycle clients, CLI, and ordinary MCP distinguish unconfirmed mutation outcomes from definite rejections. Malformed success responses, transport loss, and server errors warn against automatic retries and require a read to check current state.
- Confirmed cloud lifecycle mutations remain successful when an optional local cache update fails; CLI/MCP show a fixed cache warning without exposing filesystem errors.
- CLI `doctor` now exits 1 for error reports and retains exit 0 for healthy/warning-only reports. It also accepts `--auth-file`; an invalid response is described as a client validation failure without assuming a cloud outage.

- Claude Code plugin 1.10.0 retains MCP's local-auth profile, allowing saved login and existing member-token settings to satisfy hosted tool authentication without per-call credentials.

### Added

- OpenClaw companion 1.10.0 aligns the bundled MCP release while preserving its default tool and authentication contracts.
- MCP 1.10.0 projects the expanded bounded agent-evidence surface while preserving opt-in `--local-auth`, default MCP schemas, and OpenClaw contracts.
- Add agent-scoped, short-lived, revocable credentials for bounded evidence retrieval without exposing project ingestion tokens or unrestricted member credentials.
- Dedicated Codex developer plugin, repository marketplace, and setup guide using the existing MCP server and authentication.
- Codex package compatibility gates and isolated real-client installation/retrieval verification.

### Changed

- CLI 1.10.0 and agent skill updates explain scoped browser-resource noise handling, context versus drop, protected dependencies and cautious privacy-blocking diagnosis. Existing projects can refresh guidance without rerunning setup or replacing their profile/connection.
- Upgrade hosted dogfooding to the published 2.0.0 shared redaction, Node SDK, and browser SDK packages so local capture and hosted ingestion use the same privacy contract.
- Scrub sensitive values before durable event, analytics, artifact, notification, and runtime-log storage; keep bounded structural diagnostics while preventing raw secret-bearing payloads from reaching agent evidence.
- Add ordered storage migration and mixed-version rollout guards for agent-token support, preserving old API/worker compatibility throughout staged deployment.
- Coordinate MCP/Claude/OpenClaw 1.8.2 and portable skill 1.8.3 distribution. The OpenAI skill retains its read-only boundary; no SDK, bundle schema or hosted runtime upgrade is required.

## [1.10.0] - 2026-09-16

### Changed

- Group concrete browser resource failures across routes, with provider/asset titles and explicit possible-cause diagnosis. Preserve unrelated fingerprints and installed legacy fingerprint rules.
- Add reviewed resource/service/environment noise suggestions, readable resource details, and bounded affected-route evidence in optional Bundle v1 context. Authentication, app assets and unknown dependencies receive no automatic suppression recommendation.
- Add forward migration `202609160001_add_browser_resource_routes` so sampled-out occurrences retain sanitized route metadata. Run migrations before new API/worker code; historical incidents are not merged.
- Publish shared-types/redaction 1.8.0 and CLI 1.9.0 for the additive resource evidence and local grouping behavior. Bundle schema remains v1. Suggestions follow the primary incident resource even when its bundle contains related exceptions.

- Includes the earlier shared-types/redaction 1.7.2 alignment release and automatic SDK capture-filtering contract updates.
- Specify automatic SDK capture filtering and regression coverage for native suppression, logger levels, processor drops and lazy messages.

## [1.9.2] - 2026-09-14

### Fixed

- Route analytics bundle generation through the durable worker queue. Core 1.9.0 and 1.9.1 called an unavailable queue method on every analytics poll, generating repeated worker incidents and preventing analytics bundle jobs from running. The shared worker lane now owns adoption, completion and retry; a failed journal acknowledgement cannot mark a completed analytics generation failed.

## [1.9.1] - 2026-09-14

### Fixed

- Pass `WORKER_START_PAUSED` through environment parsing so hosted candidates wait for activation before processing. Core 1.9.0 failed this promotion guard; use 1.9.1 for the durable worker rollout.

## [1.9.0] - 2026-09-14

### Fixed

- Make worker processing markers and downstream intents transactional through an additive durable job journal; fence retries and keep outbound delivery from blocking incident processing.
- Retain reproduction jobs across missing/invalid input and storage failures until successful generation or bounded retry exhaustion.
- Retry incident/improvement builds when retained context is temporarily unreadable; continue allowing explicitly expired or missing source objects.
- Sanitize browser stack URL credentials/query/fragment before persistence, including older SDK submissions and URLs containing parentheses.
- Bound MCP admission waits and aggregate expected limit pressure without hiding real operational failures.
- Preserve truthful artifact/reproduction availability, canonicalize improvement timestamps, and keep latest detection evidence aligned during delayed arrivals.
- Scope customer deployment attribution to the workload, environment and occurrence time; never substitute the DebugBundle platform release.
- Normalize changing WildFly timer calendar diagnostics with fingerprint v2 while retaining installed v1 exact-match capture rules.

### Added

- Add bounded optional browser source/resource evidence and explicit unavailable reasons to OpenAI incident projections.

## [1.8.0] - 2026-09-12

### Changed

- License the public core, shared libraries, CLI/MCP tools, agent skills, and plugins under Apache-2.0.
- Keep website implementation private while preserving public Apache-2.0 documentation, examples, and generated references.
- Document maintainer ownership of paired code and site documentation changes.

## [1.7.4] - 2026-09-10

### Added

- Added the local-source OpenAI Plugin `1.0.0` candidate: an independently versioned production-debugging and aggregate-analytics skill plus an OAuth-protected, exact twenty-three-tool read-only remote MCP projection, with dedicated no-side-effect readers, sample-free aggregate analytics, bounded privacy projections, owner-approved existing-app consent/reviewer/revocation surfaces, reviewer isolation, deterministic package/eval evidence, and same-Lightsail deployment/monitoring source.

### Changed

- Set the pre-launch Solo price to $4.99 per month, clarified that all paid prices exclude applicable VAT/taxes, and bounded hosted availability monitoring by tier: Free supports one check across up to three monitored projects, Solo supports three checks across up to ten monitored projects, and Team supports ten checks across up to ten monitored projects. Team checks now use a one-minute minimum interval, recommend two consecutive failures, and still allow one-failure alerting for critical endpoints.
- Moved OpenAI connection management below the primary Settings cards and collapsed retained expired/revoked grants into an accessible connection-history disclosure while preserving automatic security retention.

### Security

- Added OAuth/OIDC PKCE, RFC 9207 response issuer, CIMD `private_key_jwt`, resource/audience/scope binding, verified UserInfo, rotation/revocation/retention controls, canonical-host isolation, sanitized health-check URLs, MCP bulkheads, and secret-free structured telemetry for the candidate remote surface.

### Fixed

- Fixed idle worker memory growth caused by completed polls retaining shutdown promise reactions. Poll waits now release resources on timeout or shutdown; frequency snapshot caching is bounded, temporary S3 readiness clients are destroyed, and unused worker HTTP response bodies are released. Added an isolated retained-memory regression gate; no database migration or health-check cadence change is required.
- Prevented preserved health checks paused by a per-project limit after downgrade from consuming organization execution slots and unnecessarily pausing eligible checks in other projects.
- Prevented a revoked OpenAI connection's retained legacy OIDC Grant artifact from causing a server error during reconnection. New Grant artifacts are now indexed for atomic revocation, while legacy rows fail closed against the normalized grant lifecycle until bounded expiry.

The Developer Mode candidate is deployed and registered, but it is not submitted, approved by OpenAI, published, or directory-discoverable. Manual accessibility, reviewer, remaining live-client, portal, publication, communication, and spending gates remain separate.

## [1.7.3] - 2026-08-27

### Fixed

- Added an SDK-identity- and exact-shape-gated ingestion adapter for the legacy runtime-memory object emitted by installed Java SDK releases, preserving strict rejection for unrelated or extended malformed clients while mapping Java heap and JVM facts into the canonical event contract.
- Prepared Java SDK `1.3.1` to emit canonical runtime memory fields and validate `beforeSend` runtime mutations before queueing.
- Restored token-free local and self-host integration startup by pinning the final LocalStack Community image and waiting for infrastructure health before tests begin.

## [1.7.2] - 2026-07-29

### Fixed

- Enforced incident-derived exact-fingerprint capture rules during ingestion by deriving the canonical server fingerprint before rule evaluation, while keeping the normal ingestion path unchanged for projects without fingerprint rules.

## [1.7.1] - 2026-07-29

### Added

- Added an authenticated compatibility path for installed Android/Swift mobile event shapes, canonical mobile event normalization, and indexed ingestion acknowledgement handling across connected SDK transports.
- Added the universal safe `beforeSend` hook and object-wrapped arbitrary probe data across the maintained SDK family.

### Changed

- Expanded standalone SDK release assurance with mandatory per-file coverage across JavaScript, Python, PHP, WordPress, Java, Go, Ruby, .NET, Android, Swift, and React Native TypeScript, Android Java, Swift, and Objective-C++ wrapper sources.
- Published the coordinated Android, Swift, and React Native `1.2.0` lines after React Native clean apps compiled against the published native `1.2` artifacts.
- Published `@debugbundle/shared-types`, `@debugbundle/redaction`, `@debugbundle/sdk-node`, and `@debugbundle/sdk-browser` at `1.6.0`, then pinned core, hosted web, and public-site dogfooding to those exact registry versions.

### Fixed

- Prevented malformed legacy mobile events and partial ingestion acknowledgements from being silently dequeued, and preserved React Native identity, JavaScript error fidelity, capture policy, probes, native configuration, and canonical integer fields across the platform bridge.
- Reworked the deterministic CLI privacy-preview sample so the bundled OpenClaw plugin no longer contains a synthetic bearer-token literal that ClawHub's static scanner mistakes for a hardcoded credential.

## [1.7.0] - 2026-07-17

### Added

- Added the production-ready AnalyticsBundle product lane across browser capture, direct and relay ingestion, aggregate usage/routes/devices/referrers/actions/funnels, retained structured journeys, deterministic opportunities, generated analytics bundles, project/workspace web surfaces, and matching API, CLI, and MCP interfaces.
- Added a bounded Free analytics preview plus fixed tier capabilities for saved funnels, controlled custom dimensions, and hourly retention; paid monthly event, session, retained-journey, and generated-bundle allowances scale with purchased capacity units.
- Documented the AnalyticsBundle release surface across the repository README, CLI and MCP package READMEs, public interface contract, self-host operating guide, and documentation source tree. The release guidance covers aggregate metrics, bounded structured journey evidence, privacy/retention controls, exact incident-impact correlation, migration order, and the leased bounded scheduled evaluator.

### Changed

- Corrected the public semantic-release classification for AnalyticsBundle. Version `1.6.3` remains published for compatibility, but this `1.7.0` release is the canonical backward-compatible minor release for the new product lane and its API, CLI, MCP, OpenClaw, and SDK capabilities.

## [1.6.3] - 2026-07-16

### Changed

- Extended maintained server SDK relays to accept strict credential-free analytics envelopes and attach configured project credentials only on authenticated upstream forwarding, while preserving existing debug relay behavior.
- Added bounded analytics worker scheduling, independent raw/hourly/daily/journey/bundle retention, stable opportunity lifecycle evaluation, deterministic failed-generation retry, and complete opportunity-to-bundle incident/deploy linkage.
- Bumped `@debugbundle/cli` to `1.6.4` for the alert severity lifecycle-scope release.
- Bumped `@debugbundle/mcp` and `@debugbundle/openclaw-plugin` to `1.6.2` for the coordinated MCP alert lifecycle-scope release.
- Added official MCP Registry availability documentation for `com.debugbundle/mcp` and noted the registry listing milestone for the published `@debugbundle/mcp` package.
- Expanded MCP distribution documentation with official package, registry, marketplace, skill, auth-scope, and trust-channel guidance; added PulseMCP and MCP.so discovery checks to the local ecosystem release verifier.
- Bumped `@debugbundle/mcp` and `@debugbundle/openclaw-plugin` to `1.6.1` for the coordinated MCP distribution discovery release.

### Fixed

- Hardened analytics aggregation against session/dimension overcount, incomplete funnel accounting, project-token persistence, auth-state leakage, stale remote settings races, shared browser transport interference, partial quota-claim leakage, duplicate journey/bundle work, incomplete pagination, and API/CLI/MCP filter drift.
- Updated the local MCP ecosystem verifier to prefer the official registry entry matching the release version when registry search returns multiple active versions.

## [1.6.2] - 2026-06-21

### Added

- Added a public managing-noise documentation page plus linked agent-workflow guidance, and updated the CLI local scaffold validation so the new doc and skill-file handling ship together.

### Changed

- Replaced the dashboard and project-overview opened-this-month card with a linked health-status-today card that reuses retained health-check uptime semantics from the main Health Status page, while keeping unset and no-data states explicit.
- Aligned project-settings action rows with the existing product UX by anchoring primary actions to the bottom right and placing secondary actions to their left in the capture-policy, automated-improvement, weekly-report, and destructive-action surfaces.
- Tightened worker availability-capacity dogfood warnings so non-saturated due-check lag stays informational instead of opening false-positive capacity incidents, and bumped `@debugbundle/cli` to `1.6.2` for the coordinated release train.

## [1.6.1] - 2026-06-20

### Changed

- Promoted the hosted dogfooding manifests to `@debugbundle/shared-types@1.4.0`, `@debugbundle/redaction@1.4.0`, `@debugbundle/sdk-node@1.4.0`, and `@debugbundle/sdk-browser@1.4.0` after the coordinated shared and JS SDK release train completed.

## [1.6.0] - 2026-06-20

### Added

- Capture-rule suggestions now surface existing matching project rules and make repeated suggestion application idempotent across API, CLI, MCP, and the hosted web app, so operators do not create duplicate demote/sample/drop rules for the same noisy pattern.
- Added manual project capture-rule creation in the hosted settings UI so owners and admins can define targeted structured matchers without waiting for an incident-derived suggestion first.

### Changed

- Failure and hosted improvement bundles now preserve the originating SDK name and version from the source event instead of stamping worker placeholder metadata, so downstream analysis and fixture artifacts reflect the real capture runtime.
- Bumped the canonical core release to `1.6.0`, `@debugbundle/cli` to `1.6.0`, `@debugbundle/mcp` to `1.6.0`, and the coordinated shared JS packages to `@debugbundle/shared-types@1.4.0` plus `@debugbundle/redaction@1.4.0`.

## [1.5.4] - 2026-06-19

### Added

- Added incident `attention_after` filtering across the hosted retrieval API, CLI retrieval commands, MCP retrieval tools, local retrieval, and the shared retrieval client so dashboard and automation views can page through incidents opened or regressed after a chosen timestamp.

### Changed

- Updated the hosted dashboard incidents-today table to keep the new shared pagination controls while using the existing incidents cursor API in a mixed-version-safe way, so stale local API processes do not fail on the additive `attention_after` filter rollout.
- Bumped the canonical core release to `1.5.4`, `@debugbundle/cli` to `1.5.4`, and `@debugbundle/mcp` to `1.5.4` for the coordinated incident-attention retrieval release train.

## [1.5.3] - 2026-06-19

### Changed

- Exposed linked availability-incident status through the shared health-check response contract so CLI, API, and web clients can distinguish active incidents from resolved ones without breaking existing consumers.
- Updated availability health surfaces to stop treating resolved linked incidents as active, so project health badges and aggregate status counts clear correctly after incident resolution.
- Promoted the hosted dogfooding manifests to `@debugbundle/shared-types@1.3.1`, `@debugbundle/redaction@1.3.1`, `@debugbundle/sdk-node@1.3.1`, and `@debugbundle/sdk-browser@1.3.1` after the coordinated shared and JS SDK release train completed.
- Published the coordinated server-SDK patch line at `debugbundle-python@1.1.2`, `debugbundle/sdk-php@1.1.2`, `debugbundle@1.1.2`, `github.com/debugbundle/debugbundle-go@v1.1.1`, the `com.debugbundle` Java SDK family at `1.1.1`, and the NuGet `DebugBundle.*` package family at `1.1.1`, followed by `debugbundle-wordpress@1.2.3`.

### Fixed

- Normalized hosted ingestion and event normalization to tolerate installed SDK envelope drift while the patched SDK releases move custom app context into envelope `context`, remove legacy request payload extras, and preserve redaction on the canonical event path.

## [1.5.0] - 2026-06-15

### Added

- Added hosted availability checks across API, CLI, MCP, worker scheduling/execution, web project health views, storage, and public contracts, including side-effect-free target tests, retained recent results, and retained daily rollups.

### Changed

- Added the production schema migration, startup migration assertions, tier-capability limits, and SSRF/outbound-request hardening required for the new availability-check path.
- Bumped the canonical core release to `1.5.0`, `@debugbundle/cli` to `1.5.0`, `@debugbundle/mcp` to `1.5.0`, and `@debugbundle/shared-types` plus `@debugbundle/redaction` to `1.3.0` for the coordinated availability-check release train.

## [1.4.0] - 2026-06-11

### Added

- Added incident `first_seen_after` filtering across the hosted retrieval API, CLI retrieval commands, MCP retrieval tools, and the shared retrieval client so automation can scope incident queries to recent windows more precisely.
- Added project incident dashboard metrics for open incidents, regressed incidents, incidents opened today, and incidents opened this month, including the new dashboard incidents-today table and project-listing metric fields.

### Changed

- Updated the hosted web dashboard and project overview surfaces to prioritize current incident health over bundle-volume counters, while preserving the existing project metrics payload as an additive-compatible contract.
- Bumped the canonical core release to `1.4.0`, `@debugbundle/cli` to `1.4.0`, and `@debugbundle/mcp` to `1.4.0` for the coordinated incident-visibility and retrieval-filter release train.

## [1.3.0] - 2026-06-09

### Added

- Added browser-noise capture-rule support for opaque browser events and user-agent-derived bot signals, including richer incident context guidance for repeated low-value frontend noise.
- Added generated skill guidance for capture-rule suggestions and path-scoped client-error capture-policy review so agent workflows can suppress recurring operational noise more safely.

### Changed

- Expanded the browser SDK contract documentation around `beforeSend`, opaque browser failures, and bounded unhandled-rejection reason capture so the release train documents the new JS SDK behavior end to end.
- Bumped `@debugbundle/shared-types` and `@debugbundle/redaction` to `1.2.0`, and `@debugbundle/cli` and `@debugbundle/mcp` to `1.3.0` for the coordinated browser-noise and agent-workflow release train.

## [1.2.0] - 2026-06-08

### Added

- Added explicit client-error incident promotion controls across capture policy, including path-scoped `immediate_client_error_path_rules` for real application routes that should open incidents on selected `4xx` responses without promoting the status globally.

### Changed

- Prevented unpromoted client-error request telemetry from opening normal incidents through hosted ingestion, worker anomaly thresholds, or local `debugbundle process`, while preserving `5xx` handling and explicitly promoted `4xx` behavior.
- Bumped `@debugbundle/shared-types` and `@debugbundle/redaction` to `1.1.0`, `@debugbundle/cli` to `1.2.0`, and `@debugbundle/mcp` to `1.2.0` for the synchronized capture-policy and client-error release train.

## [1.1.1] - 2026-06-06

### Added

- Added hosted bulk incident lifecycle routes for resolve and reopen so one request can update up to 1000 cloud incident ids at once while preserving request order and duplicate-id deduplication.

### Changed

- Updated the web incident inventory, project overview incident actions, CLI retrieval commands, MCP retrieval tools, shared retrieval client, and public reference artifacts so bulk incident resolve/reopen is documented and available across the supported automation surfaces.

## [1.1.0] - 2026-06-04

### Added

- Added no-card 30-day Solo and Team trial onboarding across signup, billing, CLI, MCP, worker lifecycle scheduling, operational email delivery, and public documentation.
- Added trial state visibility to billing interfaces, including remaining-trial-day messaging in the hosted billing UI and normalized trial metadata in the API, CLI, and MCP surfaces.

### Changed

- Strengthened the production migration path for no-card trials with ordered forward migrations, clean-install bootstrap parity, API/worker readiness guards, and self-host deploy guidance that requires migrations before runtime startup.
- Split oversized API, CLI, web, and storage modules as part of the trial slice so the new billing and signup behavior ships without violating repo file-size limits.
- Bumped `@debugbundle/cli` to `1.1.0` and `@debugbundle/mcp` to `1.1.0` for the new trial-management commands, trial-aware billing output, and MCP billing tool additions.

## [1.0.1] - 2026-06-03

### Added

- Alert rules now support notification cooldown suppression across API, CLI, MCP, and the web app without changing incident grouping, including broader notification keys for low-information opaque browser-native `window_error` alerts.
- Browser bundle assembly now consumes inline exception breadcrumbs and preserves additional browser-native opaque error metadata for better failure context.

### Changed

- Worker severity inference now treats opaque browser-native `window_error` captures as `low` and opaque `resource_error` captures as `medium`, while preserving `high` for backend exceptions, non-opaque frontend exceptions, and immediate request-failure incident signals.
- Promoted the core monorepo and hosted web app dogfooding manifests to `@debugbundle/shared-types@1.0.1`, `@debugbundle/redaction@1.0.1`, `@debugbundle/sdk-node@1.0.1`, and `@debugbundle/sdk-browser@1.0.1`.
- Bumped `@debugbundle/cli` to `1.0.3` and `@debugbundle/mcp` to `1.0.2` for the alert cooldown, severity, and MCP registry metadata sync changes in this release train.

## [0.1.3] - 2026-05-22

### Added

- Canonical root-repository GitHub Releases on `v*` tags so the core monorepo now has a public product-level release surface alongside the package-specific CLI, MCP, and shared-package releases.

### Changed

- Defined the root `debugbundle` repository version as the canonical public DebugBundle product release number, while keeping `cli-v*`, `mcp-v*`, and `shared-js-v*` as package-specific distribution tags.

### Security

- Hardened OAuth state validation by switching the GitHub install and web-session callback comparisons to constant-time checks.
- Hardened browser trace propagation matching by dropping caller-provided regular expressions from the allowlist path and allowing string-only matching.

## [0.1.2] - 2026-05-13

### Added

- Interactive CLI auth selection when `debugbundle login` runs without an explicit auth mode, including GitHub auto mode, explicit GitHub device flow, and existing member-token entry.
- Connect-time auth recovery so `debugbundle connect` can prompt for login first when local member auth is missing, then resume automatically after authentication succeeds.

### Changed

- Updated CLI guidance, source-of-truth specs, and public auth/cloud workflow docs to document the new interactive login and connect recovery behavior.

### Fixed

- Cleared remaining repo-wide typecheck and lint blockers in the API, web, worker, and auth test harnesses so the release path is green again.

## [0.1.1] - 2026-05-11

### Changed

- Promoted `request_event` payloads with `response_status >= 500` to incident signals across ingestion, normalization, worker grouping, SDK capture policy, and public contracts.
- Updated the canonical minimal/balanced capture-policy defaults so 5xx request failures are captured by default while non-5xx request events remain context-only unless policy is widened.

### Fixed

- Prevented non-incident signals that reach the worker grouping queue from creating or updating incidents.

## [0.1.0] - 2026-05-07

### Added

- Initial public core repository baseline for `debugbundle/debugbundle`, including the API, worker, CLI, MCP server, web app, self-host tooling, and public-site artifact generation pipeline.
- Stable public release workflows for `@debugbundle/cli`, `@debugbundle/mcp`, and the core-owned shared JavaScript packages, plus the dedicated public-repo export manifest and SDK bootstrap metadata.

### Changed

- Moved JavaScript, Python, and PHP SDK source ownership to dedicated public repositories managed through `sdks.json` and `scripts/bootstrap-sdks.sh` instead of tracked source snapshots in the core repo.
- Moved public-site machine-readable artifact generation into the core-owned `scripts/public-site-artifacts.ts` pipeline so the standalone site repo consumes vendored static artifacts rather than importing core packages.

### Fixed

- Hardened the public core CI/export contract after repository cutover by repairing runtime-start storage fixtures, web-management timing drift, constructor-compatible SES mocks, and the changed-file coverage script's Docker git assumption.
