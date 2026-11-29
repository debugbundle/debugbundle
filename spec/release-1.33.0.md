# DebugBundle release train — 29 November 2026

The owner authorised all intended pending DebugBundle changes, commits, pushes,
eligible publications and production deployment. The owner completed manual UI
review and accepted the dashboard and Project Improvements 404 table. Consumer
products, customer-data mutations and separate feature activations are excluded.

## Distribution decisions

Versions below are independent. Documentation and release-tooling changes are
committed even when their installed package retains its version.

| Distribution                               | Decision | Current → proposed | Shipped change or retention reason                                                                                                                                  |
| ------------------------------------------ | -------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core API, worker and dashboard             | Publish  | 1.32.1 → 1.33.0    | Additive alert coverage, incident trends, invite resend, retained route evidence and monitoring/allowance controls; accepted dashboard and table improvements.      |
| Public site                                | Publish  | 1.13.1 → 1.13.2    | Next.js 16.4.5 security correction, updated guides and standalone downloadable contracts/examples.                                                                  |
| CLI                                        | Publish  | 1.30.1 → 1.31.0    | New coverage, maintenance, trend, resend and route-evidence interfaces; bounded Pino/Go JSON and streaming log input.                                               |
| Ordinary MCP / official Registry           | Publish  | 1.30.1 → 1.31.0    | Matching additive management/read tools and schemas, preserving old tool contracts.                                                                                 |
| OpenClaw plugin                            | Publish  | 1.30.1 → 1.31.0    | Bundled ordinary MCP capabilities and manifest declarations.                                                                                                        |
| ClawHub portable skill                     | Publish  | 1.30.1 → 1.31.0    | Executable notification-setup guidance and exact CLI/MCP installer pins.                                                                                            |
| Shared types                               | Publish  | 3.9.0 → 3.10.0     | Optional analytics series, maintenance coverage and notification setup contracts.                                                                                   |
| Redaction                                  | Retain   | 2.8.0 → 2.8.0      | No changed redaction implementation or installed behaviour. Shared publication must verify identical existing bytes.                                                |
| Private auth / MCP core workspace packages | Retain   | 0.1.0 → 0.1.0      | Delivered through qualified core/client bundles; no independent npm distribution selected.                                                                          |
| Codex developer plugin                     | Publish  | 1.9.1 → 1.9.2      | Executable notification guidance and MCP 1.31.0 adoption.                                                                                                           |
| Claude Code developer plugin               | Publish  | 1.25.1 → 1.25.2    | Same installed guidance and MCP adoption.                                                                                                                           |
| Gemini CLI extension                       | Publish  | 1.8.1 → 1.8.2      | Same installed guidance and MCP adoption; standalone repository and Release ZIP.                                                                                    |
| Node and Browser SDKs                      | Retain   | 3.3.0 → 3.3.0      | Capture implementations, adapters and relays unchanged.                                                                                                             |
| Python SDK                                 | Retain   | 3.1.0 → 3.1.0      | No installed SDK changes.                                                                                                                                           |
| PHP SDK                                    | Retain   | 2.2.0 → 2.2.0      | No installed SDK changes.                                                                                                                                           |
| Go SDK                                     | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes; native log parsing belongs to CLI.                                                                                                        |
| Rust SDK                                   | Retain   | 1.1.1 → 1.1.1      | Committed tooling isolates temporary build outputs and repairs release checks; immutable crate behaviour is unchanged. Commit tooling without a crate bump.             |
| Ruby SDK                                   | Retain   | 2.2.1 → 2.2.1      | No installed SDK changes.                                                                                                                                           |
| Java SDK                                   | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes.                                                                                                                                           |
| .NET SDK                                   | Retain   | 2.2.0 → 2.2.0      | No installed SDK changes.                                                                                                                                           |
| Android SDK                                | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes.                                                                                                                                           |
| Swift SDK / Git pod / SPM                  | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes; no new CocoaPods channel selected.                                                                                                        |
| React Native / native bridges              | Retain   | 3.2.0 → 3.2.0      | Compatible unchanged native dependencies and wrapper.                                                                                                               |
| WordPress plugin                           | Retain   | 2.2.0 → 2.2.0      | Unchanged bundled PHP/Browser SDKs; no site installation authorised.                                                                                                |
| Restricted OpenAI connection/plugin        | Retain   | candidate 1.1.0    | Refresh only local candidate source/image evidence. The registered read-only connection and frozen 23-tool contract stay unchanged; no portal publication selected. |
| Managed project agent skill                | Publish  | unversioned        | Refresh executable notification guidance and its ownership hash; validate the managed repository installation independently of the retained host CLI.               |
| Installed read-only Work plugin skill      | Retain   | 1.0.1 → 1.0.1      | The installed read-only connection skill remains independent; no host cache rewrite or portal publication is selected.                                              |
| GitHub Action                              | Retain   | 2.0.1 / v2         | Both existing tags resolve to b219894a; no changed implementation or distribution requirement.                                                                      |
| GitHub organisation profile                | Retain   | unversioned        | No pending change.                                                                                                                                                  |
| Private cloud deployment tooling           | Retain   | unversioned        | Existing immutable deployment workflow; add private operational receipt.                                                                                            |
| Smithery MCP / skill                       | Retain   | retired            | Preserve history; exclude retired publication targets.                                                                                                              |

