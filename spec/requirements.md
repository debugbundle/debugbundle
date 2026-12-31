# Requirements — DebugBundle

Version: v1
Last updated: 2026-11-01

---

## 1. Functional Requirements

**FR-SEC-01** extends FR-ING-06 and the capture policy. Preview 401, 403 and 429 route eligibility, rule precedence and incident coverage without mutating capture. Keep authenticated backend decisions in a strictly separate, opt-in ingestion and review path. The [v1 contract](../contracts/security-events.md) defines supported decisions, clock, isolation, credential scope, retention and SDK capabilities.

**FR-SEC-02** requires one durable receipt per source and decision, bounded receipt windows and a pattern-grouped private finding record (`open`, `resolved`, `snoozed`, `expected`) for repeated or widespread failed sign-ins, repeated privileged denials and verified presentation of revoked credentials. Preserve attribution across source secret rotation. Keep general incident counts, public status shares, exports, bundles and GitHub dispatch separate while routing qualifying security findings through existing project alert rules, Reports, Smart Reports and Smart Improvements.

**FR-SEC-03** provides quiet automatic request monitoring for server SDKs after admission and deduplication (excluding browser and mobile client SDKs). Reuse existing capture and noise controls. Distinguish reported HTTP symptoms from server decisions, never attribute actors or infer compromise. No new SDK call, route watch, identity collection or incident side effect is required. Bound scope creation, retention and work. Show eligibility by response status under the resolved server policy, including path exceptions and unknown coverage. Provide a single Active/Paused source control for verified project owners and administrators without separate per-source notification checkboxes.

**FR-SEC-04** supports reference-free framework decisions through the same authenticated server channel, including identity-free server SDK initialization when only framework or anonymous decisions are sent. Accept only the four enumerated actions. Count each independently without guessing an account. Allow verified framework event bindings to register once and fail safely. Never expose decisions to ordinary transports or invoke an account lookup.

**FR-SEC-05** gives canonical project members the same private investigation through Project → Security, `/projects/{id}/security/{findingId}`, the API, CLI and ordinary developer MCP (`owner`/`admin`/`member`/`viewer` read; `owner`/`admin`/`member` triage; verified `owner`/`admin` source administration, with interactive browser session required for secret creation and rotation). Show the open finding count on Overview. Route `medium`+ findings automatically through existing enabled project alert rules (Email with short/daily digest batching, Slack, Discord, HMAC-signed Webhook) with an opt-in `security_finding` rule condition for `low` probes, cross-rule destination deduplication, and a protective 20% (minimum 5) security share sub-cap of monthly alert deliveries; keep Improvement Opportunities outside alert delivery. Preserve the first observed qualifying window for each reason, including the preceding category comparison when used. Keep the latest matching counts distinct from the first and label present-day source controls and HTTP policy separately. Explain evidence limits, nearby activity and safe next checks. Unknown history must remain unknown. Reads never create a bundle, change a finding or trigger an alert. Include numeric security trends and open findings automatically in Reports (`v3`, HTML, PDF, email) and Smart Reports (omitted when quiet; preserving `v1`, `v2` and frozen OpenAI `v1`), and deterministic preventative security recommendations in Smart Improvements `/plan` (preserving `/bundle`).

**NFR-SEC-OBS-01** requires server-only credentials, local reference derivation, redaction of `dbundle_sec_*` tokens and `referenceKey`/`reference_key` across core and native SDKs, verified project administration for source credential management, live authorization checks at send, single Active/Paused source fencing and bounded retries. Do not retain raw identities, request bodies or authentication material.

**FR-DEV-01:** Local tier testing must support Free, Solo, Team and Business through
an operator command against this checkout's local Compose database only. Inspect
by default; require an exact organisation when ambiguous. Refuse remote Docker
contexts, foreign checkouts, linked Stripe identities, trials and pending billing
operations. Test base tiers without provider calls, usage resets or automatic
report-schedule resumption. Explicit administrative entitlements take precedence
over an operator's initial automatic Team default, including an explicit Free tier.

### Bundle evidence quality

The tracked [evidence specification](bundle-evidence-quality.md) defines the
following additional requirements. Activation is gated by receiver/relay support
and whole-family qualification. The maintained SDKs are now published and core
1.20.0 is deployed; release evidence
records exact versions, qualification and deferred ClawHub/OpenClaw acceptance.

| ID         | Requirement                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| FR-EVID-01 | Optional, versioned, bounded structured exception graphs; retain legacy outer errors and UTF-8/privacy limits.                       |
| FR-EVID-02 | Deterministic runtime-aware stack interpretation with honest origins and unchanged fingerprint/rule inputs.                          |
| FR-EVID-03 | Safe native cause/aggregate/suppressed evidence, accurate fatal locations and isolated backend operation context.                    |
| FR-EVID-04 | Browser-selected resource identity and bounded passive timing/status/CSP observations.                                               |
| FR-EVID-05 | Opt-in independently delivered typed recovery/resource context with explicit scopes, truthful outcomes and existing policy/metering. |
| FR-EVID-06 | Fail-closed complete-path capability discovery/pinning and compatible downgrade before new emission.                                 |
| FR-EVID-07 | Additive migrated reference index, scoped hashes/expiry and transactional idempotent context rebuilds.                               |
| FR-EVID-08 | Deterministic primary/source provenance and equivalent permitted reader facts with restricted projection privacy.                    |
| FR-EVID-09 | Accurate probe guidance and all maintained SDK/relay/bridge qualification without hidden applicable gaps.                            |

### 1.1 SDK Capture

> **Repo note:** Node.js and Browser SDK packages (`@debugbundle/sdk-node`, `@debugbundle/sdk-browser`) live in the JS SDK monorepo: `github.com/debugbundle/debugbundle-js`. The maintained source for `@debugbundle/shared-types` and `@debugbundle/redaction` lives in this core repository's `packages/`; the SDK repo consumes their published packages.

**FR-SDK-01:** Provide a Node.js backend SDK (`@debugbundle/sdk-node`) supporting Express, Fastify, and Next.js API routes.

**FR-SDK-02:** Provide a browser SDK (`@debugbundle/sdk-browser`) supporting vanilla browser apps and remaining compatible with popular frontend frameworks and routing models, including React, Next.js client-side, Vue, Angular, Svelte, and SPA route change capture.

**FR-SDK-14:** Provide a Python backend SDK (`debugbundle-python`) supporting Django, Flask, and FastAPI.

**FR-SDK-15:** Provide a PHP backend SDK (`debugbundle/sdk-php`) supporting Laravel (middleware) and Symfony (event subscriber).

**FR-SDK-03:** Backend SDK must capture: unhandled exceptions, explicitly captured exceptions, request metadata (method, path, route template, headers sanitized, body sanitized/truncated), response status/duration, correlation/trace/request IDs, structured logs, service identity, deploy/version metadata.

PHP exception capture must satisfy the canonical envelope even when the throwable has no message or request context is absent: use the throwable class for an empty message before hooks/suppression and encode empty request maps as JSON objects. Preserve nonempty messages and stack evidence through mandatory redaction.

Rust expansion inherits this backend baseline through the universal SDK contract
and [Rust plan](sdks/rust-sdk.md). Borrowed native errors must not invoke arbitrary
formatters/source accessors; explicit safe snapshots supply full evidence, and
panic observation is opt-in with honest abort limitations. Axum/Tower and Actix
must preserve native futures, streams and local non-Send behavior. Both framework
integrations require full browser relays and CLI setup follow-through before
release. Rust's service runtime does not extend the v1 evidence runtime enum.

**FR-SDK-04:** Browser SDK must capture: route changes, clicks, sanitized form submissions, console logs, network request summaries, frontend exceptions, lightweight DOM context near the error. Non-exception captures (route changes, clicks, console logs, network summaries) are breadcrumbs — by default they are held in a local ring buffer and only shipped alongside a `frontend_exception` (see FR-SDK-24).

**FR-SDK-05:** SDKs must emit eight normalized event types: `backend_exception`, `request_event`, `log_event`, `frontend_breadcrumb`, `frontend_exception`, `deploy_metadata`, `error_suppressed` (aggregate), `probe_event` (diagnostic). The first six are signal events; `error_suppressed` is an operational aggregate emitted by duplicate suppression (see FR-SDK-09); `probe_event` is a diagnostic event emitted by activated probes (see FR-PRB-01).

**FR-SDK-06:** SDKs must implement local buffering with batched delivery (browser: ≥10 events or 3s; Node: ≥50 events or 2s).

**FR-SDK-07:** Browser SDK must attempt bounded best-effort delivery on `pagehide` and hidden `visibilitychange`. Credential-free relay mode uses `navigator.sendBeacon()` with `fetch(keepalive)` fallback. Direct ingestion uses authenticated `fetch(keepalive)` because a beacon cannot attach its required project-token header. Lifecycle requests must share a bounded budget below the browser's 64-KiB outstanding-body limit across the instance's debug and analytics lanes; unsent or failed events remain eligible for ordinary delivery while the page survives. Page shutdown cannot guarantee delivery.

**FR-SDK-08:** Node SDK must flush on `SIGINT`, `SIGTERM`, `beforeExit`.

**FR-SDK-09:** SDKs must implement local duplicate suppression: send first 3 identical events normally, suppress duplicates in 30s window, emit aggregate summary events.

**FR-SDK-10:** SDKs must implement loop protection (>10 identical errors in 2s → immediate suppression mode). Recovery: suppression resets after 60 seconds of silence (no matching errors). During sustained suppression, emit a checkpoint aggregate every 30 seconds. All suppression state is in-memory only — resets on process restart.

**FR-SDK-11:** SDKs must auto-detect environment details: language, framework, runtime version, environment name, deployment target.

**FR-SDK-12:** SDK minimal initialization must be short enough for both humans and AI agents to add safely.

**FR-SDK-13:** SDKs must support configurable sampling (0.0–1.0) to control the fraction of events captured. Default: 1.0 (capture all). Sampling applies before network transmission to reduce overhead.

**FR-SDK-13a:** SDKs must support an optional synchronous `beforeSend` init hook where the runtime can safely inspect a fully built, already-sanitized event before buffering. Returning `null` drops the event locally. Hook failures or invalid returned events must not throw into host code and must preserve the SDK-owned, already-sanitized original event. A valid returned event must pass mandatory sanitization and schema validation again before any DebugBundle-owned retention or transmission. Optional evidence exceeding its combined byte budget must be reduced before invalid-return fallback; no size limit may restore pre-hook content. An otherwise valid replacement that still cannot fit is withheld. The hook is for app-owned local policy such as additional redaction or tenant-specific suppression; project capture rules remain the preferred operational noise-control surface. A failure of mandatory sanitization withholds unsafe telemetry without throwing into host code.

**FR-SDK-22:** Browser SDK must inject `X-DebugBundle-Trace-Id` header (UUID v4) into same-origin `fetch`/`XMLHttpRequest` requests and cross-origin first-party requests that match explicit `tracePropagationTargets`. It must not inject trace headers into arbitrary third-party requests by default. Backend SDKs must read this header and attach the trace ID to all events from that request. If header is absent, backend events are ungrouped from frontend — no failure. The browser fetch wrapper must preserve native fetch behavior, including `Request` inputs and all valid `HeadersInit` shapes (`Headers`, header tuple arrays, and header records), so trace injection never drops application headers such as `Authorization`.

**FR-SDK-16:** All backend SDKs must implement the universal SDK interface: `init`, `captureException`, `captureError` (alias), `captureLog`, `captureRequest`, `captureMessage`, `setContext`, `flush`. Method names must follow language-idiomatic conventions (camelCase for Node/PHP, snake_case for Python).

**FR-SDK-17:** All backend SDKs must support vanilla language hooks — hooking into the language’s native error, exception, and logging mechanisms with zero framework dependency:

- **Node.js:** `captureExceptions()` (process uncaughtException), `captureRejections()` (process unhandledRejection), `captureConsole()` (console.error/warn wrapping, opt-in).
- **PHP:** `captureErrors()` (set_error_handler), `captureExceptions()` (set_exception_handler), `captureShutdown()` (register_shutdown_function for fatal errors).
- **Python:** `capture_exceptions()` (sys.excepthook), `capture_logging()` (logging module handler, opt-in), `capture_async()` (asyncio loop exception handler).
- **Browser:** Global error listener (window error event), promise rejection listener (unhandledrejection with bounded `rejection_reason` preservation when the browser exposes a reason), optional console wrapping.

**FR-SDK-18:** Log capture must be in-process via logging library handler/transport plugins — never by reading log files. The DebugBundle handler sits alongside existing handlers (file, stdout). Logs are captured as structured records (level, message, context, timestamp), not raw text.

**FR-SDK-19:** SDKs must support configurable log level filtering via `logLevel` init config (default: `"warning"`). Events below the configured level are silently discarded.

**FR-SDK-19a:** Automatic non-fatal error and logger capture must respect application suppression before SDK capture. PHP error hooks must check the current `error_reporting()` severity mask, including `@`; fatal shutdown and explicit capture APIs remain available. Logger integrations must respect native levels, disabled/silent modes and source processor filters without evaluating suppressed lazy messages, duplicating accepted message evaluation, capturing enabled-query calls, or changing application return values/errors. SDK capture failures and recursive SDK logging must not disrupt application logging. Detaching an adapter must stop capture through already-created logger wrappers.

**FR-SDK-19b:** In the next hardened SDK release, every automatic log adapter and public log capture method must reject records below the effective local level and server capture policy before event construction, message formatting, user hooks, privacy traversal, or SDK-owned retention. An ineligible record cannot be promoted by `beforeSend`. A separate, explicitly enabled and bounded breadcrumb policy may admit INFO context; it does not change the WARNING default. Preserve intentional standalone INFO capture when the effective level and policy admit it. Changing the documented legacy hook order requires an explicit major-version migration and compatibility tests.

**FR-SDK-20:** SDKs must auto-detect installed logging libraries on `init()` and offer to register DebugBundle handlers automatically:

- **Node.js:** Detect pino, winston, bunyan via `require.resolve`.
- **PHP:** Detect Monolog via Composer autoload.
- **Python:** Detect structlog, loguru via import check.

**FR-SDK-21:** Framework integrations must auto-register log capture alongside error/request capture. A single `init()` call (or service provider registration) should be sufficient — zero explicit log configuration required for the default case.

**FR-SDK-23:** Browser SDK must maintain a fixed-size ring buffer for breadcrumbs (clicks, route changes, network summaries, console entries). Default capacity: 10 entries. When the buffer is full, the oldest entry is discarded. The ring buffer is local memory only — never persisted independently.

**FR-SDK-24:** Browser SDK must operate in breadcrumbs-on-error-only mode by default. Breadcrumbs accumulate in the ring buffer continuously but are only flushed to the ingestion API when a `frontend_exception` is captured. Breadcrumbs are shipped as context alongside the error event, not as standalone `frontend_breadcrumb` events. Configurable via `breadcrumbsOnErrorOnly` init option (default: `true`). When set to `false`, breadcrumbs are batched and shipped independently (existing batching rules apply).

**FR-SDK-25:** Browser SDK must support per-event-type capture toggles: `captureNetwork`, `captureClicks`, `captureRouteChanges`, `captureConsole`. Each toggle independently enables/disables its breadcrumb type. Defaults: `captureNetwork: true`, `captureClicks: true`, `captureRouteChanges: true`, `captureConsole: false` (opt-in).

**FR-SDK-26:** Browser SDK must support network request filtering via `networkFilter` init option. Configurable dimensions: URL pattern allow/deny list (string or regex), status code filter (default: only capture 4xx/5xx responses), response time threshold (only capture requests slower than N ms). Requests not matching the filter are silently excluded from the breadcrumb ring buffer.

**FR-SDK-27:** Browser SDK must support session-based sampling via `sessionSampleRate` (0.0–1.0, default: `1.0`). The sampling decision is made once per session (on session start) and applies to the entire session — either the full user journey is captured or nothing is. This is independent of the global `sampleRate` (which applies per-event). Both rates must pass for an event to be captured.

**FR-SDK-28:** Browser SDK must enforce a max events per session cap via `maxEventsPerSession` (default: `100`). After the cap is reached, only `frontend_exception` events are still captured and shipped (breadcrumbs stop accumulating). The cap resets on new session. This prevents runaway browser tabs from consuming ingestion quota.

**FR-SDK-29:** Browser SDK must collect device and browser metadata on `init()` and attach it to all outgoing frontend event payloads as a `device` field. Collected data: raw user agent string (`navigator.userAgent`), parsed browser name/version (prefer `navigator.userAgentData` with `navigator.userAgent` fallback), parsed client OS name/version, device type classification (`desktop`/`mobile`/`tablet`/`unknown`), screen resolution (`screen.width` × `screen.height`), viewport size (`window.innerWidth` × `window.innerHeight`), device pixel ratio (`window.devicePixelRatio`), touch capability (`navigator.maxTouchPoints`), language/locale (`navigator.language`), network connection type (`navigator.connection.effectiveType` when available), and color scheme preference (`prefers-color-scheme` media query). Collection is a one-time snapshot on `init()` — values are not live-updated. Unavailable fields are set to `null`. No fine-grained hardware identifiers (GPU model, serial numbers) are collected. Device context is subject to the same redaction rules as all other captured data. The bundle generation pipeline populates `context.device` from `frontend_exception` device data.

**FR-SDK-30:** Provide a Go backend SDK (published v1 module `github.com/debugbundle/debugbundle-go`, protected v2 candidate `github.com/debugbundle/debugbundle-go/v2`) supporting net/http middleware, Gin middleware, and Echo middleware. A breaking major release must use Go's `/v2` semantic import path while preserving existing v1 installs and tags. Must implement the universal SDK interface with Go-idiomatic naming (`Init`, `CaptureException`, `CaptureError`, `CaptureLog`, `CaptureRequest`, `CaptureMessage`, `SetContext`, `Flush`, `Probe`). Must use `context.Context` for per-request correlation, support panic recovery via `recover()`, keep performance overhead low with minimal allocations, and follow the detailed implementation plan in `go-sdk.md` (archived in `debugbundle-cloud`).

**FR-SDK-31:** Provide a Ruby backend SDK (`debugbundle` on RubyGems) supporting Rails (Railtie + middleware), Rack middleware, and Sidekiq server middleware. Must implement the universal SDK interface with Ruby-idiomatic naming (`init`, `capture_exception`, `capture_error`, `capture_log`, `capture_request`, `capture_message`, `set_context`, `flush`, `probe`). Must support background job context capture alongside web request capture and follow the detailed implementation plan in `ruby-sdk.md` (archived in `debugbundle-cloud`).

**FR-SDK-32:** Mobile SDKs (Kotlin Android, Swift iOS, React Native) must inject `X-DebugBundle-Trace-Id` into configured first-party outgoing HTTP requests using platform-native mechanisms: OkHttp interceptor for Kotlin, `URLSession` delegate or `URLProtocol` subclass for Swift, fetch wrapper for React Native. Trace IDs must correlate mobile client events with backend events captured by backend SDKs. SDKs must not inject DebugBundle trace headers into arbitrary third-party requests by default.

**FR-SDK-33:** Mobile SDKs must support offline event queueing with deferred delivery. Events captured while the device is offline must be persisted to local storage, timestamped at capture time, and delivered with retry and backoff when connectivity resumes. Offline-captured events must correlate correctly with backend events via shared trace IDs where applicable.

**FR-SDK-34:** Mobile SDKs must collect extended device context on `init()` and attach it to all outgoing event payloads. Collected data must include: app version, build number, release channel, OS name/version, device model, device manufacturer, screen resolution, locale, timezone, network connection type, battery level (where available), and available storage (where available). Collection extends the browser SDK's `device` schema with mobile-specific fields rather than introducing new event types.

