# Changelog

## [1.33.0] - 2026-12-31

- Adopt analytics attribution/efficiency improvements and referral payout evidence/lifecycle tools from MCP 1.39.0.
- Use the published MCP 1.39.0.

## [1.32.1] - 2026-12-28

- Adopt additive `metrics.open_improvements` project metric parsing from MCP 1.38.1.
- Use the published MCP 1.38.1.

## [1.32.0] - 2026-12-25

- Adopt additive `compact` incident context brief and upgraded redaction/bundle evidence from MCP 1.38.0.
- Use the published MCP 1.38.0.

## [1.31.0] - 2026-12-22

- Adopt additive `unlinked_completions` on `get_analytics_flow_report` from MCP 1.37.0.
- Use the published MCP 1.37.0.

## [1.30.0] - 2026-12-22

- Adopt additive project website URL and logo/icon metadata and Gemini Helium report schema enums from MCP 1.36.0.
- Use the published MCP 1.36.0.

## [1.29.0] - 2026-12-17

- Adopt readable incident titles, verified occurrence context, and Noise Shield SDK-fallback hardening from MCP 1.35.0.
- Use the published MCP 1.35.0.

## [1.28.0] - 2026-12-14

- Adopt Noise Shield project defaults (`suppressThirdPartyErrors`, `suppressExtensionNoise`, `demoteRateLimitToContext`, `ignoreScriptErrors`, `sessionThresholds`) and updated browser/backend noise guidance.
- Use the published MCP 1.34.0.

## [1.27.0] - 2026-12-14

- Support switching between Solo, Team, and Business during an active 14-day no-card trial with CLI `billing trial switch` or MCP `switch_trial_plan` without resetting `trial_ends_at`.
- Use the published MCP 1.33.0.

## [1.26.0] - 2026-12-13

- Investigate project security findings with the CLI or developer MCP. Check project permissions before triage or source changes.
- Use the published MCP 1.32.0.

## [1.25.3] - 2026-12-06

- Check for several reports from the same failed page load before recommending capture rules.
- Prefer the existing CLI login and ask for a plugin connection only when the user requests it.
- Use the published MCP 1.31.1.

## [1.25.2] - 2026-11-29

- Offer scoped notification coverage review after capture or monitoring setup, with separate destination consent and provider verification.
- Adopt the published MCP 1.31.0 tools.

## [1.25.1] - 2026-11-25

- Adopt MCP 1.30.0 and add guidance for diagnosing browser resource failures and selecting scoped capture rules.

## [1.25.0] - 2026-11-17

- Adopt MCP 1.26.0 with configurable referral programmes, offer management and payout-preference tools. Preserve local authentication and existing tool permissions.

## [1.24.1] - 2026-11-14

- Adopt MCP 1.25.0 with compatible Rust evidence and additive analytics count schemas. Preserve tool permissions, local authentication and existing workflows.

## [1.24.0] - 2026-11-12

- Adopt MCP 1.24.0 for saved weekly-review plans and align Access token/Reports guidance, preserving scope, consent and existing authentication.

## [1.23.0] - 2026-11-11

- Adopt verified MCP 1.23.0 for factual report reads and weekly improvement reviews. Explain explicit Owner consent, selected projects, privacy, cadence and separate AI allowances; preserve existing authentication and investigation workflows.

## [1.21.0] - 2026-11-09

- Adopt MCP 1.21.0 with organisation access, billing/referrals and Smart Report automation while preserving local-auth and existing incident workflows.

## [1.19.4] - 2026-11-05

- Adopt MCP 1.19.4: constrain retained local artifact paths, reject symlinks across reads/rebuilds/cleanup and preserve existing valid local stores and authentication.

## [1.19.3] - 2026-11-05

- Default installation guidance to one project per system across repositories and preserve existing connections. Adopt MCP 1.19.3 with validated incident IDs and guarded cloud caches.

## [1.19.1] - 2026-11-04

- Adopt MCP 1.19.1: keep local trace correlation within its project and environment, and reject mixed retained caches until an explicit rebuild. Preserve authentication, tool schemas and valid existing local stores.

## [1.19.0] - 2026-11-04

- Adopt MCP 1.19.0 for logical services and checked project consolidation. Preserve local authentication, existing scopes and the CLI-first workflow.

## [1.18.2] - 2026-11-03

- Adopt published MCP 1.18.3 with the project-scoped, bounded doctor authentication probe. Preserve tool schemas, local auth and explicit mutation consent.

## [1.18.1] - 2026-11-03

- Adopt published MCP 1.18.2 for connected-project incident scoping and stable pagination. Preserve local authentication, tool contracts and CLI-first guidance.

## [1.18.0] - 2026-11-01

- Pin verified MCP 1.18.0 for bounded evidence explanations, explicit recovery observations and provenance. Preserve local authentication, interface guidance and existing tool contracts.

## [1.17.0] - 2026-10-19

- Adopt verified MCP 1.17.0 with account and project notification preferences, channel pauses and daily email digest schedules. Preserve local authentication and existing tool contracts.

## [1.16.0] - 2026-10-17

- Adopt verified MCP 1.16.0 and expanded browser resource noise guidance. Preserve existing tool contracts, authentication, capture defaults and reviewed rule scope.

## [1.15.0] - 2026-10-10

- Adopt published MCP 1.15.0 with owner-authorized public status settings, project/check choices, saved preview and publication controls. Preserve existing authentication, tool contracts and CLI-first guidance.

## [1.14.0] - 2026-10-07

- Adopt published MCP 1.14.0 with real-app verification, organization GitHub disconnect and all lifecycle webhook test events. Preserve local authentication, existing tools and CLI-first guidance.

## [1.13.0] - 2026-10-05

- Adopt MCP 1.13.0 with public project acquisition and activation flow definitions and aggregate reports.

## [1.12.1] - 2026-09-25

- Pin the published MCP 1.12.1 release while retaining the existing local-auth flow and member-token/API settings.

## [1.11.0] - 2026-09-23

- Make CLI the primary supported interface and assess MCP as a fallback or explicit user choice.
- Share scoped auth, existing authorization, write verification, and unavailable-path guidance across agent distributions.
- Pin MCP 1.11.0 for lifecycle-aware capture matchers and correlated recovery evidence, preserving existing plugin settings.

## [1.10.0] - 2026-09-21

- Pin MCP 1.10.0 so Claude Code receives the bounded agent-evidence and mutation-outcome protections while retaining the existing local-auth flow.
- Preserve the plugin identity and existing `member_token` and `api_url` settings.

## [1.9.0] - 2026-09-19

- Run MCP 1.9.0 with `--local-auth` so hosted tools use saved CLI login or plugin member-token settings without per-call credentials.
- Preserve the plugin identity and existing `member_token` and `api_url` settings. The default MCP server and other agent integrations are unchanged.