## Scope, requirements and review

FR-AVC and AC-AVC-SEVERITY/05a cover monitoring severity, verified network
coverage and maintenance. FR/AC-ALT-PREVIEW and ALT-ENV cover read-only coverage
and environment filtering. FR/AC-CLI-16 cover bounded native log input.
AC-AUTH-12a covers invitation rotation and delivery outcomes. AC-EVT-08f covers
retained, scoped post-deploy 404 evidence. FR-ANL-29a covers shared overview and
bounded analytics series. Billing admission, object cleanup and worker durability
retain their documented transactional, retry and privacy boundaries.

All 13 maintained capture surfaces, framework adapters, browser relays, wrappers
and native bridges were inventoried. This release changes no SDK emission,
transport, hook, privacy or wire envelope. CLI log readers/conversions are
qualified separately from installed SDK capture. The Rust changes are tooling,
not a new capture capability. Existing public interfaces and defaults remain
compatible; ordinary automation calls the same domain services as the dashboard.

Pre-ship review covers bad input, concurrent admission/resend, partial object and
notification failure, privileged operator proofs, project isolation, resource
cleanup, public contracts, migration ordering and rollback. SEC-01–06, SEC-11,
SEC-12–16, SEC-21–27 and the independent OpenAI invariants remain applicable.
No source secrets, private cloud files or intentionally local evidence may enter
the public release. The existing oversized improvement UI test is split by list
and detail concerns with a shared fixture, preserving its assertions.

## Qualification and rollout

The fetched inventory covers core, site, twelve SDK repositories and four
companions under `.local-repos/`. All started synchronized with their remotes;
only core, site and Rust had pending intended changes. Local evidence stays under
ignored `.tmp/release-20261129/`; private runtime details stay in the cloud repo.

The independent production baseline is core 1.32.1 at
`66e8a15e6f1f54ef610a29e9063d94aa38428949`. Rehearse the 13 ordered forward
migrations on that schema, test predecessor API after migration and rollback,
and require readiness to reject missing/checksum-invalid migrations. The usual
hosted workflow applies migrations before candidate runtime promotion. No
bootstrap-based upgrade or destructive schema contraction is selected.

