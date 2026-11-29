# DebugBundle release train — 29 November 2026

The owner authorised all intended pending DebugBundle changes, commits, pushes,
eligible publications and production deployment. The owner completed manual UI
review and accepted the dashboard and Project Improvements 404 table. Consumer
products, customer-data mutations and separate feature activations are excluded.

## Distribution decisions

Versions below are independent. Documentation and release-tooling changes are
committed even when their installed package retains its version.

| Distribution                          | Decision | Current → proposed | Shipped change or retention reason                                                                                                                                  |
| ------------------------------------- | -------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core API, worker and dashboard        | Publish  | 1.32.1 → 1.33.0    | Additive alert coverage, incident trends, invite resend, retained route evidence and monitoring/allowance controls; accepted dashboard and table improvements.      |
| Public site                           | Publish  | 1.13.1 → 1.13.2    | Next.js 16.4.5 security correction, updated guides and standalone downloadable contracts/examples.                                                                  |
| CLI                                   | Publish  | 1.30.1 → 1.31.0    | New coverage, maintenance, trend, resend and route-evidence interfaces; bounded Pino/Go JSON and streaming log input.                                               |
| Ordinary MCP / official Registry      | Publish  | 1.30.1 → 1.31.0    | Matching additive management/read tools and schemas, preserving old tool contracts.                                                                                 |
| OpenClaw plugin                       | Publish  | 1.30.1 → 1.31.0    | Bundled ordinary MCP capabilities and manifest declarations.                                                                                                        |
| ClawHub portable skill                | Publish  | 1.30.1 → 1.31.0    | Executable notification-setup guidance and exact CLI/MCP installer pins.                                                                                            |
| Shared types                          | Publish  | 3.9.0 → 3.10.0     | Optional analytics series, maintenance coverage and notification setup contracts.                                                                                   |
| Redaction                             | Retain   | 2.8.0 → 2.8.0      | No changed redaction implementation or installed behaviour. Shared publication must verify identical existing bytes.                                                |
| Codex developer plugin                | Publish  | 1.9.1 → 1.9.2      | Executable notification guidance and MCP 1.31.0 adoption.                                                                                                           |
| Claude Code developer plugin          | Publish  | 1.25.1 → 1.25.2    | Same installed guidance and MCP adoption.                                                                                                                           |
| Gemini CLI extension                  | Publish  | 1.8.1 → 1.8.2      | Same installed guidance and MCP adoption; standalone repository and Release ZIP.                                                                                    |
| Node and Browser SDKs                 | Retain   | 3.3.0 → 3.3.0      | Capture implementations, adapters and relays unchanged.                                                                                                             |
| Python SDK                            | Retain   | 3.1.0 → 3.1.0      | No installed SDK changes.                                                                                                                                           |
| PHP SDK                               | Retain   | 2.2.0 → 2.2.0      | No installed SDK changes.                                                                                                                                           |
| Go SDK                                | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes; native log parsing belongs to CLI.                                                                                                        |
| Rust SDK                              | Retain   | 1.1.1 → 1.1.1      | Pending changes isolate temporary build outputs and repair release checks; immutable crate behaviour is unchanged. Commit tooling without a crate bump.             |
| Ruby SDK                              | Retain   | 2.2.1 → 2.2.1      | No installed SDK changes.                                                                                                                                           |
| Java SDK                              | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes.                                                                                                                                           |
| .NET SDK                              | Retain   | 2.2.0 → 2.2.0      | No installed SDK changes.                                                                                                                                           |
| Android SDK                           | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes.                                                                                                                                           |
| Swift SDK / Git pod / SPM             | Retain   | 3.2.0 → 3.2.0      | No installed SDK changes; no new CocoaPods channel selected.                                                                                                        |
| React Native / native bridges         | Retain   | 3.2.0 → 3.2.0      | Compatible unchanged native dependencies and wrapper.                                                                                                               |
| WordPress plugin                      | Retain   | 2.2.0 → 2.2.0      | Unchanged bundled PHP/Browser SDKs; no site installation authorised.                                                                                                |
| Restricted OpenAI connection/plugin   | Retain   | candidate 1.1.0    | Refresh only local candidate source/image evidence. The registered read-only connection and frozen 23-tool contract stay unchanged; no portal publication selected. |
| Managed project agent skill           | Publish  | unversioned        | Refresh executable notification guidance and its ownership hash; validate the managed repository installation independently of the retained host CLI.               |
| Installed read-only Work plugin skill | Retain   | 1.0.1 → 1.0.1      | The installed read-only connection skill remains independent; no host cache rewrite or portal publication is selected.                                              |
| GitHub Action                         | Retain   | 2.0.1 / v2         | Both existing tags resolve to b219894a; no changed implementation or distribution requirement.                                                                      |
| GitHub organisation profile           | Retain   | unversioned        | No pending change.                                                                                                                                                  |
| Private cloud deployment tooling      | Retain   | unversioned        | Existing immutable deployment workflow; add private operational receipt.                                                                                            |
| Smithery MCP / skill                  | Retain   | retired            | Preserve history; exclude retired publication targets.                                                                                                              |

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
the corrected full candidate must still complete coverage, PDF and build gates.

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

Release is in progress. This section must be replaced with terminal workflow,
registry, production and final clean-worktree evidence before completion.
