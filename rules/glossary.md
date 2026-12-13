# DebugBundle Glossary

This glossary defines durable product terms used across requirements, contracts, interfaces,
and implementation documentation. Source-of-truth requirements and contracts remain
authoritative when a term's behavior is specified in more detail.

## Distribution Terms

### Trusted Publisher

A registry-side mapping from a repository and workflow identity, optionally bound
to an environment, to permission to publish a particular package. OIDC exchanges
that identity for a short-lived publishing credential. A configured CI workflow
alone does not establish the registry mapping or prove an actual exchange.

## Project and Service Terms

### Weekly improvement plan

A bounded server-owned next step linked to retained evidence, with an action class,
priority reason, inspection and verification condition. A noise review can suggest
which existing configuration workflow to inspect; it does not establish harmlessness,
apply a rule or prove a fix. A plan read adds these checks while the saved bundle export stays compatible.

### Project

The system investigated together and its shared access/settings boundary. Its
applications and processes are services; they do not require a Product/Group
layer or a Business plan merely to share a project.

### Logical Service Definition

A stable application/process identity (`service_definition_id`) with repository
context and observed environments. It is distinct from the existing
environment-specific `service_id`, whose meaning remains unchanged.

### Origin Namespace

The original physical project identity retained for evidence, jobs, deliveries,
privacy identities, credentials, immutable object paths and historical scope.
Consolidation changes logical ownership without rewriting that history.

### Canonical Project and Retained View

The canonical project owns the combined service catalogue and current access.
An old project ID remains a retained view over its original origin closure;
access uses current canonical membership, and old credentials never widen.
Project-wide writes through that old ID return a canonical-scope conflict.

### Checked Consolidation

Owner-authorised preview and atomic apply using an exact plan digest and stable
idempotency key. Access/settings conflicts are explicit. A committed server
operation does not imply repository adoption or deployed-runtime acceptance.

### Adoption Manifest

A credential-free, immutable merge-receipt snapshot of service/repository/input
metadata. It guides separately authorised repository edits and identifies the
remaining repository and deployed-runtime gates.

## Agent Connection Terms

### Agent-Aware Setup

The CLI setup flow that records a repository's selected agents, manages only its owned native
instruction and skill-discovery artifacts, and preserves user-authored content. The generated
`.agents/skills/debugbundle/` skill is canonical; agent-specific links or bounded copies point
back to that source rather than becoming independently maintained skills.

### Codex Developer Plugin

The repository-distributed `debugbundle-codex` package combines the local stdio MCP server and a workflow skill for Codex. It supports existing local evidence and authorized member operations. It is separate from the hosted read-only OpenAI plugin and its directory approval.

### Optional OpenClaw Tool

A tool disabled by default until an operator explicitly allows it. DebugBundle also requires native per-call approval for optional tools, with denial on timeout. Allowlisting makes the capability available; it does not grant persistent approval to execute it. New capabilities default to optional until reviewed.

### ClawHub Security Acceptance

Completed clean overall and final ClawScan review outcomes for the exact expected skill and plugin versions, plus unblocked skill moderation. ClawScan is ClawHub's current artifact security audit. The provider's VirusTotal retirement is recorded explicitly rather than represented as an antivirus pass; any returned adverse historical result still fails closed. Publication receipts, artifact integrity and search visibility are separate evidence. Scanner warnings adjudicated benign by the platform remain recorded.

### Local Authentication Profile

The opt-in MCP `--local-auth` mode obtains member credentials from the server environment or saved CLI login instead of tool arguments. It preserves the remaining tool validation and domain behavior; the default stdio contract remains unchanged.

### Project-Scoped Agent Credential

An expiring `dbundle_agent_` credential hashed at rest and bound to one project with the
`incident:read-minimized` scope. Its restricted CLI/MCP profile exposes five fixed evidence reads
and cannot regenerate artifacts or perform management actions. Issuance is disabled by default
until the migration and all serving API replicas support the credential.