Preserve all currently active settings. Leave the following new opt-ins false:
`ALERT_ENVIRONMENT_WRITES_ENABLED`, `AVAILABILITY_SEVERITY_WRITES_ENABLED`,
`OBJECT_NAMESPACE_CLEANUP_ENABLED`, `AVAILABILITY_MAINTENANCE_ENABLED`, and every
`*_MONTHLY_ATOMIC_ADMISSION_ENABLED` control. Do not create a maintenance window,
set operator access, enable a meter or cleanup worker, send a provider canary or
change customer capture/notification configuration. A later activation must
qualify every writer and the retained rollback pair independently.

Publish shared schemas and clients from the reviewed release branch. Require
fresh-cache exact registry installs before promoting unpublished installer pins
to main. Complete the MCP ecosystem pipeline from the published npm artifact,
including exact-version ClawScan/moderation, discovery and native installation.
Retired Smithery publishers remain excluded. Publish the three developer
packages through their established sources after npm availability.

Deploy the backend before new clients when necessary, then publish accepted
dashboard and public-site assets from immutable qualified revisions. Retain
exactly the active release and one verified previous stable API/worker image
pair. Verify migrations, versions, labels/digests, readiness, app build marker,
public docs/assets and unchanged protected settings independently after rollout.

The standalone dashboard typecheck reproduced TS7016/TS7006 because its
project did not include `packages/auth/src/oidc-provider.d.ts`. The existing
declaration is now explicitly included; `make web-typecheck` verifies that
project independently. No runtime dependency or OIDC behaviour changes.

Local isolated rollback qualification accepts `MIXED_API_SUBNET` when Docker
default pools are exhausted. Docker validates overlap, and the ownership-labelled
network is removed by the existing bounded cleanup.

The initial full storage run passed 206 cases and exposed one stale exact
bootstrap-history expectation: the declared incident-trends forward migration
was missing from the expected list. The assertion now explicitly includes that
migration, retaining readiness and checksum checks. The frozen ordinary MCP
contract also caught a changed existing summary description and an undeclared
optional extension. The existing description is preserved and the documented
`includeSeries` boolean is admitted explicitly without changing old fields.

The first complete CI coverage run completed all groups and found one stale
startup-query count. Incident-trends readiness deliberately adds a 43rd query;
the assertion now includes that exact guard. A new negative startup case verifies
that missing trend storage still prevents listening despite a complete ledger.
All 46 focused runtime/schema tests pass. Production startup code is unchanged;
the corrected full candidate subsequently passes coverage, PDF and build gates.

The isolated CI database registry also omitted new monitoring, admission and
trend regression suites. It now collects those database-only cases. Namespace
deletion uses the same assertions with both a real S3 store and a database-only
transport fixture; the latter makes its durable state transitions part of CI
coverage without an external provider. The expanded PostgreSQL-only run passes
150 cases in 23 suites. The two original real-S3 cases pass independently after
serialising local Docker checks. Avatar ownership and independently authorised
object families have focused namespace-writer tests. Coverage thresholds and
production storage code are unchanged.

The next complete run passed all 147 test groups and exposed three remaining
changed-file coverage gaps. Health summaries now test fully paused versus
waiting checks, and the analytics overview tests its delayed first-load
placeholders and successful replacement. The public-flow rehearsal uses only
PostgreSQL, so its unnecessary bucket setup is removed and it joins isolated
CI coverage. Its quota case verifies rejection before mutation without recording
a claim; existing rollback and idempotency cases are retained. The focused run
passes 36 UI/helper cases and six real-database flow cases. Health-summary and
flow-admission statement/line/function coverage is 100%; overview functions
reach 89.47%. No runtime source or coverage threshold changed.

The broader database lane then exposed a historical test's global empty-table
assumption: September retention correctly leaves a later flow run alive. A
separate unexpired project reproduces the same failure locally. Assertions now
scope expired runs and aggregate counts to the fixture's projects and explicitly
require the unexpired row to survive. The six flow cases pass with that extra
fixture; production retention logic and its expiry conditions are unchanged.

## Receipts

### Source and publication