**FR-SDK-35:** Wave 2 backend SDKs (Java, C#, Kotlin server, Rust) must implement the universal SDK interface with language-idiomatic naming conventions and at minimum one first-class framework integration each: Spring Boot (Java), ASP.NET Core (C#), Ktor (Kotlin server), Axum + Actix Web (Rust). Java exception runtime facts must use the canonical `{ rss, heap_total, heap_used, external, peak }` memory object, keep JVM-only facts under `framework_extras`, and pass the shared strict event envelope contract before release. See `spec/sdk-language-targets.md` for per-language guidance and `contracts/sdk-interface.md` for the full interface contract.

**FR-SDK-36:** Provide a Kotlin Android SDK (`com.debugbundle:debugbundle-android`) supporting Android application/activity/process lifecycle capture, Jetpack Navigation and Navigation Compose breadcrumbs, OkHttp trace injection, offline queueing, WorkManager deferred delivery, Timber log capture, mobile device context, capture policy, probes, and the universal SDK interface with Kotlin-idiomatic naming. The SDK must follow the detailed implementation plan in `kotlin-sdk.md` (archived in `debugbundle-cloud`).

**FR-SDK-37:** Provide a Swift iOS SDK (`DebugBundle` via Swift Package Manager) supporting UIKit and SwiftUI lifecycle capture, navigation breadcrumbs, URLSession trace injection, offline queueing, SwiftLog capture, mobile device context, capture policy, probes, and the universal SDK interface with Swift-idiomatic naming. The SDK must follow the detailed implementation plan in `swift-sdk.md` (archived in `debugbundle-cloud`).

**FR-SDK-38:** Provide a React Native SDK (`@debugbundle/sdk-react-native`) targeting iOS and Android with a TypeScript/JavaScript API, Turbo Native Module plus legacy bridge compatibility where needed, React error-boundary capture, React Navigation breadcrumbs, fetch/XMLHttpRequest trace injection, native offline queueing, mobile device context, capture policy, probes, and the universal SDK interface with camelCase naming. The SDK must reuse the native Android and Swift SDK foundations where practical and follow the detailed implementation plan in `react-native-sdk.md` (archived in `debugbundle-cloud`).

### 1.1a Probes (Always-On Diagnostic Context + Remote Investigation)

**FR-PRB-01:** All SDKs must expose a `probe(label, data)` method. In always-on mode (default, all tiers), the call serializes, redacts, and stores the data in a per-label ring buffer in SDK memory. When an error occurs (`backend_exception`, `frontend_exception`), all probe ring buffers are flushed alongside the error event to ingestion. When a remote activation matches the label (paid tiers only), the data is also emitted as a `probe_event` immediately (standard batching). Ring buffer defaults: max 50 labels, max 10 entries per label. New labels beyond `maxProbeLabels` are silently dropped. Oldest entries discarded when buffer is full.

**FR-PRB-02:** Backend SDKs must support a lazy variant: `probe(label, () => data)`. In always-on mode, the callback IS invoked (data is needed for the ring buffer). Backend SDKs must also support a `heavy` option: `probe(label, () => data, { heavy: true })`. Heavy probes are dormant in always-on mode (zero cost) and only fire when remotely activated (paid tiers). Browser SDKs do not support lazy or heavy variants.

**FR-PRB-03:** Probe labels support dot-notation hierarchy (e.g., `checkout.pricing.tax`). All labeled probes buffer in always-on mode regardless of label pattern. Remote activation (Solo+) can target a specific label, a prefix wildcard (`checkout.*`), or all probes (`*`).

**FR-PRB-04:** Backend SDKs must poll `GET /v1/sdk/config` to discover active remote probe directives (paid tiers only). Default poll interval: 60 seconds. When probes are remotely activated, the server reduces the interval to 15 seconds. SDKs must use `ETag`/`If-None-Match` for efficient polling (304 on no change). On poll failure, cached config stands. On `expires_at` reached, SDK deactivates locally without waiting for next poll. Browser SDKs must NOT poll periodically — they receive remote probe directives via: (a) a single `GET /v1/sdk/config` request on `init()` (CDN-edge-cached), and (b) `probe_directives` field piggybacked on `POST /v1/events` responses. Free-tier SDKs never poll (no remote activation available).

**FR-PRB-05:** Always-on probes (ring buffer + error-flush) are available on all tiers. Remote activation is a paid-tier feature (Solo+): activation API returns 403 for Free-tier projects, `probe()` on Free tier buffers locally and flushes on error but never ships independently. Probe remote activations are created via `POST /v1/projects/{id}/probes/activate` (member token required, paid plan required). Each activation has a mandatory TTL (max 3600 seconds). Activations can be scoped by service and/or environment. Max 5 concurrent activations per project.

**FR-PRB-06:** Probe events are NOT fingerprinted or grouped into incidents. They are diagnostic context. If a probe event shares a `trace_id` or falls within the same time window + service as an incident's events, it is attached to the bundle as `context.probe_data[]`. The `activation_id` field is `null` for always-on flushes and contains the activation ID for remote-activated events.

**FR-PRB-07:** Probe events are subject to the same rate limits (NFR-SCALE-02), redaction rules, and retention policies as all other events.

**FR-PRB-08:** Browser SDK probe ring buffers are separate from the breadcrumb ring buffer. Both flush on error. When remotely activated (paid tiers), browser probe events bypass `maxEventsPerSession` cap (same exception as `frontend_exception`). Probe events respect `sessionSampleRate`.

**FR-PRB-09:** The `GET /v1/sdk/config` response must be CDN-edge-cacheable with `Cache-Control: public, s-maxage=30`. The response is project-scoped (identical for all SDK instances in the same project + service + environment). Probe activate/deactivate API calls must purge the CDN cache for the affected project. The `POST /v1/events` response must include a `probe_directives` field for paid-tier projects with active remote probes (omitted otherwise).

**FR-PRB-10:** Remote probe activations must support an optional **trigger token** mechanism for direct, single-request probe activation (paid tiers only). When a probe is remotely activated, the API response includes a `trigger_token` (prefixed `dbundle_probe_`). The token is HMAC-SHA256 signed, scoped to the activation's labels, service, and environment, and has its own independent TTL. The activation request accepts an optional `trigger_ttl_seconds` (max 86400 / 24 hours, defaults to `ttl_seconds` when omitted). This allows the trigger token to remain valid long after the passive activation expires — critical when sharing a diagnostic link with an end user who may not click it immediately. The trigger token can be attached to a specific HTTP request via query parameter `_debug_probe` or header `X-DebugBundle-Probe-Trigger`. The SDK validates the trigger token locally (signature + expiry check) without making an additional API call. When a valid trigger token is present, the SDK activates matching probes for that single request/session only (independent shipping), in addition to normal always-on ring buffer behavior.

**FR-PRB-11:** Browser SDKs must strip the `_debug_probe` query parameter from the URL bar after reading (via `history.replaceState`). Trigger tokens delivered via header are consumed silently. Trigger tokens are single-use per request context — they do not persist across requests or page navigations.

**FR-PRB-12:** SDKs must expose ring buffer configuration options: `maxProbeLabels` (default: 50), `maxProbeEntriesPerLabel` (default: 10), `probeFlushOnError` (default: true).

### 1.1b Availability Checks

**FR-AVC-01:** DebugBundle must support project-scoped hosted availability checks executed by DebugBundle infrastructure, not by customer SDKs. V1 availability checks support only `GET` and `HEAD` requests against validated external `http`/`https` targets.

**FR-AVC-02:** Availability checks must reuse the existing incident lifecycle, bundle generation, alerting, webhook delivery, CLI, MCP, and project navigation surfaces. When consecutive failures reach `failure_threshold`, DebugBundle opens or regresses one active availability incident for that check. When consecutive successes reach `recovery_threshold`, DebugBundle auto-resolves the linked availability incident.

Monitor-internal errors are unverified executions, not evidence that the customer endpoint failed or recovered. They must retain raw diagnostic results without advancing either threshold, changing the last known customer health, opening or resolving a customer incident, or sending customer alerts/webhooks. The worker must report these errors to operators in bounded aggregates.

For scheduled checks, a hosted worker must verify its own connectivity before counting a timeout, DNS failure or connection failure, including the first failure at a threshold of one. If both independent reference destinations also fail at the network level, retain the observation as unverified. An HTTP response from a customer endpoint follows the normal status rules. Planned maintenance is evaluated independently.

**FR-AVC-03:** Availability checks must be manageable through API, CLI, MCP, and web using the same domain services. Authorized project members may read checks and retained results. Owner/admin callers may create, update, delete, enable/disable, and test checks. Test execution must be side-effect-free in V1 and must not create incidents or retained history rows.

**FR-AVC-03a:** Availability checks have a configurable incident severity of
medium, high or critical. Existing checks retain high. New checks default to
critical for an effective environment of production or prod, and high otherwise.
An environment-only edit preserves the saved severity. A severity edit applies
on the next new incident or regression after recovery, with the same severity
used by the incident, bundle, notifications, lifecycle automation and report facts.

**FR-AVC-04:** Hosted availability checks must enforce tier capacity across three scopes: Free allows `1` saved check per project, `3` monitored projects per organization, `3` active checks per organization, and a minimum `300` second interval; Solo allows `3` saved checks per project, `10` monitored projects per organization, `10` active checks per organization, and a minimum `60` second interval; Team allows `5` saved checks per project, `20` monitored projects per organization, `20` active checks per organization, and a minimum `60` second interval; Business allows `10` saved checks per project, `30` monitored projects per organization, `30` active checks per organization, and a minimum `60` second interval. Total project creation remains unlimited; a monitored project is one with at least one enabled availability check. Existing checks that exceed count limits after an entitlement change remain visible but pause execution until eligible. Existing checks stored below the current interval floor remain enabled and execute at the effective plan minimum without rewriting persisted configuration or requiring a schema migration; new create/update requests below the floor are rejected. Team creation defaults to the recommended `failure_threshold` of `2`, while callers may explicitly select any supported threshold from `1` through `10`, including `1` for especially critical endpoints. A `30` second hosted interval is reserved for a future premium capacity option and is not included in the initial hosted tiers.

Execution eligibility under FR-AVC-04 must exclude checks beyond the per-project saved-check cap before assigning organization active-check ranks. Preserved per-project excess must not consume execution slots or pause eligible checks in other monitored projects. API reads and worker claims must share this deterministic eligibility calculation.

**FR-AVC-05:** DebugBundle must retain availability-check raw execution results and per-day rollups for at least 30 days, then purge older records. The project Health tab displays the retained daily cards with threshold-aware status, counts, mean duration, downtime and any excluded maintenance checks.

**FR-AVC-05a:** Allowlisted hosted platform operators can schedule, start and end one audited, non-overlapping availability maintenance window at a time. Each window has a reason, operator identity, a half-open UTC interval and an automatic expiry no more than two hours after it starts. In-window polls retain raw outcomes and a separate coverage count. Their outcomes cannot advance streaks, transition an incident, or contribute to verified duration, uptime or downtime. Keep an existing outage visible and require fresh consecutive verified results after the effective end. Tenant and public status use safe aggregate coverage fields. Scoped operator proof for CLI and ordinary MCP binds to a live unrestricted member token.

Only verified endpoint outcomes contribute to customer daily rollups and uptime denominators. A day containing only monitor-internal errors has no measured uptime and must not be presented as customer downtime.

Daily history must preserve a threshold-confirmed outage on every affected UTC day, including a continuing outage after midnight. Recording that continuation must not open another incident or emit another failure transition. Recovery must preserve the day's worst confirmed state and incident references without carrying those references into a later healthy day.

**FR-AVC-06:** The authenticated web app must provide a workspace Health Status page that summarizes retained availability-check status across projects the signed-in member can access. The page must group checks by project, show one compact daily status block for each retained day, expose per-check detail through progressive disclosure, and reuse the existing project Health tab for check management.

The Health Status sidebar item must show a right-aligned red `!` badge when any accessible, enabled, unpaused check has a recorded current `failing` state. Historical failures and individual results below the configured failure threshold must not trigger it. Refresh current status every minute while the app is visible, on returning to it and on Health Status refresh. Hide the badge after recovery or when current status cannot be confirmed; reset it on account/workspace changes and provide an accessible description.

Daily status tooltips must move to every immediately adjacent block in either direction without requiring a second hover. Retain keyboard focus descriptions and dismissal across authenticated health, public pages and saved previews.

The workspace, project, and check history percentages must be labeled `30-day uptime` and use successful verified checks divided by all verified checks in the displayed 30-day window. Aggregate percentages must weight by check counts, exclude unknown/unmonitored periods, and never use only the latest day or an average of per-check percentages. Current status remains separate from historical impact; explicitly daily dashboard summaries remain daily. Confirmed outage days must be red after recovery. For legacy history missing incident references, a check day with at least one hour of recorded downtime must also show outage impact; shorter unconfirmed interruptions remain amber. Duration labels must retain hours, minutes, and seconds without rounding away downtime. Project tooltips must identify summed durations across checks as total check downtime rather than elapsed project outage duration.

Project Health displays the newest eight retained daily rows for the selected check. Its disclosure exposes the rest of the same 30-day history and resets when the selected check changes.

**FR-AVC-07:** Each project may anchor one opt-in public status page. Only its owner may publish or unpublish, change its title, or explicitly include checks from projects with the same current owner and organization. New projects/checks are private. Reuse Health Status rows and their check-weighted 30-day UTC history; retain project/check names and customize the page title. Public output must be a strict sanitized aggregate allowlist with no internal IDs, endpoints, labels, plans, diagnostics, incidents, account data, logs, bundles, or credentials. Public reads cannot execute checks or change customer state. Unknown, stale and paused coverage cannot be presented as operational. Share links remain stable across saves/unpublishing; deleted/reassigned data is revalidated on reads. Provide owner preview and copy/open in Project Health plus API/CLI/ordinary MCP parity. Public pages follow the device light/dark preference from startup and react to changes without reading or modifying the dashboard theme preference. Their linked Powered by DebugBundle footer reuses the small existing brand mark above the underlined attribution with comfortable spacing. V1 has no templates, subscriptions or separate history page. See [the publication contract](public-status-pages.md) and [trust rules](../rules/public-status-pages.md).

Public status visibility changes save immediately from the enable switch. First enable creates the page using the current validated title and explicit selections; later toggles preserve unsaved configuration edits for Save status settings. Saving and failure states must be clear, and failed toggles must restore the last saved state without losing other edits.

### 1.2 Ingestion API

**FR-ING-01:** `POST /v1/events` — accept batched event payloads, authenticate project token, validate event envelope, apply schema checks.

**FR-ING-02:** Reject oversized or malformed payloads with explicit error responses. Requests that declare a body larger than the shared API limit must be rejected before project-token authentication, persistence, or queueing.

**FR-ING-03:** Persist raw event payloads to object storage (path: `raw-events/{project_id}/{yyyy}/{mm}/{dd}/{hour}/{event_id}.json.gz`).

**FR-ING-04:** Enqueue processing work (normalization, grouping, bundle generation) asynchronously.

**FR-ING-05:** The ingestion API must remain lightweight — no heavy synchronous processing in the request path.

**FR-ING-06:** Support frontend-only deployments (browser SDK → ingestion API directly). Requires SDK-route CORS headers, public write-only project token model, per-token rate limiting, and optional per-token origin restrictions. Origin restrictions are an abuse-reduction control for browsers, not a secret boundary, because non-browser clients can spoof `Origin`.

### 1.3 Processing Pipeline

**FR-PROC-01:** Normalize incoming events: standardize field names, normalize runtime/framework names, trim noisy stack frames, redact unsafe fields, coerce missing fields to `null`, map to canonical event types.

**FR-PROC-02:** Group events into incidents using fingerprint: SHA-256 of canonical JSON (stable key ordering) composed of normalized error class, canonicalized message, top N application stack frames, route template, HTTP method/status, and environment. See FR-GRP-01 through FR-GRP-09 for full grouping requirements.

**FR-PROC-03:** Fingerprinting must avoid including dynamic IDs.

**FR-PROC-04:** Generate deterministic debug bundles for the same underlying dataset.

**FR-PROC-05:** Generate best-effort reproduction artifacts: curl, HTTPie, JSON spec.

**FR-PROC-06:** Process jobs: `group-incident`, `build-bundle`, `build-reproduction`, `deliver-webhook`, `cleanup-retention`.

**FR-PROC-07:** All processing jobs must be idempotent. Worker normalization/grouping must atomically commit processed/occurrence metadata and durable follow-up jobs. Redis ingress must be acknowledged only after durable worker ownership is established. Optional improvement evaluation must be independently retryable. Out-of-order occurrences must preserve the earliest first-seen and latest last-seen timestamps.

### 1.4 Grouping & Incident Lifecycle

**FR-GRP-01:** Normalization pipeline must apply: (a) route template normalization — replace dynamic path segments (UUIDs, numeric IDs, encoded tokens) with `{param}` placeholders, (b) message canonicalization — strip volatile values (UUIDs, emails, timestamps, IP addresses, hex strings) from error messages before fingerprinting, (c) stack frame selection — extract top N application frames (skip library/vendor frames), (d) path normalization — strip `node_modules/`, `vendor/`, `site-packages/`, `.venv/` and similar from frame paths. Full-stack trace correlation must remain within the same project and environment even when a trace ID is reused. Local cached evidence with retained out-of-scope source events must fail closed until an explicit rebuild.

**FR-GRP-02:** Rolling frequency counters must track incident occurrence rates across 1-minute, 5-minute, 1-hour, and 24-hour sliding windows. Counters are Redis-backed (volatile) with periodic snapshot to Postgres for durability.

**FR-GRP-03:** Spike detection: when `occurrences_5m / max(baseline_1h, 1) >= 3.0`, mark the incident as spiking, set `spike_detected_at`, and trigger `incident.spike_detected` webhook. The 3.0 threshold is a global default for V1.

**FR-GRP-04:** Regression detection: when a new event matches the fingerprint of a `resolved` incident, transition the incident to `regressed` status, set `regressed_at`, regenerate the bundle, and fire `bundle.reopened` webhook. If the regression occurs within 24 hours of a deploy, correlate with the deploy metadata.

**FR-GRP-05:** Incident state transitions — V1 uses three states:

- `open` — created on first event, receiving events
- `resolved` — explicitly resolved by user action
- `regressed` — new event arrived for a resolved incident

**FR-GRP-06:** Bundle refresh thresholds: regenerate the bundle at the 1st, 3rd, and 10th occurrence, when new deploy metadata is attached, when a new context type (e.g., first frontend_breadcrumb for a backend-only incident) is added, or when reproduction confidence changes.

**FR-GRP-07:** Occurrence sampling: store full event detail in S3-compatible object storage for the first occurrence, the most recent occurrence, the first occurrence after each deploy, and the highest-severity occurrence. Store summary-only records for remaining occurrences to bound storage costs.

**FR-GRP-08:** Explainability: the grouping pipeline must return a `matched_fields` list for each event assignment (e.g., `["error_type", "normalized_message", "route_template", "top_3_frames"]`) so operators can understand why events grouped together.

**FR-GRP-09:** Fingerprint versioning: every incident must carry a `fingerprint_version` field indicating which algorithm version produced the fingerprint. When the algorithm changes, new incidents use the new version; existing incidents retain their version until explicitly re-fingerprinted.

**FR-GRP-10:** Severity inference must preserve high severity for backend exceptions, non-opaque frontend exceptions, immediate request-failure incident signals, and a legacy Java redirected-stderr ERROR root exception header from a recognized stderr logger. Continuation lines from that stream are context signals, not separate incidents; similarly shaped messages from ordinary Java application loggers remain incident signals. Low-confidence opaque browser-native `frontend_exception` captures must not be stamped high by default: opaque `window_error` signals infer `low`, and opaque `resource_error` signals infer `medium`. `error_suppressed` events infer `medium`; other events infer `low` unless explicitly escalated by a later operator-controlled path.

**FR-GRP-11:** Concrete opaque browser resource failures group across page routes by exact host/path/element type within the existing project/service/environment boundary. Human titles identify the provider or asset. Sanitized route counts survive raw sampling and remain bounded in bundle output. V3 is resource-only; historical groups, unrelated hashes and installed v1/v2 fingerprint rules remain compatible. Resource classification never proves the cause or automatically downgrades a dependency. See `spec/browser-resource-incidents.md`.

**FR-GRP-12:** An opaque browser `resource_error` for a `link` target with `rel` equal to `preload`, `modulepreload`, or `prefetch` infers `low` severity only when the captured page was `hidden`, `prerender`, or `unloaded` and its ready state was `loading` or `interactive`. Missing lifecycle evidence, visible pages, completed pages, and non-speculative resources retain the normal opaque-resource severity. This evidence is consistent with an interrupted speculative load and must not be presented as proof of root cause.

**FR-GRP-13:** Incident display titles must be concise, sanitized (stripping control, ANSI escape, and Unicode BiDi override characters), and bounded to 180 code points. Recognizable Java and JavaScript stack frames embedded in an otherwise useful message must not be promoted into the title; stack-only, placeholder, punctuation-only, or JSON-blob messages fall back to verified runtime/event scope, a specific safe exception class, explicit `rejection_reason` evidence, or a clean trusted application frame without inventing causation. Ambiguous short ASCII exception tokens receive verified runtime/class context (distinguishing Browser, iOS, Android, React Native, and Backend) while preserving meaningful fault codes, HTTP status codes, bracketed log prefixes, non-Latin short text, explicit browser resource titles, and request anomaly summaries; failed `request_event` incidents format verified method, safe route template, and HTTP status. Title selection must be shared across hosted, direct-storage, and local CLI processing, leave `normalized_message`, fingerprints, and raw diagnostic evidence unchanged, and reuse the canonical stored incident title on repeats, spikes, and regressions. Incident detail headings display at most two lines while retaining the complete stored title for assistive technology and hover access.

### 1.5 Bundle System

**FR-BND-01:** Bundles must follow the bundle schema (see `/contracts/data-schemas.md`).

**FR-BND-02:** Support two bundle types: `failure` and `improvement`.

**FR-BND-03:** Bundle generation must be deterministic for the same source data.

**FR-BND-04:** Bundles must be stored as compressed artifacts in object storage (`bundles/{project_id}/{incident_id}/bundle.json.gz`).

**FR-BND-05:** Reproduction artifacts stored at `reproductions/{project_id}/{incident_id}/reproduction.json.gz`.

**FR-BND-06:** Reproduction must include `possible`, `confidence` (0-1), `reason`, and `artifacts` fields.

**FR-BND-07:** Reproduction confidence must always be explicit. Never imply guaranteed reproducibility when confidence is low.

**FR-BND-10:** One active bundle per incident. When significant new events arrive for an existing incident, the bundle is regenerated (not appended). A version counter increments on each regeneration (v1, v2, v3). `bundle.updated` webhook fires on regeneration. Retention cleanup deletes the incident + all associated bundles + reproduction artifacts atomically. No historical bundle snapshots in V1 — only the latest bundle is kept.

**FR-BND-08:** Improvement bundle generation is available at all tiers. Free tier: user/agent triggers local analysis via `debugbundle analyze` using local bundles + profile + codebase (agent uses own LLM). Paid tiers: hosted cloud automation is available for deterministic improvement analysis, controlled by per-project improvement settings and backed by the shared bundle allowance.

**FR-BND-09:** `debugbundle analyze [--type failure|improvement|performance] [--local]` generates analysis bundles locally by reading `.debugbundle/bundles/local/`, `profile.json`, and relevant source code. Output follows the standard bundle schema. The skill layer provides structured analysis recipes (schemas + examples) that any AI agent can follow.

**FR-BND-11:** Browser resource bundles may add optional lifecycle interruption evidence and a bounded list of failed recovery requests that followed a sampled resource occurrence by at most 30 seconds and shared its session or trace. Recovery candidates must have retained source evidence, sanitized relative request paths, return `4xx`/`5xx`, and have recovery semantics such as refresh, renew, retry, recover, or signed-URL/presign. Bundle diagnosis prioritizes a correlated recovery failure over generic resource-error guidance while stating that correlation does not establish the original failure cause. Bundle v1 and old artifacts remain compatible.

### 1.6 Retrieval API

**FR-RET-01:** `GET /v1/incidents` — list/filter incidents (project_id, environment, service, status [active/open/resolved/regressed], severity, `first_seen_after`, `attention_after`, limit, cursor). `active` means open or regressed incidents. `attention_after` means first opened at or after the supplied timestamp or regressed at or after the supplied timestamp.

Project list/detail metrics must include `attention_incidents_today`, counting incidents first opened today or regressed today, while preserving `opened_incidents_today` as first-opened-only.

`debugbundle incidents` and MCP `list_incidents` must default to the `active` filter. `--status all` / `status: "all"` must remain available to list resolved incidents together with open and regressed incidents.

**FR-RET-02:** `GET /v1/incidents/{id}` — incident metadata.

**FR-RET-03:** `POST /v1/incidents/{id}/resolve` and `POST /v1/incidents/{id}/reopen` — explicitly update one incident lifecycle state for an authenticated caller with access to that project, persist resolver attribution on resolve, clear it on reopen, and return the updated incident record.

**FR-RET-03a:** `POST /v1/incidents/resolve` and `POST /v1/incidents/reopen` — explicitly update multiple incident lifecycle states in one hosted API request. The request body accepts `incident_ids`, rejects empty lists, caps the list at 1000 ids, ignores duplicate ids before execution, returns updated incident records in request order, and preserves the same access checks and side effects as the single-incident routes.

**FR-RET-04:** `GET /v1/incidents/{id}/bundle` — full debug bundle. Return `{"status": "pending"}` if still processing, `{"status": "failed", "reason": "..."}` if generation failed.

**FR-RET-05:** `GET /v1/incidents/{id}/reproduction` — reproduction artifact.

**FR-RET-06:** `GET /v1/services` — list services for a project.

**FR-RET-07:** `GET /v1/improvements` — list/filter hosted improvement opportunities (project_id, environment, service, status [open/resolved/snoozed], severity, kind, limit, cursor). Open request/log candidates that have not crossed their configured generation threshold remain internal counting state and must not appear in default retrieval lists. Common external-probe `GET`/`404` request paths must be excluded from hosted improvement lists. Recurring-incident opportunities appear after their configured incident recurrence threshold is met, while post-deploy regression opportunities may appear immediately.

**FR-RET-08:** `GET /v1/improvements/{id}` plus `POST /v1/improvements/{id}/resolve|reopen` — hosted improvement metadata and lifecycle mutations.

**FR-RET-09:** `GET /v1/projects/{projectId}/improvements/{improvementId}/bundle` — hosted improvement bundle artifact. Return `{"status": "pending"}` if still processing and `{"status": "failed", "reason": "bundle_not_generated_yet"}` when a directly fetched opportunity exists only as below-threshold counting state. Return `{"status": "failed", "reason": "..."}` if generation failed or no artifact is available. Incident-derived improvement opportunities that are covered by existing failure bundles must return `{"status": "failed", "reason": "covered_by_incident_bundle", "related_incident_ids": [...]}` when no standalone improvement artifact exists.

**FR-RET-10:** Incident and improvement retrieval responses must include denormalized `project_name` and `service_name` values so API/CLI/MCP/web clients do not need follow-up lookups to render list or detail views.

**FR-RET-11:** All API responses must be JSON, versioned, with explicit nulls, stable field names, ISO timestamps, redaction markers.

### 1.7 Webhook System

**FR-WHK-01:** Support multiple webhooks per project with independent filters.

**FR-WHK-02:** Webhook event types: `bundle.created`, `bundle.updated`, `bundle.reopened`, `bundle.resolved`, `verification.passed`, `verification.failed`, `improvement_bundle.created`, `incident.spike_detected`.

**FR-WHK-03:** Webhook filters must support: event type, bundle type, severity, service, environment, verification vs non-verification.

**FR-WHK-04:** Webhook payloads must be signed (shared secret, HMAC).

**FR-WHK-05:** Retry on transient failures: 5 retries with exponential backoff (1s → 5s → 30s → 2min → 10min). After final failure: delivery status = `failed`. Auto-disable webhook after 50 consecutive failures (status = `disabled`, owner notified via email). Manual retry available via API and CLI.

**FR-WHK-06:** Delivery states: pending, delivered, retrying, failed, disabled.

**FR-WHK-07:** Webhook CRUD via API (`POST/GET/PATCH/DELETE /v1/webhooks`), CLI (`debugbundle webhook list/create/update/delete/test/deliveries`), and MCP.

**FR-WHK-08:** Test delivery support (synthetic payload, event replay, verification event).

**FR-WHK-09:** Lifecycle webhook deliveries must enforce the shared `monthly_webhook_deliveries` allowance for the owning organization. When exhausted, new lifecycle webhook and synthetic test delivery intents are not created, existing incidents/bundles/history remain accessible, and API-triggered synthetic tests return `429 monthly_quota_exceeded` with `Retry-After`.

### 1.8 Alert System

**FR-ALT-01:** Alert channels: email, Slack, Discord, webhook. Immediate email, digest email, Slack, Discord, and webhook incident alerts include the canonical incident title when available (with HTML/mrkdwn escaping and Discord `allowed_mentions` disabled so hostile titles cannot ping mentions, and human condition labels when `condition_type` is supplied). Optional verified structured occurrence context (sanitized route template, verified OS/browser/device without raw user-agent parsing or bundle fetches) may be rendered on immediate alerts and omitted when merged digest occurrences disagree; legacy direct-alert webhook payloads remain unchanged. Slack includes incident and bundle links when their base URLs are configured and omits the alert-group inspection link from both representations. Visible metadata uses bold labels above values, with each pair of fields in a separate two-column section for native row spacing; an unavailable project name is omitted without leaving empty fields or sections.

**FR-ALT-02:** Alert conditions: new incident, incident regressed, error spike (FR-GRP-03), severity threshold, regression after deploy (FR-GRP-04).

**FR-ALT-03:** Configurable via API, CLI, and MCP. An opt-in alert-list scope descriptor exposes accepted origin coverage independently of the selected service/environment filter, with bounded current-view service names and an exact total. Default response shapes remain compatible with installed strict clients; missing scope is unavailable, never implicitly project-wide.

**FR-ALT-03a:** Ordinary alert rules can select exact environments independently of the service filter, within their accepted project origins. An empty list permits every environment. Omitting the field when editing preserves the saved selection. An explicit filter requires a known matching environment and also honours any service filter. Admission and dispatch use the current filter for the original event environment. Opt-in reads expose the list through API, CLI, ordinary MCP and the dashboard.

**FR-ALT-04:** Severity-threshold alert rules must be able to notify for new incidents, incident regressions, or both. New severity-threshold alert rules default to both lifecycle events. Delivery dedupe must suppress reprocessing of the same lifecycle transition without permanently suppressing a later regression of the same incident; configured cooldown remains the independent cross-transition suppression control.

**FR-ALT-05:** Opaque browser resource failures from the same project, service, environment, browser session, page origin/path, resource host and interruption class share a separate privacy-safe burst key within fixed 10-second capture-time buckets, without changing incident fingerprints or existing per-resource cooldown identities. Email retains eligible distinct incidents in project/recipient digests with configurable 1–300-second windows (default 10). Immediate channels enforce both burst suppression and configured cooldowns atomically; project-scoped cooldowns are opt-in per alert rule, isolated by environment and severity. Signed lifecycle webhooks retain their event stream.

**FR-ALT-06:** Causally related rapid incidents must create one durable, bounded notification group per eligible project, alert rule, destination, service, environment, severity, and lifecycle transition, with one initial logical delivery for Slack, email, Discord, and alert webhooks. Preserve every accepted member incident ID, count and retrieval link; keep separate failures, critical escalations, later regressions, and recipient scopes independently eligible. Concurrent workers, retries, out-of-order events, and worker restarts must not multiply logical intents or lose accepted members. Provider timeouts remain at-least-once at the external boundary. Existing signed lifecycle webhooks keep their per-event payload and delivery semantics unless a recipient explicitly selects a versioned summary mode. Project-scoped group and delivery inspection must be available through API, CLI, and MCP without exposing raw log text or destination secrets.

**FR-ALT-07:** Custom alert-webhook rules must sign the exact transmitted JSON body with a per-rule HMAC-SHA256 secret returned only on opted-in creation or explicit rotation. Store the secret outside readable rule config and never expose it in list or ordinary update responses. Every custom direct-alert delivery is signed. Legacy rules receive an independent persisted key before delivery and retain their existing JSON body and management response shape; explicit rotation reveals a new key and upgrades the body to include group references. Missing signing material fails closed. Slack, Discord, alert-webhook, signed lifecycle-webhook and weekly Slack report sends must validate the public destination at socket connection time and reject redirects; hosted availability checks must revalidate each redirect and pin its connection address.

**FR-ALT-08:** Account and project notification preferences support personal email and explicitly labelled shared destinations, channel modes, and channel-selectable timed or indefinite pause/resume. Project modes inherit account defaults unless overridden; active account pauses win. Shared restrictions and recipient preferences both apply. Ordinary members can manage their own email; shared changes require account owner or project owner/admin. Account defaults cover future projects. Monitoring and signed lifecycle automation continue. Suppressed alerts must not replay on resume. Dashboard, API, CLI and ordinary MCP share domain services; restricted read-only catalogs stay unchanged. See `spec/notification-preferences.md`.

**FR-ALT-09:** Alert inspection includes the authorized origins of the requested
project view. Retained views preserve their original scope. The delivery origin
bounds incident membership, including deliveries created by a rule in another
origin of the same merged project.

**FR-ALT-10:** Incident and digest alert emails conditionally append a quiet noise-management footer pointing to notification preferences (`#notifications`) and noise documentation only when noisy patterns or elevated recent email volume are detected (e.g., 3+ delivered incident emails to the same recipient for the project in the past 24 hours, 3+ incidents in a digest, low-severity-only alerts, or resource/opaque/timeout/rate-limit titles). The footer must never appear on `security_finding` or availability outage notifications or on a single clean critical/high application error.

### 1.9 CLI

**FR-CLI-01:** Core commands: `login`, `whoami`, `setup`, `connect`, `ingest`, `watch`, `process`, `clean`, `incidents`, `inspect`, `resolve`, `reopen`, `bundle`, `reproduce`, `logs`, `services`, `analyze`, `token project list/create/revoke`, `token member list/create/revoke`, `webhook list/create/update/delete/test/deliveries/retry`, `alert list/create/update/delete`, `weekly-report list/create/update/delete`, `capture-policy get/set`, `improvements list/get/bundle/resolve/reopen/snooze`, `improvements settings get/set`, `project list/create/update/delete`, `project members list/invites/invite/cancel-invite/update-role/remove`, `probe activate/list/deactivate`, `billing get/capacity increase/capacity schedule-reduction/capacity cancel-reduction`.

**FR-CLI-02:** Setup commands: `doctor`, `validate`, `validate --fix`, `verify local`, `verify cloud`, `smoke`. `verify cloud --trigger-5xx` must actively prove hosted ingestion by sending a synthetic 5xx `request_event` through the real ingestion endpoint, confirming incident visibility, and reporting bundle status. `verify cloud --trigger-4xx <status>` must run the same hosted proof path for a specific `4xx` status, validate that the status is in `400..499`, and only succeed when the target project configuration promotes that status into immediate incident creation.

**FR-CLI-03:** Profile commands: `profile validate`, `profile show`, `profile sync`.

**FR-CLI-04:** All commands must support human-readable output and `--json` for machine-readable output.

Local `process` accepts canonical SDK arrays whose optional `project_id` is absent
or null, assigning the local-only unassigned UUID namespace within the repository
store. Preserve explicit project/environment scope, original event/trace IDs and
retained file bytes. This fallback never selects or authorises a cloud project.

**FR-CLI-05:** Exit codes: 0 (success), 1 (general failure), 2 (auth/config error), 3 (resource not found), 4 (validation error).

Incident/improvement lifecycle writes with an unreadable success response, a transport failure, or an HTTP 5xx must report `mutation_outcome_unconfirmed` with no automatic retry. JSON includes `outcome: "unknown"` and `retry_safe: false`; callers must inspect current state before retrying. Exit 1 in this case means unavailable confirmation, not a proven failed write. Doctor reports with errors exit 1; healthy or warning-only reports retain exit 0.

**FR-CLI-06:** CLI auth must support three bootstrap paths that all converge on the same stored member-token state in `~/.debugbundle/auth.json`: (a) direct member-token login, (b) GitHub device flow via `debugbundle login --github` / `--github-device`, and (c) GitHub CLI token bootstrap via `debugbundle login --github-cli` when `gh` is already authenticated. No dashboard dependency for daily operations.

**FR-CLI-06a:** `debugbundle login` with no explicit auth mode must offer an interactive auth chooser in TTY sessions, covering GitHub auto mode, explicit GitHub device flow, and manual member-token entry. When `--json` is used or the terminal is non-interactive, `debugbundle login` must remain explicit and fail with a validation error instead of prompting.

**FR-CLI-06b:** `debugbundle connect` must detect missing local member auth and, in interactive TTY sessions, invoke the same login bootstrap before resuming the connection workflow. In non-interactive or `--json` mode it must not prompt and must fail with actionable auth guidance.

**FR-CLI-07:** `doctor` must detect installed SDKs across project runtimes and report coverage (which runtimes are instrumented, which are missing).

**FR-CLI-08:** Setup follows a four-stage lifecycle: Discover (detect language, framework, deployment target) → Configure (install SDK, add config, register project) → Validate (check local correctness) → Verify (prove end-to-end works).

**FR-CLI-09:** `doctor` checks: detected language/framework, backend SDK installed, browser SDK installed, project token found, required env vars present, ingestion API reachable, sample event sendable, redaction config present.
Connected-mode doctor authentication probes must be bounded to one incident in the configured cloud project; invalid project scope fails before any network dispatch, and the report must not expose incident contents. Local-only diagnostics do not query cloud incidents.

**FR-CLI-10:** `validate --fix` may safely: add missing config stubs, update example env files, write starter ignore/redaction config, add missing initialization snippets. Must never silently overwrite user code — all changes reported.

**FR-CLI-11:** `debugbundle-ndjson` is the canonical structured interchange format for zero-install CLI log capture. Any runtime, script, sidecar, log shipper, or unsupported language may emit newline-delimited DebugBundle event records in this format for `debugbundle ingest` and `debugbundle watch`.

**FR-CLI-12:** CLI log parsing must be implemented through a shared parser registry package, not embedded directly inside CLI command modules. Each first-party parser must implement the same contract: input text plus project profile in, `EventEnvelope[]` out.

**FR-CLI-13:** Backend language support planning must provide at least one zero-install CLI path per supported ecosystem: either (a) a first-party parser for a common existing server log format, or (b) documented transformation into `debugbundle-ndjson`. This requirement does not apply to browser-only SDK support.

**FR-CLI-14:** First-party CLI parsers must remain packaged, composable, and registry-driven so the CLI can grow format coverage without pushing parser-specific business logic back into `apps/cli`. External plugin loading is deferred until after the parser contract is stable.

**FR-CLI-14a:** The registry accepts default Pino structured error output and Go `slog.JSONHandler` output alongside the existing formats. Both CLI commands read files in bounded UTF-8 chunks, retain multiline record boundaries and run mandatory sanitization before writing or forwarding. Watch follows file replacement and truncation. Canonical envelopes keep their event identities. Derived identities use the record order within the source rather than the read or transport boundaries. See [CLI log capture](cli-log-formats.md).

**FR-CLI-15:** Agent-aware setup supports verified `codex`, `claude-code`, `gemini-cli`, and `muse-code` integrations through repeatable `--agent` selection and an interactive detected-agent chooser. `--agent none` removes only proven-owned integrations. Non-interactive/JSON setup without selection retains legacy behavior and any saved selection. Repeated setup preserves reviewed profiles, connections, and user content. Native guidance links/copies derive from the one canonical generated `.agents/skills/debugbundle/` tree; no separate skill package, external installer, or implicit MCP configuration is introduced. Muse Code reuses its documented instruction precedence and canonical skill root; shared instruction ownership survives agent deselection and template upgrades.

**FR-CLI-16:** Doctor and validate report canonical guidance separately from selected native discovery, distinguishing missing, stale, conflicting and undiscoverable states. Ownership metadata and content hashes bound repair/removal to unchanged generated artifacts; user edits and unsafe symlinks remain untouched. Native instruction sections and gitignore updates preserve surrounding user bytes and existing canonical imports. Copy fallback is deterministic, bounded, and repairable, retaining unknown files and directories. Reads reject unsupported file types and invalid UTF-8; JSON failures remain structured for automation and MCP. Existing project roots are reused from nested directories within the repository boundary.

**FR-CLI-17:** Retrieval route identifiers (incident, improvement and project) are validated before URL dispatch; cloud artifact retrieval/lifecycle cache updates validate incident IDs before cache side effects. Retain UUIDs and safe opaque IDs; reject separators, URL/encoded syntax, control bytes and unbounded IDs. Cache reads, writes and retention stay within the workspace, reject symbolic links and use bounded reads and guarded atomic replacement. A local cache failure after confirmed remote mutation remains an optional-cache warning.

**FR-CLI-18:** Retained local bundle/reproduction metadata must reference canonical relative paths in the intended artifact directories. Reject absolute/traversing paths and symbolic links before retrieval, rebuilds or cleanup. Preserve retained state with unsafe artifact metadata for review rather than silently resetting it. Local state/event reads reject links and non-regular files, remain bounded to the opened file's size without lowering existing state allowances, and local state/processing writes use guarded atomic replacement.

### 1.10 MCP Server

**FR-MCP-01:** Expose tools: `list_incidents`, `get_incident`, `resolve_incident`, `resolve_incidents`, `reopen_incident`, `reopen_incidents`, `get_bundle`, `get_reproduction`, `get_logs`, `doctor`, `validate`, `verify_local`, `verify_cloud`, `smoke`, `list_webhooks`, `create_webhook`, `update_webhook`, `delete_webhook`, `test_webhook`, `list_webhook_deliveries`, `retry_webhook_delivery`, `list_project_tokens`, `create_project_token`, `revoke_project_token`, `list_member_tokens`, `create_member_token`, `revoke_member_token`, `list_alerts`, `create_alert`, `update_alert`, `delete_alert`, `list_weekly_report_channels`, `create_weekly_report_channel`, `update_weekly_report_channel`, `delete_weekly_report_channel`, `list_services`, `analyze`, `get_capture_policy`, `update_capture_policy`, `get_improvement_settings`, `update_improvement_settings`, `activate_probe`, `list_active_probes`, `deactivate_probe`, `list_projects`, `create_project`, `update_project`, `delete_project`, `get_billing_summary`, `increase_capacity`, `schedule_capacity_reduction`, `cancel_capacity_reduction`, `list_project_members`, `list_project_member_invites`, `invite_project_member`, `cancel_project_member_invite`, `update_project_member_role`, `remove_project_member`.

**FR-MCP-02:** MCP must be a thin adapter over the same domain services used by CLI/API.

Connected-workspace incident listings through CLI, MCP and OpenClaw default the
cloud request's `project_id` to `.debugbundle/local/connection.json`'s
`cloud_project_id`, including every cloud pagination request and explicit cloud
source reads. An explicitly selected project takes precedence. A connected
configuration without a usable project fails before any incident-list request;
it must never silently expand to account-wide results. Local evidence selection
is unchanged, and unconnected account-wide member reads remain supported.

**FR-MCP-03:** MCP responses must be deterministic, compact, machine-readable, redaction-aware, and consistent with CLI/API results. `verify_cloud` must accept `trigger5xx` and `trigger4xxStatus` so agents can run the same active hosted 5xx proof path as `debugbundle verify cloud --trigger-5xx` and the same configured-client-error proof path as `debugbundle verify cloud --trigger-4xx <status>`. Additive ordinary stdio tool `verify_app_event` provides real SDK-driven app proof, forwarding `service`, `traceId`, and `requestId` to the same CLI verifier with `expectAppEvent: true`. App-event proof requires a nonblank service or correlation hint and never sends synthetic events. Preserve the frozen `verify_cloud` schema/description, hosted read-only catalog and restricted-agent authority.

**FR-MCP-04:** The official OpenAI Plugin v1 product is an independently versioned `1.0.0` distribution that combines one tailored DebugBundle skill with an OAuth-protected remote MCP server. It has no custom MCP UI and exposes only the twenty-three read-only tools frozen in `contracts/public-interfaces.md` and `tests/fixtures/openai-plugin-v1/tool-contracts.json`.

**FR-MCP-05:** Every OpenAI Plugin v1 tool must advertise an exact title, description, strict input schema, explicit output schema, per-tool OAuth `securitySchemes`, and `readOnlyHint: true`, `openWorldHint: false`, and `destructiveHint: false`. Inputs never accept member tokens, project tokens, source selection, local paths, or unknown fields. Strict validation treats JSON object member order as semantically irrelevant, including when a client appends an opaque continuation cursor after other valid fields. Results return schema-valid `structuredContent` plus a compact text summary and include only fields allowlisted by `contracts/openai-plugin-v1-data-map.md`. Missing or invalid credentials and missing product scopes must return bounded server-authored OAuth challenges through `_meta["mcp/www_authenticate"]`, including `error` and `error_description`; insufficient-scope challenges also include exactly one required scope from the frozen tool catalog.

**FR-MCP-06:** OpenAI Plugin reads must use dedicated hosted readers that only read existing records and stored artifacts. They must not regenerate artifacts, enqueue work, update last-access state, synchronously write product/audit events, or otherwise mutate customer-visible state. Missing, stale, pending, failed, or oversized artifacts return a bounded status and authenticated continuation URL without starting work. `get_incident_context` requires both `debugbundle:incidents:read` and `debugbundle:artifacts:read` and excludes raw logs. Health-check display URLs must allow only HTTP(S), remove userinfo, query, and fragment, and redact secret-like path segments.

**FR-MCP-07:** The permanent public OpenAI MCP resource origin is `https://mcp.debugbundle.com`, with Streamable HTTP at `https://mcp.debugbundle.com/mcp`. Changing its scheme, hostname, or port requires a new plugin; changing only its endpoint path requires a reviewed plugin version. MCP resource routes are unavailable on `api.debugbundle.com`, and OAuth/OIDC issuer routes are unavailable on `mcp.debugbundle.com`. The MCP endpoint accepts ChatGPT's zero-length `application/octet-stream` discovery POST only to return the normal OAuth challenge; non-empty binary bodies and that media type on every other API route remain unsupported.

**FR-MCP-08:** OpenAI customer access uses first-party OAuth 2.1/OIDC in the existing API process with issuer `https://api.debugbundle.com`, resource/audience `https://mcp.debugbundle.com`, authorization-code flow with PKCE S256, RFC 9207 issuer identification on every success and error response, CIMD as the preferred client-registration mechanism, `private_key_jwt` as the preferred client authentication method, no unrestricted dynamic client registration, verified UserInfo for `openid email`, short-lived JWT access tokens, rotating opaque refresh-token families, revocation, and current record/project authorization on every tool call.

**FR-MCP-09:** OpenAI Plugin v1 runs in the current hosted API image/process and same Lightsail runtime, behind independently gated `mcp.debugbundle.com` Caddy routing. API and MCP host blocks promote atomically across the existing two slots, while an MCP-only validated Caddy gate can return a bounded `503` without an image deploy or API restart. Hosted ownership, environment rendering, monitoring, and rollout automation remain in `.local-repos/debugbundle-cloud`.

**FR-MCP-10:** The OpenAI projection is additive and isolated. It must not change the existing stdio MCP tool names, order, descriptions, schemas, response envelopes, protocol initialization, local/connected behavior, CLI-established member authentication, CLI commands, OpenClaw full-catalog projection, installed project tokens, SDK ingestion, or existing HTTP APIs.

**FR-MCP-11:** OpenAI Plugin versions and release automation are independent from core, CLI, npm MCP, OpenClaw, and shared-package versions. Publishing `@debugbundle/mcp` must never silently change, submit, publish, or announce the OpenAI plugin. The tracked deterministic release manifest must identify the implementation source commit without self-reference: a following manifest-only evidence commit is valid only when verification proves the recorded commit is an ancestor and no other committed or working-tree path differs. Submission, Cancel Review, publication, directory edits, announcements, and recurring spend require the explicit approvals and evidence gates in `rules/release-governance.md`.

The portal ZIP must explicitly declare OAuth with `client.mode: "cimd"` in each hosted server's `extensions["com.openai"].auth`. It must omit provided client credentials, bearer headers, and unnecessary endpoint overrides, preserving discovery and the approved production `private_key_jwt` policy.

Internal registration diagnostics may build a separately named compatibility package to investigate parent-registration reuse. Unqualified package formats must not be emitted. They must preserve the canonical endpoint, OAuth policy, skill and review cases, remain deterministic, never overwrite canonical release evidence, and perform no portal or hosted action.

**FR-MCP-12:** OpenAI authorization uses the owner-approved existing-app consent design: `app.debugbundle.com/oauth/consent` presents the server-authoritative OpenAI client/publisher, current verified member organization, required `openid email` identity purpose, six individually selectable product scopes, exact read-only/data-transfer disclosures, allow/deny actions, and revocation link. Anonymous members continue through the existing safe login return path. `app.debugbundle.com/oauth/reviewer` accepts only the bounded synthetic-review credential in a password-style POST-backed field and never offers organization/project selection. Signed-in Settings places the full-width OpenAI connection inventory after the primary account cards, lists only the current user's grants in the current organization, presents active grants immediately, keeps retained expired/revoked grants in a collapsed accessible history disclosure, and revokes an owned grant plus its refresh family through a confirmed CSRF-protected POST. Interaction URLs contain only an opaque provider UID; credentials, codes, assertions, tokens, email, customer identifiers, grant IDs, and customer data never appear in authorization, reviewer, or revocation URLs/history.

**FR-MCP-13:** OpenAI Plugin v1 product analytics is limited to nine aggregate-only readers under `debugbundle:analytics:read`: `get_usage_summary`, `get_route_metrics`, `get_journey_patterns`, `get_device_breakdown`, `get_referrer_metrics`, `get_action_metrics`, `list_funnel_metrics`, `get_funnel_analysis`, and `get_incident_impact`. `get_incident_impact` additionally requires `debugbundle:incidents:read` and rechecks the incident against the authorized project. Analytics inputs use only fixed lookbacks through 90 days, hour/day granularity, bounded standard filters, and at most 25 rows. The hosted readers must not query or expose individual journey samples or sample IDs, custom dimensions, analytics opportunities, AnalyticsBundle inventory/detail/generation or generation state, saved-funnel/settings writes, raw analytics events, or any mutation. This owner-approved 2026-09-02 source-of-truth decision supersedes the proposal's earlier blanket exclusion of product analytics while preserving its read-only and data-minimization architecture.

**FR-MCP-14:** Codex developer support must offer a repository plugin and documented direct stdio MCP configuration, reusing the existing published MCP server, CLI/member authentication, tool contracts, and local/connected semantics. The plugin has an independent version, an exact MCP version pin, no embedded credentials or hosted app mapping, and a self-contained workflow skill. The opt-in `--local-auth` profile removes model-visible bearer arguments while preserving all remaining validation, rejects credential injection, and fails before authenticated API requests when local auth is missing. Default stdio schemas and behavior remain compatible. Its repository marketplace and install/update/remove instructions must be validated independently of OpenAI hosted-plugin approval. See `codex-developer-integration.md` (archived in `debugbundle-cloud`).

**FR-MCP-15:** The Claude Code repository plugin must pin a published MCP version supporting `--local-auth` and enable that profile. Its existing plugin identity and optional member-token/API-host settings remain stable; hosted tools use server-side credentials without per-call tokens. A dedicated MCP setup guide must document plugin and direct installation, authentication, verification, update/removal, and current release status. Default stdio and other agent contracts remain unchanged.

**FR-MCP-16:** All DebugBundle generated/project and plugin skills must use CLI-first capability routing where the host can execute the applicable command, while honoring explicit user interface choices and MCP-only hosts. They must inspect safe connection metadata, use separate saved CLI auth for hosted operations, establish exact project/current-record scope, retain explicit user authorization, and verify writes. A read-only connector must not become an overall capability limit. Missing shell/CLI/auth, denied access, unsupported commands, ambiguous scope, and uncertain writes must remain distinct. Shared generated guidance and cross-distribution parity tests must cover Codex, Claude Code, Gemini CLI, OpenAI, portable skills, and every future Muse or other plugin before release. No implicit installation, credential transfer, access-denial bypass, or expansion of hosted MCP tools/scopes is allowed. See `contracts/agent-interface-routing.md` and `openai-plugin-cli-handoff.md` (archived in `debugbundle-cloud`).

**FR-MCP-17:** Gemini CLI developer support must provide a native extension containing the shared DebugBundle workflow skill and an exact published `@debugbundle/mcp` stdio pin with `--local-auth`, plus a documented direct MCP alternative. The extension must start local tools in the active workspace, preserve project-skill precedence, use saved CLI/member authentication without model-visible credentials, and keep setup, installation, login, and writes separate. Its independently versioned root-manifest package must be staged as a standalone installable archive for Gemini's distribution rules. A dedicated guide must cover install, authentication, verification, update/removal, duplicate configuration precedence, and release status. Existing Codex, Claude, CLI, default MCP, and hosted OpenAI contracts remain compatible. See `gemini-developer-integration.md` (archived in `debugbundle-cloud`) for package validation, native acceptance, and public release steps.

**FR-MCP-18:** Release acceptance requires both the portable ClawHub skill and OpenClaw plugin to have completed, clean security outcomes for their exact expected published versions. Missing, pending, blocked, suspicious/Review, failed, stale, or unavailable results fail closed. Record underlying scanner findings and final review dispositions; publication acknowledgements, hashes, and search visibility alone do not establish security acceptance. Partial ClawHub publication still verifies both distributions. OpenClaw capabilities default to optional unless explicitly reviewed for default exposure; optional tools require native per-call approval before execution.

ClawHub's current security provider is ClawScan. Its [VirusTotal retirement](https://github.com/openclaw/clawhub/blob/23840e2772a12cdda7ac12f07c4e647792a52dfe/CHANGELOG.md), verified on 12 November 2026 against the exact-version public responses, removes antivirus results from the provider API. Record that retired signal explicitly; require all active overall/final-review and skill-moderation outcomes, and retain fail-closed handling of any returned adverse historical antivirus evidence. Retirement is not an antivirus pass.

### 1.11 Web App

**FR-WEB-01:** Signup/login/logout plus session-aware account bootstrap using first-party auth, with passwordless email-code auth and GitHub sign-in in V1.

**FR-WEB-02:** Billing management (Stripe).

**FR-WEB-03:** Project/team settings, token management, webhook settings, and browser email-code verification/trust-gating flows. Dashboard Access tokens uses `/access-tokens`; the former `/member-tokens` route is not registered and has no dedicated redirect.

**FR-WEB-04:** Intentionally minimal — no heavy dashboard in V1.

**FR-WEB-04a:** Show scoped incident changes versus the same local time last week or, when all visible project owners have a paid plan, last calendar month. Display one line of distinct opened or regressed incidents, using seven local days or the rolling calendar month selected in the dashboard header. A compact project breakdown sits between the summary cards and today's list at every viewport width and filters the list. Missing history yields gaps and the list loads independently of optional insights.

**FR-WEB-05:** Web auth must use first-party server-issued session cookies. The SPA must not require browser-stored member-token auth for normal interactive use.

### 1.11a Billing Sync

**FR-BIL-01:** Stripe is the authoritative source of truth for recurring paid entitlements. DebugBundle must persist a derived entitlement snapshot for enforcement without using incremental capacity-credit logic.

**FR-BIL-02:** Extra capacity entitlements must be derived from current valid subscription quantity and status, and persisted as an absolute value on the organization.

**FR-BIL-03:** Billing event processing must be idempotent and safe under retries and out-of-order delivery.

**FR-BIL-04:** Successful renewal, payment failure, downgrade warning, downgrade confirmation, and capacity-change confirmation emails are mandatory billing lifecycle notifications.

**FR-BIL-05:** A dedicated Stripe webhook sync path and a separate support/admin override path must exist; the admin path is for controlled exceptions and must not become the primary recurring-billing source of truth.

**FR-BIL-06:** The current Solo base subscription price is `$19/month` or `$180/year` (`$15/month` equivalent); Team is `$49/month` or `$468/year` (`$39/month` equivalent); Business is `$99/month` or `$948/year` (`$79/month` equivalent). Extra capacity units across Solo, Team, and Business are `$5/unit/month` or `$48/unit/year` (`$4/unit/month` equivalent). New Checkout Sessions must use the configured current Price for the selected tier, kind and interval. Grandfathered legacy Price IDs remain readable via `STRIPE_LEGACY_*_PRICE_IDS` with `purchasable: false` so existing active subscribers continue renewing and syncing without being offered legacy prices for new purchases. All advertised paid prices are denominated in USD and exclude VAT or other applicable taxes, which Stripe calculates and applies at Checkout using `tax_behavior: exclusive` Prices. The complete catalogue and allowance rules are specified by FR-BUS-01 in the Business contract. Replace deployed price references before archiving superseded prices; historical invoice/subscription facts remain readable.

**FR-BIL-07:** Hosted Checkout creation must reserve one durable attempt per organization before calling Stripe, reuse an open session, replay identical persisted parameters and an idempotency key after uncertain responses, and replace only a Stripe-confirmed expired session or a completed session whose exact subscription is provider-confirmed terminal. New sessions expire after one hour and request supported 3D Secure authentication. Owner/member limits are supplemented by organization and trusted-client-IP admission limits. Suspended accounts and accounts with non-terminal subscriptions cannot create another recurring subscription. Cancellation events must not erase newer ambiguous attempts.

**FR-BIL-08:** Paid Solo-to-Team upgrades must update the same Stripe subscription, preserving purchased extra-capacity quantity while changing both base and add-on Prices. Use immediate proration invoicing and payment-pending updates; do not grant Team before Stripe applies the paid update. Required payment authentication/recovery uses the same hosted invoice. Durable subscription-operation reservations serialize upgrades and capacity mutations, freeze provider parameters/idempotency, fence stale writes and retain uncertain outcomes. Never rotate an ambiguous charged operation on age; stop replay before Stripe can prune its key. Delayed webhooks read current subscription state and cannot revoke a replacement subscription or start base-plan dunning for a failed pending upgrade. These corrections shipped in core 1.19.0.

**FR-BIL-09:** Paid Team-to-Solo changes require owner confirmation of the renewal date, estimated monthly total/tax, retained purchased capacity and Team feature loss. Schedule both existing items on the same subscription at renewal without immediate proration or access loss. Serialize scheduling and cancellation with paid upgrades/capacity operations; persist exact requests, resume uncertain results and never age-rotate them. Cancellation releases only the exact owned pending schedule and preserves the subscription. Once a managed final phase has applied, a later explicit mutation may safely release that completed schedule before changing the same subscription. API, CLI and MCP share the domain service.

**FR-BIL-10:** (Supersedes the temporary 7-day first-purchase wait.) Verified owners may subscribe directly from Free or on Day 0 of a trial without a seven-day delay. Anti-card-testing protection is enforced through: (1) verified owner email gating (`403 email_verification_required`) plus clear Billing UI guidance; (2) Cloudflare Turnstile server-side verification (`https://challenges.cloudflare.com/turnstile/v0/siteverify`) on `POST /v1/auth/request-code`, `POST /v1/billing/checkout`, and `POST /v2/offers/checkout` (`400 turnstile_token_required`, `403 turnstile_verification_failed`, rejecting Cloudflare dummy test secret keys in `NODE_ENV=production`); and (3) strict hourly sliding-window checkout rate limits of 3 requests/hour per user account and 5 requests/hour per IP (`429 rate_limited` with `Retry-After`). The one-time no-card trial is unified at **14 days** across Solo, Team, and Business with 3-day and 1-day expiry reminders (`trial_ending_soon_3d_email`, `trial_ending_soon_1d_email`), mid-trial tier switching (`POST /v1/billing/trial/plan`, CLI `billing trial switch`, MCP `switch_trial_plan`) without resetting `trial_ends_at`/`trial_used_at` (with downgrade cleanup on lower-tier switches), and direct conversion from any active trial to any paid tier.

See `billing.md` (archived in `debugbundle-cloud`) and `/spec/system-emails.md` for the detailed source-of-truth design.

**FR-WEB-06:** Google sign-in is explicitly deferred until post-V1. Any social-auth expansion after GitHub must preserve the same first-party session-cookie model and must not introduce browser-stored long-lived bearer auth.

**FR-WEB-06:** UI primitives must be shadcn-based, reusable, support dark and light themes from the start, and consume icons through a shared wrapper layer.

**FR-WEB-07:** Project navigation and detail surfaces must expose sharing state clearly for both sides of collaboration. Shared-with-you projects and owner-owned projects that have active collaborators must both render a shared indicator, backed by project payload metadata that distinguishes `private`, `shared_by_you`, and `shared_with_you`.

**FR-WEB-07a:** Signed-in project pages use a descriptive name prefix followed by a stable, lossless encoding of the existing project UUID. Legacy UUID and previously named links resolve via the existing access checks and preserve the subpage, query and fragment. Project names and project URL keys are replaced with route templates in the app’s page views and diagnostic payloads.

**FR-WEB-07b:** A signed-in page change keeps the shell mounted. Project and analytics tab selection updates immediately. Shared pending content reserves space and only shows its skeleton after 300 ms of continuous loading. Responses from a previous project or account do not display in the new scope.

**FR-WEB-07c:** A short divider separates Documentation and Access tokens from the main sidebar links. Secondary entries use the same full-width sidebar rows. Documentation opens in a new tab and Billing is available from the account menu. The secondary group includes Internal when an existing operator access check confirms eligibility. The Internal area uses a shared verified-email prompt and offers independently authorised Analytics, Programmes & offers, and Maintenance sections. Existing operator deep links redirect to the corresponding section.

**FR-WEB-08:** In project settings and collaboration surfaces, role-based visibility must match server authorization: plain members do not see the members-management tab, receive only the resolved capture-policy preview, and do not see destructive settings sections; owner/admin callers receive the corresponding management affordances allowed by their role.

**FR-WEB-09:** Web list pagination displays the current page and exact filtered total page count. Incident inventory, Improvement inventory, Project inventory and Analytics opportunities append the exact available filtered count inline as `(x)`, retain it across cursor navigation, update it on refresh/filter changes and omit unknown totals. Shell headers contain navigation/title only; page actions align right in the description row through PageHeader, using the shared default button size and responsive wrapping. Text actions use the shared Button primitive with centered icons and labels; table Edit/Delete and capture-rule Pause/Enable actions use accessible icon buttons with tooltips. Paired Slack weekly report Edit/Delete actions use the same ghost variant. Enabled switches in their off state are distinguishable from disabled controls and contrast against surrounding surfaces in both themes. Section status/category badges follow their title inline to the right, with wrapping on narrow screens. The analytics-disabled settings action sits at the right of its callout title row and wraps at narrow widths.

Alert rules have no row-limit or page-size controls; load the API's supported
maximum of 100 rules automatically. Grouped deliveries use a reusable bottom-right
table footer with an immediate `Rows per page` selector (10/20/50/100, default 20)
beside the existing group/member navigation. Replace the top-of-table numeric
limit and Apply form. Changing grouped page size resets both cursor chains.
Incident logs use a compact level selector with common levels, contextual guidance
and an explicit custom-level entry that preserves exact logger names and casing.
Common choices apply immediately; All levels clears the filter. The shared footer
contains rows per page and, only when more than one page is known, Page N and
Previous/Next. This cursor-only endpoint does not expose a total page count.
Project Incidents, Improvements and Debug bundles tables use the same footer with
`Rows per page`, `Page N of X` and Previous/Next in one desktop row. On phones the
selector sits above the wrapping page/navigation row, with room for selected-row
bulk actions. Page-size changes reset cursor navigation. Their titles append the
exact filtered total `(x)`, retained across paging and refreshed with filters/data;
unknown totals are omitted. Use existing first-page count metadata without new
server routes or schema changes.
The same card/footer/count pattern applies to project Analytics Opportunities,
generated Analytics Bundles and Retained journey samples. Page wording and
Previous/Next are hidden for a single page across all these inventories; the row
selector remains. Footer Previous/Next buttons use compact arrows on phones,
retain accessible names and show text labels from the small-screen breakpoint
upward. Exact bundle/sample counts are additive first-page opt-ins, using the
same authorised filters (including sample tags and unexpired artifacts).
Default and cursor responses retain their existing keys. CLI and ordinary MCP
share count-aware clients with one read-only fallback for strict older servers.
Dashboard Incidents today, workspace Incidents, Improvements (including Weekly
reviews), and both workspace Analytics inventories use the same footer and title
totals. Dashboard's Projects table is excluded. Preserve Dashboard's local-day
attention filter and ten-row default. Returning to a visible dashboard tab
rechecks the summary cards and incident table in the background. The incident
card and table share the same exact count. Keep loaded data on transient
refresh failures and let explicit table navigation take precedence.
Weekly reviews reads the existing
authorised metadata pages (50 per request, at most 100 requests, cancelled between
pages on scope/unmount), counts unique returned reviews only after the complete
read succeeds, and pages that retained history locally. Failed/incomplete reads
never supply a total. Selectable Incident and Improvement tables use the shared
shadcn checkbox. Their bulk-action bar and header select-all checkbox appear only
after a visible row is selected and disappear when selection clears or leaves
the page. The header shows a mixed state for partial selection and selects or
clears the visible page. The top bar retains count/actions without redundant
Select all/Clear selection text buttons. Existing permissions, filters,
selections and review-generation consent remain authoritative.
Organisation People shows the same small cached profile avatar and initials
fallback beside the email as project members. Avatar metadata is an explicit
read opt-in; default People responses retain their shape and avatar bytes
require current organisation-administrator access to that retained person.

**FR-WEB-10:** An explicitly opted-in local UI preview must populate the ordinary dashboard and related review surfaces with synthetic data. Simulated edits are held in memory, never forwarded to real services, and reset on preview restart. The preview is development-only, loopback-only, excluded from production builds, and disables frontend telemetry.

`make dev-review` starts the full local Compose stack plus the private app and
public referral previews under one `debugbundle` project. The public fixture uses
an isolated disposable database and loopback port 3004, independently of the real
app API on 3003. Startup waits for readiness and preserves existing local app data;
adopting legacy standalone review containers preserves their synthetic records.

Billing preview includes Free/Solo/Team/Business, month/year and paid/complimentary/
trial-day-1/trial-day-8 fixtures through existing form primitives. Ordinary paid
offer dialogs support upgrades after confirmation and reductions/interval switches
at simulated renewal, retaining extra capacity. Local cancellation can simulate
returning to Free. Private scenario controls never enter production bundles or
change real accounts. Synthetic quotes/payment results do not qualify provider
tax, payment authentication, invoice or portal behaviour.

**FR-WEB-11:** Primary asynchronous create/save forms show request-specific pending feedback using the shared button pattern: visible spinner, accessible busy state and disabled submission until completion. Validation/permission-disabled buttons must not look busy. Project/token/invitation/probe creation prevents overlapping submits, retains failed drafts and supports retry. Project notification settings use the existing collapsible section pattern, closed by default; account notification settings remain expanded.

**FR-WEB-12:** Failed initial browser-session and billing reads must show an explicit, accessible error and bounded user retry using existing components. An unavailable session read is not proof of sign-out. Retry must not overlap session/bootstrap requests, discard established session or billing state, clear an unverified Checkout return, or create a new purchase. Loading labels beside conditional icons retain stable element boundaries when browser tools replace text nodes; translation stays enabled and unrelated errors are not suppressed.

**FR-WEB-13:** Revalidate an established browser session on visible window focus and tab visibility return through an uncached, cookie-backed session read. Coalesce overlapping reads without unmounting the current page. Confirmed session loss, including shared management routes' `401 invalid_member_token`, clears local identity/CSRF state and returns protected routes to login with one session-expired toast. Network/server failures preserve the session; late session reads cannot restore an invalidated identity or overwrite a newer sign-in/sign-out. An available app update uses the existing shared toast and Reload action, with no timeout or manual dismissal until reload; the post-reload changelog notice remains temporary.

**FR-WEB-14:** Browser sessions renew automatically during foreground activity, with a seven-day inactivity deadline and a non-renewable thirty-day maximum from original sign-in. Server-side authentication enforces both deadlines. An explicit cookie/CSRF/app-Origin renewal endpoint atomically extends only active, unrevoked sessions with unsuspended membership/organization; it cannot revive an expired session or reset its creation time. Trusted foreground input and visible focused tab return trigger bounded renewal; passive API reads, polling, hidden tabs and timers do not. Sign-in sets the HttpOnly cookie's fixed absolute deadline; renewal never rewrites cookies. CLI/MCP access tokens and SDK project tokens retain their existing policies.

**FR-WEB-15:** Repeated signed-in dashboard management reads share a bounded,
session-scoped memory cache and coalesce identical requests. Settings writes
invalidate affected reads. Returning to a visible dashboard refreshes live
counts and check status, while historical data has a longer freshness window.
Management-read throttling respects `Retry-After` within the active session.

The preview includes all primary dashboard and project pages, including webhooks/deliveries, tokens, members/invitations, billing/capacity, probes, weekly reports, analytics flows/funnels/journeys/artifacts, and public status settings/options/preview/publication. Public status links stay on the current loopback preview origin; selections are explicit and new checks stay private. Project/check fixtures and newly created records use valid UUIDs, preserving strict production form schemas. Mock credentials cannot authenticate with a real installation; mock checkout and provider setup links stay local. Webhook read failures leave a retryable error state, retain independently available endpoint/history data, and ignore results from an unmounted or previous project view.

### 1.12 Auth & Identity

**FR-AUTH-01:** Account → Projects → Members hierarchy. Account is billing/ownership unit.

**FR-AUTH-02:** Three identity classes: human users, agent members, project runtime identities.

**FR-AUTH-03:** Three auth artifacts: User Sessions (web interactive use), Project Tokens (SDK write, project-scoped), and Access Tokens (formerly Member Tokens; CLI/API/MCP read/manage within token scope and current user permissions). The public naming change preserves existing credentials, member-token identifiers and interfaces; see `contracts/member-token-scopes.md`.

**FR-AUTH-04:** Browser auth: first-party passwordless email-code flow for both signup and login, plus GitHub OAuth. Redeeming a valid email code creates the account when needed, creates the browser session, and marks the email as verified. Verified email is required before first member token creation in the web app and before enabling billing or inviting members.

**FR-AUTH-04a:** Owner-scoped browser account deletion must require two explicit confirmations before any destructive work begins: the exact phrase `Delete my account`, followed by a six-digit email OTP sent to the signed-in account email address. Deletion must fail closed when the phrase is wrong, the OTP is wrong or expired, or email delivery for the OTP is unavailable.
On success, account deletion removes the user identity from every remaining organization membership and shared-project collaboration as part of deleting the user account. If the same user is still the sole owner of a different organization, or still owns any project in a different organization, the delete must be blocked until ownership is transferred or that organization/project is deleted.
DebugBundle must preserve anonymized account-level aggregate usage metrics and required payment/provider-retention records after account deletion while still deleting product/debugging payload data on schedule.

**FR-AUTH-04b:** Browser redirect callbacks controlled by external providers, including GitHub sign-in, GitHub App setup, and Slack OAuth, must validate every consumed or security-relevant query field and strip unknown query fields before domain logic runs. Malformed or duplicated consumed fields must fail closed. Signed provider webhooks are outside this compatibility rule and retain their signature and payload validation requirements.

**FR-AUTH-04b:** Project and account deletion persist owned object cleanup
obligations in the same transaction as owner deletion. Cleanup survives row
removal and worker restarts. It honours writer deadlines, retries bounded
batches and keeps evidence of the final empty scan. Existing privacy-safe
aggregate and required payment retention follow FR-AUTH-04a.

**FR-AUTH-05:** Agent-assisted signup flow supported (agent orchestrates, human completes trust step).

**FR-AUTH-06:** Fixed project roles are Owner (billing owner, destructive project authority), Admin (current project-local collaborator/configuration/automation management), Member (current operational data/writes without administrator powers), and Viewer (read-only). Business adds fixed organisation Owner/Admin/Member with explicit selected/all-project grants as specified in FR-BUS-02. Org Admin cannot bill, transfer ownership, delete the account or administer Owner/peer Org Admins. No custom-role engine.

**FR-AUTH-07:** Agents modeled as project members (no separate permissions model).

**FR-AUTH-08:** Anti-abuse: email-code verification (see FR-AUTH-04), rate limiting (see NFR-RATE-\*), signup throttling, and CAPTCHA on browser email-code requests.

**FR-AUTH-09:** Project-sharing invite model: project owners and project admins can invite collaborators to a specific project by email. Invited identity accepts via link into their own DebugBundle account. Collaborator roles are `admin`, `member` and `viewer`. Agent members may still be added through direct member-token generation without email invite.

**FR-AUTH-10:** Legacy project access remains ownership or active explicit project membership. Shared project access never implies another project's access. Business can explicitly grant organisation-wide access under FR-BUS-02; only that grant includes future projects. Legacy token authority remains ownership/direct-sharing and cannot expand through new inherited grants.

**FR-AUTH-10a:** Collaborator-management surfaces are admin-only. Plain members must not be able to list pending invites, invite collaborators, resend or cancel invites, change collaborator roles, remove collaborators, or see the members-management surface in the web app. A verified owner or admin with write authority can resend an unexpired pending invite from the Members page, API, CLI or ordinary MCP. Recheck current access, plan and seats under the invitation write locks. Apply the organization send limit and a 60-second cooldown from creation or rotation. Rotation invalidates the old link and renews the seven-day expiry while preserving invitation identity, recipient and grant.

**FR-AUTH-10b:** For project-scoped automation resources that members may create in shared projects, including alert rules, webhooks, and GitHub dispatch rules, owner and admin may manage every resource while member-role collaborators may mutate only the resources they created themselves.
When a collaborator is removed from a project or leaves a shared project, DebugBundle must remove only that collaborator's project-scoped automation resources for that project, including alert rules, webhooks, and GitHub dispatch rules. Project resources owned by other collaborators or the project owner must remain.

**FR-AUTH-11:** Member-authorized API operations must accept either a valid browser session or a valid member token. After principal resolution, both auth paths must run through the same authorization and domain logic. Scoped member-token permissions intersect live user access under FR-BUS-03, so a restricted token may intentionally allow less than a browser session.

**FR-AUTH-12:** CLI and MCP must reuse member-token auth through the API. The SPA must use cookie-backed sessions. SDK ingestion must use project tokens only.

**FR-AUTH-12a:** Optional project-token browser origin allowlists must be available from the dashboard, API, CLI, and MCP creation surfaces. The allowlist is abuse reduction for direct/static browser ingestion only, rejects requests without a matching `Origin`, and must not be documented or treated as a secret boundary.

**FR-AUTH-13:** GitHub CLI bootstrap must be additive, not a replacement for browser auth. The existing email-code and browser GitHub session flows remain the primary interactive path for humans without GitHub accounts or without local CLI access.

**FR-AUTH-14:** GitHub device flow must be server-mediated: the CLI talks to DebugBundle, DebugBundle talks to GitHub, and successful approval must result in a normal DebugBundle member token issuance rather than a separate credential type.

**FR-AUTH-15:** Successful authentication with an active project token or member token must advance that token's `last_used_at` metadata. Implementations may coalesce writes for frequently used tokens, but a token whose `last_used_at` is `NULL` must be updated on its first successful authentication. Unknown, revoked, and expired tokens must not be marked as used.

### 1.13 Email System

**FR-EMAIL-01:** Transactional and product-critical lifecycle emails only: email sign-in codes, account-deletion OTPs, security alerts, billing events, invites, weekly reports, and mandatory operational owner notifications listed in `/spec/system-emails.md`.

**FR-EMAIL-02:** Provider abstraction (interface) with AWS SES as the default provider and support for alternate transports behind the same interface.

**FR-EMAIL-03:** Sender addresses: `noreply@`, `notifications@`, `security@` at debugbundle.com.

**FR-EMAIL-04:** DNS: SPF, DKIM, DMARC required.

**FR-EMAIL-05:** User-configured operational alert email should stay low-noise: Free uses minimal alert email, and paid plans (Solo+) may add configurable operational alerts. Mandatory system emails from `/spec/system-emails.md`, including allowance and retention notices, apply across tiers.

**FR-EMAIL-06:** Email templates must use simple HTML with plain-text fallback. React email optional for future enhancement. No marketing template systems.

**FR-EMAIL-07:** Anti-spam guardrails: throttle or dedupe repeated system notifications, use digest emails instead of frequent sends for bursty user-configured alert emails, and prioritize webhook/Slack over email for configurable operational alerts. Critical emails (email sign-in codes and security alerts) must not silently fail.

**FR-EMAIL-08:** Optional daily incident email uses a saved local HH:mm and IANA timezone while other channels retain independent live delivery. Include new/reopened incidents matching enabled email rules and still unresolved at delivery; skip empty digests and unchanged repeats. Availability incidents bypass daily batching; explicit off/pause may silence them, with an opt-in health exception for pauses. Durable metadata-only queues recheck recipient policy, destination and retained membership, coalesce missed windows, fence claims and bound retries. DST sends once per local day, at the first occurrence of a repeated time or the first valid minute after a skipped time. Optional weekly reports respect off/pause; mandatory system email remains enabled.

### 1.14 Project Profile

**FR-PJS-01:** A project represents one jointly investigated system and shared access/policy boundary. Installation guidance defaults to reusing one project per system across repositories, with separate projects for different access or privacy policies. Logical services represent its applications/processes, with stable definition IDs, optional repository context and environment-specific instances. Preserve the existing public `service_id` meaning and every installed writer. A service repository/root overrides the project default; several services may share a repository. Local repository profiles describe their own subset without overwriting remote services. See `spec/project-service-consolidation.md`.

**FR-PJS-02:** Owners may consolidate explicitly selected active projects in the same account with matching effective access and compatible settings. API, CLI and ordinary MCP expose side-effect-free preview, checked/idempotent apply, status, verification, resume and pre-cutover cancellation through shared domain services. Conflicts and unsupported sizes block apply with actionable codes. No Product/Group abstraction, Business-tier requirement, migration wizard, implicit policy reconciliation or force bypass.

**FR-PJS-03:** Consolidation preserves IDs, immutable bytes/keys, grouping lineage, original scopes, origins, deduplication, usage claims, privacy/retention and integration exposure. Existing source and destination tokens never gain scopes; old reads remain origin-scoped and unsafe old management calls return a canonical-routing conflict. Atomic cutover fences concurrent writers; operation recovery distinguishes failure before commit from committed-but-unverified state. Keep a compatible rollback runtime before enabling merge.

**FR-PJS-04:** Agent-assisted adoption uses a secret-free manifest, explicit authorised repository roots, reviewed diffs and compare-before-write checks. Preserve custom configuration, permissions and local evidence; reject symlink escapes and concurrent edits. Report server, repository and deployed-runtime completion separately. Consumer-product edits, release and live consolidation require their applicable separate authorisation.

**FR-PROF-01:** `.debugbundle/profile.json` — structured architectural description (v1 schema: profile_version, project, services, infrastructure, critical_paths, repo, developer_workflows, debugbundle).

**FR-PROF-02:** Generated during `debugbundle setup` via two-phase profile generation: (1) **Static detection** — `setup` scans the repository using deterministic file analysis (package.json, pyproject.toml, composer.json, docker-compose.yml, CI configs, workspace configs) to auto-populate languages, frameworks, services, infrastructure, and build commands. This produces a usable profile immediately without any agent. Profile carries a `validation_status` field (`static-analysis-only` or `agent-validated`). (2) **Agent enrichment** — the `.agents/skills/debugbundle/SKILL.md` includes a "Profile Validation" task that teaches any AI agent to deepen the profile (critical paths, route ownership, service boundaries, architectural context). The agent can run this immediately after setup or at any later time.

**FR-PROF-03:** `.debugbundle/local/connection.json` — delivery policy per environment, cloud connection metadata.

**FR-PROF-04:** `.agents/skills/debugbundle/` — agent skill per agentskills.io spec (SKILL.md with YAML frontmatter, references/, assets/, evals/).

**FR-PROF-05:** `.debugbundle/bundles/` — local bundle artifacts organized by origin (`local/` for locally processed, `cloud/` for cloud-fetched cache). `.debugbundle/local/events/` — raw SDK file-transport events. `.debugbundle/local/state.json` — processing watermark.

**FR-PROF-06:** Profile validation via `debugbundle profile validate`.

**FR-PROF-07:** Profile exists for all tiers; Paid tiers use it for deeper cloud-automated analysis.

**FR-PROF-08:** `debugbundle setup` must update or create a DebugBundle-specific section in the repository's `AGENTS.md` if it exists, pointing to `.agents/skills/debugbundle/SKILL.md`.

**FR-PROF-09:** The Project Profile must be updated when relevant architecture changes occur (new service, deployment target change, database change, critical path ownership change, build/test command change). `debugbundle doctor` should warn when `last_reviewed_at` exceeds a staleness threshold and report `validation_status`.

**FR-PROF-10:** `debugbundle setup` must generate `.agents/skills/debugbundle/SKILL.md` per the agentskills.io specification that teaches AI agents how to: use the DebugBundle CLI/MCP, fetch and analyze bundles, run reproduction artifacts, validate the project profile, evaluate repeated low-value incidents for scoped capture-rule or path-scoped client-error capture-policy handling, and auto-trigger DebugBundle workflows when the user reports a bug or issue.

**FR-PROF-11:** The agent skill is placed at `.agents/skills/debugbundle/` following the agentskills.io specification. Old locations (`.debugbundle/skill/`, `skills/debugbundle/`) are removed.

**FR-PROF-12:** The AGENTS.md section written by `debugbundle setup` must instruct agents to: (a) check DebugBundle for existing incidents before investigating bugs, (b) read `.agents/skills/debugbundle/SKILL.md` for the full debugging workflow, (c) use `debugbundle inspect` / MCP `get_bundle` when a user reports an issue, (d) run reproduction artifacts from `.debugbundle/bundles/local/reproductions/` before proposing a fix, (e) invoke `debugbundle doctor` to validate local setup when debugging connectivity issues.

**FR-PROF-13:** Generated and portable DebugBundle skills plus MCP/OpenClaw publication metadata must use truthful, capability-first discovery language for runtime error reporting, crash reporting, incident reporting and response, live-app/production monitoring, health checks, debug bundles, and product analytics. Monitoring and observability language must be explicitly scoped to runtime failures, customer-facing incidents, and endpoint health; DebugBundle must not be represented as a generic infrastructure-monitoring platform. The portable source under `apps/mcp/clawhub/debugbundle/` remains shared by ClawHub and Smithery Skills, while MCP package/registry metadata remains suitable for Claude and other MCP clients.

ClawHub directory acceptance requires at least five of the seven configured capability queries to rank in the top 10. Every individual result and the aggregate minimum remain recorded, including misses. Exact-version security and native installation are independent mandatory gates; directory coverage cannot override them. See `rules/release-governance.md` and AC-OPENCLAW-05.

### 1.15 Verification System

**FR-VER-01:** Local verification: send synthetic event → confirm ingestion → confirm bundle generation → confirm CLI retrieval.

**FR-VER-02:** Production verification: confirm deployed instrumentation is alive (synthetic tagged events, passive verification, webhook/alert verification).

**FR-VER-03:** Synthetic events clearly marked with `verification: true`, `verification_type` field.

**FR-VER-04:** `debugbundle smoke` — lightweight end-to-end check for CI/deployment hooks.

### 1.16 Documentation

**FR-DOC-01:** Documentation is a first-class product interface (human and machine-readable). Pricing and alert guides must describe channel availability accurately: email, Discord and custom webhook alerts are included on every plan within shared delivery allowances; Slack integration requires Team or Business. Promotional copy names Discord alerts without a delivery-mechanism qualifier; connection details belong in setup instructions.

**FR-DOC-02:** Machine-readable artifacts: OpenAPI spec, JSON schema for bundle/webhooks, CLI JSON output schema, MCP tool schema.

**FR-DOC-03:** Documentation versioned alongside product (docs/v1/, docs/v2/).

**FR-DOC-04:** `llms.txt` for LLM/agent discovery.

**FR-DOC-05:** Documentation types: Concept Docs, API Reference, CLI Reference, Webhook Reference, MCP Reference. Each type must follow its own structural template.

**FR-DOC-06:** Documentation must be generated from source where possible (API routes → OpenAPI, webhook payloads → JSON schema, CLI commands → command definitions). Prevent documentation drift.

**FR-DOC-07:** Documentation examples must be validated automatically against their schemas (API examples match OpenAPI, webhook examples match JSON schema, CLI examples execute successfully).

**FR-DOC-08:** Repository must include example bundle artifacts (`examples/bundle.failure.json`, `examples/bundle.improvement.json`) for agent and developer reference.

**FR-DOC-09:** Documentation must include a dedicated agent workflows section explaining automation patterns (e.g., webhook → fetch bundle → analyze → open PR, support ticket → activate probe with trigger token → share link with user → capture diagnostic data on reproduction).

**FR-DOC-10:** The public marketing, docs, and blog surface must ship as a single statically exported Next.js app. Docs must live under `/docs`, blog must live under `/blog`, Fumadocs must power both content surfaces, and the final build must be deployable to S3 + CloudFront with no Node.js server requirement.

**FR-DOC-11:** The static public site must preserve SEO-friendly behavior via standard Next.js metadata, sitemap, robots, canonical URLs, clean route structure, and one shared 1200×630 Open Graph/Twitter image across marketing, legal, `/docs`, and `/blog` pages. The authenticated app entry point must provide baseline description, canonical, icon, theme, and social-preview metadata while remaining explicitly `noindex, nofollow`.

**FR-DOC-11a:** Unknown public-site page and asset URLs must return HTTP `404`, using the exported site-styled HTML error page rather than storage-provider XML or a successful homepage fallback. The error page must provide working recovery links, declare `noindex`, omit a valid-page canonical, and remain outside the sitemap. Static-host deployment must configure missing-object handling, use bounded short error caching, and verify missing-route responses after publication. This applies only to the public static site, not authenticated app/API authorization failures.

**FR-DOC-12:** The private website implementation must not restrict access to published documentation or require private-repository access for public product builds. Documentation, examples, and generated reference artifacts remain Apache-2.0. Maintainers must pair handwritten site documentation changes with related core/SDK changes; public contributors may supply documentation corrections through public issues and PRs. See `spec/licensing.md`.

**FR-DOC-13:** Public support chat must load its third-party provider only after an explicit chat activation. Rendering, hydration, hover, scroll, timers and existing provider cookies must not initialise it. Preserve one loader/session during client navigation, contain failures with bounded loading feedback and retry/email recovery, and disclose the lifecycle on the privacy page. The homepage hero image must be discoverable in the initial exported HTML with high fetch priority without preloading it on unrelated pages. Source/build checks do not establish hosted Lighthouse scores or provider acceptance.

**FR-DOC-14:** All maintained SDKs must follow the documentation and example pattern in `contracts/sdk-interface.md` §14: canonical catalogue order, uniform package columns, matching concise install/initialize examples, and guides/readmes ordered Installation → Initialize → Integrations → First-event verification → Configuration. Preserve required runtime differences, public anchors, explicit delivery modes and bounded lifecycle guidance. Automated checks must detect missing SDK examples and cross-surface drift. See `sdk-documentation-alignment.md` (archived in `debugbundle-cloud`) for the current applicability record.

### 1.18 Onboarding & Installation

**FR-ONB-01:** Installation documentation must offer two paths: (a) **Agent-driven** — provide a ready-made prompt/instruction the user gives to their AI agent, which then runs `debugbundle setup` to detect runtimes, install SDKs, generate scaffold, create agent skill, and configure transport; (b) **Manual** — traditional step-by-step CLI commands. See `local-first-onboarding.md` (archived in `debugbundle-cloud`).

**FR-ONB-02:** The agent-driven installation path must result in the agent: installing the SDK package, running `debugbundle setup`, reviewing the generated profile, and optionally validating it — so the agent has full context of what DebugBundle is and how to use it. `debugbundle setup` is the single entrypoint for both humans and agents. `debugbundle init` is an internal function, not a user-facing command.

**FR-ONB-03:** After setup (either path), documentation must include a "Step 2" ready-made prompt that teaches the agent to read `.agents/skills/debugbundle/SKILL.md`, understand the project profile, and activate DebugBundle workflows when runtime or captured operational evidence is relevant (check incidents for qualifying runtime/production issues, use bundles for debugging, and inspect source/tests first for deterministic local UI, layout, copy, calculation, refactor, or test-only issues).

**FR-ONB-04:** The `.agents/skills/debugbundle/SKILL.md` must follow the agentskills.io specification with YAML frontmatter and progressive disclosure. Must be discoverable by all major AI agent frameworks (Codex, GitHub Copilot, Cursor, Cline, Claude Code, custom MCP clients). No protocol coupling — skill files are plain Markdown with structured sections.

**FR-ONB-05:** `debugbundle setup` must support local-only mode (no cloud account required) as the default starting point. Cloud connection via `debugbundle connect` is an upgrade path. See `local-first-onboarding.md` (archived in `debugbundle-cloud`) for the full onboarding flow.

**FR-ONB-06:** `debugbundle setup` must manage `.gitignore` entries for `.debugbundle/local/events/`, `.debugbundle/local/state.json`, and `.debugbundle/bundles/`.

**FR-ONB-07:** The signed-in dashboard must introduce a new empty workspace with a dismissible welcome modal focused on copying a credential-free agent setup prompt and opening Access tokens. A compact reminder above the account menu tracks active Access token creation, the first accessible workspace project and receipt of an incident. Optional analytics, Smart Improvements and Reports steps follow actual plan/role eligibility and never enable themselves. Setup remains reopenable from the account menu after dismissal or completion. This is dashboard guidance only: CLI, authentication, token permissions and feature enablement workflows remain unchanged. See Dashboard welcome and setup.

### 1.17 Weekly Project Digests

**FR-RPT-01:** Weekly email/Slack digest of bundles generated (by type), new incidents, resolved incidents, regressions, and top spiking incidents. The customer-facing feature is named **Weekly project digest**, distinct from the broader saved Reports feature. Email/Slack settings, actions, notices and digest email subjects use digest wording; public `weekly-report` API, CLI and MCP identifiers and saved schedules remain compatible. Digest summaries, count labels, spike headings and occurrence counts use singular wording for one item and plural wording for zero or multiple items in plain text and HTML, including combined project summaries. A single incident opened during the week is described as "the only incident", never "all 1".

**FR-RPT-02:** Weekly report enablement is project-scoped. Project owner/admin settings must be able to enable or disable email weekly reporting for a project, configure up to 3 recipients, and choose day/hour/timezone.

**FR-RPT-03:** Email weekly reports due for the same recipient set and weekly window should be combined into one email with per-project sections. Slack weekly reports remain project/channel scoped.

**FR-RPT-04:** New projects must create one enabled default email weekly report for the project owner. Browser-created projects use the browser timezone for that default schedule; non-browser creation paths fall back to UTC. A project may have at most one email weekly report channel.

**FR-ONB-07a:** Hosted setup offers optional notification guidance separately
from capture verification. Health-check create/edit previews which enabled
rules match new and repeat outages for the selected scope, severity and current
notification policy. Unknown coverage, pauses and off states are explicit.
A coverage read never provisions credentials, creates incidents, queues deliveries
or subscribes a destination.

### 1.18a Event Classification & Capture Policy

> This section defines the authoritative event classification model, per-tier capture defaults, billing semantics, project-level capture presets, and surfacing rules. It supersedes any prior assumptions about flat per-event billing.

#### Event Classes

All eight canonical event types (FR-SDK-05) are assigned to one of three event classes:

| Event Class                 | Event Types                                                                                                                                                                                                                                                                                | Purpose                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| **A — Incident Signals**    | `backend_exception`, `frontend_exception`, qualifying `log_event` (`error`/`fatal`/`critical`), first-party `request_event` matching the preset-specific immediate request-failure set (`minimal`: 5xx only; `balanced`: 5xx plus 408/423/424/425/429; `investigative`: balanced plus 409) | Events that create or materially update incidents. The primary product value.                          |
| **B — Context Signals**     | `request_event` values outside the preset-specific immediate request-failure set (as request snapshot), `frontend_breadcrumb`, non-incident-eligible `log_event`, `deploy_metadata`, probe data flushed alongside errors                                                                   | Events that enrich an incident but do not independently create one. Context travels with the incident. |
| **C — Operational Signals** | `error_suppressed`, standalone `probe_event`                                                                                                                                                                                                                                               | Events that exist to operate the platform, not to represent user-facing failures.                      |

**FR-EVT-01:** Every event persisted through ingestion must carry an `event_class` classification (`incident_signal`, `context_signal`, or `operational_signal`). Classification is determined at the worker normalization stage based on event type and project capture policy.

**FR-EVT-02:** Free tier billing must primarily meter Class A (incident signal) events. Class B and Class C events must not count against the primary `monthly_raw_ingested_events` allowance on Free. On paid tiers, Class A and Class B events count against the allowance; Class C operational signals are excluded on every tier.

**FR-EVT-02a:** Hosted allowance enforcement must make every whole unit in the active tier-and-capacity limit usable. A valid operation that brings usage exactly to the limit is allowed; only work beyond the limit is rejected or suppressed. When a debug or analytics ingestion batch exceeds the remaining monthly allowance, the API must admit eligible events in input order through the exact remaining boundary, return indexed quota errors only for the surplus, and leave events excluded from that meter unaffected. Atomic admission serialises billable work across the organisation and uses durable operation identities to prevent repeat charges. A provisional reservation is included in available capacity until durable acceptance or reconciliation. Legacy writers retain the prior no-margin behaviour during migration and may show a small concurrent overage until all writers use atomic admission. A limit-reached notification must never report usage below its limit.

**FR-EVT-03:** The worker must only create or materially update incidents directly from Class A events. Class B events attach as context to existing incidents (via `trace_id` or time-window correlation), but unpromoted contextual `request_event` records, including repeated `4xx` responses, must not open or update a normal `request_failure` incident. Class C events are stored for operational visibility but never create incidents.

#### Capture Presets

**FR-EVT-04:** Each project must have a `capture_preset` field with one of three values: `minimal`, `balanced`, or `investigative`. The preset determines default capture behavior per event type.

| Preset          | Goal                                      | Exceptions | Logs        | Request Events                                                                                 | Breadcrumbs                              | Probe Events   |
| --------------- | ----------------------------------------- | ---------- | ----------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------- |
| `minimal`       | Protect quota, capture only real failures | On         | Error+ only | Immediate failures: 5xx only                                                                   | Local ring buffer + exception flush only | Buffer-only    |
| `balanced`      | Default hosted behavior                   | On         | Warning+    | Immediate failures: 5xx plus 408/423/424/425/429                                               | Local ring buffer + exception flush only | Paid-tier only |
| `investigative` | Short-term deep debugging                 | On         | Info+       | Immediate failures: balanced set plus 409, with optional broader request capture via overrides | Optional standalone                      | Paid-tier only |

**FR-EVT-05:** New hosted projects must default to the `balanced` preset. Presets are changeable by the project owner via API, CLI, MCP, and web app (interface parity per INV-5). Existing projects retain their persisted preset across upgrades; changing this default must never rewrite an installed project's policy implicitly.

**FR-EVT-06:** Each project may override individual capture dimensions beyond the preset via advanced controls:

- `capture_logs`: `off | warning | error | info`
- `capture_request_events`: `off | failures_only | filtered | all`
- `capture_breadcrumbs`: `local_only | exception_only | standalone`
- `capture_probe_events`: `buffer_only | standalone_when_activated`
- `immediate_client_error_statuses`: `number[] | null` where `null` means `use preset default`, `[]` means explicit `none`, and values are deduped ascending HTTP `4xx` statuses limited to 12 entries
- `immediate_client_error_path_rules`: `{ status_code: number, path_pattern: string, methods?: string[] }[] | null` where `null` means `use preset default`, `[]` means explicit `none`, values are limited to 25 rules, `status_code` must be `4xx`, `path_pattern` must start with `/` and may use only a terminal `*` wildcard, and `methods` is an optional deduped HTTP method allowlist

Advanced controls are optional. When unset, the preset's defaults apply. The initial preset defaults for `immediate_client_error_statuses` are `[]` for `minimal` and `balanced`, and `[401,403,409,422]` for `investigative`. The initial preset default for `immediate_client_error_path_rules` is `[]` for every preset. The `capture_preset` field and advanced controls together form the **project capture policy**.

**FR-EVT-06a:** Every project includes six default-on, individually toggleable built-in **Noise Shield** controls stored in `capture_policies.noise_shield` and surfaced across API, CLI, ordinary MCP, and Web UI (`filter_bots_and_crawlers`, `filter_browser_extensions`, `filter_opaque_script_errors`, `filter_browser_quirks_and_legacy`, `smart_resource_filtering`, `demote_rate_limit_429`). Explicit manual capture rules always take precedence over Noise Shield (allowing `allow` carve-outs and custom thresholds). Noise Shield drops non-actionable noise before persistence with `noise_shield_dropped`, demotes known third-party trackers, low-priority preloads/fonts/icons, HTTP `429` responses, and security-relevant bot `4xx` requests to `context_signal` so `Project → Security` tracking remains intact without opening operational incidents, and thresholds visible first-party resource errors (3 distinct sessions for code/styles, 5 for media within 15 minutes; immediate alerting when passive `PerformanceResourceTiming` confirms HTTP ≥ 400). Server-only `noise_shield` settings are omitted from `GET /v1/sdk/config` to preserve backwards compatibility with installed SDKs. Filtered counts and latest safe sample titles are recorded in bounded UTC daily rollups and exposed as 7-day stats on `GET /v1/projects/{id}/capture-policy`.

**FR-EVT-07:** SDKs must respect the project capture policy. The `GET /v1/sdk/config` response must include the resolved capture policy so SDKs can gate event emission client-side. For interactive management, `GET /v1/projects/{id}/capture-policy` must return the resolved policy to any authorized project viewer, but raw override state is returned only to owner/admin edit flows so plain members receive a preview-only view without edit provenance. When the SDK's local config conflicts with the server-side policy, the more restrictive setting wins.

**FR-EVT-07a:** Projects may define manual capture rules that match structured event evidence and apply one of three actions: `demote`, `sample`, or `drop`. Capture rules are project-owned, durable, audit-worthy decisions and must be available through API, CLI, MCP, and web. SDK config (`GET /v1/sdk/config`) must include active, unexpired rules so SDKs can enforce locally when supported. Browser SDKs must apply `demote`, `sample`, and `drop` locally when possible. Node SDKs must apply local `drop` and sampled-out `sample` outcomes before buffering. Other SDKs may rely on server-side enforcement until local parity is implemented.

**FR-EVT-07b:** Browser capture-rule matchers may constrain `browser_event.page.visibility_state`, `browser_event.page.ready_state`, `browser_event.target.tag_name`, and the bounded target attributes `rel`, `as`, `type`, `media`, `cross_origin`, `async`, `defer`, and `integrity_present`. Requested fields use exact normalized matching and fail closed when evidence is absent. Until installed SDKs understand these predicates, rules that use them stay out of SDK config and are evaluated only by authoritative hosted ingestion so an older client cannot silently broaden a demote or drop decision.

**FR-EVT-07c:** Every browser resource incident with retained bundle evidence must expose explicit, confirmation-required context/drop controls independent of provider recognition. Complete evidence scopes new rules to exact resource host/path/type, service, environment and captured opacity; incomplete evidence falls back to the incident's versioned fingerprint with every available service/environment restriction. A bounded, documented provider catalog improves names and guidance only, never capture defaults, severity or fingerprints. Authentication, application assets and unknown dependencies retain explicit controls with cautious wording. Existing hidden-preload suggestions and installed rules remain compatible; a matching pre-existing resource rule without the new type predicate is surfaced without rewriting or duplicating it.

**FR-EVT-07d:** Threshold capture rules support `threshold_count_mode` (`events` default, or `distinct_sessions` using a privacy-safe SHA-256 session hash) evaluated across out-of-order arrivals via a sliding window. Non-resource `frontend_exception` normalization groups across routes using `v4` fingerprints (emitting `v1`–`v3` aliases for backwards-compatible lookup), and `request_event` normalization uses `route_template ?? path` while scrubbing high-entropy mixed-case token path segments into `{param}`.

**FR-EVT-08:** The ingestion API must enforce plan-level capture rules server-side. If a project sends event types disallowed by its capture policy (e.g., standalone `request_event` with `response_status: 200` on a `minimal` Free project), the API must reject those events with a structured reason (`capture_policy_rejected`) rather than silently accepting and billing them. First-party request events in the preset-specific immediate request-failure set, the project's resolved `immediate_client_error_statuses` set, or a matching `immediate_client_error_path_rules` rule are incident-critical and must be accepted even when `capture_request_events` is narrowed; 5xx request failures are immediate under every preset.

**FR-EVT-08d:** The ingestion API and worker must enforce active capture rules server-side as a backstop. Matching `drop` rules reject events before persistence with `capture_rule_dropped`. Matching sampled-out `sample` rules reject events before persistence with `capture_rule_sampled_out`. Matching `demote` rules and sampled-in rules with `sample_event_class: "context"` must store the event as `context_signal` so it cannot create, reopen, regress, alert, dispatch webhooks, or dispatch GitHub automation. When an active rule matches an exact incident fingerprint, ingestion must derive that fingerprint with the same versioned canonical normalization used by worker grouping before evaluating the rule; it must not trust a client-supplied fingerprint.

**FR-EVT-08a:** Browser SDK network capture must promote first-party `fetch`/`XMLHttpRequest` responses that match the preset-specific immediate request-failure set, the resolved `immediate_client_error_statuses` set, or a matching `immediate_client_error_path_rules` rule to standalone `request_event` payloads while still retaining the corresponding `network_request` breadcrumb for timeline context. First-party means same-origin/relative URL or a URL matched by trace-propagation allowlist. Under `minimal`, the preset contributes 5xx only; under `balanced`, it adds 408/423/424/425/429; under `investigative`, it further adds 409. Other first-party browser responses outside the current immediate set remain breadcrumb/context captures unless separately reported through an explicit request-event API.

**FR-EVT-08b:** The worker must not create request incidents from repeated contextual `4xx` request telemetry. Non-promoted `4xx` responses may be stored as context when capture policy allows them, but they remain telemetry only and do not cross an anomaly threshold into normal incidents. Operators who want a specific client-error route to open incidents must promote it through `immediate_client_error_statuses` or the narrower `immediate_client_error_path_rules` policy.

**FR-EVT-08c:** When a promoted request failure is accepted, the worker must enqueue a deterministic incident-grouping path keyed by project, service, environment, normalized route template, HTTP method, and response status. The resulting incident must surface as `request_failure` through existing retrieval, bundle, CLI, MCP, and web incident flows.

**FR-EVT-08e:** Common internet scanner routes such as WordPress, OWA, RDWeb, VPN, `/.env`, and autodiscover probes may remain stored as contextual request telemetry when accepted by capture policy, but must not open normal incidents as unpromoted `404` traffic. They can open incidents only when an operator explicitly promotes the exact status or a narrower status+path rule.

**FR-EVT-08f:** Project Improvements displays read-only post-deploy 404 review suggestions to authorised project readers when all request evidence is enabled. Authorised editors can open Capture policy from the evidence. Suggestions are independent of the hosted improvement entitlement and lifecycle. Link a verified successful literal route and at least three distinct, separated 404s within 24 hours after a matching deployment. Use the same physical origin, captured service, environment, method and sanitized literal route. Exclude known scanners, stale evidence and routes with a later verified success. Explain the observed scope and that any current status/path policy edit applies project-wide. A review suggestion changes no capture policy and opens no incident.

#### Surfacing Rules

**FR-EVT-09:** Default user-facing surfacing must follow event class:

- **Class A** (incident signals): Always visible in incident list, bundles, and alerts.
- **Class B** (context signals): Visible only as incident context (bundle context blocks, request snapshots, breadcrumb trails). Never shown as standalone primary inventory items by default.
- **Class C** (operational signals): Hidden from normal user inventory. Available in advanced/internal views only.

#### Free Tier Default Policy (Canonical)

**FR-EVT-10:** The canonical Free tier capture policy is:

- Incident creation: `backend_exception`, `frontend_exception`, qualifying `error`/`fatal`/`critical` `log_event`, and first-party 5xx `request_event`.
- Standalone `request_event` ingestion: 5xx failures only by default; non-5xx request snapshots are rejected unless policy is widened.
- Request context capture: Keep request snapshot attached to exception incidents as context.
- Standalone `frontend_breadcrumb` ingestion: Off by default.
- Breadcrumb handling: Local ring buffer only, shipped with `frontend_exception` (existing FR-SDK-24 default).
- `log_event` handling: Error+ only with conservative rate limits.
- `deploy_metadata` handling: On, excluded from primary event billing.
- `error_suppressed` handling: On, excluded from primary event billing.
- `probe_event` handling: Buffer-only on Free; no standalone probe ingestion.

This ensures Free behaves as **failure-first, not telemetry-first**.

---

### 1.18b AnalyticsBundle & Agent-Native Product Analytics

> AnalyticsBundle is a second product pillar under the DebugBundle brand. It is opt-in, browser-SDK-first, agent-native product analytics that helps humans and agents understand usage, journeys, funnels, friction, and incident impact without turning DebugBundle into a generic analytics warehouse.

#### Analytics Event Lane

**FR-ANL-01:** Analytics capture must be disabled by default. Existing SDK installs must not begin collecting analytics after upgrade unless the project/browser SDK explicitly enables analytics.

**FR-ANL-02:** The first supported analytics capture surface is the browser SDK. Browser analytics must support sessions, page views, route changes, semantic actions, opt-in structural actions, funnel steps, conversions, journey markers, session summaries, device/browser/OS/language context, referrer/UTM context, auth state, and controlled custom dimensions.

**FR-ANL-03:** Analytics events are a separate ingestion lane from the eight debug event types in FR-SDK-05. Analytics events must never create, reopen, regress, or materially update incidents; must never dispatch incident alerts/webhooks/GitHub automation; and must not be assigned `event_class` values used by debug event billing and incident eligibility.

**FR-ANL-04:** The existing `/v1/events` ingestion endpoint may accept mixed debug and analytics batches for transport simplicity, but ingestion must split the batch by event family. Debug events continue through capture-policy enforcement, debug raw-event persistence, normalization, event classification, and incident processing. Analytics events continue through analytics enablement checks, analytics quota checks, short-lived raw analytics persistence, analytics queueing, and aggregate rollup processing.

**FR-ANL-04a:** Browser debug capture and AnalyticsBundle capture should share privacy-safe frontend primitives where possible, including session identity, route normalization, device/browser context collection, referrer parsing, action/click sanitization, and structured journey formatting. Sharing implementation primitives must not merge the debug and analytics event lanes: a browser signal may produce a debug breadcrumb, an analytics event, or both depending on independent debug and analytics settings, consent, sampling, and caps.

**FR-ANL-04b:** DebugBundle incident/debug capture must not depend on AnalyticsBundle being enabled. Existing frontend exceptions, breadcrumbs, route changes, request events, and debug bundles must continue to work when analytics is disabled, unavailable on the current tier, blocked by consent, sampled out, or failing internally.

**FR-ANL-05:** Analytics events must have separate usage accounting from debug incident ingestion. Analytics event/session allowances, retained journey samples, saved funnels, custom dimensions, and AnalyticsBundle generations must be meterable independently from existing incident event and failure bundle allowances. Hosted Free includes a bounded monthly preview of 10,000 analytics events, 2,000 sessions, 200 retained journey samples, 10 AnalyticsBundle generations, and 1 active saved funnel. Hosted monthly analytics event, session, retained-journey-sample, and AnalyticsBundle-generation allowances on paid tiers must scale with the organization's total included plus purchased capacity units. Hosted analytics event/session ingestion and on-demand AnalyticsBundle generation quota checks use durable analytics-specific internal counters and must not require adding analytics keys to the public billing summary `allowances` response until public billing clients are migrated to a compatible shape. A batch that cannot be claimed as a whole must fall back to atomic event-by-event claims so otherwise-eligible events can use the exact remaining event and session units without exceeding either meter. Saved funnels and custom dimensions are fixed tier capabilities rather than capacity-unit multipliers: active saved-funnel caps are 1 on Free, 10 on Solo, and 50 on Team and Business, while controlled custom-dimension caps are 1 on Free, 3 on Solo, and 8 on Team and Business; self-host supports up to 100 saved funnels and 20 custom dimensions. Project settings may deliberately lower a tier cap, and settings plus ingestion boundaries must reject values above the current tier capability.

**FR-ANL-06:** Analytics ingestion must remain lightweight: authenticate, validate, apply analytics enablement/quota checks, persist short-lived raw input when accepted, enqueue analytics processing, and return. No aggregation, bundle generation, or heavy analysis may run synchronously in the API request path.

**FR-ANL-07:** Analytics processing must be idempotent. Reprocessing the same analytics event must not double-count rollups, duplicate journey samples, duplicate opportunities, or create duplicate bundle-generation records.

#### Privacy And Capture Controls

**FR-ANL-08:** Analytics SDK configuration must support privacy modes:

- `strict`: session-only analytics, no persistent visitor identifier.
- `standard`: first-party anonymous visitor identifier scoped to the project and represented server-side as a hash for returning-visitor and active-user metrics.
- `custom`: customer-owned consent/identity integration, still bounded by DebugBundle schemas, redaction, and server enforcement.

**FR-ANL-09:** Browser analytics must expose consent controls. If a project or SDK config requires consent and consent is absent or false, analytics capture must be disabled locally without affecting debug incident capture.

**FR-ANL-09a:** Direct browser SDKs using a project token must explicitly opt into and hydrate the bounded project analytics capture block from `GET /v1/sdk/config` on initialization. The existing SDK-config response must remain unchanged for clients that do not opt in. Project settings may disable or narrow locally opted-in analytics capture, require explicit consent, or force `strict` privacy, but may never opt an SDK into analytics or widen its local capture configuration. Relay-mode browser SDKs must remain credential-free and rely on their local configuration plus server-side ingestion enforcement.

**FR-ANL-10:** Analytics must not collect form values, raw click text, raw DOM snapshots, screenshots, video replay, precise coordinates, precise location, raw IP addresses, emails, names, phone numbers, addresses, tokens, payment data, or customer secrets by default.

**FR-ANL-10a:** When `analytics.trackActions` is enabled, browser auto-capture may emit only fixed, privacy-safe structural action keys for a bounded allowlist of interactive element or ARIA-role categories. It must not retain DOM selectors, element IDs, URLs, raw attributes, input values, or user-visible text, and it must remain independently configurable from debug click breadcrumbs.

**FR-ANL-10b:** When `analytics.trackFrictionSignals` is enabled, browser auto-capture may emit only fixed `journey_marker` keys for bounded local heuristics: rapid repeated clicks on the same in-memory interactive target, rapid repeated clicks on the same eligible non-interactive target, and a quick safe route reversal. The SDK must use only ephemeral in-memory target identity and timing to make that decision; it must not emit selectors, IDs, text, URLs, attributes, input values, or any target-derived dimensions. Project settings may disable friction capture through the restrictive analytics SDK-config block.

**FR-ANL-11:** Analytics paths and routes must strip query strings by default before long-term aggregation. Raw URLs with query strings may not be stored in long-term analytics tables.

**FR-ANL-12:** Coarse geography is optional. When trusted proxy edge geo headers (`CloudFront-Viewer-Country`, `CF-IPCountry`, `X-Vercel-IP-Country`, `Fly-Client-Country`) are available, server-side ingestion derives and overrides `country_code` with the validated ISO 3166-1 alpha-2 country code. When server edge geo headers are unavailable, the browser SDK may map the local IANA timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) to a coarse ISO 3166-1 alpha-2 `country_code` fallback (returning `null` for `UTC`/`Etc/*`/unknown zones) without transmitting or storing raw timezone strings. Raw IP addresses must never be stored in analytics rollups or AnalyticsBundle artifacts.

