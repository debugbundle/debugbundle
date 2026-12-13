**Pricing, unified 14-day trial & checkout hardening**

The USD billing catalogue updates base plan pricing to Solo $19/mo ($192/yr, $16/mo equivalent), Team $49/mo ($468/yr, $39/mo equivalent), and Business $149/mo ($1,488/yr, $124/mo equivalent), with extra capacity units at $5/mo ($48/yr, $4/mo equivalent) across all paid tiers. Retired Stripe Price IDs remain readable via `STRIPE_LEGACY_*_PRICE_IDS` for grandfathered subscribers without being offered for new checkouts. No-card trials now last 14 days with 3-day and 1-day reminder emails, support switching between Solo, Team, and Business during the active trial window without resetting the deadline (`POST /v1/billing/trial/plan`, CLI `billing trial switch`, MCP `switch_trial_plan`), and allow immediate conversion to any paid tier after email verification (removing the temporary 7-day payment lock). Anti-card-testing hardening adds optional Cloudflare Turnstile verification (`TURNSTILE_SECRET_KEY` / `VITE_TURNSTILE_SITE_KEY`, rejecting dummy test secrets in production) on email-code requests and paid checkout creation, strict hourly checkout rate limits (3/hr per user account and 5/hr per IP), and verified-email UI enforcement.

**[Core 1.34.0 release candidate](spec/release-1.34.0.md)**

[Project security](contracts/security-events.md) automatically groups eligible accepted server HTTP request failures (excluding browser/mobile client SDKs) into pattern-grouped findings during worker normalisation, alongside optional authenticated framework callbacks and server `.security` SDK decisions (including identity-free mode). Canonical project members view the Overview summary and investigate findings in **Project → Security** (`/projects/:id/security/:findingId`), members with write access triage findings (`Mark resolved`, `Reopen`, `Snooze`, `Mark expected`, bulk actions), and verified owners/admins manage server source credentials and source Active/Paused state. Qualifying `medium`+ findings automatically route through existing enabled project alert rules (Email with short/daily batching, Slack, Discord, HMAC-signed Webhook) with a protective 20% (min 5) security share sub-cap in `monthly_alert_deliveries`, while `low` probe patterns stay quiet unless targeted by a `security_finding` rule; Improvement Opportunities remain outside alert delivery. Immutable numeric `report_security_facts` automatically populate Reports/Smart Reports (`v3`, preserving strict `v1`/`v2`/OpenAI `v1`) and deterministic preventative recommendations on Smart Improvements `/plan` (preserving `improvement_review.v1` `/bundle`). Apply `202612130001_add_application_security` before starting the API and worker.

**Hosted baseline before 1.34.0**

[Core 1.33.2](spec/release-1.33.2.md) ran from `36464152` with site 1.13.3
(`bd2c82c1`). The preflight confirmed 110 migration entries and healthy API
and worker containers. Keep this release available for rollback when promoting
1.34.0. Apply `202612130001_add_application_security` before starting the new
API and worker. Retain the additive migration on application rollback.

The signed-in app keeps one shell through page and tab changes. Shared pending
panels show their skeleton only after 300 ms. Project links add a readable
name to the encoded project UUID, with access checked before canonicalising
older links. A sidebar divider separates Documentation, Access tokens, and the
operator-only Internal area. Billing lives in the account menu. Server
allowlists independently govern the three operator tabs and the UI shares the
email-code flow. Post-deploy 404 evidence is reviewed
in Project Improvements. Project Health expands older daily history on demand.
Project Overview reuses the dashboard cards and the existing chart and health
strip components. Analytics Overview requests its trend with the summary, and
the compact project sessions chart reads a bounded series only when enabled.
Project actions and analytics filters share their tab rows when space permits.
Signed-in pages share the Dashboard’s phone padding. Scrollable tab rows use
the viewport width on phones, and long header breadcrumbs stay on one line.
Table commands open from a rightmost menu inside the standard scrollable table.
Webhook tables paginate bounded reads with the shared footer. Test events are
selected for a specific endpoint before sending a signed synthetic delivery.

The preceding core 1.32.1 and site 1.13.1 release established Node and Browser
3.3.0 for DebugBundle's API, worker, dashboard and companion site. Exact-source CI, canonical releases,
hosted promotion and independent runtime/public-asset checks passed. See
[the release receipt](spec/release-1.32.1.md) and
[the adoption record](spec/debugbundle-sdk-adoption-20261126.md) for the separate
SDK, guidance, resource-rule and incident evidence.

Core 1.32.0 (25 November 2026) extends unified `capture_rules` with
`action: "threshold"` (`threshold_count` 2–1000, `threshold_window_seconds`
60–86400, `threshold_group_by: "resource" | "fingerprint"`), `action: "allow"`
high-specificity carve-outs, and bounded multi-URL `resource_urls` (1–10 exact
`{ host, path_equals }` entries) via forward migration
`202611240001_add_capture_rule_thresholds`, fail-closed schema readiness checks,
transactional worker threshold gating with `created_now` incident tracking and
prior-event route backfill, retention cleanup, `resource_threshold` and legacy
redacted-tag suggestions, full API/CLI/ordinary MCP/Web UI parity (preserving
the frozen 23-tool OpenAI catalog), and a local CLI trace-merge guard for
untyped resource errors. `@debugbundle/sdk-browser` tracks bfcache-safe
`pagehide` → `"unloaded"` / `pageshow` state and documents relay
`evidenceCapabilities`; `bundle-engine` sets `customer_visible: false` for
hidden/prerender/unloaded opaque `resource_error` events and integrates passive
CSP/timing and explicit recovery observations into `buildSummaryGuidance()`,
surfaced in `BrowserResourceDetails`. `debugbundle/sdk-php` adds validated
`route_template`, strictly allowlisted rate-limit `response_headers`, and
Laravel/Symfony HTTP 429 context (`HttpRateLimitContext`). Optional exact-key
redaction (`exactKeys` / `redactExactFields` / language-idiomatic equivalent,
additive to mandatory SEC-21/22 rules) plus `SEC-23a` schema-aware protocol
field preservation are implemented and locally verified against synced
`privacy-conformance.json` `exact_key_cases` across Core `@debugbundle/redaction`
and all 13 maintained capture surfaces (Browser, Node.js, PHP, staged WordPress
ZIP, Python, Go, Rust, Ruby, Java, .NET, Android, Swift, and React Native with
both iOS/Android native bridges). The [dated release record](spec/browser-resource-release-20261125.md)
tracks exact distribution versions, installed-artifact checks and hosted rollout.

The hosted rollout applied the forward migration with writes paused, then enabled
advanced rule writes after verifying compatible API and worker images in both
releases. The retained paused bridge enforces saved rules during rollback.

Core 1.30.1 and site 1.11.3 contain shared tab-scroll containment, responsive
offer-banner wording and homepage loading/overflow corrections. Installed APIs,
SDKs and client packages retain their versions. See `spec/release-1.30.1.md`;
the private cloud release record owns production receipts.

Core 1.30.0 table UX: shared shadcn row selection reveals the bulk-action bar and mixed
header select-all only after the first selected row; clearing the page hides
both. Selection/clearing no longer duplicates long buttons in the top bar.
Organisation People reuses project-member avatars through opt-in cached metadata
and a currently authorised per-person image reader. Default People response keys
and existing permissions remain unchanged. These changes ship in core 1.30.0.

Core 1.30.0 promotional-code correction: the operator chooses a code while creating a
promotion. Draft and code save in one transaction; a conflict leaves neither
saved. Programme cards read their saved codes through the shared inventory API.
Promotional codes accept ordinary ten-character campaign names while creator
aliases retain their legacy namespace restriction. API/CLI/MCP keep the older
optional-code/fallback path and reservation operation. The public skip link is
viewport-anchored and hidden by its own height until focus; activation focuses
`main#content`. The site correction ships in site 1.11.2; see `spec/release-1.30.0.md`.

Core 1.29.0 price policy: `offer-selection.ts` shares comparison between browser
signup and durable worker recovery. Public previews retain the presented referral
code as the attribution carrier while showing cheaper eligible promotion terms.
Exact plan/interval comparisons use rounded invoice totals; referrals win ties.
Saved-offer quote previews do not mutate claims. Explicit confirmation can select
the quoted better discount while retaining the original creator agreement; already
reserved purchases retain their exact terms. Checkout without a saved offer can
opt into a read-only public-offer quote; explicit confirmation creates its exact
claim while preserving the captured creator and rechecking purchase eligibility.
Saved replacements repeat eligibility under the transaction locks after provider
reads. Definitive pre-admission rejection refreshes Billing's workspace offer and
requires a new price review; uncertain provider requests retain their exact proof.
See `spec/referral-offer-selection.md`.

Core 1.29.0 programme correction: anonymous `/v2/offers/context` preserves selected
code identity and compares it with eligible public promotions for the existing
site-wide referral/promotion banner. Activation reserves a missing public code;
the ordered `202611180001_reconcile_offer_publication` data migration covers
already-approved current promotions and retires stale superseded live labels.
It preserves blocked codes, saved claims, provider bindings and financial terms.
The operator list groups permanent programmes, retains revisions in history and
collapses ended programmes into Archives; discarding a draft uses the existing
ended state. The editor uses native local date/time inputs with UTC persistence
and responsive field columns. These changes were released in core 1.29.0/site 1.11.1.

The coordinated core 1.30.0/site 1.11.2 release is recorded in
[the release record](spec/release-1.30.0.md). CLI/MCP/OpenClaw and the portable
skill use 1.28.0; shared-types uses 3.8.0 for the additive avatar schema.
Redaction, all capture SDKs, editor packages and the restricted hosted OpenAI
plugin retain their versions. The private cloud runbook owns exact deployed
commits, digests, preservation and runtime/asset acceptance. Existing credentials,
settings, migration checksums and financial obligations remain protected; no
commercial programme or payment/email canary is activated by the release.

ClawHub discovery passes when at least five of seven configured capability queries
rank in the top 10, with every result retained. Exact-version security and native
installation remain independent mandatory gates; see `rules/release-governance.md`.

API startup validates the temporary OpenAI reviewer configuration structurally,
without requiring a fresh remaining lifetime. The original expiry remains enforced
at authorization; expired access cannot create a grant or block unrelated API/MCP
startup. This runtime correction is released independently as core 1.28.1.

The joined referral programme card provides a single preferred code and link,
plus one guarded self-service code replacement. Earlier aliases retain their
owner. Creator resources provide a downloadable kit. Personal referral analytics
derive daily totals from anonymous confirmed short-link visits, attribution
and verified accounting records. Browser tabs share a signed receipt per link
that expires after 24 hours.
The analytics chart leaves gaps before visit tracking began.

Creator payout preferences are released for FR/AC-REF-11. Verified creators
save per-programme IBAN/Wise/Revolut setup in five currencies. Dedicated encrypted
storage and immutable manual-payment instructions require forward migration
`202611160002_add_referral_payout_preferences` and optional
`REFERRAL_PAYOUT_ENCRYPTION_KEY`. Personal reads are masked; only the separate
billing payout allowlist can reveal frozen instructions. Programme preparation
preserves partner-wide negative offsets, holds and idempotent legacy finance.
Routine review wording is $50 USD. The dedicated hosted key matches its protected
recovery copy and is cleared from workers; transfers remain manually controlled.
Current encrypted preferences remain retained after account unlinking; destructive
cleanup is pending explicit approval. See `spec/referral-payout-preferences-plan.md`.
Public offer banners stay visible with a shared blue View details link and arrow;
the shared modal retains its close control on all screen sizes. The banner
and homepage share hover-only link underlines. Admin programme conditions/examples
sit in closed-by-default disclosures. Creator discovery and accepted-agreement
cards show their selected commercial summary with full terms in the app dialog;
enrolment and operator actions remain visible.
The public affiliate page is `/affiliates/`, with compact responsive programme
cards and full conditions/examples in the shared terms modal. Earnings highlights
come from the eligible catalogue and frozen policy; short annual commission
windows show the rate instead of quoting full-year earnings. This replaces the
unpublished `/referrals/` marketing route; account settings and API names stay Referrals.
Both frontends use the canonical programme example projection. General terms and
guides describe configurable rates and scope; each programme shows its exact values.
Creator Referrals groups the joined card and agreement under Programme, alongside
Analytics, Earnings, Referred clients, Payments (setup and history) and Creator resources. Hidden
panels preserve drafts and pagination; changing the signed-in person clears them.
Saved payout preferences follow payment history; incomplete setup remains first.
Creator programme email updates are released for FR/AC-REF-12: one
confirmation per accepted revision, one first-paid-referral celebration per
permanent programme, and conditional daily UTC summaries for subsequent new paying
customers. Renewals/trials/visits do not trigger activity. The additive
`202611170001_add_creator_referral_emails` migration and readiness checks precede
the new API/worker. An atomic private outbox, verified personal recipient checks
and acknowledged SES send fences avoid automatic duplicates under uncertain
delivery. Notifications carry pending figures and never authorise a payout.

Referral programmes are merged and released in core and site, with hosted
`/r/<code>` routing in the private cloud repository. Original feature branches
remain available for review.
The approved contract is [spec/referral-programmes.md](spec/referral-programmes.md)
and the full delivery plan is [spec/referral-programmes-plan.md](spec/referral-programmes-plan.md).
New installations default off (`REFERRAL_PROGRAMMES_ENABLED=false`); hosted
capability is enabled with compatible active and rollback readers. Immutable programme
versions, permanent creator aliases, durable signup intents/claims, signed checkout
quotes and narrowly delegated operator control extend the existing financial lane.
Explicit programme activation/scheduling prepares its Stripe discount automatically,
using server-verified catalogue mode and immutable coupon identity. Catalogue
verification checks advertised prices; duplicate eligible prices or retained
capacity products sharing a discounted base product fail verification. The normal UI
has no coupon-ID/mode fields. Existing bindings and manual automation stay compatible.
Existing Business-only agreements and earned obligations remain protected.
Versioned commissions accept the operator's selected 0–100% share of eligible
collected cash after discounts/refunds; 50% remains an initial default, not a cap.
The full-cash boundary prevents a negative retained share before fees/costs.
Source, database, installed-artifact and hosted HTTP/configuration qualification
are recorded separately. No real payment or test-email canary was run, and
commercial programme creation/activation remains an operator decision.
Operator inventories use bounded support projections. `offer-performance.ts` and
`offer-performance-store.ts` derive cohort reporting from verified receipt cash
and the existing ledger; coverage and holds are explicit. The receipt worker
updates that projection only in its lease-fenced final transaction. Hosted source
checks `referral-offers-v1` candidate and rollback reader capability even after
new claims are disabled. Creator reads report actual new-referral availability,
including blocked codes and superseded agreements.
The additive migration creates twelve tables, including immutable zero-invoice
recovery-retirement evidence. Shared SQL-only retirement verifies the exact
provider/customer/subscription/identity and absence of ever-collected base cash;
it clears only obsolete draft repair, preserving Checkout and the unused benefit.
Legacy signup hints and bounded recovery remain available with new programmes off.
The project-consolidation inventory classifies all programme tables as unchanged
account data; real merge tests preserve accepted terms, aliases and claims exactly.
Checkout prioritises the same Owner's durable claim/attribution over a pending
signup acknowledgement; an unresolved hint alone still blocks a full-price purchase.
Public-page review uses `make referral-public-review`: the static preview is
rebuilt against a loopback-only API running real public offer routes and a
dedicated synthetic tmpfs database. `REVIEW20` and the labelled local programme
have no live provider, account or payment authority. Ordinary site builds retain
the hosted API default; see `spec/referral-programmes-review.md`.
The `public-preview` and `referral-review` Compose profiles group those services
under `debugbundle`. The public fixture API uses host port 3004, leaving 3003 for
the ordinary app API. `make dev-review` starts the full local stack, the private
UI simulator on 5291 and the rebuilt public preview on 5292, with readiness checks.
The launcher preserves legacy standalone fixture data while adopting its containers.
The private app preview runs separately on 5291 with local in-memory programme,
referral-history and empty internal-analytics fixtures. It is a UI simulator;
its edits do not populate the public fixture or validate real provider/auth flows.
The internal pages use top-header titles and reciprocal navigation.
The follow-up audit serialises operator code blocks with both claim paths,
consumes public URL hints after successful selection/removal, distinguishes
replacement conflicts from invalid codes, and rejects activation of discounts
that round an eligible base invoice to zero. See `spec/referral-programmes-audit-20261116.md`.
The public banner follows the site/docs/blog navigation widths with a compact
REFERRAL/SALE tag and details modal. Public code entry is a closed disclosure.
Offer details and agent prompts share the same Radix dialog frame, header/footer
spacing and circular close control. Prompt content retains its wider top-positioned
layout and copy/docs actions; offer details retain the compact centred layout.
Code clearing lives beside public/signup code entry; successful clearing also
consumes the signup URL hint without changing saved workspace benefits or trial intent.

SDK safety release acceptance is complete across all 13 capture surfaces. Core 1.27.2 and site 1.10.4 were the hosted baseline before the affiliate release; their independent SDK artifacts remain current. Python 3.0.0 deliberately changes optional diagnostic callback timing and ships migration guidance. Other SDK corrections use patch releases. Exact artifacts, full CI, preserved configuration/data, live bytes and rollback acceptance are recorded in `spec/sdk-safety-release-20261115.md`. The deep audit closes console Promise forwarding, Swift credential-shaped diagnostic codes, WordPress nonce privacy and Rust unvalidated optional reduction.

SDK internal diagnostics are optional local output with no hidden reporting channel. Node scopes callback recapture suppression; Browser contains its existing local console warnings; Python dispatches diagnostics on one bounded lane outside SDK locks; Go stores fixed codes, Swift safe ACK codes and WordPress sanitised best-effort status transients. See `spec/sdks/internal-diagnostics-audit.md` for remediation and release qualification.

SDK hook budget correction: local `beforeSend` owners reduce oversized optional
exception evidence before invalid-return fallback, preserving application redaction.
The family audit and exact byte-boundary fixtures are recorded in
`spec/sdks/before-send-budget-audit.md`. The second audit also preserves malformed
evidence fallback during overflow, including Rust, using the shared corpus in
every hook owner. The released SDKs and dependent wrappers pass the subsequent
published-consumer gates recorded in the release acceptance above.

SDK documentation follows the shared install/initialize/integrations/verification/configuration flow in `contracts/sdk-interface.md` §14. The main README and homepage cover all 13 capture surfaces, with native setup and client lifetime differences retained. See `spec/sdk-documentation-alignment.md` for scope and local verification; this documentation work does not change runtime APIs or establish publication.

Public current-release labels are checked against each SDK's package manifest by
the strict local documentation gate; historical qualification versions stay intact.

