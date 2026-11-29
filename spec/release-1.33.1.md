# Core 1.33.1 release

The owner accepted the local dashboard corrections and authorised a patch release
on 29 November 2026, followed by owner-only Internal Maintenance activation.
The previous complete train is recorded in [release 1.33.0](release-1.33.0.md).

## Distribution decisions

| Distribution | Decision | Current → proposed | Reason |
| --- | --- | --- | --- |
| Core API, worker and dashboard | Publish | 1.33.0 → 1.33.1 | Shared pinned table menus, Health layout repair and compact card captions. |
| Site | Retain | 1.13.2 → 1.13.2 | No source changes. Deploy the verified existing site revision with the stack. |
| CLI, MCP, OpenClaw and portable skill | Retain | 1.31.0 → 1.31.0 | No installed behaviour or contract changes. |
| Shared types | Retain | 3.10.0 → 3.10.0 | No shared schema changes. |
| Redaction | Retain | 2.8.0 → 2.8.0 | No capture or redaction changes. |
| Private auth and MCP core | Retain | 0.1.0 → 0.1.0 | No independent publication. |
| Codex plugin | Retain | 1.9.2 → 1.9.2 | No installed instructions or MCP pin change. |
| Claude Code plugin | Retain | 1.25.2 → 1.25.2 | No installed instructions or MCP pin change. |
| Gemini extension | Retain | 1.8.2 → 1.8.2 | No installed instructions or standalone repository changes. |
| Node and Browser SDKs | Retain | 3.3.0 → 3.3.0 | No SDK, adapter or relay changes. |
| Python SDK | Retain | 3.1.0 → 3.1.0 | No installed SDK changes. |
| PHP SDK | Retain | 2.2.0 → 2.2.0 | No installed SDK changes. |
| Go, Java, Android, Swift and React Native | Retain | 3.2.0 → 3.2.0 | No SDK or native bridge changes. |
| Rust SDK | Retain | 1.1.1 → 1.1.1 | No source or packaging changes. |
| Ruby SDK | Retain | 2.2.1 → 2.2.1 | No source changes. |
| .NET SDK and WordPress plugin | Retain | 2.2.0 → 2.2.0 | No installed package changes. |
| GitHub Action | Retain | 2.0.1 / v2 → same | No implementation changes. |
| OpenAI plugin candidate | Retain | 1.1.0 → 1.1.0 | No tool contract or portal change. |
| Managed project skill | Retain | unversioned | No installed instructions change. |
| Host CLI and installed Work skill | Retain | 1.30.0 / 1.0.1 → same | Existing operator installation retained. |
| Organisation profile | Retain | unversioned | No changes. |
| Private cloud tooling | Retain | unversioned | Commit Maintenance environment wiring and rollout receipt. |
| Smithery | Retain | retired | Retired channel. |

## Qualification and rollout

FR-WEB-09, AC-WEB-09 and the existing shared table primitives own the table
corrections. FR-AVC-05a owns Maintenance and its verified-email operator gate.
The numeric history, 33-day cleanup and comparison coverage policy retain their
existing implementation.

All 18 checkouts were fetched. Only core and private cloud contain pending
changes. The intentionally local JavaScript archive remains a local reference.
No new migration, customer configuration change or maintenance window is selected.
The deployed 110-checksum schema remains the upgrade baseline.

Qualify the immutable candidate with the focused dashboard/API tests, full CI,
audits, standalone dashboard typecheck, formatting, production build and canonical
core release workflow. Private deployment tests qualify configuration rendering,
owner-list validation and the normal rollout boundaries.

Publish the canonical patch and deploy the full stack from exact product and
retained site SHAs. Retain the currently verified 1.33.0 API/worker images.
Then enable the dedicated Maintenance flag and owner allowlist through the hosted
workflow after confirming compatible active and retained rollback writers.
Verify readiness, migration checksums, exact dashboard assets, public routes,
existing package installs and owner access without opening a maintenance window.

## Verified release ledger

