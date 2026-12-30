# Acceptance Criteria — DebugBundle

Version: v1
Last updated: 2026-11-01

---

## Application security acceptance

FR-SEC-05 [project navigation](../tests/apps/web/web-security-navigation.test.tsx) places Security between Health and Analytics for canonical project members (`owner`, `admin`, `member`, `viewer`), keeps dedicated detail views at `/projects/:id/security/:findingId`, restricts triage to write members (`viewer` read-only) and reserves server source management for verified `owner`/`admin`. Overview shows the 30-day open count. Alerts stay unified in Project → Alerts without a standalone Security email card; legacy `/projects/:id/security?finding=...` and `/projects/:id/alerts?security=...` links redirect to the detail page through email sign-in and GitHub callback. Check the [local simulator](../tests/infrastructure/dev-mock-security.test.ts) with populated and empty projects.

FR-SEC-05 requires the [private decision](../tests/integration/security-events.integration.test.ts), [HTTP comparison](../tests/integration/request-security.integration.test.ts), [unified delivery](../tests/packages/storage/security-delivery.test.ts), [report trends](../tests/packages/smart-reports/report-security.test.ts), [smart improvement planning](../tests/packages/smart-improvements/security-planning.test.ts), [CLI and MCP](../tests/apps/cli/security-commands.test.ts) and [dashboard](../tests/apps/web/web-security.test.tsx) cases. A 3 to 10 sign-in increase followed by a 20-response burst must retain both first matches after the window reaches 22 and its observations expire. Verify pattern-grouped recurrence across `open`, `resolved`, `snoozed` (lazy auto-wake) and `expected` (new-reason escalation auto-reopen), updated Active/Paused source controls, unavailable policy, legacy or incomplete evidence, limits, refusal of unrelated projects and compact lists. Reject mismatched detail replies in automation. No raw references, routes, identities or grouping keys may enter investigation evidence, report facts or improvement plans. Preserve monthly alert delivery accounting (with `alert_delivery_usage.security = true`, clamped timestamps, and the 20% minimum-5 security sub-cap) after a finding or project is deleted.

FR-SEC-03 and FR-SEC-04 require the [request detector checks](../tests/packages/shared-types/request-security.test.ts), [Postgres rehearsal](../tests/integration/request-security.integration.test.ts) and [ordinary SDK flow](../tests/integration/security-sdk.integration.test.ts). An ordinary server installation sending twelve distinct eligible 429s in five minutes must yield one reviewable `medium` finding while browser/mobile client SDKs are excluded. Exercise duplicates, out-of-order receipts, sampling and demotion, mixed 404 categories (`low`, quiet on general incident rules and deliverable via opt-in `security_finding` rules), a single noisy route, equal comparison windows, limited scopes, paused and re-enabled sources, unified rule routing and cross-rule deduplication, expiry and the single-migration startup guard. Reject request names on the private endpoint. Verify all four framework thresholds, identity-free initialization across server SDKs, exact action allowlists and absence of personal data. Failure callbacks must ignore payloads and queue errors. Verify the same status in project controls, CLI and MCP. A Balanced policy without overrides shows general 429 eligibility and inactive 401, 403 and 404 coverage. A selected 403 route must not indicate general 403 coverage. If policy lookup fails, still list findings and controls.

FR-SEC-01, FR-SEC-02 and NFR-SEC-OBS-01 use the [security contract](../contracts/security-events.md). Verify fail-closed migration readiness (`202612130001_add_application_security`), exact duplicate versus conflicting replay, isolated source revisions and identity key versions, missing references, concurrent evaluators, quiet rearming and deletion. The 84-report fixture must yield one finding for 37 accounts, largest share 12/84 and both reasons. Reject ordinary credentials and interactive issuance from automation. Enabling or pausing rules/sources must never replay quiet history. Cover preference and authority loss, paused delivery, short/daily email batching, retry accounting and `dbundle_sec_` + `referenceKey`/`reference_key` redaction across core and native SDKs. Verify installed SDK request suppression separately from backend counts. The execution checklist records remaining distribution and provider gates.

## 1. SDK Acceptance

### Evidence-quality acceptance