**FR-ANL-13:** Custom analytics data must use controlled custom dimensions, not arbitrary retained JSON payloads. Allowed custom dimensions must be low-cardinality, bounded, redacted, allowlisted per project, and limited by the current tier capability. Sensitive or high-cardinality fields such as raw user IDs, emails, order IDs, workspace IDs, ticket IDs, URLs with tokens, and free-form user text must be rejected, dropped, or redacted before aggregation.

#### Metrics And Rollups

**FR-ANL-14:** The analytics worker must write aggregate rollups for sessions, page views, active users, routes, route transitions, actions, funnels, conversions, devices, browsers, OS, language/locale, referrer/UTM, auth state, approved custom dimensions, and incident/deploy correlation. Rollups are precomputed bounded aggregate rows keyed by time bucket and dimensions; they are not raw event logs, arbitrary event search indexes, or long-term per-visit timelines.

**FR-ANL-15:** Analytics rollups must support direct metrics retrieval for humans and agents. Required metric families include usage summary, route/page metrics, device/browser/OS/language/country breakdown, referrer/UTM metrics, funnel conversion/dropoff, journey patterns, feature/custom-event usage, deploy comparison inputs, and incident impact inputs. Additive opt-in flags (`include_series`, `include_countries`, `include_engagement`, `breakdown_by`) expose time-series buckets, multi-series segment breakdowns (top 5 + `Other`), country breakdowns, bounce/duration/pages-per-session engagement rates, and session conversion rates while preserving existing strict response projections for older clients and frozen OpenAI MCP surfaces. Service filters accept either canonical display names or registered service `input_name` aliases, and sentinel filter values (`direct`, `none`, `unknown`) match underlying null/empty dimensions. A bounded observed filter-options read must expose usable captured route/dimension values for the same authorised project/time/scope through API, CLI and ordinary MCP. Web filters use those values as dropdowns, disable unavailable/empty fields, preserve current selections, and distinguish loading, empty, partial and failed reads; the read consumes no generation budget.

