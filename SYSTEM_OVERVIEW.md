# System Overview — DebugBundle

> Context-compression snapshot of the current production system. Keep this document concise (target <350 lines) and edit it **in place** when architecture or major capabilities change — never prepend release diaries (`CHANGELOG.md` and GitHub Releases own version history). If anything here conflicts with `/spec/*`, `/contracts/*`, or `/rules/*`, the source-of-truth file wins.

## 1. What DebugBundle Does

DebugBundle is an open-core, agent-native production debugging platform. It turns runtime errors, request failures, availability outages, and opt-in telemetry into structured, deterministic **Debug Bundles** (`BundleV1`) that coding agents and engineers consume through the HTTP API, CLI, MCP, or Web UI.

**Core pipeline:**

```text
Application SDK / Log Capture
  → Ingestion API (POST /v1/events) — validate, redact, persist raw batch to S3, enqueue
  → Durable Worker (Postgres worker_jobs + Redis ingress) — normalize, group, build deterministic bundle, generate repro, evaluate alerts/security/improvements
  → Retrieval & Automation — HTTP API, CLI, MCP (stdio + OpenClaw + hosted OAuth OpenAI MCP), Web Dashboard, Webhooks, Email/Slack/Discord
```

## 2. Repository & Open-Core Boundary

- **Public core (`debugbundle/debugbundle`, Apache-2.0):** API, Worker, Web SPA, CLI, MCP server, OpenClaw plugin, Codex/Claude/Gemini developer plugins, shared domain packages, database migrations, self-host Docker Compose (`deploy/selfhost/`), and evergreen core specs/contracts/rules.
- **Standalone SDK repositories (`sdks.json`, Apache-2.0; WordPress plugin GPL-2.0-or-later):** JS/TS (Node & Browser), Python, PHP, WordPress, Java, Go, Ruby, .NET, Kotlin Android, Swift iOS, React Native, and Rust.
- **Private repositories (out of public core):** `debugbundle-cloud` (hosted AWS/Docker/Caddy/CloudFront deployment, monitoring, env templates, rollout runbooks, commercial/release archives) and `debugbundle/site` (marketing website and branding; published docs and generated references remain Apache-2.0).

## 3. Core Subsystems & Current Capabilities

### Event Ingestion, Redaction & Capture Controls

