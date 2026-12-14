# Self-Host Topology Notes

This directory defines the self-host deployment baseline for DebugBundle.

## Goal

Self-host and local Docker setups must stay close to the hosted production model so the product remains lean to reason about and maintain.

That means local development and self-host should preserve these boundaries even when everything runs on a single machine:

- web SPA as its own service
- API as its own service
- worker as its own service
- PostgreSQL as its own stateful service
- Redis as its own stateful service
- S3-compatible object storage as its own service

The public marketing/docs/blog site is separate from this core self-host topology. Under the current plan it will be a static-exported Next.js + Fumadocs artifact that can be served from object storage + CDN or any equivalent static host, without changing the product-service boundaries below.

## Auth Parity

Local/self-host auth behavior must match hosted behavior:

- SPA uses first-party cookie-backed sessions
- CLI and MCP use access-token auth through the API
- SDK ingestion uses project tokens only

Local convenience must not introduce a different auth model than hosted deployment.

## Quick Start

1. Copy the checked-in defaults and set the required probe-trigger secret:

   ```sh
   cp .env.example .env
   ```

2. Start the self-host stack:

   ```sh
   docker compose up -d
   ```

3. Wait for the stack to become healthy:

   ```sh
   docker compose ps
   ```

4. Run the shipped smoke flow to prove member bootstrap, project-token ingestion, worker processing, browser analytics rollups, retained journeys, and both bundle families:

   ```sh
   make selfhost-smoke
   ```

The compose file now brings up the full authenticated product surface:

- `workspace-init` installs the monorepo workspace once inside the repo checkout
- `db-bootstrap --if-empty` initializes only a clean empty schema and skips installed schemas without seeding their ledger; `db-migrate` applies ordered forward migrations, and `api` starts only after both services complete
- `worker` starts only after the API is healthy, so it sees a migrated database
- `localstack` bootstraps the raw-event bucket automatically via `localstack-init/01-create-bucket.sh`
- `web` serves the built SPA on the configured host port

This keeps self-host close to the hosted production shape while still allowing operators to deploy from a checked-out repo artifact.

## Self-Host Mode

Set `SELFHOST_MODE=true` on API and Worker services to bypass all billing/quota enforcement:

```env
SELFHOST_MODE=true
DEBUGBUNDLE_PROBE_TRIGGER_SECRET=replace-with-a-long-random-secret
ANALYTICS_HASH_SECRET=replace-with-a-long-random-secret
```

When enabled:

- All tier-gated features are unlocked (remote probes, GitHub automation, member invites, etc.)
- Ingestion rate limits and monthly quota checks are skipped
- Projects remain unlimited
- Auth and security remain fully enforced — only billing gates are bypassed
- Billing/upgrade UI in the web dashboard can be hidden (the API will not enforce plan limits regardless)

This env var is the only mechanism for self-host mode. It is not stored in the database and cannot be toggled by API calls.

`DEBUGBUNDLE_PROBE_TRIGGER_SECRET` is required on the API service. The API now refuses to start without it so probe-trigger signing cannot silently fall back to an in-repo default.

`ANALYTICS_HASH_SECRET` is required on API and Worker services. It signs deletion-safe account analytics identifiers; keep it stable across restarts and backups, and rotate only with a deliberate migration plan.

## Runtime Configuration

The checked-in `.env.example` includes the baseline configuration needed to boot the stack:

- `APP_BASE_URL`, `API_PORT`, and `WEB_PORT` define the browser and API entrypoints
- `POSTGRES_*`, `REDIS_PORT`, `LOCALSTACK_PORT`, `S3_REGION`, and `S3_BUCKET` define the stateful services
- `DEBUGBUNDLE_PROBE_TRIGGER_SECRET` is mandatory
- `ANALYTICS_HASH_SECRET` is mandatory
- `ANALYTICS_OPPORTUNITY_EVALUATION_INTERVAL_MS` controls the bounded aggregate-only opportunity scan; it defaults to six hours
- `AUTH_COOKIE_SECURE=false` is the local default; set it to `true` behind HTTPS
- GitHub OAuth, GitHub App, and GitHub Marketplace webhook variables remain optional until those features are enabled

Default local endpoints after `docker compose up -d`:

- Web SPA: `http://localhost:5291`
- API: `http://localhost:3004`
- Postgres: `localhost:5434`
- Redis: `localhost:6380`
- LocalStack S3: `http://localhost:4567`

## AnalyticsBundle Operations