**FR-ANL-16:** Long-term analytics storage must be aggregate-first. Raw analytics event objects and representative journey samples must have bounded retention; hourly detail must expire independently through a bounded project setting (hosted defaults/caps: 7 days Free, 30 Solo, 90 Team and Business; self-host up to 365); daily and longer-horizon visits must remain aggregates governed by the longer aggregate-retention window.

**FR-ANL-17:** Journey replay for AnalyticsBundle must be structured timeline replay, not video replay. Representative journeys may include route changes, semantic actions, funnel steps, conversion markers, friction markers, linked debug incidents, and timing/click counts, but must exclude raw user text and sensitive payload data.

**FR-ANL-17a:** Incident-impact journey replay selection must require an exact match between a retained sample's internal project-scoped session subject and an affected incident-session link, plus the affected route-transition tag and bounded analysis window. Route, service, environment, or time overlap alone must never qualify a retained journey sample for an incident-impact response or artifact. Internal correlation hashes must not be exposed through public journey-sample interfaces; samples captured before this correlation field exists remain ineligible rather than being backfilled from raw session identifiers.

#### AnalyticsBundle Artifacts

**FR-ANL-18:** AnalyticsBundle must be a first-class generated artifact type with its own versioned schema (`AnalyticsBundleV1`). It must not be represented as a failure bundle and must not require one bundle per visit.

