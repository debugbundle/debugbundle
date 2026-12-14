# DebugBundle 1.35.0 release ledger

Core `1.35.0` ([v1.35.0](https://github.com/debugbundle/debugbundle/releases/tag/v1.35.0),
deployed to production from `2ee36915`) ships updated USD tier and capacity
pricing, unified 14-day no-card trials with plan switching, immediate verified
paid conversion, 3DS checkout enforcement, and Turnstile protection.
Public Site `1.15.0` (`v1.15.0`) is deployed in sync.

| Surface                             | Decision | Version  | Reason                                                                                                                                                          |
| ----------------------------------- | -------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@debugbundle/shared-types`         | Publish  | `3.12.0` | Updated USD catalog pricing and immediate `getFirstPurchaseEligibility` helper.                                                                                 |
| `@debugbundle/redaction`            | Retain   | `2.9.0`  | Unchanged source; existing npm artifact integrity verified (`sha512-Ojhf8S2Qg/HX4rsqjsaHKZWCYAy0GoV/+MBDHNoXT0Mo5ieDyhItBqPLg4CxIumGRofV48WnXxnkn87pbh+gCw==`). |
| `@debugbundle/cli`                  | Publish  | `1.33.0` | Added `debugbundle billing trial switch --plan <solo\|team\|business>`.                                                                                         |
| `@debugbundle/mcp`                  | Publish  | `1.33.0` | Added `switch_trial_plan` (`244` ordinary tools).                                                                                                               |
| `@debugbundle/openclaw-plugin`      | Publish  | `1.33.0` | Added `debugbundle_switch_trial_plan`; validated on OpenClaw `2026.12.2` and `2026.6.9`.                                                                        |
| ClawHub portable skill              | Publish  | `1.33.0` | Pinned `@debugbundle/mcp@1.33.0` and `@debugbundle/cli@1.33.0`.                                                                                                 |
| Official MCP Registry               | Publish  | `1.33.0` | Published `com.debugbundle/mcp` `1.33.0` matching npm metadata.                                                                                                 |
| Codex developer plugin              | Publish  | `1.11.0` | Pinned published `@debugbundle/mcp@1.33.0`.                                                                                                                     |
| Claude Code plugin                  | Publish  | `1.27.0` | Pinned published `@debugbundle/mcp@1.33.0`.                                                                                                                     |
| Gemini CLI extension                | Publish  | `1.10.0` | Pinned published `@debugbundle/mcp@1.33.0` in standalone repo `v1.10.0`.                                                                                        |
| Standalone SDKs & Hosted OpenAI MCP | Retain   | Current  | Unchanged runtime; hosted OpenAI MCP keeps its read-only catalog.                                                                                               |

## Release checks

- **npm shared-types `3.12.0`:** published via [workflow 49242015611](https://github.com/debugbundle/debugbundle/actions/runs/49242015611) (`sha512-/RN0zzHx9CSf6sMCb5KOKQmlfuZNfNw4MXBx3/dZLUwIsEXeF+S5R5nX6cFtbfxKY3ZELLMtugZ2PsKWQoimRw==`), root workspace updated and locked.
- **npm CLI `1.33.0`:** published via [workflow 49242021370](https://github.com/debugbundle/debugbundle/actions/runs/49242021370) (`sha512-Mml0gu2/UQTABr1fV29IVtGHlQcijnLDc9Knq0MrPvwt6DRYFyRMYz0sWknttssohMHt0a/Xz/vCowK8Qgp+bw==`), passed Node 22/24/26, upgrade from `1.10.0`, Muse check, and registry install smoke.
- **npm MCP `1.33.0`:** published via [workflow 49242027038](https://github.com/debugbundle/debugbundle/actions/runs/49242027038) (`sha512-CT+LFnY6ooii3QPpO/5RlUxGkIXsTwezeYQluxNlXs024u0uNkAJK4pnjyxZ49h2oNk+Q7PlvfCCtBo87lQdoA==`), passed published smoke and Codex published smoke (`244` tools).
- **MCP Ecosystem:** `com.debugbundle/mcp` `1.33.0` verified `found` on Official MCP Registry; ClawHub skill `debugbundle` `1.33.0` verified `found` (`ClawScan` `benign`, moderation `clean`, 6/7 top-10 discovery); `@debugbundle/openclaw-plugin` `1.33.0` verified `found` on ClawHub (`rd7ec3ffzw0aj1ajxzz3b2fzpn8m3rxp`, `ClawScan` `benign` with high confidence across all five dimensions, `TruffleHog` `clean`) after passing OpenClaw `2026.12.2` / `2026.6.9` / ClawHub Plugin Inspector (`0 breakages, 0 warnings, 0 findings`).
- **Developer clients:** Codex `0.153.1` (`MCP_SMOKE_PUBLISHED=1`), Claude Code `2.1.277` (`1.27.0`), and Gemini CLI `0.61.0` (`1.10.0`, standalone commit `4a0a2a2ac6acae6d0b82103af1628a68dd0e1697`, ZIP SHA-256 `78eee63e704e5b78f9bda81236760eca59f3bffa25fa329f76b4f413e0b7b317`) all discovered 244 tools against published `@debugbundle/mcp@1.33.0`.
- **Integration fixes:** updated 5 offer Postgres integration test suites (`offer-programmes`, `offer-api`, `offer-choice`, `offer-first-purchase`, `offer-provider`) to match Core `1.35.0` pricing and immediate day-0 conversion eligibility; all 14 offer suites (`143 tests`) and all 5 billing/trial suites (`33 tests`) passed against isolated tmpfs Postgres. See [agent distribution ledger](agent-distribution-ledger.md).