AnalyticsBundle is disabled per project until an owner or admin enables it through the authenticated API, CLI, MCP, or web settings surface. Self-host mode removes tier and allowance enforcement, but it does not bypass consent, privacy, validation, redaction, or retention controls.

Analytics data uses three independent project settings:

| Setting                      | Range        | What expires                                                                          |
| ---------------------------- | ------------ | ------------------------------------------------------------------------------------- |
| `raw_retention_days`         | 1-30 days    | Short-lived raw analytics input objects and ingestion-ledger entries.                 |
| `sample_retention_days`      | 1-365 days   | Retained redacted representative journey samples and their object-storage artifacts.  |
| `aggregate_retention_months` | 1-120 months | Aggregate rollups, completed/failed AnalyticsBundle generations, and their artifacts. |

The worker cleanup lane deletes expired objects and metadata automatically. Aggregate metrics remain the normal query model; no analytics raw-event search surface exists. Generated journey timelines contain only redacted safe fields, and incident-impact replay remains restricted to correlation-backed retained samples.

`ANALYTICS_OPPORTUNITY_EVALUATION_INTERVAL_MS` controls the additional idle, aggregate-only opportunity scan. It is six hours by default, uses a distributed lease and cursor-bounded batches, and never scans raw analytics objects. Event-triggered aggregation remains the low-latency evaluation path.

For an existing installation, deploy the current `db-migrate` service before API or Worker containers that use AnalyticsBundle tables. Do not run `db-bootstrap` as an upgrade mechanism: it is only for empty databases. Preserve `ANALYTICS_HASH_SECRET` across deploys because it protects deletion-safe account analytics identifiers and their deduplication continuity; it is not the incident-impact correlation hash.

## Health Checks

Every long-running service has a health check:

- PostgreSQL uses `pg_isready`
- Redis uses `redis-cli ping`
- LocalStack verifies the configured raw-event bucket exists
- API checks `GET /ready`, which now re-validates database schema, Redis connectivity, and the configured S3 bucket before reporting ready
- Worker checks its internal `GET /ready` endpoint, which re-validates required worker tables, Redis connectivity, and the configured S3 bucket before reporting ready
- Web checks the served SPA root

Because the API waits on Postgres, Redis, LocalStack, and the workspace install step, `docker compose ps` is enough to confirm that the bootstrap sequence completed.

## Startup Validation

Both application runtimes now fail fast during startup if a required self-host dependency is not actually usable:

- the API validates required database tables, Redis reachability, and S3 bucket access before binding its port
- the worker validates required worker tables, Redis reachability, and S3 bucket access before entering the job loop
- readiness endpoints keep checking those dependencies after startup, so Compose health reflects real dependency loss instead of only a live process

Typical failure reasons now surface explicitly in container logs, for example:

- `db_schema_missing_tables: ...`
- `api_redis_unreachable: ...`
- `api_s3_bucket_unreachable: ...`
- `worker_redis_not_ready`
- `worker_s3_bucket_unreachable: ...`

## Smoke Verification

`make selfhost-smoke` boots the full self-host stack in an isolated Compose project, waits for API and web readiness, then runs the checked-in smoke runner at `scripts/selfhost-smoke.ts`.

That smoke flow proves the core hosted-parity path end to end:

- dev-only GitHub bootstrap to a write-once access token inside the isolated smoke environment
- project creation and project-token minting through the access-token-authenticated management API
- `POST /v1/events` ingestion with the minted project token
- worker-owned incident creation and bundle generation
- access-token-authenticated incident and bundle retrieval
- three realistic browser analytics sessions spanning desktop/mobile, browser, OS, language, route, action, funnel, conversion, and journey-marker signals
- asynchronous analytics rollups, device breakdowns, funnel visibility, and retained representative journey metadata
- on-demand `analytics_bundle.v1` generation and retrieval

Use it after changing self-host compose config, auth wiring, ingestion, analytics storage/processing, worker startup behavior, or object-store/bootstrap behavior. The GitHub mock provider is enabled only for this isolated acceptance target; normal self-host deployments keep it disabled unless explicitly configured.

## Updating

Update the checked-out repo, then recreate the application services:

```sh
git pull
docker compose up -d --force-recreate workspace-init db-bootstrap db-migrate api worker web
```

No manual schema command is required on clean startup. The one-shot `db-bootstrap` service runs `db:bootstrap --if-empty`: it initializes an empty public schema and leaves every populated schema and its migration ledger unchanged. The one-shot `db-migrate` service then applies ordered forward migrations before runtime services consume the schema. Direct `db:bootstrap` remains strict and rejects an incomplete schema; it is never an upgrade command. API and worker readiness fail closed until their required migrations are recorded. Startup errors preserve existing volumes; investigate the failed service before retrying. Destructive schema cleanup should be shipped in a later deploy after additive migrations and compatible application code are already live.

