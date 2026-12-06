# DebugBundle 1.33.2 release

The Core patch corrects the dashboard display, weekly improvement reviews and
worker receipt handling. It also updates cross-spawn, React Router and ws.
OpenClaw development tooling removes the affected tar dependency. The minimum
supported OpenClaw host remains 2026.6.9. The Core patch has no schema migration.

| Surface | Decision | Version and reason |
| --- | --- | --- |
| Core and hosted dashboard | Publish | 1.33.2 contains backward-compatible fixes. |
| Site | Publish | 1.13.3 ships the new article, updated setup guides and generated API reference. |
| CLI and MCP | Publish | 1.31.1 changes generated guidance and recognizes unedited legacy managed instructions during upgrade. |
| OpenClaw and ClawHub skill | Publish | 1.31.1 ships updated executable guidance and aligns the skill's install references with the published clients. |
| Codex, Claude Code and Gemini | Publish | 1.9.3, 1.25.3 and 1.8.3 update installed guidance and adopt MCP 1.31.1. |
| Shared types and redaction | Retain | 3.10.0 and 2.8.0. The uptime formatter is internal, and the published package-root schemas and redaction behavior are unchanged. |
| SDKs, GitHub Action and organisation profile | Retain | This release does not change their shipped behaviour. |
| Hosted OpenAI plugin | Prepare | Refresh the existing 1.1.0 candidate from the verified hosted digest. Portal review and publication require separate approval of the exact candidate. |

Qualify the release branches before publishing. Promote the marketplace source
after exact npm installs pass. Deploy the dashboard and Site from the approved
immutable revisions and confirm the hosted identity, readiness, rollback pair
and live article. Record publication and production evidence after rollout.
