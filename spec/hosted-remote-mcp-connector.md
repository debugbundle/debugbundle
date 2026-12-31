# Hosted Remote MCP Connector Proposal

Status: unified canonical endpoint live (`/mcp` + `/oauth/*` multiplexing with `/custom` + `/custom-oauth/*` backwards-compatible aliases, feature-gated via `CUSTOM_MCP_ENABLED`)
Owner: developer experience / platform
Created: 2026-06-25
Last reconciled: 2026-12-31

## Summary

DebugBundle ships a local stdio MCP server through `@debugbundle/mcp` (`com.debugbundle/mcp`) and a unified hosted read-only Remote MCP surface on `https://mcp.debugbundle.com/mcp` inside the existing `apps/api` runtime (with `/custom` retained as a backwards-compatible alias):

1. **Official OpenAI Plugin (`https://mcp.debugbundle.com/mcp`)**: strictly preserved OAuth 2.1/OIDC profile (`https://api.debugbundle.com/oauth/*`, CIMD + `private_key_jwt` + PKCE + RFC 9207) for the ChatGPT/Codex directory plugin.
2. **Custom Remote MCP (`https://mcp.debugbundle.com/mcp`, alias `/custom`, feature-gated via `CUSTOM_MCP_ENABLED`, optional kill switch `UNIFIED_MCP_AUTH_ENABLED=false`)**: multiplexes `dbundle_oc_*` DCR/manual OAuth 2.1 clients on `https://api.debugbundle.com/oauth/*` (with `/custom-oauth/*` retained as an alias) and `dbundle_oauth_*` / scoped `dbundle_mem_*` / single-project `dbundle_agent_*` Bearer credentials on `POST https://mcp.debugbundle.com/mcp` (and `/custom`) for Gemini, Claude, ChatGPT Custom Connectors, Cursor, VS Code, Claude Code, and Codex.

The authoritative OpenAI requirements are `FR-MCP-04` through `FR-MCP-11`, `NFR-MCP-01` through `NFR-MCP-04`, `AC-MCP-03` through `AC-MCP-13`, `contracts/public-interfaces.md`, and the fixtures under `tests/fixtures/openai-plugin-v1/`. Where this proposal conflicts, those source-of-truth contracts win.

## Goals

- Provide a public Remote MCP endpoint for hosted and remote-agent clients.
- Preserve API/CLI/MCP parity by delegating hosted MCP tools to the same domain services and tool catalog as the stdio MCP package.
- Keep tenant isolation, token-scope separation, auditability, rate limits, and logging explicit.
- Support marketplace connector submissions only after the hosted endpoint is production-ready.

## Non-Goals

- Do not replace the local stdio package.
- Do not expose local-only repository filesystem tools through hosted MCP.
- Do not accept project tokens for MCP retrieval or management.
- Do not publish a remote connector URL before auth, authorization, rate limits, readiness, and docs are implemented.

## Recommended Endpoint

Prefer:

```text
https://mcp.debugbundle.com
```

For the official OpenAI plugin, this origin is permanent. `https://api.debugbundle.com/mcp` is not a fallback: MCP resource routes must be unreachable through the API host. A scheme/host/port change requires a new OpenAI plugin; a path-only change requires a reviewed plugin version.

## Auth Model

Custom hosted-client path (`https://mcp.debugbundle.com/mcp`, alias `/custom`, `CUSTOM_MCP_ENABLED`):