## GitHub App Setup (Optional)

GitHub automation is optional. If you want DebugBundle to dispatch `repository_dispatch` events to your repositories on new incidents, you need to create a custom GitHub App under your own GitHub organization.

### 1. Create a GitHub App

Go to **Settings → Developer settings → GitHub Apps → New GitHub App** in your GitHub organization (or personal account).

Configure the app with these settings:

| Field              | Value                                                       |
| ------------------ | ----------------------------------------------------------- |
| **App name**       | Any name (e.g. `DebugBundle Self-Host`)                     |
| **Homepage URL**   | Your DebugBundle web app URL                                |
| **Callback URL**   | `https://<your-api-host>/v1/github/app/callback`            |
| **Webhook URL**    | `https://<your-api-host>/v1/github/app/webhook`             |
| **Webhook secret** | A random secret (save this for `GITHUB_APP_WEBHOOK_SECRET`) |

### 2. Set Permissions

Under **Permissions & events**, set:

| Permission                | Access    |
| ------------------------- | --------- |
| **Repository → Contents** | Read-only |
| **Repository → Metadata** | Read-only |

No other permissions are required. DebugBundle only reads repository metadata and sends `repository_dispatch` events.

### 3. Generate a Private Key

After creating the app, go to the app settings page and click **Generate a private key**. Download the `.pem` file.

### 4. Note the App ID and Client Credentials

From your GitHub App's settings page, record:

- **App ID** (shown at the top)
- **Client ID** (under "About" → "Client ID")
- **Client secret** (generate one under "Client secrets")

### 5. Set Environment Variables

Add the following to your API and worker service environments:

```env
GITHUB_APP_ID=<your-app-id>
GITHUB_APP_PRIVATE_KEY=<contents-of-the-pem-file>
GITHUB_APP_WEBHOOK_SECRET=<the-webhook-secret-you-chose>
GITHUB_APP_CLIENT_ID=<your-client-id>
GITHUB_APP_CLIENT_SECRET=<your-client-secret>
GITHUB_MARKETPLACE_WEBHOOK_SECRET=<your-github-marketplace-listing-webhook-secret>
```

For `GITHUB_APP_PRIVATE_KEY`, paste the full PEM contents including `-----BEGIN RSA PRIVATE KEY-----` and `-----END RSA PRIVATE KEY-----` lines. In Docker, use a multi-line environment variable or mount the key file and reference it.

`GITHUB_MARKETPLACE_WEBHOOK_SECRET` is only needed when publishing the app through GitHub Marketplace. It signs the separate Marketplace listing webhook at `/v1/github/marketplace/webhook`; do not reuse `GITHUB_APP_WEBHOOK_SECRET`.

### 6. Install the App

Visit `https://github.com/apps/<your-app-slug>/installations/new` and install it on the organization/account whose repositories you want to connect.

### 7. Verify

After installation, the GitHub automation panel in Project Settings should show the connected installation. You can then assign repositories and configure dispatch rules.

### Network Requirements

- Your API must be reachable by GitHub for the installation callback (`/v1/github/app/callback`) and webhook delivery (`/v1/github/app/webhook`). This requires a public URL or a tunnel/proxy.
- The worker must be able to reach `https://api.github.com` to acquire installation tokens and send `repository_dispatch` events.

## Availability worker connectivity

To enable automatic verification on a self-hosted worker, set `AVAILABILITY_EGRESS_REFERENCE_URLS` to two comma-separated public HTTPS URLs on independently operated networks reachable from that worker. An empty value disables verification. Hosted production defaults to `https://dns.google/` and `https://cloudflare-dns.com/`.

After a scheduled check encounters a DNS, connection or timeout error, the worker sends a HEAD request to each reference using a fresh connection. The requests carry no customer identifiers. Any HTTP status confirms reachability. When both fail to connect, the raw check result records `monitor_network_unverified` and the worker logs `availability_check_monitor_internal_error`. The last verified health, alert thresholds and uptime stay intact. Concurrent failures share a round with a three-second deadline, at most once per second per worker. Use the existing operator maintenance window for planned downtime.

Healthy checks and HTTP responses use no reference requests. Other checks in the claimed batch continue while the references are pending. A slow reference round can still delay the next batch.

## Alert, availability and object-cleanup upgrade