## Sensitive-Data Protection Terms

### `telemetry-privacy-v1`

The versioned mandatory protection policy applied to supported telemetry fields before upgraded
SDK-owned buffering or transport, again before server persistence, and before protected evidence
egress. It covers the defined sensitive keys and high-confidence credential patterns with bounded
processing. It is not a universal detector for arbitrary confidential prose, and applying it does
not erase historical stored objects or past external deliveries.

### Privacy-Projected Artifact

An incident bundle or reproduction response that the server has bounded and re-scrubbed at read
time under `telemetry-privacy-v1`. Certified responses carry the matching response header so
consumers such as `debugbundle/action@v2` can reject legacy or unknown server output before writing
an artifact.

### Exact-Key Redaction

Optional additive SDK configuration (`redactExactFields` / language-idiomatic equivalent) that
redacts matching field names, query parameters, and text assignments by exact ASCII
case-insensitive key equality with punctuation significant (for example masking `tag` and `TAG`
without masking `tag_name`, `tagName`, or `tag-name`). It never weakens mandatory credential
protection and shares the bounded 128-key / 64-character custom limit with broad `redactFields`.

## Bundle Evidence Terms

### Structured Exception Evidence

An optional, bounded graph of an error and its safely available causes, related
errors and stack frames. Trace origin and parsing status distinguish throw-site,
native, capture-time and unavailable evidence. It supplements the retained outer
error without changing incident fingerprints or promising locals or symbolication.

### Typed Diagnostic Context

A closed context-only event carrying a passive resource observation or an explicit
recovery observation. It can enrich a retained failure within the specified scope
and event-time window; it cannot create, reopen, resolve or notify an incident.

### Evidence Reference and Scope

Fresh opaque failure and page/operation references used to associate typed evidence
within one project, service and environment. Page scope also requires a matching
session; operation scope requires matching trace identity when present. References
are not user or resource identifiers and are stored as project-separated hashes.

### Observed Recovery

An explicit `recovery_observed` application outcome for a scoped failure and attempt.
An HTTP success, completed attempt or missing outcome does not prove it. Retained
contradictory outcomes remain conflicting rather than being silently overwritten.

### Evidence Provenance

The primary failure identity, retained input count and capture-time range, and
source/time/availability of bounded observations in a bundle. Artifact generation
time does not renew old measurements; retained inputs do not establish total impact.

### Revocable Operation Scope

An SDK-local execution lease for a request, command or job. Completion revokes
execution metadata and automatic evidence association, including copied async
contexts, without changing the application's result or native error propagation.

### Recovery Observation

An explicitly reported attempt or outcome associated with a failure. HTTP completion
alone does not prove that the original application operation recovered.

### Passive Resource Observation

Bounded browser timing, status or CSP metadata observed without making a diagnostic
request. Missing or ambiguous values remain unknown; a report-only CSP violation is
not a block and a coincident violation does not establish causation.

### Complete-Path Capability Proof

Verified support shared by every parser, relay, native bridge and receiver on a
delivery path. A versioned capability descriptor is intersected across that path;
missing or unknown support keeps new evidence disabled. Capability is not consent,
capture-policy permission or release qualification.

These terms follow the [bundle evidence specification](../spec/bundle-evidence-quality.md).

## Browser Resource Incident Terms

### Browser Resource Incident

A browser resource-load failure grouped by concrete resource host, path and element type within the existing project, service and environment boundaries. Affected page routes remain evidence rather than grouping keys. Other exception fingerprints remain unchanged.

### Browser Resource Burst

A privacy-safe, ten-second capture-time grouping for eligible resource notifications from one
project, service, environment, browser session, page and resource host with the same interruption
class. It coalesces delivery without merging the separate per-resource incidents or changing their
fingerprints.

### Alert Email Digest

A bounded project-and-recipient email delivery that retains distinct eligible incident items
during a configured one-to-300-second window (ten seconds by default). The first queued item sets
the deadline; later items do not extend it.