The qualified candidate is `b2ed14d55e4f340e98b672bf31cc13e41b4fe730`.
[PR 27](https://github.com/debugbundle/debugbundle/pull/27) merged it as
`afe5f215f89a552e0ebb0a3de207665aec605b9e`; both complete Git trees are
`1ba60ab7f1a04062e291da46a8fa466907428308`. The canonical `v1.33.0` tag and
[Release](https://github.com/debugbundle/debugbundle/releases/tag/v1.33.0)
resolve to that merge. Receipt-only follow-ups retain these immutable releases.
Their final checks remain visible in the repository's commit check history.

| Surface                                       | Source                                                  | Terminal workflow / receipt                                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Core 1.33.0                                   | `afe5f215`                                              | [Canonical release](https://github.com/debugbundle/debugbundle/actions/runs/46232897288)                                                                     |
| CLI 1.31.0                                    | `b2ed14d5`, `cli-v1.31.0`                               | [npm release](https://github.com/debugbundle/debugbundle/actions/runs/46231726373)                                                                           |
| MCP 1.31.0                                    | `b2ed14d5`, `mcp-v1.31.0`                               | [npm release](https://github.com/debugbundle/debugbundle/actions/runs/46231726377)                                                                           |
| Shared types 3.10.0; redaction 2.8.0 retained | `529bef60`, peeled `shared-js-v3.10.0`                  | [Shared release](https://github.com/debugbundle/debugbundle/actions/runs/46211405109)                                                                        |
| Site 1.13.2                                   | canonical tag `e647eb26`; docs-only deployed `aac0028d` | [Release](https://github.com/debugbundle/site/actions/runs/46209287836), [final site CI](https://github.com/debugbundle/site/actions/runs/46221543918)       |
| Rust tooling; crate 1.1.1 retained            | `8b548d47`; immutable crate tag `295a475c`              | [All eight CI jobs](https://github.com/debugbundle/debugbundle-rust/actions/runs/46212955742)                                                                |
| Codex 1.9.2 / Claude Code 1.25.2              | core public main `afe5f215`                             | Public Git marketplace installation and native discovery/auth/local/update/removal checks pass.                                                              |
| Gemini 1.8.2                                  | `acf591ac8497dcae3eeec1fc358529c3efea9ac2`              | [Matching tag and Release ZIP](https://github.com/debugbundle/debugbundle-gemini/releases/tag/v1.8.2); five-file public parity and native installation pass. |

Both official npm client archives match their SHA-512 registry integrity,
`gitHead`, latest pointers and every unpacked file of the exact-source rebuild.
CLI archive SHA-256 is
`2afe7ecb00b4528302e6e5492f42b468a94e4e138600003ce718c0cc11faa010`;
MCP is `2228536a48c83012c81ed2ba5163515018f1f6be0f1913d3f8d069eb34a7baa3`.
Fresh empty-cache installations pass CLI and MCP checks on Node 22, 24, 26.0,
26.2 and current 26. An older local MCP archive predated the deliberate legacy
tool-description correction; rebuilding the exact tag closes that comparison.
No immutable package was overwritten or republished to address stale evidence.
Shared archives also match exactly, and a fresh registry consumer passes.

### Qualification

[Candidate CI](https://github.com/debugbundle/debugbundle/actions/runs/46226074887)
passes all 147 test groups, coverage for 289 changed source files, 18 PDF cases,
lint, types, audits and builds. The unchanged coverage policy admits 38 existing
below-threshold files through changed-line coverage; merged coverage is 89.09%
lines, 90.71% functions, 79.89% branches and 87.54% statements.
[All five CLI compatibility lanes](https://github.com/debugbundle/debugbundle/actions/runs/46226074857)
pass. The three Gemini jobs originally required the unpublished MCP dependency;
the same-source rerun passes after publication.

The final general integration run passes 209 cases across 49 suites with the
published Browser SDK 3.3.0 enabled. Expanded PostgreSQL-only coverage passes
156 cases in 24 suites, including public-flow rollback/idempotency/quota denial.
Real-S3 namespace deletion assertions also pass independently. Workspace and
standalone dashboard types pass, including the existing OIDC declaration fix.
Core's high-severity audit passes with no high or critical advisory; its 11 low
and 44 moderate findings remain visible. Site has zero registry advisories and
zero open Dependabot alerts; 138 tests, types and its 153-page export pass.
The predecessor-schema/migration/rollback rehearsal and private deployment tests
pass without bootstrap upgrades or destructive schema changes.

Rust's native Windows lane now pins upstream cargo-llvm-cov fix
`461a4ace7a911d97b0003a86a527a40c93ca1d2e` for Cargo 1.100's v2 object layout.
A Docker reproduction distinguishes the released tool's missing-object coverage
from the fixed report. All 55 production modules exceed 80% (minimum 80.4734%);
the 783,366-byte Windows LCOV SHA-256 is
`ec55dc5e786ea2169522c9cb73a019078268db3fe862e9b07aaafd653572d32c`.
Crate source, Cargo manifests and the non-yanked 1.1.1 archive remain unchanged;
crates.io checksum is
`cd4d5c7bf6e6fb2dfff0059723b96b477efc2218ba06b83d6d2b797b9800c631`.

Retained SDK check refreshes pass on unchanged sources: [Ruby](https://github.com/debugbundle/debugbundle-ruby/actions/runs/45678560555)
keeps its 1.5-second performance budget; [Android](https://github.com/debugbundle/debugbundle-android/actions/runs/45676864584)
rechecks the transient Robolectric dependency fetch; [React Native](https://github.com/debugbundle/debugbundle-react-native/actions/runs/45681811823)
passes all 19 jobs, including bare native and Expo paths. No SDK source or
threshold was changed for those retries. Registry readback verifies 14
npm/NuGet/WordPress identities and all 18 Java/Android Maven artifacts; the
other SDK registries and exact Swift/Action Git tags also match retained versions.

### Agent distributions

The mandatory local ecosystem pipeline starts from public MCP 1.31.0. Both
OpenClaw preflights, package inspection and publish dry-run pass before any
publisher writes. Official Registry, ClawHub skill and OpenClaw plugin all
resolve exact version 1.31.0. Both final ClawScan reviews are clean/benign and
skill moderation is clean and unblocked. Three SkillSpector warnings remain in
the full report and were adjudicated benign by the platform's final review;
that review records medium confidence and a partial local-reference limitation.
This is not a claim that every individual scanner passed. VirusTotal and
Smithery remain retired; no retired publisher was invoked.

| Capability discovery query                    | Rank | Top 10 |
| --------------------------------------------- | ---- | ------ |
| error reporting incident monitoring live apps | 1    | Pass   |
| runtime error reporting                       | 1    | Pass   |
| crash reporting                               | 1    | Pass   |
| incident response                             | 17   | Miss   |
| production monitoring                         | 1    | Pass   |
| health checks                                 | 3    | Pass   |
| debug bundles                                 | 1    | Pass   |

Six of seven queries pass the agreed minimum of five. Normal public plugin
installation on OpenClaw 2026.11.11 matches the qualified entry bytes and passes
native scoped requests, without force or a local-trust override. The packed
candidate independently passes the supported 2026.6.9 floor and Node 22/24/26.
[Skill](https://clawhub.ai/debugbundle/skills/debugbundle) ·
[Plugin audit](https://clawhub.ai/debugbundle/plugins/openclaw-plugin/security-audit?version=1.31.0)

Codex 0.153.1 and Claude Code 2.1.277 discover all 241 ordinary tools through
fresh public marketplace installs. Local evidence, saved login, rejected
credentials, missing-auth boundaries and removal pass. Codex also passes its
public Git update/reinstall path. Gemini CLI 0.61.0 passes native public Git
install/update, published CLI setup, local evidence, saved login, access denial,
removal and settings preservation on Node 24. Candidate Gemini compatibility
passes Node 22/24/26. Its public update command is a same-version check; source
fixtures cover the version-change path. External gallery indexing is separate.
The downloaded Gemini ZIP exactly matches SHA-256
`cde8445722e6439ca3cdb08d35cb85bdb95f8db050c83f255894170d6cff44c8`.

The managed project skill hash is
`7751211fb6161c47d6f4ff85ccb9ea60cc8c5d6a5ec0e09edb343375538c3104`;
source installation, guidance/profile validation and doctor pass. The installed
read-only Work plugin skill 1.0.1 remains unchanged at
`c1b8405390bc0b7d16157eec05472f251e9ccc51288ebb8511c27a83d7b73b05`.
The host operator CLI retains 1.30.0. OpenAI candidate 1.1.0 only refreshes local
source/image evidence against the actual deployed digest; the frozen 23-tool
base contract, existing report supplement, registered connection and scopes
remain unchanged. No portal upload/publication or host cache rewrite occurred.

### Production and scope

Trusted private deployment source is `4452f82ea73011dc4d912af136b7ee1b8b29eff1`.
[Backend-first rollout](https://github.com/debugbundle/debugbundle-cloud/actions/runs/46231006026)
verified the compatible 1.33.0 runtime before client publication.
[Full rollout](https://github.com/debugbundle/debugbundle-cloud/actions/runs/46232852111)
then deployed immutable core `afe5f215` and site `aac0028d`, completed assets and
CloudFront invalidations, and retained the original 1.32.1 stable pair.

Independent SSH readback verifies root version 1.33.0 in both healthy containers,
zero restarts/OOM, exact revision labels, active durable-worker processing and
API/worker digest
`sha256:821ec4cab5e090ff4950818169a8b4252e46368e9e944d55c8ec913a61724d9f`.
All 110 migration identities/checksums match the candidate, including all 97
pre-existing checksums. Each container's 41 protected-value fingerprints match;
113 API and 114 worker non-identity application-setting fingerprints are
preserved. The four deployment identity fields separately match the exact
revision/ref, short version and workflow execution time. All ten new opt-ins
remain disabled/unset, and existing activations remain preserved.

The owned retention helper's independent dry-run finds no deletion candidates:
exactly active `20261129062305-1425d234bc9f` plus previous stable
`20261126203056-e456b9df6cc9`. Both original rollback images remain present at
`sha256:b91c9db0b18ebf3379f41542d8c334d585541c1943cb9586afc8f11da84df048`;
active and rollback pairs enforce capture-rules-v2. No generic Docker pruning
was used.

Independent HTTP checks pass API/MCP readiness, 14 routes, the exact dashboard
`build_id`, all 11 generated reference artifacts, 29 current linked assets and
all 24 pre-release assets with unchanged bytes. Missing pages/assets return
branded noindex 404 HTML for GET and HEAD. The accepted UI design was not changed
or subjected to an additional browser review during this train.

Authenticated CLI readback follows the incident cursor to an empty terminal page:
100 records remain **1 open, 99 resolved, 0 regressed**, with identical lifecycle
identities/states. All three existing endpoint monitors pass with unchanged
configuration. Doctor passes eight checks with no warnings/errors; local active
incidents are empty. The existing open CSS incident was not resolved or deleted.
No production synthetic event, provider canary, customer configuration/lifecycle
mutation, consumer update or separately controlled feature activation was performed.

All 18 owned checkouts were fetched and all 82 local branches inspected. Public
and private receipts stay in their owning repositories; secrets and ignored
local evidence remain excluded. The deliberately local JS analytics archive
`a3eb99ce08e8f0528dff9f6eaad156deb6345922` is preserved under the owner's
[scope-reset record](analytics-scope-reset-20261002.md); it was not pushed,
merged or deleted. Final handoff requires clean/synchronized current worktrees
and green required checks on the receipt commits. Versions and deployed runtime
identities do not move for receipt-only commits.