Apply the forward migrations before starting the candidate API and worker. The
self-host template starts environment-filter writes, availability severity writes
and durable namespace cleanup disabled. After verifying both the active and
rollback runtimes, set the relevant flags in the self-host environment. Enable
object cleanup for both services after verifying bucket versioning and access.
[Alert environment rollout](../../spec/notification-preferences.md) · [Object cleanup](../../spec/object-namespace-cleanup.md)

## Evidence candidate migration (unreleased)

Before activating the evidence candidate, apply
`202610260001_add_typed_evidence_context` with the ordered `db-migrate` service.
It adds the scoped reference index, evidence-only first-receipt/payload-hash
claims and nullable diagnostic capture-policy override. API/worker readiness
requires its checksum and tables; bootstrap remains for empty schemas only.
Rejected future diagnostic submissions keep their original receipt, and raw
context cleanup retains retry references until object deletion succeeds.
Ordinary ingestion adds no receipt database call. No backfill or destructive
schema step is required.

Activate producers only after every acceptor, worker, relay and reader in their
path is qualified. Capability pins assert that complete path. Keep additive
schema on rollback; qualify the exact rollback runtime against the migrated
ledger before release. Database compatibility does not imply that the predecessor
can process new diagnostic events: keep accepting readers/workers until new
emission is disabled and their queued work has drained. Candidate publication, deployment and consumer adoption remain
separate release actions.

For local operator qualification with the private cloud companion available,
`make evidence-runtime-prepare evidence-runtime-build evidence-runtime-check`
stages the candidate and the designated core1.19.3 predecessor, builds local
images with the companion's runtime Dockerfile, and checks actual API/worker
startup and config before/after migration and rollback. Preparation refuses to
overwrite an existing context; select a fresh `EVIDENCE_RUNTIME_DIR` under
`.tmp/evidence-release/` for changed sources. The check uses its own internal
Docker network and synthetic Postgres/Redis/S3, publishes no ports or images,
and removes only its labelled fixtures. Context/image/fixture hashes and
readiness/data-preservation receipts stay in that directory. It does not replace
qualification of the exact release images on the target hosted architecture.

## Durable worker upgrade

The durable worker release requires forward migration `202609130001_add_durable_worker_jobs`. Use the normal `db-migrate` dependency before starting the new worker; do not bootstrap an existing database. Pending work moves from Redis into Postgres when the worker adopts it. Internal worker `/ready` reports `worker_job_protocol: postgres-v1` and `processing_enabled: true` during normal processing. Self-host startup leaves `WORKER_START_PAUSED` at its compatible default `0`.

Keep a compatible `postgres-v1` worker after upgrade, including during an API rollback: Redis-only workers cannot consume existing Postgres jobs. Start with one incident worker; adding replicas requires separate artifact-publication and capacity validation. Inspect/retry scoped failed jobs with the internal `make worker-jobs` workflow in [the worker durability specification](../../spec/worker-durability.md). Preserve database and Redis persistence/backup settings; worker adoption does not make the preceding S3/Redis ingestion handoff atomic.

### Browser recovery and alert noise controls (core 1.12.0)

Apply `db-migrate` before the new API and worker start. Migration `202609220001_add_browser_recovery_context` adds an expiring correlation-reference index and nullable alert coalescing keys. It is additive and compatible with the previous runtime; do not drop these additions on rollback. Runtime readiness rejects a missing migration. The existing Compose migration dependency handles clean installs and upgrades; `db-bootstrap` is not an upgrade command.

## Public status page upgrade and hosting

Apply `corepack pnpm db:migrate` to the existing database before starting code that uses public status pages. Migration `202610080001_add_public_status_pages` only adds publication tables/indexes; it publishes nothing and preserves all existing checks and results. Never run bootstrap as an upgrade. Compose's migration service precedes API/worker startup and readiness requires the checksummed ledger plus the new API tables. Rollback to old application code can retain these additive tables safely.

No new environment configuration is required: share URLs default to `APP_BASE_URL/status/<public-id>`. The existing SPA serves public routes without authentication; all other routes retain normal access.

For a dedicated root host, set API `PUBLIC_STATUS_PAGE_BASE_URL=https://status.example.com` and rebuild the SPA with `VITE_PUBLIC_STATUS_PAGE_BASE_URL=https://status.example.com`. Serve the same frontend assets and SPA fallback on that host, and provision its DNS/TLS before publishing those URLs. The API grants this origin only anonymous public GET CORS. Do not add it to credentialed application origins or proxy private authenticated routes there. Paths other than a public identifier show unavailable without fetching a session. Public responses must retain `Cache-Control: no-store`; do not add CDN caching that delays unpublishing. Public rate limiting uses the existing Redis limiter independently of member management buckets.