### Correlated Recovery Failure

A retained failed refresh, retry, renewal or signed-URL request within 30 seconds of a sampled
browser resource failure, linked by the same session or trace. It can make bundle guidance more
actionable but does not prove the cause of the original resource failure.

### Optional Tracker Candidate

A recognized analytics, advertising or tag-manager script eligible for an operator-reviewed resource noise suggestion. Recognition neither proves the dependency is optional for that application nor automatically lowers severity or suppresses capture. Authentication and application assets are excluded from these suggestions.

### Threshold Capture Rule

A project capture rule (`action: "threshold"`) that holds matching incident signals inside a
transactional rolling window (`threshold_count` occurrences within `threshold_window_seconds`,
grouped by `resource` or `fingerprint`) before opening or reopening an incident. Below threshold,
events persist as `threshold_pending` without alert, webhook, or GitHub dispatch; once the
threshold is crossed, prior-window occurrences and normalized routes backfill into the opened
incident. Higher-specificity `action: "allow"` carve-outs bypass broader threshold or demote rules.

## Hosted Health-Check Terms

### Monitor-Internal Check Error

An unverified execution caused by DebugBundle's own health-check monitor. It remains in raw
diagnostic results but does not change the last known customer status, incident thresholds, or
customer uptime. Operators receive a bounded signal; a confirmed endpoint failure remains a
separate result and is still counted.

For a scheduled DNS, connection or timeout failure, a worker with network verification enabled records `monitor_network_unverified` when both independent HTTPS references also fail at the network level.

### Monitored Project

A project with at least one enabled hosted health check. The organization-wide
monitored-project allowance is separate from unlimited project creation and from
the number of saved checks allowed in each project.

### Active Health-Check Allowance

The organization-wide bound on scheduled health-check execution, applied together
with the per-project saved-check and monitored-project caps. Existing excess
checks remain saved and visible but pause execution; checks already paused by
the per-project cap do not consume organization execution slots.

### Effective Health-Check Interval

The greater of a check's saved interval and the current plan's minimum interval.
Existing checks use this interval for reads and execution without rewriting their
saved configuration. New create/update requests must meet the current floor.

## Worker Durability Terms

### Worker Job Journal

The Postgres-owned record of adopted worker jobs, downstream intents, retries and completion receipts. Ownership begins at worker adoption; API ingestion still writes S3 and Redis separately.

### Staged Worker Activation

Starting a candidate worker with dependency readiness enabled and processing paused until the deployment commits promotion and creates its activation marker. A previous Redis-only worker cannot consume jobs already owned by the journal.

### Redis Append-Only Persistence

A Redis append-only file (AOF) records write commands for restart recovery. The hosted recovery policy uses `appendfsync always`, flushing writes to disk before acknowledgement, and retains the exact existing data volume. It protects waiting ingress before Postgres adoption but does not replace host/disk backup and restore.

## Worker Resource Terms

### Retained Heap

JavaScript objects still reachable after garbage collection. The idle-poll memory
gate measures this separately from temporary allocations and whole-process RSS.

### RSS (Resident Set Size)

Memory pages currently resident for a process, including JavaScript heap, native
allocations, code, and stacks. RSS can fluctuate without a JavaScript object leak.

### Frequency Snapshot-Throttling Cache

A bounded worker-local map that reduces repeated incident-frequency snapshot
writes. It is not authoritative counter storage; eviction permits an extra
timestamp-guarded write without deleting Redis or Postgres data.

## SDK Reliability Terms

### Ingestion Acknowledgement

The indexed `accepted`, `rejected`, and `errors` result returned for a connected
event batch. SDKs use it to remove accepted or terminally rejected events,
retain only retryable rejections, and avoid reporting delivery health when no
event was accepted.

### SDK Compatibility Adapter

A narrow, authenticated ingestion normalization path for an exact previously
published SDK event shape. It protects installed projects during a documented
upgrade window without relaxing the canonical schema for new SDK versions.

