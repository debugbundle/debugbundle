# Architecture Map — DebugBundle

> Concise module-boundary map of the monorepo. Keep this document under ~350 lines and edit **in place** when packages, apps, or major boundaries change — never prepend release diaries. Boundary rule: `apps/*` import `packages/*`; `packages/*` never import `apps/*`; all business logic lives in `packages/*`.

## 1. Monorepo Layout

```text
debugbundle/
├── apps/
│   ├── api/                 # Fastify HTTP API, OpenAPI builders, OAuth/OIDC & OpenAI MCP routes
│   ├── worker/              # Durable Postgres-journaled worker (incidents, deliveries, health, security, reports)
│   ├── web/                 # React + Vite + Tailwind + shadcn/ui authenticated dashboard SPA
│   ├── cli/                 # @debugbundle/cli (setup, local processing, retrieval, management, log capture)
│   ├── mcp/                 # @debugbundle/mcp stdio server + Claude Code / ClawHub / OpenAI plugin assets
│   ├── openclaw-plugin/     # @debugbundle/openclaw-plugin host wrapper over MCP catalog
│   └── openclaw-template/   # @debugbundle/incident-responder OpenClaw / ClawHub agent template
├── packages/                # Shared domain services, schemas, storage, clients, engines (34 packages)
├── plugins/                 # First-party Codex (debugbundle-codex) & Gemini CLI (debugbundle-gemini) packages
├── deploy/selfhost/         # Supported self-hosted Docker Compose stack & docs
├── examples/                # Express, Fastify, and Next.js integration examples
├── evals/                   # Synthetic evaluation fixtures & rubrics for Smart Reports / Weekly Reviews
├── spec/                    # Evergreen open-core specifications (25 files)
├── contracts/               # Interface, schema, security, and SDK contracts (14 files)
├── rules/                   # Architectural, coding, design, security, testing, and release rules (14 files)
├── scripts/                 # Build, smoke, migration, doc-artifact generation, and local dev-mock tooling
└── tests/                   # Unit, contract, infrastructure, web, and Postgres/LocalStack integration tests
```

Ignored local companion directories (not committed to core): `sdks/` (standalone SDK checkouts via `sdks.json`), `site/` (private marketing/docs repo), `.local-repos/debugbundle-cloud/` (private hosted deployment & archive repo).

## 2. Applications (`apps/`)