Owners manage title, explicitly included projects/checks and publication state through the Health tab or `debugbundle health status get|save|options|preview`. Public URLs are deliberately public locators, not credentials. Warn owners to review project/check names before publishing. No subscriptions, separate history page or anonymous check execution is included.

Public throttling defaults to the socket peer IP. Set `PUBLIC_STATUS_TRUST_PROXY=true` only when the API cannot be reached directly and a trusted proxy appends the real client IP to X-Forwarded-For. This avoids sharing one throttle across all visitors behind the proxy; only the last valid hop is used, and other authentication flows are unchanged. Keep the default false on direct/public API bindings.

## Updating Application Security

Run the normal `db-migrate` service before starting the updated API or worker. Forward migration [`202612130001_add_application_security`](../../contracts/security-events.md#storage-and-operations) adds security sources, server receipts, short-lived automatic request observations, pattern-grouped security findings, unified alert deliveries, 12-month numeric report trend facts (`report_security_facts`), and the `alert_delivery_usage.security` allowance marker. API and worker startup verify the completed migration ledger and schema checks before accepting traffic. Leave the additive schema in place on rollback.

After upgrading, open **Project → Security** on any canonical project. Existing eligible server request reports are monitored automatically without additional SDK configuration. Qualifying medium, high, and critical security findings automatically use your existing enabled project alert rules (Email, Slack, Discord, or Webhook); add a `security_finding` rule if you also want low-severity 404 probe alerts. Ensure `APP_BASE_URL` and your email/Slack/webhook worker environment variables are configured if you rely on outbound alert delivery.

## Updating notification preferences and daily email

Run `corepack pnpm db:migrate` before activating the API and worker containing
notification preferences. Migration `202610180001_add_notification_preferences`
adds four tables and their indexes: preferences, daily batches, incident references
and minimal allowance usage. API/worker readiness requires the migration's checksum
and required tables. Existing projects and alert defaults are preserved; there is
no backfill or destructive schema step. Bootstrap remains for empty schemas only.

The daily-email lane runs inside the worker and uses the existing configured email
transport; no external scheduler is required. Queue metadata expires after 30 days,
while project-scoped allowance identities survive cleanup so usage cannot reset.
Deleting the project/account removes those usage records. Check readiness and a
controlled email delivery after activation, including the saved local time zone.

Rollback may retain the additive tables, but older application code will resume its
previous alert behavior and will not enforce these new preferences. Keep this in
mind when validating a rollback; saved preferences become effective again only
when a compatible API/worker is active.

### Smart Products candidate

Run the ordered `db-migrate` dependency before starting API/worker code requiring
`202611100001_add_report_identity_snapshots`,
`202611100002_add_factual_report_products` and
`202611100003_add_weekly_improvement_reviews`. Startup/readiness fails closed when
the ledger or required shape/guards is missing. Do not use bootstrap to upgrade
an installed schema. These are additive changes; no destructive cleanup deploy.

Existing report switches/budget remain independent. Optional weekly reviews use
`SMART_IMPROVEMENTS_ENABLED=false` by default. New AI additionally requires
`SMART_IMPROVEMENTS_AI_ENABLED`, dedicated `SMART_IMPROVEMENTS_AI_API_KEY`, and
`SMART_IMPROVEMENTS_AI_QUALIFIED_PROFILE=weekly-review-guidance` after separately
authorised provider qualification. No qualified result ships with this candidate.
Missing AI configuration produces factual evidence without provider requests;
maintenance/archive/privacy checks continue with generation disabled. The review
pool is independent of reports (bounded self-host profile: 50 attempts / USD 1.50
per anchored month, maximum USD 0.025 per attempt). Owner scope and consent still
apply. See [Smart Report facts](../../contracts/smart-report-facts.md) and [weekly review planning](../../contracts/improvement-review-planning.md) for lifecycle and limits.

Weekly review planning adds only a bounded `review_context` snapshot through
`202611110001_add_improvement_review_planning`. Migrate before API/worker startup.
The saved export remains compatible; `/plan` provides richer checks. No additional
enablement flags or staged rollout are required. Qualify the changed prompt before
setting the existing `SMART_IMPROVEMENTS_AI_QUALIFIED_PROFILE` to
`weekly-review-guidance`. Consent, schedule and the independent budget are unchanged.
See [the planning contract](../../contracts/improvement-review-planning.md).