### `beforeSend`

An optional synchronous, application-local SDK hook that receives a fully
built and redacted event immediately before local capture-policy evaluation.
Returning the event keeps it, returning the language-equivalent null drops it,
and hook failure or invalid output preserves the original event without
throwing into host code.

## Analytics Terms

### AnalyticsBundle

A deterministic, versioned analytics artifact for one bounded analysis question, such as
funnel dropoff, route health, journey friction, incident impact, deploy comparison, feature
usage, or conversion path analysis. An AnalyticsBundle is generated on demand or from an
analytics opportunity; it is not created for every visit or session.

### Analytics Event

An opt-in browser product-usage envelope with `event_type: "analytics_event"`. Analytics
events use independent consent, privacy, sampling, allowance, transport, processing, and
retention paths from debug events and never create incidents directly.

### Analytics Opportunity

A project-scoped, deterministic finding produced from aggregate or correlation-backed
evidence after a supported threshold is crossed. Opportunities have stable fingerprints and
an explicit open, snoozed, resolved, or recurring lifecycle; a listed opportunity does not
imply that an AnalyticsBundle has already been generated.

### Rollup

A precomputed aggregate row for a bounded time bucket and safe dimensions. Rollups support
metrics such as sessions, page views, routes, transitions, actions, funnels, conversions,
devices, referrers, and approved custom dimensions without retaining a long-term raw event
search index.

### Retained Journey Sample

A short-lived, privacy-safe structured timeline selected from an analytics session. It may
contain normalized routes, semantic actions, funnel steps, conversion or friction markers,
timing, and correlation-safe incident references, but never video, screenshots, raw DOM,
form values, or raw user text.

### Saved Funnel

A reusable project configuration containing a stable funnel key and an ordered set of two to
twenty unique semantic step keys. Saved funnels are configuration, not per-visit artifacts,
and their active count is bounded independently from monthly analytics usage allowances.

### Controlled Custom Dimension

A customer-defined, explicitly approved, low-cardinality analytics key/value used for
aggregate segmentation. Keys and values are schema-bounded, sensitive or high-cardinality
data is rejected, and the number of approved keys is capped by tier.

### Strict Privacy Mode

The default analytics identity mode. It keeps analytics session-scoped and omits durable
returning-visitor and user identity hashes; server settings may force this mode even when a
client requests a less restrictive mode.

### Public analytics flow

A project-owned ordered definition of two to eight named steps and their exact allowed origins. Capture records bounded anonymous runs; reports expose aggregate reached, drop-off and explicitly unlinked observations.

### Flow handoff

A short-lived, single-use opaque capability that carries a flow run between configured origins. The destination exchanges it for its own context and removes it from the URL; it is not a customer identity or a project token.

## Dashboard patch terms

### 30-day uptime

The check-based percentage of successful verified endpoint checks over all verified
checks in the displayed 30 UTC-day window. Unknown/unmonitored periods are excluded;
project and workspace aggregates are weighted by check counts. Current status and
explicit daily summaries are separate measurements.

### Local mock preview

The opt-in loopback-only development dashboard populated with synthetic records and
in-memory simulated actions. It sends no provider deliveries or real billing changes,
disables frontend telemetry, and resets simulated state when the web container restarts.

### Cleared failed delivery

A failed GitHub delivery whose ID is hidden for the current user and project in that
browser. Server history is retained; Show cleared permits inspection and retry, and
new failure IDs remain visible.

**Public status page:** An opt-in, owner-controlled availability projection anchored to one project, with explicit same-owner/account project and check selections. It publishes names and bounded availability aggregates, never check diagnostics.

## Application security terms