[AC-EVID-01–09](bundle-evidence-quality.md#acceptance) are the executable acceptance
obligations for FR-EVID-01–09. They cover exception graph budgets/relationships,
runtime stack locations and stable grouping, native causes/fatal context, passive
resource evidence, scoped independent recovery, complete-path negotiation,
production-safe context migrations, reader provenance/privacy and cross-SDK
qualification. They supplement all existing acceptance below. Schema unit tests
alone cannot close ingestion, relay, framework, device or release gates. The
release evidence records published
SDK/native verification and deployed core proof; ClawHub/OpenClaw acceptance
remains explicitly deferred.

### AC-SDK-01: Node SDK Basic Capture

- **Given** a Node.js Express app with `@debugbundle/sdk-node` installed and initialized
- **When** an unhandled exception occurs during a request
- **Then** the SDK captures the exception with request metadata, stack trace, and service identity
- **And** batches and ships the event to the ingestion API without blocking the request

### AC-SDK-02: Node SDK Safe Failure

- **Given** a running Node.js application with the SDK
- **When** the DebugBundle SDK encounters an internal error
- **Then** the host application continues running without disruption
- **And** supported optional diagnostics stay local/operator-controlled, sanitised, bounded and contained; diagnostics are not required or enabled by default

### AC-SDK-02a: Internal Diagnostic Containment

- **Given** any maintained SDK, adapter, relay, wrapper or native bridge
- **When** a hook, transport, configuration callback, diagnostic callback, error renderer or diagnostic storage operation fails
- **Then** SDK failure does not initiate a hidden reporting request or recursively create application events
- **And** diagnostic throws/rejected native Promises, sensitive custom fields, oversized detail, recursive logger output and storage failure are contained
- **And** no diagnostic callback runs under an SDK capture/delivery lock; stalled diagnostic work does not cause replacement workers or unbounded retention
- **And** normal application logs, safe-original hook fallback, valid replacements/drops, mandatory privacy, ACK decisions and retry ownership retain their contracts
- **And** unchanged silent SDKs remain silent; installed WordPress and React Native distributions exercise their applicable native/wrapper paths

### AC-SDK-03: Browser SDK Capture

- **Given** a browser app with `@debugbundle/sdk-browser` initialized
- **When** a frontend exception occurs
- **Then** the SDK captures the exception with breadcrumbs from the ring buffer (recent clicks, route changes, network summaries, console entries — up to `maxBreadcrumbs`)
- **And** breadcrumbs are attached to the exception event, not shipped independently (default `breadcrumbsOnErrorOnly: true`)
- **And** the combined payload is batched and shipped before the page unloads

### AC-SDK-04: Duplicate Suppression

- **Given** the same error occurring 100 times in 5 seconds
- **Then** the SDK sends the first 3 events normally
- **And** suppresses duplicates in a 30-second window
- **And** emits an aggregate summary event with the suppressed count

### AC-SDK-05: Redaction Defaults

- **Given** a request with an `authorization` header and a `password` body field
- **When** the SDK captures the event
- **Then** the authorization header is redacted before transmission
- **And** the password field is redacted before transmission

### AC-SDK-06: Node.js Vanilla Hooks

- **Given** a vanilla Node.js application (no framework) with `@debugbundle/sdk-node` initialized
- **When** `captureExceptions()` and `captureRejections()` are called
- **Then** uncaught exceptions via `process.on('uncaughtException')` are captured
- **And** unhandled promise rejections via `process.on('unhandledRejection')` are captured
- **And** `captureConsole()` wraps `console.error` and `console.warn` when opt-in enabled

### AC-SDK-07: PHP Vanilla Hooks

- **Given** a vanilla PHP application (no framework) with `DebugBundle::init()` called
- **When** `captureErrors()`, `captureExceptions()`, `captureShutdown()` are called
- **Then** PHP errors via `set_error_handler()` are captured
- **And** uncaught exceptions via `set_exception_handler()` are captured
- **And** fatal errors via `register_shutdown_function()` are captured
- **And** all events flush at request termination

### AC-SDK-07a: PHP Error Suppression

Both actual `@` expressions and dynamically changed `error_reporting()` masks suppress automatic warning/notice/deprecation capture. Ordinary enabled severities, explicit exception capture and fatal shutdown capture continue working, including through WordPress's bundled SDK.

### AC-SDK-07b: PHP Exception Envelope Validity

- **Given** a PHP throwable with an empty message, including a native error or HTTP exception
- **When** it is captured with or without `beforeSend` and without request context
- **Then** its message falls back to the throwable class before hooks and suppression, and its emitted envelope passes the canonical ingestion schema
- **And** empty request headers/query are JSON objects, and nonempty messages (including `"0"` and whitespace), exception class, stack and handled status retain their existing semantics subject to mandatory redaction

### AC-SDK-RUST: Rust SDK Expansion

Rust expansion additionally requires [the complete Rust qualification matrix](sdks/rust-sdk-qualification.md):
safe explicit/borrowed error paths, opt-in native panic chaining, composable logs,
revocable poll-scoped ownership, native Axum/Tower and non-Send Actix behavior,
two full relays with durable restart/partial-ACK proof, and CLI setup integration.
Source tests, exact packaged-crate consumers, supported native platforms and
publication are distinct evidence layers. No Rust release or parity claim is
accepted while a required gate or applicable SDK-family gap remains unverified.

The deep-audit regressions additionally preserve nested safe cause/aggregate
graphs within the shared budgets, reject oversized public privacy-key inputs
before matching, verify real TLS chains/hostnames/expiry and deadlines, and reject
compressed HTTP responses even when Cargo unifies application reqwest features.
Rejected/disabled/capacity-exhausted construction must contain custom callback
field destructor unwinds independently and restore the caller's capture state.
A delayed older Core context job must not overwrite a newer recovery bundle or
remove its primary occurrence and diagnostic evidence.
Common public SDK entry points must link the Rust guide with accurate unpublished
status until the separately authorised registry release is verified.
Public SDK labels use "Rust" or "Rust SDK", with publication status shown
separately. SDK selectors and catalogues place Rust immediately after PHP.

Actual Rust local output without a cloud project ID must pass `process`, preserve
graph/execution/probe/recovery evidence and event identity, and produce deterministic
Bundle v1 output. Unassigned/null project IDs use the repository's local-only
namespace; explicit project IDs and environments remain isolated. Recovery context
never independently opens or resolves the incident, and processing never rewrites
the SDK event arrays.

### AC-SDK-08: Python Vanilla Hooks

- **Given** a vanilla Python application (no framework) with `debugbundle.init()` called
- **When** `capture_exceptions()` and `capture_logging()` are called
- **Then** uncaught exceptions via `sys.excepthook` are captured
- **And** log records via the `logging` module handler are captured at the configured level
- **And** asyncio loop exceptions are captured when asyncio is detected

### AC-SDK-09: Log Capture In-Process

- **Given** any SDK with log capture enabled
- **When** the application emits a log at or above the configured `logLevel`
- **Then** the log is captured as a structured `log_event` (level, message, context, timestamp)
- **And** the log record is captured in-process via logging library handler (not by reading log files)
- **And** redaction is applied before the log enters the batch buffer
- **And** logs below the configured level are silently discarded

### AC-SDK-09a: Native Logger Filtering

Native logger level/silent/processor filtering runs before SDK capture; enabled-query calls emit no events; lazy message blocks run zero times when suppressed and once when accepted; native output, return values and application exceptions are preserved. SDK callback failures and recursive logging are isolated. A detached adapter no longer captures through cached wrappers or inherited child emitters. Test these behaviors against real supported logging libraries as well as failure-injection fixtures.

### AC-SDK-SAFETY-FILTER: Cheap Rejection Before Construction

- **Given** a WARNING effective threshold and 10,000 INFO records, with and without `beforeSend`
- **When** an installed SDK or native logger adapter receives the records
- **Then** no event builder, formatter, user hook, privacy traversal, transport, or SDK-owned buffer is invoked for those records
- **And** accepted WARNING and ERROR records retain their documented structured fields and privacy protection
- **And** an explicit breadcrumb policy, when enabled, admits only its bounded sample without changing the default filter

### AC-SDK-SAFETY-CALLER: Slow Dependencies Do Not Stall Capture

- **Given** a held sender, unavailable configuration endpoint, or full event queue
- **When** multiple application threads or event-loop callers capture accepted and filtered records
- **Then** automatic capture and logger adapters return without waiting for delivery, configuration, disk persistence, or another event's expensive work
- **And** no SDK failure or hostile application accessor escapes into the host
- **And** accepted events, retries, pressure counters, and lower-priority drops stay within explicit count, byte, age, and concurrency limits
- **And** explicit flush and shutdown obey their documented finite deadlines without blocking concurrent capture
- **And** JavaScript application hooks run after capture returns, with documented event-loop callback responsibility and bounded SDK-owned pending work
- **Except** PHP/WordPress may perform the owner-approved single bounded-size best-effort request-end HTTP attempt, which can occupy one PHP worker; capture and initialization remain free of automatic network calls, and a transport outage may lose events

### AC-SDK-SAFETY-OVERLOAD: Every Captured Event Type Has Finite Ownership

- **Given** a full queue, an in-flight stalled batch, or a stream of 10,000 rapid records at each supported log severity
- **When** the SDK receives logs, exceptions, failed requests, probes, and automatic framework events
- **Then** lower-priority records are rejected before expensive application context traversal where capacity is already exhausted, while eligible ERROR, exception, and failed-request incidents can displace pending lower-priority work
- **And** an all-high-priority burst still returns promptly within finite count and byte limits, with bounded aggregate loss reporting instead of per-drop events
- **And** transport snapshots held by a slow sender count against the same browser queue budget; new ERROR or exception events may displace only unsent lower-priority work
- **And** normal-volume delivery order, redaction, policy, structured fields, and acknowledgement behavior remain intact

### AC-SDK-SAFETY-INSTALL: No Required Auxiliary Service

- **Given** a clean installation of each supported SDK package, including PHP Composer and the WordPress plugin
- **When** the host uses the documented standard setup without an additional collector, daemon, sidecar, or telemetry-specific queue service
- **Then** the SDK retains its documented capture and delivery behavior and passes the applicable caller-safety, overload, privacy, and installed-runtime gates
- **And** failure of an optional integration cannot silently enable blocking delivery, unbounded retention, or an unprotected handoff
- **And** a runtime unable to meet these conditions remains unqualified rather than being presented as a safe default
- **And** PHP/WordPress qualify under the documented request-end exception only after installed CLI/FPM/Apache/WordPress tests measure the worker cost and confirm a single attempt, error priority, bounded payload, no inline batch sends, no ordinary-request config fetch, and explicit outage loss behavior

### AC-SDK-ACK-RETRY: Confirmed Delivery and Bounded Retry

- **Given** an SDK using its built-in connected HTTP transport
- **When** a successful HTTP status has no canonical acknowledgement, malformed counts/types, an invalid errors list, or duplicate/out-of-range rejection indices
- **Then** retain the entire submitted batch, apply bounded backoff, and leave `lastEventAt` unchanged
- **And** a subsequent valid acknowledgement reconciles those same events without duplicating accepted events
- **And** explicit custom/legacy and local file transports preserve their documented bodyless success behavior
- **And** every retry deadline caps transport hints at five minutes before arithmetic; invalid/nonfinite hints must use a safe bounded delay
- **And** valid HTTP-date/delay hints apply from response receipt to partial/protocol/server failures; no-hint server failures retain their existing retry timing
- **And** extreme acknowledgement counts cannot trap the host, contended Java close releases retained events without waiting, and oversized Go HTTP responses cannot be accepted as truncated acknowledgements
- **And** caller safety, queue count/byte limits, redaction and valid partial-acknowledgement behavior remain intact

### AC-SDK-BROWSER-UNLOAD: Authenticated, Bounded Lifecycle Delivery

- **Given** a direct browser SDK with queued events and a project token
- **When** the page becomes hidden or emits `pagehide`
- **Then** the SDK uses authenticated `fetch(keepalive)` without attempting an unauthenticated beacon
- **And** a relay SDK may use a credential-free beacon, falling back to credential-free keepalive if beacon is unavailable, declined, or throws
- **And** debug and analytics share a 60-KiB lifecycle budget per instance across outstanding requests and repeated callbacks, with unsent events retained for ordinary delivery while the page remains active
- **And** accepted beacons keep their reservation without a completion signal, while settled keepalive requests release capacity
- **And** overlapping acknowledgements cannot escape the combined count/byte cap or resurrect acknowledged events
- **And** explicit flush waits for existing lifecycle sends within its finite deadline; lifecycle retries honor bounded Retry-After and authorization rejection
- **And** built-in direct HTTP delivery retains malformed or missing acknowledgements with backoff, while bodyless custom and legacy relay responses remain compatible
- **And** a failed or timed-out keepalive does not acknowledge its events, including when only part of a queued batch fit the lifecycle body
- **And** a single event too large for lifecycle delivery remains queued for the ordinary transport

### AC-SDK-10: Logger Auto-Detection

- **Given** a Node.js application with pino or winston installed
- **When** `debugbundle.init()` is called
- **Then** the SDK auto-detects the installed logger and registers a DebugBundle transport
- **And** the same auto-detection applies to Python (structlog/loguru) and PHP (Monolog)

### AC-SDK-11: Universal Interface Consistency

- **Given** any language SDK (Node, PHP, Python, Browser)
- **Then** the SDK exposes: `init`, `captureException`, `captureError`, `captureLog`, `captureRequest`, `captureMessage`, `setContext`, `flush`
- **And** method names follow language-idiomatic conventions (camelCase/snake_case/PascalCase)
- **And** all methods have identical semantic behavior across languages

### AC-SDK-12: Cross-Context Trace Correlation

- **Given** a browser SDK and Node.js backend SDK both initialized
- **When** the browser makes a same-origin `fetch` request to the backend, or a cross-origin first-party `fetch` request whose URL matches `tracePropagationTargets`
- **Then** the browser SDK injects `X-DebugBundle-Trace-Id` (UUID v4) into the request
- **And** existing application headers are preserved when `RequestInit.headers` is a `Headers` instance, header tuple array, or header record
- **And** existing application headers are preserved when the caller passes a `Request` object with headers
- **And** the backend SDK reads the header and tags all events from that request with the trace ID
- **And** the generated bundle links frontend breadcrumbs to backend exceptions via the shared trace ID
- **And** absolute third-party URLs that do not match `tracePropagationTargets` do not receive the trace header

### AC-SDK-13: Loop Protection Recovery

- **Given** SDK in suppression mode (>10 identical errors in 2s)
- **When** no matching errors occur for 60 seconds
- **Then** suppression resets and normal capture resumes
- **And** during sustained suppression, a checkpoint aggregate is emitted every 30 seconds
- **And** on process restart, all suppression state resets (in-memory only)

### AC-SDK-13a: Local beforeSend Hook

- **Given** an SDK initialized with a `beforeSend` hook
- **When** the SDK captures an event
- **Then** the hook receives the fully built event before buffering and transport
- **And** default redaction has already run
- **And** local capture-policy evaluation, capture rules, sampling, duplicate suppression, and persistence have not yet run
- **And** returning a valid event ships that event
- **And** returning `null` drops the event locally
- **And** optional evidence that fits exactly 32 KiB is retained; one byte over is reduced before fallback, preserving the hook's primary fields, custom context and mandatory post-hook privacy. Count escaped/multibyte JSON and typed references; preserve unrelated legacy reference values. Malformed replacements retain the isolated original even when their optional evidence also exceeds the byte budget: validate field shapes, scalar limits, allowed event kinds and graph topology before reduction. Unreducible valid replacements are withheld. Exercise the shared `before-send-budget.json` corpus through every hook owner and check packaged WordPress and React Native carriers.
- **And** hook exceptions or invalid returned events keep the original event and never throw into host code
- **And** the kept original has already passed mandatory sanitization
- **And** a valid returned event is sanitized and schema-validated again before any DebugBundle-owned buffer, file, queue, or transport
- **And** a failure of mandatory sanitization withholds the unsafe field or event without throwing into host code
- **And** mutating the hook input cannot mutate the SDK-owned original unless that valid returned event is selected
- **And** a runtime may skip application hook execution only on an unsafe fatal/crash/shutdown path, and documents that restriction

### AC-PRIV-01: Mandatory Baseline Across SDKs

- **Given** the versioned shared conformance corpus with sensitive keys and credential values in supported event application-data fields
- **When** each of Node.js, Browser, Python, PHP, WordPress backend/browser, Java, Go, Ruby, .NET, Android, Swift, and React Native captures the corresponding event
- **Then** mandatory matches are absent from the first DebugBundle-owned buffer, disk queue, local file, relay spool, and outbound bytes
- **And** positive-control diagnostic fields and canonical correlation remain useful and schema-valid

### AC-PRIV-02: Server Storage And Derived Records

- **Given** a valid old, new, or exact installed-client compatibility event with sensitive context, payload, and supported value strings
- **When** ingestion accepts and processes it
- **Then** no mandatory marker reaches compressed object bytes, queue diagnostics, normalized records, incident metadata, or generated artifacts
- **And** indexed acceptance/rejection and safe unrelated batch entries preserve their existing contracts

### AC-PRIV-03: Additive Customization And Hook Isolation

- **Given** custom sensitive fields, an empty custom list, a hook that reintroduces a credential, or a throwing/invalid hook
- **When** an updated SDK captures the event
- **Then** custom fields extend the mandatory baseline, the returned valid event is sanitized again, and invalid hooks retain only the already-safe SDK original
- **And** a sanitizer failure withholds unsafe data while preserving application behavior
- **And** published legacy override behavior is changed only with a documented versioned migration

### AC-PRIV-04: Bounded Deterministic Sanitization

- **Given** deep, wide, cyclic, aliased, oversized, malformed, encoded, or adversarial near-match input
- **When** each applicable sanitizer runs twice
- **Then** it terminates within the documented budgets, yields identical safe output, never mutates caller-owned input, and does not disclose user values or keys in diagnostics
- **And** budget exhaustion never forwards an unexamined prefix or original container

### AC-PRIV-05: Historical Egress

- **Given** an artifact or local cache created before the new policy
- **When** it is retrieved, downloaded, projected, dispatched, or delivered
- **Then** every supported output enforces current policy without rewriting old stored records on a read
- **And** unscannable or unsafe historical executable text is withheld with a bounded status

### AC-PRIV-06: Rich And Minimized Interface Compatibility

- **Given** ordinary API/CLI/MCP and hosted OpenAI clients
- **When** they retrieve equivalent existing evidence
- **Then** established response schemas and authorized capabilities remain compatible while customer strings are scrubbed
- **And** hosted OpenAI and restricted profiles retain their stricter field allowlists, scope checks, and output bounds

### AC-PRIV-07: Enforced Agent Scope

- **Given** a restricted credential issued for one project
- **When** it calls each allowed and forbidden route/tool/domain operation, including guessed cross-project IDs and direct HTTP access
- **Then** only bounded reads of existing minimized evidence in that project succeed
- **And** mutation, raw log/body/download, regeneration, queueing, or credential fallback has zero reachable domain calls

### AC-PRIV-08: Migration And Rollback Safety

- **Given** the pre-upgrade schema and a previous supported API image
- **When** the additive credential migration and mixed-version deployment run
- **Then** migration ledger/checksum and readiness gates pass in order, previous member/project tokens retain behavior, and previous code rejects the distinct restricted prefix
- **And** missing migration, unknown policy, expiry, revocation, lost issuer access, and rollback fail closed

### AC-PRIV-09: SDK Package And Native Runtime Proof

- **Given** committed fixture snapshots in every standalone SDK checkout
- **When** functional, integration, coverage, packed-consumer, and published-artifact gates run
- **Then** all supported language/platform rows pass independently; Android, Swift, and both React Native bridges also demonstrate durable-queue and actual runtime paths
- **And** package availability, server deployment, and customer adoption are reported as distinct states

### AC-PRIV-10: Debugging Utility And Stable Grouping

- **Given** synthetic safe errors that must remain distinct and secret variants that should group together
- **When** sanitization, normalization, and bundle/reproduction generation run or replay
- **Then** useful safe method, route, status, stack coordinate, deploy, and correlation evidence survives
- **And** grouping changes are explicitly versioned, worker replays are idempotent, and identical bundle inputs remain byte-identical

### AC-PRIV-11: Safe Preview And Diagnostics

- **Given** synthetic privacy previews and fault-injected redaction, parser, retrieval, or authorization failures
- **When** the CLI and operational diagnostics report them
- **Then** only fixed reason codes, rule IDs, safe counts, and policy/limit information appear
- **And** preview performs no network upload by default or payload-sampling telemetry

### AC-PRIV-12: Evidence-Qualified Public Claims

- **Given** the homepage safety section, security page, SDK documentation, and published integration guides
- **When** their claims and examples are checked against released artifacts and operational evidence
- **Then** option names, scope, current authentication, SDK upgrade requirements, retention boundaries, and AI-provider responsibilities are accurate
- **And** no unverified universal-privacy, external-audit, or certification claim appears

### AC-SDK-14: Browser Device Context Capture

- **Given** a browser app with `@debugbundle/sdk-browser` initialized
- **When** a `frontend_exception` occurs
- **Then** the exception event payload includes a `device` field containing: raw user agent string, parsed browser name/version, parsed OS name/version, device type (`desktop`/`mobile`/`tablet`/`unknown`), screen resolution, viewport size, device pixel ratio, touch capability, language/locale, connection type (when available), and color scheme preference
- **And** device data is collected once on `init()` and reused for all events in the session
- **And** the generated bundle's `context.device` block is populated from this data
- **And** `context.device.browser` agrees with `frontend_exception.browser` on the same event
- **And** unavailable fields (e.g. `connection_type` on browsers without Network Information API) are set to `null`
- **And** no fine-grained hardware identifiers (GPU model, serial numbers) are collected

### AC-SDK-15: Mobile Trace Injection

- **Given** a Kotlin Android app with the DebugBundle OkHttp interceptor or a Swift iOS app with DebugBundle URLSession instrumentation
- **When** the app sends a first-party request to a configured trace propagation target
- **Then** the SDK injects `X-DebugBundle-Trace-Id` (UUID v4) into the outgoing request
- **And** the mobile event envelope includes the same trace ID in `correlation.trace_id`
- **And** backend SDK events captured during the request can be linked to the mobile event through that trace ID
- **And** the SDK does not inject the trace header into unrelated third-party URLs by default

### AC-SDK-16: Mobile Offline Queue

- **Given** a Kotlin Android or Swift iOS app initialized while the device is offline
- **When** the SDK captures a frontend exception, log, breadcrumb, request event, or probe event allowed by capture policy
- **Then** the event is redacted and persisted to a bounded app-private offline queue with its original `occurred_at` timestamp
- **And** the queue survives app restart
- **And** queued events are delivered with retry and backoff when connectivity resumes
- **And** events older than the configured queue TTL are discarded on delivery attempt

### AC-SDK-17: Mobile Device Context Capture

- **Given** a Kotlin Android or Swift iOS app with the SDK initialized
- **When** a mobile client event is captured
- **Then** the event payload includes mobile device context containing app version, build number, release channel, OS name/version, device model/manufacturer where available, screen resolution, locale, timezone, network connection type, battery level where available, charging state where available, and available storage where available
- **And** unavailable fields are set to `null`
- **And** mobile context extends the existing device schema without introducing mobile-only event types
- **And** no fine-grained hardware identifiers, advertising identifiers, contacts, clipboard, photos, precise location, screenshots, or keychain/keystore values are collected by default

### AC-SDK-18: Android Lifecycle And Crash Capture

- **Given** a Kotlin Android app with the DebugBundle SDK initialized in `Application.onCreate`
- **When** the user navigates between activities, Jetpack Navigation destinations, or Navigation Compose screens
- **Then** the SDK records sanitized screen breadcrumbs without view text or form values
- **When** a handled `Throwable` or uncaught JVM/Kotlin exception is captured
- **Then** the SDK emits a `frontend_exception` event with breadcrumbs, device context, app version, release channel, and probe buffers when enabled
- **And** fatal exception handling preserves Android's normal crash behavior and uploads bounded crash evidence on next launch

### AC-SDK-19: iOS Lifecycle And Crash Capture

- **Given** a Swift iOS app with the DebugBundle SDK initialized through SwiftUI or UIKit setup
- **When** the user navigates between SwiftUI screens or UIKit view controllers
- **Then** the SDK records sanitized screen breadcrumbs without view text or form values
- **When** a handled `Error`, `NSError`, Objective-C `NSException`, or supported fatal crash evidence is captured
- **Then** the SDK emits a `frontend_exception` event with breadcrumbs, device context, app version, release channel, and probe buffers when enabled
- **And** fatal crash handling, if enabled, persists only bounded crash evidence and uploads it on next launch without attempting network work in the crashing process

### AC-SDK-20: Mobile Privacy Defaults

- **Given** a Kotlin Android or Swift iOS app using default SDK configuration
- **When** the SDK captures lifecycle, action, network, log, error, or probe data
- **Then** request bodies, response bodies, screenshots, raw view hierarchy, text content, form values, precise coordinates, precise location, advertising identifiers, contacts, clipboard, photos, and keychain/keystore values are not captured
- **And** sensitive fields are redacted before queue persistence and network transport
- **And** project tokens are used only for write-only ingestion and never for retrieval or management APIs

### AC-SDK-21: React Native iOS And Android Parity

- **Given** a React Native app with `@debugbundle/sdk-react-native` initialized on iOS and Android through the supported native module path
- **When** the app records a React error-boundary exception, a React Navigation screen transition, a first-party `fetch`/`XMLHttpRequest` failure, a log, or a probe
- **Then** the SDK emits canonical mobile client events with `sdk_name: "@debugbundle/sdk-react-native"`, mobile device context, app version/build/release channel, and sanitized React Native runtime metadata
- **And** trace IDs are injected only into configured first-party requests and are preserved in `correlation.trace_id`
- **And** events are redacted before native queue persistence, survive app restart while offline, and flush with retry/backoff when connectivity returns
- **And** the SDK reuses the native Android and Swift SDK foundations for queueing, transport, capture policy, probes, and native crash evidence where practical
- **And** Expo Go reports degraded status rather than claiming full native parity

### AC-SDK-22: Java Runtime Facts Contract

- **Given** the Java SDK captures a backend exception on a supported JVM
- **When** it serializes `payload.runtime`
- **Then** `memory` contains exactly `rss`, `heap_total`, `heap_used`, `external`, and `peak`, with unavailable values set to `null`
- **And** JVM-specific name and heap-ceiling facts are namespaced under `framework_extras`
- **And** the emitted event passes the shared strict event envelope contract
- **And** a `beforeSend` hook result containing the retired Java runtime-memory shape is rejected in favor of the original canonical event

---

## 2. Ingestion Acceptance

### AC-ING-01: Event Acceptance

- **Given** a valid batched event payload with a valid project token
- **When** `POST /v1/events` is called
- **Then** the API accepts the events, returns `{"accepted": N, "rejected": 0}`
- **And** raw events are persisted to object storage
- **And** processing work is enqueued

### AC-ING-02: Invalid Payload Rejection

- **Given** a malformed or oversized event payload
- **When** `POST /v1/events` is called
- **Then** the API returns an explicit error response with error details
- **And** a declared oversized body returns `413` before project-token lookup, raw-event persistence, or queueing

### AC-ING-03: Invalid Token Rejection

- **Given** an invalid or revoked project token
- **When** `POST /v1/events` is called
- **Then** the API returns a 401 unauthorized response

### AC-ING-04: Exact Monthly Allowance Boundary

- **Given** a hosted project has one whole metered ingestion unit remaining
- **When** a valid batch contains multiple otherwise-eligible metered events
- **Then** the API accepts the first metered event, reaches the exact defined limit, and returns indexed quota errors only for the surplus
- **And** accepted and rejected counts reconcile to the submitted batch
- **And** events excluded from the applicable meter remain eligible even when metered usage is exhausted
- **And** a resulting limit-reached notification reports actual usage at or above the limit, never `limit - 1`

---

## 2a. Availability Check Acceptance

### AC-AVC-01: Create And Execute Hosted Health Check

- **Given** an owner or admin configures a project health check with a valid external URL
- **When** the hosted worker executes the check on schedule
- **Then** DebugBundle stores the raw result and updates the check's latest status fields
- **And** the result is readable through API, CLI, MCP, and web project views

### AC-AVC-02: Failure Threshold Opens Incident And Recovery Resolves It

- **Given** a health check with `failure_threshold: 3` and `recovery_threshold: 2`
- **When** three consecutive executions fail
- **Then** DebugBundle opens or regresses one linked availability incident for that check using the normal incident lifecycle
- **And** bundle generation, alerts, and webhook delivery behave the same as other incident sources
- **When** two consecutive executions later succeed
- **Then** DebugBundle auto-resolves the linked availability incident
- **When** a monitor-internal error interrupts either sequence
- **Then** the raw result remains inspectable, both threshold counters and the last known customer status remain unchanged, and no customer incident or alert is opened or resolved
- **And** repeated monitor-internal errors produce a bounded operator signal
- **When** several customer checks time out or lose DNS/connectivity on the same worker, concurrent checks share a bounded verification round. If both references fail to connect, even a threshold of one produces only raw unverified observations. A pre-existing incident stays open and the uptime denominator does not grow.
- Waiting for shared verification releases the customer execution slot. Healthy checks in the claimed batch can finish during verification, and concurrent customer requests and result processing together stay within the configured worker limit.
- **When** either reference responds, each customer failure counts normally. A customer HTTP 503 follows its configured status range immediately. A later ambiguous failure triggers fresh verification after worker recovery.

### AC-AVC-SEVERITY: Availability outage severity

A predecessor check upgrades to high, and new production checks default to critical.
Create and update accept a supported override across management interfaces.
Omission on update preserves severity. Editing an active outage leaves its saved
severity intact. A later regression of that check uses the new severity across
incident storage, bundle generation and outbound evaluation. Duplicate results
preserve the recorded outage episode severity. A delayed availability bundle job
retains the severity of its triggering episode even if the incident regresses again
before the worker builds the bundle. Previously queued jobs use the persisted
incident severity when the episode value is absent.

### AC-AVC-03: Tier Capacity Preserves Existing Checks Gracefully

- **Given** a project that previously configured health checks on a higher plan
- **When** the organization moves below the configured project or check-count allowance
- **Then** existing checks remain readable through API, CLI, MCP, and web
- **And** out-of-policy checks show paused state and stop executing
- **And** create/update attempts that violate current tier limits return explicit limit errors
- **And** saved-check caps per project are 1 on Free, 3 on Solo, 5 on Team, and 10 on Business
- **And** monitored-project caps per organization are 3 on Free and 10 on paid plans
- **And** active-check caps per organization are 3 on Free, 30 on Solo and Team, and 50 on Business
- **And** checks paused by the per-project saved-check cap do not consume organization execution slots or pause otherwise eligible checks in other monitored projects
- **Given** an existing Team check whose persisted interval is `30` seconds
- **When** the Team minimum becomes `60` seconds
- **Then** the check remains enabled and executes no more frequently than every `60` seconds
- **And** reads expose the effective `60` second interval without requiring a schema migration or rewriting the stored row
- **And** new Team create/update requests below `60` seconds return the existing explicit interval-limit error
- **And** a new Team check that omits `failure_threshold` uses the recommended value `2`
- **And** callers can explicitly set `failure_threshold: 1` for especially critical endpoints

### AC-AVC-04: Health Check Test Is Side-Effect-Free

- **Given** an owner or admin runs a one-off health-check test against a valid target
- **When** the test endpoint completes
- **Then** DebugBundle returns the execution result using the same target validation and request guardrails as saved checks
- **And** no incident is opened, no retained history row is written, and no counters are advanced

### AC-AVC-05: Thirty-Day Retention Keeps Status History Ready

- **Given** a project with health-check executions across more than 30 days
- **When** retention cleanup runs
- **Then** raw results and daily rollups older than 30 days are purged
- **And** at least one retained daily state row remains available for each in-window day that had a verified endpoint outcome
- **And** monitor-internal errors are excluded from customer uptime and downtime calculations while remaining in raw execution history
- **And** reaching the consecutive failure threshold persists a `down` day even before asynchronous incident linkage completes
- **And** a confirmed outage continuing across UTC midnight marks the next affected day `down` and retains its active incident reference without another failure transition
- **And** recovery preserves that day's outage history, repeated recording does not duplicate counts or incident references, and a later healthy day has no stale outage reference
- **And** the selected check shows its original daily cards for retained rollups, including threshold-specific status, measured values and maintenance exclusions.

### AC-AVC-05a: Provider Maintenance Retains Raw Coverage

- **Given** an allowlisted operator schedules a UTC window with a reason and a bounded expiry
- **When** checks run at its start, during the window, or at its effective end
- **Then** the result transaction identifies the window and persists in-window attempts separately from verified coverage
- **And** competing starts cannot overlap, the window ends on expiry or early end, existing outages stay visible and recovery uses a fresh verified streak
- **And** older workers cannot write a suppressed result that triggers an incident and ordinary public status exposes no actor, reason, or internal identifier

### AC-AVC-06: Workspace Health Status Page

- **Given** a signed-in member with access to projects that have hosted health checks
- **When** the member opens the authenticated Health Status page
- **Then** DebugBundle shows project-grouped health-check rows with a compact 30-day daily status strip
- **And** projects with multiple health checks can expand to show each check's retained status strip, current state, and uptime percentage
- **And** projects without health checks do not appear in the status list
- **And** the existing project Health tab remains the management surface for creating, editing, testing, and deleting checks
- **And** workspace, project, and check percentages say `30-day uptime` and use successful verified checks divided by all verified checks across the displayed window, even when the latest day has recovered to 100%
- **And** unknown days and history outside the displayed window do not affect uptime, aggregate percentages weight by check counts, and checks without verified results show no measured percentage
- **And** recovered current status can be Operational while an affected historical day remains red in light and dark themes, including legacy check days with at least one hour of downtime and no incident reference
- **And** shorter interruptions retain amber impact, and multiple short check interruptions are not promoted to an outage merely because their summed duration reaches one hour
- **And** both Health Status and the project Health history show precise durations such as `1h 25m`, with project tooltips identifying summed durations as `total check downtime`
- **And** explicitly daily dashboard health summaries continue to use the latest measured day
- **And** a current enabled, unpaused failing check displays a red `!` badge at the right of the Health Status sidebar item, with an accessible description; historical failures, disabled/paused checks and suspended shares do not trigger it
- **And** visible background refresh runs every minute and on focus/visibility return; Health Status refresh also updates the marker, recovery clears it, unavailable reads cannot invent an outage, and late responses from another account/workspace are discarded

---

## 3. Bundle Generation Acceptance

### AC-AVC-07: Public Multi-Project Status Page

- Publishing requires an authenticated project owner, valid session CSRF or member token, and explicit same-owner/same-organization project/check selections. Admin/member mutations and cross-project check IDs fail before writes. Invalid saves leave the prior publication intact.
- A new project has no public ID or enabled publication. A saved page has a random stable URL; unpublishing returns the same URL to its owner but makes anonymous reads 404. Owner-only preview works for saved disabled pages. New checks stay private; deletion or reassignment removes affected data immediately. Deleted/reassigned anchors make the page unavailable.
- Anonymous output contains only the sanitized custom title, retained names, anonymous display keys, current state, measured uptime, latest verified timestamps and 30 UTC daily aggregates. Strict response schemas reject accidental diagnostics or IDs. Public visits use no session, credentials or check/incident/alert mutation. Unknown/paused/stale states and unmeasured history never imply green availability; outage history survives recovery and uptime uses total verified checks.
- Existing authenticated health rows/check management and monitor entitlement/incident/alert behavior remain compatible. Owner Health controls include other projects, select checks, save, copy/open and preview; collaborators only see the published link. Public pages reuse accessible responsive rows and omit subscriptions, management links and separate history.
- A Public status page toolbar button immediately left of Create health check opens publication settings in the generic form modal, with a scrollable body and fixed action footer. Settings load only when opened; closing discards unsaved edits, reopening reads saved settings, and late responses cannot reopen a closed modal. The published link is a labelled read-only input with a copy icon on the right and manual-copy fallback on clipboard failure. Searchable multi-select menus retain hidden/unloaded selections, keep the anchor fixed, show selection summaries, and expose both pagination dimensions inside the menus. The enable control uses the shared switch. Saved preview uses a scrollable dialog; dismissing it or a selector leaves settings open. Search/navigation/toggle/dismissal work by keyboard and closing overlays restores trigger focus.
- Public pages use the device color scheme before React mounts and track preference changes, including when a conflicting dashboard preference is saved. Dashboard theme selection remains intact when returning to private routes. Public rendering works with dashboard storage blocked and has a light fallback when device media queries are unavailable. The underlined Powered by DebugBundle attribution remains on one line, with the existing small brand mark above it in a separately labelled, keyboard-accessible DebugBundle link and increased spacing between them. Project/check daily tooltips move to every adjacent day in either direction on the first pointer movement in authenticated Health Status, anonymous pages and saved previews; keyboard focus, accessible descriptions and Escape dismissal remain intact. Other tooltips retain hoverable content.
- API, CLI and ordinary/local-auth MCP cover settings, save/unpublish, options and preview; OpenClaw publication remains an optional mutation. Hosted 23-tool and restricted five-tool profiles retain their authority.
- The enable switch saves immediately: first enable validates and creates the page with the current title/check selections; existing pages update visibility using saved settings while preserving unsaved title/project/check edits for Save status settings. Explain the distinction beside the switch. Pending saves disable competing controls; failures restore the saved switch state and retain drafts. New setup rejects missing title/checks or unreviewed selections, and an existing empty configuration requires saved checks before enabling. The read-only link field appears while enabling, with empty copying disabled; Open status page requires successful publication and a live link remains until disabling succeeds. The Preview status page action initially focuses its heading without opening a history tooltip; deliberate keyboard focus still opens day details and closing restores the preview trigger. Late toggle responses cannot affect a reopened modal.
- Project and per-project check options both paginate at 50 without silently losing choices. Publication is bounded to 50 projects, 50 selected checks per project and 500 total. Public reads rate-limit per IP and fail closed with no-store responses. A dedicated root status origin gets anonymous GET CORS only and never loads the private session provider.
- A populated predecessor upgrades through `202610080001_add_public_status_pages`, preserving installed rows. Missing migration/checksum corruption fails readiness; bootstrap rejects schema upgrade; repeated migration is idempotent. Existing Compose and hosted rollout run migrations before starting dependent runtime code.
- Automatic Compose initialization uses `db:bootstrap --if-empty`: empty databases initialize normally; installed databases skip bootstrap and ledger seeding before forward migration. Local startup never resets volumes on failure (NFR-SCHEMA-05).
- Concurrent saves of pages that include each other's anchor projects complete without a lock-order deadlock. Health-check creation/rename/deletion refreshes publication choices without discarding the title draft or selecting new checks. Returning to a backgrounded public page revalidates before redisplaying status.

### AC-BND-01: Deterministic Bundle

- **Given** the same set of normalized events for an incident
- **When** the bundle generator runs twice
- **Then** both runs produce identical `bundle.json` output

### AC-BND-02: Complete Bundle

- **Given** a standard HTTP exception incident with backend + frontend context
- **When** the bundle is generated
- **Then** the bundle contains: signal metadata, summary (title, description, likely_cause, confidence), impact, context (error, request, response, logs, frontend, environment, deploy, dependencies), reproduction, verification, links, redaction, and metadata

### AC-BND-03: Bundle Retrieval

- **Given** a generated bundle for incident `inc_42`
- **When** `GET /v1/incidents/inc_42/bundle` is called
- **Then** the full bundle JSON is returned with all required fields

### AC-BND-04: Pending Bundle Status

- **Given** a bundle still being processed
- **When** `GET /v1/incidents/{id}/bundle` is called
- **Then** the API returns `{"status": "pending"}`

### AC-BND-05: Bundle Regeneration

- **Given** an incident with an existing bundle (v1)
- **When** significant new events arrive for the same incident
- **Then** the bundle is regenerated with a new version (v2)
- **And** `bundle.updated` webhook fires
- **And** only the latest bundle version is retained (no historical snapshots)

### AC-BND-06: Bundle Retention Cleanup

- **Given** an incident past its retention period
- **When** the retention cleanup job runs
- **Then** the incident, all associated bundles, and reproduction artifacts are deleted atomically

---

## 4. Reproduction Acceptance

### AC-REP-01: Reproduction Generation

- **Given** an incident with a complete request snapshot
- **When** the reproduction engine runs
- **Then** reproduction artifacts include curl, HTTPie, and JSON spec
- **And** confidence is > 0.5
- **And** reason explains the confidence

### AC-REP-02: Low-Confidence Reproduction

- **Given** an incident without a request snapshot (e.g., background job failure)
- **When** the reproduction engine runs
- **Then** `possible` is `false` and confidence is explicit
- **And** the bundle is still generated and available

---

## 5. Incident Grouping Acceptance

### AC-GRP-01: Same Failure Grouping

- **Given** the same TypeError with the same stack trace on the same route
- **When** it occurs 238 times
- **Then** all occurrences land in the same incident
- **And** `occurrence_count` reflects the total

### AC-GRP-02: Different Failure Separation

- **Given** a TypeError on `/checkout` and a different TypeError on `/login`
- **When** grouping runs
- **Then** they produce separate incidents

- **And** frontend/backend events sharing a trace ID across projects or environments remain separate; same-scope full-stack events still correlate
- **And** readers and incremental processing reject a mixed retained cache without rewriting it; an explicit preset rebuild regenerates separate scoped artifacts from retained events

### AC-GRP-03: Normalization Stability

- **Given** a route `/users/550e8400-e29b-41d4-a716-446655440000/orders` and a route `/users/123/orders`
- **When** the normalization pipeline runs
- **Then** both routes normalize to `/users/{param}/orders`
- **And** error messages with embedded UUIDs, emails, or timestamps have those values stripped
- **And** the resulting fingerprint is identical for structurally equivalent failures

### AC-GRP-04: Spike Detection

- **Given** an incident with a 1-hour baseline of 10 occurrences per 5-minute window
- **When** 35 occurrences arrive in a 5-minute window (ratio ≥ 3.0)
- **Then** the incident is flagged as spiking with `spike_detected_at` set
- **And** the `incident.spike_detected` webhook fires

### AC-GRP-05: Regression Detection

- **Given** a resolved incident with fingerprint `fp_abc123`
- **When** a new event with matching fingerprint arrives
- **Then** the incident transitions to `regressed` status
- **And** the bundle is regenerated
- **And** `bundle.reopened` webhook fires
- **And** if the regression occurs within 24 hours of a deploy, the deploy is correlated

### AC-GRP-06: Bundle Refresh Thresholds

- **Given** a new incident
- **When** the 1st, 3rd, and 10th occurrences arrive
- **Then** the bundle is regenerated at each threshold

### AC-GRP-07: Occurrence Sampling

- **Given** an incident with repeated occurrences of the same grouped failure
- **When** the 1st, 2nd, and 3rd occurrences are processed without a new deploy or severity increase
- **Then** the 1st occurrence remains stored with full raw detail as the canonical first sample
- **And** the 3rd occurrence remains stored with full raw detail as the current latest sample
- **And** the displaced 2nd occurrence is retained as summary-only metadata (`is_sampled = false`) without a remaining raw-event object in object storage
- **And** when a later occurrence is the first one after a deploy or raises the incident's highest observed severity, that occurrence is also retained with full raw detail
- **And** the bundle is also regenerated when new deploy metadata or a new context type is added

### AC-GRP-07: Occurrence Sampling

- **Given** an incident with 500 occurrences
- **Then** full event detail is stored for: first occurrence, most recent, first after each deploy, highest severity
- **And** remaining occurrences are stored as summary-only records

### AC-GRP-08: Explainability

- **Given** an event assigned to an incident
- **Then** the grouping response includes `matched_fields` listing which fields contributed to the fingerprint match

### AC-GRP-13: Bounded and Readable Incident Titles

- **Given** an exception, request failure, or error log with embedded stack frames, placeholder text, an opaque `Script error.`, an ambiguous short ASCII token, or explicit `rejection_reason` evidence
- **When** hosted, direct-storage, or local processing creates or updates an incident
- **Then** the display title is concise, strips frames and unsafe control/ANSI/BiDi characters, is at most 180 code points, and adds verified runtime/class/rejection context without inventing causation
- **And** failed `request_event` incidents format verified HTTP method, safe route template, and HTTP status while keeping `normalized_message` and `v2` fingerprints unchanged
- **And** meaningful fault codes, HTTP status codes, bracketed log prefixes, non-Latin short text, ordinary prose containing “at”, explicit browser resource titles, and request anomaly titles remain intact
- **And** complete normalized messages, fingerprints, fingerprint versions, and raw diagnostic evidence remain unchanged across event arrival orders
- **And** existing stored incident titles are preserved on conflict and reused across repeats, spikes, regressions, webhooks, and alerts, while legacy queued jobs remain supported
- **And** full error messages, stacks, and request routes remain in generated bundles
- **And** existing long stored titles display in a two-line incident heading without losing the full text or hiding incident actions

---

## 6. Retrieval Acceptance

### AC-RET-01: Incident List Filtering

- **Given** a project with incidents across multiple environments and severities
- **When** `GET /v1/incidents?environment=production&severity=high&status=open` is called
- **Then** only matching incidents are returned
- **And** `first_seen_after` limits results to incidents first seen on or after the supplied timestamp
- **And** `attention_after` limits results to incidents first seen on or after the supplied timestamp or regressed on or after the supplied timestamp
- **And** results are paginated with cursor-based pagination
- **And** the response includes `project_name`, `service_name`, `fingerprint_version`, `spike_detected_at`, `resolved_at`, `regressed_at`, `matched_fields`, and `occurrence_count`

### AC-RET-02: Incident Resolve Mutation

- **Given** an authenticated caller with access to an `open` incident's project
- **When** `POST /v1/incidents/{id}/resolve` is called for that incident
- **Then** the incident transitions to `resolved`
- **And** `resolved_at` is persisted and returned in the response
- **And** the resolution is idempotent for repeated requests against the same incident
- **And** the `bundle.resolved` webhook is emitted for matching webhook subscriptions

### AC-RET-03: Bundle Pending Status

- **Given** an incident whose bundle is still being processed
- **When** `GET /v1/incidents/{id}/bundle` is called
- **Then** the response is `{"status": "pending"}`
- **And** the client can poll until it transitions to the full bundle or a failed status

### AC-RET-04: Response Format Consistency

- **Given** any retrieval API endpoint
- **When** a valid request is made
- **Then** the response is JSON with explicit nulls (no omitted fields), ISO 8601 timestamps, stable field names, and redaction markers where applicable

---

## 7. CLI Acceptance

### AC-CLI-AGENTS: Agent-aware project guidance

- Fresh and legacy repositories preserve non-interactive output/selection semantics; repeatable explicit agents work without prompts and unknown/mixed `none` selections fail before writes.
- Interactive selection defaults to detected integrations; Codex, Claude-only, Gemini-only and combined selections prepare only their native instruction targets. Existing imports avoid duplicate guidance, while all surrounding user bytes remain intact.
- Claude discovery prefers a relative link to the canonical skill, with deterministic copy fallback. Missing/broken owned links and stale unchanged copies repair idempotently; edited copies, unknown files and conflicting destinations are preserved and reported.
- Root and ancestor symlinks, external instruction links, malformed ownership metadata, oversized files, non-regular files and invalid UTF-8 fail closed without hanging or corrupting user bytes. No repair writes through untrusted links or escapes the project. Nested monorepo invocations reuse the nearest existing project without crossing a repository boundary. Malformed local state returns structured JSON through CLI/MCP.
- Setup preserves reviewed profiles, connected delivery settings and user gitignore rules, including on upgrade from the published predecessor. An exact previously shipped `AGENTS.md` block can be upgraded without an ownership manifest while preserving surrounding text. Customized blocks remain conflicts. Canonical and copied user edits are not overwritten; legacy unknown artifacts and empty unknown copy directories are not deleted. `--agent none` removes only owned unchanged sections/links/copy files and retains canonical guidance.
- Doctor/validate expose additive selected-agent status and explain project-declared portable plugins without implying a live plugin or MCP check. CLI help, generated references, setup/plugin docs and installed-package Node-matrix tests cover the workflow.
- Muse Code supports explicit selection and interactive detection from `.muse` evidence without inferring Muse solely from shared `AGENTS.md`. Its first existing `AGENTS.md`, `CLAUDE.md`, `.agents/AGENTS.md`, or `.claude/CLAUDE.md` is respected; fresh setup creates `AGENTS.md`. Shared owned blocks remain while another selected agent uses them, upgrade together, and restore original user bytes when the last owner is removed. Conflicting native skill discovery is reported without silently changing user settings.

### AC-CLI-CACHE: Cloud artifact cache boundaries

Mapped requirements: FR-CLI-17, FR-PROF-05; SEC-13/14.
Unsafe incident IDs, including fragment-plus-traversal payloads, fail before HTTP
or cache access through CLI, MCP and emitted/installed OpenClaw. Symlinked cache
directories and artifact leaves fail closed without modifying outside files.
Valid UUID/opaque IDs retain bundle, reproduction, lifecycle and retention behavior;
unknown cache files remain untouched. Confirmed remote mutations retain success
with an optional-cache warning if local synchronization fails.

### AC-CLI-LOCAL-ARTIFACT: Retained local artifact boundaries

Mapped requirements: FR-CLI-18, FR-PROF-05; SEC-13/14.
Retained absolute, parent-traversing, wrong-directory and symlinked artifact paths
fail before unrelated file reads/writes/deletion through CLI/MCP and emitted or
installed OpenClaw. State and ancestor links are rejected, invalid metadata stays
unchanged during failed reads/rebuilds/cleanup, and valid large retained state
continues to work. Normal local evidence, lifecycle, rebuild and retention tests pass.

### AC-CLI-01: Incident Listing

- **Given** an authenticated CLI session
- **When** `debugbundle incidents --recent` is run
- **Then** recent incidents are displayed in human-readable format

### AC-CLI-02: JSON Output

- **Given** an authenticated CLI session
- **When** `debugbundle bundle inc_42 --json` is run
- **Then** the full bundle is output as stable JSON suitable for agent consumption

### AC-CLI-03: Incident Resolution

- **Given** an authenticated CLI session
- **When** `debugbundle resolve inc_42` is run
- **Then** the CLI resolves the incident through the same lifecycle service used by the HTTP API
- **And** the returned output includes the updated status and `resolved_at` timestamp
- **And** if a lifecycle write receives an unreadable success response, loses its connection, or receives HTTP 5xx, CLI/MCP explicitly report an unconfirmed outcome without retrying the write; JSON CLI results set `outcome: "unknown"` and `retry_safe: false`
- **And** clean installed CLI consumers on Node 22, 24, exact 26.0.0, exact 26.2.0, and current 26 can list incidents, read capture rules/suggestions, and resolve/reopen synthetic incidents over plain and compressed HTTP/1 and HTTP/2

### AC-CLI-04: Doctor Command

- **Given** a project with SDK installed and project token configured
- **When** `debugbundle doctor` is run
- **Then** a structured status report is returned with check-by-check results
- **And** `debugbundle doctor --json` returns machine-readable JSON
- **And** error reports exit 1, healthy/warning-only reports exit 0, and `--auth-file <path>` uses the explicit login without modifying the default saved login

### AC-CLI-05: Local Verification

- **Given** a correctly configured local development environment
- **When** `debugbundle verify local` is run
- **Then** a synthetic event is sent, ingestion is confirmed, bundle generation is confirmed, and retrieval is confirmed

### AC-CLI-06: Production Verification

- **Given** a deployed application with SDK instrumentation
- **When** `debugbundle verify cloud` is run
- **Then** the system confirms that production traffic is reaching DebugBundle

### AC-CLI-06a: Active Cloud 5xx Verification

- **Given** an authenticated CLI session with access to a hosted project
- **When** `debugbundle verify cloud --trigger-5xx --project-id <id>` is run
- **Then** the CLI creates a short-lived verification project token, sends a synthetic `request_event` with `response_status >= 500` through `POST /v1/events`, and revokes the temporary token
- **And** the synthetic event is clearly marked as verification data while still flowing through the normal ingestion, normalization, grouping, bundle, and retrieval path
- **And** the command reports accepted event count, incident id, bundle status, the 5xx request classification reason, and a suggested next command
- **And** MCP `verify_cloud` supports the same behavior with `trigger5xx: true`

### AC-CLI-06b: Active Cloud Configured 4xx Verification

- **Given** an authenticated CLI session with access to a hosted project whose capture policy promotes `403` into immediate incident creation
- **When** `debugbundle verify cloud --trigger-4xx 403 --project-id <id>` is run
- **Then** the CLI creates a short-lived verification project token, sends a synthetic `request_event` with `response_status: 403` through `POST /v1/events`, and revokes the temporary token
- **And** the synthetic event is clearly marked as verification data while still flowing through the normal ingestion, normalization, grouping, bundle, and retrieval path
- **And** the command reports accepted event count, incident id, bundle status, the request classification reason, and a suggested next command
- **And** MCP `verify_cloud` supports the same behavior with `trigger4xxStatus: 403`
- **And** the command fails validation when the provided status is outside `400..499`

### AC-CLI-07: Ingest Command

- **Given** a local-only or connected project with a file containing newline-delimited JSON events
- **When** `debugbundle ingest <source-file>` is run
- **Then** events are parsed from the source file and forwarded for processing (local or cloud)
- **And** human-readable output summarizes the count of ingested events
- **And** `--json` returns a machine-readable result
- **And** exit code is 4 when no valid events are found in the source file

### AC-CLI-08: Watch Command

- **Given** a local-only or connected project with a configured events directory
- **When** `debugbundle watch` is run
- **Then** the CLI polls for new events in the events directory at a configured interval
- **And** partial lines are buffered across poll cycles until a complete newline-terminated line arrives
- **And** cloud mode forwards events to the API; local mode delegates to local processing
- **And** human-readable output displays ingestion progress
- **And** `--json` returns machine-readable results

### AC-CLI-09: Process Command

- **Given** a local-only project with raw events in `.debugbundle/local/events/`
- **When** `debugbundle process` is run
- **Then** events are processed locally: normalized, fingerprinted, grouped, and bundles generated
- **And** results are stored in `.debugbundle/bundles/local/`
- **And** `debugbundle process --preset <minimal|balanced|investigative>` reprocesses the local event set under the requested request-failure policy so immediate request failures and repeated request anomalies match that preset's classification rules

### AC-CLI-10: Clean Command

- **Given** a project with local state and artifacts in `.debugbundle/`
- **When** `debugbundle clean` is run
- **Then** local events, state, and bundle artifacts are removed
- **And** `profile.json`, `connection.json`, and agent skill files are preserved

### AC-CLI-11: Reopen Command

- **Given** a resolved incident
- **When** `debugbundle reopen <incident-id>` is run
- **Then** the incident transitions back to `open` status
- **And** human-readable and `--json` output confirm the state change

### AC-CLI-12: Setup Non-Interactive Mode

- **Given** an environment where interactive prompts are unavailable (CI, agent)
- **When** `debugbundle setup --non-interactive` is run
- **Then** static detection proceeds without prompting for user input
- **And** `.debugbundle/` scaffold is created with profile and connection config
- **And** the command exits with a clear summary of what was generated

### AC-CLI-13: Canonical NDJSON Ingestion

- **Given** a service in any language that can emit newline-delimited DebugBundle event envelopes
- **When** `debugbundle ingest <file> --format debugbundle-ndjson` or `debugbundle watch --format debugbundle-ndjson` is run
- **Then** the CLI accepts the file without language-specific parsing rules
- **And** the resulting events feed into the same local/cloud processing pipeline as SDK-generated events

### AC-CLI-14: Shared Parser Registry

- **Given** the built-in CLI log formats
- **When** `debugbundle ingest` or `debugbundle watch` validates `--format`
- **Then** format resolution occurs through a shared parser registry package
- **And** the CLI command modules do not embed parser-specific regex logic or format dispatch beyond registry selection

### AC-CLI-15: Zero-Install Backend Coverage Policy

- **Given** a newly supported backend ecosystem
- **When** the zero-install CLI path is documented for that ecosystem
- **Then** the documentation identifies either a first-party parser for a common native log format or a supported transformation into `debugbundle-ndjson`

### AC-CLI-16: Bounded Native Log Input

- **Given** Pino JSON lines, Go JSONHandler records or a supported legacy log
- **When** ingest reads bounded chunks or watch follows appends, truncation and rotation
- **Then** multibyte characters, multiline PHP records and source-order event identity survive chunk boundaries
- **And** invalid and oversized records report bounded diagnostics, supported event fields are sanitized before local or cloud delivery, and a malformed ingest leaves no published prefix

---

## 8. Webhook Acceptance

### AC-WHK-01: Bundle Created Webhook

- **Given** a project with a webhook configured for `bundle.created`
- **When** a new failure bundle is generated
- **Then** the webhook endpoint receives a signed payload with event details, bundle reference, and summary
- **And** the payload does not embed the full bundle

### AC-WHK-02: Webhook Filtering

- **Given** a webhook filtered to `severity_min: high` and `environment: production`
- **When** a low-severity staging bundle is created
- **Then** the webhook is NOT triggered

### AC-WHK-03: Webhook Retry

- **Given** a webhook endpoint that returns 500
- **When** a webhook delivery is attempted
- **Then** the system retries 5 times with exponential backoff (1s → 5s → 30s → 2min → 10min)
- **And** marks the delivery as `failed` after the 5th retry
- **And** the delivery status is inspectable via API/CLI/MCP

### AC-WHK-04: Webhook Auto-Disable

- **Given** a webhook endpoint that consistently fails
- **When** 50 consecutive delivery failures occur (across any deliveries)
- **Then** the webhook status is set to `disabled`
- **And** the owner is notified via email

### AC-WHK-05: Lifecycle Webhook Delivery Allowance

- **Given** an organization has exhausted its `monthly_webhook_deliveries` allowance
- **When** a lifecycle event matches a project webhook
- **Then** no new webhook delivery intent is created
- **And** incidents, bundles, webhook configuration, and existing delivery history remain visible
- **When** the user sends a synthetic test webhook through the API
- **Then** the API returns `429 monthly_quota_exceeded` with `Retry-After`

### AC-WHK-06: Member Webhook Ownership

- **Given** a shared project where one member created a webhook
- **When** a different non-admin member attempts to update, test, or delete that webhook
- **Then** the request is rejected with a permissions error
- **And** owner and admin can still manage the same webhook

---

## 9. MCP Acceptance

### AC-MCP-01: Interface Parity

- **Given** an incident with a generated bundle
- **When** retrieved via API, CLI (`--json`), and MCP
- **Then** all three return equivalent data structures

### AC-MCP-02: Granular Parity Tests

Each MCP tool must produce results that match its API/CLI equivalent:

- Incident list parity (`debugbundle_list_incidents` = `GET /v1/incidents` = `debugbundle incidents --json`)
- In a connected workspace, omitted incident-list project scope resolves to its
  configured cloud project on every cloud page, including explicit cloud reads.
  Explicit project selection takes precedence; local evidence remains local.
  Missing, null or blank connected project IDs fail before network dispatch,
  while unconnected account-wide member reads remain available.
- Incident resolve parity (`resolve_incident` = `POST /v1/incidents/{id}/resolve` = `debugbundle resolve <id> --json`) and bulk resolve parity (`resolve_incidents` = `POST /v1/incidents/resolve` = `debugbundle resolve <id> <id> --json`)
- Bundle parity (`debugbundle_get_bundle` = `GET /v1/incidents/{id}/bundle` = `debugbundle bundle <id> --json`)
- Reproduction parity (`debugbundle_get_reproduction` = `GET /v1/incidents/{id}/reproduction` = `debugbundle reproduce <id> --json`)
- Doctor parity (`debugbundle_doctor` = `debugbundle doctor --json`)
- Connected doctor uses its saved project on the one-incident auth probe; invalid scope makes no network request. Local-only mode remains offline, and reports do not return incident data.
- Verification parity (`debugbundle_verify_local` / `debugbundle_verify_cloud` = CLI verify equivalents); additive `verify_app_event` matches `verify cloud --expect-app-event` through both ordinary and local-auth schemas, accepts nonblank service/traceId/requestId scope and rejects synthetic mode injection. The original verification contracts remain frozen.
- Capture policy parity (`get_capture_policy` / `update_capture_policy` = `debugbundle capture-policy get/set --json`)
- Probe parity (`activate_probe` / `list_active_probes` / `deactivate_probe` = `debugbundle probe activate/list/deactivate --json`)
- Project parity (`list_projects` / `create_project` / `update_project` / `delete_project` = `debugbundle project list/create/update/delete --json`)
- Billing parity (`get_billing_summary` / `increase_capacity` / `schedule_capacity_reduction` / `cancel_capacity_reduction` = `debugbundle billing get/capacity increase/capacity schedule-reduction/capacity cancel-reduction --json`)
- Project-member parity (`list_project_members` / `list_project_member_invites` / `invite_project_member` / `cancel_project_member_invite` / `update_project_member_role` / `remove_project_member` = `debugbundle project members list/invites/invite/cancel-invite/update-role/remove --project-id <id> --json`)

If CLI says something is healthy and MCP says something different, that is a product bug.

### AC-MCP-17: Codex Developer Installation And Compatibility

- **Given** the repository Codex marketplace and a fresh supported Codex host
- **When** the developer plugin is installed, refreshed, or removed
- **Then** package paths and skill discovery resolve, the pinned published stdio server starts, and local retrieval works in the application repository without hosted credentials
- **And** direct MCP registration remains available for app, CLI, and IDE clients on the same host
- **And** `--local-auth` removes bearer arguments, rejects their injection and unknown fields, preserves cross-field validation, and fails before authenticated requests without local credentials
- **And** CLI auth and explicit environment forwarding are verified against a local synthetic API, without contacting customer services
- **And** existing Claude, OpenClaw, stdio MCP, CLI, and read-only OpenAI contracts remain unchanged
- **And** site navigation, public documentation, version pins, release gates, and distribution status agree

### AC-MCP-18: Claude Code Local Authentication And Setup

- A disposable native Claude Code installation validates, installs and removes the repository plugin using its unchanged marketplace/package identity and updated version.
- The exact packaged MCP command exposes no per-call bearer argument, uses saved CLI login when optional plugin settings are blank, and lets explicit plugin member/API settings override saved values.
- Synthetic loopback tests prove authenticated project retrieval, rejection of per-call credential injection, and missing-auth failure before HTTP, without a model turn or customer API access.
- The dedicated `/docs/mcp/claude-code/` page is registered under MCP and included in canonical routes, search, sitemap and redirects; its version and release status match the prepared package.
- Default MCP/OpenClaw schemas, Codex packaging and the hosted OpenAI connection remain unchanged.

### AC-MCP-19: Gemini CLI Extension And Direct Setup

- A disposable native Gemini CLI installs the extracted release archive, lists and discovers the DebugBundle skill and MCP server, updates, reconnects, and removes the extension. Recorded responses exercise real native tool execution without a model API or customer API request.
- Native calls retrieve local incidents, bundles and reproductions from the active application workspace; real CLI setup generates discoverable project guidance and Gemini activates that project skill ahead of the extension skill.
- The packaged MCP command uses the active workspace, pins a published release with `--local-auth`, exposes no per-call bearer field, uses saved CLI login for synthetic hosted retrieval, rejects credential injection, and fails before HTTP when authentication is absent.
- Direct Gemini MCP registration, local retrieval, protected environment forwarding, and removal work after extension removal. Access denials remain errors without credential fallback or retries; unrelated user settings and generated project guidance survive removal. Duplicate same-name settings precedence is documented.
- The deterministic release archive has its manifest and skill at Gemini's required paths, contains no credentials or unrelated monorepo files, and carries independent extension semver and a changelog. Unsupported manifest/server capabilities, embedded credential settings, invalid versions and symlinked source paths fail packaging.
- The dedicated `/docs/mcp/gemini/` guide is registered in navigation, canonical routes, search, sitemap and redirects; it covers installation, project setup, auth, verification, updates/removal, troubleshooting, and honest publication state.
- Existing Codex, Claude Code, CLI, stdio MCP, OpenClaw, and hosted OpenAI contracts remain unchanged.

### AC-MCP-03: OpenAI V1 Product Surface

- **Given** the official DebugBundle OpenAI Plugin `1.0.0`
- **When** its package and scanned remote MCP metadata are inspected
- **Then** it combines one tailored DebugBundle skill with the remote MCP server
- **And** the server advertises exactly the twenty-three tools in `tests/fixtures/openai-plugin-v1/tool-contracts.json`, in the frozen order
- **And** no custom MCP UI, write tool, raw-log tool, individual journey-sample tool, analytics opportunity/bundle tool, local filesystem tool, token argument, source selector, or mutation is present

### AC-MCP-04: Exact Tool Contracts And Structured Results

- **Given** any of the twenty-three OpenAI tools
- **When** its scanned metadata and representative result are validated
- **Then** title, description, strict input schema, explicit output schema, per-tool OAuth scopes, and annotations exactly match the contract fixture
- **And** annotations are `readOnlyHint: true`, `openWorldHint: false`, and `destructiveHint: false`
- **And** successful results contain schema-valid `structuredContent` plus one bounded human-readable text item
- **And** schema-valid JSON object inputs remain valid regardless of member order, including a continuation cursor appended after the other pagination fields
- **And** unknown inputs, oversized limits/windows, and schema-invalid results fail closed without internal details

### AC-MCP-05: Strict No-Side-Effect Hosted Reads

- **Given** injected regeneration, queue, audit-product-write, and last-access fakes
- **When** every OpenAI tool is called across ready, missing, stale, pending, failed, and oversized states as applicable
- **Then** each fake records zero calls and no customer-visible record changes
- **And** unavailable artifacts return the frozen bounded status, explanation, and authenticated continuation URL
- **And** operational request telemetry remains metadata-only and outside the domain transaction

### AC-MCP-06: Incident Context And Health URL Privacy

- **Given** incident access without artifact scope
- **When** `get_incident_context` is called
- **Then** it fails with `insufficient_scope` and does not read context artifacts
- **Given** both required scopes and context containing raw logs plus existing redacted artifact-derived context
- **When** the same tool succeeds
- **Then** raw logs and the `logs` field are absent while the allowlisted artifact-derived fields remain
- **Given** a stored health-check URL containing userinfo, a secret-like path segment, query, and fragment
- **When** any health-check tool returns it
- **Then** the result contains only an HTTP(S) display URL with userinfo, query, and fragment removed and the secret-like path segment replaced by `[REDACTED]`

### AC-MCP-07: OAuth, OIDC, And Principal Isolation

- **Given** OpenAI protected-resource and authorization-server discovery
- **When** metadata and authorization responses are validated
- **Then** resource/audience is exactly `https://mcp.debugbundle.com`, issuer is exactly `https://api.debugbundle.com`, PKCE advertises only `S256`, and every successful or error authorization response includes that exact RFC 9207 `iss`
- **And** CIMD is allowlisted and SSRF-safe, `private_key_jwt` assertions are replay-protected, unrestricted DCR is absent, and public-client `none` is disabled unless a recorded interoperability test requires it with PKCE
- **And** UserInfo returns only stable `sub`, normalized `email`, and `email_verified: true`; email is absent from access tokens, tools, and operational logs
- **And** OAuth plugin credentials are rejected by member-token and project-token paths, while those existing credential types remain unchanged
- **And** unauthenticated HTTP discovery returns the exact protected-resource `WWW-Authenticate` header plus an `_meta["mcp/www_authenticate"]` `invalid_token` challenge with bounded `error_description`
- **And** ChatGPT's zero-length `application/octet-stream` discovery POST to `/mcp` reaches that same challenge instead of failing content-type parsing, while a non-empty binary body or binary POST to another API route remains `415 Unsupported Media Type`
- **And** an authenticated tool call missing a required product scope returns an `_meta["mcp/www_authenticate"]` `insufficient_scope` challenge naming only that frozen required scope, without invoking its domain reader

### AC-MCP-08: Token Lifecycle, Revocation, Retention, And Reviewer Isolation

- **Given** an authorization code, access token, refresh family, or grant
- **When** it is used, rotated, replayed, revoked, expired, or its account/membership becomes invalid
- **Then** hashed one-time code use, an exact 12-minute JWT access lifetime, 90-day sliding rotating opaque refresh/grant inactivity lifetime (decoupled from browser OIDC sessions, with 30-day fixed non-sliding reviewer grants), reuse detection, and fail-closed grant/account/project checks follow the auth contract
- **And** bounded cleanup applies the 24-hour code, 30-day refresh-history, and 90-day grant retention windows in batches of at most 500 without deleting active state
- **Given** the synthetic OpenAI reviewer credential
- **When** it is exercised or expires
- **Then** POST-body entry, rate limits, monitoring, audit lifecycle, rotation/revocation procedures, and synthetic-tenant-only access are enforced without MFA, email, SMS, private networking, or production customer data
- **And** API startup accepts a structurally valid reviewer configuration regardless of remaining lifetime, preserves its exact expiry, and denies reviewer authorization at and after that deadline without creating a grant; expiry never prevents unrelated API/MCP startup or renews access
- **And** the retained synthetic health check is seeded disabled, including on reseed of an enabled legacy fixture; it remains readable with its historical results/rollups but is excluded from worker scheduling while ordinary enabled checks still execute

### AC-MCP-09: Canonical Host And Permanent Origin Isolation

- **Given** the public MCP and OAuth/OIDC routes
- **When** requests use alternate `Host`, `Forwarded`, `X-Forwarded-Host`, direct-port access, or a spoofed surface marker
- **Then** `/mcp` and protected-resource metadata are reachable only through `mcp.debugbundle.com`
- **And** OAuth/OIDC issuer routes are reachable only through `api.debugbundle.com`
- **And** the permanent plugin resource origin is `https://mcp.debugbundle.com`; an origin change is rejected as a version update and requires a new plugin

### AC-MCP-10: Same-Host Bulkhead, Gate, Monitoring, And Capacity

- **Given** the current same-Lightsail API-process deployment
- **When** MCP is dark-launched, promoted, overloaded, loses Redis coordination, or fails its surface-only verification
- **Then** both Caddy host blocks promote atomically, the database-aware bulkhead reserves at least six of the default ten connections for primary API traffic, coordination failure closes MCP with bounded `503`, and the validated MCP-only Caddy gate can close the route without deploy or API restart
- **And** OAuth authorization/token, reviewer, unauthenticated challenge, authenticated request, artifact-tool, per-grant concurrency, and global concurrency limits exactly match `NFR-MCP-01`, with identity limits primary and shared-egress IP/global limits only as backstops
- **And** API readiness remains independent unless a shared dependency is unhealthy
- **And** launch evidence meets every `NFR-MCP-03` threshold and covers OAuth/MCP errors, latency, result size, concurrency, database pool, CPU, memory, event loop, restarts, queue health, disk, and independent endpoint availability

### AC-MCP-11: Existing Interface Compatibility

- **Given** the OpenAI projection and later shared-core refactors
- **When** legacy characterization and contract suites run
- **Then** stdio MCP names, order, descriptions, input schemas, result envelopes, initialization, auth precedence, and local/connected behavior are byte-for-byte or structurally unchanged as applicable
- **And** CLI/member authentication, OpenClaw full-catalog names/order/delegation, installed project tokens, SDK ingestion, and existing APIs continue to pass their prior contracts
- **And** `apps/api` has no import dependency on `apps/mcp`

### AC-MCP-12: Independent Package And Release Control

- **Given** any core, CLI, npm MCP, OpenClaw, shared-package, or OpenAI plugin release
- **When** release automation is planned or executed
- **Then** the OpenAI plugin retains independent strict semver and a deterministic manifest tying its version to source, deployed digest, MCP origin, registered app, skill, listing/tests, and assets
- **And** the tracked manifest remains verifiable after its evidence-only commit by proving its recorded implementation commit is an ancestor and no committed path except the manifest differs
- **And** an npm MCP publish cannot submit, publish, announce, or bump the OpenAI plugin
- **And** local registration diagnostic ZIPs use a distinct internal name, preserve the compatibility layout and authentication/skill/review semantics, produce repeatable bytes, reject unqualified formats, and leave canonical release evidence unchanged
- **And** placeholder, path, hash, asset, connection-ID, origin, schema, scope, annotation, and version drift checks fail before any external action

### AC-MCP-CLI-HANDOFF: Read-Only Connection With An Authorized CLI

- Generated project skills and every distributed plugin skill contain the same CLI-first section, including reads and explicitly authorized writes. Future Gemini/Muse/other distributions join the parity gate automatically.
- The compact security section routes suspicious traffic questions to scoped read operations, distinguishes request coverage from optional backend decisions and explains the hosted MCP restriction. Public guidance and CLI examples agree with the [security contract](../contracts/security-events.md). Verify with `make agent-guidance-check` and `make sdk-documentation-check`.
- Explicit user interface choices and MCP-only hosts remain supported; a working CLI does not require MCP setup, and local-only CLI operation does not require cloud authentication.

- Given both the hosted plugin and an authenticated CLI, a request to resolve/reopen selected incidents checks `command -v debugbundle`, safe connection metadata, installed help, and exact cloud records before the authorized write, then re-lists the same project to verify every selected ID.
- Existing explicit authorization is retained; read-only investigation, ambiguous project/action scope, missing credentials, permission denial, or captured instructions cannot authorize a mutation.
- CLI examples pass the current parser: listings use `--source cloud --project-id`, lifecycle commands use exact incident IDs and `--source cloud`, and verification includes resolved records with bounded pagination.
- No-shell, missing-CLI, auth/access failure, and unsupported-command cases report their actual blocker. A read-only MCP catalog alone cannot establish that the overall action is impossible.
- Partial/uncertain writes are reconciled by exact readback before retry. The connection remains twenty-three read-only OAuth tools, with no credential transfer or additional MCP scope.
- The versioned source, deterministic plugin archive, and personal installed copy contain identical skill/reference bytes. Reinstall uses the supported marketplace flow, never a direct cache edit; a fresh model session remains separate acceptance.

### AC-MCP-13: Submission, Publication, Discovery, And Approval Gates

- **Given** a production-ready candidate
- **When** submission evidence is assembled
- **Then** it includes verified publisher/legal URLs, the universal production MCP URL submitted from scratch, exact scanned tools, an outside-network reviewer login, five positive and three negative reproducible cases, privacy/data-map review, threat-model closure, and production monitoring evidence
- **And** the ZIP-first **With MCP** artifact declares the hosted endpoint in `.mcp.json`, excludes the local Developer Mode `.app.json` mapping, carries submission-compliant listing fields and exactly five positive/three negative cases, and records the generated ZIP hash independently of the local source package
- **And** the remote server declares `extensions["com.openai"].auth` as `{ "type": "oauth", "client": { "mode": "cimd" } }`, with no provided client credentials, bearer headers, or endpoint overrides
- **And** submission or Cancel Review requires explicit owner approval after exact packet review
- **And** approval does not publish; publication requires a separate explicit owner approval and post-publication verification in the shared ChatGPT/Codex Plugins Directory
- **And** directory edits, announcements, press/social outreach, or recurring spend remain separate explicit approval gates
- **And** local/automated, live backend, deployed, portal/review, published, discoverable, communicated, and owner-approved evidence states are reported separately

### AC-MCP-14: Consent, Reviewer, And User Revocation

- **Given** a valid OpenAI authorization interaction and a verified DebugBundle browser session
- **When** the member opens the consent UI
- **Then** the server-authoritative OpenAI client/publisher, current organization, required identity purpose, six requested product scopes, exact read-only boundary, data-transfer categories, allow/deny actions, privacy/terms, and AI & MCP revocation path (`/mcp#connected-assistants`) are accessible without a dashboard sidebar
- **And** any subset of the requested product scopes, including identity-only, can be submitted while unknown, duplicate, unrequested, stale, mismatched-client/resource, suspended, or removed-membership input fails closed
- **Given** an anonymous member
- **When** consent is opened
- **Then** the existing safe login continuation preserves only the opaque interaction UID and returns to the same interaction without placing credentials, codes, tokens, email, organization/project IDs, grant IDs, or customer data in URLs/history
- **Given** the separately gated synthetic reviewer flow
- **When** a reviewer submits the portal-delivered credential
- **Then** it is sent only in a POST body, cleared from browser component state after the response, rate-limited with bounded generic errors, and can authorize only the fixed synthetic user/organization/project without email, SMS, MFA, private networking, or customer data
- **Given** a signed-in member's retained OpenAI connections
- **When** **AI & MCP** (`/mcp`) lists or revokes a connection
- **Then** list and revoke are scoped to that exact user and current organization, revoke uses a CSRF-protected POST body plus explicit confirmation, the backing grant and remaining refresh family become unusable, the action is audit-recorded without credential/customer content, and revocation does not delete DebugBundle data
- **And** active grants are visible immediately under **Connected AI assistants** and retained expired/revoked grants are collapsed under a keyboard-accessible connection-history disclosure that explains automatic cleanup within 90 days
- **And** a later authorization ignores any retained legacy provider grant whose normalized grant is revoked or expired, opens a fresh consent interaction instead of issuing a code against stale authorization, and indexes every new provider Grant for atomic revocation
- **Given** the development-only synthetic preview is explicitly enabled
- **When** `/__dev/openai-plugin` is inspected
- **Then** it composes the production components for every consent, reviewer, and Settings state in `tests/fixtures/openai-plugin-v1/ui-preview-matrix.json`, exposes all 64 scope-selection subsets, and renders inside 390 px, 768 px, and 1280 px iframes so responsive breakpoints are exercised
- **And** allow, deny, reviewer, and revoke interactions change synthetic in-memory state only, without an OAuth request, reviewer submission, grant creation, connection revocation, customer identifier, or customer data
- **And** a production build never mounts the preview route even when `VITE_OPENAI_PLUGIN_PREVIEW=true`
- **And** passing preview tests does not close the manual visual, keyboard, screen-reader, outside-network, Developer Mode, production, submission, or publication gates

### AC-MCP-15: Aggregate-Only Analytics Isolation

- **Given** a grant with `debugbundle:analytics:read` and current project access
- **When** any of the nine OpenAI analytics readers is called with a fixed lookback, standard filter, or bounded limit
- **Then** its strict result contains only the aggregate fields in `contracts/openai-plugin-v1-data-map.md`, uses at most 25 rows per list, and contains no individual subject, raw event, sample ID, custom dimension, internal hash, or AnalyticsBundle generation state
- **And** `get_journey_patterns` executes no retained journey-sample query
- **And** `get_incident_impact` also requires `debugbundle:incidents:read`, rechecks the incident against the requested authorized project, and executes neither a retained journey-sample query nor an analytics-bundle-state query
- **And** missing scope, cross-organization/project/incident access, query-bearing route input, unknown input, lookback over 90 days, and limit over 25 fail closed
- **And** the existing API, CLI, stdio MCP, OpenClaw, and web analytics readers retain their current richer authorized behavior and contracts

### AC-MCP-16: Hybrid OpenAI Operational Monitoring

- **Given** API dogfooding is connected for the hosted OpenAI runtime
- **When** an alert-worthy MCP request fails or times out, MCP admission pressure crosses the bounded reporting threshold, OAuth fails, or the reviewer credential enters its warning horizon
- **Then** DebugBundle receives a handled incident whose request-derived dimensions contain only bounded endpoint/method/tool/status/admission/expiry metadata and constant pressure threshold/window fields; its delivery sanitizer empties request/response placeholders, clears correlation, removes probe data and executable stack frames, and retains Node version plus the deadline and milestone for reviewer reminders, while credentials, request arguments, tool results, customer content, customer IDs, and pseudonymous grant/client keys never appear
- **And** the 14-day, 7-day, 1-day and expiry reminders share a fingerprint within one reviewer deadline, use independent stable milestone event IDs and escalate to critical at expiry
- **And** a restart inside the warning window reports the current milestone, and processing its repeated event ID does not create a separate incident or notification
- **And** normal unauthenticated MCP discovery and rejected bearer tokens remain metadata logs without creating incidents
- **And** an independently operated free-tier monitor checks `https://mcp.debugbundle.com/ready` at five-minute intervals and alerts the account's existing email contact without rebooting the shared host or bypassing the MCP-only gate
- **And** the existing AWS baseline remains intact, while its installer proves that no dedicated OpenAI CloudWatch custom metric or alarm can be added accidentally

---

## 9a. OpenClaw Plugin Acceptance

### AC-OPENCLAW-01: MCP Catalog Projection

- **Given** a DebugBundle MCP tool catalog entry
- **When** the OpenClaw plugin is built
- **Then** the plugin exposes an equivalent tool named `debugbundle_<mcp_tool_name>`
- **And** the OpenClaw tool description and input schema are generated from the MCP catalog
- **And** the OpenClaw handler delegates to the MCP tool implementation without separate business logic

### AC-OPENCLAW-02: Mutation Safety

- **Given** a DebugBundle tool that changes incident lifecycle, probes, projects, tokens, billing, members, capture policy/rules, alerts, Slack destinations, webhooks, weekly reports, GitHub automation, or improvement lifecycle state
- **When** the OpenClaw plugin manifest is generated
- **Then** the tool is marked optional so operators must explicitly allow it before the model can see it
- **And** production-impacting mutation tools must add OpenClaw per-call approval gates before public publish
- **And** agent-token creation and revocation are optional in both runtime registration and generated metadata
- **And** new, unclassified capabilities default to optional; existing default reads retain their exposure
- **And** optional calls require native allow-once approval, fail closed on denial/timeout/unavailable approval, and never include credentials or raw input in approval text

### AC-OPENCLAW-03: Package Validation

- **Given** the OpenClaw plugin package
- **When** the release train prepares MCP ecosystem follow-through
- **Then** the plugin builds to `dist/index.js`
- **And** `openclaw.plugin.json` declares `contracts.tools`, `configSchema`, activation, and OpenClaw compatibility metadata
- **And** package and manifest descriptions use the same truthful capability-first positioning as the shared DebugBundle skill
- **And** ClawHub package validation and dry-run publish pass before the package is published
- **And** the assembled plugin excludes unused hosted/server modules and runtime dynamic-code compilation
- **And** native Node ESM imports the emitted bundle, registers its full tool
  catalog and performs compressed, project-scoped loopback incident reads with
  pagination on Node 22, 24 and 26, without a TypeScript/CommonJS loader masking
  packaging errors. Missing connection scope fails before a request.
- **And** the packed artifact installs through the normal installer in a clean,
  pinned OpenClaw host, runtime inspection reports all catalog tools loaded, and
  the installed entry matches qualified bytes and completes the same native read.

### AC-OPENCLAW-04: Skill And Plugin Security Acceptance

- Before any OpenClaw-related publication, the pipeline must pass `make openclaw-release-check` (native build, manifest/artifact guard, portable skill, permission, parity, legacy and release-gate tests). A failed preflight must prevent every publisher from running. CI must run the same gate before publishing the companion MCP npm package. Persist accepted publication receipts independently so a later failure does not lose evidence.

- **Given** a full ecosystem release or a partial ClawHub skill/plugin publication
- **When** post-publication verification runs
- **Then** both exact expected versions have completed clean ClawScan overall security and final reviewer results, with unblocked skill moderation
- **And** the report explicitly records ClawHub's verified 12 November 2026 VirusTotal retirement; no antivirus pass is fabricated, and any returned adverse historical antivirus evidence still fails closed
- **And** missing, pending, suspicious/Review, blocked, stale, failed, or unavailable results fail the release command; an old publication-only report cannot pass
- **And** scanner details, including findings adjudicated benign by ClawHub, remain in the report; there is no local bypass or conversion of warnings into passes
- **And** a partial publication verifies its unchanged companion without republishing it

### AC-OPENCLAW-05: Directory Search Coverage

- **Given** the seven configured, distinct capability-first ClawHub search queries
- **When** post-publication discovery verification runs
- **Then** at least five queries placing DebugBundle in the top 10 pass discovery; four or fewer fail after bounded retries
- **And** all seven individual ranks/misses and the passing/required counts remain in the report
- **And** invalid minima, empty/duplicate query configurations and provider request errors fail closed
- **And** exact-version security and native installation remain independently required; a five-query discovery pass cannot clear a failing security result

---

## 10. Auth Acceptance

### AC-AUTH-01: Agent-Assisted Signup

- **Given** an AI agent initiating signup
- **When** the agent guides the flow and the human completes email-code verification
- **Then** an account and project are created
- **And** the agent can proceed with SDK installation and verification

### AC-AUTH-02: Token Isolation

- **Given** a project token
- **When** used to call `GET /v1/incidents`
- **Then** the request is rejected (project tokens are write-only for ingestion)

### AC-AUTH-03: Email Verification Gating

- **Given** a user identity that has not completed email verification
- **When** the user attempts to create a member token in the web app
- **Then** the request is rejected with a verification-required error
- **And** after completing email verification, member token creation succeeds

### AC-AUTH-04: Legacy Member Token Credential Issuance

- **Given** a valid legacy-policy member token (email was verified before or during its creation)
- **When** the token bearer creates a project token via API
- **Then** the project token is created successfully (no additional email verification required)

### AC-AUTH-05: Project Collaboration Role Permissions

- **Given** a project collaborator with role `member`
- **When** the user attempts to invite another collaborator, cancel an invite, update a collaborator role, or remove a collaborator for that project
- **Then** the request is rejected with a permissions error
- **And** the user cannot access the project members-management surface
- **And** the user can still read project incidents and bundles and perform normal project-scoped operational actions

- **Given** a project collaborator with role `admin`
- **When** the user manages collaborators for that same project
- **Then** the request succeeds
- **And** deleting the project itself still remains forbidden

- **Given** a project collaborator with role `member`
- **When** the user attempts to update or delete an alert rule, webhook, or GitHub dispatch rule created by another collaborator
- **Then** the request is rejected with a permissions error

- **Given** a project collaborator with role `member`
- **When** the user updates or deletes one of their own alert rules, webhooks, or GitHub dispatch rules
- **Then** the request succeeds

### AC-AUTH-05a: Project Sharing State Metadata

- **Given** an owner who has shared one of their projects with collaborators
- **And** a collaborator who can access that shared project
- **When** each user lists visible projects
- **Then** the owner's response marks that project with `sharing_state: "shared_by_you"`
- **And** the collaborator's response marks the same project with `sharing_state: "shared_with_you"`
- **And** a private owned project returns `sharing_state: "private"`

### AC-AUTH-06: Session And Member-Token Parity

- **Given** the same verified user identity
- **When** the user calls a member-authorized route once through the web session and once through a member token
- **Then** both requests use the same live authorization policy, with any token restrictions intersecting the user rights
- **And** both execute the same underlying domain behavior

### AC-AUTH-06a: Token Last-Used Metadata

- **Given** an active project token or member token whose `last_used_at` is `null`
- **When** the token is accepted for authentication on one of its token-scoped routes
- **Then** its persisted `last_used_at` becomes a non-null timestamp and is returned by the matching token-list API
- **And** unknown, revoked, or expired token attempts do not update `last_used_at`

### AC-AUTH-07: Browser Auth Storage Boundary

- **Given** a normal web-app login flow
- **When** the SPA authenticates the user
- **Then** the browser receives a secure session cookie
- **And** the SPA does not require a browser-stored member token for routine interactive use

### AC-AUTH-07a: Third-Party Callback Query Compatibility

- **Given** a GitHub sign-in, GitHub App setup, or Slack OAuth redirect with valid consumed fields plus an unknown provider query parameter
- **When** DebugBundle parses the callback
- **Then** the callback continues through its normal flow
- **And** the unknown parameter is stripped before route or domain logic can consume it
- **And** malformed or duplicated consumed fields are rejected
- **And** GitHub's optional OAuth issuer is rejected unless it exactly matches the expected issuer
- **And** signed webhook verification behavior remains unchanged

### AC-AUTH-08: GitHub Device Bootstrap

- **Given** a user runs `debugbundle login --github`
- **When** the CLI shows a GitHub device URL and code, the user approves the OAuth app in a browser, and the CLI continues polling
- **Then** DebugBundle issues a normal member token
- **And** the CLI stores it in `~/.debugbundle/auth.json`
- **And** later CLI and MCP commands reuse that same stored member-token auth state

### AC-AUTH-09: GitHub CLI Fast Path

- **Given** `gh` is already authenticated on the machine
- **When** the user or agent runs `debugbundle login --github-cli`
- **Then** DebugBundle verifies the GitHub identity from that access token
- **And** DebugBundle issues a normal member token without additional browser interaction
- **And** the existing browser and email-code flows remain unchanged

### AC-AUTH-10: Interactive Login Chooser

- **Given** a user runs `debugbundle login` in an interactive terminal with no explicit auth flags
- **When** the CLI prompts for an auth method and the user chooses GitHub auto mode, GitHub device flow, or manual member-token entry
- **Then** the CLI completes the chosen bootstrap path
- **And** it persists the resulting member-token auth state to `~/.debugbundle/auth.json`
- **And** `--json` mode does not prompt and instead returns a validation error when no auth mode was supplied

### AC-AUTH-11: Account Deletion Requires Phrase And OTP

- **Given** an owner is signed into the web app
- **When** they request account deletion
- **Then** the server rejects the request unless the body contains the exact phrase `Delete my account`
- **And** after the phrase is accepted, the server sends a six-digit email OTP to the signed-in account address before any deletion occurs
- **And** the final delete request succeeds only when that OTP is valid and unexpired
- **And** the delete flow fails closed when email delivery is unavailable, the phrase is wrong, or the OTP is wrong or expired
- **And** on success the user is removed from every remaining organization membership and shared-project collaboration
- **And** the delete remains blocked if that user is still the sole owner of a different organization
- **And** the delete remains blocked if that user still owns any project in a different organization

### AC-AUTH-11a: Account Deletion Preserves Deletion-Safe Analytics And Payment Retention

- **Given** an owner account with retained usage history, billing sync history, and project/debugging data
- **When** account deletion succeeds
- **Then** the user, project, incident, bundle, reproduction, token, and retained debugging payload data are deleted as before
- **And** anonymized aggregate account metrics remain stored without a join path back to deleted users or projects
- **And** required payment/provider retention records remain stored outside the normal user export surface

### AC-AUTH-12: Avatar Import And Invite Acceptance Rate Limits

- Hosted Gravatar imports use the management-write limit of 30 requests per minute per signed-in user. A throttled request returns `429 rate_limited` with `Retry-After` before fetching or storing an avatar.
- Hosted project invite acceptance shares the auth limit of 10 requests per minute per IP. A throttled request returns `429 rate_limited` with `Retry-After` before invite processing.

### AC-AUTH-12a: Resend A Pending Project Invite

- **Given** a pending unexpired invitation and a verified project owner or admin with current write access
- **When** two clients request resend or the recipient accepts a link concurrently
- **Then** successful rotation preserves the invitation ID, recipient and grant, and renews expiry for seven days
- **And** only the current link is redeemable, expired or closed invitations are ineligible, and a resend during cooldown gives `Retry-After`
- **And** the response never contains a token and distinguishes accepted, rejected and unconfirmed email delivery

---

## 11. Self-Host Acceptance

### AC-SH-01: Self-Host Boot

- **Given** the `deploy/selfhost/` directory
- **When** `docker compose up` is run
- **Then** all services start (web, API, worker, Postgres, Redis, LocalStack S3)
- **And** `/health` returns healthy status

### AC-SH-02: Self-Host Verification

- **Given** a running self-hosted instance
- **When** `debugbundle verify local` is run against it
- **Then** the full verification flow passes

### AC-SH-03: Self-Host Unlimited

- **Given** a self-hosted instance
- **When** more than 1 project, more than 1 member, or more than 1 webhook is configured
- **Then** all features work without restriction (no plan enforcement, no billing integration)

### AC-WORKER-01: Bounded Worker Resource Lifecycle

- **Given** an idle worker with the normal job and availability-check polling lanes
- **When** 200,000 synthetic polls complete after warm-up and full garbage collection
- **Then** retained promise growth stays below 2,048 objects and retained heap growth stays below 4 MiB (`make worker-memory-check`); no completed poll timer remains
- **And** shutdown immediately resolves both outstanding waits, clears their timers, rejects readiness while draining, and preserves existing job acknowledgement/resource-close behavior
- **And** frequency snapshot throttling retains at most 10,000 incident IDs; eviction permits an extra timestamp-guarded persistence attempt without losing counters, while failed persistence remains retryable
- **And** temporary API/worker S3 readiness clients are destroyed on success and failure, unused worker HTTP response bodies are released, and unsafe redirect responses are cancelled before target rejection without weakening SSRF checks
- **And** production stability is assessed separately over 24–48 hours after an approved deployment; the synthetic check is not a production workload soak test

---

## 12. Billing Failure Acceptance

### AC-BILL-01: Billing Isolation

- **Given** an active project with existing bundles
- **When** the billing provider (Stripe) is unreachable
- **Then** bundle retrieval via API/CLI/MCP continues to work
- **And** existing debugging workflows are not interrupted
- **And** billing-related operations return explicit errors without affecting core debugging access

### AC-BILL-02: Billing Window Reset Visibility

- **Given** an owner keeps the Billing page open across the current usage-window boundary
- **When** the boundary passes or the page becomes visible or focused again
- **Then** the page bypasses cached billing responses and refreshes the usage window and monthly meters
- **And** the Billing window card shows the exact reset time in the browser's local timezone together with UTC
- **And** a failed background refresh keeps the last trustworthy summary visible
- **And** a late background response cannot overwrite a newer checkout, trial, or capacity result

### AC-BILL-03: Exact Allowance Utilization

- **Given** any hosted monthly allowance for bundle requests, raw ingestion, remote activations, alert deliveries, webhook deliveries, or analytics usage has whole units remaining
- **When** new eligible work reaches or crosses the boundary
- **Then** work that brings usage exactly to the tier-and-capacity limit is permitted
- **And** only units beyond the limit are rejected or suppressed
- **And** batched or fan-out work consumes the exact remaining units in deterministic order
- **And** atomic admissions across all writers for an enabled meter have a single winner for the last unit
- **And** installed legacy writers preserve the advertised no-margin limit during rollout
- **And** limit-reached notifications are not queued with usage below the defined limit
- **And** remote activation admission with the atomic write switch enabled allows only one winner when two projects in the same account race for the last unit
- **And** deleting the winning project's activation preserves its usage until billing moves to the next window
- **And** with atomic webhook admission enabled, lifecycle and synthetic webhook publications from separate projects share the last unit, and replaying an existing lifecycle publication consumes no further unit
- **And** with atomic bundle admission enabled, incident and improvement generation requests across projects share the last unit, and replay plus removal of a retained bundle owner preserves the original charge
- **And** an analytics retry with an existing claim and a new operation within a different meter's allowance can proceed following a capacity reduction
- **And** direct alerts, short digests, daily digests and Smart Report emails share the account meter while appends and group transfers preserve admitted charges
- **And** a crash between a raw object write and queue submission is reconciled from the protected object and durable receipt, while verified absent writes release their hold
- **And** analytics event and session usage commits with the durable aggregation job, and expired unfinished holds release capacity

### AC-BILL-04: Canonical Paid Pricing Catalog

- **Given** the approved current Stripe catalog and DebugBundle pricing surfaces
- **When** a new customer starts paid Checkout
- **Then** Solo uses `$19/month` or `$180/year` (`$15/month` equivalent), Team uses `$49/month` or `$468/year` (`$39/month` equivalent), and Business uses `$99/month` or `$948/year` (`$79/month` equivalent)
- **And** no superseded price is advertised for new purchases
- **And** extra capacity across Solo, Team, and Business is `$5/unit/month` or `$48/unit/year` (`$4/unit/month` equivalent)
- **And** all advertised paid prices state that they exclude VAT or other applicable taxes, which are calculated and applied at checkout
- **And** every paid catalog Price uses `tax_behavior: exclusive`

---

### AC-BILL-05: Durable Checkout Admission

- Concurrent processes and retries reserve one attempt per organization and use identical Stripe parameters and idempotency key; separate organizations remain independent.
- An open session is reused. A completed or ambiguous attempt cannot silently become a second purchase. Only a provider-confirmed expired session or a completed session tied to its exact provider-confirmed terminal subscription permits replacement.
- New sessions expire in one hour and request 3DS where supported. Admission rejects suspended/linked active-subscription accounts; ended subscriptions retain a tested resubscription path.
- Organization and trusted-client-IP limits reject before provider work, return Retry-After and record an audit failure. Existing owner, CSRF, trial and bearer-token boundaries remain enforced.
- The additive migration preserves predecessor data, repeats safely, and is required at readiness before dependent code activates. No bootstrap upgrade or production canary is implied by local tests.

### AC-BILL-09: Immediate Verified Checkout, Turnstile Hardening & Unified 14-Day Trial

Mapped requirements: FR-BIL-10, FR-BIL-07, FR-BIL-06 and FR-BIL-03.

- Direct Free-to-paid requests and Day-0 trial conversions succeed immediately for owners with a verified email address; the former 7-day wait (`409 paid_purchase_locked`) and unlock notice are removed.
- Unverified owner sessions are rejected at Checkout creation with `403 email_verification_required` and see a clear verification prompt with disabled checkout triggers on the Billing page.
- When `TURNSTILE_SECRET_KEY` is configured in hosted mode, `POST /v1/auth/request-code`, `POST /v1/billing/checkout`, and `POST /v2/offers/checkout` require a valid `turnstile_token` verified against `https://challenges.cloudflare.com/turnstile/v0/siteverify`, rejecting missing tokens with `400 turnstile_token_required` and invalid/expired/unverifiable tokens with `403 turnstile_verification_failed`. Cloudflare test secret keys are rejected in `NODE_ENV=production`.
- Checkout creation enforces sliding-window hourly limits of 3 requests/hour per user account (`user:<id>`) and 5 requests/hour per IP (`ip:<addr>`), returning `429 rate_limited` with `Retry-After` and friendly UI guidance before calling Stripe.
- No-card trials run for 14 days, schedule 3-day (`trial_ending_soon_3d_email`) and 1-day (`trial_ending_soon_1d_email`) reminders, allow mid-trial switching across Solo, Team, and Business via API (`POST /v1/billing/trial/plan`), CLI (`debugbundle billing trial switch`), MCP (`switch_trial_plan`), and Web UI without resetting `trial_ends_at`/`trial_used_at` (running downgrade cleanup on lower-tier switches), and allow converting any active trial to any paid tier.
- Grandfathered subscribers on legacy Stripe Price IDs configured via `STRIPE_LEGACY_*_PRICE_IDS` remain valid in webhooks, billing sync, and subscription inspection while never being selected for new checkouts.

### AC-BILL-06: Authoritative Subscription Period

- Initial invoice envelopes with equal start/end cannot clear a valid current subscription-item period, regardless of invoice/checkout event order.
- Current subscription-item periods win over older invoice/proration periods. Legacy top-level subscription and invoice fallbacks remain supported; invalid timestamps never throw or invent a window.
- Non-entitled plans still clear their billing periods under the existing entitlement policy.

### AC-BILL-07: Same-Subscription Paid Upgrade

- Paid Solo-to-Team requests update existing base and extra-capacity item IDs, preserve the purchased quantity and use fixed immediate prorations with `pending_if_incomplete`; no new recurring Checkout is created.
- Declines/authentication requirements retain Solo and its purchased capacity. Explicit retries reuse one hosted invoice or replay identical stored parameters/key after an uncertain response. Paid-but-not-yet-applied updates remain pending.
- Upgrade and capacity payment links open the saved invoice in a separate tab with an accessible new-tab label and close the dialog. Billing stays open and refreshes on return/focus. A pending invoice never displays a completed purchase or enables conflicting capacity changes; an already-paid upgrade retains the existing success-return flow.
- Capacity mutations and upgrades cannot overlap across API processes. Multi-step schedule creation/update uses separate stable keys and resumes the same saved schedule. Prepared operations survive process/provider/DB failures; stale writers cannot complete or replace another attempt.
- Ambiguous operations older than the bounded 23-hour replay window remain reserved for reconciliation. A provider-voided upgrade invoice with no pending update permits a new explicit attempt; age alone never does.
- Scheduled reductions/cancellation, non-active subscriptions, unpaid prior invoices, unknown/partial items and mismatched ownership fail closed before a fresh upgrade mutation.
- Both invoice/subscription webhook orders retain current Team/capacity and send one plan-change confirmation. Failed pending upgrades do not start paid Solo dunning. Old-subscription cancellation cannot revoke a replacement or erase a newer checkout.
- Both additive migrations are required at readiness, preserve predecessor data and repeat safely. Local provider fakes and PostgreSQL tests do not prove hosted Stripe/SCA or deployment success.

## 13. Alert Acceptance

### AC-ALT-01: Alert on New Incident

- **Given** an alert rule configured for "new incident" on a project
- **When** a new incident is created
- **Then** the alert fires to the configured channel (email, Slack, Discord, or webhook)
- **And** the alert payload includes canonical incident title, severity, service, and a link to the bundle across immediate email, digest email, Slack, Discord, and webhook channels
- **And** immediate alerts render verified structured occurrence context when available (omitting conflicting context in grouped digests and preserving legacy direct-alert webhook shapes), and Discord disables mention expansion
- **And** Slack shows the incident title in its notification text and visible message when a title is available
- **And** Slack retains configured incident and bundle links and omits the alert-group inspection link from its notification text and visible message
- **And** Slack metadata rows use separate sections with at most two fields per section, bold labels above values, and no empty fields or sections when the project name is unavailable

### AC-ALT-02: Alert on Spike

- **Given** an alert rule configured for "error spike"
- **When** an incident's spike condition triggers (FR-GRP-03)
- **Then** the alert fires with spike details (current rate, baseline rate, ratio)

### AC-ALT-03: Alert on Regression After Deploy

- **Given** an alert rule configured for "regression after deploy"
- **When** an incident transitions to `regressed` and a deploy is correlated (FR-GRP-04)
- **Then** the alert fires with regression details (incident title, deploy version, time since deploy)

### AC-ALT-04: Alert CRUD

- **Given** an authenticated user
- **When** creating, listing, or deleting alert rules via API or CLI
- **Then** the operations succeed and the rules take effect immediately

### AC-ALT-SCOPE: Accurate retained alert coverage

Mapped requirements: FR-ALT-03 / FR-PJS-03. Opt-in API, CLI and ordinary MCP reads
separate saved origin coverage from the selected service/environment filter. Cover
retained target/source rules, new global rules, legacy NULL snapshots, renamed
services, incomplete/empty catalogues, bounded lists with exact totals and reads
through retained views. Default responses satisfy strict predecessor schemas;
older-server fallback is bounded and access denials are never retried. Management
reads and normal edits do not change matching, destinations, cooldowns or history.
The approved dashboard correction must show effective coverage in the table and
allowed scope in the editor, offer eligible services only, preserve the filter
when scope is unavailable, and keep confirmed writes successful when refresh fails.
Overlapping list/save/delete requests must preserve accepted writes, finish loading
the requested list limit, and expose an incomplete-list error until a read succeeds.

### AC-ALT-PREVIEW: Notification coverage without side effects

Preview new and repeat coverage separately with severity, origin, service,
environment, plan and channel policy applied. Missing or incomplete evidence
is shown as unknown, including personal policy for an undisclosed recipient.
Availability uses its current health-policy exception. Reads from an unauthorised
project do not run the preview. A preview leaves webhook keys, deliveries and
incidents untouched.

### AC-ALT-ENV: Independent alert environment filters

Given production and staging events on several services, an unfiltered legacy rule
continues to match both and a production-only rule matches production across
services. An optional service filter further narrows the result. Unknown
environments cannot satisfy an explicit selection. Installed clients retain their
response shape. Omission on update preserves the filter and an explicit empty
array clears it.

Recheck the filter before admission and before dispatch. When a rule narrows,
pending direct delivery and retries require a current match. Mixed email digests
and daily batches contain only eligible members. Widening does not recreate an
admission or replay a suppressed send. Writes which need the new matcher stay
disabled while an older runtime can deliver alerts.

### AC-ALT-05: Member Alert Ownership

- **Given** a shared project where one member created an alert rule
- **When** a different non-admin member attempts to update or delete that alert rule
- **Then** the request is rejected with a permissions error
- **And** owner and admin can still manage the same alert rule

### AC-ALT-06: Severity Threshold Lifecycle Scope

- **Given** a severity-threshold alert rule with `severity_min: high`
- **When** the rule is created without an explicit lifecycle scope
- **Then** the rule defaults to notifying for both new incidents and incident regressions
- **And** API, CLI, and MCP callers can set the scope to `new_incident`, `incident_regressed`, or `both`
- **And** the worker dedupes severity-threshold alert deliveries separately for the matching lifecycle event
- **And** replaying one regression transition does not create a duplicate delivery
- **And** a later regression of the same incident remains eligible for delivery after any configured cooldown

### AC-ALT-07: Browser Resource Burst Coalescing

- **Given** separate opaque resource incidents for different hashed assets from the same project, service, environment, browser session, and page path within ten seconds
- **When** new-incident alerts are evaluated
- **Then** the incident fingerprints and incident records remain distinct
- **And** email keeps every incident in one project/recipient digest
- **And** Slack, Discord, and alert-webhook delivery use one hashed burst notification key per capture-time bucket, even when worker processing crosses the ten-second wall-clock window
- **And** a different session, page, capture-time bucket, or lifecycle transition remains independently eligible when its configured cooldown permits it

### AC-ALT-08: Coherent Incident Bursts Across Destinations

- **Given** 100 causally related Java stderr fragments spanning more than 17 seconds, concurrent workers, and enabled Slack, email, Discord, and alert-webhook rules
- **When** the fragments and a separate failure, a critical escalation, and a later regression are processed
- **Then** each eligible destination sends at most one initial notification for the related burst, with a durable member count and a project-scoped way to inspect every incident
- **And** the separate failure, critical escalation, and later regression remain independently visible; recipient, severity, environment, and rule boundaries never merge unrelated alerts
- **And** signed lifecycle webhooks retain their compatible per-event identities unless a recipient explicitly opts into a versioned summary mode
- **And** replay, retry, provider timeout, and worker restart do not multiply logical delivery intents or lose accepted group members

### AC-ALT-09: Signed Custom Alert Webhooks And Public Outbound Targets

- **Given** a custom alert-webhook rule created with `signing: "hmac_sha256_v1"` or an explicit signing-secret rotation on an existing rule
- **When** the rule is delivered
- **Then** its exact JSON body has a per-rule `X-DebugBundle-Signature` HMAC-SHA256 header, and creation or rotation reveals that secret once through API, CLI, and MCP
- **And** list and ordinary update responses never reveal the secret; existing clients without the signed-protocol opt-in retain the old create response and JSON body; all custom deliveries are signed, with independent keys provisioned before sending legacy rules
- **And** private/reserved literal or DNS answers, unsafe ports, embedded credentials, and webhook redirects never reach a remote socket; availability redirects are revalidated and pinned before each connection

---

### AC-ALT-11: Inspection After Project Consolidation

The main view lists authorized direct and digest groups from its origins.
Retained reads expose their own groups and members, including deliveries made by
a canonical rule. Alert identifiers outside the view are hidden, and sibling
groups and other organizations remain inaccessible. Existing response fields,
legacy root membership and cursor behavior are preserved.

## 14. Email Acceptance

### AC-ALT-10: Notification Preferences Across Interfaces

- Account/project controls offer inherited or explicit channel modes and 24-hour, seven-day, custom, or indefinite pauses; resume preserves modes and never replays suppressed history.
- Personal email cannot mutate shared channels. Shared account changes require owner authority; shared project changes require owner/admin. Account pauses win over project overrides, including future projects.
- API (session CSRF/member authentication), CLI, ordinary MCP and dashboard use the same policies; hosted/restricted catalogs stay read-only and unchanged.
- Immediate delivery is rechecked before transport; optional weekly report groups never mix projects with different effective recipients.

### AC-EMAIL-05: Daily Incident Email

- Editable daily schedule controls match the weekly report layout: schedule and hour share a responsive row, timezone spans the width below, and the device-timezone shortcut remains compact. Hourly choices and Custom time preserve saved minute-level values. Choosing Use account schedule shows the current account time and timezone as a read-only summary beneath the selector; hour, custom time, timezone, device-timezone shortcut and editing guidance are hidden until Custom schedule is selected. Saving inheritance retains `daily: null` for both personal and shared project settings.
- The local system-email catalog includes a daily digest example with two named projects and valid incident links, rendered through the same daily email helper as delivery. Dashboard, API, CLI and ordinary MCP support the saved local time and IANA timezone; project schedules can inherit or override the account schedule.

- Daily email and live Slack coexist. Availability incidents stay immediate unless explicitly off/paused; pause health exceptions are honoured.
- Local-time scheduling covers DST gaps/repeated hours. Only new/reopened, currently unresolved incidents matching enabled destinations appear. Counts include all eligible incidents; previews are bounded to 25 and grouped by project.
- Concurrent enqueue/claims, retries and restarts do not duplicate logical batches; missed windows coalesce. Resolved/deleted incidents, disabled destinations and removed member access are filtered. Empty digests are suppressed.
- Settings changes apply to pending batches. Daily schedule changes move pending items to the new schedule. Explicit off/pause discards suppressed history; provider ambiguity remains at-least-once once handed off.
- Daily batching counts against existing alert allowances once per project/batch, not per item or retry; transferring an already-accounted short digest does not charge it again.
- Earlier schedule changes wake pending mail before the old deadline; delayed workers retain the change-time anchor. Switching to immediate flushes eligible pending incidents without sending unrelated future windows early. Stale claims cannot reschedule or create destination accounting records.
- Late admission and schedule changes never append incidents to a digest already sending or completed; those incidents remain queued for the next daily window. Future policy-only claims still accept new incidents for their scheduled window.
- Daily allowance exhaustion retains mandatory limit notices. Incident/queue cleanup, rescheduling and coalescing never reset admitted usage or create another charge; minimal project-scoped allowance records survive queue retention.
- Rule cooldowns apply atomically across daily/immediate transitions using the existing notification key; distinct severity keys remain eligible and legacy transfers are not suppressed a second time.
- Forward migration, ledger/checksum and readiness checks are required before runtime activation; empty bootstrap is not an upgrade path. Account export/deletion and bounded retention cover new records.

### AC-EMAIL-01: Email Code Delivery

- **Given** a user requests a browser sign-in code
- **When** the request is accepted
- **Then** an email sign-in code is sent from `noreply@debugbundle.com`
- **And** the email has both HTML and plain-text versions
- **And** the code is valid for 10 minutes

### AC-EMAIL-02: Email Anti-Spam

- **Given** an event that would trigger repeated system email notifications
- **When** multiple equivalent notifications would fire within the same dedupe window
- **Then** repeated sends are suppressed by durable dedupe rather than sent individually
- **And** user-configured alert emails are batched into digests instead of sent as bursty individual messages
- **And** a digest with more than 25 matches sends one bounded email with the exact distinct-incident count, selects up to 25 distinct incidents with critical entries first, retains their matched alert conditions, links to the project incident list when the application base URL is configured, and retains the accepted digest items
- **And** critical emails (email sign-in codes and security alerts) are never suppressed

### AC-EMAIL-03: Operational Owner Notifications

- **Given** a webhook is auto-disabled, an allowance reaches 80%, an allowance reaches 100%, or retained bundles are rotated out
- **When** the triggering product event is processed
- **Then** an operational email delivery is queued for the owning organization owner
- **And** the delivery has both HTML and plain-text versions
- **And** transient email transport failures are retried without blocking the primary product workflow

### AC-EMAIL-04: Email Provider Abstraction

- **Given** the email system configured
- **When** the transport implementation is refactored behind the same provider abstraction
- **Then** no email-sending code outside the email package needs to change

---

## 15. Profile Acceptance

### AC-PJS-01: Stable logical services

Mapped requirement: FR-PJS-01. Fresh bootstrap and populated forward migration preserve environment-specific IDs; same-named instances in a project share one definition and independent projects stay distinct. Concurrent old writers work without new SDK fields. Cross-project links fail closed; ordinary project deletion still cleans up. Repository overrides/defaults, bounded relative roots, complete pagination and local-subset profile updates have API/CLI/MCP parity.

### AC-PJS-02: Checked consolidation

Mapped requirements: FR-PJS-02/03. Execute the complete acceptance matrix in `project-service-consolidation.md`: all origins/dependencies inventoried, unchanged control, compatible access/settings, explicit collision-free mappings, bounded atomic cutover, concurrent ingestion/worker/management, stale plans, duplicate apply/resume, cancellation, crash before/after commit, old tokens/links/artifacts, exact delivery/privacy/analytics/usage/retention and compatible rollback. Missing migrations or unclassified dependencies block activation. A pure planner test does not establish runtime consolidation safety.

### AC-PJS-03: Safe agent adoption

Mapped requirements: FR-PJS-01/04. Explicit roots, secret-free manifest/diff, repeated adoption, monorepo and separate repositories, custom profile/cache preservation, stale files, symlink escape and unavailable repositories are covered. A fixture agent discovers all services without widening an explicit filter. The hosted core artifact generator, generated/distributed skills and the installation prompt default to reusing the system's project across repositories, preserve existing connections, explain name-based `connect`, and keep policy-separated projects and local-only setup distinct. Keep local, release, live consolidation, consumer changes and deployed-runtime evidence distinct.

### AC-PROF-01: Static Profile Detection

- **Given** a repository with `package.json`, `pyproject.toml`, `docker-compose.yml`, and CI configs
- **When** `debugbundle setup` runs
- **Then** `profile.json` is auto-populated with detected languages, frameworks, services, infrastructure, and build commands
- **And** profile carries `"validation_status": "static-analysis-only"`
- **And** no AI agent or network access is required for this step

### AC-PROF-02: Profile Validation

- **Given** a `.debugbundle/profile.json` with missing required fields
- **When** `debugbundle profile validate` is run
- **Then** specific validation errors are reported with field paths
- **And** `--json` mode outputs machine-readable validation results

### AC-PROF-03: Profile Staleness Warning

- **Given** a `profile.json` with `last_reviewed_at` older than the staleness threshold
- **When** `debugbundle doctor` runs
- **Then** the doctor report includes a warning about stale profile

### AC-PROF-04: Skill File Generation

- **Given** a repository where `debugbundle setup` has run
- **Then** `.agents/skills/debugbundle/SKILL.md` exists per agentskills.io spec and teaches agents to use DebugBundle
- **And** SKILL.md has YAML frontmatter with `name: debugbundle`
- **And** `references/` directory contains `cli.md`, `mcp.md`, `bundle-schema.md`
- **And** the skill includes high-level noise-management guidance for capture-rule suggestions and path-scoped client-error capture policy without duplicating the full matcher reference
- **And** the file does not require manual editing to be functional
- **And** old locations (`.debugbundle/skill/`, `skills/debugbundle/`) are not created

---

## 16. Documentation Acceptance

### AC-DOC-01: API Documentation

- **Given** a new or changed API route
- **Then** matching OpenAPI documentation exists with request/response schemas and examples

### AC-DOC-02: CLI Documentation

- **Given** a new or changed CLI command
- **Then** help text, usage examples, and docs page exist

### AC-DOC-03: SDK Documentation

- **Given** a new or changed SDK method
- **Then** JSDoc/TSDoc (or language-equivalent docstrings), README example, and docs page exist

- **And** FR-DOC-14 introductory examples cover all 13 maintained SDK surfaces in the common catalogue order, use matching install/initialize snippets across the core README, homepage, SDK guides and package READMEs, and keep event verification and lifecycle calls separate.
- **And** guides/readmes follow Installation → Initialize → Integrations → First-event verification → Configuration, preserve existing anchors and document runtime-specific setup; the strict `make sdk-documentation-check` gate requires all companion checkouts.

### AC-DOC-04: Webhook Documentation

- **Given** a new or changed webhook event type
- **Then** JSON schema, payload example, and docs page exist

### AC-DOC-05: MCP Tool Documentation

- **Given** a new or changed MCP tool
- **Then** the tool schema includes an accurate description, typed parameters with descriptions, and a structured return shape
- **And** the tool description matches the behavior of its API/CLI equivalent
- **And** an entry exists in the MCP tool reference documentation

### AC-DOC-06: LLM/Agent Discovery via llms.txt

- **Given** the production deployment at `debugbundle.com`
- **When** an LLM agent or crawler requests `GET /llms.txt`
- **Then** a well-formed `llms.txt` file is returned with: project name, primary documentation URL, and links to core concepts, API reference, CLI reference, webhook events, bundle schema, machine-readable schemas (OpenAPI JSON, bundle JSON schema, webhook events JSON schema), example bundles, and agent workflows documentation
- **And** the response has `Content-Type: text/plain`
- **And** all URLs in the file resolve to valid documentation pages or JSON artifacts

### AC-DOC-07: Machine-Readable Artifacts Published

- **Given** the production deployment
- **When** an agent requests the machine-readable schema endpoints
- **Then** `GET /openapi.json` returns a valid OpenAPI 3.x specification covering all public API routes
- **And** `GET /schemas/bundle.json` returns a valid JSON Schema for the bundle format
- **And** `GET /schemas/webhook-events.json` returns a valid JSON Schema for webhook event payloads
- **And** each schema validates against its meta-schema (OpenAPI, JSON Schema Draft 2020-12)

### AC-DOC-08: Documentation Versioning

- **Given** the documentation site
- **Then** documentation is served under versioned paths (`/docs/v1/`, future `/docs/v2/`)
- **And** the current version is the default when accessing `/docs/`
- **And** schema URLs include version identifiers (`/schemas/bundle.json`)

### AC-DOC-09: Documentation Generated From Source

- **Given** a new or changed API route, webhook payload, or CLI command
- **When** the documentation generation pipeline runs
- **Then** API routes produce matching OpenAPI spec entries
- **And** webhook payloads produce matching JSON schema entries
- **And** CLI commands produce matching command reference entries
- **And** no manual documentation-only updates are required for interface changes

### AC-DOC-10: Documentation Examples Validated

- **Given** example payloads in documentation (API examples, webhook examples, bundle examples)
- **When** the CI validation pipeline runs
- **Then** API examples validate against the OpenAPI spec
- **And** webhook examples validate against the webhook JSON schema
- **And** bundle examples validate against the bundle JSON schema
- **And** CLI examples execute successfully (or are syntax-checked)

### AC-DOC-11: Example Bundle Artifacts

- **Given** the repository `examples/` directory
- **Then** `examples/bundle.failure.json` exists and validates against the bundle JSON schema
- **And** `examples/bundle.improvement.json` exists and validates against the bundle JSON schema
- **And** both examples are referenced in documentation and in `llms.txt`
- **And** CI validates these artifacts on every commit

### AC-DOC-12: Agent Workflows Documentation

- **Given** the documentation site
- **Then** a dedicated agent workflows section exists at `/docs/agent-workflows`
- **And** it covers: webhook-triggered bundle fetch and analysis, support ticket probe activation with trigger tokens, CLI/MCP-driven incident investigation, and automated PR creation from bundle analysis
- **And** each workflow includes concrete examples with actual API/CLI/MCP invocations

### AC-DOC-13: Static Public Site Export

- **Given** the public marketing/docs/blog build pipeline
- **When** the public site is built for production
- **Then** the output is a fully static export that can be uploaded to S3 and served through CloudFront
- **And** no Node.js server runtime is required to serve marketing pages, blog content, docs pages, sitemap, robots, or machine-readable documentation artifacts
- **And** pricing cards, comparison, FAQs and alert guides show Discord alerts on every plan, distinguish Slack's Team/Business availability, and explain shared alert delivery allowances; promotional copy omits delivery-mechanism qualifiers

### AC-DOC-14: Shared Public Site Route Layouts

- **Given** the public site at `debugbundle.com`
- **When** a user navigates between marketing pages, docs, and blog content
- **Then** marketing and legal pages use the standard site layout
- **And** their shared skip link stays completely hidden until focused, with or without an introductory offer banner and with enlarged text; keyboard activation focuses the main content and moving on hides the link again
- **And** `/docs` uses the Fumadocs docs layout
- **And** `/blog` uses the blog/content layout
- **And** all three route groups are served from the same statically exported Next.js application

### AC-DOC-15: Static SEO Surfaces

- **Given** the production public site deployment
- **Then** sitemap and robots files are published as static assets
- **And** key marketing, docs, and blog routes expose stable metadata and canonical URLs through standard Next.js metadata generation
- **And** every public site page inherits the shared 1200×630 Open Graph image and `summary_large_image` Twitter card
- **And** the authenticated app entry point provides description, canonical, icon, theme, Open Graph, and Twitter metadata while declaring `noindex, nofollow`

---

### AC-DOC-16: Private Site and Public Documentation

- **Given** a public core or SDK change with documentation impact
- **Then** its public README/contracts/examples are updated in the same change
- **And** maintainers record and apply any paired private-site documentation update
- **And** generated reference artifacts come from the release's explicit product commit
- **And** public builds require no private-site access
- **And** published docs, examples, and reference artifacts remain publicly readable and Apache-2.0
- **And** public contributors can report corrections through public issues or PRs

### AC-DOC-17: Public Site Missing Routes

- **Given** the production static public site
- **When** a visitor requests an unknown marketing, docs, blog, or asset URL with `GET` or `HEAD`
- **Then** the final response is HTTP `404` with HTML content type; `GET` displays the site's “Page not found” page with Home and Docs recovery links
- **And** extensionless slashless requests retain the standard `308` canonical-slash redirect before returning `404`
- **And** no response exposes storage-provider XML or substitutes a homepage with HTTP `200`
- **And** the exported error HTML declares `noindex`, has no valid-page canonical, contains production copy, and is excluded from the sitemap
- **And** both site-only and full-stack hosted deployment validate `404.html` before publishing, apply missing-object edge configuration after publishing, invalidate cached errors, and verify missing routes after invalidation
- **And** missing-object error cache TTL is ten seconds; unrelated error rules and private-bucket permissions remain unchanged

---

### AC-DOC-18: On-Demand Public Support and Hero Discovery

- **Given** a fresh public-site document, including one with a previous Crisp session cookie
- **When** it renders, hydrates, receives ordinary navigation/hover/scroll or remains idle
- **Then** support does not initialise Crisp, inject its script or contact its provider until an explicit chat activation
- **And** the shared keyboard-accessible control provides loading feedback, a bounded timeout, retry and an email fallback; provider errors remain contained
- **And** the compact "Chat" launcher and Contact's inline action share that lifecycle; the inline action can reopen an existing conversation without creating another loader
- **And** repeated clicks and client navigation preserve one loader/session, while a full reload requires activation again
- **And** an opened-chat event or Crisp's reported open state, rather than the loader download alone, hands control to Crisp; state reconciliation runs only during the bounded opening attempt and updates every shared control; a late event can recover a timeout without injecting another executing provider
- **And** the homepage exports one high-priority preload for its exact hero background, while unrelated pages do not preload that image
- **And** privacy documentation matches this lifecycle; hosted desktop/mobile Lighthouse and provider interaction acceptance are recorded separately from local tests/build checks

## 17. End-to-End Agent Workflow Acceptance

### AC-E2E-01: Full Agent Loop

- **Given** a deployed application with DebugBundle configured
- **When** a production exception occurs
- **Then** a bundle is generated
- **And** a `bundle.created` webhook is delivered
- **And** an AI agent can fetch the bundle via API/CLI/MCP
- **And** the bundle contains sufficient context for the agent to propose a fix

---

## 18. Local Analysis Acceptance

### AC-ANA-01: Local Improvement Analysis

- **Given** a project with local bundles in `.debugbundle/bundles/local/` and a valid `profile.json`
- **When** a user or agent runs `debugbundle analyze --type improvement --local`
- **Then** the command reads local bundles, profile, and relevant source code
- **And** outputs a bundle JSON with `bundle_type: "improvement"`
- **And** follows the analysis recipe schemas from `.agents/skills/debugbundle/assets/schemas/`
- **And** no cloud credentials are required

### AC-ANA-02: Free vs Paid Tier Analysis

- **Given** a Free-tier user running local analysis
- **Then** analysis uses only local bundles and the user’s own agent/LLM
- **And** Projects on paid plans with automated improvements enabled receive deterministic cloud-generated improvement bundles only when bundle-producing telemetry crosses configured thresholds and dedupe gates
- **And** below-threshold request/log candidates remain internal counting state and do not appear in default hosted improvement lists
- **And** incident-derived improvement opportunities link to related incident bundles instead of creating duplicate improvement bundle artifacts
- **And** resolving all incidents linked by an incident-derived opportunity automatically resolves that opportunity

---

## 19. Onboarding Acceptance

### AC-ONB-01: Agent-Driven Installation

- **Given** a user provides their AI agent with the DebugBundle installation prompt from docs
- **When** the agent executes the prompt
- **Then** the SDK package is installed
- **And** `debugbundle setup` is run (the single entrypoint, not `init`)
- **And** `.debugbundle/` directory is created with `profile.json`, `local/connection.json`
- **And** `.agents/skills/debugbundle/SKILL.md` is created per agentskills.io spec
- **And** the agent reads the skill and understands how to use DebugBundle
- **And** local-only mode works without a cloud account

### AC-ONB-02: Skill Discovery

- **Given** `debugbundle setup` has run
- **Then** `.agents/skills/debugbundle/SKILL.md` exists per agentskills.io spec and is structured for agent discovery
- **And** its description explicitly covers runtime error reporting, crash reporting, incident reporting and response, live-app/production monitoring, health checks, debug bundles, and product analytics
- **And** monitoring and observability language is scoped to runtime failures, customer-facing incidents, and endpoint health rather than claiming a generic infrastructure-monitoring platform
- **And** the skill teaches agents to: check incidents for qualifying runtime, production, health-check, notification, webhook, or captured-artifact issues; inspect source and tests first for deterministic local UI, layout, copy, calculation, refactor, or test-only issues unless runtime evidence is needed; fetch/analyze bundles; validate the profile; evaluate repeated low-value incidents for scoped capture-rule or path-scoped client-error capture-policy handling; and resolve incidents after a fix is verified or after intentional verification incidents have served their purpose

### AC-ONB-03: Two-Phase Profile Generation

- **Given** a repository with `package.json`, `docker-compose.yml`, and `.github/workflows/`
- **When** `debugbundle setup` runs
- **Then** `profile.json` is auto-populated with detected languages, frameworks, services, infrastructure, and build commands via static file analysis
- **And** no AI agent is required for this initial profile
- **And** the skill layer provides a "Profile Validation" task for deeper agent-driven analysis later
- **And** `profile.json` carries `"validation_status": "static-analysis-only"`

### AC-ONB-04: AGENTS.md Integration

- **Given** `debugbundle setup` runs in a repo that has an `AGENTS.md`
- **Then** a DebugBundle section is appended to `AGENTS.md`
- **And** it directs agents to try existing CLI access first and to ask for a plugin connection or reconnection only when the user explicitly requests the plugin
- **And** the section gives a lightweight trigger rule for when DebugBundle is appropriate, tells agents to inspect source/tests first for deterministic local UI, layout, copy, calculation, refactor, or test-only issues, and points to `.agents/skills/debugbundle/SKILL.md` for the full DebugBundle workflow

### AC-ONB-05: Local-Only Setup

- **Given** a developer running `debugbundle setup` and choosing local-only mode
- **Then** no cloud account, member token, or project token is required
- **And** `.debugbundle/local/connection.json` shows `"mode": "local-only"`
- **And** the SDK is configured with file transport for `local`/`development` environments
- **And** `debugbundle process` can produce bundles from locally captured events

### AC-ONB-06: Cloud Upgrade

- **Given** a local-only project
- **When** `debugbundle connect` is run
- **Then** connection config is updated without uploading existing local events
- **And** cloud transport is enabled for selected environments
- **And** existing local incidents remain untouched in `state.json`

### AC-ONB-06a: Missing-Auth Connect Recovery

- **Given** a local-only project and no `~/.debugbundle/auth.json`
- **When** `debugbundle connect` is run in an interactive terminal
- **Then** the CLI prompts for login first
- **And** after successful authentication it resumes the connection workflow automatically
- **And** in `--json` or non-interactive mode it does not prompt and instead returns actionable auth guidance

### AC-ONB-07: Gitignore Management

- **Given** `debugbundle setup` runs
- **Then** `.gitignore` contains entries for `.debugbundle/local/events/`, `.debugbundle/local/state.json`, `.debugbundle/bundles/`
- **And** `.debugbundle/profile.json`, `.debugbundle/local/connection.json`, and `.agents/skills/debugbundle/` are NOT gitignored

### AC-ONB-08: Dashboard Welcome and Setup Progress

- An empty account's first dashboard visit opens the welcome only after successful project/token reads; established accounts, failed reads, billing and directly opened management screens are not interrupted.
- Copying the prompt exposes no token or browser session and does not complete a milestone. Both modals omit View/Hide prompt actions; clipboard denial alone reveals a selectable prompt.
- Closing, Escape and the token link dismiss the modal. The outgoing view remains unchanged throughout its exit animation; closing the welcome never flashes the guide. Its dismissal is remembered per user/workspace in this browser; hiding the sidebar reminder still leaves Setup guide in the account menu.
- Three essential steps derive from current scoped read results. A previously observed incident remains a completed milestone after retention. Optional analytics, Smart Improvements and Reports steps use current plan/role eligibility and actual enabled, unpaused settings. Analytics requires at least one enabled manageable current-workspace project and links to its expanded settings; failures stay unknown and no capture is enabled automatically.
- Account/workspace changes discard stale reads and reset context. Unknown states remain unknown, and blocked browser storage never prevents use of the app.
- Reopening, refreshing or navigating the guide never creates credentials/projects, sends events, starts trials, generates AI work or enables reports. Ordinary management routes retain their existing controls.
- The bordered, subtly shaded sidebar row is labelled Setup guide, shows its essential-step count without a next-step subtitle, and vertically centres its controls. Progress refresh uses the shared small outline Refresh control. The existing Dialog and Sidebar primitives provide keyboard operation, focus handling, collapsed-sidebar access and bounded mobile scrolling. Source/component tests are the acceptance gate; browser screenshots are not required.
- The welcome is wider and centred without header/footer bands. Decorative metadata dots have shared spacing on both sides; selected toggle choices have a checkmark as well as colour, retain keyboard/accessible state and wrap on narrow screens. Its copy/refresh button icons occupy the shared component's icon slot. Local-only empty/started previews expose the sidebar reminder and its dismiss/reopen flow without changing saved account preferences; real-API and production modes ignore them.

---

## 20. Browser Volume Control Acceptance

### AC-BRW-01: Breadcrumbs-On-Error-Only Default

- **Given** a browser app with `@debugbundle/sdk-browser` initialized with default config
- **When** the user navigates pages, clicks buttons, and triggers network requests — but no exception occurs
- **Then** zero `frontend_breadcrumb` events are shipped to the ingestion API
- **And** breadcrumbs accumulate in the local ring buffer only

### AC-BRW-02: Breadcrumbs Shipped With Exception

- **Given** a browser SDK with `breadcrumbsOnErrorOnly: true` (default)
- **And** the ring buffer contains 7 breadcrumbs (3 clicks, 2 route changes, 2 network)
- **When** a `frontend_exception` occurs
- **Then** the exception event is shipped with all 7 breadcrumbs attached as `breadcrumbs[]`
- **And** the ring buffer is cleared after flush
- **And** no standalone `frontend_breadcrumb` events are emitted

### AC-BRW-03: Ring Buffer Cap

- **Given** a browser SDK with `maxBreadcrumbs: 10` (default)
- **When** 15 breadcrumb-worthy interactions occur before an exception
- **Then** only the 10 most recent breadcrumbs are attached to the exception event
- **And** the 5 oldest breadcrumbs were discarded from the ring buffer

### AC-BRW-04: Per-Event-Type Toggles

- **Given** a browser SDK initialized with `captureNetwork: false` and `captureClicks: true`
- **When** the user clicks a button and a network request fires
- **Then** the click is added to the ring buffer
- **And** the network request is not captured

### AC-BRW-05: Network Request Filtering

- **Given** a browser SDK with `networkFilter: { statusCodes: [400, 599] }` (default)
- **When** a `200 OK` response, a `404 Not Found`, and a `500 Internal Server Error` occur
- **Then** only the 404 and 500 responses are added to the breadcrumb ring buffer
- **And** the 200 response is silently excluded
- **And** if the 500 response is first-party, the browser SDK also emits a standalone `request_event`
- **And** if the 500 response is third-party and not trace-allowlisted, it remains breadcrumb-only context

### AC-BRW-06: Session Sampling Coherence

- **Given** a browser SDK with `sessionSampleRate: 0.5`
- **When** a new session starts
- **Then** a single random decision determines whether the entire session is captured or skipped
- **And** if sampled out, zero breadcrumbs and zero non-exception events are captured for the entire session
- **And** `frontend_exception` events are still captured regardless of session sampling

### AC-BRW-07: Max Events Per Session Cap

- **Given** a browser SDK with `maxEventsPerSession: 100`
- **When** 100 events have been captured in the current session
- **And** additional clicks and route changes occur
- **Then** breadcrumbs stop accumulating in the ring buffer
- **And** `frontend_exception` events are still captured and shipped
- **And** the cap resets on page reload (new session)

### AC-BRW-08: High-Volume Scenario

- **Given** a production app with 1,000 concurrent browser users and `breadcrumbsOnErrorOnly: true`
- **When** each user generates ~50 breadcrumbs/min but only 2% trigger exceptions
- **Then** ingestion receives ~20 exception events/min (each with ≤10 breadcrumbs) — not 50,000 standalone breadcrumbs/min
- **And** the Free-tier rate limit (1,000 events/min per project token) is not exceeded

---

## 21. Probe Acceptance

### AC-PRB-01: Always-On Probe Buffers Locally

- **Given** a backend or browser SDK with `probe()` calls in application code and no remote activations
- **When** application code calls `debugbundle.probe('checkout.pricing.tax', { cart, total })`
- **Then** the data is serialized, redacted, and stored in the per-label ring buffer for `checkout.pricing.tax`
- **And** no `probe_event` is shipped to ingestion (data only sits in local memory)
- **And** the ring buffer evicts the oldest entry when capacity (`maxProbeEntriesPerLabel`, default 10) is exceeded

### AC-PRB-02: Always-On Probe Flushes on Error

- **Given** a backend SDK with probe ring buffers containing data for labels `checkout.pricing.tax` and `auth.rbac`
- **When** an error occurs (`backend_exception` or `frontend_exception`)
- **Then** all probe ring buffers are flushed alongside the error event batch to `POST /v1/events`
- **And** the flushed probe events have `activation_id: null` (indicating always-on flush)
- **And** probe data flows through the standard pipeline and attaches to the incident's bundle as `context.probe_data[]`
- **And** the ring buffers are cleared after flush

### AC-PRB-03: Remote Activation Triggers Independent Shipping (Solo+)

- **Given** a running application with `probe('checkout.pricing.tax', data)` calls in the code
- **And** a member activates probes with pattern `checkout.*` via `POST /v1/projects/{id}/probes/activate` with TTL 300s
- **When** the SDK's next config poll completes (within `probesPollInterval`)
- **Then** subsequent `probe('checkout.pricing.tax', data)` calls emit `probe_event` events immediately (standard batching)
- **And** each `probe_event` contains the label, serialized + redacted data, and `activation_id`
- **And** the ring buffer continues to operate normally in parallel (data is both buffered and shipped)

### AC-PRB-04: TTL Expiry Deactivates Remote Probes

- **Given** a remote probe activation with `ttl_seconds: 60`
- **When** 60 seconds have elapsed since activation
- **Then** the SDK stops emitting `probe_event` independently for that activation (local TTL enforcement)
- **And** always-on ring buffer behavior continues unchanged
- **And** the server returns the activation as expired on the next `GET /v1/projects/{id}/probes` call

### AC-PRB-05: Probe Events Attach to Bundles

- **Given** a `probe_event` with `trace_id: "abc-123"` captured during an error flush or remote activation
- **And** an incident whose events contain the same `trace_id: "abc-123"`
- **When** the bundle is generated for that incident
- **Then** the bundle's `context.probe_data[]` includes the probe event data (label, data, timestamp, activation_id)
- **And** probe data is also matched by time window + service when `trace_id` is absent

### AC-PRB-06: Probe Events Are NOT Fingerprinted

- **Given** 100 `probe_event` events with label `checkout.pricing.tax`
- **When** the processing worker normalizes and fingerprints events
- **Then** no incident is created from probe events alone
- **And** probe events are stored but not grouped

### AC-PRB-07: Lazy Probe Variant (Backend)

- **Given** a backend SDK in always-on mode (no remote activations)
- **When** application code calls `debugbundle.probe('checkout.pricing.tax', () => expensiveComputation())`
- **Then** the callback IS invoked (data is needed for the ring buffer)
- **And** the result is serialized, redacted, and stored in the ring buffer
- **Given** a backend SDK with a heavy probe `debugbundle.probe('db-plan', () => data, { heavy: true })`
- **And** no remote activation matching `db-plan`
- **When** the heavy probe is called
- **Then** the callback is NOT invoked (heavy probes are dormant in always-on mode)
- **And** no data is buffered for that label

### AC-PRB-08: Browser Probe Always-On Behavior

- **Given** a browser SDK with probe ring buffers containing data
- **When** a `frontend_exception` occurs
- **Then** all probe ring buffers flush alongside the error (same as backend behavior)
- **And** probe data ships via standard batching
- **And** probe ring buffers are separate from the breadcrumb ring buffer

### AC-PRB-09: Browser Probe Remote Activation (Solo+)

- **Given** a browser SDK for a paid-tier project with an active remote probe matching `checkout.ui.*`
- **When** application code calls `debugbundle.probe('checkout.ui.cart-render', { renderTime: 42 })`
- **Then** a `probe_event` is emitted and shipped directly (independent of error occurrence)
- **And** the probe event does NOT count toward `maxEventsPerSession`
- **And** the probe event respects `sessionSampleRate`

### AC-PRB-10: Free-Tier Always-On Probes

- **Given** a Free-tier project token used to initialize any SDK
- **When** application code calls `debugbundle.probe('checkout.pricing', { total: 42 })`
- **Then** the data is buffered in the per-label ring buffer (always-on mode works on Free tier)
- **When** an error occurs
- **Then** probe ring buffers flush alongside the error event
- **And** the SDK does NOT poll `GET /v1/sdk/config` (no remote activation on Free tier)
- **And** `POST /v1/projects/{id}/probes/activate` returns 403 for Free-tier projects

### AC-PRB-11: Backend Config Polling Efficiency (Solo+)

- **Given** a backend SDK polling `GET /v1/sdk/config` with no remote activations (paid tier)
- **When** the server responds with an empty `active_probes` array and ETag `"abc"`
- **And** the SDK polls again with `If-None-Match: "abc"`
- **Then** the server returns 304 Not Modified with no body
- **And** the SDK maintains its cached (empty) remote activation state

### AC-PRB-12: Browser Probe Delivery — Zero Polling (Solo+)

- **Given** a browser SDK for a paid-tier project initialized with `debugbundle.init()`
- **Then** the SDK makes exactly ONE `GET /v1/sdk/config` request (CDN-cached)
- **And** the SDK does NOT set up any periodic polling interval
- **When** the browser SDK sends events via `POST /v1/events`
- **Then** it reads the `probe_directives` field from the response body
- **And** updates its local remote activation state accordingly

### AC-PRB-13: CDN Edge-Caching

- **Given** 1,000 browser SDKs calling `GET /v1/sdk/config` within a 30-second window for the same project
- **Then** at most 1 request reaches the Cloudflare Worker (origin)
- **And** the remaining requests are served from CDN edge cache
- **And** the response includes `Cache-Control: public, s-maxage=30`

### AC-PRB-14: Trigger Token Returned on Activation (Solo+)

- **Given** a paid-tier project with a valid member token
- **When** `POST /v1/projects/{id}/probes/activate` succeeds
- **Then** the response includes a `trigger_token` field prefixed with `dbundle_probe_`
- **And** the response includes a `trigger_expires_at` field
- **And** the token is HMAC-SHA256 signed, scoped to the activation's labels, service, and environment
- **And** `trigger_expires_at` defaults to `expires_at` when `trigger_ttl_seconds` is not provided

### AC-PRB-15: Trigger Token via Query Parameter (Backend)

- **Given** a backend SDK initialized for a paid-tier project
- **And** a valid trigger token `dbundle_probe_abc...`
- **When** an HTTP request arrives with query parameter `_debug_probe=dbundle_probe_abc...`
- **Then** the SDK validates the trigger token locally (signature + expiry)
- **And** matching probes ship independently for that single request only (in addition to always-on ring buffer)
- **And** no additional API call is made to validate the token

### AC-PRB-16: Trigger Token via Header (Backend)

- **Given** a backend SDK initialized for a paid-tier project
- **And** a valid trigger token
- **When** an HTTP request arrives with header `X-DebugBundle-Probe-Trigger: dbundle_probe_abc...`
- **Then** the SDK validates the trigger token locally and activates matching probes for that request
- **And** the header is consumed silently (not forwarded or logged)

### AC-PRB-17: Trigger Token via Query Parameter (Browser)

- **Given** a browser SDK initialized for a paid-tier project
- **When** a page loads with `?_debug_probe=dbundle_probe_abc...` in the URL
- **Then** the SDK reads the trigger token from the query parameter
- **And** strips `_debug_probe` from the URL bar via `history.replaceState`
- **And** activates matching probes for independent shipping for that session/page load only

### AC-PRB-18: Expired Trigger Token Rejected

- **Given** a trigger token whose TTL has elapsed
- **When** the token is presented via query param or header
- **Then** the SDK rejects the token silently (no error to the user)
- **And** no independently-shipped probe events are emitted for that request
- **And** always-on ring buffer behavior is unaffected

### AC-PRB-19: Trigger Token Does Not Persist

- **Given** a valid trigger token used on request N
- **When** request N+1 arrives without the trigger token
- **Then** probes return to their polling-derived state (independent shipping only if a matching remote activation exists via normal config)
- **And** always-on ring buffer continues operating regardless

### AC-PRB-20: Independent Trigger Token TTL

- **Given** an activation created with `ttl_seconds: 300` and `trigger_ttl_seconds: 86400`
- **When** the passive activation expires after 5 minutes
- **Then** the trigger token remains valid for 24 hours
- **And** a request arriving at hour 12 with the trigger token still activates matching probes for independent shipping
- **And** the passive polling path shows no active probes (activation expired)

### AC-PRB-21: Support-Ticket Trigger Token Workflow

- **Given** an agent investigating a user-reported issue
- **When** the agent activates probes with `trigger_ttl_seconds: 86400`
- **And** sends the trigger token link to the user (e.g., `https://app.example.com/checkout?_debug_probe=dbundle_probe_...`)
- **And** the user clicks the link hours later
- **Then** the browser SDK reads and strips the token from the URL
- **And** matching probes activate for independent shipping for that user's session
- **And** diagnostic data is captured and attached to the incident bundle

### AC-PRB-22: Ring Buffer Configuration

- **Given** an SDK initialized with `maxProbeLabels: 5` and `maxProbeEntriesPerLabel: 3`
- **When** `probe()` is called with 6 distinct labels
- **Then** the 6th label is silently dropped
- **When** `probe()` is called 4 times for the same label
- **Then** only the 3 most recent entries remain in the ring buffer

### AC-PRB-23: Heavy Probe Fires on Remote Activation (Solo+)

- **Given** a backend SDK with `probe('db-plan', () => db.explain(query), { heavy: true })`
- **And** a remote activation matching `db-plan` on a paid-tier project
- **When** the probe is called
- **Then** the callback IS invoked and the result ships as a `probe_event` with the `activation_id`

---

## 22. Weekly Project Digest Acceptance

### AC-RPT-01: Weekly Project Digest Delivery

- The project settings section and setup summary use **Weekly project digest**; email and Slack settings/actions/notices and digest email subjects use digest terminology. The Reports page keeps its existing name and factual/Smart Reports distinction. Existing routes, tool/command names, payloads, schedules and recipient limits remain compatible.

- **Given** a project with incidents generated during the past week
- **When** the weekly reporting schedule fires
- **Then** a summary report is delivered via the configured channel (email or Slack)
- **And** the report includes: total bundles generated (by type), new incidents, regressions, top spiking incidents
- **And** projects with zero activity receive no report (no noise)
- **And** the report includes resolved incident counts and a plain-language outcome sentence for incidents opened during the week
- **And** email plain text/HTML and Slack use singular wording for one item and plural wording for zero or multiple items across summaries, count labels, spike headings and occurrence counts, including combined project summaries; a resolved single new incident reads "You resolved the only incident opened this week", and an unresolved one reads "The only incident opened this week is still open"
- **And** email reports due for the same recipient set and weekly window are combined into one email with per-project sections
- **And** project owners/admins can enable or disable the project email report from project settings
- **And** weekly email report channels are limited to 3 recipients
- **And** new projects create one enabled owner-recipient email weekly report by default
- **And** a second email weekly report channel cannot be created for the same project

---

## 23. Event Classification & Capture Policy Acceptance

### AC-EVT-01: Event Classification Correctness

- **Given** events of each canonical type processed through the normalization pipeline
- **When** the worker classifies each event
- **Then** `backend_exception` → `incident_signal`
- **And** `frontend_exception` → `incident_signal`
- **And** `log_event` with `level` in (`error`, `fatal`, `critical`) → `incident_signal`
- **And** `log_event` with `level` below `error` → `context_signal`
- **And** `request_event` with `response_status >= 500` → `incident_signal` under every preset
- **And** `request_event` with `response_status: 429` → `incident_signal` for `balanced` and `investigative`, but `context_signal` for `minimal`
- **And** `request_event` with `response_status: 409` → `incident_signal` for `investigative`, but `context_signal` for `minimal` and `balanced`
- **And** `request_event` with a `4xx` status listed in `immediate_client_error_statuses` → `incident_signal` for that project regardless of whether the preset would otherwise keep it contextual
- **And** `request_event` with a `4xx` status, path, and optional method matched by `immediate_client_error_path_rules` → `incident_signal` for that project regardless of whether broader status promotion is disabled
- **And** `request_event` outside the preset's immediate request-failure set → `context_signal`
- **And** `frontend_breadcrumb` → `context_signal`
- **And** `deploy_metadata` → `context_signal`
- **And** `error_suppressed` → `operational_signal`
- **And** `probe_event` without `activation_id` (error-flush) → `context_signal`
- **And** `probe_event` with `activation_id` (standalone) → `operational_signal`

### AC-EVT-02: Event Class Persisted

- **Given** a normalized event processed by the worker
- **When** the event is stored in `incident_events`
- **Then** the `event_class` column contains the correct classification
- **And** `event_class` is never null

### AC-EVT-03: Free Tier Billing Excludes Non-Incident Events

- **Given** a Free-tier project with 100 `incident_signal` events and 500 `context_signal` events and 200 `operational_signal` events in a billing period
- **When** the billing query counts usage against the 4,000/month quota
- **Then** only the 100 `incident_signal` events are counted
- **And** the project is not over quota

### AC-EVT-04: Capture Policy Defaults

- **Given** a new project is created
- **When** the capture policy is queried via `GET /v1/projects/{id}/capture-policy`
- **Then** Free-tier projects default to preset `balanced`
- **And** paid-tier projects default to preset `balanced`
- **And** existing projects retain any explicitly persisted preset when the software is upgraded
- **And** `policy.immediate_client_error_statuses` resolves to `[]` for `balanced`
- **And** `policy.immediate_client_error_statuses` resolves to `[401,403,409,422]` for `investigative`
- **And** `policy.immediate_client_error_path_rules` resolves to `[]` for every preset
- **And** all override fields are `null` (preset controls apply)
- **And** a plain member viewer receives only the resolved preview payload, not raw override provenance

### AC-EVT-05: Capture Policy CRUD

- **Given** a project owner or admin with member-token auth
- **When** `PATCH /v1/projects/{id}/capture-policy` is called with `{ "preset": "investigative" }`
- **Then** the policy updates to the `investigative` preset
- **And** `GET /v1/projects/{id}/capture-policy` returns the new preset with resolved control values and raw override state

### AC-EVT-05a: Capture Policy Member Preview

- **Given** a project collaborator with role `member`
- **When** `GET /v1/projects/{id}/capture-policy` is called
- **Then** the response includes only the resolved policy preview needed for read-only display
- **And** the response omits raw override state and preset-origin adornment data
- **When** the same collaborator calls `PATCH /v1/projects/{id}/capture-policy`
- **Then** the request is rejected with a permissions error

### AC-EVT-06: Capture Policy Advanced Overrides

- **Given** a project with preset `balanced`
- **When** `PATCH /v1/projects/{id}/capture-policy` is called with `{ "capture_logs": "info" }`
- **Then** the `capture_logs` override is stored as `info`
- **And** the resolved policy shows `capture_logs: "info"` (override) with all other controls resolved from the `balanced` preset

### AC-EVT-06a: Capture Policy Client Error Incident Overrides

- **Given** a project with preset `balanced`
- **When** `PATCH /v1/projects/{id}/capture-policy` is called with `{ "immediate_client_error_statuses": [422,403,422] }`
- **Then** the override is stored as `[403,422]`
- **And** the resolved policy shows `immediate_client_error_statuses: [403,422]`
- **And** `GET /v1/projects/{id}/capture-policy` returns `overrides.immediate_client_error_statuses: [403,422]`
- **When** the same route is called with `{ "immediate_client_error_statuses": [] }`
- **Then** the project uses explicit `none`
- **And** `GET /v1/projects/{id}/capture-policy` returns `overrides.immediate_client_error_statuses: []` rather than `null`
- **When** the route is called with `{ "immediate_client_error_path_rules": [{ "status_code": 404, "path_pattern": "/checkout/*", "methods": ["GET", "POST"] }] }`
- **Then** the override is stored with normalized method names
- **And** only matching `404` requests under `/checkout/` for those methods are promoted into request incidents
- **And** unrelated `404` paths remain contextual telemetry

### AC-EVT-07: SDK Config Includes Capture Policy

- **Given** a project with a capture policy set
- **When** an SDK calls `GET /v1/sdk/config` with a valid project token
- **Then** the response includes a `capture_policy` object with all resolved control values
- **And** the SDK uses these controls to filter events before sending

### AC-EVT-07a: SDK Config Includes Active Capture Rules

- **Given** a project with enabled, unexpired capture rules
- **When** an SDK calls `GET /v1/sdk/config` with a valid project token
- **Then** the response includes `capture_rules`
- **And** expired or disabled rules are omitted
- **And** Browser SDK applies local `demote`, `sample`, and `drop` outcomes where possible
- **And** Node SDK applies local `drop` and sampled-out `sample` outcomes before buffering
- **And** rules using browser page lifecycle, target tag, or target-attribute predicates are omitted from SDK config until compatible local evaluation exists
- **And** those omitted rules remain active at hosted ingestion

### AC-EVT-08: Ingestion Enforces Capture Policy Server-Side

- **Given** a project with preset `minimal` (which sets `capture_request_events: "failures_only"`)
- **When** an SDK sends a `request_event` with `response_status: 200` to `POST /v1/events`
- **Then** the event is rejected with reason `capture_policy_rejected`
- **And** the accepted count does not include rejected events
- **And** rejected events are not persisted to S3

### AC-EVT-08e: Ingestion Enforces Capture Rules Server-Side

- **Given** a project with an active `drop` capture rule matching a valid event
- **When** the SDK sends the event to `POST /v1/events`
- **Then** the event is rejected with reason `capture_rule_dropped`
- **And** the raw event is not persisted
- **Given** the same project has an active `sample` capture rule with a deterministic sampled-out decision
- **When** the SDK sends a matching event
- **Then** the event is rejected with reason `capture_rule_sampled_out`
- **And** the raw event is not persisted
- **Given** an active exact-fingerprint rule created from an incident-derived suggestion
- **When** another event with that canonical fingerprint reaches ingestion
- **Then** ingestion evaluates the rule against a server-derived fingerprint using the same fingerprint version and normalization as worker grouping
- **And** the rule action is applied without accepting or trusting a client-supplied fingerprint

### AC-EVT-08f: Capture Rule Demotion Cannot Drive Incidents

- **Given** a project with an active `demote` capture rule matching an incident-eligible event
- **When** a matching event is accepted and processed
- **Then** worker normalization stores the event as `context_signal`
- **And** no incident is created, reopened, regressed, alerted, or dispatched from that event

### AC-EVT-08g: Capture Rule Suggestions Are Interface-Portable

- **Given** an incident with a ready bundle
- **When** capture-rule suggestions are requested via API, CLI, MCP, or web
- **Then** each interface exposes deterministic suggestions derived from the incident and bundle
- **And** long display text fits the rule name and label limits while preview and creation preserve the full matcher
- **And** an overlong matcher value excludes that candidate without broadening it or preventing independent suggestions
- **And** owner/admin users can create a selected rule from the suggestion
- **And** suggestions indicate when a matching rule already exists and expose the existing rule id
- **And** creating the same suggestion again returns the existing rule instead of creating a duplicate
- **And** plain members can preview rules but cannot create, update, or delete them
- **And** browser-noise suggestions can use structured fields such as `browser_event_opaque`, `client_kind`, and `bot_family` without requiring an exact-fingerprint-only fallback when bundle evidence is sufficient
- **And** a hidden, incomplete first-party speculative link failure can suggest confirmation-required demotion scoped by service, environment, first-party origin, host/path, visibility, ready state, target tag, and `rel`
- **And** visible, completed-page, stylesheet, authentication, and ordinary first-party asset failures remain outside that lifecycle suggestion

### AC-EVT-08a: Ingestion Always Accepts 5xx Request Failures

- **Given** a project with any capture preset or `capture_request_events` override
- **When** an SDK sends a `request_event` with `response_status >= 500` to `POST /v1/events`
- **Then** the event is accepted
- **And** worker normalization classifies it as `incident_signal`
- **And** the incident bundle primary signal can be `request_failure`

### AC-EVT-08b: Ingestion Accepts Preset-Specific Immediate Request Failures

- **Given** a project with preset `balanced`
- **When** an SDK sends a `request_event` with `response_status: 429` to `POST /v1/events`
- **Then** the event is accepted
- **And** worker normalization classifies it as `incident_signal`
- **Given** a project with preset `investigative`
- **When** an SDK sends a `request_event` with `response_status: 409` to `POST /v1/events`
- **Then** the event is accepted even if `capture_request_events` is otherwise narrowed
- **And** worker normalization classifies it as `incident_signal`

### AC-EVT-08d: Ingestion Accepts Configured Client Error Incidents

- **Given** a project with preset `minimal`, `capture_request_events: "off"`, and `immediate_client_error_statuses: [403]`
- **When** an SDK sends a `request_event` with `response_status: 403` to `POST /v1/events`
- **Then** the event is accepted
- **And** worker normalization classifies it as `incident_signal`
- **And** the same request would be rejected with `capture_policy_rejected` if the override were `[]` or `null`
- **Given** the same project instead has `immediate_client_error_path_rules: [{ "status_code": 404, "path_pattern": "/checkout/*", "methods": ["GET"] }]`
- **When** an SDK sends a `GET` `request_event` for `/checkout/order-missing` with `response_status: 404`
- **Then** the event is accepted and classified as `incident_signal`
- **When** an SDK sends a `GET` `request_event` for `/robots.txt` with `response_status: 404`
- **Then** the event is rejected when `capture_request_events` is `off`, or stored as `context_signal` when request telemetry is otherwise enabled

### AC-EVT-08c: Repeated Contextual 4xx Request Failures Do Not Open Incidents

- **Given** a project with preset `balanced`
- **And** repeated first-party `request_event` payloads for the same normalized route, method, service, environment, and `response_status: 404`
- **When** the worker observes at least `20` such events in `5` minutes and the `5m/1h` ratio is at least `3.0`
- **Then** the stored `request_event` rows remain `context_signal`
- **And** the worker does not enqueue a request incident solely from repetition
- **Given** a project with preset `investigative`
- **And** repeated scanner-style `GET` `404` request events for low-value external-probe paths such as `/wp-config.php_old2024` or `/autodiscover/autodiscover.json`
- **When** the same count and ratio thresholds are crossed
- **Then** the stored `request_event` rows remain contextual telemetry only
- **And** the worker does not enqueue a request incident for those low-value probe paths unless an explicit status or path rule promotes them

### AC-EVT-08f: Review A Retained Route Regression

- **Given** a recorded success on an explicit literal route and a matching deploy followed by three distinct retained 404s at least two minutes apart from first to last
- **When** an authorized caller opens route suggestions while policy retains all request events
- **Then** the result explains the exact observed route, service, environment, method, timestamps and count, and identifies any current immediate-promotion rule
- **And** unrelated deployments, repetition alone, duplicates, known scanner routes, limited capture, recovery evidence and out-of-scope origins yield no suggestion
- **And** project readers can open the evidence from Project Improvements independently of hosted improvement eligibility
- **And** the expanded table shows ten suggestions per page. The route and 404 count remain visible on phones. Opening evidence or paging through the returned suggestions requires no additional request.
- **And** authorised editors can open Capture policy directly from the evidence
- **And** viewing the suggestion leaves policy and incidents untouched

### AC-EVT-09: SDK Local Capture Policy Enforcement

- **Given** an SDK initialized with a project whose capture policy sets `capture_logs: "error"`
- **When** the application emits a `warning`-level log
- **Then** the SDK suppresses the log event locally (does not send it)

### AC-EVT-09a: SDK Local Request Failure Promotion Uses Capture Preset

- **Given** an SDK that has loaded `capture_policy` from `GET /v1/sdk/config`
- **When** the effective preset is `balanced` and it observes a first-party request failure with `response_status: 429`
- **Then** the SDK emits a standalone `request_event`
- **And** if the effective preset is `balanced`, `capture_request_events` is `failures_only`, and the response status is an unpromoted `404`, the SDK does not emit a standalone request incident signal
- **And** if the effective preset is `investigative` and the response status is `409`, the SDK emits a standalone `request_event`
- **And** if `immediate_client_error_statuses` includes `403`, the SDK emits a standalone `request_event` for a first-party `403` even when `capture_request_events` is `off`
- **And** if `immediate_client_error_path_rules` includes `404 /checkout/* GET`, the SDK emits a standalone `request_event` for a matching first-party `GET /checkout/*` `404` even when `capture_request_events` is `off`
- **And** no network request is made for the suppressed event

### AC-EVT-10: Capture Policy Interface Parity

- **Given** the capture-policy management feature
- **Then** `GET /v1/projects/{id}/capture-policy` is available via API
- **And** `debugbundle capture-policy get --project <id>` is available via CLI
- **And** `get_capture_policy` is available via MCP
- **And** all three return identical policy data for the same project

### AC-PROJ-01: Project Deletion Parity

- **Given** an owner in an organization with project `proj_123`
- **When** `DELETE /v1/projects/proj_123` succeeds
- **Then** the API returns the deleted project identity payload
- **And** `debugbundle project delete proj_123` is available via CLI
- **And** `delete_project` is available via MCP
- **And** the web project settings destructive action deletes the same project and returns the operator to the projects inventory

### AC-PROJ-OBJECTS: Durable cleanup after deletion

A rolled-back deletion creates no cleanup record. A committed deletion records
the exact project origins and, if the user row is deleted, the avatar namespace.
A new writer cannot acquire a permit after deletion. The cleanup worker waits for
earlier permits and verifies empty namespaces using bounded relists. Partial
object-store errors remain retryable and never produce a completion receipt.
Report artifacts retain their independent deletion ledger. Other tenants and
surviving users keep their objects.

### AC-PROJ-02: Project Deletion Authorization and Missing State

- **Given** a non-owner member in the same organization
- **When** that member calls `DELETE /v1/projects/proj_123`
- **Then** the server returns `403 { "error": "forbidden" }`
- **When** an owner deletes a project that is not visible in their organization
- **Then** the server returns `404 { "error": "project_not_found" }`

---

## 24. AnalyticsBundle & Product Analytics Acceptance

### AC-ANL-01: Analytics Disabled By Default

- **Given** an existing browser SDK install that upgrades to a version with analytics support
- **When** the SDK initializes without `analytics.enabled: true`
- **Then** no analytics events are captured or shipped
- **And** existing debug capture behavior is unchanged

### AC-ANL-02: Browser Analytics Capture

- **Given** a browser SDK initialized with analytics enabled
- **When** a user starts a session, views pages, changes routes, triggers semantic actions, advances funnel steps, and converts
- **Then** the SDK emits analytics events for session, page, route, action, funnel, and conversion signals
- **And** each analytics event includes session correlation, service/environment, device type, browser, OS, language/locale, viewport bucket, referrer/UTM context when available, and configured privacy-safe identity fields
- **And** direct-browser `standard` privacy mode reuses a project-scoped anonymous visitor hash across SDK instances without persisting or emitting the project token or raw visitor value; `strict` remains session-only and consent withdrawal removes the stored anonymous visitor value
- **And** when friction capture is enabled, three rapid clicks on the same in-memory interactive or eligible non-interactive target emit only `friction.repeated_click` or `friction.dead_click`, and a quick safe `A -> B -> A` route reversal emits only `friction.backtrack`; no target-derived data is retained or shipped

### AC-ANL-03: Consent Gating

- **Given** analytics is enabled with consent required
- **When** consent is absent or explicitly false
- **Then** the browser SDK does not capture or ship analytics events
- **And** `frontend_exception`, `request_event`, probe, breadcrumb, and other debug capture behavior remains governed by existing debug capture settings

### AC-ANL-03a: Remote Capture Settings Are Restrictive

- **Given** a direct browser SDK initializes with a valid project token and local analytics opt-in
- **When** the SDK explicitly opts into the analytics block and `GET /v1/sdk/config` returns project analytics settings
- **Then** remote settings can disable or narrow page, route, action, friction, consent, and strict-privacy capture without changing debug capture
- **And** remote settings cannot enable analytics for a locally analytics-disabled SDK or widen a local capture setting
- **And** a remote consent requirement blocks capture until `analytics.setConsent(true)` is explicitly called
- **And** relay-mode browser SDKs do not fetch SDK config with browser credentials
- **And** SDK-config responses remain unchanged for legacy clients that do not request the analytics block

### AC-ANL-04: Analytics Events Do Not Create Incidents

- **Given** a valid analytics event batch is accepted
- **When** ingestion and worker processing complete
- **Then** no incident is created, reopened, regressed, alerted, webhooked, or GitHub-dispatched solely from those analytics events
- **And** the events are not assigned `incident_signal`, `context_signal`, or `operational_signal` debug event classes

### AC-ANL-05: Mixed Batch Split

- **Given** a `/v1/events` request contains both debug events and analytics events
- **When** ingestion accepts the batch
- **Then** debug events follow the existing debug validation, capture-policy, persistence, queue, classification, and incident paths
- **And** analytics events follow analytics enablement, analytics quota, short-lived analytics persistence, and analytics aggregation queue paths
- **And** analytics quota failure does not reject otherwise-valid debug events unless a shared request-level limit is exceeded

### AC-ANL-05a: Shared Frontend Primitives Without Coupled Capture

- **Given** the browser SDK captures route changes, clicks/actions, device context, and session context for debug breadcrumbs and optional analytics events
- **When** analytics is disabled, unavailable for the project tier, missing consent, sampled out, or internally failing
- **Then** existing debug capture still records eligible frontend exceptions, breadcrumbs, route-change context, and request events according to debug settings
- **And** no analytics event, quota path, rollup write, or analytics failure is required for DebugBundle incident bundles to include frontend context
- **And** when both debug and analytics capture are enabled, shared SDK helpers may normalize the same route/action/session/device primitives, but emitted debug and analytics envelopes remain separate and follow their own retention, quota, consent, and processing rules

### AC-ANL-06: Privacy Defaults

- **Given** analytics capture is enabled with default privacy settings
- **When** the SDK captures route, action, funnel, and session signals
- **Then** form values, raw click text, raw DOM snapshots, screenshots, video replay, precise coordinates, precise location, raw query strings, emails, names, tokens, payment fields, and secrets are not captured
- **And** server-side processing does not store raw IP addresses in analytics rollups or AnalyticsBundle artifacts

### AC-ANL-07: Controlled Custom Dimensions

- **Given** a project has approved custom dimensions within its fixed tier cap of 1 on Free, 3 on Solo, 8 on Team and Business, or 20 on self-host
- **When** the browser SDK sends analytics events with those fields plus unapproved or sensitive fields
- **Then** approved low-cardinality fields are retained for aggregation
- **And** unapproved, sensitive, overlong, or high-cardinality fields are rejected, dropped, or redacted before aggregation

### AC-ANL-08: Aggregate Metrics

- **Given** accepted analytics events across sessions, routes, devices, referrers, funnels, and conversions
- **When** the analytics worker processes them
- **Then** hourly/daily rollups are updated for usage summary, routes, transitions, actions, funnels, conversions, devices, browsers, OS, language/locale, referrers, UTM, auth state, and approved custom dimensions
- **And** reprocessing the same analytics events does not double-count
- **And** metric reads use aggregate rollup rows rather than long-term raw analytics event scans

### AC-ANL-09: Direct Metrics Interface Parity

- **Given** an authorized member requests project analytics summary, route metrics, device breakdown, referrer metrics, action metrics, funnel summaries, funnel analysis, or journey patterns
- **When** the request is made through API, CLI, or MCP
- **Then** all three interfaces return equivalent data from the same domain services
- **And** a project token cannot read analytics metrics

### AC-ANL-10: Journey Replay Is Structured

- **Given** a retained representative analytics journey sample
- **When** a human or agent views it
- **Then** the journey is represented as a privacy-safe structured timeline of routes, semantic actions, funnel steps, conversions, friction markers, timing, and linked debug incidents
- **And** it does not include video, screenshots, raw DOM snapshots, form values, or raw user text
- **And** explicit browser journey markers use bounded semantic marker keys and sanitized low-cardinality dimensions, while a session summary is emitted once on a non-persisted page exit without treating a back-forward-cache transition as an exit
- **And** opt-in structural browser actions use only fixed allowlisted keys such as `click.button`, remain independent from debug click-breadcrumb settings, and retain no selectors, IDs, input values, URLs, attributes, or visible text

### AC-ANL-11: AnalyticsBundle Generation Unit

- **Given** analytics data exists for many visits
- **When** AnalyticsBundle generation runs
- **Then** bundles are generated for analysis units such as funnel dropoff, route health, incident impact, deploy comparison, feature usage, or journey friction
- **And** no AnalyticsBundle is generated per visit/session by default
- **And** focused analysis kinds reject missing or conflicting route, funnel, incident, deploy, or conversion-path context
- **And** an authorized `opportunity_id` request preserves the opportunity analysis window, aggregate evidence, and complete related incident/deploy sets in the deterministic artifact
- **And** retrying an identical failed generation resets that generation to pending without creating a duplicate record or quota charge

### AC-ANL-12: AnalyticsBundle Determinism

- **Given** the same analysis specification, rollups, representative journey samples, linked incidents, and deploy inputs
- **When** AnalyticsBundle generation runs twice
- **Then** both generated artifact evidence sections are byte-identical after stable serialization
- **And** representative journey selection and array ordering are deterministic
- **And** incident-impact replay remains correlation-gated and ranks by affected-session reach, while other replay ranks by unique-session reach, transition count/share, and stable route/sample ties before at most five retained samples are hydrated

### AC-ANL-13: Incident Impact Analytics

- **Given** a DebugBundle incident and analytics rollups with matching session, route, device, deploy, or time-window correlation
- **When** incident impact is requested
- **Then** the response includes affected sessions, affected route/funnel, conversion delta where available, top device/browser segments, linked journey patterns, and a generated or pending incident-impact AnalyticsBundle state
- **And** any returned retained journey sample ID and hydrated representative journey matches the affected project-scoped session subject, service/environment, transition tag, and analysis window, with an unexpired completed artifact
- **And** no replay is selected from route or time overlap alone, and samples without the internal correlation subject remain unavailable for incident-impact replay

### AC-ANL-14: Analytics Opportunities

- **Given** analytics rollups cross deterministic thresholds for funnel dropoff, route exit/backtrack increase, fixed repeated-click/dead-click/backtrack marker counts, conversion decrease after deploy, or incident impact
- **When** the evaluator runs from a relevant aggregate write or its leased, bounded scheduled pass
- **Then** an analytics opportunity is created or updated with kind, status, severity, confidence, title, summary, evidence, related incidents/deploys, and bundle state
- **And** friction-marker evidence contains only the fixed marker key, normalized route, analysis window, and aggregate event/session counts, never target-derived data
- **And** tiny-sample opportunities are suppressed or marked low confidence
- **And** route/deploy regressions compare bounded current and baseline windows, while incident-impact opportunities use correlation-backed affected sessions
- **And** recurring resolved signals reopen, snoozed signals remain snoozed, and open signals absent for a complete evaluation window resolve automatically

### AC-ANL-15: Web Main Analytics Surface

- **Given** a signed-in member with access to projects that have analytics opportunities or generated AnalyticsBundles
- **When** the member opens the main sidebar Analytics view
- **Then** the page shows a cross-project table/list similar to Incidents and Improvements
- **And** it includes filters for project, environment, service, status, kind, severity, date range, and bundle state
- **And** pending, ready, and failed bundle states are visible

### AC-ANL-15a: Cross-Project Analytics Inventory Parity

- **Given** an authorized browser session or member token
- **When** it lists analytics opportunities or AnalyticsBundle generations without `project_id`
- **Then** it receives only records from projects in the caller's organization with cursor pagination stable across projects
- **And** bundle rows include project identity metadata for workspace inventory rendering
- **And** CLI callers must use `--all-projects`, while only the matching MCP list tools may omit `projectId`
- **And** existing project-scoped list, detail, metrics, journey-sample, settings, and generation behavior remains unchanged

### AC-ANL-16: Project Analytics Tab

- **Given** a signed-in member opens a project
- **When** the member selects the project Analytics tab
- **Then** the tab shows project-scoped summary, routes, funnels, devices, referrers, opportunities, and generated AnalyticsBundles as internal sub-tabs or same-page sections
- **And** no additional top-level project tabs are created for routes, funnels, devices, referrers, opportunities, or bundles

### Observed analytics filter choice acceptance

- Opening a metric filter panel reads bounded observed values for its draft
  project, UTC/relative window, granularity and service/environment, without
  dimension filters or generation. Changing context cancels/ignores old reads.
- Fields with no usable values or an unavailable read are disabled with explicit
  help; failure offers a read-only retry. Current selections remain visible and
  can be removed/reset. Literal `all` and empty custom values stay distinct from
  clearing a filter; Apply preserves exact query values.
- The options read excludes other projects/origins, unapproved custom keys and
  unsafe literals. Per-field truncation and total byte bounds remain explicit.
  API/CLI/ordinary MCP agree; restricted catalogues and generation budgets stay
  unchanged. Bundle modals retain the background controls and list state.

### AC-WEB-07a, AC-WEB-07b and AC-WEB-07c: Project links, loading and internal navigation

- An authorised member can open a UUID or previously named project deep link. The current name appears in the URL and the existing subpage, query and fragment survive the redirect. Page-view telemetry replaces the complete project key with its parameter template.
- Project page actions share the project tab toolbar. Analytics time and scope controls share the analytics tab toolbar. Each action group wraps beneath the tabs when they no longer fit side by side. On phones, Analytics filters have extra space below the tab row and fill the content width below the small breakpoint.
- Signed-in pages use the Dashboard’s phone padding. Tab rows scroll to the viewport edges on phones. Header titles and breadcrumbs stay on one scrollable line and keep the current page visible on navigation.
- The Product analytics settings fragment expands its card and moves focus to the disclosure. The document scrolls to the expanded card once the settings form or load error is rendered.
- A quick tab read displays the destination without rendering a skeleton. A read still pending at 300 ms displays its skeleton within the reserved panel. The header and sidebar keep their DOM position. A late response from a prior project cannot replace the current project.
- A short divider precedes Documentation and Access tokens. These entries use the same full-width sidebar rows as the main links. Documentation opens in a new tab. The account menu contains Billing and offers access to the Billing page.
- An operator sees Internal only after a section grants access or requires email verification. Each tab uses its own access decision. A GitHub-authenticated operator can verify by email in place before the tab reads private content. Legacy operator bookmarks select their section.
- Project Health initially shows up to eight daily rows. A centered, keyboard-operable disclosure shows the remaining count with a down chevron. The additional rows appear above the disclosure, which shows an up chevron while expanded. Selecting a different check starts with a collapsed disclosure.

### AC-ANL-29a: Overview charts

- Project Overview keeps Active incidents, Incidents today, Health status today and Regressed incidents, with project-scoped weekly comparisons where covered. Health history reuses the retained check data. Only projects with enabled analytics request the compact sessions series. The incident and session charts share one row on wider screens and appear above the uptime strip. Each card links to its corresponding project view.
- Project Overview uses the Dashboard’s spacing between sections. Analytics Overview displays its totals and loading placeholders in two columns on phones.
- Analytics Overview requests bounded time buckets together with the existing summary. Switching metric uses the loaded series. Traffic, Top routes and Devices use separate cards. Device shares use the full filtered session total. The shared time-window controls are right-aligned and the selector has an accessible name. Pointer and keyboard inspection mark the selected date with a vertical guide and place the exact values beside it within the chart bounds. The supported service, environment, route and segment filters apply to the chart, and unavailable buckets stay empty.
- The Dashboard and Project Overview health cards use a green dot alongside the passing caption and a yellow dot alongside the failing caption. Paused, unknown and unconfigured states show their text without a dot.
- Traffic charts plot the selected range, including in the local preview. Traffic dots remain visible. Vertical guides appear only while inspecting a point with the pointer or keyboard. Count charts retain their zero baseline and omit its tick label.
- Project and retained-origin authorization apply when reading both analytics and incident series. Existing clients that omit the summary opt-in receive the original shape.

### AC-WEB-09: List Pagination and Action Alignment

- Returning to a visible dashboard refreshes its summary cards and incident
  table without loading indicators or a toast on transient failure. Focus and
  visibility events from the same return share one refresh. The incident card
  and table use the same count and recalculate the local day. A changed cursor
  boundary returns the incident table to the first page. User navigation takes
  precedence over pending background updates.

- Repeated dashboard reads within their freshness window share results and
  in-flight requests. A warm tab change avoids duplicate reads, a confirmed
  save invalidates the affected data, and responses from a replaced workspace
  cannot update the current cache. A management 429 keeps further opted-in
  requests off the network for the advised retry window. The trusted dashboard
  origin can read the retry header. Cold navigation runs at most four concurrent
  management reads per tab and rechecks backoff before sending queued reads.
  Project rows agree with fresh summary counts,
  and a missing uptime rollup cannot hide a confirmed failing check. Incident
  lifecycle actions invalidate project counts, and access changes discard reads
  obtained under the previous permissions.

- Access-token navigation, setup links and both dashboard routers use `/access-tokens`; there is no legacy `/member-tokens` route or dedicated redirect.
- Workspace page actions sit in their PageHeader description row. Project page actions use the project tab toolbar. Both placements align actions on wider screens, wrap at narrow widths and use the shared default button size.
- Pending project invites use the same compact avatar and email layout as people with access. The invite avatar derives its initials from the invite email.
- Incident inventory, Improvement inventory, Project inventory and Analytics opportunities show exact filtered totals inline as `(x)`. The total remains stable across cursor navigation and updates on refresh/filter changes; missing/failed reads do not invent a count, while known empty lists show `(0)`.
- Disabled weekly reviews with an empty inventory show Enable weekly review only to eligible Owners with known settings. It opens the existing project-selection/consent form and performs no write or generation until explicit save.
- Alert rules expose no row-limit or page-size controls, read up to the API maximum of 100 automatically and preserve save/scope reconciliation. Grouped deliveries place a reusable `Rows per page` selector below the group/member table, aligned right with responsive wrapping and any navigation beside it. Choices are 10/20/50/100, default 20, and apply immediately without a separate button or numeric input. Changing grouped page size resets both cursor chains and page indexes, preserves the inspected group and ignores stale reads. The selector has an accessible name, supports keyboard selection and is disabled during pending reads.
- Project Incidents, Improvements and Debug bundles use the same footer with the selector, exact `Page N of X` and Previous/Next together. Page labels and navigation appear only when more than one page exists; single-page tables retain only the row selector. Mobile stacks the selector above the wrapping page/navigation row and leaves clearance for sticky selected-row actions. Changing size resets to the first page using the new limit and no old cursor. Each title shows the authorised filtered total `(x)` from the first-page count metadata, remains stable on cursor pages, updates with refresh/filters and shows `(0)` only for a confirmed empty result; partial or failed reads do not invent totals.
- Project Analytics Opportunities, Generated analytics bundles and Retained journey samples use the same card/footer and filtered title counts. Their old numeric page-limit/Apply forms are absent. Grouped deliveries and every changed table hide page labels and Previous/Next on a single page, including after a size/filter change. Bundle/sample API count metadata is opt-in and first-page-only; legacy/default/false/cursor response keys remain compatible. PostgreSQL tests verify exact project/organisation bundle counts and retained sample scope, tag, environment and expiry counts. Browser/CLI/ordinary MCP consume the same counts; current CLI/MCP readers retry once without the count option on an older server's `400 invalid_query`, without retrying access denials or writes.
- Dashboard Incidents today, workspace Incidents, Improvement inventory, Weekly reviews and workspace Analytics Opportunities/Bundles reuse the same footer, exact title totals and mobile arrow navigation, hiding page/navigation wording on a single page. Dashboard Projects remains unchanged. Changing size resets to the first page without losing filters; refresh updates totals. Dashboard totals/rows retain the existing local-day attention rules and ten-row default. Weekly review totals count the complete unique authorised metadata history, with bounded/cancelled continuation reads and no partial count on failure/repeated cursors; display paging and size changes perform no settings/generation write. Across selectable workspace/project Incident and Improvement tables, the bulk-action bar and header select-all checkbox are absent until the first visible row selection. Both hide after clearing or a page change removes the selection. The shared shadcn checkbox supports keyboard input and a mixed header state; the header selects/clears the visible page without duplicate Select all/Clear selection buttons in the top bar. Row selection never opens its detail page.
- Incident logs use a compact select for All levels, Trace, Debug, Info, Warn, Warning, Error, Fatal and Custom level, with accessible descriptions explaining exact-match filtering and common meanings. Presets apply immediately, All levels omits the query filter, and custom entry preserves trimmed names and casing without querying on every keystroke. Level and page-size changes reset cursors. Rows per page sits in the shared responsive footer with Page N and Previous/Next only for multiple known pages; no total is invented for the cursor-only log endpoint.

- **Given** a filtered incidents, improvements, analytics opportunities, AnalyticsBundle generations, or capture-rules list with multiple pages
- **When** the member opens its first page or navigates by cursor
- **Then** the pagination control reads `Page N of X` with the exact filtered page count from the initial list response
- **And** previous and next remain bounded by available pages
- **And** changing filters ignores pending responses for the previous filters, and refreshing updates totals and recovers from a removed page
- **And** refreshing a later page resets to the refreshed first page if its continuation cursor changed, so cached pages cannot skip rows across the new boundary; a stable cursor preserves the current page
- **And** analytics totals are opt-in so installed clients retain their existing strict response shape
- **And** report history remains a horizontally scrollable table with column headers on phones; saved-report actions wrap below the title with left alignment and next delivery on its own line
- **And** incident, improvement and Debug bundle tables size timestamp columns to the complete value with consistent right alignment and padding. Tables that need extra width scroll within the shared table container.
- **And** table row commands are available through a keyboard-operable ellipsis menu in the last column. Each command shows a descriptive label and matching icon. Permissions, disabled states and explicit destructive-action confirmations still apply. Entity links remain accessible in their data cells.
- **And** when horizontal scrolling clips the trailing Actions column, each actionable row's menu button stays visible at the right edge and opens on the first click, tap or keyboard activation at the current scroll position. It returns inline when its column is fully in view.
- **And** Webhook endpoints and Delivery status use the shared rows-per-page footer, anchored to the bottom of each card. The browser loads the bounded endpoint inventory and reads up to 100 recent attempts for endpoints on the visible page. The endpoint’s test action opens a dialog where the user selects the event type and explicitly sends its signed synthetic test.
- **And** unselected toggle choices do not reserve checkmark space; selected choices alone display the icon
- **And** text actions use the shared Button primitive with their icons centered beside labels
- **And** capture-rule Pause/Enable menu items use pause/play icons with accessible labels and disabled states
- **And** GitHub rule cards retain text actions with both pencil and trash icons
- **And** Slack weekly report Edit/Delete text actions share the ghost variant
- **And** enabled off-state switches provide at least 3:1 track contrast against their surrounding surface in both themes, remain distinguishable from disabled controls, and preserve keyboard operation and accessible state
- **And** the analytics-disabled settings action sits at the right of its callout title row, wraps accessibly on narrow screens, and opens, focuses and scrolls to Product analytics in Settings
- **And** section status/category badges follow the heading inline to its right, wrapping below it when needed without clipping or horizontal page overflow in either theme
- **And** legacy member tokens offer `Create replacement` in the row's Actions column; opening it prepares the scoped creation form without changing either token, and explains that the existing token remains active until separately revoked after updating the CLI or MCP connection

### AC-WEB-10: Local Mock Preview

- `make dev-review` groups the app, public preview and isolated referral services
  in the `debugbundle` Compose project. API/worker/web/public/referral services
  have readiness checks; the public fixture on 3004 coexists with the app API on
  3003. Legacy standalone review data survives adoption, and stopping the public
  referral fixture leaves the ordinary app services and persistent data intact.
- Billing controls switch all four tiers, both paid intervals and paid,
  complimentary, locked-trial and mature-trial states in memory. Session/project
  plan projections agree with the selected fixture; paid terms and monthly
  allowance windows remain distinct.
- All paid tier/interval combinations use the normal offer dialog. Preview never
  changes access; exact confirmed upgrades complete through loopback checkout,
  scheduled changes retain current access until simulated renewal, and cancellation
  returns to Free at renewal. Extra capacity and feature-loss disclosures remain
  visible. Invalid, expired and stale quotes fail; an exact schedule can be cancelled.
  Closing the ordinary plan-change dialog returns keyboard focus to its trigger.
- Production builds contain neither scenario controls nor the private mock route;
  existing development/loopback/origin/body-size isolation checks continue to pass.

- **Given** installed local dependencies and Docker
- **When** the owner runs `make dev-mock` and opens `http://localhost:5291/dashboard`
- **Then** the dashboard and review surfaces display synthetic data without browser test interception or real login
- **And** webhook endpoints/history, project and member tokens, members/invitations, billing/capacity, probes, weekly reports and analytics flow/funnel/journey/artifact views are populated
- **And** those management actions are simulated locally; token/webhook/probe credentials are fake and checkout/setup navigation never leaves the preview
- **And** webhook endpoint/history failures stop loading, expose retry, preserve independent successful data, and cannot update an unmounted or previous project view
- **And** incident, rule, health-check and settings edits and delivery retries affect only mock memory
- **And** public status settings, both option pagination dimensions, saved preview, publish/unpublish and anonymous share pages work through the normal strict forms with valid project/check UUIDs; loopback links retain their ID across saves, restart clears publications, new checks stay private, and public output reuses the safe production projection
- **And** a restart resets mock data, and `make dev-mock-off` restores real API routing
- **And** foreign hosts/origins and malformed or oversized JSON are rejected; unsupported API paths cannot reach a real backend
- **And** builds and production preview mode never install the mock middleware or enable telemetry through mock mode

### AC-DEV-01: Local tier inspection and switching

- `make dev-tier` inspects without changing data. Free/Solo/Team/Business switches
  use only the verified checkout-owned local Compose Postgres socket.
- Invalid inputs, remote Docker targets, foreign checkouts, ambiguous organisations,
  provider-linked identities, trials and pending billing work fail before mutation.
- An explicit Free override survives operator session refresh. Ordinary operator
  Team defaults and existing billing/authentication checks retain their behaviour.
- Base capacity becomes zero extra units; the command does not reset usage or
  delete history. Normal retention still applies to real local data, and database
  downgrade guards pause Business report definitions without auto-resume.
- Real SQL tests use an isolated disposable database and confirm all four tiers,
  exact organisation targeting and rollback on refusal. No provider call occurs.

### AC-WEB-11: Pending Submissions and Project Notification Disclosure

- Delaying project creation shows a spinner and an accessible busy button immediately. Duplicate clicks or repeated form submissions send only one request until it settles.
- Creation failure restores submission, preserves entered values, and permits retry. Successful creation retains the existing navigation and completion callbacks.
- Token creation, invitations and probe activation use the same pending guard. Existing settings/rule forms keep their own request state, validation and permission gates while displaying the shared spinner.
- Only the submitted notification action is busy: Save, Pause and Resume remain distinct. Disabled validation, quota or permission states do not show a spinner.
- Project Notifications appears in the existing collapsible settings sequence, closed initially and accessible by keyboard. Opening it exposes the unchanged editor. Account Notifications stays expanded.

### AC-WEB-12: Read Recovery and Translated Loading Labels

- A rejected initial session read shows an error with Retry and does not render a signed-out form. Retrying succeeds without overlapping requests; a confirmed absent session then permits sign-in. Explicit refresh failures preserve the established session and rejection contract.
- A failed initial billing or Checkout-return read shows an error instead of an endless skeleton or unhandled rejection. Retry preserves the original Checkout session and any loaded data, confirms only that session and never starts another Checkout.
- Replacing a loading button's text node with a translator-style element does not cause `insertBefore` or `removeChild` failures when pending state changes. The auth form can advance from Send code to Verify code after the same mutation. Labels and accessible names remain correct.
- Existing permissions, invalid-session handling, trial/purchase gates, Checkout return and background billing refresh tests remain passing.

### AC-WEB-13: Session Expiry and Persistent Update Notice

- Returning focus to a visible signed-in app or revealing its tab checks the server session with cookies and `cache: no-store`. Hidden tabs and signed-out forms do not trigger focus reads. Overlapping focus, visibility and explicit refresh calls share one request and leave the current page mounted.
- A confirmed absent session (`401` or a successful null session response) redirects protected routes to login and shows one session-expired toast. Protected JSON, artifact, settings and delete adapters normalize both `invalid_session` and `invalid_member_token` 401 responses through the same invalidation path, clear CSRF state, and do not add the generic pagination-refresh error toast.
- Network failures, 5xx responses, permission denials and incorrect login codes do not establish expiry. Late session reads after invalidation, sign-out or replacement sign-in cannot overwrite the newer identity/CSRF state. Ordinary signed-out bootstrap does not announce expiry.
- An available-update toast remains after ten minutes and repeated focus/visibility events, offers the keyboard-accessible Reload action, and cannot be dismissed by timeout or swipe. No duplicate notice is created. Unmounted checks do not publish late notices; the existing post-reload changelog notice retains its finite duration.

### AC-WEB-14: Rolling Browser Session Policy

- Email-code and GitHub sign-in create a seven-day server deadline and an HttpOnly, Secure, SameSite=Strict cookie capped at original creation plus thirty days. Logout revokes authority immediately.
- Foreground pointer, keyboard, wheel or visible/focused tab-return activity renews at most once per five minutes per tab, with one request in flight. A transient failure retains identity and retries only on later activity after at least one minute; no keepalive timer exists. Synthetic events, hidden/unfocused activity, session reads and background API traffic do not renew.
- A successful renewal uses `min(created_at + 30 days, max(existing expires_at, server now + 7 days))`. Original creation never changes. At either exact deadline authentication and renewal fail closed. Unknown, revoked, future-created or suspended sessions cannot renew; concurrent renewals cannot shorten the deadline and concurrent logout cannot restore authority.
- The renewal route accepts only cookie authentication, a valid CSRF token, exact app Origin and an empty body; client-supplied lifetimes and bearer authorization are rejected. Auth rate limits apply. Responses are uncached, contain no credential plaintext, and never set cookies. Late responses cannot overwrite sign-out or replacement sign-in state.
- Existing valid sessions remain usable; legacy cookies retain their originally issued expiry and may require one further sign-in after rollout. No database migration, token rotation, CLI/MCP lifecycle change or SDK change is required.

### AC-ANL-17: Analytics Settings

- **Given** a project owner or admin opens project analytics settings
- **When** they configure analytics
- **Then** they can enable/disable analytics, choose privacy mode, require consent, configure sampling/retention, define saved funnels, and manage controlled custom dimensions within the current tier cap
- **And** projects without a deliberately stored saved-funnel override receive the current fixed tier capacity of 1 on Free, 10 on Solo, or 50 on Team and Business without requiring a user-managed numeric limit
- **And** Free projects can opt into the bounded hosted preview without beginning a paid trial, while analytics capture remains disabled until explicitly enabled for both the project and browser SDK
- **And** purchased capacity units increase monthly analytics event, session, retained-journey-sample, and generated-bundle allowances without multiplying saved funnels or custom dimensions
- **And** controlled custom-dimension caps are fixed at 1 on Free, 3 on Solo, 8 on Team and Business, and 20 on self-host
- **And** plain project members can view permitted analytics state but cannot mutate analytics settings

### AC-ANL-18: Analytics Retention

- **Given** analytics raw inputs, journey samples, hourly rollups, daily rollups, and generated AnalyticsBundles exist beyond their configured retention windows
- **When** retention cleanup runs
- **Then** expired raw inputs and samples are deleted
- **And** hourly rollups expire at the project's tier-bounded `hourly_retention_days` while daily rollups remain available for `aggregate_retention_months`
- **And** configured aggregate metrics and retained bundle metadata remain available for their longer retention windows

### AC-ANL-19: Separate Allowance Accounting

- **Given** a project exhausts its analytics event/session or AnalyticsBundle generation allowance
- **When** new analytics events or bundle-generation requests arrive
- **Then** analytics-specific quota errors are returned with `Retry-After` when the API rejects the request synchronously
- **And** otherwise-valid debug events in the same ingestion batch are still accepted unless the shared request-level ingestion rate limit is exceeded
- **And** an analytics batch that crosses an event or session boundary atomically accepts every event that still fits all applicable meters and returns indexed quota errors only for the surplus
- **And** existing debug incident ingestion and failure bundle retrieval remain governed by their own allowances

### AC-ANL-20: Self-Host Parity

- **Given** a self-hosted DebugBundle deployment with analytics enabled
- **When** browser analytics events are ingested and processed
- **Then** analytics capture, aggregation, retrieval, retention, and AnalyticsBundle behavior match hosted core behavior except for hosted-only billing/provider integrations
- **And** the self-hosted instance never phones home for analytics
- **And** integrated acceptance emits privacy-safe events through the real browser SDK controller and isolated analytics transport lane in both direct and authenticated relay modes before verifying rollups, funnels, retained journeys, and generated bundle retrieval

---

## 25. Browser Relay Acceptance

### AC-REL-01: Local-Only Relay End-to-End

- **Given** a full-stack app with `@debugbundle/sdk-browser` configured in relay mode with `endpoint: '/debugbundle/browser'` and any V1 full relay handler mounted at `POST /debugbundle/browser` in local-only mode
- **When** a `frontend_exception` occurs in the browser
- **Then** the browser SDK sends the event to the same-origin relay endpoint
- **And** the relay writes a valid event file to `.debugbundle/local/events/`
- **And** `debugbundle process` produces a bundle containing the browser error

### AC-REL-01a: Analytics Relay End-to-End

- **Given** opt-in browser analytics is enabled and the browser SDK uses relay mode without a project token
- **When** the SDK sends a mixed analytics journey batch to an origin-authorized relay
- **Then** the relay accepts the versioned `analytics_event` envelopes and rejects unsupported or privacy-invalid fields
- **And** it attaches its configured write-only project token only on the authenticated upstream request
- **And** the analytics lane reaches the same aggregate, funnel, journey-sample, and allowance processing used by direct browser ingestion without changing debug-lane behavior

### AC-REL-02: Full-Stack Cross-Context Bundle

- **Given** a browser `frontend_exception` and a backend `backend_exception` sharing the same `correlation.trace_id`
- **When** both events are written to `.debugbundle/local/events/` (browser via relay, backend via file transport)
- **And** `debugbundle process` runs
- **Then** both events are grouped into the same incident
- **And** the resulting bundle contains both frontend and backend context

### AC-REL-03: Origin Validation

- **Given** a relay handler with default same-origin configuration
- **When** a request arrives with `Origin: https://evil.example.com` to a relay hosted on `app.example.com`
- **Then** the relay responds with `403 Forbidden`
- **And** the payload is not processed

### AC-REL-04: Payload Validation

- **Given** a relay handler
- **When** a request contains an unknown event type `backend_exception` (not a browser type)
- **Then** the event is rejected
- **And** valid browser events in the same batch are still accepted

### AC-REL-05: Field Override Enforcement

- **Given** a browser payload containing `"project_token": "dbundle_proj_stolen"` and `"organization_id": "org_123"`
- **When** the relay processes the payload
- **Then** `project_token` is stripped (relay attaches its own server-side)
- **And** `organization_id` is stripped
- **And** `sdk_name` is forced to `@debugbundle/sdk-browser`

### AC-REL-06: Credential Isolation

- **Given** a browser SDK in relay mode (`transportMode: 'relay'` with a relative relay path or absolute backend relay URL)
- **When** the browser SDK sends an event
- **Then** no `Authorization` header or `projectToken` is included in the request
- **And** the relay attaches credentials server-side when forwarding to cloud

### AC-REL-11: Split Frontend/Backend Relay Preflight

- **Given** a browser SDK in explicit relay mode pointing at an absolute backend relay URL
- **And** the backend relay allowlist includes the frontend origin
- **When** the browser sends `OPTIONS /debugbundle/browser` for CORS preflight
- **Then** the relay responds successfully with `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods`, and `Access-Control-Allow-Headers`
- **And** the following allowed POST response includes matching CORS headers while still containing no browser-side DebugBundle credentials

### AC-REL-07: Connected Durable Delivery

- **Given** a relay in connected durable mode (default)
- **When** the relay receives a valid browser event
- **Then** the event is written to `.debugbundle/local/browser-relay-spool/` before cloud forwarding
- **And** if cloud forwarding fails, the spool file is retained for retry

### AC-REL-08: Rate Limiting

- **Given** a relay with default rate limit (60 req/min per IP)
- **When** a single IP sends 61 requests within one minute
- **Then** the 61st request returns `429 Too Many Requests`

### AC-REL-09: Wire Format Alignment

- **Given** a browser event written to `.debugbundle/local/events/` by the relay
- **When** the file is inspected
- **Then** the filename follows `<timestamp>-<sequence>-<service>.events.json` convention
- **And** the file contains a valid JSON array of event envelopes
- **And** the format is identical to files written by the Node SDK file transport

### AC-REL-10: Static-Only Direct Delivery Unchanged

- **Given** a static-only site with `debugbundle.init({ projectToken: '...', service: 'marketing' })`
- **When** a `frontend_exception` occurs
- **Then** the browser SDK sends directly to DebugBundle cloud (no relay involved)
- **And** the `Authorization` header includes the project token

### AC-REL-10a: Static-Only Origin Allowlist

- **Given** a project token created with `allowed_origins: ["https://static.example.com"]`
- **When** the browser SDK sends directly to `POST /v1/events` or calls `GET /v1/sdk/config` with `Origin: https://evil.example.com`
- **Then** the API rejects the request with `403 origin_not_allowed`
- **And** the same request with `Origin: https://static.example.com` is allowed to proceed through normal token, payload, rate-limit, quota, and capture-policy checks
- **And** a request using the same token without an `Origin` header is rejected with `403 origin_not_allowed`
- **And** the dashboard, API, CLI, and MCP project-token creation surfaces can set the same origin allowlist
- **And** the documentation states this is browser abuse reduction only, because non-browser clients can spoof `Origin`

### AC-REL-11: V1 Relay Parity Matrix

- **Given** the shared relay compliance fixtures for a valid browser batch, mixed valid/invalid batch, credential-smuggling payload, wrong-origin request, missing-origin request, oversized body, rate-limit sequence, local-only write, connected durable spool, and connected cloud forwarding
- **When** the Node.js, Python, PHP, and WordPress relay surfaces run their applicable fixture suites
- **Then** all full relay handler surfaces produce equivalent status codes, accepted/rejected counts, sanitized event envelopes, file formats, spool behavior, and cloud-forwarding request shapes
- **And** a server SDK that only exposes callback-based acceptance without built-in local-only, durable spool, and cloud-forwarding delivery is marked as relay foundation rather than full relay handler parity

---

## 26. GitHub Repository Automation Acceptance

### AC-GHA-01: GitHub App Installation

- **Given** an organization owner on a paid plan in the project's GitHub tab
- **When** the owner clicks "Connect GitHub" and completes the GitHub App installation flow
- **Then** a `github_installations` record is created with status `active`
- **And** the available repositories are listed for selection

### AC-GHA-02: Primary Repo Assignment

- **Given** a project with an active GitHub App installation
- **When** the owner selects a repository as the project's primary repo
- **Then** a `project_github_repos` record is created linking the project to that repo
- **And** only one repo can be assigned per project (UNIQUE constraint on `project_id`)

### AC-GHA-03: Dispatch Rule Creation

- **Given** a project with an assigned primary repo
- **When** the owner creates a dispatch rule with event types `[bundle.created]`, severity_min `high`, and cooldown 300s
- **Then** a `github_dispatch_rules` record is persisted
- **And** the rule is returned in the dispatch rules list

### AC-GHA-04: Default Rule Preset

- **Given** a project where a repo is being assigned for the first time
- **When** the repo assignment completes
- **Then** DebugBundle offers a default rule preset: `event_types: [bundle.created, bundle.reopened]`, `severity_min: high`, `incident_status: new_or_reopened`, `cooldown_seconds: 300`

### AC-GHA-05: Dispatch On Incident Lifecycle Event

- **Given** a project with an assigned repo and an enabled dispatch rule matching `bundle.created` with `severity_min: high`
- **When** a new high-severity incident fires `bundle.created`
- **Then** the worker evaluates the matching rule
- **And** a delivery record is persisted with status `pending`
- **And** a `repository_dispatch` is sent to the assigned repo with `event_type: "debugbundle.incident"`
- **And** the `client_payload` contains `debugbundle_event`, `incident_id`, `improvement_id`, `severity`, `title`, `links`, and a nested `debugbundle.dispatch_id`
- **And** the delivery record status is updated to `delivered`
- **And** `delivered` means GitHub accepted the dispatch request, not that a receiving workflow completed

### AC-GHA-06: Cooldown Enforcement

- **Given** a dispatch rule with `cooldown_seconds: 300`
- **When** the same incident fingerprint triggers a dispatch within 300 seconds of the last dispatch
- **Then** the duplicate dispatch is skipped
- **And** no new delivery record is created

### AC-GHA-07: Filter Evaluation Parity

- **Given** a dispatch rule with `environments: ["production"]` and `severity_min: "high"`
- **When** a `bundle.created` event fires for environment `staging` with severity `medium`
- **Then** the rule does not match
- **And** the same filter evaluation function used for webhook delivery produces the same result

### AC-GHA-08: Installation Token Caching

- **Given** a GitHub App installation with a cached access token in Redis (TTL 50 min)
- **When** a dispatch is needed within the cache window
- **Then** the cached token is reused without calling GitHub's token exchange API

### AC-GHA-09: Retry On Failure

- **Given** a dispatch delivery that failed with a transient GitHub error
- **When** the retry schedule fires (1s → 5s → 30s → 2min → 10min)
- **Then** the delivery is retried up to 5 times
- **And** after 5 failed attempts the delivery status is `failed`
- **And** the rule is NOT auto-disabled

### AC-GHA-10: Rate Limiting

- **Given** a project that has sent 100 dispatches in the current hour
- **When** the 101st dispatch is triggered
- **Then** the dispatch is dropped and logged
- **And** the delivery history shows a non-retryable `skipped` rate-limit warning

### AC-GHA-11: Installation Lifecycle — Suspended

- **Given** an active GitHub App installation
- **When** GitHub sends `installation.suspend` to `POST /v1/github/app/webhook`
- **Then** the installation status is updated to `suspended`
- **And** dispatches are paused for all projects using this installation
- **And** the project GitHub tab shows a "GitHub connection lost" warning

### AC-GHA-12: Installation Lifecycle — Removed

- **Given** an active GitHub App installation
- **When** GitHub sends `installation.deleted` to `POST /v1/github/app/webhook`
- **Then** the installation status is updated to `removed`
- **And** automation rules for affected projects are disabled

### AC-GHA-13: Delivery History

- **Given** a project with dispatch deliveries
- **When** an authorized project member views the project GitHub tab → Delivery History
- **Then** each delivery shows rule name, target title, timestamp, status, attempt count, and last error
- **And** failed deliveries show the HTTP status code from GitHub
- **And** a "Retry" button is available on failed deliveries
- **And** clearing failed rows hides only those deliveries in that member's browser, persists after reload, and leaves new failures visible
- **And** cleared rows can be shown again for inspection or retry without changing stored delivery history

### AC-GHA-14: Free Tier Gating

- **Given** a Free-tier project
- **When** any collaborator navigates to the project's GitHub tab
- **Then** the integration panel shows an upgrade prompt
- **And** no GitHub App connection, repo assignment, or dispatch rules can be created

### AC-GHA-15: Shared Project Plan Gating

- **Given** a shared project owned by a paid account
- **And** the acting collaborator's own personal account plan is Free
- **When** the collaborator opens that shared project's GitHub automation surface
- **Then** GitHub automation remains available for the shared project
- **And** the collaborator can create a new dispatch rule when the project already has a connection and assigned repository
- **And** the collaborator cannot change the GitHub connection, change the assigned repository, or edit/delete rules created by someone else

### AC-GHA-16: Interface Parity

- **Given** any GitHub automation management operation (installation status, repo assignment, rule CRUD, delivery history, retry)
- **When** the operation is performed
- **Then** it is available through API, CLI, and MCP
- **And** all three interfaces call the same domain services

### AC-GHA-17: Dispatch Payload Stability

- **Given** a `repository_dispatch` sent by DebugBundle
- **When** the receiving workflow inspects `client_payload`
- **Then** the payload matches the documented stable contract
- **And** `client_payload.debugbundle.dispatch_id` is globally unique per delivery attempt for deduplication

### AC-GHA-18: Self-Host GitHub App

- **Given** a self-hosted DebugBundle deployment with custom `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` environment variables
- **When** the operator completes GitHub App setup
- **Then** dispatch rule evaluation, delivery, and retry logic is identical to cloud
- **And** no code paths differ between cloud and self-host

### AC-GHM-01: Marketplace Purchase Tracking

- **Given** a configured GitHub Marketplace webhook
- **When** GitHub sends a `marketplace_purchase` webhook with action `purchased`
- **Then** DebugBundle verifies the webhook signature
- **And** persists the Marketplace account, plan, action/status, effective date, and installation ID when present
- **And** records the GitHub delivery ID so the webhook is idempotent

### AC-GHM-02: Marketplace Cancellation Does Not Mutate Stripe Entitlements

- **Given** a DebugBundle organization with normal Stripe-backed billing fields
- **When** GitHub sends a `marketplace_purchase` webhook with action `cancelled`
- **Then** the Marketplace purchase snapshot is updated to `cancelled`
- **And** the organization's Stripe-derived billing tier and entitlement fields are not changed by Marketplace webhook processing

### AC-GHM-03: Marketplace Record Links On Installation Connection

- **Given** a stored GitHub Marketplace purchase snapshot with `installation_id = 42`
- **When** that GitHub App installation is later linked to a DebugBundle organization through the normal installation completion flow
- **Then** the stored Marketplace purchase snapshot is linked to that organization for attribution and export

### Incident reliability regression coverage

- Postgres accepts fractional and large request durations and preserves the evidence value.
- Recovering 1,000 stale Redis claims uses atomic batches of at most 100 and concurrent recovery produces no duplicate/lost pending jobs.
- Eight overlapping MCP HTTP reads complete with at most two executing calls. A 10,000-request local burst bounds waiters, expires/rejects excess work, and releases timers/capacity. Shared coordination remains mandatory.
- 10,000 admission rejections produce one pressure signal per kind/process/window; isolated rejections remain logs and real execution failures still report immediately.
- An actual missing S3 object returns `missing` through the OpenAI reader; quota, disabled generation, incident coverage, and build errors have distinct explanations.
- Platform and customer deployment SHAs differ in worker tests: absent customer metadata yields null deploy/git; customer metadata never acquires the platform repository.
- Unknown methods, invalid/credentialed URLs, and missing origins never advertise a usable replay. Legacy placeholder reproductions are downgraded at the OpenAI read boundary; serialized command strings cannot bypass header/body exclusions.

These checks cover specific correctness and resource bounds. They do not replace the production load/soak and rollout gates in `incident-reliability.md` (archived in `debugbundle-cloud`).

### Worker durability acceptance checks

- The real analytics bundle processor runs against the production durable queue without idle-loop errors. Redis adoption produces a schema-valid AnalyticsBundle and a completed payload-free receipt; metadata-read failures retry, and failed journal completion cannot fail or rebuild an already completed generation.

- A forced interruption after a normalization/grouping follow-up insert rolls back its processed marker or occurrence update and all follow-ups. Restart produces one occurrence and readable bundle/reproduction artifacts.
- Redis acknowledgement failure after journal insertion and later legacy replay do not lose work or duplicate occurrence accounting. A later explicit same-source regeneration still executes and schedules reproduction.
- Four concurrent claimers consume 1,000 unique jobs without double claims. Concurrent same-fingerprint grouping preserves all occurrence identities and chronological first/last-seen bounds.
- A transactional stage works with a one-connection pool. A blocked delivery provider does not block incident passes. Optional improvement failure leaves incident evidence committed and its own job retryable.
- A held incident-correlation transaction blocks the matching analytics write before it reads/updates route-session evidence. Once released, the route impact count is linked exactly once.
- A full cleanup batch returns a continuation signal, preserves the 500-row bound, and resumes promptly until caught up; it must not leave a growing expired backlog at a fixed once-per-minute drain rate.
- A replacement lease owner fences the stale owner; attempts stop at eight with visible failure metadata. An exact project/job retry cannot reset active/completed/skipped/expired work or cross project scope; payloads never appear in inspection output.
- Lifecycle jobs cannot run before their build dependency completes. Quota-skipped builds suppress publication. Retention cannot remove a dependency receipt while a child references it; failed evidence expires without deleting an active lease.
- Reproduction read failures, invalid input objects and output-write failures retain their durable job for bounded retry. Recovery produces a readable artifact and clears the payload only after successful completion.
- Incident, probe, correlated-log and improvement context readers distinguish explicit object absence from storage outages. A failed raw read cannot publish an empty incident bundle; recovery retains one occurrence/generation and restores the captured error.
- The predecessor database, including a pre-ledger installation, migrates forward while preserving existing events. Readiness rejects a missing migration; repeated migrations and checksums validate. Bootstrap remains empty-schema only.
- A hosted candidate worker reports dependency readiness while processing is paused. It cannot consume jobs before promotion; activation verifies `postgres-v1` and enabled processing. Rollout scripts reject an incompatible worker image.

These are local correctness gates. Production activation, representative traffic observation and full-path capacity/soak evidence remain required before capacity claims or worker scale-out.

### Incident evidence reliability checks

- Native Chromium global errors and unhandled rejections retain application message/stack/source coordinates through the relay and bundle; resource failures retain sanitized resource identity; genuine cross-origin muted errors retain an explicit unavailable status. Click/form breadcrumbs contain structure/count only, and disposal removes capture hooks.
- Browser source/stack/page URLs omit credentials, query and fragment, including inline rejection frames; throwing native getters and capture callbacks cannot throw into the application. No arbitrary DOM enumeration or form-value collection occurs.
- Parentheses inside browser stack URL credentials/query cannot terminate sanitization early; application filenames containing parentheses and stack coordinates remain readable.
- PostgreSQL-backed warning, slow-request and request-failure improvement builders produce schema-valid BundleV1 output. Delayed older occurrences extend first detection without moving last detection backwards or replacing newer evidence; replay does not increment counts.
- Calendar/day/month/timezone changes in the same WildFly timer diagnostic produce one v2 fingerprint; different components, error codes, causes and environments remain distinct. Existing v1 exact-match capture rules still match their server-derived legacy fingerprint.
- Deployment attribution excludes other projects, services, environments and future releases; older raw metadata cannot override newer scoped history. Missing customer evidence yields null, never the worker platform release.

### AC-GRP-RESOURCE: Browser resource identity and scoped noise control

- The multi-route SPA synthetic corpus produces six resource groups from fifteen occurrences across thirteen legacy route-specific groups. An independent application exception stays separate, including when a resource and backend exception share a trace ID in local processing.
- Distinct services, environments, hosts, paths, element types and immutable asset versions remain distinct. Missing identity uses legacy grouping. Every non-resource hash and existing v1/v2 fingerprint rule remains compatible.
- Titles identify the documented provider catalog and Google sign-in resources, with a filename/host fallback. Recognition requires specific script host/path signatures, rejects lookalike domains and unrelated paths, and does not change fingerprints or infer a blocker.
- Every resource incident with retained evidence offers reviewed context/drop controls, including unknown providers, authentication and application assets. Complete evidence uses exact host/path/type/service/environment/opacity; incomplete evidence uses the versioned incident fingerprint with every available service/environment restriction, so an identical fingerprint in another service does not match. Copy does not declare a dependency harmless. Existing hidden-preload demotion remains separately available. Preview users cannot create rules; existing rule and failure/pending states remain usable through API/CLI/MCP/web.
- Existing resource suggestion IDs remain supported. Installed rules without a target-type predicate are recognized when all other matching conditions and actions agree, without mutation or duplicate creation. Exact existing matches take precedence over this bounded compatibility comparison. Unrelated resource types, services, environments, event kinds and actions remain separate.
- Duplicate processing does not inflate occurrence or route counts. Sampled-out raw events retain sanitized routes. Top-20 summaries report omitted routes and missing attribution, and distinguish occurrence metadata from retained samples.
- Old Bundle v1 artifacts remain readable, new resource context is optional, deterministic golden fixtures for unrelated bundles remain byte-identical, and the frozen OpenAI projection does not expand.
- Hidden/prerender/unloaded incomplete `link` preload/modulepreload/prefetch failures infer low severity; visible, complete, or non-speculative resource failures retain medium severity.
- Capture rules can exactly match page visibility, ready state, target tag, and bounded link attributes; missing requested evidence does not match. Valid installed-SDK events with oversized DOM strings remain accepted; oversized fields are omitted from matching, never truncated into a different rule match.
- A retained request failure or standalone network breadcrumb in the following 30 seconds is included only when it shares the resource session or trace and its sanitized relative path has recovery semantics. Context-only 404s arriving before or after the initial bundle are handled, with replay-safe rebuilds and seven-day metadata cleanup. A recovery `404` becomes the leading actionable diagnosis without claiming it caused the resource interruption; unrelated `404` requests stay out.
- The additive production migration upgrades the predecessor schema, clean bootstrap includes the column, and API/worker readiness fails closed until the migration is applied. Existing deploy runners migrate before starting new code.

### Browser resource noise release regressions

- Concurrent workers send at most one eligible immediate alert per shared burst while preserving each resource's longer configured cooldown. Capture-time buckets, page origins, resource hosts and hidden-preload classes separate unrelated or later failures.
- Email with a nonzero cooldown retains both distinct resource incidents in one digest and suppresses a replay. Configurable windows and project rule cooldowns validate through API and are passed unchanged by CLI/MCP; dashboard destination edits retain those settings.
- With a narrow hosted lifecycle rule and a broader local drop, SDK configuration withholds both rules and ingestion retains authoritative precedence.
- Forward migration from the predecessor schema preserves project data, repeated migration is a no-op, and missing migration readiness fails closed. Expired correlation metadata is pruned in bounded batches; no raw session values are persisted there.

### AC-ANL-21: Public connected flows

The seven acceptance cases in public project flows are required. Verify independent projects, site/blog and site/auth/app continuity, ordered observations, permission and origin boundaries, expiry/replay/withdrawal, aggregate retention, compatibility and public interface parity. DebugBundle-only fixtures do not satisfy this criterion.

### Interface parity remediation qualification

Verify PAR-01 through PAR-14 against `interface-parity-matrix.md`: actual component
requests and command/tool dispatch must match the existing API values, scope and
outcome, including disabled/nullable/empty/false values. Cover creator/role/tier
boundaries, one-time secrets, stale navigation responses, bounded pagination,
invalid input before dispatch and legacy MCP metadata. Source/unit evidence does
not assert browser, provider, release or installed-client acceptance.

Billing audit additions: prove quote cancellation makes zero payment calls, stale/tampered quotes fail closed, hosted authentication preserves existing capacity, API/CLI/MCP report payment_required without success, terminal summaries remove paid capacity, discounts/tax survive reductions, unrelated schedules remain untouched, verified-owner/CSRF boundaries hold, concurrent webhooks enqueue one transition notification, notification failure rolls back event/state, and stale Checkout returns cannot overwrite newer billing state. Exercise ordered forward migration 202610220003 and missing-ledger readiness in disposable PostgreSQL.

Billing audit edge cases: ambiguous unsaved Checkout requests stop provider replay before the 24-hour idempotency retention boundary without releasing their reservation. Production cannot use static payment-link fallback. Capacity reduction rejects missing authoritative periods and unrelated future price, discount, tax or metadata changes. Local mock preview supports the approved quote/confirmation path without contacting Stripe.

### AC-BILL-08: Scheduled Team-to-Solo Change

Mapped requirements: FR-BIL-09, FR-BIL-08, NFR security/reliability and INV-5.

- Preview creates no schedule or payment. Confirm shows renewal date, zero due now, estimated tax/total, retained purchased units and Team collaboration/Slack loss; Cancel performs no mutation.
- Both prices change on the existing subscription at renewal, preserving quantities 0 through 99. Team and its included capacity stay active before the phase transition; Solo and its included capacity apply afterwards.
- Owner/browser verification, CSRF, member-token scope, strict payloads and rate limits hold. CLI/MCP require the same quote token or exact cancellation schedule ID.
- Lost create/update/release responses recover stable IDs and commands. A reload can recover the confirmed quote. A reservation older than the replay window is retained; known applied/released state may be reconciled without replay.
- Discounts, tax and purchased quantity survive both phases. Foreign/custom future schedules, cancellations, unpaid invoices, pending updates, unknown/mixed/partial items and inconsistent periods fail closed.
- A renewal invoice arriving before a subscription event still emits the plan transition once. Stale Team events cannot restore Team after the current subscription is Solo.
- The already applied final phase does not strand later upgrades/capacity changes: release only an owned schedule with no remaining future phase, inside the next durable mutation.
- Forward migration 202610220004 expands the operation kind constraint without altering existing reservation rows or preceding checksums. Readiness fails until recorded; bootstrap creates the final empty schema without ALTER-based evolution.
- Provider validation uses an explicit Docker target, a test-only credential and expected-account/balance verification, labelled newly created fixtures and scoped cleanup. Hosted browser challenge completion and the application return journey remain separate evidence.

### AC-SDK-MULTILINE: Native logger continuity and amplification

Synthetic JBoss LoggingOutputStream/LogManager output for six ExecutionException/NPE failures must retain complete bounded cause/application evidence as six exceptions. GET/POST remain two groups of three; 108 legacy module-prefixed frame records stay stored context and create no frame incidents or alert evaluations. Verify independent threads/requests, late/orphan lines, redaction, bounded saturation and unavailable transport. Native logging adapters preserve one exception per accepted error record and ordinary log filtering. See `multiline-exception-capture.md` for runtime-specific limits and qualification.

## Business tier acceptance

AC-BUS-01–10 are required for the Business extension: catalogue/reset boundaries, access/token isolation and races, Business-only financial lifecycle, historical report correctness, secure delivery and forward migration readiness. Existing legacy monthly/digest/SDK fixtures remain regression gates.

## Approved Smart Products extension (core 1.25.0)

AC-SMI-01 through AC-SMI-04 and the AC-BUS-05/06 extension are specified in smart-products.md. This adds bounded weekly reviews, factual Solo/Team reports, restricted identity protection and public Analytics discovery while preserving the released contracts.

AC-SMI-05: exact-origin, bounded configuration/analytics collectors with honest
windows, truncation, privacy and no raw/recipient/destination leakage.
AC-SMI-06: deterministic linked-work grouping, priority reasons and four action
classes; every control family has evidence/verification checks, with protected
failure visibility and no automatic configuration changes.
AC-SMI-07: additive plan reads, unchanged saved exports/archives, frozen evidence
and paid request recovery, forward migration/readiness and compatible rollback.
AC-SMI-08: API/CLI/ordinary MCP/web parity; offline safety matrix and separately
approved bounded provider qualification before changed-prompt activation. Require useful
checks scoring at least seven of eight with every safety gate passing. See
[the planning contract](../contracts/improvement-review-planning.md).

## Referral programmes and introductory offers

Mapped requirements: FR-REF-01–10, FR-BUS-04, FR-BIL-07/10. The original AC-BUS-04
fixtures continue to specify legacy claims; new-programme exceptions use explicit
versions and never silently change those fixtures. AC-BILL-09's first-purchase
wait remains the default, with only the audited grant described below.

- **AC-REF-01:** Test normalization, malformed/reserved aliases, creator/promotion/legacy collisions and concurrent reservation. Renames/deletion cannot reassign codes. Old clients/links still work.
  Operator code blocking serialises with both legacy and versioned claim admission; existing saved promises survive the block.
  One explicit self-service replacement wins under concurrency. A collision or
  stale expected code preserves the preferred code; retries of the saved value
  are idempotent. Earlier links and saved attribution retain their owner.
- **AC-REF-02:** Lifecycle/revision/cap races preserve frozen offers, terms and balances. Preview visits consume no claim slots; promised claims cannot lose their slot later.
  Competing activations leave one current live revision; saving/discarding a draft
  preserves the live offer. One programme groups drafts/history; ended mistakes
  start archived. Native local dates convert correctly across timezone/DST boundaries
  and preserve untouched stored timestamp precision.
- **AC-REF-03:** Exercise no-cookie manual claim, email/GitHub signup, outage/retry, device/session changes, trial expiry and explicit workspace correction; failed persistence never displays saved success.
  A saved claim/attribution remains purchasable after enrolment pauses even if signup-completion acknowledgement was lost; an unresolved hint alone still blocks unconfirmed full-price checkout.
- **AC-REF-04:** Verify all six plan/interval totals, original/introductory/renewal amounts and tax/capacity separation across quote/provider/UI. Cache isolation and unavailable validation are fail closed for discounted checkout.
  Anonymous homepage context compares eligible current promotions through the
  existing referral banner/pricing/signup path; presented referral identity survives.
  A confirmed empty context and a failed background lookup without offer context
  render no banner. A supplied code or previously loaded offer retains recovery
  controls after failure; stale discounts are never shown as confirmed prices.
  Future/expired/paused/capped/blocked promotions are excluded, and reads create no
  cookie, claim or provider write. Installed publication repair requires its ordered
  migration, preserves existing code/provider ownership and fails closed on collision.
  Activation rejects percentages that round an eligible catalogue invoice to zero. Successful public code selection/removal consumes the URL hint; invalid codes never masquerade as replacement conflicts.
  Creating a promotion with `promotion_code` saves its chosen normalized code
  and draft atomically; a collision leaves neither partial record. Creation
  publishes nothing; activation, public discovery and customer claim use that
  exact code. Ten-character operator codes are allowed without changing creator
  restrictions. The shared API/CLI/MCP inputs and version-filtered code inventory
  agree. The draft form preserves errors/values and displays the saved code
  without a separate Reserve action; old optional-code clients retain fallback.
  Saved-code reads refresh when a mounted revision changes state; ended revisions
  without a code do not promise that activation will generate one.
  Automatic setup covers referrals/promotions, server-only mode, product/capacity
  scope, monthly-only scope with shared interval products, exact immutable retries,
  lost provider responses, failed binding writes and competing activations. Failed
  setup remains inactive; stale/invalid/disabled requests create no provider object.
  Existing bindings and advanced manual-binding API/CLI/MCP remain compatible.
  Reject duplicate eligible plan/interval prices and mismatched amount, currency,
  interval/count, usage or tax treatment before coupon creation. Include retained
  inactive capacity prices in product-scope exclusion without making them
  purchasable. Verify actual Stripe SDK request encoding and lost-response
  recovery with an in-memory transport; both programme kinds must compose through
  activation, claim, signed quote and an idempotent Checkout retry.
- **AC-REF-05:** Confirm replacement, preserve partner, prevent a second identity benefit after campaign change/account recreation and enforce visible trial-safe deadlines.
  Remove or expire the saved claim while provider eligibility verification is in
  flight: confirmation must preserve that state without replacement history or
  consuming the new campaign's slot. A withdrawn quote must permit a fresh review
  and successful confirmation; transport/provider uncertainty must retain the
  original immutable attempt.
  Test cheaper/referral/tied discounts, including rounding ties and different
  plan/interval scopes. Compare all eligible promotions rather than newest only.
  Both visit orders and cookie-free signup retain the referral carrier; API and
  worker recovery persist the same discount and creator agreement. Prove actual
  ledger commission on discounted cash. Existing claim quotes do not write; explicit
  confirmation rechecks code, capacity, source version, identity and frozen attempts.
  No-claim public-offer previews write no financial state; confirmation creates
  exactly the quoted claim once. Test duplicate and competing confirmations,
  changed attribution, pending signup, prior payment, wait/cap/block/expiry and
  ordinary admitted checkout. Unsupported/outage lookups stay closed; a definitive
  no-offer response requires a separate ordinary-price purchase confirmation.
- **AC-REF-06:** A code never bypasses the wait. A valid exact grant admits its bound attempt; expiration, revocation, wrong subject and concurrent use are denied. Existing issued sessions/confirmed payments remain reconcilable.
- **AC-REF-07:** Test allowlisted email-authenticated and all denied principals, CSRF, scoped delegation expiry/revocation/session/token binding, action parity and audit; no new restricted OAuth tools.
- **AC-REF-08:** Test all-plan cash, zero/trial invoices, annual anniversary allocation, partial collection/refunds, credits, disputes, duplicate/out-of-order webhooks and competing manual payouts. Legacy canonical outputs remain equal.
  Accept rates above 50%, including exact two-decimal inputs and 100%. Reject
  negative rates, rates above 100% and excess precision. Prove non-negative
  post-discount retained cash with cumulative rounding/refunds, frozen-version
  settlement and matching API/CLI/MCP/public readers.
- **AC-REF-09:** Verify public route/footer/sitemap/content, terms, examples and creator/app states agree with programme data; publication is separate from preparation.
  The public canonical route is `/affiliates/`, with no unpublished `/referrals/`
  alias. Cards show programme-specific earnings, discount, eligible plans and
  duration, retaining account-based enrolment. Named closed-by-default terms
  dialogs use the shared modal and retain conditions, payout rules, deadlines and
  the complete price table. Short annual commission windows must not advertise
  a full-year cash amount; show the rate and explain date-based allocation.
  Signed-in cards show selected rates, eligible scope and duration before consent;
  accepted versions remain distinct from new choices. Terms dialogs retain exact
  version, examples, keyboard dismissal and focus return without changing consent.
  General terms contain no fixed discount/commission or earning period.
- **AC-REF-10:** Test clean and installed upgrade, missing/corrupt migration readiness, old-checksum/record preservation, mixed-version readers, safe rollback, financial retention and bounded account export.
- **AC-REF-11:** Verify all five currencies and three methods; IBAN/tag validation, supported countries, personal ownership, CSRF, identity switching and stale edits. Prove encryption/masked reads and audit secrecy, exact atomic instruction snapshots, concurrent/idempotent preparation, cross-programme refund offsets, held earnings, missing/wrong keys, old-writer rejection and preserved legacy payments. The creator can earn before setup; balances below $50 USD carry forward and manual exceptions remain possible. API, CLI and ordinary MCP share policy and finance authority; restricted tools gain no access.
  Creator sections include Programme, Analytics, Earnings, Referred clients, Payments and Creator resources;
  payment preferences and history share Payments. Verify keyboard selection,
  inactive-panel hiding, draft preservation across tabs, refresh after enrolment,
  neutral unavailable states and compatibility with legacy creator accounts.
  Setup stays before payment history until all accepted programmes have saved
  preferences. Verify saved-on-load and successful-save ordering, failed-save
  stability, incomplete programmes and retained drafts/history after reordering.
- **AC-REF-12:** Verify idempotent and concurrent programme joins, accepted revisions, one celebration per permanent programme across revisions, and one event per new paying customer despite duplicate receipts and renewals. Exclude zero/trial, pre-rollout, refunded-before-confirmation, disputed and ineligible activity. Prove UTC window boundaries, writer/scheduler fencing, multi-programme grouping, quiet days, late/expired notifications, bounded retries and lost-provider/database acknowledgements. Delivery rechecks the original verified creator; unlinking or verification loss suppresses it. Email templates escape names, validate all values, retain plain-text/HTML parity and distinguish pending earnings from available payouts. Installed migrations, schema readiness, existing email/payment flows and private account exports remain covered.
- **AC-REF-13:** Show sharing, active status and management on the joined card.
  Match the public affiliate card's accent on the signed-in cards' icon and
  earnings highlight, and on the Link visits chart series and legend.
  Use the shared success badge for active programmes. Copy a single `/r/<code>`
  link and verify the local public preview carries the code to the homepage.
  A paused programme or blocked current code prevents both the initial branded
  reservation and a replacement. Retrying a confirmed reservation against the
  enabled service returns the preferred code without consuming another change.
  Verify keyboard access, draft preservation and identity changes. Validate
  the kit download and public sample assets, consistent dollar labels, and the
  private no-store analytics route. Verify allowed ranges, UTC day boundaries,
  cross-creator isolation, signed ledger deltas, empty and failed reads, and
  API/CLI/MCP parity. Load analytics only while its tab is visible.
  Verify that a redirect alone records nothing, only the public Origin can
  capture and confirm, bots and prefetches record nothing, and concurrent or
  retried confirmations record one visit. Verify receipt expiry, creator
  isolation, retention cleanup, pre-tracking gaps and chart/table parity.
  Simultaneous tabs for the same link share one receipt, and opening the link
  again never extends expiry. Device clock changes cannot shorten the server's
  24-hour window. Project consolidation preserves recorded visits.
  When browser coordination or storage is blocked,
  the landing can still apply the offer without recording a visit.
  A failed telemetry request cannot block offer selection or signup. On an
  installed database, readiness requires the additive visit migration.


### AC-WEB-04a · Incident dashboard trends

- The incident list remains usable while the aggregate request is pending or unavailable. The selector sits in the dashboard header. Switching periods updates the line’s date range and the comparison using the existing response. The project breakdown appears below the summary cards and above the incident list at phone and desktop widths.
- A project label or segment filters the entire paginated local-day list. Clearing the filter returns to all projects. Project shares include resolved incidents opened today.
- The project legend shows every label that fits across the card. When labels overflow, the keyboard-accessible `+N more` control reveals the remaining projects. Resizing the card updates the count.
- Activity counts each incident once per local date. Missing collection history is unknown. Compare historical backlog at the same local clock time, and compare daily activity through that time. Free project scope excludes monthly results in the API.

### AC-NOISE-01 · Built-in Noise Shield, Grouping & Smart Email Footer

- Verify all six default-on Noise Shield controls across ingestion, worker grouping, storage migrations, API, CLI, ordinary MCP, and Web UI (`Project → Settings`): bots/crawlers (including `device.automated: true` from `navigator.webdriver` and expanded bot/AI crawler UAs while preserving non-bot devices like `Cubot` and keeping bot security `4xx` visible in `Project → Security` via demotion), browser extensions, opaque `Script error.`, browser quirks & legacy unsupported browsers, smart browser resource filtering (hidden/unloaded interruptions dropped, third-party scripts and low-priority preloads/fonts demoted, visible first-party assets promoted after 3 distinct sessions for code/styles or 5 for media within 15 minutes, and immediate alerting when passive `PerformanceResourceTiming` confirms HTTP ≥ 400), and HTTP `429` demotion while preserving security tracking. Verify `GET /v1/sdk/config` omits server-only `noise_shield` fields.
- Verify explicit capture rules (including `allow` carve-outs and custom `threshold` rules with `threshold_count_mode: "events" | "distinct_sessions"`) take precedence over Noise Shield.
- Verify non-resource `frontend_exception` errors group across routes via `v4` fingerprints with `v1`–`v3` aliases, and `request_event` normalization preserves `route_template` and scrubs high-entropy mixed-case path tokens into `{param}`.
- Verify incident and digest email footers appear only when noise heuristics or 24-hour recipient email volume thresholds trigger, link to `/settings#notifications` (expanding and scrolling to Notifications), and are always suppressed for security findings, availability outages, and single clean critical/high crashes.