**FR-ANL-19:** AnalyticsBundles are generated for analysis units such as usage summary, route health, funnel dropoff, journey friction, feature usage, incident impact, deploy comparison, and conversion path analysis. Focused kinds must reject ambiguous requests: route health requires a normalized route, funnel dropoff requires a funnel, incident impact requires an accessible project incident, deploy comparison requires a deploy, and conversion path requires a route or funnel. A request linked by `opportunity_id` must derive its kind, analysis window, scope, focus, aggregate evidence, and complete related incident/deploy sets from that authorized project opportunity; conflicting caller input must be rejected. Deterministic duplicate requests reuse the existing generation, while an identical failed generation may be reset and retried without consuming a second durable quota claim.

**FR-ANL-20:** AnalyticsBundle generation must be deterministic for the same analysis specification and same aggregate/sample inputs. Arrays must be sorted deterministically. Representative journeys must rank incident-impact evidence by correlation-backed affected-session reach and other evidence by unique-session reach, transition count, transition share, route transition, and sample ID; the artifact must expose the resulting rank and aggregate selection basis. Wall-clock generation time must not appear in deterministic evidence sections.

**FR-ANL-21:** AnalyticsBundles must include summary, confidence, severity, analysis window, aggregate metrics, affected segments, journey patterns, representative redacted journeys, linked incidents, linked deploys, recommendations, redaction metadata, and input fingerprint where applicable.

