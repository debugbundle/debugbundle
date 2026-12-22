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
- Lightweight `POST /v1/events` validates envelopes with Zod, enforces mandatory redaction (`SEC-21`/`SEC-22` + `SEC-23a` protocol preservation + optional exact-key redaction), persists raw batches to S3, and enqueues processing.
- Project **capture policies** (`minimal`, `balanced`, `investigative`), **built-in Noise Shield** (six default-on, per-project toggleable shields with 7-day filtered stats: bots/crawlers, browser extensions, opaque `Script error.`, browser quirks & legacy browsers, smart browser resource filtering with distinct-session thresholds on first-party assets — 3 for code/styles and 5 for media within 15 minutes, alerting immediately on confirmed HTTP ≥ 400 — and HTTP `429` demotion while preserving `Project → Security` tracking), and manual **capture rules** (`demote`, `sample`, `drop`, `threshold` with `events` or `distinct_sessions` counting, `allow`, multi-URL `resource_urls`, browser visibility/tag/link predicates) control incident volume and noise deterministically. Explicit capture rules always take precedence over Noise Shield.
- Browser resource incidents distinguish opaque/hidden/unloaded speculative failures (`customer_visible: false`), track bfcache-safe `pagehide`/`pageshow` state, and support passive CSP/timing and explicit recovery correlation (`browser_recovery_events`). Non-resource `frontend_exception` grouping uses route-independent `v4` fingerprints (with `v1`–`v3` aliases) and `request_event` normalization preserves SDK `route_template` and scrubs high-entropy path IDs.

### Durable Worker & Bundle Engine
- Workers adopt Redis ingress into a Postgres `worker_jobs` journal before acknowledgement, committing domain state and follow-up intents atomically with savepoints, fenced claims, bounded retries, and fair lane scheduling (incidents, deliveries, improvements, security, reports).
- **Bundle Engine** produces byte-identical deterministic `BundleV1` artifacts (no wall-clock timestamps or random IDs) with structured exception evidence, multiline/logger context, scoped deployment attribution, and best-effort reproduction plans (`repro-engine`).
- Durable S3 object-namespace cleanup drains active write permits before bounded deletion and delayed re-verification.

### Incident Lifecycle, Health Monitoring & Public Status
- Incidents track open/resolved/regressed lifecycle transitions, origin/service provenance (preserving merge origins across project consolidation), deployment attribution, and workspace trend comparisons.
- **Availability checks** run scheduled HTTP probes with configurable outage severity, bounded operator maintenance windows, daily UTC rollups, and optional opt-in **Public Status Pages** (`/status/<id>`).

### Application Security Monitoring
- Eligible server HTTP request failures (excluding browser/mobile client SDKs), framework callbacks, and optional server `.security` SDK events are grouped into pattern-based security findings (`Project → Security`).
- Members with write access triage findings (`resolved`, `reopened`, `snoozed`, `expected`, bulk actions); owners/admins manage server source credentials. Qualifying `medium`+ findings route through existing project alert rules with a protective monthly alert share sub-cap (20%, min 5).

### Product Analytics (`AnalyticsBundle`) & Improvement Opportunities
- Optional privacy-first product analytics tracks visits, routes, devices, actions, funnels, flows, journeys, and friction using aggregate rollups (`GET /v1/analytics/*`, observed filter options, bounded `AnalyticsBundleV1` generation). Ingestion and flow capture filter known crawler/headless user agents without affecting debug capture or server relays, and flow reports expose both linked and unlinked source completions.
- **Improvement Opportunities** surfaces slow requests, request failures, post-deploy 404 regressions, and friction signals alongside explicitly consented **Weekly Improvement Reviews** (`/plan` + `/bundle`).

### Alerts, Notifications, Webhooks & Integrations
- Alert rules support project/service/environment filters, severity thresholds, per-channel cooldowns, burst suppression, short/daily email digest batching, Slack, Discord, and HMAC-SHA256 signed webhooks (`webhook_payload_version`). Incident and digest emails conditionally append a quiet noise-management footer pointing to notification preferences (`#notifications`) and noise docs only when noisy patterns or high email volume are detected (never on security findings or availability outages).
- GitHub App integration links repositories and automates issue/PR workflows.

### Auth, Access Control & Token Separation
- First-party authentication: HttpOnly browser session cookies (email verification codes + optional Turnstile protection), **Access tokens** (`dbundle_mem_*`, SHA-256 hashed, scoped to user/organization/project permissions) for CLI/API/MCP, and write-only **Project tokens** (`dbundle_proj_*`) for SDK ingestion.
- Organization administration supports fixed roles, member invitations/resends, ownership transfer, and scoped access.

### Agent Interfaces & Interface Parity
- Every automation-relevant capability is exposed through the same domain services across **HTTP API**, **CLI** (`@debugbundle/cli`), and ordinary **MCP** (`@debugbundle/mcp`, plus `@debugbundle/openclaw-plugin` and Codex/Claude Code/Gemini CLI developer plugins).
- Local-first CLI workflows (`debugbundle setup`, `process`, `inspect`, `verify`, `doctor`, log parsers for NDJSON/Pino/Go/PHP/Apache) work without a cloud account and generate `.agents/skills/debugbundle/` guidance.
- The **official OpenAI Plugin** (`apps/mcp/openai/`, read-only OAuth 2.1/OIDC remote MCP at `https://mcp.debugbundle.com`) exposes a strictly frozen, independently versioned 23-tool read-only catalog (`runtime, forward migration, projection`, CIMD + `private_key_jwt` + PKCE + RFC 9207) separate from ordinary stdio MCP.

### Billing, Trials, Reports & Referrals (Hosted / Optional Modules)
- Authoritative tier capability limits live in `packages/shared-types/src/tier-capabilities.ts` and USD catalog prices live in `packages/shared-types/src/billing-catalog.ts` (Self-hosted runs core services without hosted billing gates).
- Optional hosted modules support Stripe subscriptions, grandfathered legacy Price IDs, 14-day no-card trials with in-trial tier switching, anchored monthly allowance windows, Smart Reports (factual Solo/Team + optional AI-assisted Business reports rendered to HTML/PDF/email), and versioned referral/introductory offer programmes (default-off on fresh installs).

## 4. Production Invariants

1. **Backwards compatibility:** Installed SDKs, project/member tokens, bundle schemas, webhook payloads, and self-hosted Postgres databases must remain compatible; deprecate deliberately.
2. **Forward migrations only:** Every schema change ships as an ordered forward migration with checksum validation; API and worker fail closed if required migrations are missing (`db-bootstrap` is empty-schema only).
3. **SDK safety:** Capture code never throws into user code, blocks request handling, or crashes the host process.
4. **Bundle determinism & privacy:** Redact before persistence; identical normalized events yield byte-identical bundles.
5. **Security baseline:** Validate all external inputs with Zod; follow `rules/security-hardening.md` (`SEC-01`–`SEC-35`).
