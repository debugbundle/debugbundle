# Security alerts for applications running DebugBundle

**Implementation plan · 13 December 2026 · Local implementation complete (pre-release)**

**Start with [the execution checklist](#execution-checklist).** The [implementation contract and SDK matrix](../contracts/security-events.md) describe local support. Checkboxes represent the full acceptance condition. Partial progress is recorded below. The [detection catalogue](#which-detections-are-worth-building) explains the evidence each signal needs. The [acceptance criteria](#acceptance-and-product-decision) govern expansion.

A team wants to know whether a burst of access failures is limited to one account, affects many customers after a release, or coincides with a security control firing. DebugBundle can help answer that in the same place the team already investigates errors. The most useful alert explains what the application observed, how far it spread, what changed nearby, and what to check next.

**What works automatically.** An upgraded worker can find bursts in already captured HTTP failures without an SDK upgrade, a route watch or an extra secret. It can compare sensitive route categories with the preceding five minutes, group repeated misses for commonly probed files, and show a preceding deployment. Observations are quiet by default. Capture determines what is visible. Exceptions alone provide no request coverage.

**What an application can add.** A verified administrator can connect a server source to selected framework callbacks or report explicit `.security` decisions. This adds the ability to distinguish failed sign-ins, lockouts, authorisation denials and verified use of a revoked credential. Account-level analysis requires stable authenticated references.

Use existing incident and configuration workflows for route alerts. Review both kinds of findings privately, keep their provenance visible and reserve source credentials for application-reported decisions. Revisit a dedicated rule editor, additional reviewer roles and pricing after the pilot.

## What an installed project can get

| Capability | Available foundation | What we need to add |
| --- | --- | --- |
| Watch sign-in, sensitive admin or API routes | A compatible SDK can report selected 401/403 responses by status, method and path. Balanced capture already treats first-party 429s as immediate failures. Capture rules can delay incident creation until repeated observations share a fingerprint. | A guided preset that checks the effective policy, shows which routes are covered and proposes only the missing configuration. The team chooses the routes. No security SDK required. |
| Recognise an unusual burst | Incidents already have counts, a frequency baseline, spike detection, regression state, grouped delivery and cooldowns. | Explain the observed count, comparison window and coverage in the existing incident. Keep the existing incident lifecycle for this path. |
| See what changed near the burst | Scoped deployments, request patterns, incident bundles and a narrow post-deploy 404 review already exist. | Add a small, read-only explanation to qualifying evidence. Show the closest relevant release and related failures when authorised. A comparison of access failures before and after a release needs additional evidence checks. |
| Know what an application actually decided | The backend knows when a password failed, a tenant boundary was enforced or a token was revoked. Ordinary project tokens can be used by a browser. | A dedicated backend credential, a tiny typed event and a bounded evaluator. A compatible framework adapter or an explicit call at the decision point provides the fact. |
| Tell whether one account or many were affected | Request fingerprints group by route, method and status. Browser identity, optional user hashes and analytics journeys do not establish an authenticated account decision. | With a stable project-scoped account reference, count repeated decisions and distinct affected accounts from the same observation stream. |

### How much is already there?

- **Coverage depends on capture.** Balanced collects selected failures including 429. Minimal defaults to 5xx. Investigative also promotes 401 and 403 by default. A narrowly selected status/path rule is preferable to enabling all requests. Verify SDK support and the effective policy, including stricter local settings, sample/drop rules, limits and competing matchers. A backend behind a gateway only sees the traffic that reaches it. [Capture policy](../packages/shared-types/src/capture-policy.ts) · [SDK contract](../contracts/sdk-interface.md)
- **An incident threshold is a gate.** Only incident-eligible events reach it. The contextual 4xx anomaly function currently returns `null`. A threshold on contextual 403s alone does nothing. First verify promotion for the selected method and route, then evaluate the matching threshold. Once the incident is open, later observations update it. A new-incident rule will not notify on every subsequent burst. [Worker grouping](../apps/worker/src/processor-group.ts) · [Threshold storage](../packages/storage/src/capture-rule-threshold-store.ts) · [Request fingerprints](../packages/event-normalizer/src/fingerprints.ts)
- **The ordinary incident spike calculation is useful context.** Automatic security comparisons use consecutive, disjoint five-minute receipt windows. The following calculation belongs to the existing incident path. DebugBundle compares the current five-minute count with the trailing hourly count divided by twelve, with a minimum baseline of one. The hour includes the current burst. A ratio of at least three with at least twelve hourly observations qualifies. A conditional update sets the first spike marker. This measures concentration within a fingerprint. It cannot establish the fraction of all sign-ins that failed. [Frequency calculation](../packages/storage/src/frequency-counter.ts) · [Spike marker](../packages/storage/src/metadata-grouping.ts)
- **Existing summaries have specific limits.** Eligible projects can group request failure patterns in Improvements. The route evidence store records qualifying successes and 404s only. Its review logic excludes common probe paths and sensitive routes. Borrow the scoped comparison pattern for other statuses. Do not query that store as if it contained authentication history. [Improvement evaluation](../apps/worker/src/improvement-bundle-evaluation.ts) · [Route evidence](../packages/storage/src/request-route-evidence-store.ts) · [Route exclusions](../packages/shared-types/src/request-route-suggestions.ts)

### First customer experience

In the proposed setup, a developer selects production, a backend service and `POST /admin/export`. DebugBundle shows whether 403s currently qualify, which rule would win, whether an incident already exists, where a new incident or regression could go, and what enabling capture may cost. For a quiet route it might propose **five observed 403s in five minutes**. New detector thresholds are pilot examples.

Apply through existing capture and alert controls with explicit confirmation. Check full project scope because path promotion is project-wide. A method constraint on promotion does not imply a method filter on every capture rule. Check for normalised fingerprints shared by several paths. Display any wider effects before saving, including normal bundles, webhooks and GitHub automation. Verify the limiting rule before expanding capture, use version checks and make retries safe. If the requested scope cannot be represented safely, show the limitation and keep the preview read-only. [Rule matchers](../packages/shared-types/src/capture-rule-schemas.ts) · [Rule selection](../packages/shared-types/src/capture-rule-evaluation.ts) · [Alert coverage](../packages/shared-types/src/alert-coverage.ts)

> **8 HTTP 403 responses observed on POST /admin/export in 5 minutes**
>
> Production · Admin API · First observed four minutes after release 2.8.
>
> This route crossed the configured threshold of five. Check whether 2.8 changed the export permission check and whether other admin operations are affected.

Show the source and time basis on each count. Count observed records only. One request may appear at two capture points, and SDK suppression can hide repeats. Prefer one configured backend observation point. Use a time window only if the stored evidence supports it. Keep deployment context optional and avoid inferring causation. Existing notification coverage describes configured channels for new incidents and regressions. Confirm actual sends separately from a configuration preview.

## Which detections are worth building?

Use **three small operations** for the first security pilot. Report a verified fact once, count repeated facts within a window, or count distinct affected references within that window. One additional comparison, relating a burst to a deployment, belongs in the explanation. Package each detector as a named preset with fixed inputs and adjustable limits.

| Pattern | Minimum evidence and mechanism | Recommended treatment |
| --- | --- | --- |
| Repeated 401s on a selected sign-in route, 403s on a privileged route or 429s on a busy API | Qualifying request events, grouped separately by method, route and status. Use the existing threshold or spike condition. | Ordinary incident if explicitly enabled. Check stale sessions, a permission change or a retry loop. Never label the count “failed passwords” or “attackers”. |
| A watched operation loses alert coverage | Re-evaluate the selected route against current capture rules and eligible destinations when configuration changes. Compare with the last known working configuration. | Explain the exact change once, such as a new drop rule or removal of the last destination. A planned pause has its own status. Lack of traffic alone proves nothing about coverage. |
| Many failed sign-ins for one known account | Backend sign-in failure and stable account reference. Example threshold of ten unique observations in five minutes for the same reference. | One finding per episode. Show whether failures are concentrated. Unknown accounts cannot satisfy this rule. |
| Failures spread across accounts | Same event, no additional identity collection. Example of 30 failures across at least 15 known accounts in five minutes for one source. Require a minimum total and a minimum distinct count. | Show affected account count and concentration. Combine related findings into one notification. Check authentication service health and recent changes. Spread alone cannot attribute a common caller. |
| Repeated denied privileged actions | Backend denial with actor reference and finite action code. Group by actor and action. Five denied exports in five minutes is a candidate. | One finding with the permission checked. Show how many other actors also hit that check if available. A widespread failure may warrant a release review. |
| Credential presented after revocation | The verifier recognises an actual revoked credential record. A generic invalid or expired credential cannot qualify. | First occurrence if opted in, then group repeats. Check whether a scheduled job is still using old credentials. |
| Account lockout or confirmed cross-tenant access denial | An existing backend control reports its own lockout or boundary decision. A generic 403 lacks this meaning. | Next low-cost additions. Group by affected reference, allow an immediate alert for a chosen high-impact decision, and fold repeats into the episode. |
| Webhook signature verification failures | The application's verifier reports failures against a configured integration. Group by that integration and count repeats. | Next low-cost addition. Check recent secret rotation and body parsing before escalating. [Stripe verification guidance](https://docs.stripe.com/events/manage-webhook-endpoints#resolve-signature-verification-errors) |
| Administrator role granted, MFA disabled or a sensitive export completed | Explicit successful application audit event for a selected action. | Offer a watchlist or digest. Teams decide which changes deserve immediate notification. A completed change may be routine. |
| Unusually frequent sensitive exports | Count completed exports by scoped actor and export type. Deduplicate retries by the application's stable operation reference. Start with an explicit count and time window. | Show the number of completed exports. Account for scheduled jobs. Claims about records or bytes transferred require a separate, validated measurement. |
| Failed sign-ins followed by a success | Prefer a backend-reported success-after-failures outcome. Otherwise require both event kinds, the same reference, trustworthy source ordering and a bounded interval. | Later enrichment for an existing finding. A legitimate user may simply have corrected their password. [OWASP event vocabulary](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Vocabulary_Cheat_Sheet.html) |
| Refresh-token reuse detected by the issuer | An authoritative issuer already detects reuse in a rotated token family. | Later first-occurrence alert using the issuer's verdict. DebugBundle needs no token material. [OAuth Security BCP section 4.14.2](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14.2) |

**Why the account reference matters.** Compare three synthetic five-minute windows with 30 sign-in failures each. With one known account, the per-account rule fires. With two failures on each of 15 known accounts, only the spread rule fires. With 30 failures missing an account reference, report 30 ungroupable observations and zero supported account-level conclusions. The same three cases look identical in a route-only count. If both thresholds fire in a mixed case, show the largest account's share alongside the total so a single dominant account stays visible.

**Give a developer or their agent a concrete next check.** For a widespread failure, show the affected account count, matching deployment, related authentication-service errors and whether coverage changed. For a single-account burst, show whether the application also reported a lockout or recovery. Let authorised CLI and ordinary MCP readers retrieve the same compact evidence and timestamps. Keep customer identifiers out of that response. Each related item requires its own access check. Omit unsupported relationships and distinguish “no matching evidence” from “evidence unavailable”.

**Keep background noise quiet.** Automatic review requires eight eligible 404s across three distinct probe categories. A separate digest remains an optional experiment. The existing suppression list includes ordinary requests such as favicons and robots files, and bot labels rely on user-agent strings. Neither is evidence of malicious behaviour. Exclude routine requests and known application paths. Require a separate usefulness test before retaining more data. [Request noise classifier](../packages/shared-types/src/request-failure-noise.ts) · [Client classification](../packages/shared-types/src/capture-rule-evaluation-context.ts)

**Raise confidence only when the evidence improves.** With comparable, unsampled attempts and results, later compare the failure share before and after a deployment using a minimum denominator, minimum absolute change and sustained windows. Show both sample sizes. Hide the rate if policy, release scope or coverage changes, data is delayed, or a denominator is missing. Keep geography, device tracking, IP reputation, generic risk scores, automated blocking and claims of account takeover outside this proposal. [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)

## Smallest useful structured integration

Begin with one event, `auth.sign_in_failed`, and two presets for repeated failures and spread across accounts. That single integration demonstrates the difference between HTTP symptoms and application decisions. Add `admin.action_denied` and `auth.revoked_credential_presented` when the pilot can supply those decisions. The first-occurrence rule is a count threshold of one with a quiet period. Keep each preset's event type, grouping key and evidence fixed. Offer thresholds and scope through ordinary configuration. These presets fit in the existing worker.

**One short call at the decision point.** A helper derives a scoped reference locally. When a framework already exposes this decision, an optional adapter can remove the application code change. Use exactly one producer per decision. Never perform a new account lookup on a failed sign-in just to populate telemetry. If a third-party identity provider owns the result, report the actual coverage gap.

| Proposed SDK call, used only after the backend decision | Event | First supported rule |
| --- | --- | --- |
| `debugbundle.security.signInFailed({ accountRef })` | `auth.sign_in_failed` | Repeat and spread |
| `debugbundle.security.accessDenied({ actorRef, action: "data_export" })` | `admin.action_denied` | Repeated denial of the same privileged action |
| `debugbundle.security.credentialRevokedUse({ credentialRef })` | `auth.revoked_credential_presented` | First confirmed presentation after revocation |

A proposed `POST /v1/security/events` batch contains strictly typed items like this sign-in failure.

```json
{
  "schema_version": 1,
  "event_id": "c0bb3744-d8ea-4c12-8d4e-4e32412fa875",
  "occurred_at": "2026-12-10T09:30:00Z",
  "name": "auth.sign_in_failed",
  "account_ref": {
    "key_version": 1,
    "digest": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

### What must be new

1. **Authentication of the reporting source.** Ordinary SDK project tokens are public write-only credentials. A relay also forwards client input. Issue a separate write-only secret for one immutable project origin, service and environment. Use the existing credential primitives, verified administrator issuance, hash-only storage, one-time reveal, rotation and revocation. Multiple replicas can share a logical source. Derive scope from that credential. Refuse all general SDK, member, agent, browser and mobile credentials at this endpoint. A valid source authenticates who reported the event. The application's implementation determines its accuracy. [FR-ING-06](requirements.md) · [Security rules](../rules/security-hardening.md)
2. **A minimal private observation.** Validate event ID, bounded occurrence time, known variant, permitted action and variant-specific reference with a strict schema. Derive `account_ref`, `actor_ref` or `credential_ref` from an internal opaque record ID with HMAC-SHA-256, a customer-held project/environment key, purpose and key version. Scope IDs to the customer's tenant too when IDs are tenant-local. Keep the key separate from the emitter secret. Count distinct references separately for each key version. Count missing references separately. Exclude raw login input, IPs, tokens, emails, request bodies, stacks, headers, arbitrary labels and analytics identities. Apply the same restrictions to storage, logging, errors, jobs, diagnostics, exports and notifications.
3. **A private finding record.** Store the triggering rule snapshot, actual window and time basis, counts, affected scope, evidence quality and one review state. Grant the pilot to verified project owners/admins with live authority. Offer additional reviewer roles only when needed. Define explicit scoped automation access. Exclude legacy broad credentials and restricted agent catalogues. Check current authority and accepted origins before counts, pagination, reads, related links and delivery. Keep general project shares and standard incident exports from disclosing this evidence. [Access token scopes](../contracts/member-token-scopes.md) · [Route guard](../apps/api/src/member-token-route-guard.ts) · [Project consolidation](../contracts/project-service-consolidation.md)

### What to reuse

| Existing component | Narrow extension |
| --- | --- |
| API validation, storage transactions and worker journal | Persist an allowlisted observation, idempotency receipt, usage claim and a job reference in a single Postgres transaction. Reuse pooled database connections and the existing worker. Preserve the ordinary S3 ingestion and installed event contracts. [Admission precedent](../packages/storage/src/analytics-ingestion-admission.ts) · [Worker durability](worker-durability.md) |
| Capture-rule thresholds and grouping | Reuse the locking, deduplication and bounded-window patterns. Current storage checks the associated incident and consumes threshold events. An authenticated observation must be eligible for both repeat and spread without being consumed by the first detector. |
| Alert settings, senders and policy | Reuse delivery transports, recipient checks, pause/off, digest schedules, retries and signing. Existing records and renderers require an incident ID. Use a finding reference and safe summary renderer for this path. Keep it out of ordinary incident totals, bundle creation, lifecycle webhooks and GitHub dispatch. [Alert types](../packages/storage/src/alert-types.ts) · [Transport implementation](../apps/worker/src/worker-alert-transports.ts) · [Notification policy](notification-preferences.md) |
| DebugBundle deployment and incident evidence | Find the closest preceding deployment for the same original project, service and environment using observation time. Link to evidence only after independent authorisation. Render a useful finding even if the deployment or bundle is missing. Keep these links informational. |
| Project setup, alert management and review | Use existing setup, settings and list/detail patterns. Keep collection, detection, and external notifications independently switchable. Start with a preview and a brief reason for every match, suppression or known gap. A standalone security dashboard and separate case workflow can wait for sustained review volume. |

### How the evaluator should behave

- **Bound the work.** Start with indexed, time-bounded counts on the short-lived observation store. Use exact distinct counts up to a hard cap and display a lower bound if exceeded. Share one evaluation per active source/window where possible. Deduplicate by logical source and event ID, including across key rotation of the emitter. An identical retry is acknowledged once logically. A different body for the same ID is rejected. Return indexed partial-batch results only after durable admission.
- **Define the clock.** For live security counts use server receipts in `(T − window, T]`, isolated by origin, source, environment, event kind, rule revision and reference-key version. For repeats include the reference and applicable action. For spread count known distinct references and qualifying events across the source. Store occurrence times separately. Include late or buffered input in the evidence, suppress real-time urgency for stale batches and test clock skew and reordered jobs. Use a revision boundary so edits cannot reinterpret queued history.
- **One episode, one useful notification.** Open at the first qualifying crossing. Update the same finding through the burst. Rearm after a full quiet window, with a fixed quiet interval for immediate events. Keep reviewer disposition independent from rearming. If repeat and spread overlap, preserve both reasons and group delivery within the same destination and authority scope. Allow a new high-impact control decision to alert independently. A large number of accounts must never produce one email per account.
- **Protect delivery.** Atomically record the finding and any notification intent with a stable logical ID. Recheck source, destination, membership, accepted origins, entitlement, pauses and quotas before dispatch. Include only safe aggregate fields and an authenticated link. No retroactive sends on first activation or resume. Rotation preserves accepted work. Disabling a compromised source suppresses its pending sends and labels retained findings. Keep a visible receipt for suppressed, failed or uncertain provider outcomes. External delivery can be at-least-once.
- **Keep the host and ordinary monitoring available.** Cap request bytes, item count, rates, distinct references, queue depth, retries, shutdown work, database scans and sends. Keep reporting off the authentication response path. Ordinary SDK sampling and duplicate suppression can distort security counts. Use a bounded security queue with explicit privacy vetoes and loss counters. Preserve local-only operation. Report known gaps without claiming complete capture. [SDK safety and parity](../rules/sdk-capability-parity.md)
- **Keep pilot costs bounded.** Set independent intake and send caps using existing organisation locking and usage periods. Count unique accepts and eligible logical sends once. Keep ordinary incident capacity available, including during bursts. Start with a capped pilot before public billing changes. Proposed initial limits are 25 items and 32 KiB per batch, 24-hour admission age, five minutes of future skew, seven days of observations and 30 days of redacted summaries. Retain dedupe receipts beyond the entire accepted replay/retry horizon. Protect expiry, exports, deletion, merged origins, downgrades and self-hosted cleanup. [Allowance handling](../packages/storage/src/alert-delivery-admission.ts) · [Tier capabilities](../packages/shared-types/src/tier-capabilities.ts)

## Local redesign and consolidation on 13 December 2026

Following an independent architecture and UX review, the uncommitted local Application Security implementation was redesigned and consolidated onto existing DebugBundle rails before release:

- **Single cohesive forward migration:** Replaced the four uncommitted local migrations (`202612120001`–`0004`) with a single forward migration `202612130001_add_application_security`.
- **Clean two-tier permissions:** Managing server source credentials (`create`, `rotate`, `revoke`, `configure`) stays restricted to verified `owner`/`admin` (interactive browser session for `create`/`rotate`); reading and triaging aggregate findings follow canonical project membership (read: `owner`/`admin`/`member`/`viewer`; triage: `owner`/`admin`/`member`; `viewer` read-only). Frozen OpenAI MCP catalog and public status shares remain untouched.
- **Unified alert-rule routing (zero standalone security email card):** Assigned deterministic severities (`critical`/`high`/`medium`/`low`) and routed `medium`+ findings automatically through existing enabled project `alert_rules` (Email with short + daily digest batching, Slack, Discord, HMAC-signed Webhook) with optional `condition_type: "security_finding"` for `low` probes, cross-rule destination deduplication, clamped monthly allowance timestamps, operational notices, and a 20% (min 5) protective security share sub-cap. Improvement Opportunities remain outside alert delivery.
- **Aligned finding lifecycle & dedicated UI:** Pattern-grouped living findings (`open`, `resolved`, `snoozed` with lazy auto-wake, `expected` with new-reason escalation auto-reopen), dedicated detail route `/projects/:id/security/:findingId`, bulk actions, shared `SnoozeDialog`, single Active/Paused source toggle, and stateless route coverage preview (allowing `.` in paths).
- **Reports, Smart Reports & Smart Improvements:** Immutable numeric `report_security_facts` (12-month retention) automatically populate Reports (`v3`, preserving strict `v1`/`v2`/OpenAI `v1`), Business Smart Reports (respecting `restricted` mode), and deterministic preventative recommendations on Smart Improvements `/plan` (preserving `/bundle`).
- **SDK safety & parity:** Added `referenceKey`/`reference_key` redaction across core and all 10 native SDKs, fixed Swift case-sensitive token regex, added identity-free mode across all 9 server SDKs, added `captureRequest` to Node Next.js wrapper, validated framework hook clients in Django/PHP/WP, and excluded browser/mobile client SDKs from automatic `recordRequestSecurity`.

## Local evidence on 12 December 2026

Uncommitted working trees based on core `78407d1a`. No release, live test or consumer change.

- [x] [Private investigation record](../contracts/security-events.md#private-investigation-record) under FR-SEC-05. One authorised `detail` read returns the evidence kind, unit, first counts and comparison per reason, latest matching totals, rule, review state, delivery, scoped deployment, bounded incident activity, current settings, limitations and next checks. It creates no second artifact. [The SDK integration](../tests/integration/security-sdk.integration.test.ts) exercises the real project-scoped token over loopback, compares CLI and ordinary MCP results with the session result and verifies revocation.
- [x] [Automatic window tests](../tests/integration/request-security.integration.test.ts) exercise concurrent inserts, out-of-order receipts, open lower bounds, quiet defaults, reconfiguration, email through a test transport, short retention and scope pressure. [Worker tests](../tests/apps/worker/request-security.test.ts) cover sampled, dropped, demoted, duplicate and unclocked events. An ordinary built Node client produces a private finding without any security configuration. [Preset tests](../tests/packages/shared-types/request-security.test.ts) cover repeated noise, diversity and comparison evidence.
- [x] [Framework contract](../contracts/security-events.md#framework-decisions) covers identity-free outcomes across all server encoders. Built Node reports a lockout episode over the dedicated channel. Django exercises its real signal, view permission exception handling and synchronous and asynchronous CSRF failure views. PHP exercises a Laravel dispatcher double and the Symfony dispatcher. WordPress exercises hook registration and teardown using the plugin test runtime. Real framework deployments, cross-application deduplication and provider acceptance remain separate checks.

- [x] [Node through the API and worker](../tests/integration/security-sdk.integration.test.ts) on disposable Postgres, Redis and LocalStack. Two instances share one logical backend. An unrelated 403 stays quiet, four eligible exports stay below the threshold, the fifth opens an incident, and a 429 groups immediately. A single replica suppressed rapid identical requests after three. Ten explicit sign-in decisions produced one separate finding.
- [x] [Private receipt tests](../tests/integration/security-events.integration.test.ts) cover rotation, conflicting retries, version isolation, confirmed revocation, privileged denial, concurrent use of the last available allowance, changed settings, expiry, consolidated origins and deletion. The mixed fixture produces one simulated email for 84 failures across 37 accounts, largest share 12/84. A provider retry consumes one usage claim in total.
- [x] [Route previews and decision boundaries](../tests/packages/shared-types/security-events.test.ts), [credential checks](../tests/apps/api/security-routes.test.ts), CLI and ordinary MCP client, and [Project Security](../tests/apps/web/web-security.test.tsx) are implemented locally. The Security tab rechecks watches on read. It does not run a background coverage monitor.
- [x] Server SDKs share a reference test vector. Node has the built-in sender. The other server helpers prepare one-item requests for a trusted application queue. WordPress was checked with the local PHP source mounted. Exact packages and a ZIP with an updated dependency remain release work.
- [x] An incident count on detail uses existing trend data and the exact original service, project and environment. The preceding deployment uses occurrence time. Other environments are excluded. The [migration tests](../tests/integration/storage-migrations.integration.test.ts) exercise a populated workspace and repeatable upgrades. API and worker startup require the ledger and schema checks.
- [x] Source credentials are covered by the shared redactor and the native server and client redactors. Local JVM, Swift host and React Native JS tests exercise accidental inclusion in telemetry. Browser and mobile clients have no private sender.
- [ ] Before enabling a pilot, qualify sustained load and recovery, production-like upgrade and rollback, real provider outcomes, exact installed packages, digest schedules and the full device matrix. Additional destinations and broader detectors remain separate decisions.

**Investigation and regression review on 12 December 2026.** The [self-host update](../deploy/selfhost/README.md#updating-application-security) documents all four migrations, startup checks and rollback. The [upgrade fixture](../tests/integration/storage-usage-migrations.integration.test.ts) preserves legacy findings and the [delivery tests](../tests/integration/security-events.integration.test.ts) preserve security usage after deletion. [Retention tests](../tests/integration/request-security.integration.test.ts) cover cleanup bursts and delayed recovery. All 234 tests in 52 integration files passed with both SDK fixtures enabled. The packaged JavaScript check passed 727 tests and installed Node and browser smoke checks. The review also passed 453 Python tests, 381 Ruby examples and 102 WordPress tests against each of the legacy and updated PHP dependencies. No external email or provider was used.

**Final local checks for FR-SEC-05.** An existing [promotion upgrade test](../tests/integration/offer-publication.integration.test.ts) caught unnecessary security usage repair when the migration ledger was missing. Recovery now verifies both the column and the data. The [usage upgrade test](../tests/integration/storage-usage-migrations.integration.test.ts) verifies repair and a subsequent clean recovery. The unchanged promotion tests and all 234 integration tests passed after the fix.

The final clean `make test` run passed all 150 groups with 7,699 tests passing and five environment-dependent skips. The five passed separately through `make offer-local-time-test` and `make smart-report-pdf-test`. The changed-file gate passed for 39 source files, including four through full changed-line coverage. Core and web type checks, focused lint and formatting, shared types, CLI, MCP and web builds, managed guidance, site tests, static export and HTTP checks passed. Vite still warns about large chunks. Hosted qualification, real provider outcomes, exact distribution builds and device checks remain separate.

**Automatic monitoring and framework verification before the investigation extension.** The clean `make test` run on 12 December 2026 passed all 150 groups with 7,654 tests passing and five skipped. The merged coverage gate passed on 33 changed source files. Four files qualified on changed-line coverage. Overall line coverage was 89.31%. The focused core and dashboard run passed 216 tests. The disposable Postgres, Redis and LocalStack run passed 38 tests, including built Node, delayed and duplicate requests, a configuration fence, an ordinary SDK without a security option, source separation and a simulated email provider. API and web type checks, focused lint and formatting, candidate builds, 52 documentation checks, OpenClaw and privacy fixtures passed. The isolated site passed 138 checks, static export of 154 pages and type checking. Vite still warns about large chunks in the dashboard build.

Server SDK checks passed across Node and browser (720 tests and local package smoke), Python (452), PHP (225), WordPress paired with the local PHP source (101), Rust, Java, Ruby, .NET and Go. The JavaScript suite using the local shared privacy code passed 74 focused checks. No independent distribution was published and these counts do not certify mobile devices or live providers.

**Pre-ship review.** Admission, duplicate receipts, privacy filtering and incident classification precede the request hook. It runs in the durable worker transaction and uses a separate bounded observation table and secretless sources. Framework reports share the restricted decision channel and cannot supply references. Both paths reuse review, delivery and cleanup. The scope quota, time windows and provenance are described in the [contract](../contracts/security-events.md). The guarded upgrade is additive. Empty-schema bootstrap cannot upgrade an installation. Self-host and hosted rollout order still require forward migrations before worker or API promotion. Retain the schema during rollback.

**Original private-path verification before automatic detection.** Core and web type checks, lint, focused formatting and the CLI, MCP and web candidate build passed. Vite warned about the web bundle size. The final focused run covered 199 cases. The disposable integration run covered 32 cases, including the built Node package, migration and alert coverage checks. A separate 52-test run put all ten new security modules above the 80% threshold for statements, functions and lines. SDK documentation, the OpenClaw manifest, the 12 companion privacy fixtures and regenerated public API references were checked.

After fixes to startup tests, generated references and a dated retention fixture, all 149 groups of `make test` ran successfully (7,627 passing, five skipped). The merged coverage gate exposed an untested continuous worker budget. Added a [worker fairness case](../tests/apps/worker/worker-fairness.test.ts) and reran its full group (67 passing). The repository coverage functions merged the refreshed group with the other 148 reports. The changed-file gate passed for 27 source files, with 89.29% line coverage overall. The build reported a web chunk-size warning. No browser, hosted, device or live provider acceptance is implied.

To reproduce the local path, run `make -C sdks/debugbundle-js check` first. Use the repository's isolated Docker integration target with `SECURITY_NODE_MODULE` set to the built package. The default core-only checkout skips the SDK bridge when the companion is missing.

```sh
make test-integration SECURITY_NODE_MODULE=/workspace/sdks/debugbundle-js/packages/sdk-node/dist/index.js \
  INTEGRATION_TEST_FILES='tests/integration/storage-migrations.integration.test.ts tests/integration/storage-usage-migrations.integration.test.ts tests/integration/security-events.integration.test.ts tests/integration/request-security.integration.test.ts tests/integration/security-sdk.integration.test.ts'
```

## Execution checklist

Work in order through the pilot. For each completed item, append the date, source revision, environment and a link to the test or release evidence beside the checkbox. Record any remaining limitation. Start the next session at the first open dependency. Track optional additions individually so they do not hold up the initial pilot.

### Automatic coverage and optional instrumentation

- [x] On 12 December 2026 in local Docker, core `78407d1a` plus the working tree, [verify automatic request findings without a source secret](../tests/integration/security-sdk.integration.test.ts), verify their [independent lifecycle](../tests/integration/request-security.integration.test.ts) and check [Project Security controls](../tests/apps/web/web-security.test.tsx).
- [x] On the same build, [verify independent framework counts](../tests/integration/security-events.integration.test.ts) and [SDK support](../contracts/security-events.md#framework-decisions). The only built-in private sender is Node. The other server encoders expect an application-owned queue.
- [ ] Before enabling a hosted pilot, validate automatic scope limits, alert usefulness and the effect on ordinary processing with representative volume. Retain the independent distribution and rollback gates below.

### 1. Prove the existing request path

- [ ] Run the focused Docker suites below. In a disposable local project with a real installed backend SDK and fake destinations, record the effective preset, local overrides, winning capture rules, current incident state and downstream subscriptions.
- [ ] Under balanced defaults, verify a 429 and the absence of an automatic 403 incident. Select a 403 for one method and path, set a five-in-five-minute fingerprint threshold and replay four distinct eligible observations, then a fifth. Check an unrelated path, demotion, sampling and a conflicting rule. Account for SDK suppression in the fixture.
- [ ] Check the incident, count, bundle, notification and automation intents on crossing. Exercise further traffic, spike eligibility, resolution, recurrence and a matching deployment. Confirm a repeat while open cannot generate a second new-incident notification.
- [x] On 12 December 2026 in local Docker, core `78407d1a` plus the working tree, [verify preview and limits](../tests/apps/web/web-security.test.tsx) with [policy precedence](../tests/packages/shared-types/security-events.test.ts). Build a shared read-only preview using the existing capture policy, rule evaluator and alert coverage reader. Show scope, precedence, current coverage, unknowns, potential costs and side effects before applying changes. Include 401, 403 and 429 presets. Reuse existing configuration controls and require a fresh preview if settings change.
- [x] Save the intended watch scope on explicit request. Recheck it after relevant configuration changes. Demonstrate a lost destination, a planned pause, a new drop rule and recovery without repeated warnings. See [comparison tests](../tests/packages/shared-types/security-events.test.ts) and [local evidence](#local-evidence-on-12-december-2026) on core `78407d1a` plus the 12 December working tree. Current checks run on reads only.

**Exit when** a developer can configure one route, see why it will or will not alert, and inspect a real match without enabling all-request capture. This increment is useful on its own.

### 2. Add one authenticated backend event

- [x] Map requirements and acceptance cases, inventory all SDKs, and define the versioned schema, source permissions, reference derivation vectors, delivery acknowledgements and rejection codes. Add failing fixtures for invalid sources, excess fields, missing references, duplicate IDs and conflicting retries. See [contract](../contracts/security-events.md) and [local evidence](#local-evidence-on-12-december-2026) on core `78407d1a` plus the 12 December working tree.
- [ ] Build the source lifecycle and restricted HTTP admission described above. Include migration, readiness, usage caps, cleanup, export, deletion and merge handling in the same increment. Prove admission recovery across a worker restart.
- [x] On the 12 December local build above, [verify repeat, spread and largest-account counts](../tests/packages/shared-types/security-events.test.ts), [separate first matches and quiet-mode review](../tests/integration/security-events.integration.test.ts) and [legacy evidence and recovery](../tests/integration/request-security.integration.test.ts). For the mixed episode the worker first observed repeat at 25 reports and spread at 50. Its latest window reached 84.

| Synthetic input in one five-minute receipt window | Expected result using the example thresholds |
| --- | --- |
| Nine failures for one account, then a tenth | Quiet through nine, one repeat finding at ten |
| 30 failures for one account | Repeat only, largest account share 100% |
| Two failures each for 15 accounts | Spread only, largest account share 2/30 |
| 12 failures for one account and two each for 36 others | Both reasons, 84 observations across 37 accounts, largest share 12/84 |
| 30 failures without references | 30 ungroupable observations, no account-level finding |
| Identical retries, reverse processing order, a full quiet window, then a new qualifying burst | Counts survive replay. Only the fresh episode becomes eligible again. |

**Exit when** a real server decision produces the expected private finding, and retries, delayed work and missing identities cannot manufacture another one.

### 3. Make the notification useful

- [ ] Provide the Node helper and a documented HTTP example. Verify a real application decision through the installed package in an isolated test source. Record acceptance, matching and destination checks separately for the exact service and environment.
- [x] On the 12 December local build above, [verify investigation and review in Project Security](../tests/apps/web/web-security.test.tsx) and [CLI and ordinary MCP parity](../tests/apps/cli/security-commands.test.ts). Setup, preview, listing, review and delivery state reuse the project security service. Only an interactive administrator can create or rotate source credentials.
- [x] [Project navigation and email settings](../tests/apps/web/web-security-navigation.test.tsx) separate Security from Alerts, link the Overview count and preserve prior email links. [Simulator coverage](../tests/infrastructure/dev-mock-security.test.ts) includes investigations, route watches and source management. Monitoring edits preserve the email recipient.
- [ ] Enable one eligible email destination in a controlled pilot. Exercise grouping, daily delivery, pauses, entitlement loss, revocation, provider failure, retries and prospective activation. Keep quiet-mode findings out of the outgoing backlog. Check the authorised link after access is removed.
- [ ] Add privileged-action denial and revoked-credential presentation where the backend can establish those outcomes. Test a stale integration, ordinary invalid credential, individual permission denial and widespread permission regression.

**Exit when** the mixed 84-event fixture produces one grouped notification per eligible destination within the grouping window. Retain both detector reasons. A representative message could read as follows.

> **84 failed sign-ins reported across 37 accounts in five minutes**
>
> Production · Authentication API · 12 failures involved the same account.
>
> The first observed failure followed release 2.8 by four minutes. Authentication service errors also increased. Check the release's authentication changes and whether legitimate users are affected.

Include those last two observations only when supported by scoped timestamps and a valid comparison. Verify that an authorised human and agent can retrieve the same facts, and that absent context still leaves a useful alert.

### 4. Extend coverage and qualify distribution

- [ ] Complete the SDK matrix below. Check each framework's authoritative hooks and prevent duplicate emission when manual instrumentation is also present. Qualify actual installed artefacts, including the WordPress ZIP, and publish an explicit support matrix with the release.
- [ ] Qualify entitled Slack, Discord and signed webhook destinations independently. Check signing, safe egress, rendering, delivery retries and provider receipts per channel.
- [ ] Run the acceptance, load and recovery checks below, including self-hosted upgrade and rollback. Record pilot completion, noise, actionability and cost. Decide which presets and limits are ready for wider opt-in use.
- [ ] Prepare the release record with migration order, compatible rollback versions, eligible distributions and scope of support. For an authorised rollout, enable readers and workers first, then collection and quiet evaluation, then notifications. Verify each step before widening availability. Stop expansion on data leakage, unrecoverable loss or impact beyond the agreed incident-processing budget.

**Exit when** each advertised combination has evidence and the team can pause delivery, stop intake and recover acknowledged work independently.

### 5. Evaluate additional detectors individually

For each candidate, record **ship**, **revise** or **defer**, the input it requires and a pilot example where it changed the investigation. Evaluate the simplest candidates first.

- [ ] Evaluate the implemented three-report lockout window against real lockout transitions. Explore verified cross-tenant denials, webhook signature failures and issuer-confirmed refresh-token reuse.
- [ ] Evaluate change notifications for administrator grants and MFA disablement, then completed-export counts. Verify benign maintenance and scheduled exports stay manageable.
- [ ] Evaluate success after failures with reliable ordering. Compare deployment windows only with comparable attempts and outcomes. Include a negative fixture where missing denominators suppress the rate.
- [ ] Evaluate a quiet probe-traffic digest only on existing eligible evidence. Measure how often it helps a person act before expanding collection.

### Verification and release requirements

Run the existing baseline from the repository root. Add the new owning test suites as each capability lands.

```sh
make test-focused TEST_FILES="tests/packages/shared-types/capture-policy.test.ts tests/packages/shared-types/capture-rules.test.ts tests/apps/api/api-ingestion-capture-policy.test.ts tests/apps/worker/capture-rule-threshold-grouping.test.ts tests/apps/worker/request-anomaly.test.ts tests/packages/storage/frequency-counter-retention.test.ts"
```

Use `make ci` and the relevant `make test-integration`, `make test-mixed-version-api`, `make selfhost-smoke` and `make sdk-documentation-check` targets for implemented changes. Use real Postgres for concurrency and migration evidence. Record local, packaged, hosted and provider outcomes separately. [Make targets](../Makefile)

**Implementation boundaries.** Place shared validation, preview and evaluation in `packages/`. Keep API, worker, CLI, ordinary MCP and dashboard as adapters with equivalent permissions and results. Require explicit verification for secret issuance. Keep read-only previews free of side effects, and audit changes through DebugBundle's existing internal audit surface. Use the existing design tokens, forms, pending feedback, paginated tables and detail patterns. Cover keyboard access, mobile layouts, loading, empty, forbidden, incomplete and failure states. Obtain design approval before UI implementation. [Design discipline](../rules/design-discipline.md) · [Project alerts](../apps/web/src/pages/project-alerts-page.tsx)

**SDK scope.** Inventory all maintained surfaces before implementation. HTTP and Node form the proposed pilot. Qualify Python, PHP, Java, Go, Ruby, .NET, Rust and the packaged WordPress server integration against common privacy, identity, retry and host-safety fixtures. Exercise Browser, Android, Swift, React Native with both bridges, WordPress browser assets and all public relays for absence of emitter secrets and rejection of forged signals. Record existing, installed and newly qualified behaviour per framework and distribution. [SDK inventory](../sdks.json) · [Testing strategy](../rules/sdk-testing-strategy.md)

**Production safety.** New persistent state requires additive forward migrations with ledger/checksum checks, an empty-schema bootstrap definition, a populated upgrade test, merge inventory and API/worker readiness enforcement. Deploy migrations and compatible readers and workers before enabling intake and sends. Prevent older workers claiming unsupported jobs. Rehearse intake and delivery stops, draining accepted work, rollback and recovery. Update requirements, acceptance, contracts, architecture, OpenAPI, CLI and MCP docs with implemented behaviour. Treat hosted deployment, package publication and consumer adoption as separate decisions. [Release governance](../rules/release-governance.md)

## Acceptance and product decision

| Check | Evidence needed before expansion |
| --- | --- |
| Existing installations | No implicit capture change. Test balanced, minimal, investigative, explicit paths, competing rules, missing SDK support, duplicate SDK observations, partial coverage and an already-open incident. Verify a contextual-only denial stays contextual. |
| Detection quality | Replay benign password mistakes, session expiry, a widespread permission regression, rate limiting, a stale credential, distributed failure counts and recovery. Cover threshold boundaries, missing identities, key rotation, concurrent replicas, retries, out-of-order work, edits and overlapping findings. Assert exactly what the alert says and which messages stay quiet. |
| Privacy and reliability | Check tenant boundaries, credential revocation, project merges, restricted clients, redaction in every sink, quota races, provider timeouts, worker restarts and cleanup. An acknowledged event must be processed or visibly recoverable. Any unauthorised disclosure or silent loss blocks expansion. |
| Installation value | Track completion across all setup starts, time to first verified app observation and correct match, plus which integrations required custom work. Suggested median target is under ten minutes for a supported backend. Staging verification covers staging only. |
| Noise and actionability | Compare ordinary incident alerts with the proposed explanations and findings in quiet mode. Record unique episodes, notifications avoided, duplicate messages, reviewed fraction, actionable versus expected or inconclusive outcomes, and the next step the reviewer took. Ask whether the new evidence changed the investigation. |
| Cost and latency | Measure per-source and tenant load, hottest grouping keys, retention cleanup, SDK overhead, backlog recovery and cost per 10,000 observations. Pilot targets are p95 under 60 seconds from qualifying receipt to immediate provider acknowledgement and at most 5% regression in ordinary incident p95 latency under supported load. |

Map the first two steps to FR-EVT-06/08b/08c/08d, FR-GRP-03/04 and FR-ALT-02/03, with AC-EVT-08c/08d, AC-GRP-04 and AC-ALT-PREVIEW/ENV. Add dedicated security requirements and failing acceptance fixtures before building the typed path. Carry forward FR-PROC-07, NFR-SEC-03, AC-SDK-ACK-RETRY, AC-PRIV-02/07/08 and AC-MCP-01/02. [Requirements](requirements.md) · [Acceptance](acceptance.md)

**Decision to expand.** Keep a preset when it produces a verifiable observation and a useful next action at acceptable notification volume. If the team gets the same answer from an existing incident, improve that incident. The strongest case for structured security events is the information only the application can supply, particularly which control fired and whether the effect is concentrated or widespread.
