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

Execution results and immutable workflow links are added after verification.