| Surface | Immutable source and workflow | Outcome |
| --- | --- | --- |
| Candidate | `803577631388fa460337d5a5baf6e5d504d52e8a` · [full CI](https://github.com/debugbundle/debugbundle/actions/runs/46254188174) | Passed all jobs, changed-file coverage, PDF checks and builds. |
| Canonical core 1.33.1 | `7638ffef71d075e37f25d8dbcef670be0b13043d` · [release](https://github.com/debugbundle/debugbundle/actions/runs/46258092020) | Published tag `v1.33.1` resolves to the merge commit with the candidate's identical tree. |
| Hosted API, worker, dashboard and site | Cloud `87c982256ab7daa50af8145e6c16154f0e78f936` · [rollout](https://github.com/debugbundle/debugbundle-cloud/actions/runs/46258941965) | Successful full immutable-image and asset rollout with authorised Maintenance configuration. |
| Site 1.13.2 retained | `aac0028d642c90241bb9effc0e0871455b83f6ca` | Existing site revision rebuilt and deployed by the stack. |
| Deployed source checks | [CI](https://github.com/debugbundle/debugbundle/actions/runs/46258090757) · [CLI compatibility](https://github.com/debugbundle/debugbundle/actions/runs/46258090819) | Merge tree matches the fully qualified candidate. Final handoff also requires successful checks on the receipt commit. |

Local qualification passed the high-severity dependency audit, complete lint,
core and standalone dashboard typechecks, API checks (44 cases), worker checks
(460 cases), production dashboard build, formatting and 84 focused cases.
The earlier shared OIDC declaration error did not reproduce. All 168 dashboard
suites passed with 1,221 cases; the conditional Ljubljana timezone case was also
executed separately with all six cases passing. Shared menu coverage reached
100% lines and 82.14% branches. The smaller subset's coverage shortfall was
resolved by exercising the existing complete caller suite. No threshold changed.
Private deployment checks passed all 61 cases in the prescribed Linux Docker
runner. Direct macOS execution encounters its filesystem-sensitive rollback
fixtures; the supported runner passed without changing those checks.

Fresh registry installs verify retained CLI/MCP 1.31.0, shared-types 3.10.0 and
redaction 2.8.0. The installed MCP exposes 241 tools. Fetched companion tags,
retained registry receipts and the canonical Rust registry gate corroborate the
independent versions above. MCP publication is retained, so no ecosystem publish
pipeline is selected.

Independent production readback verifies both services at root version 1.33.1
and source `7638ffef71d075e37f25d8dbcef670be0b13043d`, healthy with zero restarts
and no OOM. Worker processing is enabled on `postgres-v1`. All 110 applied
migration identities/checksums match the pre-deploy schema.

The shared immutable API/worker image digest is
`sha256:65239e175d0e806590af6707b49f2e2d37111855b0eaed2fe0e2b47da2b66299`.
Active release `20261129115148-e98d0c8769f1` retains verified 1.33.0 release
`20261129062305-1425d234bc9f` and its API/worker digest
`sha256:821ec4cab5e090ff4950818169a8b4252e46368e9e944d55c8ec913a61724d9f`.
The owned retention dry-run finds zero candidate directories or image refs.

API/MCP readiness, dashboard revision, nine public app/docs routes, 29 current
assets and all 29 pre-deploy asset bytes pass independently. Authenticated CLI
reads verify 100 DebugBundle incidents (1 open, 99 resolved, 0 regressed), with
identical lifecycle records, three passing monitors and a healthy doctor.

Maintenance is enabled in both live containers and the persisted configuration.
Its dedicated list contains only the verified existing owner. Deployed Internal
Analytics and Programmes lists remain owner-only. Existing protected settings
match their pre-deploy fingerprints except the authorised Maintenance settings
and deployment identity. Other opt-in controls retain their baseline.
Live anonymous and bearer-only Maintenance access-status requests return 404
with no-store. Verified-email session and scoped proof enforcement passed the
API and PostgreSQL integration gates. Browser journey acceptance is owner-led.

Private operational detail is recorded in the cloud runbook. Ignored evidence
lives under `.tmp/release-1.33.1/`. Final inventory preserves the intentional local
JavaScript archive and requires all 18 worktrees clean and synchronized.