- Unified OAuth 2.1 + OIDC discovery on `https://api.debugbundle.com` (multiplexing `dbundle_oc_*` clients at `/oauth/register`, `/oauth/authorize`, `/oauth/token`, `/oauth/revoke` while keeping OpenAI CIMD strictly on `oidc-provider` + `private_key_jwt`, and retaining `/custom-oauth/*` and `/.well-known/*/custom-oauth` as backwards-compatible aliases; RFC 9728 metadata at `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, and `/.well-known/oauth-protected-resource/custom`):
  - RFC 7591 bounded Dynamic Client Registration (`POST /oauth/register` and `/custom-oauth/register`, PKCE `S256` `none` / `client_secret_post` / `client_secret_basic` clients) and user-owned manual confidential OAuth clients (`dbundle_oc_*` / `dbundle_ocs_*`, max 25 per user/org) managed from the dashboard `/mcp` page.
  - Per-project consent scoping (`/oauth/custom-consent`, all authorized projects vs explicit project subset; multi-project saved reports disabled when project-scoped; RFC 9207 `iss` matches initiating issuer).
  - 1-hour opaque access tokens (`dbundle_oauth_*`) and 90-day sliding refresh tokens (`dbundle_ort_*`, rotating at >=33% elapsed lifetime with immediate family/grant revocation on replay).
- Direct Bearer authentication for headless/custom MCP clients:
  - Scoped `Authorization: Bearer dbundle_mem_*` member tokens (requiring read permission; honoring `token_policy` organization and project-subset boundaries).
  - Single-project `Authorization: Bearer dbundle_agent_*` tokens (restricted strictly to the five `agent_*` read tools for that single project).
- Rejects `dbundle_proj_*` write-only tokens everywhere and OpenAI JWT access tokens on `/custom` and `/v1/*`; `dbundle_oauth_*` access tokens are rejected on `/v1/*`.

Official OpenAI path (frozen contract; isolated on `https://mcp.debugbundle.com/mcp` and `https://api.debugbundle.com/oauth/*`):

- OAuth 2.1/OIDC with the exact issuer, resource, scopes, PKCE, RFC 9207, CIMD, client-authentication, UserInfo, lifecycle, and retention profile in `spec/auth-architecture.md`.
- Exactly twenty-three tools from `tests/fixtures/openai-plugin-v1/tool-contracts.json`.
- No member or project token in transport or tool arguments.
- No custom MCP UI in v1; only the owner-approved existing-app consent, reviewer, and Settings revocation surfaces are present.

## Tool Scope

The official OpenAI profile exposes only:

- `list_projects`, `list_services`;
- `list_incidents`, `get_incident`, `get_incident_context`, `get_bundle`, `get_reproduction`;
- `list_improvements`, `get_improvement`, `get_improvement_bundle`; and
- `get_usage_summary`, `get_route_metrics`, `get_journey_patterns`, `get_device_breakdown`, `get_referrer_metrics`, `get_action_metrics`, `list_funnel_metrics`, `get_funnel_analysis`, `get_incident_impact`; and
- `list_health_checks`, `get_health_check`, `list_health_check_results`, `list_health_check_daily_rollups`.

All are dedicated zero-mutation hosted reads. The nine analytics readers use a separate `debugbundle:analytics:read` scope; `get_incident_impact` also requires incident scope. They read aggregate ledgers only and exclude individual journey samples/sample IDs, custom dimensions, analytics opportunities, AnalyticsBundle records/generation, settings, and every mutation. `get_incident_context` requires incident and artifact scopes and excludes raw logs. Health-check outputs use sanitized display URLs. Missing or stale artifacts never enqueue regeneration.

A future custom hosted-client profile may propose a broader hosted-safe catalog, but it cannot silently inherit the OpenAI grant or plugin version.

Exclude local-only tools:

- Local event-store inspection.
- Local bundle filesystem reads.
- Repository filesystem access.
- Any tool that assumes the MCP server process is running inside the user's code checkout.
- Raw logs, individual analytics journey samples, analytics opportunities/bundles, custom dimensions, and every mutation in the official OpenAI profile.

Local-only diagnostics stay stdio-only. Existing stdio and OpenClaw retain the full current catalog and order.

## Runtime Requirements

- Keep shared domain readers in packages/API-owned services. The OpenAI catalog is an isolated projection; `apps/api` must never import `apps/mcp`.
- Preserve the existing MCP catalog as the source of truth for stdio and OpenClaw only.
- Validate every inbound request at the MCP transport boundary.
- Authorize every tool call against the authenticated member and project membership.
- Add hosted MCP rate limits separate from ingestion limits.
- OpenAI tool domain execution must not synchronously write audit/product state. Metadata-only request telemetry is outside the domain transaction.
- Log only operational metadata; never log bearer tokens, tool arguments containing secrets, raw bundle contents, webhook secrets, or customer payloads.
- Run in the existing API image/process on the current Lightsail host; do not add a service/container without a separately approved capacity decision.
- Use the database-aware MCP bulkhead, Redis fail-closed coordination, atomic two-host slot promotion, independently operated no-deploy MCP Caddy gate, monitoring, and capacity gates in `FR-MCP-09`, `NFR-MCP-01`, `NFR-MCP-03`, and `AC-MCP-10`.

## Schema And Deploy Safety

The official OpenAI OAuth profile uses the additive grant, authorization-code, refresh-family, and encrypted provider-artifact records frozen in `contracts/data-schemas.md`. The ordered forward migration, empty-schema bootstrap, migration catalog, and fail-closed runtime readiness dependency are implemented in local source. Production still must apply and verify the migration before either feature flag is enabled.

If persistent hosted-MCP sessions, connector grants, OAuth clients, or dedicated rate-limit ledgers require schema changes:

- Ship ordered forward migrations.
- Make readiness fail closed when required migrations are missing.
- Run migrations before new hosted MCP code receives traffic.
- Use expand/contract discipline for any later cleanup.

## Documentation Requirements

Before public launch:

- Add Remote MCP setup docs with endpoint, auth, and supported clients.
- Update `/docs/mcp/distribution` to list the hosted endpoint as live.
- Update `apps/mcp/server.json` only if the active MCP Registry schema supports remote metadata for the chosen transport.
- Update marketplace listings to distinguish local stdio from hosted Remote MCP.
- Add security notes explaining that hosted MCP cannot access local repository files or local-only bundles.
- Complete the independent OpenAI package, scan, review corpus, submission, publication, and discovery gates in `rules/release-governance.md`.

## Acceptance

- A remote MCP-compatible client can connect to DebugBundle without local `npx`.
- Tool behavior matches stdio MCP for hosted-safe operations.
- Local-only tools are unavailable through hosted MCP.
- Auth is member-scoped and tenant-isolated.
- Rate limits, audit logs, readiness checks, and operational logs are present.
- Public docs and listings do not claim hosted Remote MCP availability before launch.
- The official OpenAI evidence state reports production deployment, live-client validation, portal review, publication, and directory discovery independently. A deployed Developer Mode candidate must never be described as approved, published, or directory-discoverable before those later gates are proven.