**FR-ANL-22:** Analytics opportunities must be created from deterministic aggregate thresholds such as funnel dropoff, route exit/backtrack increases, fixed browser friction-marker counts for repeated/dead clicks and backtracks, conversion decreases after deploy, and incidents affecting a material share of sessions. Route and deploy regressions compare the current seven-day window with a bounded prior baseline; incident impact requires correlation-backed affected sessions. Event-triggered evaluation may be supplemented by a leased, bounded scheduled pass over enabled projects with recent aggregate activity. Evaluators must upsert stable fingerprints, refresh complete related incident/deploy IDs, reopen a previously resolved signal when it recurs, leave snoozed opportunities untouched, and resolve open opportunities not detected during a complete evaluation window. Friction evidence must retain only the fixed marker key, safe route, and aggregate counts. Tiny-sample opportunities must either be suppressed or clearly marked low confidence.

#### Public Interfaces And UI

**FR-ANL-23:** Analytics metrics, opportunities, and AnalyticsBundles must be available through API, CLI, MCP, and web using the same domain services. Analytics must not be dashboard-only.

**FR-ANL-24:** Analytics read/manage routes must require browser session or member token authorization. Project tokens remain write-only and may only submit analytics events through SDK/relay/direct ingestion paths.

**FR-ANL-25:** The web app must include a main sidebar Analytics surface similar to Incidents and Improvements. It must show cross-project analytics opportunities and generated AnalyticsBundles for accessible projects, including pending/failed bundle states. Its two cross-project inventory reads must be backed by additive organization-scoped API/domain reads rather than browser fanout; CLI must require explicit `--all-projects`, and only the matching MCP list tools may omit `projectId`.

