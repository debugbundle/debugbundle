# DebugBundle 1.34.0 release

Release plan for 13 December 2026. [FR-SEC-01 through FR-SEC-05](requirements.md),
[acceptance](acceptance.md#application-security-acceptance) and the
[SDK and framework support matrix](../contracts/security-events.md#sdk-capability-safety-and-reliability-parity)
govern this rollout. Decisions below describe scope. Verify each published artifact independently.

| Distribution | Decision | Version and change |
| --- | --- | --- |
| Core and hosted app | Publish | 1.34.0 adds Application Security, alert routing, Reports v3, preventative planning and onboarding changes. |
| Shared types and redaction | Publish | 3.11.0 exports security schemas. 2.9.0 protects source secrets and reference keys. |
| Node and Browser | Publish | 3.4.0 adopts both shared packages. Node adds backend decisions and Next.js request capture. |
| Python, PHP, Go, Java, Ruby, .NET and Rust | Publish | 3.2.0, 2.3.0, 3.3.0, 3.3.0, 2.3.0, 2.3.0 and 1.2.0 add server security decisions, identity-free use and redaction. |
| Android and Swift | Publish | 3.2.1 protects source secrets and reference keys. Use public SPM and immutable Git pods for Swift. |
| React Native | Publish | 3.2.1 updates JS privacy and uses qualified native 3.2.1 releases. Verify both bridges and Expo. |
| WordPress | Publish | 2.3.0 adds failed sign-in support and bundles PHP 2.3.0 and Browser 3.4.0. |
| CLI and ordinary MCP | Publish | 1.32.0 adds security operations and client guidance. |
| Official MCP registry, ClawHub skill and OpenClaw plugin | Publish | 1.32.0 updates the server record, installed instructions, installer pins and tools. |
| Codex, Claude Code and Gemini CLI | Publish | 1.10.0, 1.26.0 and 1.9.0 add installed guidance and use MCP 1.32.0 after its registry smoke. |
| Hosted OpenAI MCP | Retain | INV-26 preserves the 23-tool surface and report v1. No directory submission. |
| Site | Publish | 1.14.0 updates product pages, documentation, preview links and generated reference data. |
| GitHub Action and organisation profile | Retain | No distribution change. |

Apply the checksum-verified forward migration `202612130001_add_application_security`
before API and worker startup. Check readiness, mixed-version access and the
rollback pair. Keep the additive schema on application rollback. Preserve
existing feature settings. Consumer applications and WordPress installations
are outside this rollout.

## Release checks

The [shared packages](https://github.com/debugbundle/debugbundle/actions/runs/49141615650)
and [JavaScript SDKs](https://github.com/debugbundle/debugbundle-js/actions/runs/49142570502)
passed public installation checks. The Node and Browser archives pin both
shared releases. The API, worker, dashboard and site passed capture, delivery
and privacy checks using the installed SDKs. All 12 companion privacy
fixtures match the 28-case corpus.

The [WordPress.org delivery](https://github.com/debugbundle/debugbundle-wordpress/actions/runs/49144059034)
published 2.3.0. The public ZIP contains the Browser 3.4.0 asset with SHA-256
`bfef4217f21b152ab96c4ab73b83c7615ce8a7b65fe88f49d5f2a9f0602ade73`
and PHP 2.3.0 from `20bbd811`. The [agent ledger](agent-distribution-ledger.md)
records the npm, MCP Registry, ClawHub and developer client checks.

The isolated storage and security integration run passed 47 tests, including
the installed Node SDK. The forward migration checksum is
`b0fe29e39e9699161e0996a0f5a56b6b91de95d77fd1d65d900bd91b8024c938`.
Compare the 110 previous ledger entries unchanged and verify the single new
entry before promoting the dashboard.

[Rust 1.2.0](https://github.com/debugbundle/debugbundle-rust/actions/runs/49150609268)
passed installed application tests. The crates.io API, sparse index and downloaded
archive matched SHA-256 `a8755b6fb52e70d07560dcc5cf597a271b897a249a6794ba315cd923f1f75b36`
before the SDK manifest was updated.