| App                      | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Key Entry / Structure                                                                                                                                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api`               | Thin HTTP layer: auth/session/CSRF, Zod request validation, rate limiting, OpenAPI composition, route delegation to `packages/storage` and domain packages.                                                                                                                                                                                                                                                                                                                                     | `src/routes/*.ts` (ingestion, projects, project-icons, incidents, bundles, security, analytics, alerts, webhooks, health, billing, offers, reports, organization, oauth, openai-mcp, custom-mcp), `src/openapi*.ts`                                   |
| `apps/worker`            | Long-running background runtime with fair lane scheduling: direct Postgres `worker_jobs` claim + wakeup pub/sub + throttled legacy Redis fallback, out-of-transaction S3 prefetch, incident normalization/grouping/bundling, isolated `analytics-lane` (rollups, AnalyticsBundles, opportunities), decoupled schedulers (`worker-schedulers.ts`), health checks, alert/webhook/email/security delivery, retention cleanup, referral reconciliation, and serial Smart Report/Weekly Review lane. | `src/runtime.ts`, `src/analytics-lane.ts`, `src/worker-schedulers.ts`, `src/durable-queue.ts`, `src/durable-incident-processing.ts`, `src/processor*.ts`, `src/security-worker.ts`, `src/smart-report-runtime.ts`, `src/trial-lifecycle-scheduler.ts` |
| `apps/web`               | Session-authenticated SPA shell with single persistent layout, workspace/project switcher & adaptive project sidebar, contextual header actions/help drawer, smart SWR cache hydration & 150 ms deferred layout-matched skeletons, shared shadcn/ui system components, and thin browser API adapters (`src/lib/api-*.ts`).                                                                                                                                                                      | `src/pages/*.tsx`, `src/components/system/*.tsx`, `src/components/ui/*.tsx`, `src/lib/*.ts`                                                                                                                                                           |
| `apps/cli`               | Local-first developer/agent CLI sharing `packages/*-client`, local artifact/trace processing with pre-write redaction (`local-retrieval-store.ts`, `local-artifact-paths.ts`, `process-command.ts`), compact agent briefs (`--compact`), and zero-dependency local Source Map v3 resolution (`local-source-maps.ts`).                                                                                                                                                                           | `src/*-command.ts`, `src/local-source-maps.ts`, `src/main.ts`                                                                                                                                                                                         |
| `apps/mcp`               | Stdio MCP server (`@debugbundle/mcp`, ordinary tool catalog with `--local-auth` profile) plus distribution packages for Claude Code (`claude-code/`), ClawHub (`clawhub/`), and OpenAI (`openai/`).                                                                                                                                                                                                                                                                                             | `src/index.ts`, `src/tools/*.ts`, `ecosystem-release-manifest.json`                                                                                                                                                                                   |
| `apps/openclaw-plugin`   | Native OpenClaw host plugin projection over the ordinary MCP tool surface with CJS/ESM `createRequire` banner and runtime checks.                                                                                                                                                                                                                                                                                                                                                               | `src/`, `scripts/check-runtime.mjs`                                                                                                                                                                                                                   |
| `apps/openclaw-template` | Portable OpenClaw / ClawHub agent template (`@debugbundle/incident-responder`) pinning the `debugbundle` skill and `@debugbundle/openclaw-plugin` with read-only incident-response playbook files.                                                                                                                                                                                                                                                                                              | `CLAW.md`, `BOOTSTRAP.md`, `workspace/AGENTS.md`                                                                                                                                                                                                      |

## 3. Domain & Shared Packages (`packages/`)

### Schemas, Privacy & Capture Foundation

- `packages/shared-types` — Published (`@debugbundle/shared-types`, plus zero-Zod `./browser-lite` entrypoint). Canonical Zod v4 schemas and types for events, bundles, analytics, security events, capture policies & built-in Noise Shield (`noise-shield.ts`, `noise-shield-schemas.ts`, `ClientNoiseShieldSettings`), capture rules, alert scopes, tier capabilities (`tier-capabilities.ts`), and USD billing catalog (`billing-catalog.ts`).
- `packages/redaction` — Published (`@debugbundle/redaction`, `"sideEffects": false`). Mandatory secret/PII redaction (`SEC-21`/`SEC-22` including acronym CamelCase, DB URLs, PEM, provider tokens, SSN), benign scalar metadata preservation, exact-key redaction, `SEC-23a` protocol preservation, and browser stack URL sanitization.
- `packages/event-normalizer` — Event normalization, cross-runtime `v5` exception fingerprinting (`v5-normalization.ts`, `v1`–`v4` aliases), `v3` browser-resource fingerprinting, `route_template`-aware request normalization, multiline/timer exception classification, local correlation scoping, and security-watch classification.
- `packages/log-parser` — Bounded log decoders for canonical NDJSON, Pino, Go JSON, and PHP/Apache formats.
- `packages/runtime-logger` — Privacy-projecting Pino logger for API and worker processes.

### Core Engines

- `packages/bundle-engine` — Deterministic `BundleV1` generator, enrichment (`enrichment.ts`: `application_context`, `occurrence_delta`, cross-service `timeline`, `suspect_deploy`, expanded dependency inference, `buildCompactAgentBrief`), summary guidance, deployment-context reconciliation, and browser resource evidence assembly.
- `packages/repro-engine` — Best-effort safe reproduction command/script generator (`buildReproduction` / `buildReproductionV2` with calibrated confidence, mutating flag, placeholders, Playwright/job recipes).
- `packages/analytics-bundle-engine` — Deterministic `AnalyticsBundleV1` generator for bounded product analytics investigations.
- `packages/smart-reports` — Period semantics, canonical report facts/presentation, model narrative validation, privacy projection, and HTML/PDF rendering.
- `packages/smart-improvements` — Deterministic weekly improvement planning, prioritization, digesting, and bounded AI guidance validation.

### Auth, Storage & Integrations

- `packages/auth` — Session cookies, email-code verification, Cloudflare Turnstile verification (`turnstile.ts`), member/project token hashing, project/organization authorization (`project-authorization.ts`), and OAuth/OIDC helpers.
- `packages/storage` — PostgreSQL stores, ordered forward migrations (`migrations/`), fail-closed schema readiness guards, `incident_context_events` store, single-meter quota helpers (`billing-single-meter.ts`), AES-256-GCM signing-secret encryption (`signing-secret-crypto.ts`), operational retention (`operational-retention.ts`), Noise Shield stats/threshold storage (`noise-shield-store.ts`), S3-backed project icon/favicon resolution, S3 bounded object reader/writer/namespace cleanup (AWS SSE-S3), shared Redis client adapters, and durable `worker_jobs` batch store.
- `packages/email` — Provider-agnostic email abstraction (SES/SMTP/local) and templates (`alert-emails.ts`, `index.ts`) for auth, invites, alerts, digests (with conditional noise-management footer), security, billing, Smart Reports, and creator notifications.
- `packages/billing` — Stripe catalog/config (`stripe-config.ts`), checkout admission, upgrade/plan-change quotes & schedules, and webhook transaction orchestration.
- `packages/referrals` — Browser-safe commercial/programme policy schemas, signed offer quotes, offer-selection comparison, cash/ledger rules, payout preferences (IBAN, Wise, Revolut, PayPal, US ACH), proof-of-payment evidence contracts, and payout email delivery.
- `packages/mcp-core` — Shared MCP tool registry, schemas, bounded projections, frozen OpenAI read-only handlers, and full-stack Custom Remote MCP catalog/server (52 cloud tools across 9 read + 5 opt-in write scopes, used by both `apps/mcp` and `apps/api` without cross-app imports).

### Shared Clients & Developer Tooling

- `packages/node-http` — Pinned Undici HTTP/1 & HTTP/2 client shared across CLI and MCP.
- `packages/agent-setup` — Safe symlink-checked file I/O and `.agents/skills/debugbundle/` scaffold generation.
- `packages/project-discovery` & `packages/project-adoption` — Local repo stack discovery and project consolidation/adoption helpers.
- Typed API clients shared by CLI, MCP, and Web: `agent-read-client`, `alert-client`, `billing-client`, `github-client`, `improvement-review-client`, `organization-client`, `project-management-client`, `referral-client`, `report-client`, `retrieval-client`, `slack-client`, `token-management`, `webhook-client`, `weekly-report-client`.

## 4. Key Architectural Flows

### Ingestion → Worker → Bundle Flow

1. SDK or CLI posts batches to `apps/api` (`POST /v1/events`) authenticated by a write-only project token.
2. API optionally decompresses bounded `Content-Encoding: gzip` bodies, validates with `shared-types`, applies single-pass `redaction`, evaluates explicit `capture_rules` followed by built-in Noise Shield (`ingestion-noise-shield.ts`) using a bounded 15s LRU read cache (`ingestion-read-cache.ts`), writes raw debug and analytics batches to S3 in bounded parallel (`ingestion-persistence.ts`), commits admitted quota holds and batch-enqueues directly into Postgres `worker_jobs` in single batched transactions with a non-blocking Redis wakeup signal, and returns `202`.
3. `apps/worker` claims Postgres `worker_jobs` (plus throttled legacy Redis fallback), prefetches S3 raw objects outside DB transactions, runs `event-normalizer`, indexes contextual events in `incident_context_events`, enforces capture-rule and Noise Shield rolling-window thresholds, groups incidents (with `v5` aliases, stale-client regression guard, and deploy-only handling), triggers `bundle-engine` + embedded `repro-engine` v2 + `request-security`, writes artifacts to S3, and enqueues delivery jobs in an independent lane.
4. `scripts/build-runtime.mjs` compiles `apps/api`, `apps/worker`, `scripts/migrate-storage.ts`, `report-pdf-child.ts`, and `alert-outbound-guard.ts` into `dist/runtime/*.mjs` for lean multi-stage Docker runtime images.

### Official OpenAI MCP Flow

- **Official OpenAI Plugin (`https://mcp.debugbundle.com/mcp`):** Hosted OAuth 2.1/OIDC (`apps/api/src/openai-oauth-http.ts`, backed by `oidc-provider` + Postgres adapter + Redis `jti`/rate coordination) issues audience-bound tokens exclusively for OpenAI's CIMD client (`private_key_jwt`) on `https://mcp.debugbundle.com`. `apps/api/src/openai-mcp-http.ts` hosts the canonical Streamable HTTP endpoint using shared handlers in `packages/mcp-core` (**never imports `apps/mcp` into `apps/api`**), enforcing the frozen read-only catalog and strict field allowlists (`contracts/openai-plugin-v1-data-map.md`). Project tokens are rejected on `/mcp`; OpenAI OAuth tokens are rejected on ordinary API routes.

### Custom Remote MCP Flow

- **Unified & Custom Remote MCP (`https://mcp.debugbundle.com/mcp`, alias `/custom`, `CUSTOM_MCP_ENABLED`):** When `CUSTOM_MCP_ENABLED=true` (and `UNIFIED_MCP_AUTH_ENABLED` is not `"false"`), `https://api.debugbundle.com/oauth/*` multiplexes by `client_id` / token prefix (OpenAI CIMD → `oidc-provider`; DCR/manual `dbundle_oc_*` clients → `apps/api/src/custom-oauth-http.ts` + `custom_oauth_*` tables in `packages/storage`) and `POST https://mcp.debugbundle.com/mcp` dispatches by Bearer token prefix (OpenAI JWT → OpenAI verifier; `dbundle_oauth_*` / scoped `dbundle_mem_*` / single-project `dbundle_agent_*` → `apps/api/src/custom-mcp-http.ts` + modular `custom-mcp-read-operations.ts` / `custom-mcp-write-*.ts`). Custom Remote MCP supports 9 read scopes (39 read tools, default on consent) plus 5 opt-in write scopes (13 consolidated management tools, 52 total), enforcing live role/policy checks, `SEC-27` SSRF guardrails, `SEC-24` audit logs, and live `custom_oauth` `ProjectJobInitiator` verification in workers. The `/custom` and `/custom-oauth/*` paths remain live as backwards-compatible aliases. Managed in the dashboard via `/mcp` (`apps/web/src/pages/mcp-page.tsx`) and `apps/api/src/routes/custom-mcp-management.ts`.

### Local Development & Preview Tooling

- `docker-compose.yml` runs local Postgres, Redis, LocalStack S3, API, Worker, and opt-in `public-preview` / `referral-review` profiles.
- `scripts/dev-mock/` provides an isolated loopback-only Vite simulator (`make dev-mock`) with synthetic in-memory data and no live provider or database side effects.
- `scripts/public-site-artifacts.ts` generates OpenAPI, MCP tool schemas, pricing catalog, and `llms.txt` from core source for the private `site` build without requiring site access in core CI.