**FR-ANL-26:** Each project must have one Analytics tab. Routes, funnels, devices, referrers, opportunities, and generated AnalyticsBundles must live as internal sub-tabs or sections inside that single project Analytics tab rather than adding more top-level project tabs.

**FR-ANL-27:** Incident detail views must expose analytics impact when analytics is enabled and data exists, including affected sessions, affected route/funnel, conversion delta, top device/browser segments, linked journey patterns, and an action to generate or view an incident-impact AnalyticsBundle.

**FR-ANL-28:** Project analytics settings must support enable/disable, privacy mode, consent requirement, sampling, retention, saved funnels, and tier-bounded controlled custom dimensions.

**FR-ANL-29:** Analytics UI implementation must follow `/rules/design-discipline.md`: reuse existing app patterns and components, prefer tables for comparable records, avoid decorative dashboard card sprawl, include loading/empty/error/disabled/quota/partial-data states, and keep analytics opportunities and bundles visible in both sidebar-level Analytics and project-level Analytics surfaces.

**FR-ANL-29a:** Project Overview reuses the dashboard's four incident and health cards. Show the project's seven-day incident trend, 30-day verified health history and a seven-day sessions chart when analytics is enabled. The two trend cards share a row on wider screens when both are present and stack on narrow displays. Analytics Overview shows the existing totals above dedicated cards for the selectable traffic chart, exact route session counts and device session shares. The shared project analytics toolbar aligns time controls to the right and keeps the time-window selector label available to assistive technology. Fetch overview series through the existing project-scoped analytics rollups with at most 90 points, without a request per date or when the chart's metric selection changes. Preserve gaps in unavailable history.

**FR-ANL-30:** Acquisition and activation flows are public project-scoped capabilities with customer-defined ordered steps and origins, ordinary project authorization, headless browser/HTTP capture, bounded cross-origin handoffs including dedicated auth pages, aggregate reports, API/CLI/MCP/web parity, and no dependency on DebugBundle business records. Follow `analytics-public-flows-20261003.md`.

---

### 1.12 Browser Relay

**FR-REL-01:** Every V1 server SDK or integration surface with backend framework support must provide a full browser relay handler that accepts browser-originated events via a `POST /debugbundle/browser` endpoint on the user's own backend. Same-origin relay is the default recommendation; split frontend/backend deployments may expose the relay on a separate backend origin when explicit origin allowlisting is configured. Full relay handlers must answer allowed `OPTIONS /debugbundle/browser` CORS preflight requests and include matching CORS response headers on allowed relay POST responses. V1 required surfaces are Node.js (Express, Fastify, Next.js), Python (Django, Flask, FastAPI), PHP (Laravel, Symfony), and the WordPress plugin REST relay. Node.js must expose the relay as subpath exports (`@debugbundle/sdk-node/relay`, `@debugbundle/sdk-node/relay/express`, `@debugbundle/sdk-node/relay/fastify`, `@debugbundle/sdk-node/relay/nextjs`). Other SDKs must expose equivalent language-idiomatic handlers and framework adapters.

**FR-REL-02:** The relay handler must validate incoming payloads against a strict schema, accepting only known browser event types: `frontend_exception`, `error_suppressed`, `frontend_breadcrumb`, `request_event`, `probe_event`, and opt-in `analytics_event`. Analytics relay events use the same versioned analytics envelope and privacy-safe field constraints as direct browser ingestion; the credential-free browser request must not carry a project token, and the authenticated relay attaches its configured write-only project token only when forwarding accepted events. Unknown event types and unknown fields must be rejected/stripped.

**FR-REL-03:** The relay handler must enforce origin validation by checking the `Origin` header (fallback: `Referer`) against a configurable allowlist. Default: same-origin derived from the request's `Host` header. Requests with missing or non-matching origins must be rejected with `403`.

**FR-REL-04:** The relay handler must enforce `Content-Type: application/json` on all requests. Requests without this content type must be rejected to ensure browsers trigger CORS preflight, preventing simple cross-origin form submissions.

**FR-REL-05:** The relay handler must enforce a hard 256 KB limit on request body size. Requests exceeding this limit must be rejected with `413`.

**FR-REL-06:** The relay handler must strip or override trust-sensitive fields from browser payloads: `project_token` (never trust from browser), `sdk_name` (forced to `@debugbundle/sdk-browser`), `organization_id` (never accept from browser). Browser-owned fields must be preserved: `correlation.trace_id`, `service`, `environment` (unless relay has explicit overrides), `occurred_at`, `payload`.

**FR-REL-07:** The relay handler must apply per-IP rate limiting. Default: 60 requests per minute per IP. Configurable via `rateLimitPerMinute` option. Requests exceeding the limit must return `429`.

**FR-REL-08:** In local-only mode, every full relay handler must write validated browser events to `.debugbundle/local/events/` using the same atomic file transport and naming convention as the Node SDK file transport (`<timestamp>-<sequence>-<service>.events.json`).

**FR-REL-09:** In connected mode, every full relay handler must default to durable delivery: write browser events to `.debugbundle/local/browser-relay-spool/` before forwarding to DebugBundle cloud. Spool files survive cloud failures for retry/manual recovery. A `durableWrite: false` option, or language-idiomatic equivalent, enables low-latency forwarding without local spool.

**FR-REL-10:** Every relay handler must implement credential isolation: the browser must never send DebugBundle cloud credentials. The relay attaches `project_token` and auth headers server-side when forwarding to cloud. For local-only relay, no cloud credentials are needed.

**FR-REL-11:** The browser SDK must support explicit `transportMode: "relay" | "direct"` selection. Relay mode accepts either a relative relay path (for same-origin deployments) or an absolute `http`/`https` backend relay URL (for split frontend/backend deployments), sends the relay batch wire shape, and never includes an `Authorization` header or browser-side `projectToken`. Direct mode requires a `projectToken` and an absolute ingestion endpoint, defaulting to DebugBundle cloud when the endpoint is omitted. For compatibility when `transportMode` is omitted, a relative endpoint still infers relay mode, an absolute endpoint still infers direct mode with `projectToken`, `projectToken` alone defaults to direct cloud, and no usable relay or direct configuration disables the SDK.

**FR-REL-12:** `debugbundle process` must handle browser-originated event files in `.debugbundle/local/events/` identically to backend-originated files. Cross-context `trace_id` correlation must link browser and backend events into the same incident bundle.

**FR-REL-13:** Connected relay spool retention: delivered spool files pruned after 24 hours (default). Undelivered spool files retained for 7 days (default, configurable). `debugbundle doctor --check-relay` must report undelivered spool file counts and ages.

**FR-REL-14:** `debugbundle setup` must detect supported backend frameworks and scaffold or print exact relay-route instructions when the user's project includes both backend and browser SDKs. Auto-scaffolding must be limited to deterministic insertion points with test coverage and must not imply that one runtime family is the product default. For every shipped relay-capable runtime that the CLI cannot safely patch yet, setup must still provide exact runtime-specific relay instructions through CLI output and generated agent guidance. Relay guidance must cover credential isolation, origin allowlisting, content type and body-size validation, schema validation, rate limiting, auth/CSRF exemptions, local versus connected delivery, and split frontend/backend endpoint selection.

### 1.19 GitHub Repository Automation

**FR-GHA-01:** Support connecting a DebugBundle organization to a GitHub App installation. The GitHub App model (not OAuth token reuse) is the only supported connection method for repository automation.

**FR-GHA-02:** Store GitHub App installation records with `installation_id`, `account_login`, `account_type`, and lifecycle status (`active`, `suspended`, `removed`). Each installation is scoped to one DebugBundle organization.

**FR-GHA-03:** Handle GitHub App installation lifecycle callbacks (`installation.created`, `installation.deleted`, `installation.suspend`, `installation.unsuspend`) at `POST /v1/github/app/webhook`, verified by HMAC-SHA256 using the App webhook secret.

**FR-GHA-04:** Allow each DebugBundle project to assign exactly one primary GitHub repository from the repositories available to the organization's GitHub App installation. Enforce `UNIQUE` on `project_id`.

**FR-GHA-05:** Support CRUD operations for GitHub dispatch automation rules per project. Each rule specifies: `name`, `enabled`, `event_types` (array of lifecycle event types), `environments`, `services`, `severity_min`, `bundle_type`, `incident_status` (`new_only`, `reopened_only`, `new_or_reopened`), and `cooldown_seconds` (default 300, minimum 60).

**FR-GHA-06:** Reuse the existing webhook filter evaluation pipeline for GitHub dispatch rule matching. The shared filter evaluation function must be used by both webhook delivery and GitHub dispatch rules to prevent filter behavior divergence.

**FR-GHA-07:** On supported lifecycle events, including incident lifecycle events and hosted `improvement_bundle.created` events, the worker must evaluate matching GitHub dispatch rules, enforce cooldown per `target_fingerprint + rule_id`, persist a delivery record, and enqueue a `github-dispatch` job.

**FR-GHA-08:** The worker must obtain GitHub App installation access tokens by signing a JWT with the App private key, exchanging it via `POST /app/installations/{id}/access_tokens`, and caching the token in Redis with a 50-minute TTL.

**FR-GHA-09:** The worker must send `repository_dispatch` events to the project's assigned repository via `POST /repos/{owner}/{repo}/dispatches` with `event_type: "debugbundle.incident"` and a `client_payload` containing summary fields and API links (no full bundle data).

**FR-GHA-10:** The dispatch `client_payload` must follow the stable payload contract: `debugbundle_event`, `incident_id`, `improvement_id`, `project_id`, `bundle_type`, `bundle_version`, `severity`, `service`, `environment`, `title`, `occurrence_count`, `first_seen_at`, `links` (bundle, reproduction, dashboard), `dispatch_id`, `dispatched_at`. Incident dispatches set `incident_id`; hosted improvement dispatches set `improvement_id`, set `incident_id` to `null`, use `bundle_type: "improvement"`, and set `links.reproduction` to `null`. Fields may be added but never removed or renamed without a major version bump.

**FR-GHA-11:** Persist dispatch delivery history with: `rule_id`, `project_id`, exactly one target reference (`incident_id` or `improvement_opportunity_id`), `target_fingerprint`, `dedupe_key`, `status` (`pending`, `delivered`, `failed`, `retrying`, `skipped`), `attempt_count`, `last_error`, `github_status_code`, and `dispatch_payload`.

**FR-GHA-12:** Implement retry strategy for failed dispatches: 1s → 5s → 30s → 2min → 10min (5 attempts). After 5 failed attempts, mark delivery as `failed`. Do not auto-disable rules.

**FR-GHA-13:** Enforce rate limits: maximum 100 dispatches per project per hour, maximum 4,000 dispatches per installation per hour. Respect GitHub `429`/`503` responses with `Retry-After` or exponential backoff. DebugBundle-side hourly rate-limit drops must persist non-retryable `skipped` delivery history records so operators can see why dispatches were suppressed.

**FR-GHA-14:** When a user connects a repo for the first time, offer a default automation rule preset: `event_types: [bundle.created, bundle.reopened]`, `severity_min: high`, `incident_status: new_or_reopened`, `cooldown_seconds: 300`.

**FR-GHA-15:** Provide delivery history UI in the web app's project GitHub tab, including rule name, target title, timestamp, status, attempt count, last error, and a "Retry" button for failed deliveries. The target title is an incident title for failure dispatches and an improvement title for hosted improvement dispatches. Members may clear currently visible failed deliveries from their own browser view; this does not delete history or alter delivery status, and later failures remain visible.

**FR-GHA-16:** If the GitHub installation becomes suspended or removed, show a "GitHub connection lost" banner in the project GitHub tab with a "Reconnect" action.

**FR-GHA-17:** Enforce tier gating from the target project's owner plan: GitHub automation use (App connection, repo assignment, dispatch rule creation/update, dispatch publishing, and manual retry) is available on paid tiers. After a downgrade, preserved GitHub setup and delivery history remain readable and delete-only cleanup remains available, but Free-tier projects see an upgrade prompt for new use even when the acting collaborator personally pays for a higher plan. Shared projects owned by paid accounts remain eligible even when the acting collaborator's own account is Free.

**FR-GHA-18:** All GitHub automation management operations must be available through API, CLI, and MCP (INV-5 interface parity). Member token or browser session required; project tokens rejected.

**FR-GHA-18a:** On an eligible shared project, owner/admin manage the GitHub connection and repository assignment. Plain members may view GitHub automation status and create project dispatch rules, but they may not mutate the shared connection/repository configuration or mutate dispatch rules created by other collaborators.

**FR-GHA-19:** Self-hosted deployments must support custom GitHub App configuration via environment variables (`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`).

**FR-GHM-01:** Support a dedicated GitHub Marketplace webhook at `POST /v1/github/marketplace/webhook`, verified by HMAC-SHA256 using a separate Marketplace webhook secret and keyed idempotently by the GitHub delivery ID.

**FR-GHM-02:** Persist the latest GitHub Marketplace purchase snapshot per GitHub Marketplace account, including account identity, plan identity, current purchase status/action, effective date, optional installation ID, and the last processed delivery ID.

**FR-GHM-03:** Marketplace purchase tracking must remain separate from GitHub App installation tracking and from Stripe billing entitlements. In the current billing model, Marketplace webhook processing must not directly mutate `organizations.plan`, `stripe_customer_id`, or other Stripe-derived entitlement fields.

**FR-GHM-04:** When a GitHub App installation is later linked to a DebugBundle organization, any stored Marketplace purchase snapshot with the same GitHub installation ID must be linked to that organization for attribution and account export.

---

## 2. Non-Functional Requirements

### 2.1 Performance

**NFR-PERF-01:** SDK overhead must be minimal — no synchronous blocking, bounded memory for event queues, graceful drop under backpressure. Automatic capture and logger/framework hooks must not wait for transport, local file persistence, remote configuration refresh, another event's privacy/serialization work, or a full queue. Bounds include retained events, breadcrumbs, suppression state, retries, in-flight batches, scheduled work, bridges, and offline storage. Explicit flush may wait only within a documented finite deadline and must not hold a lock that delays concurrent capture. Optional Node/browser/React Native application callbacks execute after capture returns on their JavaScript event loop and must return promptly; their arbitrary closure execution cannot be isolated transparently. SDK-owned queue/network/overload limits remain mandatory. The owner-approved PHP/WordPress standard-install exception permits one small, best-effort HTTP attempt at request end, after capture has completed, with an advisory short network timeout and possible event loss; it may still occupy a PHP worker. No automatic capture method may initiate that attempt, and PHP/WordPress must not be described as strictly nonblocking or reliably asynchronous.

**NFR-PERF-02:** Ingestion API must be lightweight and fast — accept, persist, enqueue, return.

**NFR-PERF-03:** Bundle generation should complete within reasonable time for normal incident sizes.

### 2.2 Reliability

**NFR-REL-01:** SDKs must never break the host application. SDK internal failures must be caught and degraded safely.

**NFR-REL-01a:** SDK-internal failures must not initiate an undisclosed maintainer-reporting channel or recursively enter application event capture. Supported internal diagnostics are optional, local/operator-controlled, mandatorily sanitised and bounded in retained bytes, emission work and callback workers. Diagnostic preparation, callback rejection, error rendering and storage failure must not escape into host code, block capture on an SDK lock or change event/hook/ACK/retry decisions. Preserve existing local status snapshots and Browser authentication/acknowledgement console warnings; do not enable new diagnostics by default or add a diagnostics API to silent SDKs. Application `diagnostic_context` evidence and explicitly configured application transports are separate capabilities. Node diagnostics follow the existing JavaScript event-loop responsibility; Python diagnostic callbacks use one bounded lane outside SDK locks. See the universal SDK contract §1.3 and the cross-SDK diagnostics qualification.