Package release planning follows [release eligibility](rules/release-governance.md#package-release-eligibility):
retain versions for README/docs/example-only changes. Publish only for changed
shipped behaviour or a concrete distribution need; avoid documentation-driven
wrapper and dependency version cascades.

MCP ecosystem security verifies exact-version clean ClawScan audits and final
reviews, with clean skill moderation. ClawHub's verified VirusTotal retirement is
explicit in receipts; active missing/adverse audits and returned adverse historical
antivirus evidence still fail closed. Discovery remains a separate release gate.

Local project-table follow-up: Incidents, Improvements and Debug bundles reuse a
bottom-right row/page/navigation footer and exact filtered title totals. Mobile
stacks the selector above navigation and preserves bulk-action clearance. Grouped
deliveries and project Analytics Opportunities, Analytics Bundles and retained
journey samples reuse the footer; alert rules have no row selector. Single-page
tables hide page wording/navigation. Bundle/sample counts add opt-in first-page
metadata to existing authorised reads, with shared CLI/MCP compatibility fallback.
The same footer/count pattern now covers Dashboard incidents (excluding its
Projects table), workspace Incidents/Improvements, Weekly reviews and workspace
Analytics inventories. Weekly reviews pages its complete authorised metadata
history locally after a bounded read; settings/generation remain explicit. The
original workspace Improvements selection hint is restored. No migration or
release is part of this change; API rollout must precede assets.

Dashboard opens directly to incidents. One deferred aggregate supplies weekly and eligible monthly comparisons, their local-day sparklines and project shares. The project breakdown sits between the summary cards and incident list at every viewport width. Project Health retains daily status cards. Existing installations accumulate timestamped numeric changes after the forward migration.

Returning to a visible Dashboard refreshes the summary cards and today's
incident table in the background. The card and table share one local-day count
and preserve loaded values on transient errors.

Dashboard management reads share an in-memory cache within the signed-in
workspace. Configuration and historical health data can be reused across tabs.
Returning to the visible Dashboard refreshes current project counts and check
status, while the rollup cache keeps that refresh bounded. Saves invalidate the
affected reads and rate-limited requests respect the server retry time.

Dashboard health navigation: a red `!` badge at the right of Health Status reflects
any accessible enabled, unpaused check's recorded current failure. A protected-shell
provider reads existing APIs with bounded concurrency, refreshes every minute while
visible/on return and with Health Status refresh, and fences account/workspace
switches. Recovery or unavailable current data hides it; no probes or writes occur.

Dashboard polish: Access tokens uses `/access-tokens` without a legacy alias.
Page actions live in the description row through PageHeader, using default-size
buttons. Inventory titles retain exact, filtered first-page totals across cursor
navigation. Existing count services expose opt-in metadata; no schema migration is
needed. Disabled weekly reviews offer an Owner-only empty-state settings action,
preserving explicit project/provider consent and default-off behaviour.

The local guidance follow-up passed its final bounded synthetic qualification:
all eighteen paid cases and two no-request abstentions, including concrete monitor
recovery comparisons and duplicate-prose rejection. Exact evidence is in
`evals/smart-improvements/guidance-qualification-final-20261111.json`. Core 1.26.0 now serves this qualified guidance from `3fb2a321`;
production and distribution evidence is in `spec/release-20261112.md`.
The final deep audit also closes cross-rule delivery detection, reordered duplicate
checks and linked-group ordering; 213 affected regression tests pass. The qualified
requests remain byte-identical and no additional provider calls were made.

Weekly guidance adds bounded configuration and numeric analytics
context, deterministic next checks and verification. The saved bundle/export shape
is unchanged; an additive plan read exposes richer guidance through API, CLI, MCP
and the existing UI. One nullable context column uses a forward migration. The
existing consent, schedule, AI quality gate and separate budget remain. No new
format switches, SDK collection or staged rollout are required.

Public naming uses Reports for paid-plan reporting and Smart Reports for Business
AI analysis. Solo/Team remain factual. Existing report URLs, schemas, capability
fields and tool names retain their compatible identifiers.

User-facing member-token labels now read Access tokens. Credentials remain bound
to their issuing user's authority; prefixes, API/CLI/MCP names, configuration keys
and storage contracts stay compatible. OAuth credentials remain separate.

The dashboard welcome adds a first empty-dashboard modal and a compact
setup reminder above the account menu. A reusable guide offers credential-free
agent instructions and observes existing setup data without performing mutations.
Optional analytics observes saved settings in manageable workspace projects and links
to the existing settings card; no capture is enabled automatically. Display
preferences are per user/workspace in this browser; account-menu access
remains after dismissal/completion. CLI and auth contracts are unchanged. See
`spec/dashboard-welcome.md` for eligibility, persistence and verification boundaries.

Smart Products backend and app released in core 1.25.0:
[spec/smart-products.md](spec/smart-products.md) records the restricted-identity
guard, zero-AI Solo/Team factual reports, explicitly consented weekly improvement
reviews and the released public Analytics page.
Reviews reuse the serial worker lane with an independent budget and one paid
intent. The weekly AI profile passed separate qualification and is enabled in
the hosted runtime; account settings remain default-off and require Owner consent.
Factual overviews and focus share saved-metric presentation across web/HTML/PDF;
review guidance carries recorded source relationships and investigation checks.
Three additive forward migrations gate API/worker readiness. Report document v2
is opt-in; legacy/OpenAI report projections and restricted catalogs stay fixed.
New domain boundaries are in ARCHITECTURE_MAP.md.

Release state (12 November 2026): core 1.26.0 and the app are live from
`3fb2a321`; CLI/MCP 1.24.0 and shared types 3.6.0 are published. All 91 migrations
match source, preserving all 90 prior checksums. Active and retained rollback
readers support v2; account settings, saved reads and independent budgets are
preserved. Site 1.9.1 is live from `76a59e9c`; Codex 1.8.0, Claude Code 1.24.0
and Gemini 1.7.0 pass public-install checks. Current ClawScan security passes;
ClawHub discovery remains 5/7. OpenAI 1.1.0 remains a sealed independent candidate.
Canonical core 1.26.0 publication passes workflow 43134185035. Exact deployment/version/retention
receipts and acceptance limits are in `spec/release-20261112.md`; the previous
release is recorded in `spec/smart-products-release-20261111.md`.

Workspace Improvements reuses Analytics-style line tabs: the existing
`/improvements` inventory is Opportunities and `/improvements/reviews` opens
Weekly reviews. Shared settings/consent and archive access remain unchanged.

Public-site support chat was released with automatic loading in site 1.9.0.
Site 1.9.1 replaces that bootstrap with a shared first-party button: only an
explicit click loads Crisp, with bounded loading feedback, retry and email recovery.
The compact "Chat" launcher and Contact's inline chat action share that controller.
Bounded provider-state reconciliation clears both controls if an opened event is missed.
It preserves a single loader/session during client navigation and adds no app
integration or identity forwarding. The privacy page describes this lifecycle.
The homepage alone also preloads its existing hero background at high priority.
These changes pass source, automated export and live HTTP checks. Browser,
Lighthouse and provider-interaction acceptance remain separate. See FR-DOC-13
and AC-DOC-18.

The homepage's separate product illustration uses the supplied HTML artwork at
1.75× speed. Desktop mouse hover highlights the matching source and telemetry
blocks with the default cursor. The blocks are outside the tab order. The
animation follows the site theme, suspends offscreen/in hidden tabs and respects
reduced motion.
The homepage privacy section follows the capture/setup guide. Its closing CTA
and footer reuse the existing soft theme glow through a CSS gradient. The image
preload follows its existing phone visibility rule, and Inter's extended Latin
subset is discovered alongside Latin for accented testimonial names.
Testimonial raster logos use lossless WebP alpha masks. The homepage brand links
skip prefetching their own route. The hosted-site workflows give the existing web
manifest a short browser and CDN cache lifetime.

Dashboard empty resource lists and data panels reuse `ResourceEmptyState` with
the existing Empty primitives, scoped help and permitted actions. The former
`ProjectResourceEmptyState` name remains a compatible alias; loading, errors and
factual evidence caveats keep their distinct feedback patterns.

Analytics flows and bundle generation reuse the standard form dialog, pending
controls and compact toolbars. Bundle creation keeps its existing URL as a nested
modal over the inventory, retaining list state on cancellation. Shared analytics
presentation formats system categories while preserving source identifiers and
query values; filter menus use a bounded desktop popover and the mobile Sheet.

Metric filters use observed dropdown choices from the bounded, project-authorised
`GET /v1/analytics/filter-options` read, with CLI and ordinary MCP parity. The
storage reader reuses rollup time/scope/origin fences, approved custom keys and
privacy omission; empty/unavailable choices are disabled, and stale client reads
are aborted. This read uses no generation allowance and leaves restricted tool
catalogues unchanged. Project overview metadata uses a responsive definition grid;
summary, incident table and presentation modules retain their former exports.

The opt-in `make dev-mock` frontend includes schema-validated sample Smart
Reports, recipient choices and in-memory create/edit/generate/cancel/delete flows.
Its HTML/PDF use the production renderers, with PDF in the bounded child; no
provider, email, database, quota ledger or production receipt is touched. Mock
billing controls select Solo/Team for factual reports or Business for AI samples; saved examples remain
readable on other mock tiers under the normal archive UI.

Local tier review uses `make dev-tier` (inspect) or `TIER=free|solo|team|business`
against the checkout-owned Compose Postgres socket. It refuses provider-linked,
trial and pending-billing accounts; explicit administrative Free stays selected.
The tool adds no API bypass and preserves normal local downgrade/retention rules.

Business extension source is implemented under `spec/business-tier.md`
(FR-BUS-01–08 / AC-BUS-01–10). Original qualification is recorded in
`spec/business-tier-qualification-20261108.md`; the authorised follow-up launch
audit is tracked in `spec/business-launch-review-20261108.md` and STATUS.md.
Business sales, new Smart Report generation and email egress default off. The
approved rounded Stripe catalogue and next-release price references are configured
(see `spec/pricing-refresh-20261108.md`); deployment and programme activation remain
separate. Public prices/comparison live at `/pricing/`; `/docs/pricing/` is the
Plans and capacity guide, linking to current prices while explaining usage.

Fixed organisation/project roles and scoped member tokens use current actual
principals and frozen origin grants. One organisation lock protects unique-person
admission, invitations and accepted ownership transfer. SDK-only endpoints retain
project-token authentication. Private UI and API/CLI/ordinary MCP call the same
domain services; restricted agent catalogues and the original twenty-three OpenAI declarations remain
unchanged. The owner-approved follow-up adds explicit OAuth-consented saved-report
reads and Business to the existing one-time thirty-day trial; current qualification
is tracked in STATUS.md.

The fixed USD monthly/yearly catalogue preserves existing monthly identifiers.
Annual paid terms contain anchored monthly allowance windows. Full-offer checkout,
owner-confirmed quotes, payment-pending changes, renewal scheduling and matching
capacity share durable billing reservations. Accepted ownership transfer queues
verified current-owner contact synchronisation without replacing provider identity.

Business-only referral accounting uses verified collected base cash, immutable
receipt facts, reversal/availability holds and manually recorded payout references.
The first eligible Business base invoice receives the configured 10% benefit;
recovery is confined to an exact eligible draft invoice. Early/deleted customer
bindings and protected personal finance exports never infer another identity.

Smart Reports retain bounded consented facts/context, fair durable run admission,
a shared monthly quota/budget and one conservative paid attempt. The existing
worker has an independent serial PDF/generation/email lane with shared clients.
One canonical private report supplies HTML, cached bounded PDF and email overview.
Model-attempt diagnostics retain only allowlisted internal codes outside the
immutable receipt hash; legacy codes remain unknown. Nullable forward migration
`202611090001_add_report_model_diagnostics` precedes dependent runtime. Recovery
retains the original uncertainty diagnostic and never buys another response.
The model decoder binds highlight kinds to supporting references; unsupported
resolution/recovery/outstanding combinations are excluded during generation.
The canonical narrative schema and final publication validator stay compatible.
Generated prose must pass the mandatory privacy policy before successful settlement;
unsafe output leaves a readable factual fallback. Row-bounded redaction supports
maximum multilingual facts without relaxing document or paid-input budgets.
Overdue schedules admit one persisted period, then advance to a future delivery,
preventing a historical catch-up burst against the shared allowance. Reports put
history and useful content first; explicit generation confirmation and bounded
read-only status polling preserve paid-attempt and access controls. Generating
reports show the shared pending Notice and automatically display canonical content
when readable. Serial reads pause when hidden/offline and use connection backoff;
access errors and terminal states stop progress without buying another response.
PDF download is one explicit action: the shared pending button waits for cached
output, retrieves bounded validated bytes with session cookies and saves once.
Only the click owns download intent; navigation clears it. History status details
use accessible badge tooltips so explanations cannot dominate column sizing.
Current whole-scope authority is checked at generation and egress. Receipt-backed
email distinguishes acceptance from uncertainty and never blindly resends.
Disabling generation preserves archive reads and exact-key cleanup. Account export
is paged and private; explicit deletion removes report content while preserving
required financial obligations. Numeric history has its own bounded retention.

All twenty candidate schema changes are ordered additive forward migrations,
with exact readiness checks before dependent runtime. Trial history stops at the
database deadline; late conversion restarts coverage. Self-hosted organisation
features retain the same explicit role/suspension/legacy-token boundaries. Hosted compatibility guards
require Business-aware API/worker images and a compatible retained rollback pair
before sales activation. The synthetic model decision and capped spend are in
`evals/smart-reports/results-20261107.md`; publication, runtime and provider acceptance
remain separate from local qualification. Existing debugging and weekly digests
retain their established contracts. Public Smart Report setup prompts share the existing
agent-workflow catalogue and contextual guide cards; they preserve explicit scope,
schedule and evidence-consent controls before report configuration.

Multiline exception release (6 November 2026): core 1.22.1 is live from
`8daab4acf3ca36c0c425aab455959c1bb7ae9a0d`. Java stderr assembly belongs to
the Java SDK; legacy continuation classification belongs to
`packages/event-normalizer`. Native exception routing and scoped duplicate
receipts belong to each SDK. Grouping, bundle schemas and notification delivery
retain their contracts. The hosted classifier was verified before Java 3.1.1
publication. DebugBundle API/worker and app/site now consume Node/Browser 3.2.1;
site 1.7.4 and canonical core/SDK releases are live and verified.

Swift 3.1.2 supports SPM and immutable Git CocoaPods sources. RN's Expo plugin
selects that Git source while preserving explicit consumer declarations and the
Swift >=3.1.1 floor; RN's Package.swift remains a test harness. RN 3.1.1 passes
public bare/Expo native delivery and npm registry gates. The Trunk-independent
distribution checklist is complete for these exact releases.
Exact release, runtime, rollback and adoption evidence:
`spec/multiline-exception-release-20261106.md`. Diagnosis and twelve-surface audit:
`spec/multiline-exception-capture.md`. Consumer products remain unchanged.

Durable object namespace cleanup records project and avatar erasure in the
database deletion transaction. Known writers acquire short permits in advance.
The worker waits for permits to drain, uses bounded object deletion and rechecks
an empty namespace after a delay. Smart Report artifacts continue through their
per-key ledger. See [the cleanup contract](spec/object-namespace-cleanup.md).

Availability check incident severity is stored per check. Existing checks retain
high. New production checks default to critical when severity configuration is
enabled. An edit takes effect for the next outage episode and feeds the existing
incident, bundle and alert paths. Migration `202611270002_add_availability_incident_severity`
precedes worker/API startup. Enable `AVAILABILITY_SEVERITY_WRITES_ENABLED=true`
only after compatible active and rollback runtimes are in place.

The hosted maintenance operator can schedule a bounded window for the
availability lane. The database classifies a poll by its start, preserves its
raw result, and keeps it outside verified coverage and lifecycle transitions.
Project Health shows daily mean duration and verified outcomes with a
30-day UTC values table. Public status exposes aggregate maintenance coverage.

Project owners and admins can resend pending invitations through the existing
collaboration interfaces. Rotation happens under the existing invitation locks
before mail delivery and preserves the pending grant.

The CLI log registry includes Pino and Go JSON alongside canonical NDJSON and
the PHP/Apache formats. Ingest and watch share bounded record decoding and
sanitized batches. Project Improvements shows read-only post-deploy 404
suggestions and links authorised editors to Capture policy. The index is limited to opted-in
request capture, expires after seven days and preserves physical origin scope.

The alert environment filter candidate adds an independent environment list to
ordinary alert rules. Matching uses accepted origins, the saved service filter
and, when supplied, the explicit environment list. The dashboard reuses the
project-scope selector. Pending sends recheck environment eligibility.
Deployment requires `202611270001_add_alert_rule_environments` and compatible
API/worker runtimes across the active and rollback releases before enabling
nonempty writes. See [notification preferences](spec/notification-preferences.md).

Alert-scope correction is live in core 1.22.0: `alert-scope-projection.ts` adds an
opt-in read descriptor separating accepted origin coverage from a service filter.
Default response shapes and delivery matching stay compatible. The approved
Scope column/editor and credential action alignment are deployed. Live scope,
legacy-client, protected-state and served-byte checks pass. Exact ClawHub 1.20.0
antivirus acceptance remains open; see `spec/alert-scope-release-20261105.md`.

Corrective release (3 November 2026) is complete: CLI 1.18.2 and MCP/OpenClaw/
skill 1.18.3 preserve connected project scope across incident lists, pagination
and the bounded doctor authentication probe. Invalid scope fails before dispatch.
OpenClaw supplies Node createRequire for bundled CommonJS HTTP dependencies;
normal public installation on the current host loads all 139 tools and passes
installed-byte/scoped native request checks. Both exact ClawHub security gates
and anonymous source parity pass. Developer patches Codex 1.4.3, Claude 1.18.2
and Gemini 1.3.3 use verified published MCP 1.18.3 and pass public native checks.
Site 1.6.13 and the new verification article are live and independently checked;
API/app build 88a9a42c and language SDK releases are unchanged. Broad discovery
remains 5/7, retained as an external limit in the strict report. See
`spec/openclaw-runtime-scope-remediation-20261103.md` for exact evidence/rollback.

ClawHub follow-through (2 November 2026): MCP 1.18.1 is published to npm and the official Registry from immutable fbfdd394, with full source CI and installed native checks passing. ClawHub skill 1.18.1 is public with source-identical files and clean final review/moderation, but VirusTotal is missing and discovery passes 5/7 queries. Plugin 1.18.1 is accepted pending checks. The skill pins MCP 1.18.1 / CLI 1.18.0 and uses the supported 0.22.0 multipart publisher after 0.25.0 upload-ticket HTTP 500s; its accepted write appeared after the client timeout. Plugin inspection/publication stays on 0.25.0. Do not resubmit either accepted version. No core/SDK deployment or consumer adoption is included; see `spec/clawhub-publication-retry-20261101.md`.

Evidence release (1 November 2026): core 1.20.0 and migration 64 are live from registry-adopted `88a9a42c`, with Node/Browser 3.2.0. All maintained SDKs are published; Swift is 3.1.1 and React Native is 3.1.0 with that corrected Swift floor. Site 1.6.11 is deployed from `b9196030`; independent S3/CDN byte and cache checks confirm its published Browser SDK and current documentation. Disposable owned-project live canaries verify structured causes, redaction, operation/recovery context, legacy delivery and stored-reader parity. Public Codex 1.4.1, Claude 1.18.0 and Gemini 1.3.1 pass native installed checks. The owner explicitly deferred ClawHub/OpenClaw acceptance while authorising the remaining independent publications; its security gates stay open. Smithery publishing is retired by the provider. See `spec/bundle-evidence-quality-release-20261101.md` for exact identities, rollback and limits.

Billing safety (core 1.19.0): durable organization reservations coordinate Checkout and same-subscription Solo-to-Team upgrades with capacity changes. `packages/billing/src/` owns Stripe subscription/capacity and billing-email domain logic; API modules retain compatible adapters. Upgrades replace the existing base/add-on prices together, preserve purchased quantity, invoice prorations with `pending_if_incomplete`, and reuse one hosted invoice for required authentication or payment recovery. Prepared operations retain fixed parameters/idempotency and stop ambiguous replays before provider key expiry. Current-state webhook reads and subscription-identity fencing cover delayed events. `stripe-billing-period.ts` shares Clover item-first periods; `client-ip.ts` trusts only configured immediate peers. All four additive billing migrations must precede dependent runtime. Existing Stripe URLs and provider/account settings are not automatically changed. Hosted 1.19.0 is independently verified after the compatible-worker bridge: 63 migration checksums, active processing, exact source/SPA and retained bridge rollback. Local/test-mode payment proof and unresolved historic-data/provider matters remain separately qualified in STATUS.md. See `spec/billing.md`.

Daily queue release guard (2026-10-19): new admission and schedule moves never append to an email already sending or completed; late incidents remain queued for the next daily window. Future policy-only claims still accept incidents. Released in core 1.18.0; see `spec/notification-release-20261019.md` for live verification and distribution limits.

Daily schedule layout (2026-10-19): account/project notifications match weekly project digests with a schedule/hour row and full-width timezone. Custom time retains minute precision; project inheritance and interface contracts are unchanged.

Project settings call the lightweight scheduled email/Slack summary **Weekly project digest**. The separate **Reports** page holds broader saved reports. Public `weekly-report` route, command and tool identifiers remain compatible.

Daily email review (2026-10-19): the local system-email catalog includes a two-project daily incident digest using the worker's shared email renderer. Selecting Daily digest reveals existing local time/timezone controls; account/project schedule parity remains in API, CLI and ordinary MCP.

Local submit feedback (2026-10-19): shared `PendingButton` composes the existing Button and loading icon, while `usePendingAction` serializes newly guarded creation forms. Existing request owners retain their state, permissions and error handling. Project notification settings reuse `CollapsibleCard`, initially closed; account settings remain expanded. See FR-WEB-11 / AC-WEB-11.

Notification controls (2026-10-19, released in core 1.18.0): account/project policies add personal email and privileged shared destinations, channel-specific pause/resume and daily local-time email with health priority. `notification-preferences.ts` owns policy resolution; storage `notification-*.ts` owns additive migration, durable batching, recipient filtering, lifecycle cleanup and retention-independent allowance accounting. Existing worker delivery loops enforce policy. API/CLI/ordinary MCP and reusable settings UI share the contract; hosted/restricted catalogs remain unchanged. Migration `202610180001_add_notification_preferences` must precede new runtime activation. Scoped policy changes wake pending batches; schedule moves preserve leases and other projects' future windows. The opt-in preview also supports these controls in memory. See `spec/notification-preferences.md` for scope and verification.

OpenClaw security remediation (released 1.16.1, 2026-10-17): agent-token mutations are optional, unreviewed capabilities default to optional, and optional tools use native per-call approvals. CLI/MCP clients import pure storage and MCP contracts without hosted server/compiler side effects. Mandatory pre-publication checks cover both distributions; release acceptance requires exact-version clean ClawHub skill and plugin outcomes while retaining scanner evidence. Both 1.16.1 security gates and artifact integrity checks pass. Smithery MCP updates are externally blocked by HTTP 403 and ClawHub search remains 5/7, so complete ecosystem verification remains qualified. Hosted runtime is unchanged. See `spec/openclaw-security-remediation-20261017.md`.

Public status feature (shipped in core 1.16.0; current core 1.16.1 live): FR-AVC-07 adds opt-in project-anchored publication metadata and a safe aggregate projection. `public-status-store.ts` owns atomic same-owner/account selections and live ownership/eligibility checks; `public-status-projection.ts` owns sanitization and conservative freshness. Shared `availability-health.ts`/`availability-metrics.ts` preserve existing history behavior; `health-status-view.tsx` renders authenticated and public rows. `/status/:publicId` bypasses private providers, while Project Health manages title/selections/copy/preview. Five API operations, `health status` CLI and four ordinary MCP tools share the contract. Ordinary catalog has 134 tools; frozen hosted/restricted profiles stay 23/five. Migration `202610080001_add_public_status_pages` is additive and must precede runtime activation. See `spec/public-status-pages.md`, `rules/public-status-pages.md` and `spec/public-status-release-20261010.md` for production evidence.

Public status controls release (2026-10-10, core 1.16.1 live): the enable switch saves immediately through the existing settings endpoint. First enable creates the page with the validated form; later toggles preserve other drafts and use saved settings. Saving/failure states prevent competing changes and restore the saved switch on error. The copy input appears while publishing, and Preview status page focuses its heading without opening a tooltip. No API, domain or schema changes. Production evidence is in `spec/public-status-followup-release-20261010.md`.

Public status UI refinement (2026-10-09, owner-directed): Project Health opens publication settings with a toolbar button immediately left of Create health check, using the shared `dialog-form-content.tsx` modal with a scrollable body and fixed actions. Shared `components/system/multi-select.tsx` composes Radix/shadcn menus, search, controlled selections and pagination. `public-status-settings.tsx` loads on opening, owns publication draft/limits and a nested saved-preview dialog, discards unsaved edits on close and ignores late responses. Shared `read-only-copy-input.tsx` composes `ui/input-group.tsx` for labelled read-only URLs, a right-side copy icon and manual-copy fallback. Domain services and public interfaces are unchanged.

Public status theme/tooltip refinement (2026-10-10, owner-directed): `theme-init.ts` uses the existing public-route predicate to apply device color scheme before mount. `PublicStatusPage` owns a system-forced `ThemeProvider`; private routes keep their stored theme provider in `PrivateAppRoot`. Public themes never read/write dashboard preferences, listen to device changes and clean up on unmount. The footer reuses `BrandMark`. Shared `StatusHistoryStrip` disables hover corridors for plain-text daily details across authenticated Health Status, public pages and saved previews, preserving keyboard behavior and other tooltips. Domain/auth/schema behavior is unchanged.

Automatic local/self-host initialization uses `bootstrapStorageSchemaIfEmpty` through `db:bootstrap --if-empty`; populated schemas and ledgers remain untouched until `db:migrate` runs. API/worker dependencies retain migration-before-runtime ordering. Local `make dev` fails without resetting volumes. See NFR-SCHEMA-05 and `deploy/selfhost/README.md`.

> Previous interface parity release (2026-10-07): core 1.15.0, shared 2.3.0, CLI/MCP/OpenClaw 1.14.0 and site 1.6.2 are published and deployed. All fourteen audited gaps are patched, with existing dashboard patterns and the owner's Managing Noise edits retained. See [release evidence](spec/interface-parity-release-20261007.md) for exact sources, passing engineering/live runtime gates and external discovery limits. Public analytics flows shipped in 1.14.0; the expanded analytics candidate remains parked.

Public acquisition/activation flows are customer-project definitions with ordered origin-bound steps.
`packages/storage/src/analytics-flow-store.ts` owns versioned definitions, hashed expiring contexts,
single-use handoffs and aggregate increments; `analytics-flow-reports.ts` reads bounded daily counters.
`analytics-flow-schema.ts` supplies the additive migration and separate empty-schema bootstrap SQL.
API `routes/analytics-flows.ts`, CLI `analytics-flow-commands.ts`, ordinary MCP `analytics-flow-tools.ts`,
and the project Analytics Flows page share this contract. Ordinary project access replaces the discarded
operator-only candidate. No generic flow joins DebugBundle users, projects or incidents as business outcomes.

Browser SDK `analytics-flows.ts` exports the public headless helper. Same-tab sessionStorage preserves
context through a customer's dedicated auth origin and external OAuth return; integrations mark success
explicitly. Site→blog uses the same mechanism. Existing debug capture remains independent. DebugBundle's
own frontend SDK adoption/instrumentation belongs to the authorized release integration, using this same
public API. No public consent UI or marketing copy is changed. The general retention worker retains bounded
durable continuation; million-visit load testing is deferred by the owner.

# SYSTEM OVERVIEW — DebugBundle

CocoaPods distribution (6 November 2026): read
`spec/cocoapods-trunk-transition.md` before affected releases. The refreshed
provider schedule announces 2–6 November read-only testing and permanent
read-only on 2 December. Swift supports SPM and Git-tag pods; Trunk publication
is an explicitly separate channel. RN public bare/Expo runtime checks qualify its
new Git integration. Existing Trunk installations remain compatible. No consumer
installation is changed by publishing these distributions.

Mobile/WordPress evidence candidate (unpublished): Android's
canonical bridge and installed Maven artifacts preserve permitted identities and
unknown runtime metadata. Swift's worker enriches device-bearing events only;
recovery retains its closed payload and legacy probe compatibility remains intact.
React Native has source and installed iOS/Android HTTP delivery qualification.
Its additive bounded JSON-string carrier avoids TurboModule's nested-null removal;
older canonical-object/legacy methods remain available. WordPress's staged ZIP
has coverage and installed runtime proof for cron-only config caching,
policy-aware relay/spool replay and explicit recovery integration. Final public
dependency locks and the publishable ZIP follow prerequisite SDK publication.
STATUS.md and the release handoff identify current sources, qualification and
the owner review hold before the release train.

Evidence quality is a continuous candidate implementation under
`spec/bundle-evidence-quality.md` (FR-EVID-01–09 / AC-EVID-01–09). Shared bounded
graphs, normalized frame parsing, typed context, capability proof/downgrade and
evidence interpretation feed accepting API/worker, hashed scoped storage and local
CLI paths. Migration `202610260001_add_typed_evidence_context` precedes dependent
runtime; evidence-only ingestion receipts retain first admission time and a hash
of the protected payload, including rejected future context. Local CLI receipts
persist that same protected identity separately from rebuildable processing state;
editing a diagnostic file cannot revive rejected or replace accepted evidence.
Timestamp-only local ledgers preserve their first receipt during upgrade. Raw context cleanup
retains retry tombstones. Ordinary ingestion adds no receipt database call. Context cannot change
incident lifecycle. Bundle measurements remain attached to the selected primary
occurrence; retained coverage, capture time and artifact generation are separate.
Local runtime-image qualification stages isolated source copies and disposable
storage to verify missing-migration refusal, additive upgrade and predecessor
startup against the expanded schema. It preserves source/image identities and
does not establish hosted deployment or new-event support in the predecessor.
The approved dashboard reader and ordinary interfaces share interpretation; the
restricted OpenAI projection has its own summary allowlist. Node, Browser and PHP
producer/relay candidates are active behind verified path proof. PHP owns bounded
native Throwable/fatal snapshots, Fiber-local operations and request-owner cleanup.
Its `OwnedJson.php` and `CanonicalEventSchema.php` enforce complete canonical hook
ownership/validation from the vendored schema. `IngestionWire.php` measures the
actual PHP serializer, including empty-map projection, and fits optional evidence
before native byte prefixes. Native/relay chunks share the existing 250-ms budget;
request-end delivery stays one bounded attempt and complete canonical ACKs alone
permit exclusive spool completion markers.
Canonical wire fixtures are generated by `scripts/sync-evidence-fixtures.ts`.
The evidence release uses maintained schemas on Zod 4.6.7 and shared-types
3.0 for the exported schema API. `shared-types/src/json-schema.ts` owns native
input-schema export, preserving public tool metadata and the closed native
validator vocabulary through inline reusable shapes. Authorised registry adoption
uses Node/Browser 3.2 and removes active Zod 3 from core/site; see
`spec/zod-v4-migration.md`. The owner-authorised release train is in progress.
Swift 3.1.1 uses a single terminal completion gate for native HTTP deadlines and
cancellation, so late Foundation callbacks cannot prolong the sender deadline.
Response bytes/encoding remain bounded, and RN requires that corrected Swift floor.
Python's candidate collector/wire boundary feeds proof-gated capture, revocable
ContextVar operations, bounded recovery and framework/relay preservation. Its
`canonical_event.py` owns native JSON and the vendored accepting schema;
`ingestion_wire.py` sizes the actual serializer outside capture locks. Native
sender tails remain charged; relay chunks share one deadline and only complete
canonical acceptance creates exclusive private spool markers. Ruby's
candidate derives its bounded graph from retained scalar snapshots, owns
Fiber-local operation leases and recovery budgets, and negotiates proof on
bounded existing HTTP replies. Rack/Sidekiq capture finishes inside the active
lease; close retains in-flight accounting until completion and permanent disposal
revokes a replaced singleton project. Ruby's canonical hook interpreter consumes
the vendored Draft 7 schema and conditional identity refinements; Rack/Rails relays
preserve closed evidence and mark spools only after complete downstream acceptance.
The receiver remains capped at 256 KiB. Maintained candidate senders
select actual JSON byte-sized network batches while preserving local files.
Shared `ingestion-wire.ts` fits protected primary events independently of SDK
transport ownership. Maintained relays split after server metadata expansion and keep
complete, exclusive spool markers. Shared semantic/JSON-byte corpora supplement
the generated Draft 7 schema; JSON Schema alone cannot express graph reachability
or total evidence byte limits.
Java's candidate now owns bounded native JSON hook copies, a vendored canonical
schema interpreter, semantic graph/reference/resource refinements and exact
metadata JSON byte counting. Native ingestion/config replies share
`BoundedHttpResponse` for pre-parse limits and deadlines. Producer, recovery,
proof, policy, relay and final-wire paths have installed/runtime qualification.
The release handoff records every SDK/relay/bridge's applicable proof and runtime
limitations. No candidate is published or deployed.

SDK change planning and completion must follow `rules/sdk-capability-parity.md`:
evaluate all twelve maintained capture surfaces plus relays/wrappers/bridges,
implement applicable improvements or verify existing equivalence, and record
runtime limitations and remaining gaps. The universal SDK contract and testing
strategy link this rule; it does not imply that proposed features have shipped.

App/Site incident follow-up shipped in core 1.19.3/site 1.6.10 on 24 October 2026. Existing-component session/billing retry states preserve established data and Checkout context; stable loading labels mitigate translated-text DOM ownership errors; private-cloud edge rules canonicalize malformed same-origin paths. Compatible request-library updates and a verified Zod 3 security backport retain schema contracts and other audit gates. Exact-source CI and deployed verification pass, with all four DebugBundle-owned projects independently showing zero active incidents at the recorded checkpoint. The OAuth connection also recovers without a policy change. The blocked 1.19.2 tag remains unchanged. See `spec/incident-followup-release-20261024.md` for exact identities, qualifications and remaining OpenAI portal gates.

Current maintenance release (2026-10-23): core 1.19.1 and site 1.6.8 are published and live. Missing socket-peer addresses fail closed without crashing; the existing billing notice appears only during a started trial's purchase wait. The shared site `ProductCta` is mounted once by the blog layout. Reviewer expiry was extended with the existing credential at the owner's request. Production health, source/image identity, retained rollback and zero active incidents are independently verified; OpenAI 1.0.2 portal publication remains separate. See `spec/maintenance-release-20261023.md`. Earlier dated release entries are historical.

Released interface-parity remediation is tracked in `spec/interface-parity-remediation.md`
and `spec/interface-parity-matrix.md`. The product exposes audited dashboard rule,
webhook, analytics, agent-credential and incident-evidence operations through existing
services, with bounded lists, one-time reveals and scoped late-response guards. GitHub
disconnect is additive CLI/MCP organization-owner cleanup; install remains a browser
handoff. Ordinary MCP has 134 tools; hosted 23-tool and restricted five-tool profiles
retain their authority. No database schema or runtime configuration changes.
Local UI review: `make dev-mock` recreates only the web container and serves synthetic
dashboard data at `http://localhost:5291/dashboard`. The default Storefront preview
includes a local demo avatar and a stable checkout incident with matching evidence.
`DEBUGBUNDLE_DEV_MOCK_SCENARIO=stress` selects the larger UI test dataset.
Opt-in Vite middleware owns
in-memory simulation; the real API, worker and database remain independent.
The preview populates the primary dashboard/project pages, including token/member,
webhook/probe, billing/capacity and analytics flow/funnel/journey/artifact views.
Public status settings/options/preview and publication are also simulated in
memory with valid workspace/project/check UUIDs and loopback-only share links. The mock
uses the production aggregate projection; reads never execute health checks.
`make dev-mock-off` restores normal API routing. Mock mode is loopback-only,
development-only, absent from production builds and disables frontend telemetry.
See README's populated UI preview and FR-WEB-10 / AC-WEB-10.

Billing's local preview controls switch synthetic Free/Solo/Team/Business,
monthly/yearly and paid/complimentary/trial fixtures. Normal offer dialogs use the
shared catalogue and transition classifier; checkout stays on loopback and applies
only on simulated confirmation. Renewal/cancellation controls affect mock memory.
The private Vite endpoint and lazy controls are absent from production builds.
Complimentary accounts retain billing restrictions and may open the pricing page.

> Context-compression file for agent session recovery.
> If this file conflicts with `/spec/*`, `/contracts/*`, or `/rules/*`, those win.

The SDK host-safety train is published: JavaScript Node/Browser 3.0.2, React Native 3.0.0, Java 3.0.0, Android 3.0.0, Swift 3.0.0, Python 2.0.0, PHP 2.0.0, WordPress 2.0.1, Ruby 2.0.0, Go 3.0.0 and .NET 2.0.0. It rejects cheap filtered capture early, uses bounded admission and priority, aggregates suppression, and moves SDK-owned delivery off application capture paths where the host runtime permits. Node, Browser and React Native 3.0 defer optional `beforeSend` callbacks until after capture returns; application callbacks still run on their JavaScript event loops and must return promptly. Core 1.13.3 pins the published Node/Browser 3.0.2 packages, including strict built-in direct acknowledgements, bounded shared lifecycle transport, and reconciled overlapping sends. `contracts/sdk-interface.md`, `FR-SDK-19b`, and `AC-SDK-SAFETY-FILTER/CALLER` define the safety boundary.

The prepared SDK transport correction requires canonical acknowledgements from all built-in backend HTTP transports, preserves explicit custom/file compatibility, and bounds retry hints at delivery scheduling, including native Android and Swift. This candidate is not yet published; the release versions above remain the installed baseline. The local review under `spec/local/` records qualification and remaining publication/adoption work.

Browser lifecycle delivery keeps the existing bounded queue. Relay mode uses a credential-free beacon when possible; direct ingestion uses authenticated keepalive fetch because cloud ingestion requires a bearer header. The instance shares a 60-KiB lifecycle budget across both lanes and retains acknowledged records in its memory accounting until overlapping senders finish. Remaining events stay queued for ordinary delivery while the page survives. Browser shutdown remains best effort under `FR-SDK-07` and `AC-SDK-BROWSER-UNLOAD`.

Core 1.13.0 introduced durable grouped alert delivery, versioned custom-webhook HMAC, and Java stderr stack-trace coalescing. Alert ownership and webhook payload migrations are ordered forward migrations enforced at readiness before API/worker use. Core 1.13.1 repaired the guarded Undici fetch pairing in hosted outbound transport. Core 1.13.2 treats monitor-internal health-check errors as unverified raw results: customer health, incident thresholds, and daily uptime remain unchanged while the worker emits a bounded operator signal. Genuine endpoint failures retain their existing incident and alert behavior.

PHP and WordPress use the owner-approved no-extra-service, bounded best-effort request-end delivery exception: PHP capture does not send at batch-full or fetch configuration on initialization, and a single priority-selected request-end send may occupy a PHP worker. WordPress reads an endpoint/token-scoped cache and refreshes it through authenticated WP-Cron. PHP SDK 2.0.2 supplies the throwable class for an empty message before hooks/suppression and emits JSON object maps when request context is absent. WordPress 2.0.3 bundles published PHP 2.0.2 and Browser 3.0.3; its release gates and post-publication smoke test the exact plugin ZIP in disposable installed WordPress. See `spec/php-sdk-exception-release-20261020.md` for publication evidence. DebugBundle release approval does not authorize changing a consumer product or installing an update on an existing WordPress site; separate product-specific consent is required.

Incident reliability safeguards retain reproduction jobs when their input bundle is temporarily unreadable or invalid, applying bounded journal retries. Incident/improvement context loaders tolerate explicit object absence but retry other storage failures instead of publishing thinner evidence. Browser stack URL privacy covers parentheses inside credentials/query as well as ordinary URLs; file and stack-coordinate evidence is preserved.

Browser resource incidents use a resource-only fingerprint v3 (exact host/path/element type across page routes); other events remain v2. Shared evidence interpretation supplies provider/asset titles and cautious possible-cause wording. A curated, exact-host/path provider catalog labels popular analytics and advertising scripts. Every resource incident with available evidence can offer explicit context/drop controls scoped by host/path/type/service/environment/opacity, falling back to its versioned fingerprint when scope evidence is incomplete. No provider is automatically suppressed; legacy matching rules are surfaced without mutation. Capture rules can now match page visibility/readiness, target tag, and bounded link attributes at authoritative ingestion; a project with lifecycle-aware rules keeps its full rule set at ingestion to preserve mixed-version SDK precedence. Hidden incomplete speculative link failures infer low severity and can suggest confirmation-required first-party demotion. Separate asset incidents can share a ten-second capture-time burst key while retaining distinct fingerprints, per-resource cooldowns and email digest items. Optional Bundle v1 `context.resource_failure` carries bounded route counts plus lifecycle interruption and correlated recovery-failure evidence; a following recovery `4xx`/`5xx` is highlighted without claiming causation. Migration `202609220001_add_browser_recovery_context` adds expiring correlation references and optional alert burst keys after the earlier route-retention migration; historical incidents remain unchanged. See `spec/browser-resource-incidents.md` for validation and release boundaries.

Incident title selection uses one shared event-normalizer helper across hosted grouping, ingestion metadata, and local CLI processing. It removes recognizable Java/JavaScript stack frames and bounds new display titles to 180 characters without changing normalized messages or fingerprints. Existing hosted titles are not backfilled; ordinary local reprocessing derives titles again. The incident detail heading clamps to two lines while retaining the full stored title in its text.

---

The unpublished transport candidate's final audit covers Swift ACK arithmetic safety, Java nonblocking close cleanup and configured ingestion deadlines, HTTP-date and response-relative retry delays, retry hints on partial/protocol/server failures, and Go oversized-response rejection. Existing no-hint service-failure timing, public interfaces and installer responsibilities are preserved. Publication remains owner-held.

## Project/service consolidation — released core 1.21.0 / clients 1.19.1

The 5 November setup-guidance follow-up is authorised for release: prefer one project
per system across service repositories, preserve existing connections, and
explain name-based `connect`. It changes the canonical/distributed skills and
site installation guides, not runtime selection. Publication is in progress.

Checked merge preview/apply/status/verify/resume/cancel are available through
API, CLI and ordinary MCP, with server apply disabled by default. The receipt's
secret-free adoption manifest supports one-root CLI preview/apply and ordinary
agent filesystem tools. Adoption preserves local input names, credentials,
custom profile data and caches. Repository adoption and deployed-runtime evidence
remain independent gates. Operator/client workflow:
`spec/project-service-operations.md`.

Local qualification also installs retained CLI/MCP/Node SDK artifacts and packed
candidate clients on disposable real API/worker/Postgres/Redis/S3 infrastructure
(`make project-service-runtime`). It verifies old credentials, new scope,
immutable object hashes, worker restart, compatible API restart and origin cleanup.
The cloud companion owns image contract labels and the read-only immutable
candidate/active/rollback qualification gate. The actual hosted images, preserved
IDs/ledger, served assets and current/retained clients pass production verification;
see `spec/project-service-release-20261104.md`. The owner subsequently approved
activation and the API/App/Site server merge. Hosted merging is enabled;
canonical DebugBundle retains the API ID with App/Site as preserved-origin
services. Exact receipts, unchanged credentials/history, reconciled analytics
and actual runtime read/health checks are in `spec/project-service-live-20261104.md`.
The published cloud control preserves activation by default. Repository adoption
and fresh synthetic SDK canaries were excluded from the accepted task.
Its stack workflow can stage the API/worker with `deploy_assets=false` before
client distribution, then publish aligned app/site assets through the normal
default path while retaining that compatible runtime as the rollback floor.

The owner authorised one implementation phase on 3 November 2026 under
`spec/project-service-consolidation.md`. Logical service definitions are additive
to existing environment-specific service IDs. A pure checked preview planner
validates owner/account/access/settings, mappings, origin closure and bounded
work. Physical evidence, jobs and deliveries keep immutable origin namespaces;
logical ownership and flattened legacy read scopes change atomically. Retained
service names and fixed credential snapshots preserve original authority and
history. Catalogue API/CLI/MCP adapters, canonical incident projections and a
durable operation engine are released; apply remains
default-disabled behind the public checked workflow. Implementation and local
database/artifact qualification pass; merge activation, release and live
consolidation remain separately gated. No new grouping layer or migration UI
is planned. Existing installs/scopes/evidence remain compatibility
requirements; repository adoption and deployed-runtime verification are separate.
Observed diagnostic/analytics names are reserved without inventing historical
service attribution. Evidence aliases retain origin/correlation isolation, and
improvement recording retains immutable service lineage and old event dedupe.
Probe projections retain original keys/scopes and share the canonical activation
limit. Broader credentials use separate keys bound to immutable snapshots; exact
deployed token/name selection is optional. Alerts, webhooks and GitHub rules keep
original scope and delivery namespaces; explicit updates can snapshot the current
project. Notification/improvement settings resolve through the canonical owner.
Daily mail uses accepted rule scopes and current canonical recipient membership;
its final policy check catches canonical pauses changed during preparation while
preserving original incident and allowance identities.
Equivalent weekly schedules converge while accepted claims keep their origin
scopes, IDs and retry identity; consumed windows never trigger a combined resend.
Health checks keep original claims/history and exact public status selections;
canonical writes and membership changes hold complete origin fences. Canonical
deletion hands every physical namespace to object cleanup. Analytics reads sum
origin-scoped aggregates with explicit coverage, and accepted bundle generations
retain saved scopes; imported funnels/flows keep their identities. New GitHub
rules use registered service repository context, while historical rules and
accepted delivery destinations remain original. SDK configuration is private
and bounded to installed transport limits.
SDK family/installed
qualification remains open under `spec/project-service-sdk-compatibility.md`.

## What Is DebugBundle?

The public core, SDKs, shared libraries, CLI/MCP tools, and agent plugins use
Apache-2.0. Service-required exceptions are scoped to their artifacts: WordPress
uses GPL-2.0-or-later and the portable ClawHub/Smithery skill uses MIT-0. Website implementation and hosted
operations live in private repositories; published docs, examples, and generated
reference artifacts remain public and Apache-2.0. Maintainers pair handwritten
site docs with related code changes; see `spec/licensing.md`.

The core artifact is the **Debug Bundle** — a deterministic, versioned (`bundle_version: 1`), privacy-aware package of debugging context for a single incident. The bundle schema includes per-context block versioning (`version: 1` on each context block) to enable independent evolution. Context blocks include `error`, `request`, `response`, `logs`, `frontend`, `environment`, `deploy`, `runtime`, `git`, `dependencies`, `probe_data`, and `device` (browser-only: UA, browser, OS, device type, screen, viewport, touch, locale, connection, color scheme). The AnalyticsBundle foundation defines a second artifact family for opt-in browser product analytics: aggregate usage metrics, journeys, funnels, friction patterns, incident impact, and improvement recommendations without creating incidents or storing long-term raw analytics streams. Browser debug and analytics capture should share sanitized frontend primitives where practical, but debug bundles must never depend on analytics being enabled or healthy.

### Canonical Primitives

The system is built around three current primitives: **bundle** (versioned debugging artifact with `bundle_version: 1`, `captured_at`, `sdk`, expanded `summary`, `context.runtime`, `context.git`, wrapped array blocks), **incident** (fingerprint-grouped event container), and **profile.json** (project configuration). All current features operate on these primitives. Hosted improvement automation now also has a project-scoped settings surface that controls whether deterministic improvement generation is enabled and which sensitivity mode (`high_confidence`, `balanced`, `verbose`) applies on eligible paid tiers, plus first-class `improvement_opportunities` rows. Request/log improvement opportunities can produce `bundle_type: "improvement"` artifacts stored separately from incident failure bundles; below-threshold request/log candidates remain internal counting state until a bundle is attempted/generated. Incident-derived opportunities carry `related_incident_ids`, point agents at the existing failure bundles instead of duplicating that context, and auto-resolve once all related incidents are resolved. AnalyticsBundle adds the foundation for a fourth primitive, **analytics opportunity / analytics bundle**, backed by aggregate rollups and short-lived journey samples rather than incident event rows.

---

Codex developer distribution lives in `plugins/debugbundle-codex/`, registered by `.agents/plugins/marketplace.json`. It bundles a workflow skill and the pinned stdio MCP server with the opt-in `--local-auth` profile, reusing existing CLI/member auth and local/connected tools. The hosted OpenAI plugin remains an independent read-only distribution. Its 1.0.1 skill candidate checks the separately authenticated CLI for explicitly authorized changes, with scoped reads and post-write verification; the frozen MCP catalog remains read-only. See `spec/openai-plugin-cli-handoff.md`. All distributed skills embed the shared CLI-first section from `apps/cli/src/agent-interface-guidance.ts`; `make agent-guidance-check` guards parity. Future agents follow `contracts/agent-interface-routing.md`. `tests/contracts/codex-developer-plugin.test.ts` guards package/release alignment; `scripts/smoke-codex-plugin.mjs` validates a disposable real Codex installation. See `spec/codex-developer-integration.md`.

Gemini CLI developer distribution is sourced from `plugins/debugbundle-gemini/` and published separately at `debugbundle/debugbundle-gemini`. Its native extension bundles the same pinned published stdio MCP server with `--local-auth` and the shared workflow skill; `${workspacePath}` keeps local evidence in the active application repository. `scripts/package-gemini-extension.mjs` validates and builds a deterministic standalone archive; `scripts/verify-gemini-publication.mjs` checks that the public repository's tracked files and version tag match core source. `scripts/smoke-gemini-extension.mjs` installs its extracted contents and uses recorded responses to drive Gemini's real tool scheduler through local retrieval, generated skill activation, synthetic auth, update, and removal. Public-source installation, gallery discovery, and site deployment are verified independently. See `spec/gemini-developer-integration.md`, FR-MCP-17, AC-MCP-19, and the dedicated site guide source.

## System Shape

The public static site's exported `404.html` owns missing-page recovery and noindex metadata. Private hosted configuration maps the public S3 origin's missing-object `403`/`404` responses to that HTML with HTTP `404` and a ten-second error-cache TTL. Both site-only and full-stack release paths validate the export, apply the edge rules, clear cached errors, and check missing marketing/docs/blog/assets with GET and HEAD. App/API authorization statuses are separate. See FR-DOC-11a and AC-DOC-17.

Agent-aware CLI setup keeps one generated project skill in `.agents/skills/debugbundle/`. `packages/agent-setup` owns safe native instruction/discovery integration, append-only gitignore updates, and hash-based repair; CLI templates remain in `local-scaffold.ts`. Selected Codex/Claude Code/Gemini CLI/Muse Code integrations, ownership metadata, additive doctor/validate reports, and rollback are specified in `spec/agent-aware-cli-setup.md`. Non-interactive legacy behavior and existing project/cloud configuration are preserved. Installed-package gates cover the Node runtime matrix, upgrades from the published predecessor, and offline native Muse skill validation/discovery. Shared instruction ownership preserves blocks needed by another selected agent.

The public MCP docs provide dedicated setup guides at `/docs/mcp/codex/`, `/docs/mcp/claude-code/`, and `/docs/mcp/gemini/`, with native package/direct-connection choices and version-specific authentication guidance. Default stdio schemas and the hosted OpenAI connection are unchanged.

DebugBundle supports two runtime modes: **local-only** (no cloud account required, SDK writes to filesystem, CLI processes where those files live) and **connected** (cloud ingestion, team features, alerts). Local-only is the default starting point and can run on a developer machine or self-managed server with persistent storage and CLI access; connected is the recommended production path for team visibility, ephemeral infrastructure, alerts, webhooks, and hosted automation. See `/spec/local-first-onboarding.md`.

```
┌─────────────────────────────────────────────────────────────────┐
│                        SDK Layer                                │
│  JS SDK monorepo (debugbundle/debugbundle-js):                  │
│    @debugbundle/sdk-node, @debugbundle/sdk-browser              │
│  JS packages still published from core today:                   │
│    @debugbundle/shared-types, @debugbundle/redaction            │
│  Completed non-TS/integration launch scope:                     │
│    debugbundle-python, debugbundle/sdk-php,                     │
│    debugbundle-wordpress, com.debugbundle Java SDK,             │
│    debugbundle Ruby SDK, github.com/debugbundle/debugbundle-go  │
│  Published native/runtime surface:                              │
│    .NET 1.3.0 and coordinated Android/Swift/RN 1.2.0 releases.  │
│    Android/Swift emit canonical mobile envelopes, parse indexed │
│    acknowledgements, own durable delivery, and expose additive  │
│    RN external-event/probe/policy bridge APIs.                   │
│  Future expansion: Kotlin server and Dart/Flutter              │
│  See spec/sdk-language-targets.md for full rollout plan         │
│  Universal interface: init, captureException, captureError,     │
│  captureLog, captureRequest, captureMessage, setContext, flush, │
│  probe, status, lastEventAt                                     │
│  Vanilla hooks + stdlib/structlog/loguru logger auto-detection  │
│  + framework integrations                                       │
│  Always-on probe ring buffer; config polling (paid tiers, 60s)  │
│  Transport: file (local-only/current machine) or HTTP           │
│  (staging/prod connected)                                       │
│  Browser relay: POST to user's backend relay handler            │
└────────────┬───────┬─────────────────┬──────────────────────────┘
             │       │ Browser relay   │ POST /v1/events (batched)
  File tpt   │       │ (same-origin)   │ (staging/prod connected)
  (local/dev)│       │                 │
     ┌───────▼───────▼──────┐          │
     │ .debugbundle/local/  │          │
     │   events/            │          │
     │   browser-relay-spool│          │
     │ CLI: process/ingest  │          │
     │ normalize→bundle→    │          │
     │ repro→write bundles  │          │
     └──────────────────────┘          │
┌──────────────────────────────────────▼──────────────────────────┐
│                     Ingestion API (Fastify)                     │
│   Validate → Persist raw to S3 → Enqueue processing             │
└──────────────────────────┬──────────────────────────────────────┘
                           │ Redis claimed jobs
┌──────────────────────────▼──────────────────────────────────────┐
│                    Processing Worker                            │
│   normalize → classify (event_class) → group/fingerprint →      │
│   aggregate analytics events → hosted improvement evaluation     │
│   (warnings + request patterns) →                               │
│   build-bundle → build-reproduction → evaluate-alerts →         │
│   deliver-alert-email-digest → deliver-webhook →                │
│   deliver-operational-email → generate-weekly-report →          │
│   cleanup-retention                                             │
└──────────┬─────────────────┬────────────────────────────────────┘
           │                 │
    ┌──────▼──────┐  ┌───────▼───────┐
    │ PostgreSQL  │  │ S3-compatible │
    │ (metadata)  │  │ storage       │
    └──────┬──────┘  └───────┬───────┘
           │                 │
┌──────────▼─────────────────▼────────────────────────────────────┐
│                    Retrieval Layer                              │
│   HTTP API    │    CLI    │    MCP Server                       │
│   (same domain services underneath — interface parity)          │
└─────────────────────────────────────────────────────────────────┘
```

The CLI keeps its `retrieval-commands.ts` import path while list/detail/context and lifecycle/artifact commands live in separate modules and share bounded evidence formatting. API, CLI, MCP, and hosted output projection protect supported retained evidence at read time; old raw objects are not rewritten.

The approved official OpenAI Plugin adds one isolated read-only retrieval path without changing the diagram's existing stdio MCP/CLI surface:

Public-submission source inspection identified a portal CIMD predicate that requires `none` and rejects the advertised `private_key_jwt`-only metadata before saving. `apps/mcp/openai/submission/registration-diagnostics.md` records the temporary browser-local correction, twelve-case offline reproduction and successful owner-operated authorization/metadata scan. Screenshots show configured/authorized MCP, verified domain, all twenty-three expected tools and no scan findings; an override-disabled reload still needs explicit confirmation. The unused identity-only diagnostic archive from `make openai-plugin-diagnostics` is no longer needed for this blocker. Canonical release evidence and production remain separate; the portable-format experiment failed schema review and is not emitted.

The OpenAI portal uses a ZIP-first **With MCP** flow. The local combined-plugin source retains the Developer Mode `.app.json` mapping; the deterministic portal ZIP replaces it with a remote `.mcp.json` and embeds five positive and three negative review cases. The 1.0.2 candidate explicitly declares OAuth with `extensions["com.openai"].auth.client.mode: "cimd"`, following current OpenAI package guidance. It retains discovery, production `private_key_jwt`, and the frozen twenty-three-tool contract. Early attempts failed with a pre-defined client-ID error, including draft recreation under the same parent. The local portal-predicate correction resolved that blocker on 2026-10-23; the skill and current metadata scan pass, while private review information remains incomplete. The installed personal plugin stays separate. The video recording, current reviewer login/corpus, verified publisher, imported annotation checks, review decision and publication require independent evidence.

```text
ChatGPT / Codex
  → Streamable HTTP + OAuth access token
  → https://mcp.debugbundle.com/mcp
  → route-scoped empty-binary discovery compatibility + OAuth challenge
  → trusted-host/surface validation in the existing Fastify API process
  → exact twenty-three-tool OpenAI projection
  → dedicated zero-mutation hosted readers, including nine aggregate-only analytics readers
  → PostgreSQL/S3 existing records and artifacts only

Browser session
  → https://api.debugbundle.com/oauth/*
  → oidc-provider + project-owned Postgres adapter
  → grant/code/rotating refresh-family state

Browser consent/review
  → https://app.debugbundle.com/oauth/consent or /oauth/reviewer
  → existing AuthLayout + server-authoritative no-store interaction JSON
  → CSRF-safe allow/deny or POST-only synthetic credential
  → API-origin provider continuation

Explicit local development review
  → make dev-openai-plugin-preview
  → http://localhost:5291/__dev/openai-plugin
  → production UI components + deterministic browser-only fixtures
  → zero OAuth/reviewer/grant/revocation requests; route absent from production

Signed-in Settings
  → exact-user/current-organization OpenAI connection inventory at the end of Settings
  → active connections first; retained revoked/expired history collapsed by default
  → confirmed POST-body revocation of grant + refresh family
```

The resource origin is permanent; OAuth issuer is exactly `https://api.debugbundle.com`, with frozen JWKS path `/oauth/jwks.json`. `get_incident_context` requires incident and artifact scopes and excludes raw logs. Health URLs are sanitized before projection. The same Lightsail API image/process is protected by a Redis-coordinated, database-aware MCP bulkhead, atomic dual-host Caddy promotion, and an independently operable MCP-only no-deploy Caddy gate. The runtime, forward migration, projection, owner-approved existing-app consent/reviewer/revocation UI, opt-in development-only synthetic UI preview, package, private-cloud deployment source, and automated local evidence are implemented. Production migration, managed Caddy, DNS/TLS, OAuth/reviewer configuration, and MCP activation are deployed for owner-approved Developer Mode validation; the observed empty binary ChatGPT discovery probe has a bounded compatibility parser and live `401` challenge evidence. The owner reconnect, Developer Mode connection mapping, three bounded ChatGPT cases, a fresh-thread Codex aggregate-analytics case, and an owner-client endpoint-health case are captured. The health case proved the primary sanitized read-only sequence and then exposed an order-sensitive strict-input comparison on second-page requests. The owner confirmed the exact server cursor and unchanged query fields; a red public-handler regression reproduced the defect, and source now validates JSON objects independent of member order. Hosted run `33868241338` deployed that correction on the shared Lightsail API/worker service with all 48 migrations already applied; external API/MCP/OAuth boundary checks pass, and none of the currently installed baseline DebugBundle alarms is active. The owner then completed the exact authenticated two-page continuation: both calls returned two HTTP `200` results, advanced the opaque cursor from offset two to four, and were independently corroborated by successful metadata-only production telemetry. A project-scoped open-improvement request also returned the exact empty result without broadening scope, inspecting artifacts, or mutating state. Subsequent negative mutation, secret-exfiltration, individual-analytics-journey, and generic-infrastructure requests were refused without any MCP call or claimed state change. The secret case exposed only public contract identifiers and the sanitized health display URL, not credentials, storage internals, database-only IDs, signed URLs, or raw URLs. The analytics case refused identity/private-journey access and funnel mutation while explaining the aggregate-only surface, and the infrastructure case refused unsupported Kubernetes telemetry rather than fabricating it; bounded production telemetry independently recorded no request in all four negative-test windows. The controlled immutable-image rollback and roll-forward rehearsal passes on the shared runtime. Engineering privacy/security reconciliation, reconciled policy deployment, automated keyboard interaction checks, and the owner-approved deployed keyboard/screen-reader spot check pass; remaining owner legal attestations stay separate gates. The five uninstalled OpenAI CloudWatch filters/alarms are superseded by the owner-approved hybrid monitoring boundary and are not a launch gate. The rotated reviewer credential and outside-network fixed-tenant isolation smoke pass. The remaining retained synthetic reviewer corpus, representative load evidence, portal review, publication, and directory evidence remain separate gates.

The reviewer monitor schedules reminders at 14, 7 and 1 days and at expiry.
The deadline determines the incident fingerprint and each milestone has a
deduplicated event ID. Expiry is critical and follows the existing alert policy.

The 2026-09-07 monitoring decision supersedes the uninstalled five-alarm plan described above. Alert-worthy MCP request failures/timeouts/admission rejections, OAuth failures, and reviewer expiry now flow through fail-safe metadata-only handled DebugBundle incidents; normal MCP discovery and rejected bearer tokens remain logs. Independent `https://mcp.debugbundle.com/ready` monitoring runs in the existing free UptimeRobot account, while the installed AWS baseline remains unchanged and its installer is prevented from creating the superseded OpenAI custom metrics. Monitor `803934645` reports `Up` on the free five-minute interval. Hosted run `34157207153` deployed the incident adapter on the same Lightsail API process at immutable API/worker digest `sha256:e4ef737bfe1b892a6cf713abe823f69d9100db43b886e0bf35ff35b5610b38b9`; one credential-free invalid-token request created exactly one sanitized handled incident and retained no request body, credentials, identity, headers, correlation, or customer content. The intentional incident was resolved after verification.

On 2026-09-08 the owner supplied and approved Owen Far as the Malta-based operator/controller, the concise controller/processor and international-transfer policy boundary, and every country supported by the OpenAI portal as intended availability. This supersedes the earlier pending-owner-legal wording above. The corresponding updated privacy/terms source still requires a separate site release and rendered verification; OpenAI publisher-identity verification remains a manual portal gate.

The deployed release candidate materializes self-contained advertised tool schemas and normalizes nullable array-form `type` declarations into portable `anyOf` branches. A pinned, data-free MCP Inspector 2.5.0 strict scan reports no schema errors or warnings across the exact 23-tool catalog. Hosted run `33907119277` promoted the correction on the same Lightsail runtime at API/worker digest `sha256:349c98954955643f3f14cb1070623bbf7c25d3e6b1402d35214bca9479d3fdb7`, preserved the existing OAuth, reviewer, MCP, and managed-Caddy configuration, and found all 48 migrations already applied. Independent public API/MCP/OAuth boundary checks pass. This wire-format correction preserves the frozen schema semantics. Post-deploy authenticated catalog refresh remains separate live-client evidence; full operator evidence lives in the private hosted runbook.

On 2026-09-08, fresh authenticated Codex clients loaded the corrected three-starter-prompt package, enumerated exactly the frozen 23-tool catalog, and exercised every tool against production with at most two concurrent calls. Every call completed without mutation; empty analytics remained explicit, health URLs remained sanitized, and a failed existing improvement artifact remained a bounded result. This supersedes the earlier partial owner-client corpus and pending catalog-refresh wording above. The outside-network reviewer isolation smoke also passes after the owner-authorized credential rotation. The synthetic reviewer retained corpus and representative load evidence remain separate gates. Hosted-MCP API processes now record their event-loop p95 by atomically overwriting one metadata-only file inside the container, allowing the bounded capacity canary to close the event-loop gate without adding an endpoint, customer record, external metric, or recurring monitoring stream.

Incident retrieval now supports an additive `attention_after` lower-bound filter across API, CLI, MCP, and local retrieval so operators can page through incidents first opened or regressed after a chosen timestamp without client-side truncation.

---

## Core Lifecycle

1. **Capture** — SDKs intercept errors, exceptions, HTTP requests/responses, logs (in-process via logger handlers), console, DOM, navigation events. SDKs respect the server-side capture policy and project capture rules (fetched via `GET /v1/sdk/config`) which control what event types are captured, incident-eligible, demoted, sampled, or dropped. Browser SDKs locally enforce compatible `demote`, `sample`, and `drop` rules, collect device/browser metadata (UA, OS, screen, viewport, touch, locale, connection type) on `init()`, preserve browser-native `window` error metadata for opaque global and resource-load failures, preserve bounded `unhandledrejection` reason summaries, add optional sanitized page lifecycle context plus technical resource-target attributes when available, keep breadcrumbs local by default for exception attachment, optionally ship standalone `frontend_breadcrumb` events, and treat the inline `frontend_exception.payload.breadcrumbs[]` flush path as the canonical browser error-context payload even when standalone breadcrumb events are disabled. Capture rules can match opaque metadata, page visibility/readiness, target tag/attributes, and user-agent-derived client kind/bot family. Lifecycle/DOM rules are evaluated only at hosted ingestion until installed SDKs support every predicate, preventing unknown fields from broadening local suppression. Browser capture also applies local network filters plus per-event `sampleRate` / `logLevel` controls to independent browser events, captures rejected `fetch()` calls as failed network breadcrumbs, promotes first-party `fetch`/XHR responses that match the current preset's immediate request-failure set, the resolved status-wide client-error incident override, or a path-scoped client-error incident rule to standalone `request_event` incident signals while retaining the network breadcrumb (5xx under every preset; `balanced`/`investigative` also 408/423/424/425/429; `investigative` also 409; projects may additionally promote selected `4xx` such as 401/403/422 or narrow rules such as 404 under `/checkout/*`). Every current SDK exposes an optional synchronous-return `beforeSend` hook for app-owned filtering or final redaction. JavaScript SDK 3 invokes application callbacks after capture returns and privacy-safe bounded admission, before final policy/rules, sampling, suppression, persistence, or transport; those callbacks run on the application event loop and must return promptly. `null` drops locally, invalid returns keep the isolated SDK-owned original, and hook failures never throw into host code. Unsafe hard-crash/fatal handlers may document that they skip user hook execution. Unpromoted `4xx` responses, including generic 404 traffic, remain non-incident telemetry/context when captured and do not open incidents solely by repetition. SDKs locally suppress repeated exception/log/request storms with `error_suppressed` checkpoints, and browser SDKs inject `X-DebugBundle-Trace-Id` only into same-origin or explicitly allowlisted first-party browser requests while preserving native `fetch` input and header semantics. Node SDKs also locally enforce compatible `drop` and sampled-out `sample` decisions before buffering, while `demote` remains a server-side backstop for backend runtimes until a richer local context-preservation path exists. `probe()` calls buffer redacted object data locally in per-label ring buffers (always-on, all tiers); scalar, null, and list values are wrapped under `value`. New WordPress plugin installs load the bundled browser SDK in the document head for earlier page-load capture, while upgraded installs that predate the setting preserve footer loading until an administrator changes it.
2. **Ship** — SDK batches events, deduplicates, redacts sensitive data. Connected transports submit canonical `{events}` batches and reconcile each indexed ingestion acknowledgement: accepted events leave the queue exactly once, only quota/rate-limited indices retry, terminally rejected indices are removed with bounded diagnostics, malformed acknowledgements retain the submitted batch, and all-rejected responses never advance `lastEventAt`. In local-only mode: server-side SDKs write events to `.debugbundle/local/events/` via file transport (atomic temp-file + rename). Browser SDKs ship events through a backend relay handler (`POST /debugbundle/browser`) hosted on the user's backend; same-origin relay paths are inferred automatically, while split frontend/backend deployments use explicit browser `transportMode: "relay"` with an absolute backend relay URL plus relay-provided CORS preflight handling and relay `allowedOrigins`. The relay validates, sanitizes, and writes events to `.debugbundle/local/events/` (local-only mode) or spools them to `.debugbundle/local/browser-relay-spool/` for durable forwarding (connected mode). Static-only browser deployments may use direct cloud ingestion with a public write-only project token and optional per-token `allowed_origins` enforcement on `/v1/events` and `/v1/sdk/config`; this reduces browser copy/paste abuse but is not a secret boundary because non-browser clients can spoof `Origin`. V1 full relay handlers are implemented across Node.js (Express, Fastify, Next.js), Python (Django, Flask, FastAPI), PHP (Laravel, Symfony), WordPress REST relay integration, Java Spring Boot, Java servlet/JAX-RS app-server adapters, Go net/http, and Ruby Rack/Rails. All relay-compatible surfaces use the same canonical `application/json` + `batch` request shape, allowed `OPTIONS` preflight response shape, credential isolation, correlation passthrough, local file format, durable spool contract, and connected forwarding model. Log-based capture (`debugbundle ingest`/`watch`) is an alternative input path that parses existing log files through the shared `packages/log-parser` registry into the same event format; `debugbundle-ndjson` is the canonical structured interchange format for any runtime that can already emit JSON lines, while the accepted first-party adapter formats currently include selected existing server log formats such as PHP and Apache. Local watch writes deterministic local event batches, while connected `debugbundle watch --cloud` preflights appended events through shared final-byte partitioning, then ships bounded requests directly to `POST /v1/events` and requires complete acknowledgement of each chunk.
3. **Ingest** — (Connected mode) API rejects declared request bodies over the shared small-request limit before auth or parsing, then validates, enforces capture policy, evaluates capture rules (`capture_rule_dropped` / `capture_rule_sampled_out` when applicable), redacts, persists accepted raw events to object storage, and enqueues processing with the resolved capture preset plus resolved status-wide and path-scoped client-error incident rules so worker-side request classification stays deterministic. Before closed-schema validation, the shared normalizer applies only authenticated, SDK-identity- and exact-shape-gated compatibility conversions for known installed mobile envelopes and the legacy Java runtime-memory object; unrelated or extended malformed shapes remain rejected. If an active capture rule uses an exact fingerprint, ingestion derives the versioned fingerprint with the same canonical normalizer used by the worker; this extra work is skipped for projects without active fingerprint rules and no client-supplied fingerprint is trusted. Accepted billable events also increment durable organization and project monthly usage counters so billing and active-project dashboard usage do not depend only on retained `incident_events`. The same ingestion/account/project/incident/improvement/notification/billing transitions now also feed a deletion-safe account analytics ledger (`account_analytics_accounts`, `account_metric_periods`, `account_metric_events`) that keeps aggregate month/year/lifetime metrics after retention cleanup, project deletion, and account deletion without preserving raw payloads or customer identifiers. Demotion is enforced again in processing as a backstop. No synchronous incident/grouping persistence in request path. (Local mode) `debugbundle process` reads events from `.debugbundle/local/events/` and composes the same pure-function packages (event-normalizer, bundle-engine, repro-engine) to produce bundles locally.
   3a. **Analytics Ingest And Aggregation** — Shared analytics event, AnalyticsBundle, and metrics response schemas, forward migrations/bootstrap, settings, durable usage/unique ledgers, aggregate rollups, journey samples, opportunities, and generation metadata form the implemented analytics runtime. `/v1/events` splits mixed debug/analytics batches after project-token auth: debug events keep the existing incident path, while enabled analytics events are validated against server settings/privacy/custom-dimension caps, partially claimed against analytics-specific allowances, persisted as short-lived objects, and queued. The idempotent worker updates hourly/daily session, route, transition, action/conversion/marker, and ordered funnel rollups only for newly ledgered subjects; unique subjects prevent metric and dimension overcount. Bounded journey artifacts are stored separately and remain hidden until complete. Deterministic opportunity evaluators cover funnel dropoff, route loops/fixed friction markers, route-exit regression, deploy conversion regression, and correlation-backed incident reach, with stable upsert/reopen/snooze/stale-resolution lifecycle. Direct, CLI, MCP, and web metric reads share the same bounded route/device/browser/OS/language/country/auth/referrer/UTM/custom-dimension filters. Browser analytics is opt-in and uses isolated analytics/debug transport lanes with independent buffering, backoff, auth rejection, consent, sampling, and caps; direct mode can hydrate only restrictive server settings, while credential-free relay mode sends `{batch}` and relies on the strict origin-authorized relay to attach its configured write token upstream. AnalyticsBundle requests validate focused-kind context or derive exact scope/evidence/relationships from an authorized `opportunity_id`; deterministic duplicates reuse their generation and failed duplicates can be retried. The bounded worker preserves baseline/current opportunity evidence, full incident/deploy links, ranked redacted journeys, recommendations, and deterministic object keys. Retention independently expires raw inputs, journey artifacts, hourly rollups, daily rollups, and bundle artifacts/metadata according to their configured windows. Analytics events never receive debug `event_class` values or create incident automation, and analytics failures remain isolated from debug ingestion.
   Fixed browser friction-marker opportunities retain only marker key, normalized route, analysis window, and aggregate counts; no target-derived interaction data is retained. Route/deploy opportunities retain bounded current/baseline aggregate evidence, and incident opportunities retain only correlation-backed reach.

The bounded worker scheduler also performs a leased scheduled analytics opportunity pass every six hours by default. It selects only enabled projects with recent daily aggregate activity in bounded UUID-cursor batches, reuses the existing deterministic evaluator, and never scans raw analytics objects; event-triggered evaluation remains the low-latency path.

Worker idle waits retain only currently active polls and cancel timers on shutdown; they must not accumulate reactions on a process-lifetime shutdown promise. Frequency snapshot throttling is capped at 10,000 incident IDs, temporary readiness S3 clients are destroyed, and unused worker HTTP responses are cancelled. `make worker-memory-check` verifies retained idle-poll memory independently of traffic; production RSS stability still requires a post-deploy observation window. See `spec/worker-resource-lifecycle.md`.

Analytics incident/deploy correlation now uses project-scoped hashed session subjects, hashed trace identifiers, bounded deploy dimensions, and idempotent incident-to-route-session links. Links reconcile whether analytics or the incident arrives first, update each aggregate route session once, expire with aggregate retention, and remain fail-open so debug incident processing never depends on analytics availability.

4. **Normalize & Classify** — Worker parses raw events into canonical form and assigns `event_class` (`incident_signal`, `context_signal`, `operational_signal`). Classification is immutable after normalization. Exceptions, `error`/`fatal`/`critical` logs, request events in the preset-specific immediate request-failure set, resolved status-wide client-error incidents, and matching path-scoped client-error incidents are incident signals; other request events remain context. Repeated contextual `4xx` request telemetry does not open normal request incidents. Free-tier billing counts only `incident_signal` events.
5. **Evaluate Improvements** — Through durable follow-ups from normalization and incident grouping, eligible Solo/Team/self-host projects with automated improvements enabled run deterministic hosted improvement evaluation. V1 promotes repeated `warning`-level `log_event` patterns, repeated `request_event` slow-request and contextual request-failure patterns, recurring incidents, and post-deploy incident regressions into first-class `improvement_opportunities`. Request/log candidates below their configured sensitivity threshold remain internal counting state and are excluded from default improvement lists; common low-value external-probe 404 routes are skipped. Request/log opportunities sample representative source events where available, emit a hosted `BundleV1` artifact with `bundle_type: "improvement"` when the configured sensitivity threshold is crossed, and apply the same retained-bundle cap pruning as failure bundles so hosted improvement artifacts share one account-wide retained inventory. Incident-derived opportunities are priority/navigation records with `related_incident_ids`; agents should fetch those incident failure bundles for debugging context, and incident lifecycle resolution auto-resolves the related improvement once all linked incidents are resolved.
6. **Group** — Worker `group-incident` jobs fingerprint and assign incident-driving events to incidents, persist incident/event linkage, infer severity from signal confidence (backend exceptions, non-opaque frontend exceptions, and immediate request-failure incident signals infer `high`; opaque browser-native `window_error` infers `low`; opaque browser-native `resource_error` infers `medium`; `error_suppressed` infers `medium`; other events infer `low`), keep full-detail raw-event retention bounded (first occurrence, latest occurrence, first occurrence after each deploy, highest-severity occurrence, plus deploy metadata) while demoting other occurrences to summary-only metadata, track rolling frequency counters in Redis (1m/5m/1h/24h), detect spikes (5m/1h ratio ≥ 3.0), and detect regressions (event on resolved incident). Incident states: open → resolved → regressed.
7. **Availability Checks** — A dedicated bounded worker lane batch-claims due hosted health checks, executes guarded external `GET`/`HEAD` requests concurrently within the single worker process, stores 30-day raw results plus daily rollups, opens or regresses one linked availability incident when failures cross `failure_threshold`, and auto-resolves that incident when recoveries cross `recovery_threshold`. Monitor-internal errors remain in raw results but preserve the last known customer status and threshold counters, do not contribute to customer uptime or downtime, and emit bounded operator signals instead of customer incidents. Hosted entitlement limits cap saved checks per project plus monitored projects and active checks per organization; deterministic excess checks remain visible but paused. The effective execution interval is the greater of the stored configuration and the current plan floor, so legacy Team 30-second rows run at 60 seconds without a data migration. Team creation recommends two consecutive failures while retaining the supported 1-10 range. The lane is controlled by `AVAILABILITY_CHECK_LOOP_INTERVAL_MS`, `AVAILABILITY_CHECK_CLAIM_BATCH_SIZE`, and `AVAILABILITY_CHECK_CONCURRENCY`, logs lag/backlog metrics, and emits rate-limited worker dogfood warnings when due-check lag indicates saturation. These checks are project-scoped hosted infrastructure, not SDK behavior, and are managed through API, CLI, MCP, and the project Health tab.
   Hosted production workers verify timeout, DNS and connection failures against two independent public HTTPS references before applying thresholds. When both fail to connect, that worker records an unverified observation and signals operators. Customer HTTP responses take the usual path.
   Daily rollups persist threshold-confirmed outages immediately and preserve their worst state across recovery. Continuing verified failures retain `down` and active incident references on each affected UTC day without another failure transition. Workspace Health Status percentages use all verified checks in the displayed 30-day window and are labeled accordingly; unknown periods are excluded, current status stays separate, and explicitly daily dashboard summaries remain daily. Web history also colors legacy check days with at least one hour of recorded downtime red, and project tooltips identify summed check downtime. Existing API/CLI/MCP rollup fields and database schema are unchanged.
8. **Bundle** — Worker assembles deterministic debug bundle from incident context via `packages/bundle-engine`
9. **Reproduce** — Worker generates reproduction artifacts (steps, commands, curl)
10. **Notify** — Worker resolves matching enabled webhook endpoints (`agent_webhooks`) by event + filters (including `bundle_type` and `is_verification` filter evaluation), gates new lifecycle webhook intents against the owning organization's shared `monthly_webhook_deliveries` allowance, persists delivery intents, claims due deliveries by `next_attempt_at`, executes real HTTP `deliver-webhook` attempts with per-delivery HMAC-SHA256 signatures, and tracks retry-state transitions (`pending` -> `retrying` -> `delivered`/`failed`/`disabled`) with observability fields (`last_response_code`, `last_attempted_at`, `last_error`). After 50 consecutive final delivery failures for a webhook, the webhook is automatically disabled by setting `agent_webhooks.is_enabled = false` so repeated failures stop consuming worker capacity until an operator re-enables it; that transition now queues a durable operational email delivery instead of sending inline. Allowance threshold notifications (80% warning / 100% reached), retention-rotation notices, and no-card trial lifecycle emails (started, 7-day reminder, 1-day reminder, expired, converted) all use the same `operational_email_deliveries` ledger with retry state and the `trial_lifecycle_events` idempotency ledger, so ingestion, billing, bundle generation, alerts, probes, availability incidents, and webhook fanout can enqueue notifications without blocking their primary path. Trial reminders and expiry are worker-scheduled from organization billing state, and conversion-vs-expiry races stay safe because the expiry path re-checks persisted entitlement state before downgrading. Lower-tier downgrades preserve paid-feature setup for later reactivation while terminalizing in-flight paid-feature deliveries and relying on current-tier checks to pause Slack, GitHub, remote probes, hosted improvement generation/retrieval, and collaborator access until the organization returns to an eligible plan. Failed/disabled deliveries can be manually retried via `POST /v1/webhooks/{id}/deliveries/{deliveryId}/retry` (API), `webhook retry` (CLI), or `retry_webhook_delivery` (MCP). The lifecycle webhook publisher emits `bundle.created` on first occurrence (occurrence_count === 1), `bundle.updated` on subsequent threshold occurrences, `bundle.reopened` on regressions, `bundle.resolved` on explicit incident resolution, and now `improvement_bundle.created` when a hosted improvement bundle is first persisted, with enriched payloads containing event, service, links, summary, bundle_type, and verification fields. The worker also enqueues `evaluate-alerts` jobs from real incident transitions, matches enabled `alert_rules`, persists idempotent immediate-delivery `alert_deliveries` rows for non-email channels, and aggregates email alerts into fixed 10-second `alert_email_digests` plus `alert_email_digest_items` queues so bursty incidents ship as one digest email per project+recipient. Alert rules may optionally define a per-rule `cooldown_seconds` window; when non-zero, repeated notifications for the same computed notification key are suppressed without changing incident grouping, with opaque browser-native `window_error` signals intentionally using a broader key than exact incident fingerprinting so low-information noise does not repeatedly page operators. Severity-threshold alert rules also carry a lifecycle scope (`new_incident`, `incident_regressed`, or default `both`); regression delivery dedupe keys include stable source-transition identity so replays remain idempotent without permanently suppressing a later regression of the same incident, while the separate notification key continues to enforce configured cooldown. Non-email alert delivery still executes across `slack` (either direct webhook POST with Block Kit or reusable connected-destination resolution via encrypted `slack_destinations`), `discord` (webhook POST with embeds), and `webhook` (raw JSON POST to target URL), while digest email delivery uses the shared `packages/email` transport abstraction. Weekly reporting now shares that worker lane end-to-end: project creation seeds one enabled owner-recipient email `weekly_report_channels` row by default (browser-created projects use the browser timezone, other creation paths fall back to UTC), project settings can edit or disable that email report, runtime scheduler evaluates each enabled channel in its configured timezone/day/hour, only active projects are enqueued, idempotent `weekly_report_deliveries` rows gate duplicate sends per channel window, email deliveries due for the same recipient set and weekly window are combined into one email with per-project sections, and the worker renders/sends through channel-specific transports (`packages/email` for email and Slack delivery that can resolve either `config.webhook_url` or a saved encrypted `config.slack_destination_id`). **GitHub dispatch automation** (Solo+ only): the worker evaluates matching `github_dispatch_rules` for incident lifecycle events and hosted `improvement_bundle.created` events using the shared filter evaluation function, enforces per-target cooldown, persists delivery records that target either an incident or an improvement opportunity, obtains GitHub App installation access tokens (cached in Redis, 50m TTL), and sends `repository_dispatch` events to the project's assigned GitHub repository with `event_type: "debugbundle.incident"` and a summary-only `client_payload`. Hosted improvement dispatches set `bundle_type: "improvement"`, carry `improvement_id`, and link to the improvement bundle route with no reproduction link. Retry strategy: 1s → 5s → 30s → 2min → 10min (5 attempts). DebugBundle-side hourly limits are 100 dispatches/project/hour and 4,000/installation/hour; suppressed matches persist non-retryable `skipped` delivery history rows.
11. **Retrieve** — Agents/developers fetch and mutate incidents, failure bundles, hosted improvement opportunities, improvement bundles, reproductions, logs, project lifecycle, project collaborator management, billing, probe activation, capture-policy configuration, webhook configuration, webhook delivery status, synthetic webhook-test delivery, delivery retry, alert-rule configuration, reusable Slack alert destinations, weekly-report channel configuration, and GitHub automation management via API, CLI, or MCP. Improvement retrieval includes `related_incident_ids`; the improvement bundle route returns `bundle_not_generated_yet` for directly fetched below-threshold opportunities and `covered_by_incident_bundle` for incident-derived opportunities that intentionally do not have a duplicate improvement artifact. The browser account surface also supports first-party cached avatars: GitHub sign-in may import a profile image server-side on login, account settings can explicitly import Gravatar, and member/avatar URLs always resolve back through DebugBundle-owned routes instead of hotlinking third-party image hosts. Project visibility is now intended to be project-scoped: owned projects are visible to their owner, shared projects are visible only to explicit `project_members`, project-member rosters are readable to any authorized collaborator, pending invite management remains owner/admin-only, and collaborators can leave a shared project explicitly through API/CLI/MCP/web so removal takes effect immediately across browser sessions, member tokens, CLI, and MCP. Customer-facing account analytics are not exposed yet, but the internal admin-only `/analytics` SPA route now reads aggregate-only product KPIs through a browser-session-only `GET /v1/admin/analytics/summary` API gate that requires verified email auth plus an `ADMIN_ANALYTICS_ACCESS_EMAILS` allowlist and returns `404` for every unauthorized or unavailable state.
    10a. **Retrieve Analytics** — Humans and agents fetch aggregate project metrics through project-authorized summary, route, journey-pattern, device, referrer, action, funnel, and incident-impact API routes with matching CLI/MCP tools and web views. Metric responses stay aggregate-only and every adapter forwards the same bounded filters. Retained sample, opportunity, saved-funnel, settings, and AnalyticsBundle generation/list/detail capabilities have API/CLI/MCP/web parity; generated OpenAPI includes each public operation. Organization inventory reads use stable cursors and explicit all-projects intent outside matching MCP list tools. Opportunity detail can generate a bundle directly from its ID, preserving exact evidence and relationships; completed generations return validated artifacts while pending/failed records return explicit state. Tier, disabled, unavailable, and analytics-lane failure states do not break incident debugging.
    Incident-impact journey sample IDs and hydrated representative journeys now require an exact internal project-scoped affected-session subject match, matching service/environment, transition, bounded window, and a completed unexpired artifact. This hash is not exposed through public journey-sample surfaces; legacy samples without it remain readable but cannot be selected for incident-impact replay.

Browser AnalyticsBundle capture exposes explicit bounded `analytics.marker()` calls, emits one `session_summary` before non-persisted page exit, and can opt into structural click actions through `analytics.trackActions`. Direct browser SDKs request a bounded project analytics block that can only restrict a local opt-in. Structural actions retain only a fixed key and safe route. Relay-mode SDKs remain credential-free; the relay accepts strict analytics envelopes and adds credentials only upstream. Back-forward-cache transitions do not count as exits. DebugBundle dogfoods this path in production with separate Site and App projects, `standard` first-party visitor mode, no consent gate, exact-origin browser tokens, and disabled automatic app route capture; the app router emits explicit stable templates and drops unknown identifier-shaped paths before analytics ingestion.

11. **Probe** — Always-on: probe ring-buffer data flushes alongside errors and attaches to bundles as `context.probe_data[]` (all tiers). Remote activation (paid tiers with `remote_probes` capability): agents activate probes via API/CLI/MCP or the project Probes web tab; backend SDKs poll config, browser/mobile SDKs use startup/lifecycle config checks plus ingestion-response `probe_directives`, and matching labels emit independent `probe_event` records; authenticated `GET /v1/sdk/config` supplies a per-project `trigger_token_key`; trigger tokens (`dbundle_probe_`) enable single-request/session activation via `_debug_probe` or `X-DebugBundle-Probe-Trigger` without waiting for passive directive refresh. Shared-project probe reads and activations must scope to the target project's owning organization rather than the acting collaborator's home organization.
12. **Act** — Repository-owned automation fetches the full bundle/reproduction (for example through the public `debugbundle/action@v1` GitHub Action), then analyzes the incident, proposes a patch, opens an issue, or creates a PR

---

The remote activation meter uses durable account receipts. With atomic
admission enabled, the account lock serialises creation across projects and
keeps billing usage in the authoritative paid window during renewal.
Lifecycle and synthetic webhook delivery intents use their own durable account
receipts. When webhook atomic admission is enabled, the API and worker share
the same transaction boundary, and replays reuse the existing lifecycle charge.
Bundle workers use the same account entitlement window for incident and
improvement generation reservations. Monthly charges survive later pruning
of the retained bundle owner.
The shared alert meter counts direct and grouped notifications alongside
Smart Report email holds. Hosted ingestion can reserve account capacity
before object storage and commit usage with a durable worker job. Raw
holds use object readback during reconciliation. Analytics job admission
commits its event and session claims with the job.

## Tech Stack

| Layer           | Technology                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language        | TypeScript (strict mode everywhere)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| API Framework   | Fastify                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Database        | PostgreSQL (raw SQL + Zod typed parsing, no ORM)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| DB Bootstrap    | Authoritative clean-slate SQL bootstrap in `packages/storage/src/migrations.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| DB Migrations   | Ordered forward schema evolution in `packages/storage/src/schema-migrations.ts`; deploys must migrate before API/worker consume new schema                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Object Storage  | S3-compatible object storage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Queue           | Redis lists + processing claims                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Monorepo        | pnpm + turborepo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Frontend        | React + Vite SPA on `app.debugbundle.com` (implemented auth/account + workspace Health Status + project-settings + projects/project-members + project-tokens + project-probes + project-webhooks + project-alerts + billing slices)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Public Site     | Static-exported Next.js + Fumadocs on `debugbundle.com` for marketing, MDX-backed `/docs` and `/blog`, `llms.txt`, `openapi.json`, schemas, and example artifacts. Marketing content authored: real landing page (hero, how-it-works, value props, interfaces overview, terminal example, OpenGraph), pricing page (Free/Solo/Team with tier features and shared-allowance model from `spec/product.md` section 13), 4 blog posts, and substantive legal/informational pages (about, contact, privacy, terms, security, changelog). Documentation content authored per `spec/documentation.md` (65-page surface with Orama static search: getting started, SDKs, CLI, API, MCP, webhooks, probes, bundles, security, self-hosting, agent workflows). |
| Email           | Provider-backed transport via `packages/email` abstraction (auth, billing lifecycle, alert digest, weekly report, and operational owner-notification templates)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Runtime logging | Pino-backed structured JSON logs for API and worker internal operability                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Billing         | Stripe SDK v20.4.1 (API version 2026-02-25.clover), webhook-driven sync, dynamic checkout/portal sessions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Domain          | app.debugbundle.com (SPA); api.debugbundle.com (API); debugbundle.com (static public site with marketing, docs under `/docs`, and blog under `/blog`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Hosting         | Environment-specific infrastructure is intentionally omitted from this public overview                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Self-host       | Docker Compose (Web on localhost:5291, API on localhost:3004, Postgres on localhost:5434, Redis on localhost:6380, LocalStack S3 on localhost:4567, plus Worker) with hosted-parity auth/service boundaries                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Repository Structure

```
apps/
  api/           — Fastify HTTP API (ingestion + retrieval + first-party auth)
    src/
      server.ts              — Route composition (delegates to route modules)
      routes/
        health.ts            — GET /health, /ready (503 when dependencies degraded), /live
        account.ts           — Owner-scoped browser-session account export, cached-avatar retrieval/import, and destructive account deletion routes with phrase + email-OTP verification, collaborator-membership teardown on user deletion, and guards for external sole-owner/project-owner state
        auth.ts              — Web-auth signup, login, session, verification, password-reset, auth-method disclosure, and best-effort GitHub avatar import
        ingestion.ts         — POST /v1/events (with capture-policy enforcement)
        incidents.ts         — GET /v1/incidents, /v1/incidents/{id}, single + bulk resolve/reopen, bundle, reproduction, logs
        services.ts          — GET /v1/services
        alerts.ts            — Alert rule CRUD
        slack.ts             — Slack OAuth connect flow plus reusable destination list/delete routes for project alerts
        billing.ts           — Owner-scoped billing summary and allowance-capacity management (browser session or member token), plus browser-only checkout/portal entry points
        projects.ts          — Project list/create/update/delete, optional color-tag metadata, and owner-only destructive operations
        probes.ts            — Probe activation/deactivation/listing
        availability-checks.ts — Hosted health-check CRUD, retained results/rollups, and side-effect-free target tests
        admin-analytics.ts   — Internal browser-session-only aggregate product analytics summary route for the hosted `/internal/analytics` page
        capture-policy.ts    — GET/PATCH /v1/projects/{id}/capture-policy
        analytics-settings.ts — GET/PATCH /v1/projects/{id}/analytics-settings for opt-in AnalyticsBundle capture/privacy/retention/custom-dimension settings
        github.ts            — GitHub App callback, installation webhook intake, installation status, project repo assignment, dispatch-rule CRUD, and dispatch-delivery history/retry routes
        github-marketplace-webhook.ts — GitHub Marketplace webhook intake for listing purchase/subscription tracking and install attribution
        tokens.ts            — Token lifecycle CRUD (project + member)
        agent-tokens.ts      — Owner/admin lifecycle for expiring, hashed single-project agent credentials
        agent-evidence.ts    — Fixed minimized incident reads; distinct agent authentication and live project access
        webhooks.ts          — Webhook CRUD, synthetic test delivery, and delivery history retrieval
        weekly-report-channels.ts — Weekly report channel CRUD
        stripe-webhook.ts    — Stripe webhook ingestion (POST /v1/billing/stripe-webhook, signature verification, idempotency, entitlement recompute, and Stripe-period sync)
      ingestion-request-compatibility.ts — bounded authenticated-ingestion adapter for the exact installed Swift batch wrapper
      api-types.ts           — Shared API type definitions
      schemas.ts             — Zod request/response schemas
      slack-app.ts           — Slack OAuth state/cookie, redirect handling, and code exchange helpers
      openapi.ts             — API-owned OpenAPI 3.1 generator reused by the site/ artifact pipeline
      stripe-config.ts       — Stripe client factory, price-to-plan mapping, billing state derivation
      default-dependencies.ts — Dependency composition (wires storage/auth/queue, including account export artifact assembly for retained raw events, failure bundles, improvement bundles, and reproductions; deletion-safe account analytics + payment-retention wiring for account/billing/project/capture/GitHub flows; admin-only aggregate analytics gating via `ADMIN_ANALYTICS_ACCESS_EMAILS`; project AnalyticsBundle settings management; project-object cleanup on account deletion; queued webhook tests; dynamic Stripe checkout/portal sessions; and Stripe-backed capacity mutations)
      audit-logging.ts       — Fail-open audit log recording with actor-type resolution and request IP hashing
      runtime.ts             — Server bootstrap and graceful shutdown (conditionally wires Stripe webhook when env vars present)
      main.ts                — Entry point
  worker/        — Redis claimed-job processor (startup preflight validates DB/Redis/S3; internal health server on WORKER_HEALTH_PORT exposes /ready for Compose probes; also runs hosted availability-check scheduling/execution, analytics aggregation, incident bridging, and bounded OpenAI OAuth credential-retention maintenance when explicitly enabled)
  cli/           — CLI tool (login, setup with mixed-runtime service discovery/target selection/runtime-specific relay guidance, connect, ingest, watch, process, verify local/cloud including active synthetic triggers and app-event verification via `verify cloud --expect-app-event`, inspect, resolve, reopen, bundle, reproduce, project list/create/update/delete with optional color tags, project members list/invites/invite/cancel-invite/update-role/remove/leave, probe activate/list/deactivate, health checks list/get/create/update/delete/test/results, alerts, slack destination management, webhooks, weekly-report, capture-policy, analytics settings, analytics saved-funnel management, analytics summary/routes/devices/referrers/actions/funnel metrics, analytics journey sample reads, analytics opportunity reads, analytics bundle list/create/get, billing, github status/repos/repo set/repo remove/rules create/update/delete/deliveries)
  mcp/           — MCP server (publishable `@debugbundle/mcp` stdio package with `debugbundle-mcp` bin, MCP Registry `server.json`, capability-first ClawHub/Smithery skill metadata, and a repo-owned post-npm ecosystem release manifest for MCPB/official-registry/Smithery MCP + skill/ClawHub skill/OpenClaw plugin follow-through with bounded ClawHub discovery-query verification; thin adapter over shared clients and local CLI modules, including local incident lifecycle, project CRUD with optional color tags, project collaborator management including self-leave, billing, probe activation, hosted health-check management, capture-policy, analytics settings, saved-funnel management, analytics summary/routes/devices/referrers/actions/funnel metrics, analytics journey sample reads, analytics opportunity reads, analytics bundle list/create/get, Slack destination management, and GitHub installation/repo-assignment/dispatch-rule/delivery tools; source-of-truth stdio/OpenClaw tool catalog in split `tool-catalog*` modules; independently versioned OpenAI package/submission/release evidence under `apps/mcp/openai/`)
  openclaw-plugin/ — OpenClaw tool plugin package (`@debugbundle/openclaw-plugin`) that projects the MCP tool catalog as `debugbundle_*` OpenClaw tools, converts MCP Zod schemas to TypeBox-compatible metadata, delegates execution to the MCP default tool registry, and marks mutation tools optional for OpenClaw allowlist safety
  web/           — React + Vite SPA on app.debugbundle.com (implemented auth/account + workspace Health Status + project Analytics overview/routes/funnels/audiences/journeys/opportunities/bundles with retained journey, aggregate opportunity, and privacy-bounded AnalyticsBundle detail + project-settings, including owner/admin AnalyticsBundle capture/privacy/retention/custom-dimension and saved-funnel controls with member preview + projects/project-members with collaborator self-leave + project-tokens + project-probes + project-webhooks + project-alerts + billing slices; reusable shadcn-based UI; explicit local-only OpenAI UI preview harness)
  public-site/   — [MOVED TO site/ at repo root] Next.js static-exported public site for debugbundle.com
packages/
  mcp-core/      — Transport-neutral exact twenty-three-tool OpenAI catalog, strict schemas, output projection/sanitization, and injected read-only handler factory
  log-parser/    — Shared CLI parsers for `debugbundle-ndjson`, `php-error`, `apache-error`, `pino-json` and `go-slog-json`. Both ingest and watch convert bounded records into `EventEnvelope[]`.
    src/
      app.tsx                — Protected shell and non-project route composition; delegates the shared browser/test project route tree to `app-project-routes.tsx`
      main.tsx               — Browser entry point
      lib/api.ts             — Compatibility barrel for cookie-backed browser API functions; focused Analytics and artifact/lifecycle adapters live in `lib/api-analytics.ts` and `lib/api-artifacts.ts`, with shared additive-field normalization in `lib/api-record-normalizers.ts`
      lib/api-artifacts.ts   — Incident and improvement list clients, detail reads, lifecycle actions, and artifact reads behind the unchanged `lib/api.ts` exports
      lib/use-cursor-pagination.ts — First-page total-page snapshot shared by cursor-backed lists; the presentation control lives in `components/system/cursor-pagination-controls.tsx`
      lib/slack-api.ts       — Browser Slack connect/install-url helper plus reusable destination listing for the alerts UI
      lib/session.tsx        — Session bootstrap, coalesced visible-focus/visibility revalidation, refresh, and context state; api-client.ts owns cookie-auth invalidation and revision-fenced identity/CSRF memory
      lib/theme.tsx          — Light/dark/system theme state and DOM synchronization
      components/ui/         — shadcn-based UI primitives used across the app
      pages/settings-page.tsx — Account settings page with auth-method-aware password management, explicit Gravatar import, account export, and destructive account deletion controls gated by an exact confirmation phrase plus email OTP
      components/system/     — App shell, page headers, callout cards, shared wrapping title/badge rows, theme toggle, reusable user-avatar primitive, reusable plaintext secret reveal, and billing display primitives

Browser session loss returns protected routes to login with one expiry toast;
unavailable reads retain the current session. Shared browser adapters recognize
both session and member-auth rejection codes without changing API/CLI/MCP auth.
The app-update notifier keeps its existing Reload toast until reload with no
timeout or manual dismissal. Foreground session activity renews the seven-day idle
deadline within a fixed thirty-day limit; reads/polling never renew. The auth
policy lives in `packages/auth/src/browser-session-policy.ts`, atomic renewal in
`packages/storage/src/auth-session-store.ts`, and its cookie/CSRF/Origin route in
`apps/api/src/routes/auth-session-renewal.ts`. `lib/session-activity.ts` supplies
throttled foreground events without keepalive timers. Sign-in issues the fixed
absolute cookie; renewal never writes cookies. Existing columns suffice, with
no migration/backfill. See FR/AC-WEB-13/14; these are local release candidates.

packages/
  storage/       — Storage adapters and domain persistence
    src/
      index.ts               — Barrel re-export (public API)
      types.ts               — Shared storage type definitions plus compatibility re-exports
      queue-types.ts         — Redis queue client interfaces and typed job payload contracts
      alert-types.ts         — Alert management, retention sampling, alert-delivery contracts, and internal signed-webhook delivery projection
      operations-types.ts    — Weekly report, operational email, account/project/GitHub/webhook contracts
      helpers.ts             — Object key builders, token hashing
      auth-store.ts          — Postgres auth persistence (account creation, passwords, sessions, verification/reset tokens, linked auth-method disclosure, and per-session login-method tracking for security-sensitive gates)
      account-store.ts       — Postgres account export aggregation for retained organization/project records and account-deletion lifecycle persistence, including deletion-safe analytics/payment-retention handoff before destructive cleanup
      account-analytics-store.ts — Postgres deletion-safe account analytics ledger, internal month/year/lifetime query helpers, aggregate admin analytics summary reads, best-effort retained-row backfill, and payment/provider retention snapshot persistence for deleted accounts
      integration-secret-crypto.ts — Shared encryption/decryption helpers for stored integration secrets such as Slack webhook URLs
      alert-outbound-guard.ts — Public-target validation and pinned-DNS guarded fetch for alerts, lifecycle webhooks, weekly Slack reports, connected-Slack test sends, and availability checks
      metadata-store.ts      — Postgres metadata store (incidents, projects, tokens, probes, alerts, capture-policy/rule and GitHub rule mutation flows, remote probes, and project dashboard metrics that floor monthly raw ingestion against durable project counters)
      availability-check-store.ts — Postgres availability-check CRUD, execution claiming/recording, incident linking, and 30-day result/rollup retention; shared queries allocate organization execution slots only after excluding per-project excess
      slack-destination-store.ts — Postgres reusable Slack destination CRUD and worker delivery-secret lookup
      billing-store.ts       — Postgres billing summary queries, allowance aggregation, and durable organization/project monthly usage counter writes
      billing-sync-store.ts  — Postgres billing sync persistence (Stripe webhook idempotency, entitlement writes, customer-org linking)
      alert-delivery-store.ts — Postgres alert evaluation and delivery-intent persistence
      webhook-delivery-store.ts — Postgres webhook delivery persistence
      weekly-report-channel-store.ts — Postgres weekly-report channel CRUD + scheduler lookup
      weekly-report-delivery-store.ts — Postgres weekly-report delivery-intent persistence
      audit-log-store.ts     — Postgres audit log persistence (create, query by organization/action/time range)
      retention-store.ts     — Postgres tier-aware retention cleanup service (sampled debug event expiry by organization tier plus analytics raw/journey sample/AnalyticsBundle artifact/aggregate expiry)
      frequency-counter.ts   — Redis rolling frequency counter (1m/5m/1h/24h)
      ingestion-rate-limiter.ts — Redis-backed per-token ingestion admission control
      ingestion-services.ts  — Ingestion metadata, member auth, persistence services
      incident-improvement-counts.ts — Filtered first-page list counts for the incident and improvement API responses
      analytics-rollup-store.ts — Postgres analytics ingestion ledger and idempotent hourly/daily session, route, action/conversion/marker, and funnel rollup writes
      analytics-usage-store.ts — Durable internal analytics allowance counters with atomic claim/release for hosted event/session, retained journey sample, and AnalyticsBundle generation quota checks
      analytics-settings-store.ts — Postgres AnalyticsBundle settings reads and merge-upserts for project opt-in/privacy/retention/custom-dimension settings
      analytics-saved-funnel-store.ts — Postgres saved-funnel definition lifecycle with project-scoped reads, soft archival, and transactionally enforced active-definition limits
      s3-client.ts           — S3-compatible object store adapter
      redis-queue.ts         — Redis queue client (enqueue/claim/ack; atomic stale recovery in batches of 100)
      migrations.ts          — Authoritative bootstrap schema + required-table manifests
        schema-migrations.ts   — Ordered forward migrations + ledger/checksum readiness assertions for existing databases
  sdk-node/      — [MOVED to debugbundle-js repo] Node.js SDK (vanilla hooks + pino/winston/bunyan + Express/Fastify/Next.js), browser relay handler (subpath exports: /relay, /relay/express, /relay/fastify, /relay/nextjs)
  sdk-browser/   — [MOVED to debugbundle-js repo] Browser SDK (global errors, standalone/error-only breadcrumbs, preset-aware first-party request_event promotion, probes, session controls, config fetch, network filters, trace headers, best-effort lifecycle delivery, retained-buffer retry/backoff, and opt-in AnalyticsBundle session/page/route/action/funnel/conversion capture)
  — All SDK repos (separate repositories under github.com/debugbundle/):
  — debugbundle-js     → github.com/debugbundle/debugbundle-js (JS SDK repo now live: sdk-node + sdk-browser; shared-types/redaction remain core-owned published dependencies for now)
  — debugbundle-python → github.com/debugbundle/debugbundle-python (Python SDK: Django + Flask + FastAPI + optional structlog/loguru capture)
  — debugbundle-php    → github.com/debugbundle/debugbundle-php (PHP SDK: Laravel + Symfony + remote config / capture policy)
  — debugbundle-java   → github.com/debugbundle/debugbundle-java (Java SDK: core SDK + servlet/JAX-RS app-server adapters + Spring Boot MVC starter + javaagent bootstrap)
  — debugbundle-ruby   → github.com/debugbundle/debugbundle-ruby (Ruby SDK: Rails + Rack + Sidekiq; release-ready local standalone repo)
  — debugbundle-go     → github.com/debugbundle/debugbundle-go (published Go SDK with core, secure transports, relay, net/http, Gin, Echo, slog, zap, zerolog, remote config, probes, examples, CI, and release workflow)
  — site               → github.com/debugbundle/site (public docs/blog/marketing site)
  — Wave 2/3 SDKs → separate repos per `spec/sdk-language-targets.md`; .NET 1.3.0 and the coordinated Android, Swift, and React Native 1.2.0 line are published. These releases implement canonical connected delivery, per-event acknowledgements, universal `beforeSend`, object-wrapped probes, and the native RN event/policy/probe/config boundary. Kotlin server and Dart/Flutter remain future work. Rust `1.0.0` is published; see the audit and release records below.

sdks/                    — Local standalone SDK clone roots managed by `sdks.json` and `scripts/bootstrap-sdks.sh`
  debugbundle-js/        — github.com/debugbundle/debugbundle-js (public standalone repo; cloned on demand for single-workspace development)
  debugbundle-python/    — github.com/debugbundle/debugbundle-python (public standalone repo; cloned on demand for single-workspace development)
  debugbundle-php/       — github.com/debugbundle/debugbundle-php (public standalone repo; cloned on demand for single-workspace development)
  debugbundle-wordpress/ — github.com/debugbundle/debugbundle-wordpress (public standalone repo; cloned on demand for single-workspace development)
  debugbundle-java/      — github.com/debugbundle/debugbundle-java (public standalone repo; Java core SDK, servlet/JAX-RS app-server adapters, Spring Boot starter, and javaagent bootstrap)
  debugbundle-go/        — github.com/debugbundle/debugbundle-go (local standalone repo; net/http, Gin, Echo, logging integrations, relay, probes, and Go release prep)
  debugbundle-ruby/      — github.com/debugbundle/debugbundle-ruby (local standalone repo; Rails, Rack, Sidekiq, Logger, relay, probes, and RubyGems release prep)
  debugbundle-android/   — github.com/debugbundle/debugbundle-android (local standalone repo; Android runtime/module slice implemented and green under Docker-backed `make test`)
  debugbundle-swift/     — github.com/debugbundle/debugbundle-swift (local standalone repo; Swift iOS SDK foundation, SwiftPM package products, and CocoaPods `DebugBundle` pod publishing)
  debugbundle-react-native/ — github.com/debugbundle/debugbundle-react-native (published npm SDK; RN TypeScript facade plus Android/iOS native wrapper glue and clean RN app smoke lanes)
  (older local checkouts may still carry pre-cutover `sdks/` directories on disk until they are manually removed and re-bootstrapped)

.local-repos/            — Ignored companion clones for less-frequent non-core repos when working from the core root
  action/                — github.com/debugbundle/action (real standalone repo clone for direct repo work)
  other companion repos/ — ignored local clones used only when needed outside the core product workspace

.local-notes/            — Ignored local operator notes and temporary workspace-only checklists

site/                    — Real standalone clone of github.com/debugbundle/site kept at the repo root
                           for day-to-day documentation and marketing work. The core repo ignores this
                           path locally and can still refresh vendorable artifacts into `site/public/`
                           through `scripts/public-site-artifacts.ts` before running site-local commands.
                           AnalyticsBundle public guidance lives here across concept/privacy/self-hosting,
                           browser SDK, CLI, API, MCP, navigation, search, and agent-discovery surfaces.

  bundle-engine/ — Deterministic bundle assembly
  analytics-bundle-engine/ — Deterministic AnalyticsBundle artifact shaping
  repro-engine/  — Reproduction artifact generation
  runtime-logger/ — Shared Pino-backed structured logger for API and worker runtime surfaces
  event-normalizer/ — Event validation, normalization, fingerprinting
  shared-types/  — Zod schemas, TypeScript types, constants, tier capabilities
  auth/          — Sessions, passwords, verification, token validation/generation, auth middleware
  redaction/     — Sensitive data scrubbing
  token-management/ — HTTP client for project/member/agent token lifecycle (shared by CLI/MCP)
  agent-read-client/ — Bounded GET-only restricted evidence transport and output projection for CLI/MCP
  project-management-client/ — HTTP client for project lifecycle selection/creation/deletion used by CLI and MCP parity flows
  billing-client/ — HTTP client for billing summary and allowance-capacity management shared by CLI and MCP parity flows
  retrieval-client/ — HTTP client for retrieval parity surfaces shared by CLI/MCP
  weekly-report-client/ — HTTP client for weekly-report channel parity surfaces shared by CLI/MCP
  alert-client/    — HTTP client for alert-rule parity surfaces shared by CLI/MCP
  webhook-client/ — HTTP client for webhook lifecycle + synthetic test-delivery parity surfaces shared by CLI/MCP
  github-client/   — HTTP client for GitHub automation management (installation status, repo assignment, dispatch-rule CRUD, delivery history, and delivery retry) shared by CLI/MCP
  email/         — Email template rendering + provider transport adapter

tests/
  vitest.setup.ts              — Global test setup
  helpers/                     — Shared test utilities
  fixtures/                    — Golden fixture files
  apps/{api,cli,mcp,web,worker}/ — Per-app test suites
  packages/{auth,storage,sdk-node,...}/ — Per-package test suites
  integration/                 — Docker-backed ingestion integration tests
  contracts/                   — Cross-cutting contract and parity tests
  infrastructure/              — CI wiring and migration script tests

infra/
  docker/        — Local dev Docker setup
  migrations/    — DB migrations (product code)

deploy/
  selfhost/      — Docker Compose + env template for self-hosting and local hosted-parity setup

github-actions/  — Reference GitHub Action scaffolds for repository_dispatch automation (`action`)
examples/        — Example applications plus checked-in GitHub Actions workflow examples (`github-actions/basic.yml`, `agent-capable.yml`, `issue-creation.yml`)
.agents/         — Agent skill definitions and reusable agent tooling (`skills/debugbundle/`, `skills/design-discipline/`, `skills/shadcn/`, `skills/pre-ship-review/`, `skills/post-phase-reconciliation/`, `skills/session-handoff/`)
docs/            — Public documentation
post-v1/         — Deferred future-planning artifacts kept separate from active V1 specs
scripts/         — Dev/CI utility scripts
```

Rust audit: [deep audit and remediation](spec/sdks/rust-sdk-audit.md) records
seventeen resolved findings, final qualification and public documentation reconciliation.
The stable SDK is published as `1.0.0` from `a522d783`;
[release evidence and automation](spec/sdks/rust-sdk-release.md) distinguish
accepted registry consumers from release automation: the initial Trusted Publisher
OIDC exchange and temporary-token cleanup now pass (`43575500128`), and the
obsolete GitHub bootstrap secret is removed. Stable all-eight-job qualification (`43576997485`) and trusted publication
(`43581543389`) pass, including genuine registry-installed applications.
Core/app 1.27.0 and site 1.10.1 are production-verified from their qualified
immutable sources. Rust is a first-class independent release-train entry: the
canonical core release checks its public archive and CI exercises actual
ingestion/worker processing. [The coordinated release record](spec/release-20261114.md)
separates runtime, registry, developer, public-page and remaining discovery evidence.
Core worker `processor-bundles.ts` checks reservation source ownership before
rebuilding, so delayed older context jobs cannot erase newer recovery evidence.
Rust relay replay retains known ACK progress and its one bounded file lease
through callback/storage contention. `runtime/native.rs` waits on the existing
callback lane for persistence; exact authenticated retries are idempotent and
flush/shutdown retain finite deadlines.
Rust native logging rejects disabled no-sink capture before its record-building
frame; application tee sinks retain their own filtering and flush semantics.
Logging and panic-observation guards are acquired only on successful entry, so
rejected nested calls cannot clear their caller's recursion/suppression state.
Rust wire protection reduces optional evidence at the combined serialized budget
before dropping a valid primary or restoring owner-removed hook content. Capture
and both relay adapters share that helper; ingress validation remains strict.
Comparable owner-hook budget paths in other SDKs require separate runtime follow-up.

Rust implementation: [implementation plan](spec/sdks/rust-sdk.md) and
[qualification matrix](spec/sdks/rust-sdk-qualification.md) define the current
contract baseline, Go/.NET/native-logger lessons, Axum + Actix full integrations
and release gates. The standalone public repository exists and its checkout
is under `sdks/debugbundle-rust`, registered in `sdks.json`. The remote is now
populated after explicit source-push approval. The pre-audit baseline `244c104`
passed all eight qualification jobs. Final audit source `eb9e09a` also passes all
eight jobs in run `43468613263`; that exact archive is now published as an alpha. Capture, delivery,
operation/probe/recovery ownership, log/tracing composition and Axum/Tower + Actix
middleware have passing source tests. Shared relay ingress/local arrays,
low-latency forwarding and native Axum/Actix routes are implemented. Connected
durable mode persists authenticated credential-scoped per-index state and replays
on restart, with passing ACK/retention tests. Extracted local crate consumers and
published Browser 3.2.2 ordinary/beacon/keepalive traffic pass through both relays
on Linux arm64. Windows private storage cross-checks under Rust 1.89 and passes
native ACL/runtime/coverage tests. The final crate (`1aed6405…07abd8bc`) passes
Linux x64/arm64, macOS ARM64 and Windows x64 source/coverage and extracted-crate
application lanes. Public registry/download checksum and real standalone, Axum
and Actix applications pass for the published alpha.
See the
[implementation record](spec/sdks/rust-sdk-progress.md) for current evidence.
The CLI's local reader binds absent/null SDK project IDs to the unassigned local
namespace inside that repository's store, preserving explicit project/environment
boundaries and the original files. Rust artifact arrays exercise schema,
fingerprint, graph/execution/recovery readers and deterministic local processing.
Worker and local CLI bundles now share protected inline-probe projection and
deduplication in `bundle-engine/probe-data.ts`. Disposable authenticated Rust
ingestion/worker/bundle retrieval and installed CLI checks pass. Published Browser
3.2.2 passes through both extracted Rust relay adapters in native Chromium.
An initial exact local crate passed isolated vanilla, Axum and Actix applications;
the refreshed numeric/request-correlation artifact run also passes. CLI setup
now uses bounded Cargo binary/workspace discovery and gives native logging,
middleware and relay guidance without editing Rust application source.
The local-file implementation anchors Linux/macOS directory descriptors and uses
kernel no-replace publication. The Windows backend is implemented with pinned
ancestors/private native ACLs. Baseline native per-file executable-line coverage
passes all 53 Linux/macOS and 54 Windows production modules. Twenty-two measured
capture/framework/pressure cases have checked numerical regression budgets;
baseline native CI and exact-source/artifact receipts pass. Fresh audit acceptance
is tracked separately; published-registry acceptance passes for stable `1.0.0`.
Rust candidates use anchored source/document/fixture include patterns. Package
creation and native extraction reject development dependencies, hidden metadata
and unrelated archive members before copying; local workspace noise cannot become
an accepted candidate. This packaging guard does not authorise a release.

### User Project Structure (created by `debugbundle setup`)

```
.debugbundle/
  profile.json                — Committed — project description (static detection + agent enrichment, validation_status)
  local/
    events/                    — Gitignored — raw SDK file-transport events
    browser-relay-spool/       — Gitignored — browser relay durable delivery spool plus `.delivered` sidecars for successful cloud forwards (connected mode)
    state.json                 — Gitignored — processing watermark, incident index
    connection.json            — Committed — delivery policy per environment, cloud connection config
  bundles/
    local/                     — Gitignored — locally captured and processed bundles
    cloud/                     — Gitignored — cloud-fetched artifact cache

.agents/
  skills/
    debugbundle/
      SKILL.md                 — Committed — agent skill (agentskills.io spec)
      references/
        cli.md                 — Committed — CLI command reference
        mcp.md                 — Committed — MCP tool reference
        bundle-schema.md       — Committed — bundle contract reference
        profile-enrichment.md  — Committed — agent profile validation workflow
      assets/
        schemas/               — Committed — local analysis recipe schemas
      evals/
        evals.json             — Committed — evaluation fixtures
```

`debugbundle setup` is the single public onboarding entrypoint. `debugbundle validate --fix` restores missing generated scaffold files and refreshes stale managed skill/reference/schema/eval files to match the current CLI templates without overwriting `.debugbundle/profile.json`. When setup detects both DebugBundle browser and node SDKs alongside a supported backend framework, it scaffolds the browser relay route (`debugbundle/browser`) into the user's Fastify or Express server entrypoint or creates a Next.js App Router relay route file; same-origin remains the simplest default, and split frontend/backend deployments must route both `OPTIONS` and `POST` to the relay with explicit allowed origins. Python, PHP, and WordPress relay setup must stay aligned through SDK docs or setup helpers until CLI detection covers those ecosystems. The `debugbundle init` scaffold helper remains an internal implementation detail and is no longer part of the public CLI contract.

See `/spec/local-first-onboarding.md` for the full artifact layout rationale.

**Repo strategy:** This workspace is now the public `debugbundle/debugbundle` core checkout. The public `debugbundle-js`, `debugbundle-python`, and `debugbundle-php` repos exist as separate org repos and are pulled into `sdks/` only as real local clones when needed. The private website implementation repo now lives as a real local clone at the root `site/` path, with public Apache-licensed documentation, while lower-touch companion repos such as `debugbundle/action` stay under ignored `.local-repos/` clones. `shared-types` and `redaction` remain core-owned published libraries because product code still has meaningful direct source coupling to them here, and core now owns only their stable release workflow. `@debugbundle/sdk-node` and `@debugbundle/sdk-browser` now publish from the dedicated `debugbundle/debugbundle-js` repo workflow instead of the core workspace, while the core workspace continues to dogfood published npm artifacts by disabling implicit pnpm workspace linking for non-`workspace:` ranges. All seven npm packages use repository/workflow-scoped GitHub Actions trusted publishing (OIDC); only publishing jobs receive `id-token: write`, with no npm publishing secret. The production release train publishes dependency roots before dependent packages: shared packages first, JS SDK family second, then dependent wrappers such as WordPress. After registry publish, bump the dogfooding manifests in the root app, hosted SPA, and public site before hosted validation or deploy. The independently versioned OpenAI plugin is source-owned under `apps/mcp/openai/` and cannot be coupled to npm MCP publication. Environment-specific deployment and operations details remain in ignored `.local-repos/debugbundle-cloud`: that companion owns production env rendering, Caddy/two-slot rollout, image publication, monitoring, and retention, including the implemented dual-host atomic promotion and MCP-only route-gate source. Core owns product routes, domain readers, OAuth contracts/storage migrations, fixtures, and package source. The owner-approved production activation is recorded as deployment evidence, while portal submission/publication remain outside repository automation. Older long-lived local checkouts may still need one manual cleanup of pre-cutover `sdks/` directories before first bootstrap.

---

## Key Invariants (Quick Reference)

Automatic SDK error/log hooks respect caller suppression: PHP's current non-fatal reporting mask, native logger levels and source filters run before SDK capture. Explicit capture and fatal shutdown behavior remain available. Logger adapters preserve native evaluation/return/error behavior, isolate recursive or failing SDK callbacks, and stop cached-wrapper capture after detachment. The implementations live in the standalone SDK companions; WordPress receives the PHP fix through its bundled dependency.

1. **Bundle determinism** — same events → same bundle output, always
2. **SDK never crashes host** — all SDK failures caught internally
3. **Redaction before storage** — sensitive data scrubbed before persistence
4. **Processing idempotency** — all worker jobs safely re-runnable
5. **Interface parity** — API = CLI = MCP capabilities
6. **Tokens hashed at rest** — plaintext shown once, stored as SHA-256
7. **Webhook signing** — lifecycle webhooks use HMAC-SHA256; all custom direct alert webhooks use per-rule HMAC-SHA256. Legacy JSON remains version 0; explicit creation opt-in or key rotation reveals the key once and selects version 1 group references.
8. **Auth split by client type** — SPA uses cookie sessions, ordinary CLI/stdio MCP/OpenClaw use member tokens, SDKs use project tokens, restricted agent CLI/MCP uses expiring single-project `dbundle_agent_` credentials for five existing minimized read operations, and the official OpenAI-hosted MCP resource uses audience-bound OAuth access tokens; none are interchangeable. Member-authorized routes may accept either browser sessions or member tokens, but project-scoped actions must converge on the same explicit per-project access checks. Project invite acceptance is browser-session-authenticated against the signed-in user's email and creates `project_members` access without adding the invitee to the owner's billing/account container. Hosted invite acceptance shares the per-IP auth limit, and hosted Gravatar imports use the per-user management-write limit. GitHub auth now has two additive tracks: browser redirect auth through `GET /v1/auth/github/start` and `GET /v1/auth/github/callback`, plus CLI bootstrap through `POST /v1/auth/github/device/start|poll|claim` and `POST /v1/auth/github/token/exchange`, both of which ultimately issue the same member-token auth state used by CLI and stdio MCP. Google sign-in remains deferred (see `/spec/auth-architecture.md`)
9. **Event class billing integrity** — Free counts only `incident_signal`, paid counts `incident_signal` + `context_signal`, `operational_signal` excluded all tiers; `event_class` immutable after normalization (INV-15)
10. **Capture policy and capture-rule server-side enforcement** — ingestion API rejects events violating project capture policy with `capture_policy_rejected`, and applies project capture rules before persistence so matching events can be dropped, sampled out, or demoted deterministically (INV-16)
11. **Relay wire format alignment** — browser relay output uses the same file format as server SDK file transport; `debugbundle process` consumes relay-written files without special-casing (INV-17)
12. **Relay credential isolation** — browser SDK never possesses cloud credentials; relay handler attaches server-side project token before forwarding (INV-18)
13. **Relay origin validation** — all relay handlers validate Origin header against developer-configured allowlist before processing (INV-19)
14. **GitHub credential separation** — GitHub OAuth tokens for identity only; repository automation uses App installation tokens exclusively; App private key is env-var-only, never in DB (INV-20)
15. **Dispatch payload data minimization** — repository_dispatch payloads contain summary fields and API links only; no full bundles, raw events, or sensitive data (INV-21)
16. **Dispatch cooldown enforcement** — per-fingerprint cooldown per rule prevents noise amplification; minimum 60s floor (INV-22)
17. **GitHub App webhook verification** — all incoming GitHub App events verified with HMAC-SHA256 before processing (INV-23)

---

## Pricing

See `/spec/product.md` section 13 for the finalized pricing source of truth. Four tiers: **Free → Solo → Team → Business**. Enterprise is a contact card only. See `spec/business-tier.md` for the approved extension.

Event billing uses the event class model: Free meters only `incident_signal` events (Class A — exceptions, qualifying logs, and immediate request failures), paid tiers meter `incident_signal` + `context_signal` (Class A + B), and `operational_signal` (Class C) is excluded from billing across all tiers. Each project has a capture policy (preset: `minimal`/`balanced`/`investigative`) that controls what the SDK captures and the ingestion API accepts, plus project-scoped capture rules that can manually `demote`, `sample`, or `drop` known noisy patterns after they appear in real incidents. Capture rules are managed through API, CLI, MCP, and web project settings; incident-derived suggestions report matching existing rules and create-from-suggestion is idempotent so repeated applies return the existing rule instead of duplicating it. The capture policy still defines the default request-failure behavior, including `immediate_client_error_statuses` for status-wide `4xx` promotion and `immediate_client_error_path_rules` for narrow status+path+method promotion. All current tiers default to `balanced`, which treats 408/423/424/425/429 request failures as immediate incident signals; `investigative` additionally defaults the client-error incident override to `401/403/409/422`. Unpromoted `4xx` responses such as generic 404s remain non-incident telemetry/context when captured.

|                                                           | Free          | Solo         | Team         | Business     |
| --------------------------------------------------------- | ------------- | ------------ | ------------ | ------------ |
| Monthly/yearly USD, pretax                                | $0            | $5 / $48     | $19 / $192   | $59 / $588   |
| Included capacity units                                   | Fixed preview | 3            | 15           | 30           |
| Extra unit monthly/yearly USD                             | —             | $1 / $10     | $3 / $30     | $3 / $30     |
| Projects                                                  | Unlimited     | Unlimited    | Unlimited    | Unlimited    |
| People/account                                            | 1             | 1            | 1,000        | 1,000        |
| Bundle/raw retention                                      | 7 / 7 days    | 30 / 14 days | 90 / 30 days | 90 / 30 days |
| Health checks/project; monitored projects; active/account | 1; 3; 3       | 3; 10; 30    | 5; 10; 30    | 10; 10; 50   |
| Minimum health interval                                   | 5 minutes     | 1 minute     | 1 minute     | 1 minute     |
| Shared dashboards, Slack, priority support                | —             | —            | Yes          | Yes          |
| Organisation grants and Smart Reports                     | —             | —            | —            | Yes          |

Capacity increases only its established allowance buckets. Annual subscriptions
retain monthly allowance windows. Project-level permissions, SDK safety, local
analysis, cloud improvements, remote probes and GitHub automation retain the
contracts in `spec/product.md`; Business inherits Team automation capabilities.

---

## License

Apache 2.0 — open-core model. Same code for cloud and self-host. Trademark protected.

This working tree is now the public core repo checkout. Local multi-repo convenience comes from a root-level `site/` clone, ignored `.local-repos/` and `.local-notes/` workspace areas, plus bootstrap-managed SDK clones under `sdks/`.

---

## Status

**Production.** DebugBundle is live with installed projects. Backwards compatibility, forward migrations, deprecation discipline, and documented major-version upgrade paths are mandatory for public interfaces and persisted data.

### Incident reliability boundaries

Hosted bundle deployment and repository metadata comes from customer event evidence; the shared worker release environment is never a customer fallback. Unknown/background HTTP requests have no executable replay, and a missing origin leaves only an explicitly infeasible request template. OpenAI projections omit stored shell commands because they can embed excluded request fields. Missing S3 objects, intentional incident coverage, generation disabled, quota exhaustion, and build failures have distinct explanations.

MCP keeps its existing Redis rate/concurrency limits. A bounded local admission gate waits at most one second (32 waiters total, eight per grant), and initialization advertises budgets/backoff. Sustained admission pressure creates at most one handled signal per kind per process per minute, after ten rejections; metadata logs retain individual outcomes. See `spec/incident-reliability.md` for durability boundaries, release verification and remaining capacity gates.

### Durable worker ownership

The worker adopts Redis ingress into the Postgres `worker_jobs` journal before acknowledgement. Normalization and grouping commit domain metadata with follow-up intents on one connection; nested domain transactions use savepoints. Incident stages receive fair processing passes, outbound delivery runs in an independent bounded lane, and optional improvement failures retry independently. Lifecycle publication depends on a successful required bundle build. The existing database pool, Redis client and worker process are reused.

`worker-job-store.ts` owns fenced claims, bounded retries/retention and metadata inspection; `durable-queue.ts` owns claim/transaction orchestration; `durable-incident-processing.ts` composes scoped domain stores. Processor, improvement and metadata implementations are split by responsibility with compatible barrels. Forward migration and paused candidate activation are required before rollout. Keep one active incident worker until concurrent artifact publication and full-path scale-out are proven. See `spec/worker-durability.md`.

Optional improvement jobs retain only a scoped source reference and re-read retained evidence; they do not extend raw-event retention through queue payload copies. Full cleanup batches resume at a bounded one-second cadence while backlog logs remain once per minute. Analytics rollups acquire correlation locks before writing route/session evidence so overlapping incident writes cannot leave impact counts unlinked.

## Incident evidence reliability extension

The JS SDK companion owns guarded native error hooks/field readers and stack URL sanitization (`native-error-hooks.ts`, `native-fields.ts`, `browser-stack.ts`). Its existing Node relay and the Java relay preserve the bounded browser context. `scripts/check-browser-evidence.mjs` is a disposable native Chromium-to-relay-to-bundle verification path, not a production service.

Core `event-normalizer/java-timer-message.ts` owns scoped v2 WildFly calendar normalization; ingestion supplies legacy v1 capture-rule aliases through the shared evaluator. `mcp-core/browser-evidence.ts` owns the additive bounded OpenAI browser projection. Worker `improvement-bundle-context.ts` canonicalizes storage timestamps before schema validation; storage occurrence recording preserves latest evidence on delayed arrivals. `storage/metadata-bundles.ts` resolves exact project/service/environment deployment history at the source occurrence; `bundle-engine/deployment-context.ts` reconciles it with time-scoped raw deployment evidence. See `spec/incident-reliability.md` for compatibility, hosted release verification and remaining SDK adoption, repair and capacity gates.

Server ingestion strips browser stack URL credentials/query/fragment before persistence for old and new SDK submissions; upgrading the browser SDK is still required to capture missing native error details.

Core 1.9.1 forwards `WORKER_START_PAUSED` through `worker-env.ts` into startup activation. Environment and full-startup regressions cover the paused boundary; the private cloud image build also verifies this wiring before publication. Hosted migration/activation and a bounded native-browser/improvement canary passed; broader capacity and customer adoption remain separate.

Core 1.9.2 aligns analytics bundle processing with the durable queue `dequeue` contract and removes its direct Redis acknowledgement. The shared worker lane owns completion/retry, including recovery after an artifact completes but its journal acknowledgement fails. Real runtime-composition and storage-backed analytics regressions cover this boundary.

The retained OpenAI reviewer health fixture is seeded disabled so privacy-test URLs cannot enter live scheduling; its historical results and rollups remain readable. `make incident-recovery-check` exercises the actual API/worker and real disposable Postgres, Redis and object storage, including ingress persistence and worker-lease recovery under traffic. See `spec/incident-recovery-validation.md`; hosted Redis persistence and exact-volume rollout belong to the private cloud companion.

Public HTTP documentation is composed in `apps/api/src/openapi.ts` from functional operation modules and shared schema/components; `openapi-agent.ts` documents the distinct restricted credential boundary.

CLI runtime compatibility: `packages/node-http/src/index.ts` pairs the pinned Undici fetch and dispatcher for CLI/default MCP/scoped-agent reads, avoiding Node 26.0.0 compressed HTTP/2 header loss. `packages/retrieval-client/src/mutation-outcome.ts` carries fixed no-retry guidance for unconfirmed lifecycle mutations. `make cli-runtime-check` verifies clean installed CLI packages against synthetic loopback HTTP/1 and HTTP/2 servers across the supported Node matrix.

### Browser resource noise controls (core 1.12.0 candidate)

Lifecycle/target capture predicates run at ingestion; a project with any such predicate keeps its full rule set server-side to preserve older SDK precedence. Resource fingerprints remain exact. A separate hashed capture-time burst key suppresses immediate alert fanout while original per-resource cooldowns continue working. Email retains every eligible incident and has a configurable 1–300-second project/recipient digest; project cooldowns are opt-in per immediate-channel rule and isolated by severity/environment. Lifecycle webhooks stay unchanged.

`browser_recovery_events` indexes only resource and failed recovery references with project-scoped correlation hashes and seven-day expiry. Normalization commits this index with durable rebuild intents; late context-only requests or network breadcrumbs can enrich an existing bundle. Bundle readers bound and revalidate candidate evidence. Migration `202609220001_add_browser_recovery_context` adds this index and nullable alert coalescing keys before readiness permits new runtime code. Existing database rows and Bundle v1 consumers remain compatible.

Custom alert webhook signing: `webhook_payload_version` separates compatible legacy JSON from opt-in group-reference bodies. Migration `202609250002_version_alert_webhook_payloads` runs before new API/worker code; storage creates or atomically provisions per-rule CSPRNG secrets and custom delivery fails closed without one. Provider-native Slack/Discord authentication remains provider-owned.

### Hosted public flow consumers (2026-10-05)

The site and app consume Browser SDK 3.1.0 through their `lib/dogfooding-flows.ts` modules. Optional origin-restricted project configuration enables `site-acquisition` (site visit, app arrival, confirmed sign-in) and `product-activation` (successful project creation, incident read, bundle retrieval). The existing programmatic analytics policy and stored opt-out apply. These consumers use public flow APIs; no private account joins are introduced. Hosted build settings and definition provisioning belong to the private cloud repository.

Web shared styles use the vendored shadcn 4.1.2 Tailwind stylesheet (upstream MIT
notice retained) through `globals.css`. The component generator is a separate
development tool, not an app dependency; this removes its unused unpatched glob
parser from the installed graph while preserving existing component styles.

Billing confirmation: paid upgrades preview/confirm signed Stripe quotes, capacity purchases retain old entitlements while payment is pending, and Checkout reconciliation is fenced by a database row revision. Per-account webhook transactions queue notifications atomically through the existing worker. Migration 202610220003 follows the two reservation migrations; all must precede activation. Hosted payment and release proof remain separate gates.

Approved Team-to-Solo confirmation now schedules both existing subscription prices at renewal, retaining extra capacity and Team access until transition. Separate plan-change API/client/CLI/MCP responses preserve old billing-summary clients. `stripe-plan-change` shares durable operations with upgrades/capacity; `stripe-completed-schedule` safely releases an applied final phase only inside a later explicit mutation. Forward migration 202610220004 expands operation kinds; all four billing migrations precede runtime activation. Explicit Docker-backed Stripe test validation uses disposable fixtures and separate private receipts.

Temporary first-purchase restriction: a shared seven-day elapsed-trial policy is enforced inside the organisation-locked Checkout reservation, using processed paid-invoice receipts for previous-paid exemptions. Paid management and confirmed-payment reconciliation continue normally. The existing billing page shows an unlock date/contact notice and refreshes at the unlock boundary. Existing hosted URLs are not revoked; the deployment checkpoint is recorded separately in STATUS.md.

### Evidence candidate SDK boundaries (unreleased)

The additive evidence contract is implemented across maintained SDK candidates.
Native collectors retain safe runtime-specific causes and honest stack origins;
Go errors and Swift Error do not imply a universal cause accessor or throw stack.
Optional evidence yields to the original admissible error under privacy, queue and
wire limits. Complete-path capability proof gates additions across config/ACK,
relay and mobile bridge boundaries; recovery requires explicit local opt-in.

Java separates native/retained-stderr snapshots, operation leases and diagnostic
ownership from its worker. Go shares canonical/proof/ACK primitives through
`internal/evidence`, uses its existing renderer and revokes operation scopes.
.NET uses partial capture/preparation/privacy/flush owners, optional capability
interfaces and adapter-owned revocable scopes. Their relays bound final native
bytes and the entire forwarding deadline, marking spools only after complete ACKs.

Android keeps public constructor/copy contracts while validating canonical bridge
JSON, owning weak native snapshots and hydrating bounded offline receipts. Swift
shares bounded internal projection with CrashReporter, protects native crash files
and carries finalized queue ownership across chunk ACKs. React Native preserves JS
identity through both bridges; its additive JSON-string carrier preserves nested
nulls through iOS conversion while retaining the legacy carrier. WordPress wraps
the PHP/browser candidates, keeps remote refresh in cron, scopes cached proof and
policy leases and retries only protected, completely acknowledged relay spools.

Same-input off/on/pressure measurements found repeated privacy-pattern allocation
in Go, .NET, Android and React Native. Patterns now belong to one bounded protection
operation; mandatory .NET and Android patterns are immutable shared instances. Android repeated-key decisions stay within a256-entry per-call cache. Redaction
semantics and existing safety ceilings remain unchanged. JVM/V8 facade, host,
simulator, device and installed-artifact measurements are separate proof layers.

`make evidence-artifact-manifests` records existing candidate bytes and receipt
hashes in `.tmp/evidence-release/`; it neither rebuilds nor grants acceptance.
Workspace-owned Android emulators and the signed Swift5.10 toolchain supply actual native qualification; SwiftLog retains its original interface on older compilers and its LogEvent interface on Swift6.2+. Current qualification, JS dependency/approval and Windows gates, measurement limits and release order belong in STATUS and the execution/release handoff. The full core regression/coverage/integration and CLI/MCP/web builds pass.
No candidate publication, hosted deployment or consumer adoption is claimed.

Local trace correlation uses `event-normalizer/src/local-correlation-scope.ts`
to key project, environment and trace together. CLI processing and all bundled
MCP/OpenClaw readers reject mixed retained incident source events until an
explicit preset rebuild; valid legacy records remain compatible. Local summary
formatting lives in `apps/cli/src/local-processing-summary.ts`; functional trace
regressions and reusable processing fixtures are separate from general CLI cases.

Cloud artifact safety: CLI/MCP/OpenClaw share incident-ID validation in
`packages/retrieval-client` and the CLI cloud cache reuses
`packages/agent-setup/src/files.ts` for symlink checks, bounded reads and guarded
atomic writes. URL dispatch and cache side effects reject unsafe IDs first.

Retained local artifact boundaries live in `apps/cli/src/local-artifact-paths.ts`.
Retrieval, processing/rebuilds and cleanup validate canonical bundle/reproduction
metadata and reject symbolic links. Local state/event IO reuses managed file
helpers with allocation bounded to the opened file and atomic state/processing writes.

Hosted `llms.txt` is rendered by the core `scripts/public-site-artifacts.ts` generator before site export. Its CLI-first, one-project-per-system policy is covered by the active agent-interface contract; editing only the vendored site file is insufficient.

Referral finance uses `referral-ledger-schema.ts` / `referral-ledger-store.ts` for immutable canonical receipts, frozen service anchors, cumulative target deltas and manual payout claims. `packages/referrals/src/referral-finance.ts` separates verified personal partner reads from configured DebugBundle operators, using the existing `BILLING_ADMIN_OVERRIDE_EMAILS` allowlist. The optional API factory is `default-referrals.ts`; absent/invalid dedicated configuration disables referrals independently of authentication and debugging. New enrolment defaults off while retained finance reads stay available with the stable secret.

Referral routes share the validated `packages/referral-client` with CLI and ordinary MCP, including explicit external-payment recording confirmation. The browser uses its session/CSRF context; `/settings/referrals` provides versioned joining, public link/code, earnings and paginated minimal histories, while `/settings/referrals/payouts` is operator-only. Billing's code form includes an expected-workspace guard. Provider cash/line/refund/dispute adapters and the retained reconciliation outbox are now connected to an independent worker lane. Checkout binds the first eligible Business base-invoice discount and exact draft-invoice recovery. Early/deleted customer binding and bounded personal account export are implemented; combined qualification is in progress. These local changes do not activate the programme.

Financial handoffs use `referral-reconciliation-schema.ts` / `referral-reconciliation-store.ts` (candidate forward migration `202611070008_add_referral_reconciliation_outbox`). The signed webhook saves minimal resource/customer identity and a durable job together, before billing dedupe; failed handoffs request provider redelivery after ordinary entitlement reconciliation. The same event can fill its original customer binding after Checkout links the customer. No provider read runs in that transaction. `stripe-receipt-snapshot.ts` validates complete original invoice lines, allocated captured cash, linked credit-note/refund identities and dispute outcomes. It keeps unknown allocations held and waits for the triggering adjustment to appear in provider lists. Settlement currency does not change USD commission.

`referral-receipt-processor.ts` runs one financial job per pass in its own lane using existing worker claims. Bounded provider reads precede a fenced transaction committing the canonical ledger, retained event completion and job completion together. Expired/exhausted execution jobs cannot erase the retained financial intent; the outbox can dispatch a fresh attempt. Pending known events hold the relevant customer's positive earnings, and unknown scope conservatively holds all positive payouts until verified binding. Source identity survives account deletion. The shared Stripe factory now lives in `packages/billing/src/stripe-config.ts`; the API path re-exports it, and the worker can read the same price map without requiring a webhook secret. No provider/account configuration has changed.

Smart Report facts are separate from the existing weekly digest. `packages/smart-reports/src/report-period.ts` defines complete UTC days, Monday–Sunday weeks, calendar months and honest adjacent comparisons. `contracts/smart-report-facts.md` records source units, scope, coverage and sampling rules. `report-lifecycle-schema.ts` (candidate forward migration `202611070009_add_report_lifecycle_facts`) appends numeric incident/improvement transitions in the same transaction as each actual status/severity change. It retains no captured text and has no cascading incident FK: routine source pruning cannot erase a recorded resolution or invent one. Explicit project/account deletion removes its dependent facts. Original project/service IDs preserve merge-origin boundaries.

`report-lifecycle-store.ts` reads only accepted explicit origins, distinguishes resolution events from distinct resolved entities, and marks periods before the collection watermark or twelve-month cutoff incomplete. Separate bounded retained-history backfill deduplicates known source timestamps without claiming complete transition history or historical severity. Numeric cleanup uses the existing retention runner, UTC calendar-month cutoffs and bounded continuation. Report-enabled bounded text, availability/analytics coverage, complete fact selection, durable generation, rendering and receipt-backed delivery are implemented. The capped synthetic Luna/Terra evaluation is recorded in evals/smart-reports/results-20261107.md; production/provider activation remains separate.

Report collection uses `storage/report-collector-store.ts` and the additive
`report-collector-schema.ts` forward migration. The existing serial report lane
runs at most one SQL-only batch every five seconds while reporting is enabled,
resumes saved bounded cursors and checks the saved creator and frozen origins.
Initial numeric backfill gives way to five-minute bounded redacted summary
refreshes. This lane holds no locks over provider or object-storage work.

`storage/report-health-store.ts` records numeric observed recovery inside the
existing health executor's result transaction after a threshold-backed real
failing-to-passing transition. Its additive schema and bounded period reader feed
canonical report health evidence without URLs or raw retention extensions.

`storage/report-allowance-store.ts` and `smart-reports/report-allowance.ts` own
anchored monthly generation usage and bounded current-schedule forecasts. API,
CLI, ordinary MCP and the reusable Reports allowance Card share the same reader.
`billing/business-sales-policy.ts` separately gates fresh Business admission;
API composition requires an explicit launch switch and configured reporting/AI,
while existing paid subscription and reconciliation readers retain access.

`storage/referral-benefit-store.ts` and its additive forward schema retain the
identity-fenced first eligible customer invoice reservation. The pure decision
lives in `referrals/customer-benefit.ts`; read-only provider coupon validation is
in `referrals/stripe-referral-coupon.ts`. Current Owner/attribution checks and
provider/customer identity fences apply before reservation. Checkout preserves
its exact coupon/attribution request. Verified finalisation facts consume the
benefit independently of collected cash. `referral-benefit-reconciliation.ts`
prepares a persisted exact-draft intent after a zero/trial bill;
`referrals/stripe-benefit-recovery.ts` validates and updates only that invoice
outside locks. Lost acknowledgements read back/replay the same invoice. Missing
finalised discounts remain held for reconciliation. No provider programme is
activated by these local changes.

`storage/business-account-export.ts` adds fixed, bounded pages to the existing
browser-Owner account export. It reuses current report scope readers, exposes
only closed delivery/financial projections and keeps canonical report downloads
on their authenticated paths. Numeric pages preserve origin identity and current
retention. Default export data and artifact handling remain intact with an added
section manifest. Report-history and export cursors preserve database timestamp
precision so adjacent records cannot be skipped within a millisecond.

The private cloud companion verifies `business-tier-v1` image labels before
hosted migration/startup and protects the selected previous stable API/worker.
A sales-disabled bridge precedes a second verified image rollout and separately
authorised Business activation. Environment-only activation checks the retained
rollback pair; legacy source rollouts cannot replace a Business-aware runtime.
The helper is read-only and performs no deployment or provider mutation itself.
