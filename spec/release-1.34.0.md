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