**NFR-REL-02:** Fail visibly, not silently. Prefer degraded operation over total failure.

**NFR-REL-03:** Processing jobs must be idempotent with bounded retries, deduplication, dead-letter/failed-job visibility. Postgres-owned jobs use fenced leases, bounded retry delays/attempts, bounded payload retention, metadata-only operator inspection and explicit scoped recovery. Cleanup must preserve dependency receipts while children reference them. Lifecycle publication must wait for its required artifact build to complete; skipped/failed builds must not be reported as successful artifacts. Worker stages must make progress under sustained ingress, and outbound delivery must run independently of the incident loop using existing bounded resources. See `spec/worker-durability.md` for exact limits and rollout compatibility.

**NFR-REL-04:** Health endpoints: `/health`, `/ready`, `/live` — machine-readable.

**NFR-REL-05:** Billing provider failures must not break debugging workflows.

**NFR-REL-06:** Email provider failures must not block bundle generation or retrieval.

**NFR-REL-07:** Self-host: strong startup validation, clear log messages, health endpoints, doctor/validate commands.

**NFR-REL-08:** Worker lifecycle resources must remain bounded independently of uptime. Completed polls must release shutdown registrations and timers; shutdown must interrupt both polling lanes without changing queue acknowledgement/draining behavior. Incident-frequency snapshot throttling retains at most 10,000 incident IDs, evicting the least recently persisted entry without deleting authoritative counters or allowing older durable snapshots to overwrite newer ones. Temporary readiness clients and unused outbound HTTP response bodies must be released on success and failure. See `spec/worker-resource-lifecycle.md` for verification and rollout criteria.

### 2.3 Security

**NFR-SEC-01:** TLS in transit (HTTPS only). SDKs must reject non-TLS endpoints in production mode.

**NFR-SEC-02:** Encryption at rest for database and object storage.

**NFR-SEC-03:** Automatic redaction of sensitive fields: password, token, secret, api_key, authorization, cookie, card data, personal identifiers.

**NFR-SEC-04:** SDK-level privacy controls: configurable header/body capture, custom redaction fields, form value masking by default.

**NFR-SEC-05:** Tokens: hashed at rest, shown once, rotatable, revocable, scoped, distinguishable by prefix (`dbundle_proj_`, `dbundle_mem_`, `dbundle_probe_`).

**NFR-SEC-06:** Sensitive auth material must never be stored in plaintext.

**NFR-SEC-07:** Login rate limiting, suspicious login monitoring.

**NFR-SEC-08:** Object storage access restricted via signed credentials.

**NFR-SEC-09:** No internal stack traces or secrets exposed to clients.

**NFR-SEC-12:** For supported event application data, apply the mandatory credential/key and bounded value policy before SDK buffering, file/native queue persistence, or transmission; validate and apply it again before server event persistence. All supported SDK languages, browser relays, installed-client ingestion compatibility shapes, and `beforeSend` replacements must meet the same required policy. Custom fields add protection and cannot remove the mandatory baseline in protected SDK versions. Changes to published override semantics use an explicit versioned migration path. Unknown private prose and customer-specific identifiers still require capture minimization and customer rules; automatic detection cannot promise universal removal.

**NFR-SEC-13:** Sanitize new and historical customer evidence at every API/CLI/MCP/download/notification/agent output boundary, in addition to collection-time controls. Restricted agent credentials must be distinct from member and project tokens, scoped to one project, enforced by server/domain authorization, read-only over existing minimized evidence, and rejected rather than promoted by old servers. Do not regenerate, enqueue, write customer-visible state, or expose raw logs/bodies through the restricted surface.

**NFR-SEC-10:** Config environment-driven; no hard-coded credentials.

**NFR-SEC-11:** Audit logging for security-related events (token creation/revocation, login attempts, config changes).

### 2.4 Scalability

**NFR-SCALE-01:** V1 architecture must scale reasonably without becoming an observability-company architecture. Avoid premature Kafka, ClickHouse, OpenSearch, Kubernetes.

**NFR-SCALE-01a:** AnalyticsBundle must use aggregate-first storage and bounded journey samples. Analytics implementation must not introduce Kafka, ClickHouse, OpenSearch, tracing backends, arbitrary query engines, or long-term raw analytics event tables before product volume proves the need and the architecture is explicitly approved.

**NFR-SCALE-02:** Rate limiting (Redis sliding window, `429` + `Retry-After`):

| Scope           | Free             | Solo             | Team              | Key               |
| --------------- | ---------------- | ---------------- | ----------------- | ----------------- |
| Ingestion       | 1,000 events/min | 5,000 events/min | 10,000 events/min | Per project token |
| Retrieval API   | 100 req/min      | 300 req/min      | 500 req/min       | Per member token  |
| Auth endpoints  | 10 req/min       | 10 req/min       | 10 req/min        | Per IP            |
| Unauthenticated | 20 req/min       | 20 req/min       | 20 req/min        | Per IP            |

Self-hosted deployments have no enforced rate limits (configurable via environment variables). SDKs must handle `429` responses gracefully with exponential backoff (already covered by SDK safety guarantees).

### 2.5 Data Retention

**NFR-RET-01:** Raw events: 7 days (Free), 14 days (Solo), 30 days (Team and Business).

**NFR-RET-02:** Bundles: 7 days (Free), 30 days (Solo), 90 days (Team and Business).

**NFR-RET-03:** Metadata: longer-lived.

**NFR-RET-04:** Retention cleanup jobs must run automatically.

**NFR-RET-05:** Analytics raw event objects and representative journey samples must have short, tier-configurable retention. Hourly/daily/monthly/yearly analytics rollups may retain longer, but they must not preserve raw payloads, raw IPs, raw URLs with query strings, or high-cardinality customer identifiers.

### 2.6 Portability

**NFR-PORT-01:** Framework choices must not imply provider lock-in.

**NFR-PORT-02:** Frontend (`apps/web`) must remain deployable as a static SPA on standard object storage/CDN hosting and must not require a coupled web-runtime backend.

**NFR-PORT-03:** Cloud version and self-host version run the same core services.

### 2.7 Observability

**NFR-OBS-01:** DebugBundle should instrument itself (dogfooding).

**NFR-OBS-02:** Track: ingestion failures, queue backlog, bundle generation failures, webhook delivery failures, auth anomalies.

**NFR-OBS-03:** The official OpenAI plugin must dogfood DebugBundle for alert-worthy MCP request failures, MCP timeouts, sustained MCP admission pressure, OAuth failures, and reviewer-credential expiry using handled incidents whose request-derived dimensions are limited to finite endpoint/method/tool/status/admission fields. Before delivery, the capture must replace the ambient request and response with empty placeholders, clear correlation, remove probe data and executable stack frames, and reduce runtime context to the Node version; only the normal service/environment, SDK/version, event time/ID, and ingestion-authentication envelope may remain. Normal unauthenticated MCP discovery and rejected bearer tokens must remain logs rather than incidents. Independent public reachability and TLS coverage must monitor `https://mcp.debugbundle.com/ready` outside the DebugBundle/AWS runtime, while the existing AWS alarm baseline remains unchanged. The baseline monitoring installer must not create dedicated OpenAI CloudWatch custom metrics or alarms; a paid monitor or new recurring monitoring spend still requires explicit owner approval.

### 2.8 Schema Evolution

**NFR-SCHEMA-01:** New required fields require schema version bump.

**NFR-SCHEMA-02:** New optional fields may be added without major version break.

**NFR-SCHEMA-03:** Field meanings must not change silently.

**NFR-SCHEMA-04:** Removed fields require schema version bump.

**NFR-SCHEMA-05:** Runtime startup must distinguish empty-schema initialization from installed-schema upgrades. Automatic bootstrap skips populated schemas without recording migrations; ordered checksummed forward migrations run before dependent API/worker activation. Startup or migration failure must preserve database volumes and fail closed, never trigger an automatic data reset.

### 2.9 Hosted MCP Reliability And Privacy

**NFR-MCP-01:** OpenAI OAuth and MCP admission must use Redis-backed, identity-aware rate limits: authorization requests at most 30/minute per user session and validated client; token exchanges at most 30/minute per validated client plus 5/minute per authorization-code or refresh-family key; unauthenticated MCP challenges initially 120/minute/IP with burst 30 plus a measured global backstop; authenticated MCP requests at most 60/minute/user and 60/minute/grant with the stricter remaining budget winning; artifact tools at most 20/minute/user and 20/minute/grant; reviewer entry at most 10/minute/IP and 5/minute/credential key plus a global backstop; and concurrent calls at most two per grant. IP/global limits are defense-in-depth for shared OpenAI egress, not the primary authenticated identity limit. A database-aware bulkhead reserves at least six connections for ordinary API traffic. With the current default database pool of ten, global MCP concurrency starts at two and may rise to at most four only after measurement proves the reserve. Full coordination fails closed with bounded `429` or `503` behavior; it never waits unboundedly for a database connection.

**NFR-MCP-02:** OpenAI MCP requests are bounded to 256 KiB, normal tool execution completes below 25 seconds, list pages contain at most 50 records unless a smaller tool contract applies, and artifact `structuredContent` is at most 512 KiB. Operational logs contain metadata only and exclude tool arguments/results, OAuth material, email, incident text, endpoint bodies, and customer identifiers.

**NFR-MCP-03:** Public enablement requires the stricter of 30% or 512 MiB free memory, sustained CPU below 65% with short bursts below 85%, event-loop lag p95 below 100 ms, more than 12 GiB normal free disk while preserving the existing 6 GiB deploy floor, no primary API/worker/queue regression, metadata-read p95 below two seconds, artifact-read p95 below five seconds, at least 99% expected tool-call success, and at least 95% invited-user OAuth completion. Capacity thresholds may be tightened from measurements but not weakened to make a failing launch pass.

**NFR-MCP-04:** OAuth credential records have bounded physical retention: consumed or expired authorization codes are deleted after 24 hours; expired or revoked refresh-token history after 30 days; and expired or revoked grants after 90 days, subject to the approved audit-evidence boundary. Cleanup is indexed, idempotent, retry-safe, and limited to at most 500 rows per transaction; it never removes an active grant or current refresh family.

The temporary reviewer credential's exact configured expiry is enforced on authorization, before provider interaction or grant creation. A structurally valid configuration approaching or passing expiry must not block unrelated API/MCP startup. Restarting never extends that expiry or renews reviewer access.

**NFR-MCP-05:** Consent, reviewer, and connection-management surfaces reuse the existing accessible app design system and remain keyboard/screen-reader usable at mobile and desktop widths. The API, not UI state, validates exact client, redirect, resource, requested/selected scopes, interaction freshness, browser session, verified email, membership, organization, reviewer identity, and grant ownership. Consent decisions are limited to 10/minute/IP and 30/minute per pseudonymous session-plus-client interaction with a global backstop, fail closed when Redis coordination is unavailable, preserve user scope selections across retryable failures, and never send identifiers, credentials, or scope toggles to product analytics.

The repository must also provide an explicitly opted-in development/test-only synthetic preview at `/__dev/openai-plugin` that composes the production consent, reviewer, and connection components with deterministic non-customer fixtures. It must cover every state in `tests/fixtures/openai-plugin-v1/ui-preview-matrix.json`, all 64 product-scope subsets, and real 390 px, 768 px, and 1280 px iframe viewports. Preview actions stay in browser memory and issue no OAuth, reviewer, grant, or revocation request. The route must not mount in a production build even if its development opt-in variable is supplied. Preview evidence assists manual review but never satisfies deployed, live-client, reviewer, portal, or publication gates.

### Incident reliability clarifications

- **FR-BND-07 / FR-BND-01:** An SDK `UNKNOWN` request is not HTTP evidence. Invalid methods/URLs return explicit unavailable reasons without executable artifacts. A relative request without a captured origin retains compatible template artifacts but returns `possible: false`, confidence `0.1`, and `request_target_unavailable`; this is not verified replay. Hosted customer deploy/git context must never inherit the shared worker's deployment environment.
- **NFR-MCP-01:** Before shared concurrency leases, a process-local wait may absorb short bursts for at most 1,000 ms, with at most 32 pending requests and eight pending per grant. Timeout/full queues return 503 with `Retry-After`; cancellation and shutdown remove waiters. Limits are advertised in MCP initialization instructions. No execution or rate limit is raised by waiting.
- **NFR-OBS-03:** Admission pressure becomes alert-worthy after ten rejections of one kind within a process-local 60-second window, with at most one signal per kind/window. Fingerprints exclude method/tool dimensions for these aggregates. Individual rejections and canonical-host failures stay in metadata logs; real transport/tool/coordination failures remain immediate signals. Generic HTTP capture for the self-hosted MCP/OAuth surfaces must not duplicate the dedicated operational monitor or capture its request data.
- **FR-MCP-07 / FR-BND-07:** The read-only OpenAI projection distinguishes storage absence from read failure and generation failure. Incident-derived improvements use related incident bundles; quota exhaustion and disabled generation explain missing artifacts without claiming worker failure. Existing artifacts remain readable after a later failed generation. Stored reproduction shell commands are omitted because serialized strings may contain excluded headers/bodies. Reads never regenerate or repair artifacts.

### Incident evidence reliability refinements

FR-SDK-03 / FR-REL-02 / FR-BND-01 require native prototype-backed browser error fields to survive SDK capture and relay forwarding, subject to the existing bounded privacy contract. A missing application stack must remain missing, HTTP(S) stack URLs must omit credentials/query/fragment, and instrumentation/getter failures must not escape into the host. Browser-muted cross-origin errors must be identified as unavailable rather than reconstructed.

FR-GRP-09 / FR-EVT-08d require fingerprint v2 calendar normalization to remain confined to known WildFly timer diagnostics and require server-derived v1 aliases for installed exact-fingerprint rules. Aliases are internal evaluation context, never trusted ingestion fields. Existing incident fingerprints and versions are retained.

FR-BND-01 / FR-RET-11 require ISO UTC bundle timestamps, occurrence-ordered improvement detection/evidence, and deployment attribution scoped to project, service, environment and triggering occurrence. Unknown workload deployment evidence must remain null. OpenAI browser evidence is an optional bounded projection of already-redacted frontend context; the public tool inventory and BundleV1 schema remain compatible.

### Audited interface parity remediation

The implementation of INV-5, FR-WEB-09, FR-MCP-02/03 and the mapped GitHub, alert,
webhook, analytics and capture requirements is tracked by PAR-01 through PAR-14 in
`interface-parity-remediation.md`. `interface-parity-matrix.md` specifies operation,
option, role and intentional browser/local/credential-authority differences. GitHub
installation disconnect is active-organization owner-only across its adapters;
browser installation state validation and existing tier/quota gates remain intact.

FR-BIL-08 confirmation/recovery: require an explicit signed Stripe quote before a new paid upgrade; preserve tax/discounts on reductions and applied-payment gating on capacity purchases. FR-BIL-04 notification state and queued delivery must commit atomically. FR-AUTH-04 verified-owner enforcement applies at Checkout and upgrade-preview boundaries.

## Business tier extension

FR-BUS-01–08 in spec/business-tier.md define the approved catalogue, monthly/yearly allowance semantics, fixed organisation/project access, scoped tokens, Business-only referrals and Smart Reports. Existing weekly reports remain unchanged. The bounded analytics fallback and central limits are authoritative; broader cost certification and customer grandfathering workflows are excluded.

FR-BUS-07–08 add the owner-approved Business no-card trial and separately consented read-only ChatGPT saved-report extension; the original twenty-three OpenAI declarations remain unchanged.

## Approved Smart Products extension (core 1.25.0)

FR-SMI-01 through FR-SMI-04 and the FR-BUS-05/06 extension are specified in smart-products.md. This adds bounded weekly reviews, factual Solo/Team reports, restricted identity protection and public Analytics discovery while preserving the released contracts.

FR-SMI-05–08 extend weekly reviews with bounded configuration/analytics evidence,
safe typed next steps, an additive plan read and separate prompt qualification.
Noise/configuration advice is required across the controls inventoried in
the guidance plan; behaviour and caps are in
[the planning contract](../contracts/improvement-review-planning.md).

## Referral programmes and introductory offers

The approved referral programme contract extends FR-BUS-04
for new versioned programmes while preserving legacy Business-only claims.

- **FR-REF-01:** Verified creators can reserve a unique normalised branded code and replace it once while accepting new referrals. Earlier aliases and generated codes remain bound to the permanent partner, including after deletion.
- **FR-REF-02:** Programmes have immutable commercial versions and explicit lifecycle; claimed benefits and earnings survive revision, pause and end.
  Activation/scheduling replaces the permanent programme's live revision atomically;
  drafts do not replace it. Group revision history and archive ended mistakes without
  deleting recorded agreements. Programme dates use native local inputs with UTC storage.
- **FR-REF-03:** Validated manual entry works without cookies. Verified signup and explicit Owner claim persist exact attribution/offer across trial, session and device changes, with durable bounded signup recovery.
- **FR-REF-04:** Public notices, signup, pricing, Billing, quote and provider discount must agree on eligible plans, first-invoice amount, tax/capacity exclusions and normal renewal.
  The shared public context compares the presented code with eligible current
  promotions, including on the homepage, without creating a claim or cookie.
  Empty contexts and failed background discovery without a supplied code or known
  offer show no banner. Retain recovery controls for a supplied code or previously
  loaded offer; never advertise unverified discount prices after a failed lookup.
  Explicit activation/scheduling automatically prepares or verifies the provider
  discount from immutable programme terms and server-selected mode. Preserve
  existing bindings; normal operator UI requires no Stripe coupon ID.
  Promotional programme creation selects its public code in the draft form and
  saves both atomically. Invalid or conflicting codes retain the form with a
  field error; the programme shows its authoritative saved code without a
  separate reservation action. Operator promotion codes may use ten-character
  campaign names; global uniqueness and reserved official names still apply.
  Creator namespace restrictions and compatible optional-code API clients remain.
- **FR-REF-05:** Introductory referral/first-purchase/holiday percentage offers share one identity-level benefit. Explicit offer replacement preserves partner attribution and cannot stack benefits.
  Prefer the lowest eligible rounded base-invoice amount; referrals win equal-price
  comparisons. A cheaper promotion keeps the original creator and frozen commission
  agreement. Before a plan is selected, do not trade away eligible scope. Quote
  previews preserve saved terms; replacement occurs only at explicit confirmation.
  Customers without a saved claim may explicitly request a read-only public-offer
  quote. Create its nonce-bound claim only at purchase confirmation, preserving
  any creator and rechecking source attribution, eligibility and admitted attempts.
  Legacy referrals win equal prices on their existing redemption path. Lookup
  failure cannot permit a silent full-price fallback.
  Replacement rechecks the saved claim's eligibility under the transaction locks
  after provider reads and lock waits. Removal or expiry cannot be undone by an
  older confirmation. Definitive pre-admission rejection permits a fresh price
  review; uncertain provider outcomes retain the original confirmation.
- **FR-REF-06:** Early-purchase operator grant APIs and records remain backwards-compatible, while FR-BIL-10 now permits verified owners to subscribe immediately without a seven-day trial wait. Public code possession still confers no billing bypass; preserve provider/payment reconciliation, Turnstile/rate-limit admission on `/v2/offers/checkout`, and existing hosted URL limitations.
- **FR-REF-07:** Programme management uses the internal Analytics allowlist and email-authenticated operator gate; API/CLI/ordinary MCP share domain services and short-lived scoped delegation without gaining Analytics/payout authority.
- **FR-REF-08:** New-programme all-paid-plan commission uses frozen rates/windows and verified cash, cumulative rounding, refund/dispute holds and immutable deltas; legacy outputs remain compatible.
  Creator rates are configurable from 0% through 100% of eligible collected cash
  after discounts/refunds. There is no 50% ceiling. Reject rates that would pay more
  than that cash, preserving a non-negative retained share before fees and costs.
- **FR-REF-09:** Public affiliate page (`/affiliates/`), footer, documentation, creator earnings examples, terms and prepared blog announcement describe the actual selected programme. Compact cards show eligible plans, rates and duration; the shared accessible terms modal retains full conditions and examples. Earnings highlights respect the eligible catalogue and commission window.
  Signed-in discovery and accepted-agreement cards show the same policy-specific
  summary, with exact terms in the existing app dialog. General terms and guides
  describe programme-defined rates and scope rather than one fixed offer.
- **FR-REF-10:** Additive migrations precede consumers; readiness verifies invariants; backfill preserves old checksums/data; rollback must understand new obligations and retained financial identity.
- **FR-REF-11:** Verified creators can save encrypted payment preferences per permanent programme (IBAN, Wise or Revolut; USD, EUR, GBP, CAD or AUD; fixed supported countries). Joining and earning do not require setup. Ordinary reads are masked. Only separately authorised payout operators can prepare a programme payment against an exact preference revision and explicitly reveal its immutable instructions. USD accounting, partner-wide negative offsets, existing payout retries/holds and legacy payments remain compatible. Routine review starts at $50 USD; smaller balances remain owed and may be settled manually.
- **FR-REF-12:** Confirm each accepted programme revision by email. Celebrate the creator's first verified qualifying paid customer once per permanent programme. Subsequent new customers' first paid purchases enter one conditional daily UTC digest per creator, sectioned by programme; quiet days, trials, visits, renewals and repeat payments create no digest activity. Keep amounts explicitly pending, recipient data private, and queue admission atomic with the corresponding enrolment/verified settlement. Replays, revisions and ambiguous mail acknowledgements cannot cause automatic duplicate sends.
- **FR-REF-13:** Give creators sharing and management controls on their joined programme card, a downloadable starter kit, and private aggregate referral activity for 7, 30 or 90 UTC days. Reports include anonymously confirmed short-link visits alongside attribution, verified paid service periods and commission records. Share a signed 24-hour receipt per link across tabs in the same browser, deduplicate confirmation in storage, filter obvious automated requests and retain only 90 UTC days of visit receipts. Plot daily visits and first paid referrals, with gaps before visit tracking started and an exact-values table.