- Lightweight `POST /v1/events` supports optional bounded `Content-Encoding: gzip` decompression, validates envelopes with Zod, enforces mandatory single-pass redaction (`SEC-21`/`SEC-22` + `SEC-23a` protocol preservation + acronym CamelCase, DB/broker URLs, provider tokens, PEM, SSN, and additive custom/exact-key redaction), persists raw debug and analytics batches to S3 in bounded parallel (with AWS SSE-S3), commits admitted holds and batch-enqueues directly into Postgres `worker_jobs` in single batched transactions (with non-blocking Redis pub/sub wakeup), and returns `202`.
- Project **capture policies** (`minimal`, `balanced`, `investigative`), **built-in Noise Shield** (seven default-on, per-project toggleable shields with 7-day filtered stats: bots/crawlers/scanners, browser extensions, opaque `Script error.`, browser quirks & legacy browsers, smart browser resource filtering with sibling CDN first-party matching and distinct-session thresholds, HTTP `429` demotion while preserving `Project → Security`, and Shield #7 transient single-visitor network/chunk error thresholding), negotiated **client-side Noise Shield** (`client_noise_shield` on `GET /v1/sdk/config` with compact per-session `error_suppressed` rollups), and manual **capture rules** (`demote`, `sample`, `drop`, `threshold`, `allow`, multi-URL `resource_urls`, browser visibility/tag/link predicates) control incident volume deterministically. Explicit capture rules always take precedence over Noise Shield.
- Exception grouping uses cross-runtime `v5` fingerprints (stripping line:col/build hashes, normalizing V8/WebKit/Gecko messages, with `v1`–`v4` aliases for seamless rollout), while browser resource incidents preserve `v3` fingerprints (`resource_routes`), distinguish opaque/hidden/unloaded speculative failures (`customer_visible: false`), track bfcache-safe `pagehide`/`pageshow` state, and support passive CSP/timing and explicit recovery correlation (`browser_recovery_events`). Standalone `deploy_metadata` records deployment context without creating synthetic incidents.

### Durable Worker & Bundle Engine

- Workers claim jobs directly from Postgres `worker_jobs` (`claimAny` + wakeup pub/sub + throttled idle/legacy fallback polling + decoupled slow schedulers + dedicated `analytics-lane` isolating analytics rollups/bundles/opportunities from incident processing), prefetching S3 raw objects outside DB transactions, batching analytics unique-subject checks per event, and storing contextual logs/probes/breadcrumbs in `incident_context_events` for reliable bundle attachment.
- **Bundle Engine** produces byte-identical deterministic `BundleV1` artifacts (no wall-clock timestamps or random IDs) with structured exception evidence, leaf cause-chain analysis, `application_context`, `occurrence_delta`, cross-service `trace_id` `timeline`, `suspect_deploy` (with GitHub `compare_url`), expanded dependency inference, rich blast-radius impact estimates, embedded deterministic reproduction guidance (`repro-engine` v2), and compact token-efficient agent briefs (`?compact=true` / `debugbundle explain --compact` / MCP `get_incident_context(compact: true)`).
- Operational and analytics retention (`operational-retention.ts`, `retention-store.ts`) prunes expired `incident_context_events`, `processed_events`, settled `raw_ingestion_admissions` (30d), ephemeral `account_metric_events` (45d, preserving aggregates and lifecycle markers), availability check results and daily rollups (30d in both the check loop under load and `cleanup-retention`), delivery history (`alert_deliveries`, `alert_email_digests` + items, `webhook_deliveries`, `github_dispatch_deliveries`, 30d), expired browser `sessions` and operator maintenance delegations (30d), auth/deletion challenges (1d), terminal `project_invites` and organization credentials (90d), per-delivery monthly allowance ledgers (`alert_delivery_usage`, `webhook_delivery_usage`, `bundle_request_usage`, `probe_activation_usage`, 90d), bundle-less incidents (`INV-9`), `audit_logs` (90-day default via `AUDIT_LOG_RETENTION_DAYS`), committed `analytics_usage_claims` (60d), raw-deleted `analytics_ingestion_ledger` rows (30d), and unlinked daily `analytics_rollup_uniques` (30d, keeping incident-linked funnel/transition subjects and 12-month aggregate rollups), using bounded-parallel S3 object deletion. Durable S3 object-namespace cleanup drains active write permits before bounded deletion and delayed re-verification.
- Production hosted containers run pre-compiled ESM bundles (`scripts/build-runtime.mjs` -> `dist/runtime/*.mjs`) on Node 24 without runtime `tsx` or `devDependencies`.

### Incident Lifecycle, Health Monitoring & Public Status

- Incidents track open/resolved/regressed lifecycle transitions, origin/service provenance (preserving merge origins across project consolidation), deployment attribution, and workspace trend comparisons.
- **Availability checks** run scheduled HTTP probes with configurable outage severity, bounded operator maintenance windows, daily UTC rollups, and optional opt-in **Public Status Pages** (`/status/<id>`).

### Application Security Monitoring

- Eligible server HTTP request failures (excluding browser/mobile client SDKs), framework callbacks, and optional server `.security` SDK events are grouped into pattern-based security findings (`Project → Security`).
- Members with write access triage findings (`resolved`, `reopened`, `snoozed`, `expected`, bulk actions); owners/admins manage server source credentials. Qualifying `medium`+ findings route through existing project alert rules with a protective monthly alert share sub-cap (20%, min 5).

### Product Analytics (`AnalyticsBundle`) & Improvement Opportunities

- Optional privacy-first product analytics tracks visits, coarse countries (trusted edge geo headers with browser IANA timezone-to-ISO-2 fallback, never storing raw IP or timezone), routes, devices, referrers/first-touch UTMs, actions, funnels, flows, journeys, and friction using aggregate rollups (`GET /v1/analytics/*`, opt-in `include_countries`/`include_engagement`/`breakdown_by` across API/CLI/MCP/Web, service `input_name` aliasing, observed filter options, and bounded `AnalyticsBundleV1` generation). Browser SDK delivers bfcache-safe `session_summary` exits on `pagehide` and first `visibilitychange -> hidden` with synchronous keepalive flushes; ingestion, flow capture, and browser capture filter crawlers, automation runtimes, `Sec-CH-UA: HeadlessChrome`, and prefetch/prerender traffic without affecting debug capture or server relays, and flow reports expose both linked and unlinked source completions.
- **Improvement Opportunities** surfaces slow requests, request failures, post-deploy 404 regressions, and friction signals alongside explicitly consented **Weekly Improvement Reviews** (`/plan` + `/bundle`).

### Alerts, Notifications, Webhooks & Integrations

- Alert rules support project/service/environment filters, severity thresholds, per-channel cooldowns, burst suppression, stale-client regression guards, flapping cooldown escalation, short/daily email digest batching, Slack, Discord, and HMAC-SHA256 signed webhooks (with AES-256-GCM at-rest encryption for signing secrets when `INTEGRATION_SECRET_ENCRYPTION_KEY` is configured). Email, Slack, and Discord alerts include deploy correlation and `debugbundle inspect` commands, and incident/digest emails conditionally append a quiet noise-management footer only when noisy patterns or high email volume are detected.
- GitHub App integration links repositories and automates issue/PR workflows.

### Auth, Access Control & Token Separation

- First-party authentication: HttpOnly browser session cookies (email verification codes + optional Turnstile protection), **Access tokens** (`dbundle_mem_*`, SHA-256 hashed, scoped to user/organization/project permissions) for CLI/API/MCP, and write-only **Project tokens** (`dbundle_proj_*`) for SDK ingestion.
- Organization administration supports fixed roles, member invitations/resends, ownership transfer, and scoped access.

### Agent Interfaces & Interface Parity

- Every automation-relevant capability is exposed through the same domain services across **HTTP API**, **CLI** (`@debugbundle/cli`), and ordinary **MCP** (`@debugbundle/mcp`, plus `@debugbundle/openclaw-plugin` and Codex/Claude Code/Gemini CLI developer plugins).
- Local-first CLI workflows (`debugbundle setup`, `process`, `inspect`, `explain --compact`, `bundle --source-maps`, `verify`, `doctor`, log parsers for NDJSON/Pino/Go/PHP/Apache) redact before disk writes (`0o700`/`0o600`), resolve local Source Map v3 files read-only at display time, work without a cloud account, and generate `.agents/skills/debugbundle/` guidance.
- The **hosted Remote MCP** endpoint (`https://mcp.debugbundle.com/mcp`, with `/custom` retained as a backwards-compatible alias when `CUSTOM_MCP_ENABLED=true`) serves both the frozen **official OpenAI Plugin** (`apps/mcp/openai/`, strictly frozen 25-tool read-only catalog: `runtime, forward migration, projection`, CIMD + `private_key_jwt` + PKCE + RFC 9207 via `https://api.debugbundle.com/oauth/*`) and **Custom Remote MCP** clients (Gemini, Claude, ChatGPT Custom Connectors, Antigravity, Cursor, VS Code, Claude Code, and Codex) via dynamic auth multiplexing on `https://api.debugbundle.com/oauth/*` (RFC 7591 bounded DCR + user-managed manual OAuth clients + per-project consent scoping + 9 read scopes by default + 5 opt-in management write scopes covering 52 cloud tools + 90-day sliding refresh rotation) plus scoped `dbundle_mem_*` and single-project `dbundle_agent_*` Bearer credentials, managed from **AI & MCP** (`/mcp`). Every write enforces role/token-policy authorization (`SEC-25`), `SEC-27` SSRF guardrails, `SEC-24` audit logs, `SEC-35` write rate limits, and `SEC-23a` secret non-leakage; destructive account/project/billing/credential-minting operations stay excluded.

### Billing, Trials, Reports & Referrals (Hosted / Optional Modules)

- Authoritative tier capability limits live in `packages/shared-types/src/tier-capabilities.ts` and USD catalog prices live in `packages/shared-types/src/billing-catalog.ts` (Self-hosted runs core services without hosted billing gates).
- Optional hosted modules support Stripe subscriptions, grandfathered legacy Price IDs, 14-day no-card trials with in-trial tier switching, anchored monthly allowance windows, Smart Reports (factual Solo/Team + optional AI-assisted Business reports rendered to HTML/PDF/email), and versioned referral/introductory offer programmes (default-off on fresh installs).

## 4. Production Invariants

1. **Backwards compatibility:** Installed SDKs, project/member tokens, bundle schemas, webhook payloads, and self-hosted Postgres databases must remain compatible; deprecate deliberately.
2. **Forward migrations only:** Every schema change ships as an ordered forward migration with checksum validation; API and worker fail closed if required migrations are missing (`db-bootstrap` is empty-schema only).
3. **SDK safety:** Capture code never throws into user code, blocks request handling, or crashes the host process.
4. **Bundle determinism & privacy:** Redact before persistence; identical normalized events yield byte-identical bundles.
5. **Security baseline:** Validate all external inputs with Zod; follow `rules/security-hardening.md` (`SEC-01`–`SEC-35`).