- **Security source** groups evidence for one original project, service and environment. An automatic source has no secret and counts eligible reported requests. A server source authenticates a backend integration with a dedicated write-only secret shared by replicas.
- **Framework decision** is a server report of a completed, allowlisted authentication or authorisation outcome without an identity. It cannot establish how many distinct people were affected.
- **Security finding** means a private, pattern-grouped summary (`open`, `resolved`, `snoozed`, `expected`) of qualifying server request observations or backend decisions from one source. It uses receipt time, deterministic severity (`low`, `medium`, `high`, `critical`), unified project alert routing and separate delivery state. Its private investigation records the first qualifying window for each reason separately from the latest matching counts and current coverage. A finding alone cannot establish malicious intent.
- **Sensitive route watch** means a saved comparison of capture policy, winning rule and configured incident destinations for a method, path, status, service and environment. Its coverage is rechecked on read.

## Notification delivery terms

- **Notification coverage.** A read-only preview of eligible channels for a new or regressed incident at a selected service, environment and severity. Provider delivery is recorded separately.

- **Personal notification preferences:** A user's delivery choices for their own email, independently of the alert rule creator.
- **Shared notification preferences:** Account/project delivery choices affecting configured team destinations; changes require owner or project admin authority.
- **Notification pause:** A temporary or indefinite delivery override that preserves saved channel modes and incident monitoring. Resuming never replays suppressed history.
- **Daily incident digest:** A local-time email of newly opened/reopened, still-unresolved matched incidents. It is separate from short burst batching and weekly project digests; health outages bypass daily mode.
- **Weekly project digest:** A scheduled email or Slack summary of a project's incidents and failure/improvement bundle activity. It is separate from the saved, broader Reports feature. Existing `weekly-report` API, CLI and MCP identifiers remain compatible.
- **Daily allowance admission:** One project/window's accepted daily delivery, recorded without recipients or telemetry. Its usage survives retries, rescheduling and queue/incident cleanup; moving already-admitted items does not consume another allowance.

## Billing operation terms

- **Atomic monthly admission.** An enabled meter checks and reserves remaining monthly units in the same transaction so concurrent writers share the allowance.

- **Checkout reservation:** One organisation's durable first-purchase attempt, binding its provider idempotency key and exact request. An old or uncertain attempt remains reserved until authoritative provider state permits completion or replacement.
- **Subscription operation:** A durable, fenced owner request to change the existing subscription's plan or capacity. Prepared commands and provider keys survive retries; elapsed time alone never authorises another charge.
- **Pending payment:** An invoice still awaiting payment or authentication. Upgrade/capacity entitlements remain at their previous values until the provider applies the paid change.
- **First-purchase unlock:** Seven complete 24-hour days from the authoritative no-card trial start. Processed organisation-scoped paid-invoice history exempts previously paid accounts; account age is not evidence of legitimacy.

### Trace correlation

Joining frontend and backend evidence by trace ID within the same project and
environment. A trace can cross services; its reuse cannot combine projects or
environments. Mixed retained local source evidence is refused until an explicit
rebuild from preserved event files.

## Business, referrals and reports

- **Access token:** A user-bound credential for CLI, API and ordinary MCP access,
  formerly called a member token. Current user permissions and any saved token
  policy limit its authority. Existing `dbundle_mem_`, `member_token` identifiers,
  API/CLI/MCP names and environment/configuration keys remain compatible.
  OAuth access tokens, Project tokens and Agent Read tokens are separate types.

- **Reports:** The reporting feature available on all paid hosted plans. Solo and
  Team include factual reports; Business adds Smart Reports with AI analysis.
- **Smart Reports:** Business reports with optional AI analysis and safe factual
  fallback. Use this name for the AI product, not the all-plan reporting category.
  Self-hosted AI requires explicit operator configuration. Existing `smart_reports`
  capability fields and `/docs/smart-reports/` URLs remain compatible identifiers.

- **Report model diagnostic:** An allowlisted operator code for a model rejection
  or uncertain outcome, stored separately from the immutable AI receipt hash.
  Missing historical codes mean unknown; raw provider text is not a diagnostic.
- **Observed filter choices:** Bounded distinct values present in an authorised
  analytics project/window and service/environment scope. Truncation, privacy
  omission and unavailable data do not establish a complete inventory.

- **Organisation grant:** A fixed Owner/Admin/Member relationship. A Business grant may explicitly include current and future projects; suspension denies access from every grant.
- **Project Viewer:** A read-only project role. Credential permissions can narrow the holder's current authority, never expand it.
- **Monthly allowance window:** The shared usage period, including a monthly sub-window inside an annual paid term. Capacity purchases and upgrades do not reset consumed usage.
- **First eligible referral invoice:** The first finalised, positive base invoice on a plan eligible under the saved agreement (Business only for the legacy agreement) carrying the verified referral benefit. A retry of that invoice keeps its discount; trial/zero invoices do not consume it and a later invoice does not receive another benefit.
- **Collected base cash:** Verified, allocated payment for base service eligible under the saved agreement, excluding tax, capacity and non-cash credit. Referral commission follows this cash and the paid-service period, with refund/dispute reversals and availability holds.
- **Canonical report:** One immutable, private structured report. HTML, PDF and email overview use its same facts and any available analysis; formatting retries do not generate more AI analysis.
- **Whole report scope:** Every frozen project and original origin selected for that report. Reading or delivering the report requires current authority for the entire scope; AI prose is never made shareable by filtering out projects afterward.
- **Factual-only report:** A canonical report containing authoritative observations and explicit analysis unavailability when optional AI cannot safely complete.
- **Uncertain delivery:** A provider request whose acceptance cannot be established. It retains a conservative receipt and is not blindly resent.

- **Saved-report consent:** Explicit OAuth permission `debugbundle:reports:read` to list and read existing whole-scope reports. It does not authorise report generation, delivery or editing and is not added to an older connection automatically.
- **Trial report window:** One allowance/budget window spanning the existing thirty-day Business trial. Calendar month changes do not reset it; new collection, generation and delivery stop at the database expiry deadline.

- **Weekly improvement review**: a separate consented, versioned project/week artifact of bounded retained evidence, deterministic priorities and optional AI investigation guidance. It does not replace an ordinary opportunity or BundleV1.
- **Intentional factual report**: a Solo/Team report whose saved product mode excludes AI entirely, completing successfully with `analysis.status=not_requested`; distinct from a degraded Business AI result.

- **Programme version:** An immutable commercial agreement with a lifecycle and bounded eligibility policy. Revisions change future acceptance; they do not rewrite saved claims.
- **Creator code:** A public, case-insensitive permanent alias of a partner identity. It is not authentication or proof of purchase eligibility, and is never reassigned.
- **Offer claim:** An identity-protected workspace promise freezing the selected discount and its version independently of the referring partner.
- **Signup offer intent:** A bounded account-bound receipt of the public code presented during new-account creation, retained for safe automatic retry after verification.
- **Operator delegation:** A hashed, revocable 15-minute proof supplementing an unrestricted member token, tied to the issuing email-code session, exact workspace and explicit programme actions.
- **Offer performance cohort:** Current claims made within an explicit UTC window, with current lifetime verified financial totals and observation coverage. A reporting projection cannot authorise a payout.
- **Payout preference:** A creator's encrypted recipient setup for one permanent programme; ordinary reads show a masked destination. It does not change USD accounting or initiate a transfer.
- **Frozen payout instructions:** Immutable recipient instructions captured with the exact preference revision when earnings are reserved for manual settlement. Later preference edits cannot change that prepared payment.
- **Affiliate programme:** Public presentation of a creator referral agreement on `/affiliates/`. The underlying referral policy, codes, account settings and financial contracts retain their existing names.

- **Creator purchase milestone:** The first verified qualifying paying customer for a creator and permanent programme. Its celebration does not reset on programme revisions.
- **Creator activity digest:** A daily UTC summary of subsequent new paying referrals, grouped by programme. It excludes renewals/trials and requires recent activity at dispatch.
