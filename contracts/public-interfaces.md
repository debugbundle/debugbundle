# Public Interfaces — DebugBundle

Version: v1
Last updated: 2026-11-17

---

## 0. Interface Parity Matrix

Every capability must be available through all applicable interfaces. Operations marked CLI-only are local-environment operations that have no server-side equivalent.

| Operation                                    | API                                                                 | CLI                                       | MCP                                                                                                                  | Notes                                                                                                                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request email code                           | `POST /v1/auth/request-code`                                        | —                                         | —                                                                                                                    | Web-auth bootstrap only                                                                                                                                                         |
| Verify email code                            | `POST /v1/auth/verify-code`                                         | —                                         | —                                                                                                                    | Web-auth bootstrap only                                                                                                                                                         |
| Logout (web session)                         | `POST /v1/auth/logout`                                              | —                                         | —                                                                                                                    | Web-auth bootstrap only                                                                                                                                                         |
| Current session                              | `GET /v1/auth/session`                                              | —                                         | —                                                                                                                    | Web-auth bootstrap only                                                                                                                                                         |
| Renew browser session                        | `POST /v1/auth/session/renew`                                       | —                                         | —                                                                                                                    | Browser lifecycle only; cookie, CSRF and exact app Origin required. No CLI/MCP token renewal.                                                                                   |
| Get current account avatar                   | `GET /v1/account/avatar`                                            | —                                         | —                                                                                                                    | Browser session only, cached first-party avatar bytes                                                                                                                           |
| Import Gravatar avatar                       | `POST /v1/account/avatar/import-gravatar`                           | —                                         | —                                                                                                                    | Browser session only, explicit user action from account settings                                                                                                                |
| Export account data                          | `GET /v1/account/export`                                            | —                                         | —                                                                                                                    | Browser session only, owner only                                                                                                                                                |
| Request account deletion OTP                 | `POST /v1/account/delete/request-otp`                               | —                                         | —                                                                                                                    | Browser session only, owner only                                                                                                                                                |
| Delete account                               | `DELETE /v1/account`                                                | —                                         | —                                                                                                                    | Browser session only, owner only, requires confirmation phrase + OTP                                                                                                            |
| Accept project invite                        | `POST /v1/auth/project-invite/accept`                               | —                                         | —                                                                                                                    | Browser session only                                                                                                                                                            |
| GitHub sign-in start                         | `GET /v1/auth/github/start`                                         | —                                         | —                                                                                                                    | Browser redirect entry point only                                                                                                                                               |
| GitHub sign-in callback                      | `GET /v1/auth/github/callback`                                      | —                                         | —                                                                                                                    | Browser redirect callback only                                                                                                                                                  |
| Slack app install URL                        | `GET /v1/slack/app/install-url`                                     | `slack connect-url`                       | `get_slack_connect_url`                                                                                              | Returns a browser handoff URL for Team-tier project alert setup                                                                                                                 |
| Slack app callback                           | `GET /v1/slack/app/callback`                                        | —                                         | —                                                                                                                    | Browser OAuth callback only                                                                                                                                                     |
| GitHub device auth start                     | `POST /v1/auth/github/device/start`                                 | —                                         | —                                                                                                                    | CLI/browserless bootstrap helper                                                                                                                                                |
| GitHub device auth poll                      | `POST /v1/auth/github/device/poll`                                  | —                                         | —                                                                                                                    | CLI/browserless bootstrap helper                                                                                                                                                |
| GitHub device auth claim                     | `POST /v1/auth/github/device/claim`                                 | —                                         | —                                                                                                                    | Issues the access token after approval                                                                                                                                          |
| GitHub token exchange                        | `POST /v1/auth/github/token/exchange`                               | —                                         | —                                                                                                                    | Exchanges an existing GitHub access token, including `gh auth token`, for an access token                                                                                       |
| Ingest events                                | `POST /v1/events`                                                   | —                                         | —                                                                                                                    | SDK-only (project token)                                                                                                                                                        |
| List incidents                               | `GET /v1/incidents`                                                 | `incidents`                               | `list_incidents`                                                                                                     |                                                                                                                                                                                 |
| Get incident                                 | `GET /v1/incidents/{id}`                                            | `inspect`                                 | `get_incident`                                                                                                       |                                                                                                                                                                                 |
| Get incident context                         | `GET /v1/incidents/{id}/context`                                    | `explain`                                 | `get_incident_context`                                                                                               | Deterministic one-call incident explanation context aggregation                                                                                                                 |
| Resolve incident                             | `POST /v1/incidents/{id}/resolve`                                   | `resolve <incident-id>`                   | `resolve_incident`                                                                                                   | Explicit user action                                                                                                                                                            |
| Resolve incidents (bulk)                     | `POST /v1/incidents/resolve`                                        | `resolve <incident-id> [incident-id ...]` | `resolve_incidents`                                                                                                  | One bulk mutation request for cloud incidents; local mode still resolves per incident against `.debugbundle/local/state.json`                                                   |
| Reopen incident                              | `POST /v1/incidents/{id}/reopen`                                    | `reopen <incident-id>`                    | `reopen_incident`                                                                                                    | Explicit user action                                                                                                                                                            |
| Reopen incidents (bulk)                      | `POST /v1/incidents/reopen`                                         | `reopen <incident-id> [incident-id ...]`  | `reopen_incidents`                                                                                                   | One bulk mutation request for cloud incidents; local mode still reopens per incident against `.debugbundle/local/state.json`                                                    |
| Get bundle                                   | `GET /v1/incidents/{id}/bundle`                                     | `bundle`                                  | `get_bundle`                                                                                                         |                                                                                                                                                                                 |
| Get reproduction                             | `GET /v1/incidents/{id}/reproduction`                               | `reproduce`                               | `get_reproduction`                                                                                                   |                                                                                                                                                                                 |
| Suggest capture rules from incident          | `POST /v1/incidents/{id}/capture-rule-suggestion`                   | `capture-rule suggest`                    | `suggest_capture_rules_from_incident`                                                                                | Browser Session or Access token; deterministic bundle-derived suggestions                                                                                                       |
| Create capture rule from incident suggestion | `POST /v1/incidents/{id}/capture-rules`                             | `capture-rule create-from-suggestion`     | `create_capture_rule_from_incident_suggestion`                                                                       | Browser Session or Access token, owner/admin only                                                                                                                               |
| Get logs                                     | `GET /v1/logs`                                                      | `logs`                                    | `get_logs`                                                                                                           | Query by incident_id                                                                                                                                                            |
| List improvements                            | `GET /v1/improvements`                                              | `improvements list`                       | `list_improvements`                                                                                                  | Hosted deterministic improvement opportunities across the organization or a filtered project                                                                                    |
| Get improvement                              | `GET /v1/improvements/{id}`                                         | `improvements get`                        | `get_improvement`                                                                                                    |                                                                                                                                                                                 |
| Resolve improvement                          | `POST /v1/improvements/{id}/resolve`                                | `improvements resolve`                    | `resolve_improvement`                                                                                                | Explicit user action                                                                                                                                                            |
| Reopen improvement                           | `POST /v1/improvements/{id}/reopen`                                 | `improvements reopen`                     | `reopen_improvement`                                                                                                 | Explicit user action                                                                                                                                                            |
| Snooze improvement                           | `POST /v1/improvements/{id}/snooze`                                 | `improvements snooze`                     | `snooze_improvement`                                                                                                 | Explicit user action                                                                                                                                                            |
| Get improvement bundle                       | `GET /v1/projects/{id}/improvements/{improvementId}/bundle`         | `improvements bundle`                     | `get_improvement_bundle`                                                                                             | Hosted improvement artifact for a project-scoped opportunity                                                                                                                    |
| Get observed analytics filter choices        | `GET /v1/analytics/filter-options`                                  | `analytics filter-options`                | `get_analytics_filter_options`                                                                                       | Browser Session or Access token; bounded project-authorised aggregate read; ordinary MCP only                                                                                   |
| Get analytics summary                        | `GET /v1/analytics/summary`                                         | `analytics summary`                       | `get_usage_summary`                                                                                                  | Browser Session or Access token, aggregate metrics only                                                                                                                         |
| Get analytics routes                         | `GET /v1/analytics/routes`                                          | `analytics routes`                        | `get_route_metrics`                                                                                                  | Browser Session or Access token                                                                                                                                                 |
| Get analytics devices                        | `GET /v1/analytics/devices`                                         | `analytics devices`                       | `get_device_breakdown`                                                                                               | Browser Session or Access token                                                                                                                                                 |
| Get analytics referrers                      | `GET /v1/analytics/referrers`                                       | `analytics referrers`                     | `get_referrer_metrics`                                                                                               | Browser Session or Access token                                                                                                                                                 |
| Get analytics actions                        | `GET /v1/analytics/actions`                                         | `analytics actions`                       | `get_action_metrics`                                                                                                 | Browser Session or Access token                                                                                                                                                 |
| List analytics funnels                       | `GET /v1/analytics/funnels`                                         | `analytics funnels`                       | `list_funnel_metrics`                                                                                                | Browser Session or Access token                                                                                                                                                 |
| Get analytics funnel                         | `GET /v1/analytics/funnels/{key}`                                   | `analytics funnel`                        | `get_funnel_analysis`                                                                                                | Browser Session or Access token                                                                                                                                                 |
| Get incident analytics impact                | `GET /v1/analytics/incidents/{id}/impact`                           | `analytics incident-impact <incident-id>` | `get_incident_impact`                                                                                                | Browser Session or Access token; project-scoped incident ownership required                                                                                                     |
| Get journey patterns                         | `GET /v1/analytics/journey-patterns`                                | `analytics journeys`                      | `get_journey_patterns`                                                                                               | Browser Session or Access token, aggregate/sample-safe data                                                                                                                     |
| List analytics journey samples               | `GET /v1/analytics/journey-samples`                                 | `analytics journey-samples list`          | `list_analytics_journey_samples`                                                                                     | Browser Session or Access token, retained redacted sample metadata                                                                                                              |
| Get analytics journey sample                 | `GET /v1/analytics/journey-samples/{id}`                            | `analytics journey-samples get`           | `get_analytics_journey_sample`                                                                                       | Browser Session or Access token, retained redacted sample artifact                                                                                                              |
| Get analytics settings                       | `GET /v1/projects/{id}/analytics-settings`                          | `analytics settings get`                  | `get_analytics_settings`                                                                                             | Browser Session or Access token; members receive preview-only payload and all tiers can inspect availability                                                                    |
| Update analytics settings                    | `PATCH /v1/projects/{id}/analytics-settings`                        | `analytics settings set`                  | `update_analytics_settings`                                                                                          | Browser Session or Access token, owner/admin only, tier-bounded settings                                                                                                        |
| List saved analytics funnels                 | `GET /v1/projects/{id}/analytics/saved-funnels`                     | `analytics saved-funnels list`            | `list_saved_analytics_funnels`                                                                                       | Browser Session or Access token, project member, analytics available                                                                                                            |
| Create saved analytics funnel                | `POST /v1/projects/{id}/analytics/saved-funnels`                    | `analytics saved-funnels create`          | `create_saved_analytics_funnel`                                                                                      | Browser Session or Access token, owner/admin, analytics available and independent saved-funnel cap                                                                              |
| Update saved analytics funnel                | `PATCH /v1/projects/{id}/analytics/saved-funnels/{key}`             | `analytics saved-funnels update`          | `update_saved_analytics_funnel`                                                                                      | Browser Session or Access token, owner/admin, analytics available                                                                                                               |
| Archive saved analytics funnel               | `DELETE /v1/projects/{id}/analytics/saved-funnels/{key}`            | `analytics saved-funnels archive`         | `archive_saved_analytics_funnel`                                                                                     | Browser Session or Access token, owner/admin, analytics available                                                                                                               |
| List analytics opportunities                 | `GET /v1/analytics/opportunities`                                   | `analytics opportunities`                 | `list_analytics_opportunities`                                                                                       | Browser Session or Access token                                                                                                                                                 |
| Get analytics opportunity                    | `GET /v1/analytics/opportunities/{id}`                              | `analytics opportunity get`               | `get_analytics_opportunity`                                                                                          | Browser Session or Access token                                                                                                                                                 |
| List AnalyticsBundles                        | `GET /v1/analytics/bundles`                                         | `analytics bundle list`                   | `list_analytics_bundles`                                                                                             | Browser Session or Access token                                                                                                                                                 |
| Generate AnalyticsBundle                     | `POST /v1/analytics/bundles`                                        | `analytics bundle create`                 | `generate_analytics_bundle`                                                                                          | Browser Session or Access token, tier-gated; accepts optional authorized `opportunity_id`; focused kinds require their matching route/funnel/incident/deploy context            |
| Get AnalyticsBundle                          | `GET /v1/analytics/bundles/{id}`                                    | `analytics bundle get`                    | `get_analytics_bundle`                                                                                               | Browser Session or Access token                                                                                                                                                 |
| List project members                         | `GET /v1/projects/{id}/members`                                     | `project members list`                    | `list_project_members`                                                                                               | Browser Session or Access token, any authorized project member                                                                                                                  |
| Get project member avatar                    | `GET /v1/projects/{id}/members/{userId}/avatar`                     | —                                         | —                                                                                                                    | Browser session or access token, authorized project viewers only                                                                                                                |
| Get organisation person avatar               | `GET /v1/organizations/{id}/people/{userId}/avatar`                 | —                                         | —                                                                                                                    | Cached first-party bytes; current Business Owner/authorised Org Admin and exact retained-person checks                                                                          |
| List pending project invites                 | `GET /v1/projects/{id}/invites`                                     | `project members invites`                 | `list_project_member_invites`                                                                                        | Browser Session or Access token, owner/admin only                                                                                                                               |
| Invite project member                        | `POST /v1/projects/{id}/invite`                                     | `project members invite`                  | `invite_project_member`                                                                                              | Browser Session or Access token, owner/admin only, Team or Business                                                                                                             |
| Cancel project invite                        | `DELETE /v1/projects/{id}/invites/{inviteId}`                       | `project members cancel-invite`           | `cancel_project_member_invite`                                                                                       | Browser Session or Access token, owner/admin only                                                                                                                               |
| Resend project invite                        | `POST /v1/projects/{id}/invites/{inviteId}/resend`                  | `project members resend-invite`           | `resend_project_member_invite`                                                                                       | Verified owner/admin with project write authority                                                                                                                               |
| Update project member role                   | `PATCH /v1/projects/{id}/members/{userId}`                          | `project members update-role`             | `update_project_member_role`                                                                                         | Browser Session or Access token, owner/admin only                                                                                                                               |
| Remove project member                        | `DELETE /v1/projects/{id}/members/{userId}`                         | `project members remove`                  | `remove_project_member`                                                                                              | Browser Session or Access token, owner/admin only                                                                                                                               |
| Leave project membership                     | `DELETE /v1/projects/{id}/membership`                               | `project members leave`                   | `leave_project`                                                                                                      | Browser Session or Access token, any collaborator on that project                                                                                                               |
| List projects                                | `GET /v1/projects`                                                  | `project list`                            | `list_projects`                                                                                                      | Browser Session or Access token, scoped to owned and shared projects                                                                                                            |
| Create project                               | `POST /v1/projects`                                                 | `project create`                          | `create_project`                                                                                                     | Browser Session or Access token, owner only                                                                                                                                     |
| Update project                               | `PATCH /v1/projects/{id}`                                           | `project update`                          | `update_project`                                                                                                     | Browser Session or Access token, owner only                                                                                                                                     |
| Delete project                               | `DELETE /v1/projects/{id}`                                          | `project delete`                          | `delete_project`                                                                                                     | Browser Session or Access token, owner only                                                                                                                                     |
| Get billing summary                          | `GET /v1/billing`                                                   | `billing get`                             | `get_billing_summary`                                                                                                | Browser Session or Access token, owner only                                                                                                                                     |
| Start no-card trial                          | `POST /v1/billing/trial/start`                                      | `billing trial start`                     | `start_trial`                                                                                                        | Browser Session or Access token, owner only                                                                                                                                     |
| Start billing checkout                       | `POST /v1/billing/checkout`                                         | —                                         | —                                                                                                                    | Browser Session only, owner only                                                                                                                                                |
| Open billing portal                          | `POST /v1/billing/portal`                                           | —                                         | —                                                                                                                    | Browser Session only, owner only                                                                                                                                                |
| Increase capacity now                        | `POST /v1/billing/capacity/increase`                                | `billing capacity increase`               | `increase_capacity`                                                                                                  | Browser Session or Access token, owner only                                                                                                                                     |
| Schedule capacity reduction                  | `POST /v1/billing/capacity/scheduled-reduction`                     | `billing capacity schedule-reduction`     | `schedule_capacity_reduction`                                                                                        | Browser Session or Access token, owner only                                                                                                                                     |
| Cancel scheduled capacity reduction          | `DELETE /v1/billing/capacity/scheduled-reduction`                   | `billing capacity cancel-reduction`       | `cancel_capacity_reduction`                                                                                          | Browser Session or Access token, owner only                                                                                                                                     |
| List project tokens                          | `GET /v1/projects/{id}/tokens`                                      | `token project list`                      | `list_project_tokens`                                                                                                | Browser session or access token with project access                                                                                                                             |
| Create project token                         | `POST /v1/projects/{id}/tokens`                                     | `token project create`                    | `create_project_token`                                                                                               | Owner/admin project access; plaintext returned once; optional static-browser origin allowlist                                                                                   |
| Revoke project token                         | `POST /v1/projects/{id}/tokens/{tokenId}/revoke`                    | `token project revoke`                    | `revoke_project_token`                                                                                               | Owner/admin project access                                                                                                                                                      |
| List access tokens                           | `GET /v1/member/tokens`                                             | `token member list`                       | `list_member_tokens`                                                                                                 | Browser session or access token scoped to caller                                                                                                                                |
| Create access token                          | `POST /v1/member/tokens`                                            | `token member create`                     | `create_member_token`                                                                                                | Browser session or access token; plaintext returned once                                                                                                                        |
| Revoke access token                          | `POST /v1/member/tokens/{tokenId}/revoke`                           | `token member revoke`                     | `revoke_member_token`                                                                                                | Browser session or caller-owned access token                                                                                                                                    |
| List services                                | `GET /v1/services`                                                  | `services`                                | `list_services`                                                                                                      |                                                                                                                                                                                 |
| Alert CRUD                                   | `POST/GET/PATCH/DELETE /v1/alerts`                                  | `alert list/create/update/delete`         | `list_alerts/create_alert/update_alert/delete_alert`                                                                 | Browser Session or Access token, scoped to project; member may mutate only self-created rules                                                                                   |
| Alert group inspection                       | `GET /v1/alert-groups`, `GET /v1/alert-groups/{kind}/{id}`          | `alert groups/group`                      | `list_alert_groups/get_alert_group`                                                                                  | Browser Session or Access token, scoped to project; safe metadata and paginated incident identities only                                                                        |
| Project Slack destinations                   | `GET /v1/projects/{id}/slack/destinations`                          | `slack list`                              | `list_slack_destinations`                                                                                            | Browser Session or Access token, reusable Slack channel list for alert setup; preserved destinations remain readable while paused on Free                                       |
| Test Slack destination                       | `POST /v1/projects/{id}/slack/destinations/{destinationId}/test`    | `slack test`                              | `test_slack_destination`                                                                                             | Browser Session or Access token, owner/admin only, Team or Business                                                                                                             |
| Delete Slack destination                     | `DELETE /v1/projects/{id}/slack/destinations/{destinationId}`       | `slack delete`                            | `delete_slack_destination`                                                                                           | Browser Session or Access token, owner/admin cleanup action; allowed after downgrade                                                                                            |
| Weekly report channel CRUD                   | `POST/GET/PATCH/DELETE /v1/weekly-report-channels`                  | `weekly-report list/create/update/delete` | `list_weekly_report_channels/create_weekly_report_channel/update_weekly_report_channel/delete_weekly_report_channel` | Browser Session or Access token, scoped to organization/project; preserved Slack channels remain readable while paused                                                          |
| List webhooks                                | `GET /v1/webhooks`                                                  | `webhook list`                            | `list_webhooks`                                                                                                      | Browser Session or Access token, scoped to project                                                                                                                              |
| Create webhook                               | `POST /v1/webhooks`                                                 | `webhook create`                          | `create_webhook`                                                                                                     | Signing secret returned once                                                                                                                                                    |
| Update webhook                               | `PATCH /v1/webhooks/{id}`                                           | `webhook update`                          | `update_webhook`                                                                                                     | Owner/admin may update any webhook; member may update only self-created webhooks                                                                                                |
| Delete webhook                               | `DELETE /v1/webhooks/{id}`                                          | `webhook delete`                          | `delete_webhook`                                                                                                     | Owner/admin may delete any webhook; member may delete only self-created webhooks                                                                                                |
| Test webhook                                 | `POST /v1/webhooks/{id}/test`                                       | `webhook test`                            | `test_webhook`                                                                                                       | Queues a signed synthetic delivery; member may test only self-created webhooks                                                                                                  |
| Webhook deliveries                           | `GET /v1/webhooks/{id}/deliveries`                                  | `webhook deliveries`                      | `list_webhook_deliveries`                                                                                            | Statuses: pending, retrying, delivered, failed, disabled                                                                                                                        |
| Retry webhook delivery                       | `POST /v1/webhooks/{id}/deliveries/{deliveryId}/retry`              | `webhook retry`                           | `retry_webhook_delivery`                                                                                             | Resets failed/disabled delivery to retrying; member may retry only self-created webhooks                                                                                        |
| Doctor                                       | —                                                                   | `doctor`                                  | `doctor`                                                                                                             | CLI/MCP-only (local env)                                                                                                                                                        |
| Validate                                     | —                                                                   | `validate [--fix]`                        | `validate`                                                                                                           | CLI/MCP-only (local env)                                                                                                                                                        |
| Verify local                                 | —                                                                   | `verify local`                            | `verify_local`                                                                                                       | CLI/MCP-only (local env)                                                                                                                                                        |
| Verify cloud                                 | —                                                                   | `verify cloud`                            | `verify_cloud`                                                                                                       | Uses API internally; `--trigger-5xx`/`trigger5xx` proves hosted synthetic incident creation, `--trigger-4xx <status>`/`trigger4xxStatus` proves configured hosted 4xx promotion |
| Verify real app event                        | —                                                                   | `verify cloud --expect-app-event`         | `verify_app_event`                                                                                                   | Ordinary/local-auth MCP and OpenClaw; existing CLI verifier, project scope plus nonblank service/trace/request hint, no synthetic events                                        |
| Smoke test                                   | —                                                                   | `smoke`                                   | `smoke`                                                                                                              | CLI/MCP-only                                                                                                                                                                    |
| Login                                        | —                                                                   | `login`                                   | —                                                                                                                    | CLI-only (stores access-token auth state locally; supports member-token, GitHub device, and `gh` bootstrap modes)                                                               |
| Setup project                                | —                                                                   | `setup`                                   | —                                                                                                                    | CLI-only (local scaffold generation, mixed-runtime discovery, relay scaffolding, and runtime-specific relay guidance)                                                           |
| Ingest local logs                            | —                                                                   | `ingest`                                  | —                                                                                                                    | CLI-only (local log parser pipeline)                                                                                                                                            |
| Watch local logs                             | —                                                                   | `watch`                                   | —                                                                                                                    | CLI-only (local log tail pipeline)                                                                                                                                              |
| Process local events                         | —                                                                   | `process`                                 | —                                                                                                                    | CLI-only (local file transport pipeline)                                                                                                                                        |
| Connect                                      | —                                                                   | `connect`                                 | —                                                                                                                    | CLI-only (interactive)                                                                                                                                                          |
| Profile validate                             | —                                                                   | `profile validate`                        | —                                                                                                                    | CLI-only (local files)                                                                                                                                                          |
| Profile show                                 | —                                                                   | `profile show`                            | —                                                                                                                    | CLI-only (local files)                                                                                                                                                          |
| Profile sync                                 | —                                                                   | `profile sync`                            | —                                                                                                                    | CLI-only (local files)                                                                                                                                                          |
| Analyze (local)                              | —                                                                   | `analyze`                                 | `analyze`                                                                                                            | CLI/MCP-only (local agent-driven)                                                                                                                                               |
| Activate probes (remote)                     | `POST /v1/projects/{id}/probes/activate`                            | `probe activate`                          | `activate_probe`                                                                                                     | Browser Session or Access token, Solo+ only                                                                                                                                     |
| List active probes (remote)                  | `GET /v1/projects/{id}/probes`                                      | `probe list`                              | `list_active_probes`                                                                                                 | Browser Session or Access token, preserved activations remain readable while paused on Free                                                                                     |
| Deactivate probes (remote)                   | `POST /v1/projects/{id}/probes/deactivate`                          | `probe deactivate`                        | `deactivate_probe`                                                                                                   | Browser Session or Access token cleanup action; allowed after downgrade                                                                                                         |
| List health checks                           | `GET /v1/projects/{id}/availability-checks`                         | `health checks list`                      | `list_health_checks`                                                                                                 | Browser Session or Access token; readable to any authorized project member                                                                                                      |
| Get health check                             | `GET /v1/projects/{id}/availability-checks/{checkId}`               | `health checks get`                       | `get_health_check`                                                                                                   | Browser Session or Access token; readable to any authorized project member                                                                                                      |
| Create health check                          | `POST /v1/projects/{id}/availability-checks`                        | `health checks create`                    | `create_health_check`                                                                                                | Browser Session or Access token, owner/admin only                                                                                                                               |
| Update health check                          | `PATCH /v1/projects/{id}/availability-checks/{checkId}`             | `health checks update`                    | `update_health_check`                                                                                                | Browser Session or Access token, owner/admin only                                                                                                                               |
| Delete health check                          | `DELETE /v1/projects/{id}/availability-checks/{checkId}`            | `health checks delete`                    | `delete_health_check`                                                                                                | Browser Session or Access token, owner/admin only                                                                                                                               |
| Test health check target                     | `POST /v1/projects/{id}/availability-checks/test`                   | `health checks test`                      | `test_health_check`                                                                                                  | Browser Session or Access token, owner/admin only, side-effect-free                                                                                                             |
| List health check results                    | `GET /v1/projects/{id}/availability-checks/{checkId}/results`       | `health checks results`                   | `list_health_check_results`                                                                                          | Browser Session or Access token; readable to any authorized project member                                                                                                      |
| List health check daily rollups              | `GET /v1/projects/{id}/availability-checks/{checkId}/daily-rollups` | `health checks daily-rollups`             | `list_health_check_daily_rollups`                                                                                    | Browser Session or Access token; readable to any authorized project member                                                                                                      |
| Get capture policy                           | `GET /v1/projects/{id}/capture-policy`                              | `capture-policy get`                      | `get_capture_policy`                                                                                                 | Browser Session or Access token; member receives preview-only payload                                                                                                           |
| Review 404 route evidence                    | `GET /v1/projects/{id}/capture-policy/404-suggestions`              | `capture-policy 404-suggestions`          | `list_request_route_suggestions`                                                                                     | Authorized project reader                                                                                                                                                       |
| Update capture policy                        | `PATCH /v1/projects/{id}/capture-policy`                            | `capture-policy set`                      | `update_capture_policy`                                                                                              | Browser Session or Access token, owner/admin only                                                                                                                               |
| List capture rules                           | `GET /v1/projects/{id}/capture-rules`                               | `capture-rule list`                       | `list_capture_rules`                                                                                                 | Browser Session or Access token; members receive preview-only payload                                                                                                           |
| Create capture rule                          | `POST /v1/projects/{id}/capture-rules`                              | `capture-rule create`                     | `create_capture_rule`                                                                                                | Browser Session or Access token, owner/admin only                                                                                                                               |
| Update capture rule                          | `PATCH /v1/projects/{id}/capture-rules/{ruleId}`                    | `capture-rule update`                     | `update_capture_rule`                                                                                                | Browser Session or Access token, owner/admin only                                                                                                                               |
| Delete capture rule                          | `DELETE /v1/projects/{id}/capture-rules/{ruleId}`                   | `capture-rule delete`                     | `delete_capture_rule`                                                                                                | Browser Session or Access token, owner/admin only                                                                                                                               |
| Get improvement settings                     | `GET /v1/projects/{id}/improvement-settings`                        | `improvements settings get`               | `get_improvement_settings`                                                                                           | Browser Session or Access token; members receive preview-only payload and all tiers can inspect availability                                                                    |
| Update improvement settings                  | `PATCH /v1/projects/{id}/improvement-settings`                      | `improvements settings set`               | `update_improvement_settings`                                                                                        | Browser Session or Access token, owner/admin only, paid Solo+ or self-host                                                                                                      |
| SDK config                                   | `GET /v1/sdk/config`                                                | —                                         | —                                                                                                                    | SDK-only (project token, includes resolved capture policy; callers may opt into bounded restrictive analytics capture settings with `X-DebugBundle-Analytics-Config: 1`)        |
| Get GitHub App install URL                   | `GET /v1/github/app/install-url`                                    | —                                         | —                                                                                                                    | Browser Session or Access token, owner/admin only on eligible Solo+ project; web convenience route for the install/reconnect CTA, optionally signed with a return path          |
| Get GitHub installation                      | `GET /v1/github/installation`                                       | `github status`                           | `get_github_status`                                                                                                  | Browser Session or Access token; read remains available when preserved GitHub setup is paused on Free                                                                           |
| Disconnect GitHub installation               | `DELETE /v1/github/installation`                                    | `github disconnect`                       | `disconnect_github_installation`                                                                                     | Browser Session or Access token; active organization owner only, all-project repository cleanup, allowed after downgrade                                                        |
| List GitHub repositories                     | `GET /v1/github/repositories`                                       | `github repos`                            | `list_github_repositories`                                                                                           | Browser Session or Access token, owner/admin only on eligible Solo+ project                                                                                                     |
| Get project GitHub repo                      | `GET /v1/projects/{id}/github/repo`                                 | `github status`                           | `get_github_status`                                                                                                  | Included in status response; read remains available when preserved GitHub setup is paused on Free                                                                               |
| Set project GitHub repo                      | `PUT /v1/projects/{id}/github/repo`                                 | `github repo set`                         | `set_project_github_repo`                                                                                            | Browser Session or Access token, owner/admin only, Solo+ only                                                                                                                   |
| Remove project GitHub repo                   | `DELETE /v1/projects/{id}/github/repo`                              | `github repo remove`                      | `remove_project_github_repo`                                                                                         | Browser Session or Access token, owner/admin cleanup action; allowed after downgrade                                                                                            |
| Create dispatch rule                         | `POST /v1/projects/{id}/github/rules`                               | `github rules create`                     | `create_github_dispatch_rule`                                                                                        | Browser Session or Access token, any authorized project member on eligible Solo+ project                                                                                        |
| List dispatch rules                          | `GET /v1/projects/{id}/github/rules`                                | `github rules`                            | `list_github_dispatch_rules`                                                                                         | Browser Session or Access token; read remains available when preserved GitHub setup is paused on Free                                                                           |
| Get dispatch rule                            | `GET /v1/projects/{id}/github/rules/{ruleId}`                       | —                                         | —                                                                                                                    | API convenience; CLI/MCP use list                                                                                                                                               |
| Update dispatch rule                         | `PATCH /v1/projects/{id}/github/rules/{ruleId}`                     | `github rules update`                     | `update_github_dispatch_rule`                                                                                        | Browser Session or Access token, owner/admin may update any rule; member may update only self-created rules                                                                     |
| Delete dispatch rule                         | `DELETE /v1/projects/{id}/github/rules/{ruleId}`                    | `github rules delete`                     | `delete_github_dispatch_rule`                                                                                        | Browser Session or Access token cleanup action; owner/admin may delete any rule and member may delete only self-created rules, allowed after downgrade                          |
| List dispatch deliveries                     | `GET /v1/projects/{id}/github/deliveries`                           | `github deliveries`                       | `list_github_deliveries`                                                                                             | Browser Session or Access token; read remains available when preserved GitHub setup is paused on Free                                                                           |
| Retry dispatch delivery                      | `POST /v1/projects/{id}/github/deliveries/{id}/retry`               | `github deliveries retry`                 | `retry_github_delivery`                                                                                              | Browser Session or Access token, owner/admin or creator-owned-rule member on eligible Solo+ project                                                                             |
| GitHub App callback                          | `GET /v1/github/app/callback`                                       | —                                         | —                                                                                                                    | GitHub App setup URL / post-install redirect handler                                                                                                                            |
| GitHub App webhook                           | `POST /v1/github/app/webhook`                                       | —                                         | —                                                                                                                    | Installation lifecycle events (HMAC-verified)                                                                                                                                   |
| GitHub Marketplace webhook                   | `POST /v1/github/marketplace/webhook`                               | —                                         | —                                                                                                                    | GitHub Marketplace listing webhook for purchase/subscription lifecycle tracking (HMAC-verified)                                                                                 |

---

## 1. HTTP API

Project/service consolidation adds checked member-authenticated preview, apply,
status-by-ID/key, read-only verification, resume and pre-cutover cancellation at
`/v1/project-merges`. API, typed project-management client, `project merge`
commands and the six ordinary MCP merge tools share one domain engine. Exact
payloads, responses, error/retry semantics, annotations and adoption commands are
defined in the operations contract and
the generated OpenAPI `ProjectMerge*` components. Server apply defaults to off;
the hosted read-only OpenAI catalogue is unchanged. The filesystem adoption
helper is local CLI functionality; API/MCP agents receive the same secret-free
manifest and can use their authorised filesystem tools.

### Project-scoped agent evidence connection (`telemetry-privacy-v1`)

This additive credential is separate from member, project, probe, and hosted OAuth tokens. `dbundle_agent_` is hashed in `agent_tokens`, returned once with `Cache-Control: no-store`, bound to one project and `incident:read-minimized`, and expires after 30 days by default (at most 90). Old API versions reject its prefix. Issuer loss of project access, organization suspension, expiry, revocation, unknown scope, or unknown policy version denies reads. Creation is disabled by default and returns `503 agent_token_issuance_unavailable` until `AGENT_TOKEN_ISSUANCE_ENABLED=true` is set on every serving API replica **after** the forward migration and full replica rollout. List, revoke, and already-issued restricted reads do not use this creation gate. Rollback may make agent reads unavailable but cannot promote authority.

| Operation                 | HTTP API                                                               | CLI                                                                        | Ordinary management MCP / restricted `--agent-read` MCP |
| ------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| List scoped credentials   | `GET /v1/projects/{id}/agent-tokens`                                   | `token agent list <project-id>`                                            | `list_agent_tokens` / unavailable                       |
| Create scoped credential  | `POST /v1/projects/{id}/agent-tokens` (`label`, optional `expires_at`) | `token agent create <project-id> --label <label> [--expires-at <ISO8601>]` | `create_agent_token` / unavailable                      |
| Revoke scoped credential  | `POST /v1/projects/{id}/agent-tokens/{tokenId}/revoke`                 | `token agent revoke <project-id> <token-id>`                               | `revoke_agent_token` / unavailable                      |
| Project summary           | `GET /v1/agent/projects/{id}`                                          | `agent project_summary <project-id>`                                       | `agent_project_summary`                                 |
| Incident list             | `GET /v1/agent/projects/{id}/incidents`                                | `agent list_incidents <project-id>`                                        | `agent_list_incidents`                                  |
| Incident detail           | `GET /v1/agent/projects/{id}/incidents/{incidentId}`                   | `agent get_incident <project-id> <incident-id>`                            | `agent_get_incident`                                    |
| Existing context          | `GET /v1/agent/projects/{id}/incidents/{incidentId}/context`           | `agent get_incident_context <project-id> <incident-id>`                    | `agent_get_incident_context`                            |
| Existing minimized bundle | `GET /v1/agent/projects/{id}/incidents/{incidentId}/bundle`            | `agent get_bundle <project-id> <incident-id>`                              | `agent_get_bundle`                                      |

Management routes require an authorized member/session with effective project owner/admin role. Agent routes require an agent bearer token, matching path project, live issuer project access, and rate limiting; they never accept a saved member login as fallback. Successful restricted reads return `Cache-Control: no-store` and use strict incident/artifact allowlists with a 512 KiB projected output bound. Missing, failed, or oversized existing artifacts return a status, without enqueuing generation or returning a raw object URL. No agent route serves raw logs, request bodies, arbitrary artifacts, or mutations. The four incident shapes share the hosted OpenAI bounded projector but the hosted OAuth connection and its 23-tool contract remain separate.

`DEBUGBUNDLE_AGENT_TOKEN=<credential> debugbundle agent connect` stores a distinct owner-only `~/.debugbundle/agent-auth.json` profile; `debugbundle-mcp --agent-read` loads this profile or the explicit `DEBUGBUNDLE_AGENT_TOKEN`, never `~/.debugbundle/auth.json` or `DEBUGBUNDLE_MEMBER_TOKEN`. Set `DEBUGBUNDLE_API_URL` for self-hosted MCP, or `--base-url` for CLI. The restricted MCP catalog lists exactly the five read tools above and rejects direct calls to undisclosed tools. The default/local-auth MCP catalog remains the broader member-authorized surface. The protected CLI profile is separate from the project's SDK connection profile.

Redaction handles defined credential patterns and sensitive keys, not arbitrary private prose or prompt injection. Recipients should still review capture settings and choose the agent/provider boundary deliberately.

Base URL: `https://api.debugbundle.com/v1` (cloud). Self-hosted: configurable.

Auth model:

- Browser session cookie for interactive web-auth and member-authorized web usage
- Bearer access token for CLI, MCP, and automation
- Project token header for ingestion and SDK config

The full auth model is defined in `/spec/auth-architecture.md`.

Member-authorized routes accept either a valid browser session or a valid access token. After principal resolution, both paths must enforce the same authorization rules and execute the same domain behavior.

Stripe checkout and customer-portal billing routes remain browser-session-only interactive surfaces. Upgrade preview accepts `{}` and returns `{ quote: { confirmation_token, expires_at, currency, amount_due, tax, monthly_total, additional_capacity_units } }` (monetary amounts are Stripe minor units), or `{ payment_url }` for an existing unpaid upgrade. It makes no payment mutation. Confirm through `/v1/billing/checkout` with `target_plan: "team"` and `confirmation_token`. Missing/expired/changed quotes return `409 upgrade_confirmation_required`; an already prepared request resumes the same confirmed attempt. Checkout and preview require a verified email. Tokens bind the owner organization and exact subscription/items; responses must not be cached.

The opt-in interval contract adds browser-only `POST /v1/billing/offers/upgrade-preview`
with `{target_plan:"solo"|"team"|"business",interval:"month"|"year"}`. Its quote
uses `recurring_total` and an explicit interval, action, target plan, effective
date and expiry; all monetary amounts remain USD minor units. It never puts a
yearly amount into `monthly_total`. The quote binds the current verified Owner,
organisation, subscription source/items and operation revision. Same-interval
tier increases use the existing pending-payment path; interval switches and
reductions use the renewal flow. A prepared uncertain quote may be returned with
`resume_required:true`; finishing it reuses its original command, not a new quote.
An existing `payment_url` means an already prepared payment, not completion of
the newly requested offer. Owner/access tokens cannot execute purchase previews.

`POST /v1/billing/checkout` preserves legacy monthly request/response shapes and
accepts explicit `interval` for new offers, plus optional initial
`additional_capacity_units` (integer 0–99). Business or initial capacity selection
requires an explicit interval. Paid upgrades omit initial capacity selection and
preserve the purchased quantity; capacity changes remain separate operations.
Confirm an interval-aware upgrade using its same target, interval and
`confirmation_token`. New offers have no static-link fallback. Missing configured
prices return `503 billing_not_configured`; uncertain attempts remain reserved.

Interval-aware renewal management preserves Owner browser/member-token access:

| Method | Path                                | Result                                                                                                                                                                                                                                    |
| ------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/v1/billing/offers/change`         | `{subscription,pending_change}`; subscription is null before a linked paid subscription, otherwise explicit tier/interval/currency, retained current unit prices and paid-term dates. Missing unit amounts are null, never inferred zero. |
| POST   | `/v1/billing/offers/change/preview` | Body `{target_plan,interval}`; returns `{quote}` with `action:"renewal"`, no charge/schedule mutation.                                                                                                                                    |
| POST   | `/v1/billing/offers/change`         | Body `{confirmation_token}`; confirms the exact prepared future offer.                                                                                                                                                                    |
| DELETE | `/v1/billing/offers/change`         | Body `{schedule_id}`; releases only the verified owned future schedule.                                                                                                                                                                   |

The new strict contract uses `recurring_total`, explicit interval and full
effective date. Current unit prices describe retained provider items before tax;
new-purchase defaults remain in the shared catalogue. The legacy
`/v1/billing/plan-change` contract remains monthly Team-to-Solo. New ordinary CLI
`billing offer-change status|preview|schedule|cancel` and MCP
`billing_offer_change` call the same domain service through the validated billing
client. Preview requires `--target-plan solo|team|business --interval month|year`;
schedule requires the exact `--confirmation-token`, cancel the exact
`--schedule-id`. Show amount/date/feature loss and obtain explicit user confirmation
before scheduling. This does not expand hosted/restricted MCP catalogues or permit
immediate purchases with access tokens.

Capacity-increase success remains `{ billing }` when Stripe confirms payment and applied items. `200 { payment_required: { url } }` means an existing hosted Stripe invoice needs payment/authentication; current entitlements stay unchanged. The web app offers the saved invoice in a separate tab, closes the dialog and refreshes billing on return/focus; CLI returns exit 5 and the URL (JSON retains the payment_required object), and MCP returns the same object. Do not describe that result as a completed capacity increase.

Billing summary, no-card trial start, and allowance-capacity management routes now accept owner-scoped access tokens so CLI and MCP can reuse the same domain behavior.

### 1.0a Browser Auth

| Method | Path                                 | Auth            | Description                                                                                                     |
| ------ | ------------------------------------ | --------------- | --------------------------------------------------------------------------------------------------------------- |
| POST   | `/v1/auth/request-code`              | None            | Request a one-time email code for browser sign-in or first-time signup                                          |
| POST   | `/v1/auth/verify-code`               | None            | Verify a one-time email code and create a browser session                                                       |
| POST   | `/v1/auth/logout`                    | Browser Session | Revoke current browser session                                                                                  |
| GET    | `/v1/auth/session`                   | Browser Session | Return current session state or `session: null` when signed out                                                 |
| POST   | `/v1/auth/session/renew`             | Browser Session | Renew the idle deadline within the original thirty-day maximum                                                  |
| GET    | `/review/access`                     | None            | Secret-gated reviewer bootstrap that sets a short-lived review grant cookie and redirects to the app            |
| GET    | `/v1/account/avatar`                 | Browser Session | Return the signed-in user's cached avatar bytes when one has been imported                                      |
| POST   | `/v1/account/avatar/import-gravatar` | Browser Session | Import and cache a Gravatar avatar server-side after explicit user action                                       |
| GET    | `/v1/account/export`                 | Browser Session | Export retained organization-account data as a JSON attachment (owner only)                                     |
| POST   | `/v1/account/delete/request-otp`     | Browser Session | Request an email OTP for account deletion after the exact confirmation phrase is provided (owner only)          |
| DELETE | `/v1/account`                        | Browser Session | Permanently delete the current organization account after phrase confirmation and OTP verification (owner only) |
| POST   | `/v1/auth/project-invite/accept`     | Browser Session | Accept a pending project invite for the current signed-in user                                                  |
| GET    | `/v1/auth/github/start`              | None            | Start GitHub OAuth and set transient state cookie                                                               |
| GET    | `/v1/auth/github/callback`           | None            | Complete GitHub OAuth, issue browser session, and redirect back to the app                                      |
| POST   | `/v1/auth/github/device/start`       | None            | Start GitHub device flow and return the verification URL/code                                                   |
| POST   | `/v1/auth/github/device/poll`        | None            | Poll GitHub device-flow progress through DebugBundle                                                            |
| POST   | `/v1/auth/github/device/claim`       | None            | Claim the issued access token after device approval completes                                                   |
| POST   | `/v1/auth/github/token/exchange`     | None            | Exchange an existing GitHub access token for a DebugBundle access token                                         |

Browser-session bootstrap endpoints exist for the SPA flow only. The separate GitHub CLI bootstrap endpoints are API-backed helpers used by `debugbundle login --github*`, while MCP still reuses the access-token auth state established by the CLI.

`GET /review/access?token=<secret>&next=/login` is an internal reviewer bootstrap surface enabled only when `REVIEW_ACCESS_SECRET` is configured. It validates the token with a constant-time comparison, rate-limits like other auth-adjacent endpoints, sets only a short-lived HttpOnly review grant cookie, and redirects to the app. The reviewer still signs in normally; when their owner session resolves, the server applies the existing internally managed Team override path and clears the review grant cookie. The API also accepts `/v1/auth/review/access` as a versioned alias for the same handler.

`GET /v1/admin/analytics/summary` is an internal browser-only operator surface for the hosted `/internal/analytics` page. It is intentionally excluded from CLI/MCP parity because it is not a customer or automation capability. Access requires a valid browser session with verified email-code auth plus a normalized email present in `ADMIN_ANALYTICS_ACCESS_EMAILS`; access tokens are never accepted. Every unauthorized or unavailable state returns `404 { "error": "not_found" }` with `Cache-Control: no-store`, and the response body is aggregate-only with no account, user, project, email, token, or raw-event identifiers.

`GET /v1/admin/analytics/malformed-rejections` is a second internal browser-only operator surface for tracing malformed ingestion spikes. It uses the same access controls and `404 { "error": "not_found" }` fail-closed behavior as the summary route. Unlike the summary route, this response may include internal project/service identifiers plus SDK/version, event-type, and schema-validation metadata so operators can identify a misbehaving sender quickly. It must never include raw payload values, tokens, email addresses, or stack traces.

`GET /v1/auth/session` returns either `session: null` or a session object with `auth_methods.email`, `auth_methods.github`, `avatar_url`, and `csrf_token`. Browser-session mutations continue to use `csrf_token` from the same session payload.

`POST /v1/auth/session/renew` accepts an empty JSON object (or absent body), the session cookie, its `X-CSRF-Token`, and the exact `APP_BASE_URL` Origin. Authorization headers and client-selected expiry values are rejected. It returns `{ "session_id": "...", "expires_at": "<ISO timestamp>", "absolute_expires_at": "<ISO timestamp>" }` with `Cache-Control: no-store` and no Set-Cookie or credential plaintext. The default hosted auth limit is 10 requests/IP/minute (the existing self-host bypass is retained). Errors: `400 invalid_body`, `401 invalid_session`, `403 invalid_origin` or `invalid_csrf_token`, `429 rate_limited` with Retry-After, and `503 auth_not_configured`.

Browser activity extends the server idle deadline to seven days from acknowledgement, capped at immutable creation plus thirty days. Expired, revoked or suspended sessions cannot renew. The SPA sends bounded foreground activity requests (at most every five minutes per tab); passive reads, polling and unattended tabs do not extend sessions. Email and GitHub sign-in issue a fixed thirty-day HttpOnly/Secure/SameSite=Strict cookie, which the server may reject earlier for inactivity. Renewal never rewrites cookies, so late responses cannot overwrite newer sign-in/logout cookies. Older cookies keep their existing expiry until a new sign-in. See FR/AC-WEB-14 and SEC-08.

`POST /v1/auth/request-code` always returns a generic success payload when the request is valid. Existing accounts can use the code immediately. New accounts are created only after a valid code is verified, and the request endpoint preserves the same response shape so the browser flow does not reveal account existence.

**Request email code:**

```json
{
  "email": "user@example.com",
  "accepted_terms": true
}
```

`accepted_terms` is required and must be `true`. The server records the corresponding `accepted_terms_at` timestamp on account creation.

**Verify email code:**

```json
{
  "email": "user@example.com",
  "code": "123456"
}
```

GitHub sign-in preserves the same first-party browser-session model as email-code auth. The start endpoint redirects to GitHub and sets a transient `SameSite=Lax` OAuth state cookie; the callback validates that state, links or creates the user account through `oauth_identities`, issues the normal session cookie, clears the transient OAuth cookie, and redirects back to the app callback URL.
The callback accepts GitHub's RFC 9207 `iss` query parameter only when it exactly matches `https://github.com/login/oauth`; callbacks without `iss` remain supported for backwards compatibility. Other unrecognized provider query parameters are stripped and do not fail or influence the callback.

When GitHub sign-in returns a profile image URL, the API may fetch and cache that avatar server-side in first-party object storage as a best-effort post-login step. Avatar import failures must not block authentication.

The CLI bootstrap flow is additive and issues the same member-token credential used by normal CLI/MCP auth. `POST /v1/auth/github/device/start` plus `poll`/`claim` implement the official GitHub device flow. `POST /v1/auth/github/token/exchange` accepts an already-authenticated GitHub access token such as the output of `gh auth token`.

`GET /v1/account/export` returns a JSON attachment with top-level `export_version: 1` plus the retained organization-account record set, including organization and project members, projects, tokens, capture policies, probes, hosted improvement opportunities, reusable Slack destinations, alerts, weekly reports, webhooks, GitHub automation, incidents, audit logs, billing-processing rows, retryable plan-cleanup rows, operational email rows, notification preferences and scoped daily-delivery metadata, and retained raw-event, bundle, improvement-bundle, and reproduction artifacts when present in object storage. Stored debugging artifacts are bounded and projected through the current telemetry privacy policy before inclusion, including artifacts captured before an SDK upgrade; missing or unprojectable objects receive a fixed artifact error. Account-administration records remain owner-only export data and may contain personal or operational details, so this browser-session export is not part of the restricted agent read surface.

The default attachment also includes `business_data_exports`, a fixed list of
browser-Owner section links. Use `GET /v1/account/export?section=<section>&limit=1-100`
and follow `next_cursor` with the same section. Pages return `section`, `as_of`,
`items` and `next_cursor`; cursors are bounded and section-specific. Sections are
`report_definitions`, `report_runs`, `report_deliveries`, `report_lifecycle`,
`report_availability`, `report_health`, `report_coverage`, `referral_partner`,
`referral_commissions`, `referral_payouts` and `customer_referral`. The existing
browser-session/Owner restriction applies to every page, with fresh domain Owner
and project-origin checks before returning data. This account-administration
exception remains outside the CLI, ordinary MCP and restricted-token surfaces.

Report pages contain closed metadata and authenticated canonical document/HTML/PDF
links when currently available. Those downloads recheck the actual reader's whole
saved scope and privacy settings. Pages never expose private object keys, model
request/response receipts, worker leases, provider message IDs or recipient
addresses. Numeric lifecycle/availability/health pages enforce the twelve-month
retention boundary and origin access. Internal processing caches are represented
by their definitions, coverage, original retained sources and canonical report
exports; they are not a second bulk copy of model input or captured text.
Personal referral sections use only the exporting user's partner identity,
balance, commission and payout records; customer attribution is limited to the
selected account's public referral status. Provider receipts, protected identity
hashes and other partners' financial data remain excluded. Missing or changed
access withholds the page. Invalid sections, limits and cursors return 400;
unavailable export processing returns a fixed 503 error.

`GET /v1/account/avatar` returns the signed-in user's cached avatar bytes with a first-party URL shape of `/v1/account/avatar`. `POST /v1/account/avatar/import-gravatar` performs a server-side fetch against Gravatar only after explicit user action, stores the resulting avatar in object storage, and returns:

- `200 { "avatar": { "source": "gravatar", "avatar_url": "/v1/account/avatar", "updated_at": "ISO8601" } }`
- `404 { "error": "gravatar_not_found" }` when no Gravatar image exists
- `429 { "error": "rate_limited" }` with `Retry-After` when the hosted limit of 30 import requests per minute per signed-in user is reached
- `502 { "error": "avatar_import_failed" }` when the remote fetch fails or returns an unsupported image

`POST /v1/account/delete/request-otp` requires an owner-scoped browser session plus the exact confirmation phrase:

```json
{
  "confirmation_text": "Delete my account"
}
```

On success, DebugBundle emails a six-digit OTP to the signed-in account email address.

- Non-owner session: `403 { "error": "forbidden" }`
- Confirmation phrase mismatch: `400 { "error": "invalid_confirmation" }`
- Email delivery unavailable: `503 { "error": "account_deletion_verification_unavailable" }`

`DELETE /v1/account` then requires the same phrase plus the emailed OTP:

```json
{
  "confirmation_text": "Delete my account",
  "otp": "123456"
}
```

- Non-owner session: `403 { "error": "forbidden" }`
- Confirmation phrase mismatch: `400 { "error": "invalid_confirmation" }`
- OTP mismatch or expiry: `400 { "error": "invalid_otp" }`
- User is still the sole owner of another organization: `409 { "error": "other_owned_organizations_exist" }`
- User still owns projects in another organization: `409 { "error": "other_owned_projects_exist" }`

On success, the delete removes the signed-in user from every remaining organization membership and shared-project collaboration by deleting the user identity. The sole-owner guard remains in place for any other organization that would otherwise be left without an owner, and deletion is blocked while the same identity still owns projects outside the organization being deleted.
Anonymized aggregate account-usage metrics are preserved after deletion for lifecycle analytics, but they are not user-accessible after the account is gone and they do not retain project names, payloads, tokens, emails, or other customer content. Required payment/provider-retention records are also preserved outside the normal account export surface for accounting, tax, audit, fraud, chargeback, and webhook-idempotency needs.

**Accept project invite request:**

```json
{
  "token": "dbundle_invite_..."
}
```

**Accept project invite response:**

```json
{
  "membership": {
    "project_id": "uuid",
    "user_id": "uuid",
    "role": "member"
  }
}
```

- Missing or invalid browser session: `401 { "error": "invalid_session" }`
- Invalid accept payload: `400 { "error": "invalid_payload" }`
- Missing, expired, or already-consumed invite token: `400 { "error": "invalid_token" }`
- Signed-in user email does not match invite email: `403 { "error": "invite_email_mismatch" }`
- Owner's current plan no longer allows project sharing, but the pending invite is preserved for later retry before expiry: `403 { "error": "shared_access_suspended" }`
- `429 { "error": "rate_limited" }` with `Retry-After` when the shared hosted auth limit of 10 requests per minute per IP is reached

### 1.1 Ingestion

| Method | Path         | Auth          | Description           |
| ------ | ------------ | ------------- | --------------------- |
| POST   | `/v1/events` | Project Token | Ingest batched events |

`POST /v1/events` is subject to the shared API request body limit. Requests with a declared `Content-Length` over the limit are rejected before project-token auth, schema validation, persistence, or queueing. The route is also subject to per-project-token ingestion rate limiting using the active tier capability (`ingestion_rate_per_min`). When the limit is exceeded, the API must reject the batch before persistence and return `429 Too Many Requests` with a `Retry-After` header.

The endpoint accepts the existing debug event family plus opt-in `analytics_event` envelopes when project analytics is enabled. Mixed debug/analytics batches are split after validation: debug events follow existing capture-policy/event-class/incident paths, while analytics events follow analytics enablement, controlled custom-dimension validation, analytics-specific event/session allowance checks, short-lived persistence, and analytics rollup queue paths without creating incidents directly. Monthly allowance boundaries are inclusive: an event that brings usage exactly to its limit is accepted. If a debug or analytics batch crosses a monthly boundary, otherwise-eligible events are admitted in stable input order through the exact remaining whole units and only the surplus receives indexed quota errors; events excluded from the applicable meter are unaffected. Analytics allowance checks use durable internal analytics counters for event/session ingestion, retained journey samples, and on-demand AnalyticsBundle generation, and do not add analytics keys to the public billing summary `allowances` object.

The canonical direct-ingestion wrapper is `{ "events": [...] }`. After successful project-token authentication only, ingestion also recognizes the exact `{ "batch": [...] }` wrapper, legacy mobile event shapes emitted by installed Android/Swift 1.x clients, and the exact legacy `backend_exception.payload.runtime` memory shape emitted by installed `@debugbundle/sdk-java` releases through `1.3.0`. The Java branch requires the exact `{ max_bytes, total_bytes, free_bytes }` memory keys plus the shipped top-level runtime `jvm_name`, maps `total_bytes` to `heap_total`, derives `heap_used` as `total_bytes - free_bytes`, sets unavailable canonical process metrics to `null`, and moves the JVM name and heap ceiling into `framework_extras`. These bounded compatibility branches are SDK-identity- and shape-gated and then apply the same closed canonical schema. They must not make arbitrary, unrelated, extended, or numerically invalid clients permissive. Structured compatibility diagnostics and counters must remain bounded and distinguish wrapper normalization, event normalization, and final rejection.

**Request:**

```json
{
  "events": [
    {
      "schema_version": "2026-03-01",
      "event_id": "uuid",
      "event_type": "backend_exception",
      "occurred_at": "ISO8601",
      "service": {
        "name": "string",
        "runtime": "string",
        "framework": "string",
        "environment": "string"
      },
      "correlation": {
        "request_id": "string?",
        "trace_id": "string?",
        "session_id": "string?",
        "user_id_hash": "string?"
      },
      "payload": {}
    }
  ]
}
```

**Response:**

```json
{
  "accepted": 1,
  "rejected": 0,
  "errors": [],
  "probe_directives": {
    "active_probes": [
      {
        "activation_id": "uuid",
        "label_pattern": "checkout.*",
        "service": "* | service-name",
        "environment": "* | production",
        "expires_at": "ISO8601"
      }
    ]
  }
}
```

**Rate-limited response:**

```json
{
  "accepted": 0,
  "rejected": 2,
  "errors": [
    {
      "index": 0,
      "reason": "rate_limited"
    },
    {
      "index": 1,
      "reason": "rate_limited"
    }
  ],
  "retry_after_ms": 12000
}
```

**Oversized body response:**

```json
{
  "accepted": 0,
  "rejected": 0,
  "errors": [
    {
      "index": -1,
      "reason": "payload_too_large"
    }
  ]
}
```

**Monthly quota exhausted response:**

```json
{
  "accepted": 0,
  "rejected": 2,
  "errors": [
    {
      "index": 0,
      "reason": "monthly_quota_exceeded"
    },
    {
      "index": 1,
      "reason": "monthly_quota_exceeded"
    }
  ],
  "retry_after_ms": 86400000
}
```

When the shared `monthly_raw_ingested_events` allowance is exhausted, new hosted events are rejected before persistence with `monthly_quota_exceeded`. Already stored data remains retrievable.

When a batch has fewer remaining raw-ingestion units than eligible metered events, the response may be partially accepted. For example, with one unit remaining, a three-event metered batch returns `202` with `accepted: 1`, `rejected: 2`, and `monthly_quota_exceeded` errors for indexes `1` and `2`. Free-tier Class B and Class C events, and Class C events on paid tiers, do not consume this allowance and are not rejected solely because it is exhausted.

An invalid debug event receives the fixed indexed `invalid_event` reason; a validated event that cannot pass mandatory privacy projection receives `unsafe_event`. Validation details and submitted field values are not reflected in the response or metric dedupe key. Both are terminal SDK acknowledgements.

Analytics events use separate analytics allowances. Currently implemented analytics-specific rejection reasons include `analytics_disabled`, `analytics_invalid_event`, `analytics_invalid_dimension`, and `analytics_quota_exceeded`; planned consent-specific reasons include `analytics_consent_required`. Analytics-only quota exhaustion returns `429` with `Retry-After`; a batch that has at least one atomically claimed analytics event returns `202` and indexed `analytics_quota_exceeded` errors only for events that do not fit every applicable event/session meter. Mixed batches can return `202` with only analytics events rejected. These rejections must not reject otherwise-valid debug events in the same batch unless a shared request-level limit is exceeded.

Completed AnalyticsBundle artifacts, generation metadata, opportunity list/detail, and aggregate analytics read responses apply the current bounded privacy policy to historical content and revalidate their response schemas. Successful projected responses identify the policy in `x-debugbundle-privacy-policy`; unavailable or unprojectable retained evidence returns a fixed failure rather than raw retained text. This read-time guard does not rewrite historical objects or account metrics.

Rate-limited responses also include `Retry-After: <seconds>` so SDKs can back off without guessing. Credentialed CORS responses to the configured dashboard origin expose the retry header to the browser.

Connected SDKs must reconcile the indexed acknowledgement as defined in `contracts/sdk-interface.md`: accepted events are removed exactly once; only events rejected for `rate_limited`, `monthly_quota_exceeded`, or `analytics_quota_exceeded` are retained for retry; other indexed rejections are terminal; and an all-rejected response does not advance delivery-success state. A malformed or inconsistent acknowledgement from the production HTTP endpoint is a retryable protocol failure for the whole submitted batch.

`probe_directives` is only included for paid-tier projects where `remote_probes` capability is enabled and active remote probe activations exist. Omitted for free-tier projects and when no remote probes are active. This enables browser SDKs to receive remote probe state without additional polling requests. Always-on probes are purely SDK-local and require no server-side directives.

### 1.2 Incidents

| Method | Path                              | Auth                            | Description                                             |
| ------ | --------------------------------- | ------------------------------- | ------------------------------------------------------- |
| GET    | `/v1/incidents`                   | Browser Session or Access token | List incidents (filterable)                             |
| GET    | `/v1/incidents/{id}`              | Browser Session or Access token | Get incident metadata                                   |
| GET    | `/v1/incidents/{id}/context`      | Browser Session or Access token | Get deterministic one-call incident explanation context |
| POST   | `/v1/incidents/{id}/resolve`      | Browser Session or Access token | Explicitly resolve an incident                          |
| POST   | `/v1/incidents/resolve`           | Browser Session or Access token | Explicitly resolve incidents in bulk                    |
| POST   | `/v1/incidents/{id}/reopen`       | Browser Session or Access token | Explicitly reopen an incident                           |
| POST   | `/v1/incidents/reopen`            | Browser Session or Access token | Explicitly reopen incidents in bulk                     |
| GET    | `/v1/incidents/{id}/bundle`       | Browser Session or Access token | Get debug bundle                                        |
| GET    | `/v1/incidents/{id}/reproduction` | Browser Session or Access token | Get reproduction artifact                               |
| GET    | `/v1/logs`                        | Browser Session or Access token | Query logs by incident                                  |

**Query params (list incidents):** `project_id`, `environment`, `service`, `status` (`active`/open/resolved/regressed; `active` means open or regressed), `severity`, `first_seen_after`, `attention_after`, `limit`, `cursor`

Current API implementation scope (Phase 7 continuation): `GET /v1/incidents` supports organization-scoped filtering by `project_id`, `environment`, `service`, `status`, `severity`, `first_seen_after`, `attention_after`, plus cursor-based pagination via `cursor` and `limit` (1-100, default 20). `attention_after` matches incidents first seen at or after the provided timestamp or regressed at or after the provided timestamp.

Low-value external-probe `GET`/`404` routes such as common WordPress, OWA, RDWeb, VPN, `/.env`, and autodiscover scanner paths may still exist as accepted request telemetry when capture policy allows them, but they should not appear as normal incidents unless the project explicitly promotes that status or a narrow status+path rule.

**Query params (logs):** `incident_id` (required), `level`, `limit`, `cursor`

**Incident response fields include:** `id`, `project_id`, `project_name`, `service_id`, `service_name`, `environment`, `fingerprint`, `fingerprint_version`, `title`, `severity`, `status`, `first_seen_at`, `last_seen_at`, `occurrence_count`, `affected_users_estimate`, `spike_detected_at`, `resolved_at`, `regressed_at`, `matched_fields`, `incident_reason`

New incident titles are sanitized display summaries bounded to 180 code points (stripping stack frames and unsafe control/ANSI/BiDi characters, adding verified runtime/class/rejection context for placeholder or ambiguous short ASCII tokens, and formatting verified failed `request_event` method, route template, and HTTP status); complete normalized messages, fingerprints, and raw event/bundle evidence remain unchanged. Existing stored titles are preserved on conflict and reused unchanged across repeats, spikes, regressions, webhooks, and alerts for compatibility.

Current API implementation scope (Phase 1 continuation):

- `GET /v1/incidents` response body: `{ incidents: IncidentRetrievalRecord[], next_cursor: string | null, total_pages?: number }`. The first page includes `total_pages` for the filtered result set; cursor pages may omit it. Optional `include_total_count=true` adds the exact authorised, filtered `total_count` on the first page only. Omitted/false preserves the existing response keys; cursor pages omit counts.
- `GET /v1/incidents/{id}` response body: `{ incident: IncidentRetrievalRecord }`
- `GET /v1/incidents/{id}/context` response body: `IncidentContextRecord`
- `POST /v1/incidents/{id}/resolve` response body: `{ incident: IncidentRetrievalRecord }`
- `POST /v1/incidents/resolve` request body: `{ incident_ids: string[] }` (1-1000 hosted incident UUID strings, duplicates ignored before execution)
- `POST /v1/incidents/resolve` response body: `{ incidents: IncidentRetrievalRecord[] }`
- `POST /v1/incidents/{id}/reopen` response body: `{ incident: IncidentRetrievalRecord }`
- `POST /v1/incidents/reopen` request body: `{ incident_ids: string[] }` (1-1000 hosted incident UUID strings, duplicates ignored before execution)
- `POST /v1/incidents/reopen` response body: `{ incidents: IncidentRetrievalRecord[] }`
- `IncidentRetrievalRecord` fields: `incident_id`, `project_id`, `project_name`, `project_color_tag`, `service_id`, `service_name`, `latest_deployment_id`, `environment`, `fingerprint`, `fingerprint_version`, `title`, `severity`, `status`, `first_seen_at`, `last_seen_at`, `occurrence_count`, `spike_detected_at`, `resolved_at`, `regressed_at`, `matched_fields`, `incident_reason`
- `IncidentContextRecord` fields: `incident`, `incident_reason`, `primary_signal`, `bundle`, `reproduction`, `logs`, `deploy`, `grouping`, `visibility`, `redaction`, `browser_signal`, optional `evidence_interpretation`, `suggested_next_checks`.
- The evidence candidate's ordinary incident-context response includes the shared bounded `evidence_interpretation`: primary and retained-input times, exception/passive summaries, explicit recovery state, facts, possible causes and next-evidence guidance. Legacy artifacts retain unknown/unavailable coverage instead of inventing measurements. Existing next checks retain their order and append applicable evidence guidance; older responses without this additive field remain accepted. Restricted agent/OpenAI projections keep their separate allowlists.
- Retrieval clients must validate required fields but tolerate additive success fields so cloud API enrichments do not break installed CLI versions that do not consume the new fields.
- `primary_signal` summarizes the current incident's primary failing signal without requiring an LLM call. `logs.source` is one of `retrieval`, `bundle_context`, or `none`. `bundle` and `reproduction` use deterministic artifact states: `ready`, `pending`, or `failed`.
- `visibility` explains four operator-facing behaviors directly in retrieval output: how repeated failures group into the current fingerprint, when bundle regeneration occurs (including current precedence), how spike detection differs from incident creation, and how alert/webhook/GitHub cooldown windows suppress repeated lifecycle notifications.
- `incident_reason` is deterministically derived from the incident's primary `incident_signal` metadata. Current kinds: `backend_exception`, `frontend_exception`, `request_failure`, `error_log`. Example:

```json
{
  "incident_reason": {
    "kind": "request_failure",
    "description": "request_event matched the immediate request failure incident rule",
    "event_type": "request_event",
    "event_class": "incident_signal",
    "matched_policy": "immediate request failures bypass capture_request_events suppression for the active preset"
  }
}
```

- `GET /v1/incidents/{id}/bundle` response body: artifact JSON when present; `{ "status": "pending" }` when artifact is missing; `{ "status": "failed", "reason": "..." }` when artifact is unreadable/invalid
- `GET /v1/incidents/{id}/reproduction` response body: artifact JSON when present; `{ "status": "pending" }` while the reproduction artifact is not yet available; `404 { "error": "reproduction_not_found" }` on non-not-found artifact read failures
- Successful artifact JSON responses from these two endpoints include `x-debugbundle-privacy-policy: telemetry-privacy-v1` after bounded historical read-time projection. Pending, failed, and error statuses do not certify an artifact and omit this header. Consumers that require projected artifacts can fail closed on a missing or unknown value; older servers do not send it.
- `GET /v1/logs` requires `incident_id` and supports `level`, `cursor`, `limit` (1-100, default 20); response body: `{ logs: [{ event_id, event_type, occurred_at, is_sampled, level }], next_cursor }`
- `level` matches the stored logger level exactly, including casing and custom names. Omitting it returns all related event metadata, including records without a level. This retrieval filter does not change capture policy or incident severity.
- Authorization failure: `401 { "error": "invalid_member_token" }`
- Out-of-scope or missing incident: `404 { "error": "incident_not_found" }`
- Missing reproduction artifact: `200 { "status": "pending" }`

**Bundle response:** Full bundle JSON or `{"status": "pending"}` / `{"status": "failed", "reason": "..."}`

When hosted bundle generation is blocked by the shared `monthly_bundle_requests` allowance, `GET /v1/incidents/{id}/bundle` returns `200 { "status": "failed", "reason": "monthly_quota_exceeded" }` until the monthly window resets or allowance expands.

### 1.2a Improvements

| Method | Path                                                    | Auth                            | Description                                                  |
| ------ | ------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------ |
| GET    | `/v1/improvements`                                      | Browser Session or Access token | List hosted improvement opportunities (filterable)           |
| GET    | `/v1/improvements/{id}`                                 | Browser Session or Access token | Get hosted improvement metadata                              |
| POST   | `/v1/improvements/{id}/resolve`                         | Browser Session or Access token | Explicitly resolve a hosted improvement                      |
| POST   | `/v1/improvements/{id}/reopen`                          | Browser Session or Access token | Reopen a hosted improvement                                  |
| POST   | `/v1/improvements/{id}/snooze`                          | Browser Session or Access token | Snooze a hosted improvement until a future ISO8601 timestamp |
| GET    | `/v1/projects/{id}/improvements/{improvementId}/bundle` | Browser Session or Access token | Get the hosted improvement bundle artifact                   |

**Query params (list improvements):** `project_id`, `environment`, `service`, `status` (open/resolved/snoozed), `severity`, `kind`, `limit`, `cursor`

Open request/log candidates below the configured generation threshold are internal counting state and are excluded from list responses. Common external-probe `GET`/`404` request paths are excluded from hosted improvement lists. Recurring-incident opportunities are listed after their recurrence threshold is met; post-deploy regression opportunities may be listed immediately.

Current API implementation scope:

- `GET /v1/improvements` response body: `{ improvements: ImprovementRetrievalRecord[], next_cursor: string | null, total_pages?: number }`. The first page includes `total_pages` for the filtered result set; cursor pages may omit it. Optional `include_total_count=true` adds the exact authorised, filtered `total_count` on the first page only. Omitted/false preserves the existing response keys; cursor pages omit counts.
- `GET /v1/improvements/{id}` response body: `{ improvement: ImprovementRetrievalRecord }`
- `POST /v1/improvements/{id}/resolve` response body: `{ improvement: ImprovementRetrievalRecord }`
- `POST /v1/improvements/{id}/reopen` response body: `{ improvement: ImprovementRetrievalRecord }`
- `POST /v1/improvements/{id}/snooze` request body: `{ snoozed_until: string }`; response body: `{ improvement: ImprovementRetrievalRecord }`
- `GET /v1/projects/{id}/improvements/{improvementId}/bundle` response body: hosted improvement artifact JSON when present; `{ "status": "pending" }` while an artifact is still expected; `{ "status": "failed", "reason": "bundle_not_generated_yet" }` when a directly fetched opportunity is still below the hosted generation threshold; `{ "status": "failed", "reason": "..." }` when no artifact is currently available. Incident-derived opportunities (`recurring_incident`, `post_deploy_regression`) may return `{ "status": "failed", "reason": "covered_by_incident_bundle", "related_incident_ids": string[] }` because agents should fetch the related incident bundle instead of a duplicate improvement artifact.
- `ImprovementRetrievalRecord` fields: `improvement_id`, `project_id`, `project_name`, `project_color_tag`, `project_slug`, `service_id`, `service_name`, `service_runtime`, `service_framework`, `environment`, `kind`, `status`, `severity`, `confidence`, `fingerprint`, `title`, `summary`, `occurrence_count`, `evidence`, `related_incident_ids`, `first_detected_at`, `last_detected_at`, `resolved_at`, `snoozed_until`, `bundle_generation_number`, `bundle_created_at`, `bundle_updated_at`, `bundle_failure_reason`

### 1.2b AnalyticsBundle And Product Analytics

#### Public acquisition and activation flows

Flows are a project feature for your own products. Use them for main site → blog,
site → auth → app, onboarding, or another ordered acquisition/activation workflow.
They do not depend on DebugBundle accounts, incidents, GitHub login, or operator settings.

Create a named flow in **Project → Analytics → Flows**, or use the API/CLI/MCP.
Each flow has 2–8 ordered steps, each with a key, name, and exact HTTPS origin
(HTTP localhost is allowed). Several steps may use the same origin. All participating
sites use the **same flow analytics project** and a public write-only project token
whose origin allowlist includes those sites. They may use separate projects for debug
capture. Configure separate products under their own project flows.

| Method   | Path                                                                  | Permission                       |
| -------- | --------------------------------------------------------------------- | -------------------------------- |
| `GET`    | `/v1/projects/{id}/analytics/flows`                                   | Project reader                   |
| `PUT`    | `/v1/projects/{id}/analytics/flows/{key}`                             | Owner/admin; create or replace   |
| `DELETE` | `/v1/projects/{id}/analytics/flows/{key}`                             | Owner/admin; archive             |
| `GET`    | `/v1/projects/{id}/analytics/flows/{key}/report?window=30d`           | Project reader                   |
| `POST`   | `/v1/analytics/flows/{id}/{key}/{start,step,handoff,arrive,withdraw}` | Project token and allowed Origin |

Example definition (`PUT` body; path key must match):

```json
{
  "flow_key": "onboarding",
  "display_name": "Site to signed-in app",
  "kind": "acquisition",
  "timeout_minutes": 60,
  "steps": [
    { "step_key": "visit", "display_name": "Site visit", "origin": "https://www.example.com" },
    { "step_key": "auth", "display_name": "Auth page", "origin": "https://auth.example.com" },
    {
      "step_key": "login",
      "display_name": "Login completed",
      "origin": "https://auth.example.com"
    },
    { "step_key": "app", "display_name": "App opened", "origin": "https://app.example.com" }
  ]
}
```

Keys use lowercase letters, numbers, dots, underscores and hyphens, starting with a
letter (maximum 64 characters). Names are at most 120 characters. Expiry is 10–1440
minutes, default 60. Active definition limits follow the project's saved-funnel tier
scale, with at most 100 retained definitions per project. Identical saves are idempotent;
edits or reactivation start a new version. Reports use only the current version.

### Browser SDK integration

The public `createAnalyticsFlowClient` helper is available in Browser SDK 3.1.0 and later.
Enable project analytics first. This separate helper uses direct API transport with a
public project token; it does not inherit another SDK instance's consent or relay.

```ts
import { createAnalyticsFlowClient } from "@debugbundle/sdk-browser";

const flow = createAnalyticsFlowClient({
  endpoint: "https://api.debugbundle.com",
  projectId: "<flow-project-uuid>",
  projectToken: "dbundle_proj_...",
  flowKey: "onboarding",
  enabled: true,
  consentRequired: true
});

// Apply your integration's current capture policy programmatically.
flow.setConsent(captureAllowed);
```

The helper supplies no checkbox, popup, or banner. `enabled` defaults to false and
`consentRequired` defaults to true. If the integration sets `consentRequired: false`,
it may start automatically; a server project setting that requires consent still
rejects requests without `setConsent(true)`. Connect policy changes to this helper
as well as your regular analytics client. `setConsent(false)` immediately stops queued
work, aborts active requests, clears local continuity, and attempts server withdrawal.
`await flow.withdraw()` performs the same cleanup. Previously accepted aggregate
observations remain. Network failure can delay physical server cleanup until expiry.

On the main site:

```ts
await flow.start("visit", { source: "newsletter", campaign: "launch" });
const linkedUrl = await flow.handoff("auth", "https://auth.example.com/login");
// Navigate only when your application would normally navigate; retain a fallback.
window.location.assign(linkedUrl ?? "https://auth.example.com/login");
```

On the dedicated auth origin, initialize the same project/flow client and apply the
current capture policy, then:

```ts
const linked = await flow.arrive();
if (!linked) await flow.start("auth"); // explicitly unlinked, never a linked conversion

// Your normal OAuth flow may now leave this origin and return to it.
// Mark the next step only after your application confirms authentication succeeded.
if (loginSucceeded) {
  await flow.step("login");
  const linkedUrl = await flow.handoff("app", "https://app.example.com/welcome");
  window.location.assign(linkedUrl ?? "https://app.example.com/welcome");
}
```

On the app origin, call `arrive()` after applying the current capture policy; use
`start('app')` if you want to count a missing link as an unlinked app observation.
For a main-site → blog flow, define only those two steps and use exactly the same
`start` → `handoff` → `arrive` sequence. For same-origin custom steps, call `step(key)`
after the relevant action succeeds. The API accepts explicit observations; it does
not independently verify business outcomes or infer login success from redirects.

Continuity uses expiring **sessionStorage**, scoped to the tab, project and flow.
It is not a cross-site localStorage identity. Auth context can survive a same-tab
external OAuth round trip back to the auth origin. The helper does not change OAuth
`state` or send a handoff to the identity provider. Different tabs/devices are not
stitched automatically. If an intermediary is uninstrumented, your integration must
preserve the final destination's decorated URL inside its own validated return URL;
do not forward analytics tokens as arbitrary provider parameters.

The handoff uses a `dbflow` fragment parameter, removed from browser history by
`arrive()` before transmission. Existing query parameters and other fragment segments
are preserved. Hash routers must arrange for arrival processing before consuming this
parameter. Tokens are random, hashed at rest, bound to the next configured origin and
step, and redeemable once within ten minutes or the flow expiry. The receiver context
rotates. Same-receiver retries are idempotent; another receiver cannot replay it.
There is one outstanding handoff per next step; requesting another replaces it.
Blocked tab storage fails closed. Delivery is best effort with a bounded timeout,
32 pending operations, a 4 KiB response limit, and no persistent event queue. Helpers return `false`/`null`
on failure and never make application navigation or authentication depend on success.
Call `start()` again only after the current context expires or is withdrawn; an active
context represents one run. Keep source/campaign labels categorical, at most 100
characters from letters, numbers, `.`, `_`, `~`, `+`, `-`; never pass personal data.
An omitted source is `unknown`; campaign defaults to an empty string. Unknown attribution fields and values rejected by the existing telemetry privacy policy (including DebugBundle credentials and recognized card numbers) are rejected before capture.

### Direct capture API

Send JSON, `Authorization: Bearer dbundle_proj_...`, and the configured `Origin`.
Browser calls omit credentials. Context and token values are independently generated
32-byte random values encoded as 43-character unpadded base64url strings.

| Operation  | JSON body (all also accept optional boolean `consent`) | Success body                |
| ---------- | ------------------------------------------------------ | --------------------------- |
| `start`    | `context`, `step_key`, optional `source`, `campaign`   | `expires_at`                |
| `step`     | `context`, `step_key`                                  | `recorded: true`            |
| `handoff`  | `context`, `step_key`, `token`                         | next `origin`, `expires_at` |
| `arrive`   | new receiver `context`, `token`                        | run `expires_at`            |
| `withdraw` | current `context`                                      | `withdrawn: true`           |

Unknown fields are rejected. Project-token origin restrictions and the flow step origin
both apply. Known crawler/headless user agents are ignored on capture (`{ ignored: true }`,
zero quota consumed) while withdrawal remains available when analytics is disabled. Replays,
out-of-order steps and expired contexts return `409`; wrong origins/settings/consent
return `403`; invalid project credentials return `401`; malformed input returns `400`.
Start claims one analytics session and event; each other capture operation except
withdrawal claims an event. Stable retries reuse quota claims. Rate/allowance exhaustion
returns `429`. Existing debug ingestion is independent.

HTTP callers can use the same contract, including backend code that deliberately
supplies the configured Origin and context. Backend SDKs do not yet include a flow
helper. A browser observation must not be described as a server-verified conversion.

### Reading reports

`window=7d|30d|90d` (default `30d`) uses full UTC days and an equal previous period.
Counts are grouped by the **start date** of the run. A later step completed after midnight
still belongs to that starting cohort. Results include linked starts/completions,
per-step reached/previous/drop-off/unlinked counts, average seconds from the previous
step, and at most 50 source/campaign pairs (including linked starts, linked completions, and
`unlinked_completions`, alongside top-level `unlinked_completions`) with a truncation flag. A
run starting at a later step is unlinked for its entire lifetime and excluded from linked
conversions.
Missing observation is unknown, not proof that an action did not occur. Today's starts
appear after the UTC day closes; recent cohorts may still complete until expiry.

Reports read aggregate counters, not raw events or individual journeys. Operational
state expires within 24 hours; rollups follow project aggregate retention. Bounded worker
cleanup continues while progress remains. Project deletion cascades. No global visitor
identity, account identifiers, emails, raw URLs or form content is stored by this feature.

Analytics shares browser SDK capture primitives with debug capture where that reduces duplication and improves correlation: normalized route keys, session ids, sanitized action/click descriptors, device/browser context, referrer/UTM parsing, and structured journey entries. The public interfaces remain separate. Debug events and debug bundles do not require analytics to be enabled, and analytics settings, consent, quotas, sampling, retention, or failures must not suppress existing incident/debug capture. When both lanes capture the same browser signal, API/CLI/MCP consumers see separate debug and analytics records linked by common correlation fields rather than a merged raw telemetry store.

| Method | Path                                              | Auth                                         | Description                                                                         |
| ------ | ------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------- |
| GET    | `/v1/analytics/summary`                           | Browser Session or Access token              | Project usage summary for a time range                                              |
| GET    | `/v1/analytics/routes`                            | Browser Session or Access token              | Route/page metrics                                                                  |
| GET    | `/v1/analytics/devices`                           | Browser Session or Access token              | Device/browser/OS/language breakdown                                                |
| GET    | `/v1/analytics/referrers`                         | Browser Session or Access token              | Referrer and UTM metrics                                                            |
| GET    | `/v1/analytics/actions`                           | Browser Session or Access token              | Action, marker, and conversion metrics                                              |
| GET    | `/v1/analytics/funnels`                           | Browser Session or Access token              | Funnel definitions and aggregate conversion summaries                               |
| GET    | `/v1/analytics/funnels/{key}`                     | Browser Session or Access token              | Detailed funnel conversion/dropoff breakdown                                        |
| GET    | `/v1/analytics/journey-patterns`                  | Browser Session or Access token              | Aggregate path and friction patterns plus retained representative sample references |
| GET    | `/v1/analytics/journey-samples`                   | Browser Session or Access token              | Retained redacted journey sample metadata                                           |
| GET    | `/v1/analytics/journey-samples/{id}`              | Browser Session or Access token              | Retained redacted journey sample artifact                                           |
| GET    | `/v1/analytics/opportunities`                     | Browser Session or Access token              | Analytics opportunities                                                             |
| GET    | `/v1/analytics/opportunities/{id}`                | Browser Session or Access token              | Analytics opportunity detail                                                        |
| GET    | `/v1/analytics/bundles`                           | Browser Session or Access token              | List AnalyticsBundle generation records and pending/failed/completed states         |
| POST   | `/v1/analytics/bundles`                           | Browser Session or Access token              | Request AnalyticsBundle generation                                                  |
| GET    | `/v1/analytics/bundles/{id}`                      | Browser Session or Access token              | Fetch generated AnalyticsBundle or status                                           |
| GET    | `/v1/projects/{id}/analytics/saved-funnels`       | Browser Session or Access token              | List active saved funnel definitions                                                |
| POST   | `/v1/projects/{id}/analytics/saved-funnels`       | Browser Session or Access token, owner/admin | Create or reactivate a saved funnel definition                                      |
| PATCH  | `/v1/projects/{id}/analytics/saved-funnels/{key}` | Browser Session or Access token, owner/admin | Update a saved funnel definition                                                    |
| DELETE | `/v1/projects/{id}/analytics/saved-funnels/{key}` | Browser Session or Access token, owner/admin | Soft-archive a saved funnel definition                                              |

The web client exposes these saved-funnel operations inside Project Settings under
Product analytics. It lists active definitions for authorized members and exposes
create, update, and soft-archive controls only to owners/admins. Browser mutations
use the same cookie-session CSRF protection and server-owned validation, tier, and
active-definition limit enforcement as the API.

**Common query params:** `project_id` (required unless the endpoint explicitly supports cross-project summary), `service`, `environment`, `from`, `to`, `granularity`, `route`, `funnel`, `device_type`, `browser`, `os`, `language`, `country`, `auth_state`, `referrer`, `utm_source`, `utm_medium`, `utm_campaign`, `custom_dimension.<key>`, `limit`, `cursor`. Up to eight `custom_dimension.<key>` filters are accepted per request; keys must match `[A-Za-z][A-Za-z0-9_.-]{0,63}` and values are limited to 128 characters. API, CLI (`--custom-dimensions-json`), and MCP (`customDimensions`) apply the same filter limits.

**Analytics summary response shape:**

```json
{
  "summary": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null",
    "sessions": 1000,
    "pageviews": 2400,
    "active_visitors": 820,
    "new_visitors": 500,
    "returning_visitors": 320,
    "exits": 180,
    "conversions": 42
  },
  "breakdowns": {
    "device_types": [{ "value": "desktop", "sessions": 700, "pageviews": 1600 }],
    "browsers": [],
    "os": [],
    "languages": [],
    "referrers": [],
    "auth_states": []
  }
}
```

Project overview charts use `GET /v1/analytics/series` for a compact projection.
Analytics Overview requests the same series alongside its existing summary using
`GET /v1/analytics/summary?...&include_series=true&include_countries=true&include_engagement=true`
and optional `breakdown_by=service|referrer|country|language|device_type|browser|os|auth_state`.
`GET /v1/analytics/devices` also accepts `include_countries=true`, and `GET /v1/analytics/series`
accepts `breakdown_by`. CLI exposes these opt-in flags through
`debugbundle analytics summary --project <uuid> --include-series --include-countries --include-engagement --breakdown-by <dim> --json`
and `debugbundle analytics devices --project <uuid> --include-countries --json`, and ordinary MCP
exposes them through `get_usage_summary` (`includeSeries`, `includeCountries`, `includeEngagement`,
`breakdownBy`) and `get_device_breakdown` (`includeCountries`). When `include_engagement=true` is
set, `summary` includes `bounces`, `bounce_rate` (`null` when `exits === 0`),
`avg_session_duration_ms` (`null` when `exits === 0`), `pages_per_session`, `converting_sessions`,
and `conversion_rate`. When `include_countries=true` is set, `breakdowns.countries` (and `countries`
on `/devices`) returns ISO-2 country segments. When `breakdown_by` is set alongside series data,
`series.breakdown` returns up to five top segments plus `Other` aligned to `series.points`.
Analytics service filters resolve registered `input_name` aliases to their canonical display names,
and sentinel filter values (`direct`, `none`, `unknown`) match underlying null/empty rollup columns.
The series contains UTC bucket starts and counts for sessions, active visitors,
page views and conversions. It returns at most 90 buckets by grouping adjacent
hour or day rollups when needed. Counts describe each bucket and retain the
source rollups' uniqueness semantics. Unknown activity is null. For exact route
filters, the series uses route sessions, page views and route conversions.
Active-visitor counts are unavailable at that scope. The original default summary/device
projections and the frozen OpenAI aggregate catalog retain their exact existing behavior.

The implemented aggregate metrics read surface includes `GET /v1/analytics/summary`, `/routes`, `/journey-patterns`, `/devices`, `/referrers`, `/actions`, `/funnels`, `/funnels/{key}`, and `/incidents/{id}/impact` plus matching `debugbundle analytics summary|routes|journeys|devices|referrers|actions|funnels|funnel|incident-impact` commands and MCP `get_usage_summary`, `get_route_metrics`, `get_journey_patterns`, `get_device_breakdown`, `get_referrer_metrics`, `get_action_metrics`, `list_funnel_metrics`, `get_funnel_analysis`, and `get_incident_impact` tools. All metric adapters support the same bounded route/device/browser/OS/language/country/auth/referrer/UTM/custom-dimension filters. Incident impact verifies the requested incident belongs to the accessible project, reads only correlation links and aggregate ledgers, returns affected sessions/routes/funnels, top device/browser segments, linked session journey patterns, and the latest incident-impact AnalyticsBundle state. Its conversion delta is explicitly `unavailable` until a correlation-safe baseline exists; the API does not infer a number from unrelated aggregate rows. Journey-pattern rows remain aggregate transition metrics but may include up to three retained redacted `sample_ids` that match the transition tag and requested time window so agents can fetch representative journeys through the journey-sample detail route. Retained redacted journey samples are readable through `GET /v1/analytics/journey-samples` and `/journey-samples/{id}`, matching `debugbundle analytics journey-samples list|get` and MCP `list_analytics_journey_samples` / `get_analytics_journey_sample`; list responses expose metadata only and detail reads fetch the compressed redacted sample artifact from object storage without exposing its object key. Stored analytics opportunities are also readable through `GET /v1/analytics/opportunities` and `/opportunities/{id}`, matching `debugbundle analytics opportunities`, `debugbundle analytics opportunity get`, and MCP `list_analytics_opportunities` / `get_analytics_opportunity`. Deterministic evaluators cover funnel dropoff, route loops and fixed friction markers, route-exit regression, deploy conversion regression, and correlation-backed incident reach; recurring resolved signals reopen, snoozed signals remain snoozed, and stale open signals resolve after a complete evaluation window. AnalyticsBundle generation can be requested through `POST /v1/analytics/bundles`, `debugbundle analytics bundle create`, and MCP `generate_analytics_bundle`; successful requests reserve a deterministic generation record and enqueue `build-analytics-bundle`, returning pending state until the worker completes it. An optional `opportunity_id` derives the exact authorized opportunity scope/evidence and complete related incident/deploy sets; conflicting caller context is rejected. AnalyticsBundle generation records can be inventoried through `GET /v1/analytics/bundles`, `debugbundle analytics bundle list`, and MCP `list_analytics_bundles`, returning lightweight metadata including analysis kind, status, timestamps, failure reason, input fingerprint, and whether an artifact exists. Existing AnalyticsBundle generation records are readable through `GET /v1/analytics/bundles/{id}`, `debugbundle analytics bundle get`, and MCP `get_analytics_bundle`; completed generations return the validated `AnalyticsBundleV1` artifact, while pending/running and failed generations return explicit state payloads. These endpoints are project-authorized browser-session/member-token read surfaces; project tokens remain write-only for analytics ingestion.

`GET /v1/analytics/opportunities` and `GET /v1/analytics/bundles` accept optional `include_total=true|false` (default false). Initial requests with `include_total=true` include `total_pages` for the filtered result set; cursor requests omit it and avoid recounting. Both also accept `include_total_count=true|false` (default false): true returns exact authorised, filtered `total_count` alongside `total_pages` on the first page only. Existing default/false and `include_total=true` without the count opt-in retain their original keys. `GET /v1/analytics/journey-samples` accepts the same count opt-in, returning `total_count` and `total_pages` for the current project/service/environment/tag filter and unexpired retained artifacts; cursor pages and default/false requests retain their existing shape. Dashboard project inventories and current bundle/sample CLI and ordinary MCP readers request exact first-page totals. CLI/MCP readers retry once without this option only on a strict predecessor's `400 invalid_query`; access failures are not retried. Deploy the API before the web assets and updated clients. Unknown totals are omitted from dashboard inventory titles rather than estimated from page size. No schema migration is required for these count reads.

Saved funnel definitions are project-scoped configuration, not one bundle per visit. Each definition contains a stable `funnel_key`, display name, and 2-20 ordered unique `{ step_key, display_name }` entries. Active definitions are limited independently from analytics event/session, retained-journey-sample, and AnalyticsBundle-generation allowances. The default active cap is derived from the current tier (1 Free, 10 Solo, 50 Team and Business, 100 self-host), and creation enforces the lesser of any deliberately stored project override and the current tier cap under a project transaction lock. Paid included and purchased capacity units multiply the monthly analytics allowances but do not multiply saved funnels or custom-dimension slots. Archive is soft so historical aggregates remain interpretable; recreating an archived key reactivates it when capacity permits. Members may list definitions, while owner/admin role is required to create, update, or archive. Matching CLI commands are `debugbundle analytics saved-funnels list|create|update|archive`; matching MCP tools are `list_saved_analytics_funnels`, `create_saved_analytics_funnel`, `update_saved_analytics_funnel`, and `archive_saved_analytics_funnel`.

The aggregate opportunity evaluator also creates `journey_friction` records from only the fixed browser friction-marker action rollups (`friction.repeated_click`, `friction.dead_click`, and `friction.backtrack`) once conservative aggregate event/session thresholds are met. Their evidence is limited to the fixed marker key, normalized route, analysis window, and aggregate counts.

For incident impact, journey-pattern `sample_ids` additionally require an exact internal project-scoped affected-session hash, matching service/environment, a completed unexpired artifact, and the affected transition. Route or time overlap alone cannot return or hydrate a sample. The internal correlation hash is not exposed by API, CLI, or MCP, and legacy samples without it are omitted from incident-impact replay.

**Analytics incident-impact response shape:**

```json
{
  "incident_id": "uuid",
  "window": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null"
  },
  "affected_sessions": 4,
  "affected_routes": [{ "route_key": "/checkout", "affected_sessions": 4 }],
  "affected_funnels": [{ "funnel_key": "checkout", "affected_sessions": 3 }],
  "top_device_types": [{ "value": "mobile", "affected_sessions": 3 }],
  "top_browsers": [{ "value": "Chrome", "affected_sessions": 2 }],
  "journey_patterns": [
    {
      "from_route_key": "/pricing",
      "to_route_key": "/checkout",
      "affected_sessions": 2,
      "sample_ids": ["uuid"]
    }
  ],
  "conversion_delta": { "availability": "unavailable", "value": null, "unit": "percentage_points" },
  "analytics_bundle": {
    "status": "not_requested | pending | running | completed | failed",
    "generation_id": "uuid | null",
    "failure_reason": "string | null"
  }
}
```

**Analytics route metrics response shape:**

```json
{
  "window": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null"
  },
  "routes": [
    {
      "route_key": "/pricing",
      "pageviews": 240,
      "unique_sessions": 120,
      "entrances": 80,
      "exits": 30,
      "bounces": 12,
      "linked_incident_sessions": 3
    }
  ]
}
```

**Analytics journey-pattern response shape:**

```json
{
  "window": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null"
  },
  "patterns": [
    {
      "from_route_key": "/pricing",
      "to_route_key": "/checkout",
      "transition_count": 70,
      "unique_sessions": 60,
      "transition_share": 0.5,
      "sample_ids": ["uuid"]
    }
  ]
}
```

`sample_ids` is bounded to three retained journey sample IDs per transition pattern and overlaps the requested metrics window. Missing or expired samples are omitted; clients can fetch available samples through `GET /v1/analytics/journey-samples/{id}` with the same project authorization.

**Analytics device/referrer metrics response shapes:** `/devices` returns the same `window` plus `device_types`, `browsers`, `os`, and `languages` segment arrays. `/referrers` returns the same `window` plus `referrers`, `utm_sources`, `utm_mediums`, and `utm_campaigns` segment arrays. Segment rows use `{ "value": "string", "sessions": 0, "pageviews": 0 }`.

**Analytics action metrics response shape:**

```json
{
  "window": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null"
  },
  "actions": [
    {
      "action_key": "signup_click",
      "kind": "action | conversion | marker",
      "event_count": 14,
      "unique_sessions": 9
    }
  ]
}
```

**Analytics funnel summaries response shape:**

```json
{
  "window": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null"
  },
  "funnels": [
    {
      "funnel_key": "checkout",
      "sessions_entered": 100,
      "sessions_completed": 60,
      "dropoffs": 40,
      "conversion_rate": 0.6
    }
  ]
}
```

**Analytics funnel analysis response shape:**

```json
{
  "funnel": {
    "project_id": "uuid",
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day",
    "service": "string | null",
    "environment": "string | null",
    "funnel_key": "checkout",
    "sessions_entered": 100,
    "sessions_completed": 60,
    "dropoffs": 40,
    "conversion_rate": 0.6
  },
  "steps": [
    {
      "step_key": "payment",
      "step_order": 2,
      "sessions_entered": 80,
      "sessions_completed": 60,
      "dropoffs": 20,
      "conversion_rate": 0.75
    }
  ]
}
```

**Analytics opportunity list response:** `{ "opportunities": AnalyticsOpportunityRecord[], "next_cursor": "string | null" }`.

**Analytics opportunity detail response:** `{ "opportunity": AnalyticsOpportunityRecord }`.

**Analytics opportunity record fields:** `opportunity_id`, `project_id`, `project_name`, `project_color_tag`, `service`, `environment`, `kind`, `status`, `severity`, `confidence`, `title`, `summary`, `evidence`, `related_incident_ids`, `related_deploy_ids`, `first_detected_at`, `last_detected_at`, `resolved_at`, `snoozed_until`, `bundle_generation_id`, `bundle_status`, `bundle_created_at`, `bundle_updated_at`, `bundle_failure_reason`.

Stored opportunities are generated from aggregate/correlation ledgers only: `funnel_dropoff` from funnel rollups; `journey_friction` from bidirectional route loops or the fixed browser friction markers (`friction.repeated_click`, `friction.dead_click`, and `friction.backtrack`); `route_health` from current-versus-baseline exit regression; `deploy_comparison` from current-versus-baseline deploy conversion regression; and `incident_impact` from correlation-backed affected-session reach. Evidence must remain aggregate-only; marker evidence is limited to the fixed marker key, normalized route, analysis window, and aggregate counts. A listed opportunity does not imply an AnalyticsBundle artifact has been generated.

**Analytics journey sample list response:** `GET /v1/analytics/journey-samples?project_id=<uuid>&service=<name>&environment=<name>&tag=<tag>&cursor=<cursor>&limit=<n>` returns metadata only:

```json
{
  "samples": [
    {
      "sample_id": "uuid",
      "project_id": "uuid",
      "service": "web",
      "environment": "production",
      "session_id_hash": "sha256:...",
      "visitor_id_hash": "sha256:... | null",
      "analysis_tags": ["checkout"],
      "first_seen_at": "ISO8601",
      "last_seen_at": "ISO8601",
      "dimensions_summary": {},
      "has_artifact": true,
      "expires_at": "ISO8601",
      "created_at": "ISO8601"
    }
  ],
  "next_cursor": "string | null"
}
```

**Analytics journey sample response:** `GET /v1/analytics/journey-samples/{id}?project_id=<uuid>` returns:

```json
{
  "sample": {
    "sample_id": "uuid",
    "project_id": "uuid",
    "service": "web",
    "environment": "production",
    "session_id_hash": "sha256:...",
    "visitor_id_hash": null,
    "analysis_tags": ["checkout"],
    "first_seen_at": "ISO8601",
    "last_seen_at": "ISO8601",
    "dimensions_summary": {},
    "has_artifact": true,
    "expires_at": "ISO8601",
    "created_at": "ISO8601"
  },
  "journey": {
    "schema_version": "analytics_journey_sample.v1",
    "timeline": []
  }
}
```

Journey sample responses must not expose the internal object-storage key. Expired samples return `404`.

**AnalyticsBundle generation request:**

```json
{
  "project_id": "uuid",
  "opportunity_id": "uuid | null",
  "analysis_kind": "funnel_dropoff",
  "from": "ISO8601",
  "to": "ISO8601",
  "funnel": "checkout",
  "route": null,
  "incident_id": null,
  "deploy_id": null,
  "filters": {}
}
```

`last` may be supplied instead of `from` for relative windows such as `"7d"`; `to` may still be supplied with `last` to anchor the window.
Focused generation requirements are: `funnel_dropoff` requires `funnel`, `route_health` requires `route`, `incident_impact` requires an accessible project `incident_id`, `deploy_comparison` requires `deploy_id`, and `conversion_path` requires `funnel` or `route`. When `opportunity_id` is supplied, it must belong to the target project and match `analysis_kind`; the API derives the opportunity's exact analysis window, service/environment, focus, aggregate evidence, and complete related incident/deploy sets, rejecting conflicting explicit values. When standalone `incident_id` or `deploy_id` is supplied, the generation stores those values as linked evidence while preserving the scalar request fields for compatibility. An identical completed or in-flight request reuses its deterministic generation; an identical failed request resets that generation to pending for retry without a duplicate durable quota claim.
The web generation surface supports the existing service/environment scope controls and an optional JSON object of additional specification filters. Scope keys remain controlled by the service/environment fields. Bundle workers apply these nested scope values while continuing to accept legacy top-level `service` and `environment` analysis specifications; other filter keys are retained as specification metadata and do not add worker dimension filtering. When `route` is supplied, route metrics and journey-pattern evidence are restricted to that normalized route context.

**Analytics inventory list scope:** `GET /v1/analytics/opportunities` and `GET /v1/analytics/bundles` retain their existing project-scoped behavior when `project_id=<uuid>` is supplied. An authorized browser session or access token may omit `project_id` only for these list endpoints to return records across projects in the caller's organization. Cross-project pagination remains ordered by the record timestamp and unique record ID, and bundle rows include `project_name` and `project_color_tag` metadata. Detail, metric, journey-sample, settings, and generation endpoints remain project-scoped.

Opportunity inventory filters are `project_id`, `status`, `kind`, `service`, `environment`, `severity`, `bundle_status`, `from`, `to`, `cursor`, and `limit`. Bundle-generation inventory filters are `project_id`, `status`, `kind`, `service`, `environment`, `from`, `to`, `cursor`, and `limit`. Opportunity windows filter `last_detected_at`; bundle windows filter `created_at`. `from` must be earlier than or equal to `to`. Service and environment bundle filters match the normalized values retained in `analysis_spec.filters`; they do not inspect arbitrary custom-dimension values.

CLI callers must opt into this inventory scope with `--all-projects`; the default list command continues to require `--project-id`. MCP callers may omit `projectId` only for `list_analytics_opportunities` and `list_analytics_bundles`.

**AnalyticsBundle generation list response:** `GET /v1/analytics/bundles?project_id=<uuid>&status=all|pending|running|completed|failed&kind=<kind>&service=<service>&environment=<environment>&from=<ISO8601>&to=<ISO8601>&cursor=<cursor>&limit=<n>` returns:

```json
{
  "bundles": [
    {
      "generation_id": "uuid",
      "project_id": "uuid",
      "project_name": "Checkout web",
      "project_color_tag": "blue",
      "opportunity_id": "uuid | null",
      "requested_by_user_id": "uuid | null",
      "analysis_kind": "usage_summary",
      "analysis_spec": {},
      "input_fingerprint": "sha256:...",
      "status": "pending | running | completed | failed",
      "has_artifact": true,
      "failure_reason": null,
      "created_at": "ISO8601",
      "claimed_at": "ISO8601 | null",
      "completed_at": "ISO8601 | null",
      "updated_at": "ISO8601"
    }
  ],
  "next_cursor": "string | null"
}
```

**AnalyticsBundle response:** full `AnalyticsBundleV1` JSON when ready; `{ "status": "pending", "bundle_generation_id": "uuid" }` while queued/running; `{ "status": "failed", "reason": "..." }` when generation failed. Every successful generation POST/detail response also includes additive `X-DebugBundle-Generation-Id: <uuid>` metadata, including already-completed and failed deterministic generations whose strict response body has no generation ID. Credentialed app CORS responses expose this header so the web client can navigate to the canonical detail route without changing API/CLI/MCP response bodies. Hydrated representative journeys are capped at five and expose deterministic `selection_rank`, `selection_basis`, and aggregate selection counts. Opportunity-derived baseline fields are retained under `metrics.baseline`, full bounded opportunity evidence under `metrics.current.source_opportunity`, and all related incident/deploy IDs under their linked arrays. Incident-impact journeys remain eligible only through the exact internal correlation/session, transition, service/environment, bounded-window, completed-artifact constraint; those internal hashes are never exposed.

Authorization failure: `401 { "error": "invalid_member_token" }` or `401 { "error": "invalid_session" }`.
Out-of-scope or missing project/opportunity/bundle: `404`.
Analytics disabled: `403 { "error": "analytics_disabled" }`.
Quota exhausted: `429 { "error": "analytics_quota_exceeded", "retry_after_ms": <ms> }` with `Retry-After`, or `200 { "status": "failed", "reason": "analytics_quota_exceeded" }` for artifact fetches whose generation cannot proceed.

### 1.3 Services

Logical service metadata is additive to the existing environment-instance list:

| API                                                     | CLI                                                               | Ordinary MCP                |
| ------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------- |
| `GET /v1/projects/:id/service-definitions`              | `services list --project-id <id> [--limit 1-200] [--cursor <id>]` | `list_service_definitions`  |
| `GET /v1/projects/:id/service-definitions/:serviceId`   | `services get <definition-id> --project-id <id>`                  | `get_service_definition`    |
| `POST /v1/projects/:id/service-definitions`             | `services create --name <name> --project-id <id>`                 | `create_service_definition` |
| `PATCH /v1/projects/:id/service-definitions/:serviceId` | `services update <definition-id> --project-id <id>`               | `update_service_definition` |

Mutations require current project owner/admin access; reads require current
project access. Shared-access suspension, ordinary session CSRF, member auth and
management rate limits apply. Metadata uses `name`, nullable `description`,
nullable credential-free HTTPS `repository_url`, and nullable bounded POSIX
`repository_root` relative to that repository. Reject empty/dot/parent/absolute/
backslash/control-character path segments. Clearing overrides restores the
project's primary repository. This metadata never clones a repository or changes
GitHub installation permissions. Existing GitHub automation qualification remains
part of the consolidation contract.

List returns `{services,next_cursor}` in stable definition-ID order; default 100,
maximum 200, and callers must follow the returned cursor. Other operations return
`{service}`. Records contain `service_definition_id`, `project_id`,
`origin_project_id`, `name`, retained `input_name`, nullable metadata, effective
`repository: {url,root,source}` or null, sorted `environments`, and timestamps.
Existing `service_id` keeps its meaning. Rename preserves the old input name and
instance identity; names conflicting with another definition's retained input
name return `409 service_name_conflict`. Existing SDK naming remains supported.

CLI accepts `--auth-file` and `--json`. Metadata writes accept `--description`,
`--repository-url` and `--repository-root`; update also accepts `--name`,
`--clear-description` and `--clear-repository`. Clear flags conflict with supplied
values. The existing `services --project-id <id>` command remains the instance
list. Ordinary MCP takes `projectId`, `serviceDefinitionId` where applicable,
`service` for creation and `update` for changes using the shared snake-case
metadata shape. Read tools advertise read-only; mutations are optional in
OpenClaw. Frozen hosted/restricted catalogs do not gain these tools.

| Method | Path           | Auth                            | Description                 |
| ------ | -------------- | ------------------------------- | --------------------------- |
| GET    | `/v1/services` | Browser Session or Access token | List services for a project |

**Query params (services):** `project_id` (required), `limit` (optional, 1-100, default 100), `offset` (optional, 0-100000, default 0). Services are ordered by displayed name, environment and stable instance ID. For a complete inventory, advance `offset` by `limit` until a page contains fewer than `limit` rows. An exact multiple needs a final empty page. Pages reflect current data rather than a cross-request snapshot. The CLI exposes `services --offset` and ordinary MCP exposes `list_services.offset`; hosted MCP retains its existing opaque `next_cursor` contract. Dashboard scope controls load all pages and fail explicitly at the inventory bound.

Current API implementation scope (Phase 7 kickoff slice):

- `GET /v1/services` requires `project_id` and returns `200 { services: ServiceRetrievalRecord[] }`
- `ServiceRetrievalRecord` fields: `service_id`, `project_id`, `name`, `runtime`, `framework`, `environment`
- Authorization failure: `401 { "error": "invalid_member_token" }`
- Out-of-scope or missing project: `404 { "error": "project_not_found" }`
- Invalid query: `400 { "error": "invalid_query" }`
- Preserved shared access paused by the owner's current tier: `403 { "error": "shared_access_suspended" }`

### 1.3a Project Members

| Method | Path                                          | Auth                                                                        | Description                                                          |
| ------ | --------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| GET    | `/v1/projects/{id}/members`                   | Browser Session or Access token (any authorized project member)             | List project members including the owner and collaborators           |
| GET    | `/v1/projects/{id}/members/{userId}/avatar`   | Browser Session or Access token                                             | Return a cached project member avatar for authorized project viewers |
| GET    | `/v1/projects/{id}/invites`                   | Browser Session or Access token (owner/admin only)                          | List pending, non-expired project invites                            |
| POST   | `/v1/projects/{id}/invite`                    | Browser Session or Access token (owner/admin only)                          | Create a pending project collaborator invite                         |
| POST   | `/v1/projects/{id}/invites/{inviteId}/resend` | Browser Session or Access token (verified owner/admin with write authority) | Replace the pending invitation link and resend                       |
| DELETE | `/v1/projects/{id}/invites/{inviteId}`        | Browser Session or Access token (owner/admin only)                          | Cancel a pending project invite                                      |
| PATCH  | `/v1/projects/{id}/members/{userId}`          | Browser Session or Access token (owner/admin only)                          | Update a collaborator role between `admin` and `member`              |
| DELETE | `/v1/projects/{id}/members/{userId}`          | Browser Session or Access token (owner/admin only)                          | Remove a collaborator from the project                               |
| DELETE | `/v1/projects/{id}/membership`                | Browser Session or Access token (collaborator only)                         | Leave a shared project as the authenticated collaborator             |

Resend returns `200 { invite }` when the email provider accepts the message. The committed rotation keeps the original invitation and grant, replaces the token hash and gives the recipient another seven days. A closed or expired invitation returns `404 invite_not_found`. Requests within 60 seconds of creation or rotation return `429 project_invite_resend_cooldown` and `Retry-After`. A known missing mailer returns `503 project_invite_email_unavailable` before rotation. A rejected or unconfirmed provider response returns `503` with the saved invitation and cooldown. The previous link has already expired in those two cases.

**Member list response shape:**

```json
{
  "members": [
    {
      "user_id": "uuid",
      "email": "owner@example.com",
      "role": "owner",
      "membership_type": "owner",
      "avatar_url": null,
      "created_at": "ISO8601"
    }
  ]
}
```

**Create invite request:**

```json
{
  "email": "new@example.com",
  "role": "member"
}
```

**Invite response shape:**

```json
{
  "invite": {
    "invite_id": "uuid",
    "project_id": "uuid",
    "email": "new@example.com",
    "role": "member",
    "invited_by": "uuid",
    "accepted_at": null,
    "expires_at": "ISO8601",
    "created_at": "ISO8601"
  }
}
```

Invite creation also sends a transactional invite email containing a one-time acceptance link when invite email delivery is configured.

**Pending invite list response shape:**

```json
{
  "invites": [
    {
      "invite_id": "uuid",
      "project_id": "uuid",
      "email": "pending@example.com",
      "role": "member",
      "invited_by": "uuid",
      "accepted_at": null,
      "expires_at": "ISO8601",
      "created_at": "ISO8601"
    }
  ]
}
```

**Member removal response shape:**

```json
{
  "member": {
    "user_id": "uuid",
    "email": "member@example.com",
    "role": "member",
    "membership_type": "collaborator",
    "avatar_url": null,
    "created_at": "ISO8601"
  }
}
```

**Update member role request:**

```json
{
  "role": "admin"
}
```

**Update member role response shape:**

```json
{
  "member": {
    "user_id": "uuid",
    "email": "member@example.com",
    "role": "admin",
    "membership_type": "collaborator",
    "avatar_url": null,
    "created_at": "ISO8601"
  }
}
```

- Authorization failure: `401 { "error": "invalid_member_token" }`
- Forbidden for non-admin callers: `403 { "error": "forbidden" }`
- Preserved shared access paused by the project owner's current tier: `403 { "error": "shared_access_suspended" }`
- Unverified browser-session owner/admin callers cannot create or cancel invites: `403 { "error": "email_verification_required" }`
- Team-tier capability on the project owner's plan is required for invites: `403 { "error": "upgrade_required" }`
- Missing member-management dependency/surface: `404 { "error": "member_management_not_available" }`
- Invalid invite payload: `400 { "error": "invalid_payload" }`
- Invalid invite params: `400 { "error": "invalid_invite_id" }`
- Invalid member params: `400 { "error": "invalid_member_id" }`
- Existing project member email: `409 { "error": "member_already_exists" }`
- Existing pending invite email: `409 { "error": "invite_already_exists" }`
- Missing pending invite: `404 { "error": "invite_not_found" }`
- Missing project member: `404 { "error": "member_not_found" }`
- Missing project member avatar: `404 { "error": "avatar_not_found" }`
- Demoting the last remaining owner is not allowed on this surface: `409 { "error": "owner_role_change_not_allowed" }`
- Removing an owner is not allowed on this surface: `409 { "error": "owner_removal_not_allowed" }`

### 1.3b Project Management

| Method | Path                | Auth                                         | Description                                                              |
| ------ | ------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| GET    | `/v1/projects`      | Browser Session or Access token              | List projects visible to the caller, including owned and shared projects |
| POST   | `/v1/projects`      | Browser Session or Access token (owner only) | Create new project in caller organization                                |
| PATCH  | `/v1/projects/{id}` | Browser Session or Access token (owner only) | Update project name, slug, default environment, or optional color tag    |
| DELETE | `/v1/projects/{id}` | Browser Session or Access token (owner only) | Delete project and its project-scoped resources                          |

**List projects query:**

- `limit` default `20`, min `1`, max `100`

When a collaborator keeps saved access to a shared project but the owner's current tier no longer allows sharing, `GET /v1/projects` still returns that project with `shared_access_suspended: true` so the UI can show a paused state instead of dropping the project from view. Project-scoped mutations for that collaborator return `403 { "error": "shared_access_suspended" }` until the owner upgrades again.

**Create project request:**

```json
{
  "name": "Main App",
  "slug": "main-app",
  "environment_default": "production",
  "color_tag": "blue"
}
```

`color_tag` is optional. Accepted values are `red`, `orange`, `amber`, `yellow`, `lime`, `green`, `emerald`, `teal`, `cyan`, `sky`, `blue`, `indigo`, `violet`, `purple`, `fuchsia`, `pink`, `rose`, and `slate`.

**Project response shape:**

```json
{
  "project": {
    "project_id": "uuid",
    "organization_id": "uuid",
    "name": "Main App",
    "slug": "main-app",
    "environment_default": "production",
    "color_tag": "blue",
    "organization_plan": "free",
    "relationship": "owned",
    "effective_role": "owner",
    "sharing_state": "private",
    "owner_email": "owner@example.com",
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

**Update project request:**

```json
{
  "name": "Main App",
  "slug": "main-app",
  "environment_default": "production",
  "color_tag": null
}
```

All update fields are optional, but at least one field must be present. Set `color_tag` to `null` to clear a previously assigned tag.

`organization_plan` is the owning organization's active billing tier projected onto project-shaped responses for capability decisions. It is not a project-specific subscription. `sharing_state` exists in addition to `relationship` so owners can tell when one of their own projects has already been shared with collaborators.

Project `metrics.attention_incidents_today` counts incidents first opened today or regressed today. `metrics.opened_incidents_today` remains first-opened-only for compatibility. `metrics.open_improvements` counts visible open and expired-snoozed improvement opportunities matching the workspace improvements inventory.

- Authorization failure: `401 { "error": "invalid_member_token" }`
- Forbidden for non-owner callers: `403 { "error": "forbidden" }`
- Missing project management dependency/surface: `404 { "error": "projects_not_available" }`
- Invalid list query: `400 { "error": "invalid_query" }`
- Invalid create payload: `400 { "error": "invalid_payload" }`
- Invalid update payload or path params: `400 { "error": "invalid_payload" }` or `400 { "error": "invalid_project_id" }`
- Duplicate slug within organization: `409 { "error": "project_slug_taken" }`

### 1.3c Billing

| Method | Path                                       | Auth                                         | Description                                                                                                                  |
| ------ | ------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/v1/billing`                              | Browser Session or Access token (owner only) | Return billing summary, plan state, and allowance usage for the current organization                                         |
| POST   | `/v1/billing/trial/start`                  | Browser Session or Access token (owner only) | Start an eligible 14-day no-card Solo, Team or Business trial for the current organization                                   |
| POST   | `/v1/billing/trial/plan`                   | Browser Session or Access token (owner only) | Switch tiers (`solo`, `team`, `business`) during an active 14-day trial without resetting the deadline                       |
| POST   | `/v1/billing/upgrade/preview`              | Verified Browser Session (owner only)        | Return a signed upgrade quote or existing hosted payment recovery URL                                                        |
| POST   | `/v1/billing/checkout`                     | Browser Session (owner only)                 | Create a hosted purchase URL or same-subscription paid-upgrade invoice URL                                                   |
| POST   | `/v1/billing/checkout/confirm`             | Browser Session (owner only)                 | Verify a returned Stripe Checkout Session and sync the organization billing snapshot from Stripe                             |
| POST   | `/v1/billing/portal`                       | Browser Session (owner only)                 | Create a Stripe-hosted customer-portal session URL for an active paid plan                                                   |
| POST   | `/v1/billing/capacity/increase`            | Browser Session or Access token (owner only) | Immediately increase additional allowance-capacity units via Stripe subscription update with proration                       |
| POST   | `/v1/billing/capacity/scheduled-reduction` | Browser Session or Access token (owner only) | Schedule an allowance-capacity reduction to take effect at the next billing-period boundary via Stripe subscription schedule |
| DELETE | `/v1/billing/capacity/scheduled-reduction` | Browser Session or Access token (owner only) | Cancel a pending scheduled allowance-capacity reduction, releasing the Stripe subscription schedule                          |

Billing summary, no-card trial start, and allowance-capacity management routes accept both browser session and owner-scoped access tokens. Checkout, checkout confirmation, and portal routes are browser-session-only interactive surfaces. Stripe checkout sessions are created dynamically with `client_reference_id` = `organization_id`; the success URL includes Stripe's `{CHECKOUT_SESSION_ID}` placeholder so the web app can ask the API to verify the returned Checkout Session and sync the account immediately.

`GET /v1/billing` returns `Cache-Control: no-store`. The web Billing page displays the exact `usage_window.ends_at` boundary in the browser's local timezone together with UTC, refreshes just after that boundary, and refreshes again when the page becomes visible or focused. A late background billing response must not replace a newer checkout, trial, or capacity result.

For paid internally managed accounts (`stripe_customer_id = null`), the same capacity routes remain available. In that mode, increases and reductions both apply immediately to the stored purchased-capacity quantity and `pending_reduction` remains `null`.

Checkout safety candidate (local, not released): successful `200 {url}` is unchanged. Free/trial purchases reuse an organization-reserved open Checkout; paid Solo-to-Team changes update the same subscription, preserve purchased extra capacity and return the same hosted proration invoice for payment/authentication or the existing billing-success route after application. `409 checkout_in_progress` retains conflicting/completed/uncertain work; `409 checkout_not_allowed` rejects unsafe subscription/account states. Provider/persistence failures return `503 billing_service_error`. Dedicated admission limits return `429 rate_limited` with `Retry-After`. Capacity routes retain their API/CLI/MCP surface and add `409 billing_change_in_progress` while a shared durable subscription operation is pending. Fixed request/step keys survive retries; ambiguous subscription operations stop replay before provider key expiry, without age-based replacement. Resubscription requires provider-confirmed expiry or the exact completed session's terminal subscription; delayed cancellation cannot erase a newer reservation. Browser-session/owner/CSRF boundaries remain enforced. See `billing.md` (archived in `debugbundle-cloud`) sections 4.2a/4.2b.

**Billing summary response shape:**

```json
{
  "billing": {
    "plan": "solo",
    "billing_state": "trialing",
    "stripe_customer_id": null,
    "active_projects": 1,
    "capacity_units": {
      "total": 3,
      "included": 3,
      "additional_purchased": 0,
      "pending_reduction": null
    },
    "usage_window": {
      "starts_at": "2026-03-01T00:00:00.000Z",
      "ends_at": "2026-04-01T00:00:00.000Z"
    },
    "allowances": {
      "monthly_bundle_requests": {
        "used": 180,
        "limit": 3000
      },
      "monthly_raw_ingested_events": {
        "used": 800,
        "limit": 30000
      },
      "retained_bundle_cap": {
        "used": 40,
        "limit": 1200
      },
      "monthly_remote_activations": {
        "used": 3,
        "limit": 150
      },
      "monthly_alert_deliveries": {
        "used": 10,
        "limit": 900
      },
      "monthly_webhook_deliveries": {
        "used": 20,
        "limit": 3000
      }
    },
    "trial": {
      "available": false,
      "active": true,
      "plan": "solo",
      "started_at": "2026-03-01T00:00:00.000Z",
      "ends_at": "2026-03-15T00:00:00.000Z",
      "used_at": "2026-03-01T00:00:00.000Z",
      "converted_at": null,
      "expired_at": null,
      "days_remaining": 14
    }
  }
}
```

`active_projects` is the current count of active projects. Project creation is not gated by `capacity_units.total`.

`billing_state` reflects the organization's current billing lifecycle state. It is `null` for baseline Free organizations with no paid or trial lifecycle state yet.

`capacity_units.additional_purchased` is the persisted count of purchased extra capacity units for the organization. Billing allowance capacity is computed from `included + additional_purchased`, not inferred from the current number of projects.

`capacity_units.pending_reduction` is `null` when no scheduled reduction exists. When a reduction is scheduled:

```json
{
  "pending_reduction": {
    "additional_purchased": 1,
    "total": 4,
    "effective_at": "2026-04-01T00:00:00.000Z"
  }
}
```

`trial` is always present. It records whether the organization is currently eligible for a no-card trial, whether a trial is active, the selected trial plan when one was used, lifecycle timestamps (`started_at`, `used_at`, `converted_at`, `expired_at`), and `days_remaining` during an active trial.

**Trial start request:**

```json
{
  "target_plan": "team"
}
```

`target_plan` must be `solo`, `team` or `business`. The route starts a 14-day no-card trial only when the organization is still eligible. Response is the updated billing summary.

**Trial plan switch request (`POST /v1/billing/trial/plan`):**

```json
{
  "target_plan": "business"
}
```

Switches an active 14-day no-card trial between `solo`, `team`, and `business` without resetting `trial.ends_at` or `trial.used_at`. Switching to a lower tier runs downgrade cleanup for higher-tier features. Returns the updated billing summary (`409 trial_not_active` if no trial is active).

**Checkout request:**

```json
{
  "target_plan": "team"
}
```

**Checkout / portal response shape:**

```json
{
  "url": "https://checkout.stripe.com/..."
}
```

**Checkout confirmation request:**

```json
{
  "session_id": "cs_test_123"
}
```

Checkout confirmation returns the standard billing summary response after the API retrieves and verifies the Stripe Checkout Session and subscription. The route must only apply the session when its `client_reference_id` or `metadata.organization_id` matches the authenticated browser session organization.

**Capacity increase request:**

```json
{
  "target_additional_capacity_units": 3
}
```

`target_additional_capacity_units` must be greater than the current `additional_purchased` count and no greater than 99. The Stripe subscription item quantity is updated immediately with proration. A pending scheduled reduction must be cancelled before increasing capacity. Response is the updated billing summary.

**Capacity reduction schedule request:**

```json
{
  "target_additional_capacity_units": 1
}
```

`target_additional_capacity_units` must be less than the current `additional_purchased` count and no greater than 99 (0 to remove all extra capacity units). For Stripe-managed paid accounts, a Stripe subscription schedule is created (or updated) with two phases: current phase maintains current capacity until billing period end, next phase applies the reduced quantity. Response is the updated billing summary with `pending_reduction` populated. For internally managed paid accounts, the reduction is applied immediately and `pending_reduction` stays `null`.

**Cancel capacity reduction:** No request body. Releases the Stripe subscription schedule and keeps the current capacity quantity. Response is the updated billing summary with `pending_reduction: null`.

- Missing or invalid session/token: `401 { "error": "invalid_session" }` or `401 { "error": "invalid_member_token" }`
- Forbidden for non-owner callers: `403 { "error": "forbidden" }`
- Missing billing dependency/surface: `404 { "error": "billing_not_available" }`
- Missing billing record for organization: `404 { "error": "billing_not_found" }`
- Invalid checkout payload: `400 { "error": "invalid_payload" }`
- Trial already used, active, or otherwise unavailable: `409 { "error": "trial_unavailable" }`
- Invalid upgrade target for current plan: `409 { "error": "invalid_plan_change" }`
- Checkout confirmation could not find or use the returned session: `404 { "error": "checkout_session_not_found" }` or `409 { "error": "checkout_not_complete" }`
- Portal requested for free plan: `409 { "error": "no_active_subscription" }`
- Stripe not configured or temporarily unavailable: `503 { "error": "billing_not_configured" }` or `503 { "error": "billing_service_error" }`
- Capacity-management error (free plan, invalid target, pending reduction conflict, or active trial conversion required): `409` with descriptive error code such as `trial_conversion_required`

### 1.3d Token Management

| Method | Path                                        | Auth                                                        | Description                                        |
| ------ | ------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------- |
| GET    | `/v1/projects/{id}/tokens`                  | Browser Session or Access token                             | List project tokens visible through project access |
| POST   | `/v1/projects/{id}/tokens`                  | Browser Session or Access token, owner/admin project access | Create new project token (plaintext shown once)    |
| POST   | `/v1/projects/{id}/tokens/{tokenId}/revoke` | Browser Session or Access token, owner/admin project access | Revoke project token                               |
| GET    | `/v1/member/tokens`                         | Browser Session or Access token                             | List access tokens for caller identity             |
| POST   | `/v1/member/tokens`                         | Browser Session or Access token                             | Create new access token (plaintext shown once)     |
| POST   | `/v1/member/tokens/{tokenId}/revoke`        | Browser Session or Access token                             | Revoke access token                                |

**Create token request:**

```json
{
  "label": "ci",
  "allowed_origins": ["https://app.example.com"]
}
```

`allowed_origins` is optional and applies only to project tokens. It can be set through the dashboard's **Allowed browser origins** field or through CLI/API/MCP automation. The dashboard accepts one origin per line or comma-separated. When present, `POST /v1/events` and `GET /v1/sdk/config` require an `Origin` header matching one of the normalized origins; requests without `Origin` are rejected. This is intended for direct/static browser ingestion abuse reduction and should not be used for server SDK or relay-forwarding tokens. It is not a replacement for the same-origin browser relay because non-browser clients can still spoof `Origin`.

**Create token response:**

```json
{
  "token": {
    "token_id": "uuid",
    "label": "ci",
    "allowed_origins": ["https://app.example.com"],
    "created_at": "ISO8601",
    "last_used_at": null,
    "revoked_at": null,
    "expires_at": null,
    "plaintext": "dbundle_proj_... | dbundle_mem_..."
  }
}
```

**List tokens response:**

```json
{
  "tokens": [
    {
      "token_id": "uuid",
      "label": "ci",
      "created_at": "ISO8601",
      "last_used_at": null,
      "revoked_at": null,
      "expires_at": null
    }
  ]
}
```

### Notification preferences

| Scope   | Read                                             | Update                                             | Pause / Resume                                                   |
| ------- | ------------------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------- |
| Account | `GET /v1/account/notification-preferences`       | `PATCH /v1/account/notification-preferences`       | `POST /v1/account/notification-preferences/{pause,resume}`       |
| Project | `GET /v1/projects/{id}/notification-preferences` | `PATCH /v1/projects/{id}/notification-preferences` | `POST /v1/projects/{id}/notification-preferences/{pause,resume}` |

All operations accept `?audience=personal|shared` (default personal). They require browser session or member authentication, management rate limits and session CSRF for mutations. Personal scope addresses the authenticated user, never an arbitrary recipient. Shared account writes require the account owner; shared project writes require project owner/admin. Project reads require access. Responses contain `audience`, `project_id`, `can_manage`, `settings`, inherited `account`, and per-channel `effective` mode/reason/pause end/schedule. Personal project responses also include non-secret `shared` constraints so displayed effective policy matches delivery.

PATCH accepts partial `channels` (`email`: immediate/daily/off; slack/discord/webhook: immediate/off; projects also allow inherit) and optional `daily: {time: "09:00", timezone: "Europe/Ljubljana"}`. Project `daily: null` inherits the account schedule; account null resets the UTC default. Personal scope permits only email. Pause accepts `{channels: ["email", "slack"], until: "2026-12-01T09:00:00.000Z", allow_health_checks: false}`; null `until` means until resumed, and finite times must be future. Resume accepts `{channels: ["email"]}`. Account pauses always win. Off/pause apply to optional weekly reports; mandatory system mail and lifecycle automation are excluded. Defaults preserve existing immediate delivery.

CLI: `debugbundle notifications get|set|pause|resume`, common flags `--audience personal|shared`, `--project-id <uuid>`, `--auth-file <path>`, `--json`. Set accepts `--email immediate|daily|off|inherit`, corresponding immediate/off/inherit channel flags, `--time HH:mm --timezone IANA`, or project `--inherit-schedule true`. Pause accepts `--channels all|email,slack,discord,webhook` plus `--for 24h|7d|forever` or `--until <UTC ISO8601>`, and optional `--allow-health-checks true|false`. Resume accepts `--channels`.

Ordinary MCP: `get_notification_preferences`, `update_notification_preferences`, `pause_notifications`, `resume_notifications`. Common input: `bearerToken`, optional `audience` and `projectId`; mutation payloads are respectively `update`, `pause`, `resume` with the same API schemas. Local-auth mode supplies the token through its existing mechanism. Hosted OpenAI and restricted-agent tool profiles do not gain these management operations. OpenClaw keeps new capabilities optional with its existing approval behavior.

See `spec/notification-preferences.md` for inheritance, daily scheduling, suppression and delivery guarantees.
Project notification writes return the standard `409` configuration conflict
when consolidation or a concurrent settings update prevents the save.

### 1.4 Alerts

| Method | Path                           | Auth                            | Description                                          |
| ------ | ------------------------------ | ------------------------------- | ---------------------------------------------------- |
| POST   | `/v1/alerts`                   | Browser Session or Access token | Create alert rule                                    |
| GET    | `/v1/alerts`                   | Browser Session or Access token | List alert rules                                     |
| PATCH  | `/v1/alerts/{id}`              | Browser Session or Access token | Update alert rule                                    |
| DELETE | `/v1/alerts/{id}`              | Browser Session or Access token | Delete alert rule                                    |
| GET    | `/v1/alert-groups`             | Browser Session or Access token | List direct alert deliveries and email digest groups |
| GET    | `/v1/alert-groups/{kind}/{id}` | Browser Session or Access token | Inspect a group's incident members                   |

**Query params (list alerts):** `project_id` (required UUID), `limit` (optional, integer 1-100, default 20), `include_scope` (optional `true`/`false`, default `false`).

**Opt-in rule scope:** `include_scope=true` adds nullable `scope` to each returned
rule. Default list responses and create/update bodies keep their existing shapes
for installed strict clients. The descriptor contains the saved `origin_project_ids`,
`covers_current_project`, up to 100 allowed logical `services` (definition ID and
current-view name), their full `service_count`, and a nullable `service_filter`
(instance ID, definition ID, current-view name and environment). The allowed
origin set is distinct from the selected service filter. Only an unfiltered rule
covering the current view means all services. Missing/null scope means unavailable;
a retained view cannot expose another origin through this descriptor.

CLI `alert list --include-scope true --json`, typed-client `includeScope` and
ordinary MCP `list_alerts.includeScope` request this same read projection. New
clients may retry once without the option when a strict predecessor returns
`400 invalid_query`; they never infer scope from the legacy response and never
retry an access denial. Reads never widen scope. Mutation success is independent
of a subsequent dashboard scope refresh; existing `project_scope` remains the
separate explicit API/CLI/MCP widening option.

**Alert group inspection:** Both routes require `project_id` (UUID) and accept `limit` (1–100, default 50) plus an opaque `cursor` returned as `next_cursor`. The detail path `kind` is `direct` or `email_digest`; `id` is a UUID from the list response. The list returns `{ groups, next_cursor }`; detail returns `{ group, members, next_cursor }`. Group fields are `group_id`, `kind`, `project_id`, nullable `alert_id` and `root_incident_id`, `channel`, `status`, `member_count`, `created_at`, and nullable `delivered_at`. Member fields are `incident_id`, `condition_type`, and `created_at`. The endpoints exclude recipient addresses, webhook URLs, stored payloads, raw log text, and provider errors. The main merged view includes groups from its authorized origins. A retained view
keeps its original read scope. The response `project_id` identifies the delivery
origin, which also bounds member IDs. A direct group's `alert_id` is null when
its rule belongs to an origin outside the requested view. An absent or
out-of-scope group returns `404 group_not_found`; an invalid cursor returns `400 invalid_cursor`. Direct deliveries created before the membership migration show their root incident as a legacy single-member fallback. Member pages are ordered by creation time and UUID; each next cursor advances after the last returned row.

When the API base URL is configured, direct Discord notifications link to the authenticated direct-group inspection route; Discord alerts use formatted condition labels when `condition_type` is supplied, render optional verified `Observed on` context when present, and send `allowed_mentions: { parse: [] }` so hostile titles cannot ping mentions. Immediate alert emails also render the bounded, HTML-escaped incident summary and optional verified `Observed on` context when present (omitted cleanly when absent; grouped digests omit `Observed on` when merged occurrences disagree). Custom alert-webhook payloads opted into version 1 add `alert_group_id`, optional `occurrence_context`, and, when the API base URL is configured, `alert_group_url`; these fields are included in the exact signed body. Legacy custom alert-webhook payloads retain their prior field set (omitting `occurrence_context`) for strict recipients, while receiving a signature header. Group inspection reflects later accepted members even though the first provider message was already sent.

Slack incident alerts show the incident title from the alert summary in the top-level notification text and the first visible message block. Titles are displayed on one line and capped at 180 characters for historical incidents; alerts without a summary retain the generic heading. Slack retains the incident and bundle links when their base URLs are configured, but does not include the alert-group inspection link in its notification text or visible blocks. Group inspection remains available through API, CLI, and MCP.

Visible Slack metadata retains the field order Alert, optional Project, Severity, Service, Environment, optional Observed on (verified structured occurrence context when available), Incident ID, and Detected at. Each consecutive pair uses a separate native section block with bold labels above values, allowing Slack's normal spacing between rows. A final unpaired field occupies its own section; unavailable project names and unavailable occurrence context are omitted before pairing. The top-level fallback text retains all metadata (with mrkdwn escaping) for notifications and accessibility.

**Create alert request:**

```json
{
  "project_id": "uuid",
  "service_id": "uuid",
  "channel": "email",
  "condition_type": "severity_threshold",
  "severity_min": "high",
  "severity_lifecycle_scope": "both",
  "cooldown_seconds": 604800,
  "config": {
    "to": "oncall@example.com"
  },
  "is_enabled": true
}
```

`service_id`, `severity_min`, and `severity_lifecycle_scope` are optional on create, and `is_enabled` defaults to `true`.
`severity_lifecycle_scope` applies only to `condition_type: "severity_threshold"` and may be `new_incident`, `incident_regressed`, or `both`; omitted severity-threshold rules default to `both`, while non-threshold rules return `null`.
`cooldown_seconds` is optional, defaults to `0`, and may be set between `0` and `604800` seconds (7 days).

Preview a concrete notification scope with
`GET /v1/projects/{id}/alert-coverage?service=api&environment=production&severity=critical`.
Use `availability=true` for health-check notification policy. An empty service
value selects the implicit availability service only in that mode. The response
maps each channel to `configured`, `paused`, `off`, `unknown` or `unconfigured`
independently for `new_incident` and `incident_regressed` and indicates whether the
bounded rule read was complete. The response contains no destination or secret
values. A configured channel is eligibility evidence. Provider receipt is a
distinct observation. Use `debugbundle alert coverage` or ordinary MCP
`get_alert_coverage` for the same read.

Use `include_environments=true` on `GET /v1/alerts` to read each rule’s environment filter.
Create and update accept an `environments` array and return the saved list when supplied.
Names match exactly after trimming, with up to 25 selections of up to 120 characters each.
An explicit `[]` clears the filter. On update omission preserves the saved value.
The filter applies together with any service restriction. The CLI uses
`--include-environments true` and `--environments-json '["production"]'`.
Ordinary MCP accepts `includeEnvironments` and `environments` respectively.
Predecessor API schemas reject the new write field before mutation.

Email `config` also accepts `aggregation_window_seconds` (integer 1–300, default 10). Eligible incidents to the same project/recipient join the first pending digest without extending its deadline. Slack, Discord and alert-webhook configs accept `cooldown_scope: "incident" | "project"` (default `incident`). Project scope applies the rule's cooldown across distinct incidents, separately per environment and severity, so escalation remains eligible. Distinct alert rules and signed lifecycle webhook subscriptions remain independent. Browser resource burst suppression uses a separate fixed ten-second capture-time bucket key; delayed worker processing cannot reopen the same bucket, and this does not replace per-resource cooldown identity. All custom alert-webhook deliveries are signed. To receive the secret at creation and opt into group-reference payloads, include `signing: "hmac_sha256_v1"` alongside `channel: "webhook"` in the create request. Updated CLI/MCP clients add this opt-in automatically and must be released after the API accepts it. The response returns the per-rule `alert.signing_secret` once, and the worker signs the exact transmitted JSON with HMAC-SHA256 in `X-DebugBundle-Signature: sha256=<hex>`. Store the secret in the receiver; later list and ordinary update responses omit it. Older strict clients omit `signing`, so their create response and JSON body remain compatible. New legacy-shaped rules receive a private key at creation; historical rules receive one atomically before delivery. Concurrent evaluators share the persisted winner key. Explicit rotation lets the owner configure receiver verification. Missing keys fail delivery closed. Rotate an existing rule using `PATCH /v1/alerts/{id}?project_id=...` with `{"channel":"webhook","rotate_signing_secret":true}`; the response reveals the new secret once. CLI uses `debugbundle alert update <id> --project-id <id> --channel webhook --rotate-signing-secret true`; MCP uses the additive `rotate_alert_webhook_secret` tool. Rotation changes the active key immediately, so update the receiver before expecting it to verify later deliveries. No extra host service or global signing-key setting is required.
Large email digests retain all accepted matches in storage while the email renders at most 25 severity-prioritized distinct incidents, preserves each sampled incident's matched condition labels, and reports the full distinct-incident count. It links to the project incident list when the application base URL is configured. This affects email presentation only; it does not alter alert rule matching or lifecycle webhook delivery.

Examples: `{"to":"ops@example.com","aggregation_window_seconds":30}` and `{"target_url":"https://example.com/alerts","cooldown_scope":"project"}`. CLI passes these through `--config-json`; ordinary MCP passes them through `config` in `create_alert`/`update_alert`. No new SDK version is required for hosted enforcement. Lifecycle matcher management through distributed clients requires a CLI/MCP release built with the updated shared schemas; old installed clients remain compatible with their existing fields. Until that release, use the API for lifecycle-aware matchers: older management clients can omit unknown predicates and must not create or replace those matchers.

For `channel: "email"`, `config.to` is required and must be a single recipient email address. Create additional alert rules if multiple people should receive email notifications.
For `channel: "slack"`, prefer `config.slack_destination_id` when the workspace/channel was connected through the Slack OAuth flow. Direct `config.webhook_url` remains valid for callers that intentionally want a raw webhook configuration.

**Update alert request:**

```json
{
  "channel": "webhook",
  "service_id": null,
  "severity_min": null,
  "severity_lifecycle_scope": "incident_regressed",
  "cooldown_seconds": 3600,
  "config": {
    "target_url": "https://hooks.example.test/alerts"
  },
  "is_enabled": false
}
```

Update requests must include at least one field. `service_id`, `severity_min`, `severity_lifecycle_scope`, and `config` accept `null` to clear or reset the stored value.
`rotate_signing_secret: true` is accepted only with `channel: "webhook"`; it returns a one-time `alert.signing_secret` and preserves other rule fields. `signing_secret` is stored separately from readable alert config and never appears in list responses.
`cooldown_seconds` accepts `0` to disable suppression and positive values up to `604800` to suppress repeated notifications for the same notification key.
When updating channel-specific `config`, include the `channel` in the same request so validation can apply the correct config schema.

**Alert response:**

```json
{
  "alert": {
    "alert_id": "uuid",
    "project_id": "uuid",
    "created_by_user_id": "uuid",
    "service_id": null,
    "channel": "email",
    "condition_type": "severity_threshold",
    "severity_min": "high",
    "severity_lifecycle_scope": "both",
    "cooldown_seconds": 604800,
    "config": {
      "to": "oncall@example.com"
    },
    "is_enabled": true,
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

**List alerts response:**

```json
{
  "alerts": [
    {
      "alert_id": "uuid",
      "project_id": "uuid",
      "created_by_user_id": "uuid",
      "service_id": null,
      "channel": "slack",
      "condition_type": "error_spike",
      "severity_min": null,
      "severity_lifecycle_scope": null,
      "cooldown_seconds": 0,
      "config": {
        "slack_destination_id": "uuid"
      },
      "is_enabled": true,
      "created_at": "ISO8601",
      "updated_at": "ISO8601"
    }
  ]
}
```

Current alert CRUD behavior:

- `GET /v1/alerts` returns `200 { alerts: AlertRule[] }` for callers authorized on the target project.
- `POST /v1/alerts` returns `201 { alert: AlertRule }`.
- `PATCH /v1/alerts/{id}` returns `200 { alert: AlertRule }` for owner/admin or the rule creator.
- `DELETE /v1/alerts/{id}` returns `204` on success for owner/admin or the rule creator.
- Worker-side alert evaluation now enqueues internal `evaluate-alerts` jobs from real incident transitions for `new_incident`, `severity_threshold`, `incident_regressed`, `regression_after_deploy`, and `error_spike` conditions.
- Matching non-email alerts persist one internal `alert_deliveries` row per `alert_id + incident_id + dedupe_key` before delivery so duplicate worker replays stay idempotent. Email alerts aggregate into a 10-second per-project/per-recipient digest queue backed by `alert_email_digests` plus `alert_email_digest_items`, so bursts send one email while preserving per-incident dedupe.
- Each alert rule may additionally define a delivery cooldown window via `cooldown_seconds`. This suppresses repeated notifications for the same computed notification key without changing incident grouping. Default `0` preserves existing behavior.
- Severity-threshold rules use `severity_lifecycle_scope` to match new incidents, incident regressions, or both. The default is `both`; delivery dedupe keys retain the source-transition identity for regressions so retries of one transition remain idempotent while a later regression of the same incident can notify independently. The stable notification key remains separate and continues to enforce any configured cross-transition cooldown.
- Severity is inferred from signal confidence before alert filters run. Backend exceptions, non-opaque frontend exceptions, and immediate request-failure incident signals infer `high`; opaque browser-native `window_error` signals infer `low`; opaque browser-native `resource_error` signals infer `medium`; `error_suppressed` infers `medium`; other events infer `low`.
- Opaque browser `frontend_exception` alerts may reuse a broader notification key than the incident fingerprint so repeated low-information browser-native `window_error` signals can be suppressed across otherwise separate incidents.
- Delivery transport is implemented for `channel: "email"`, `channel: "slack"`, `channel: "discord"`, and `channel: "webhook"`. Email requires `config.to` as a single recipient address; Slack accepts either `config.slack_destination_id` (resolved to an encrypted stored webhook URL at delivery time) or `config.webhook_url`; Discord requires `config.webhook_url`; webhook requires `config.target_url`. Alert create/update returns `400 alert_target_blocked` for a private/reserved literal target, embedded credentials, a non-HTTP(S) scheme, or a port other than 80/443. The worker also rejects private/reserved DNS answers before connecting and does not follow redirects. Existing rules with now-blocked targets remain stored but fail delivery with a bounded `alert_target_blocked` or `alert_redirect_blocked` reason; update them to a direct public endpoint. All custom alert-webhook rules sign their payloads independently of the lifecycle-webhook subscription system. Legacy bodies retain their field set; explicit rotation reveals the new verification secret and enables group-reference fields.
- Authorization failure: `401 { "error": "invalid_member_token" }`
- Invalid list query: `400 { "error": "invalid_query" }`
- Invalid alert ID: `400 { "error": "invalid_alert_id" }`
- Invalid create/update body: `400 { "error": "invalid_payload" }`
- Slack channel unavailable on current plan: `403 { "error": "upgrade_required" }`
- Missing scoped project on list/create: `404 { "error": "project_not_found" }`
- Missing scoped connected Slack destination on create/update: `404 { "error": "slack_destination_not_found" }`
- Missing scoped alert on update/delete: `404 { "error": "alert_not_found" }`
- Existing alert owned by another collaborator when member tries to mutate it: `403 { "error": "forbidden" }`

### 1.4a Slack Connected Destinations

These routes back the Team-tier `Connect Slack` flow inside the project alerts modal and the agent-facing Slack destination management commands. The OAuth callback remains browser-only, while API, CLI, and MCP all support listing, testing, and deleting reusable Slack destinations plus creating browser handoff install URLs.

| Method | Path                                                        | Auth                                               | Description                                                          |
| ------ | ----------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| GET    | `/v1/slack/app/install-url`                                 | Browser Session or Access token (owner/admin only) | Return a Slack OAuth authorize URL for a project-scoped connect flow |
| GET    | `/v1/slack/app/callback`                                    | None                                               | Complete Slack OAuth and redirect back to the app                    |
| GET    | `/v1/projects/{id}/slack/destinations`                      | Browser Session or Access token                    | List reusable connected Slack channels for the project organization  |
| POST   | `/v1/projects/{id}/slack/destinations/{destinationId}/test` | Browser Session or Access token (owner/admin only) | Send a test message to a reusable connected Slack channel            |
| DELETE | `/v1/projects/{id}/slack/destinations/{destinationId}`      | Browser Session or Access token (owner/admin only) | Disconnect a reusable Slack destination                              |

**Install-url query params:** `project_id` (required UUID), `return_to` (optional app-relative path such as `/projects/<projectId>/alerts`)

**Install-url response:**

```json
{
  "install_url": "https://slack.com/oauth/v2/authorize?client_id=...&scope=incoming-webhook&redirect_uri=...&state=..."
}
```

**List connected Slack destinations response:**

```json
{
  "destinations": [
    {
      "slack_destination_id": "uuid",
      "organization_id": "uuid",
      "slack_team_id": "T123",
      "slack_team_name": "Acme Workspace",
      "slack_channel_id": "C123",
      "slack_channel_name": "#alerts",
      "installed_by_member_id": "uuid",
      "is_active": true,
      "created_at": "ISO8601",
      "updated_at": "ISO8601"
    }
  ]
}
```

`GET /v1/slack/app/callback` validates the signed install state, exchanges the Slack OAuth code, upserts the reusable destination, clears the transient cookie, and redirects back to the requested app path with `slack_connect=success|cancelled|error`. Unrecognized Slack query parameters are stripped before callback logic runs.

Current implementation behavior:

- `GET /v1/slack/app/install-url` requires owner/admin access, a Team-tier organization, and a scoped project.
- `GET /v1/projects/{id}/slack/destinations` requires member auth and keeps preserved destinations readable after downgrade so saved Slack setup remains visible while paused on Free.
- `POST /v1/projects/{id}/slack/destinations/{destinationId}/test` requires owner/admin access, decrypts the stored webhook URL, sends a Slack test message through the guarded public-target transport with a five-second deadline and no redirects, and returns `502` with a stable Slack-specific error code when delivery fails.
- `DELETE /v1/projects/{id}/slack/destinations/{destinationId}` requires owner/admin access, remains available as a cleanup action after downgrade, and returns `409 { "error": "slack_destination_in_use" }` while any alert rule or weekly report still references that destination.
- Slack webhook URLs are never returned by these routes.

### 1.5 Webhooks

| Method | Path                           | Auth                            | Description                            |
| ------ | ------------------------------ | ------------------------------- | -------------------------------------- |
| POST   | `/v1/webhooks`                 | Browser Session or Access token | Create webhook                         |
| GET    | `/v1/webhooks`                 | Browser Session or Access token | List webhooks                          |
| GET    | `/v1/webhooks/{id}`            | Browser Session or Access token | Get webhook details                    |
| PATCH  | `/v1/webhooks/{id}`            | Browser Session or Access token | Update webhook                         |
| DELETE | `/v1/webhooks/{id}`            | Browser Session or Access token | Delete webhook                         |
| POST   | `/v1/webhooks/{id}/test`       | Browser Session or Access token | Queue a signed synthetic test delivery |
| GET    | `/v1/webhooks/{id}/deliveries` | Browser Session or Access token | List delivery history                  |

**Deliveries query params:** `limit` (optional, integer 1-100, default 20)

**Test delivery request:**

```json
{
  "event_type": "verification.passed"
}
```

`event_type` is optional and defaults to `verification.passed`.

**Test delivery response:**

```json
{
  "delivery": {
    "delivery_id": "uuid",
    "event_type": "verification.passed"
  }
}
```

**Deliveries response:**

```json
{
  "deliveries": [
    {
      "delivery_id": "uuid",
      "event_type": "bundle.reopened",
      "status": "pending | retrying | delivered | failed",
      "attempt_count": 1,
      "next_attempt_at": "ISO8601 | null",
      "last_response_code": 200,
      "last_attempted_at": "ISO8601 | null",
      "last_error": "string | null"
    }
  ]
}
```

Lifecycle webhook delivery creation is paused when the shared `monthly_webhook_deliveries` allowance is exhausted. Existing incidents, bundles, webhook configuration, delivery history, and manual retry of already-created failed deliveries remain available. Synthetic test deliveries also consume this meter and return `429 { "error": "monthly_quota_exceeded" }` with `Retry-After` when the allowance is exhausted.

An admitted intent consumes one unit in the owning organisation's billing
window. Worker replays of an existing lifecycle intent and retries of its
delivery reuse that unit. Removing the webhook or its project preserves the
charge in the active window.

**Create webhook request:**

```json
{
  "project_id": "uuid",
  "url": "https://example.com/hook",
  "events": ["bundle.created", "improvement_bundle.created"],
  "filters": {
    "environment": ["production"],
    "severity_min": "high",
    "bundle_type": ["failure", "improvement"]
  },
  "is_enabled": true
}
```

**Create webhook response:**

```json
{
  "webhook": {
    "webhook_id": "uuid",
    "project_id": "uuid",
    "created_by_user_id": "uuid",
    "url": "https://example.com/hook",
    "events": ["bundle.created", "improvement_bundle.created"],
    "filters": {
      "environment": ["production"],
      "severity_min": "high",
      "bundle_type": ["failure", "improvement"],
      "verification": false
    },
    "is_enabled": true,
    "created_at": "ISO8601",
    "updated_at": "ISO8601",
    "signing_secret": "dbundle_whsec_..."
  }
}
```

`signing_secret` is returned on create only so the receiver can verify the `X-DebugBundle-Signature` HMAC payload. List, get, and update responses omit it.
Lifecycle webhook delivery validates public HTTP(S) targets on ports 80/443 at connection time, rejects redirects and private/reserved destinations, and keeps the existing per-event signed payload identity. An existing webhook pointed at a blocked target remains configured but fails delivery until its URL is changed to a direct public endpoint.

**List webhooks query params:** `project_id` (required), `limit` (optional, integer 1-100, default 20)

**List/get/update response shape:**

```json
{
  "webhook": {
    "webhook_id": "uuid",
    "project_id": "uuid",
    "created_by_user_id": "uuid",
    "url": "https://example.com/hook",
    "events": ["bundle.created"],
    "filters": {},
    "is_enabled": true,
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

**Lifecycle event payload** (`bundle.reopened`, `incident.spike_detected`):

```json
{
  "event_type": "bundle.reopened",
  "incident_id": "uuid",
  "project_id": "uuid",
  "occurred_at": "ISO8601",
  "service_name": "string",
  "environment": "string",
  "severity": "low | medium | high | critical",
  "regression_after_deploy": true,
  "deploy_version": "string | null",
  "deploy_commit_sha": "string | null",
  "deploy_branch": "string | null",
  "deploy_deployed_at": "ISO8601 | null",
  "minutes_since_deploy": "number | null"
}
```

Deploy correlation fields are populated when `regression_after_deploy` is `true` (regression within 24h of a deploy). When `false`, all deploy fields are `null`.

**Synthetic test payload** (`POST /v1/webhooks/{id}/test`):

```json
{
  "delivery_id": "uuid",
  "event": "verification.passed",
  "event_type": "verification.passed",
  "occurred_at": "ISO8601",
  "project_id": "uuid",
  "webhook_id": "uuid",
  "incident_id": "uuid",
  "test": true,
  "data": {
    "message": "Synthetic webhook test delivery"
  }
}
```

Current webhook delivery behavior for the Phase 10 base: worker delivery attempts retry with exponential backoff through the persisted delivery queue, delivery history exposes per-attempt state (`pending`, `retrying`, `delivered`, `failed`), and a webhook is automatically disabled by setting `is_enabled = false` after 50 consecutive final delivery failures.

Owner and admin may manage any webhook in the project. Plain members may create webhooks, but may update, test, retry, or delete only the webhooks they created themselves.

### 1.6 Weekly Report Channels

These endpoints configure the **Weekly project digest** shown in project settings.
The `weekly-report` route, CLI and MCP names are retained for compatibility; they
do not refer to the broader saved Reports feature.

| Method | Path                              | Auth                            | Description                  |
| ------ | --------------------------------- | ------------------------------- | ---------------------------- |
| POST   | `/v1/weekly-report-channels`      | Browser Session or Access token | Create weekly report channel |
| GET    | `/v1/weekly-report-channels`      | Browser Session or Access token | List weekly report channels  |
| PATCH  | `/v1/weekly-report-channels/{id}` | Browser Session or Access token | Update weekly report channel |
| DELETE | `/v1/weekly-report-channels/{id}` | Browser Session or Access token | Delete weekly report channel |

Project members with access may list weekly report channels. Only project owners and admins may create, update, or delete weekly report channels.

**Query params (list weekly report channels):** `project_id` (required UUID), `limit` (optional, integer 1-100, default 20)

**Create weekly report channel request:**

```json
{
  "project_id": "uuid",
  "channel": "email",
  "config": {
    "to": ["team@example.com"]
  },
  "schedule": {
    "day_of_week": "monday",
    "hour_of_day": 9,
    "timezone": "UTC"
  },
  "is_enabled": true
}
```

Slack channels accept either `config.webhook_url` or `config.slack_destination_id`. Team-tier callers should prefer `slack_destination_id` so weekly reports reuse the same encrypted connected Slack channel as alert rules.

**Update weekly report channel request:**

```json
{
  "schedule": {
    "day_of_week": "friday",
    "hour_of_day": 16,
    "timezone": "America/New_York"
  },
  "is_enabled": false
}
```

**Weekly report channel response:**

```json
{
  "channel": {
    "channel_id": "uuid",
    "project_id": "uuid",
    "channel": "slack",
    "config": {
      "slack_destination_id": "uuid"
    },
    "schedule": {
      "day_of_week": "friday",
      "hour_of_day": 16,
      "timezone": "America/New_York"
    },
    "is_enabled": false,
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

**List weekly report channels response:**

```json
{
  "channels": [
    {
      "channel_id": "uuid",
      "project_id": "uuid",
      "channel": "email",
      "config": {
        "to": ["team@example.com"]
      },
      "schedule": {
        "day_of_week": "monday",
        "hour_of_day": 9,
        "timezone": "UTC"
      },
      "is_enabled": true,
      "created_at": "ISO8601",
      "updated_at": "ISO8601"
    }
  ]
}
```

- Authorization failure: `401 { "error": "invalid_member_token" }`
- Invalid list query: `400 { "error": "invalid_query" }`
- Invalid channel id: `400 { "error": "invalid_weekly_report_channel_id" }`
- Invalid create/update body: `400 { "error": "invalid_payload" }`
- Slack connected-destination unavailable on current plan: `403 { "error": "upgrade_required" }`
- Slack connected-destination management missing in runtime config: `503 { "error": "slack_not_configured" }`
- Missing scoped project on list/create: `404 { "error": "project_not_found" }`
- Missing scoped connected Slack destination on create/update: `404 { "error": "slack_destination_not_found" }`
- Missing scoped channel on update/delete: `404 { "error": "weekly_report_channel_not_found" }`

### 1.7 Health

| Method | Path      | Auth | Description                                                                                                                                                       |
| ------ | --------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health` | None | System health                                                                                                                                                     |
| GET    | `/ready`  | None | Readiness probe; returns `200 { "status": "ready" }` when required runtime dependencies are available, otherwise `503 { "status": "not_ready", "reason": "..." }` |
| GET    | `/live`   | None | Liveness probe                                                                                                                                                    |

### 1.8 Probes (Remote Activation — Solo+ Only)

Always-on probes (ring buffer + error-flush) require no API endpoints — they are purely SDK-local. The endpoints below manage **remote activation** (Solo+ only). When a project downgrades to Free, saved remote probe activations remain readable through the management list route so owners can see what will resume after an upgrade. Activation still fails with `upgrade_required` while the lower tier is active, while deactivation remains available as a cleanup action.

| Method | Path                                  | Auth                                    | Description                                                                                                                                                                                                                                                               |
| ------ | ------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/v1/projects/{id}/probes/activate`   | Browser Session or Access token (Solo+) | Remotely activate probes matching a label pattern                                                                                                                                                                                                                         |
| GET    | `/v1/projects/{id}/probes`            | Browser Session or Access token         | List active remote probe activations; preserved activations remain readable while paused on Free                                                                                                                                                                          |
| POST   | `/v1/projects/{id}/probes/deactivate` | Browser Session or Access token         | Deactivate a remote probe activation; cleanup remains available after downgrade                                                                                                                                                                                           |
| GET    | `/v1/sdk/config`                      | Project Token                           | SDK config (remote probes and capture policy). Callers on any hosted tier may opt into bounded restrictive analytics settings with `X-DebugBundle-Analytics-Config: 1`; the response reflects eligible project settings without ever enabling locally disabled analytics. |

**Activate request:**

```json
{
  "label_pattern": "checkout.*",
  "service": "checkout-api",
  "environment": "production",
  "ttl_seconds": 300,
  "trigger_ttl_seconds": 86400
}
```

| Field                 | Required | Default                   | Constraint                                                         |
| --------------------- | -------- | ------------------------- | ------------------------------------------------------------------ |
| `label_pattern`       | Yes      | —                         | Dot-notation label or wildcard (`checkout.*`, `*`)                 |
| `service`             | No       | `*` (all)                 | Scope to specific service                                          |
| `environment`         | No       | `*` (all)                 | Scope to specific environment                                      |
| `ttl_seconds`         | Yes      | —                         | Passive activation TTL (max 3600s / 1 hour)                        |
| `trigger_ttl_seconds` | No       | `ttl_seconds`             | Trigger token TTL (max 86400s / 24 hours)                          |
| `sdk_project_id`      | No       | Preserved deployed issuer | Explicit freshly adopted SDK issuer in the same canonical closure  |
| `sdk_token_id`        | No       | Original issuer scope     | Active deployed token ID; selects its exact immutable snapshot     |
| `sdk_service`         | No       | Preserved input name      | Actual deployed service name, verified against the same definition |

**Activate response:**

```json
{
  "activation": {
    "activation_id": "uuid",
    "label_pattern": "checkout.*",
    "service": "checkout-api",
    "environment": "production",
    "expires_at": "ISO8601",
    "trigger_expires_at": "ISO8601"
  },
  "trigger_token": "dbundle_probe_...",
  "runtime_project_id": "SDK credential issuer UUID",
  "runtime_service": "deployed SDK service name"
}
```

The unreleased consolidation candidate defaults triggers to the original SDK
issuer/input identity. Optional `sdk_token_id` selects an active deployed token's
exact immutable snapshot and `sdk_service` its retained name; `sdk_project_id`
selects a freshly adopted issuer view. CLI uses `--sdk-token-id`, `--sdk-service`
and `--sdk-project-id`; ordinary MCP uses `sdkTokenId`, `sdkService`, `sdkProjectId`.
Responses also report `runtime_scope_origin_ids`. Manager lists include optional
`origin_project_id`, `service_definition_id` and `scope_origin_ids`. Installed
single-origin keys and signatures remain valid. Broader/restricted credentials
receive a separate key bound to their saved origin snapshot. An old wildcard
therefore cannot expand during merge. Incompatible wildcard scopes return 409
`probe_scope_requires_service`; invalid or expired/revoked SDK context returns
400 `probe_sdk_context_invalid`. Combined active activations retain the five-probe
limit. These options require no SDK protocol change.

`expires_at` controls the passive polling window. `trigger_expires_at` controls how long the trigger token remains valid (can be up to 24h after creation). The `trigger_token` is HMAC-SHA256 signed and scoped to this activation's labels, service, and environment. Attach it to a specific HTTP request via query parameter `_debug_probe` or header `X-DebugBundle-Probe-Trigger` to activate matching probes for that single request without waiting for SDK polling.

If the shared `monthly_remote_activations` allowance is exhausted, activation requests are rejected before creation with `429 { "error": "monthly_quota_exceeded", "retry_after_ms": <ms> }` and a `Retry-After` header.
Each successful activation consumes one unit in the owning organization's authoritative
billing window. Deactivation, expiry and project deletion keep that charge in the
window. A paid window remains authoritative until billing reconciles renewal.

**List response:**

```json
{
  "activations": [
    {
      "activation_id": "uuid",
      "label_pattern": "checkout.*",
      "service": "checkout-api",
      "environment": "production",
      "expires_at": "ISO8601",
      "activated_by": "user@example.com",
      "created_at": "ISO8601"
    }
  ]
}
```

**Deactivate request:**

```json
{ "activation_id": "uuid" }
```

**SDK config response (GET /v1/sdk/config):**

Response headers: `Cache-Control: private, no-store` and `Vary: Authorization, Origin, X-DebugBundle-Analytics-Config, X-DebugBundle-Evidence`. Configuration and probe verification keys are credential-specific and must not be shared by an intermediary cache. SDK polling retains its normal local interval. Before enabling consolidation, expire or invalidate the predecessor's 30-second edge entries.

Send `X-DebugBundle-Analytics-Config: 1` to opt into the optional `analytics` block. Requests without that header retain the legacy response shape.

```json
{
  "probes_enabled": true,
  "remote_probes_enabled": true,
  "active_probes": [
    {
      "activation_id": "uuid",
      "label_pattern": "checkout.*",
      "service": "checkout-api | *",
      "environment": "production | *",
      "expires_at": "ISO8601"
    }
  ],
  "poll_interval_ms": 60000,
  "analytics": {
    "enabled": true,
    "privacy_mode": "strict",
    "consent_required": false,
    "capture_page_views": true,
    "capture_route_changes": true,
    "capture_actions": false,
    "capture_friction_signals": true
  },
  "trigger_token_key": "project-scoped signing key for trigger-token validation"
}
```

`trigger_token_key` is present only when remote probes are enabled for the project. SDKs use it to validate `dbundle_probe_...` trigger tokens locally without an API call.

Free-tier projects may receive their enabled project analytics block when both project settings and the browser SDK opt in. Analytics remains disabled by default; probes remain enabled for always-on ring buffers but remote activation is not available.

**Guardrails:**

| Constraint                                    | Free                | Solo                                         | Team        |
| --------------------------------------------- | ------------------- | -------------------------------------------- | ----------- |
| Always-on probes (ring buffer + error-flush)  | Available           | Available                                    | Available   |
| Remote activation                             | Not available (403) | Full access                                  | Full access |
| Max concurrent remote activations per project | N/A                 | 5                                            |
| Max remote activation TTL                     | N/A                 | 3600s (1 hr)                                 |
| Max trigger token TTL                         | N/A                 | 86400s (24 hr)                               |
| `ttl_seconds` required                        | N/A                 | Yes                                          |
| Auth (remote activation)                      | N/A (403)           | Access token                                 |
| Browser config delivery (remote)              | N/A                 | Session-start check + ingestion piggybacking |
| Backend config delivery (remote)              | N/A                 | 60s polling (CDN-cached)                     |

### 1.8a Availability Checks

Pass `incident_severity` as `medium`, `high`, or `critical` on health-check create
and update. The write response includes the saved value when requested in the body.
List and detail reads use `include_incident_severity=true`. The CLI accepts
`--incident-severity`, and ordinary MCP accepts `incidentSeverity`. Changes affect
the next outage episode. For new checks the project environment is resolved before
defaulting severity. Old API readers keep the existing response shape.

Availability checks are hosted external HTTP checks executed by DebugBundle infrastructure, not by customer SDKs. V1 supports `GET` and `HEAD` targets only. Failures reuse the same incident, bundle, alert, webhook, CLI, MCP, and project-navigation model as the rest of DebugBundle rather than creating a separate uptime product. Saved checks remain visible after entitlement changes; deterministic excess checks beyond project or organization count limits are marked paused, while stored intervals below the current floor execute at that floor without a row rewrite.

| Method | Path                                                            | Auth                                          | Description                                                                                      |
| ------ | --------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| GET    | `/v1/projects/{id}/availability-checks`                         | Browser Session or Access token               | List health checks plus plan-derived limits for the project                                      |
| GET    | `/v1/projects/{id}/availability-checks/{checkId}`               | Browser Session or Access token               | Fetch one health check plus current plan-derived limits                                          |
| POST   | `/v1/projects/{id}/availability-checks`                         | Browser Session or Access token (owner/admin) | Create a hosted health check                                                                     |
| PATCH  | `/v1/projects/{id}/availability-checks/{checkId}`               | Browser Session or Access token (owner/admin) | Update a hosted health check                                                                     |
| DELETE | `/v1/projects/{id}/availability-checks/{checkId}`               | Browser Session or Access token (owner/admin) | Delete a hosted health check                                                                     |
| POST   | `/v1/projects/{id}/availability-checks/test`                    | Browser Session or Access token (owner/admin) | Run a side-effect-free target test using the same validation and execution rules as saved checks |
| GET    | `/v1/projects/{id}/availability-checks/{checkId}/results`       | Browser Session or Access token               | List recent raw execution results for a health check                                             |
| GET    | `/v1/projects/{id}/availability-checks/{checkId}/daily-rollups` | Browser Session or Access token               | List retained per-day state rollups for a health check                                           |

**Create request:**

```json
{
  "name": "Primary app",
  "url": "https://app.example.com/health",
  "method": "GET",
  "expected_status_min": 200,
  "expected_status_max": 399,
  "timeout_ms": 2500,
  "interval_seconds": 60,
  "failure_threshold": 3,
  "recovery_threshold": 2,
  "environment": "production",
  "service_name": "web",
  "enabled": true
}
```

| Field                 | Required | Default                                          | Constraint                                                                   |
| --------------------- | -------- | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `name`                | Yes      | —                                                | 1-120 chars                                                                  |
| `url`                 | Yes      | —                                                | `http` or `https` only; credentials forbidden; local/private targets blocked |
| `method`              | No       | `GET`                                            | `GET` or `HEAD`                                                              |
| `expected_status_min` | No       | `200`                                            | integer `100-599`, must be `<= expected_status_max`                          |
| `expected_status_max` | No       | `399`                                            | integer `100-599`, must be `>= expected_status_min`                          |
| `timeout_ms`          | No       | `2500`                                           | integer `500-5000`                                                           |
| `interval_seconds`    | Yes      | —                                                | integer `30-86400`, but plan minimums may be higher                          |
| `failure_threshold`   | No       | Plan recommendation (`2` on Team; `3` otherwise) | integer `1-10`; explicitly set `1` for especially critical endpoints         |
| `recovery_threshold`  | No       | `2`                                              | integer `1-10`                                                               |
| `environment`         | No       | project-default behavior                         | optional project-scoped environment label                                    |
| `service_name`        | No       | `null`                                           | optional service label used for filtering and incident grouping              |
| `enabled`             | No       | `true`                                           | disabled checks remain visible and retained but do not execute               |

**List response:**

```json
{
  "checks": [
    {
      "check_id": "uuid",
      "name": "Primary app",
      "url": "https://app.example.com/health",
      "method": "GET",
      "interval_seconds": 60,
      "status": "passing",
      "paused_reason": null,
      "environment": "production",
      "service_name": "web",
      "last_checked_at": "ISO8601",
      "next_check_at": "ISO8601",
      "last_result_status": "success",
      "last_result_http_status": 200,
      "last_result_duration_ms": 183
    }
  ],
  "limits": {
    "max_checks_per_project": 3,
    "max_monitored_projects_per_organization": 10,
    "max_active_checks_per_organization": 30,
    "min_interval_seconds": 60,
    "recommended_failure_threshold": 3
  }
}
```

`status` is one of `unknown`, `passing`, `failing`, or `paused`. `paused` is used for disabled checks and for deterministic excess checks preserved after project or organization count limits change. `paused_reason` may be `disabled`, `plan_check_limit_exceeded`, `plan_monitored_project_limit_exceeded`, or `plan_organization_check_limit_exceeded`; the historical `plan_interval_too_low` value remains readable for compatibility. A check stored below its current plan's interval floor is not paused or rewritten: reads and worker scheduling expose and use the effective plan minimum. The worker retains raw results and daily rollups for 30 days so the project can later expose a status-history page without schema changes.

**Results response:**

```json
{
  "results": [
    {
      "result_id": "uuid",
      "started_at": "ISO8601",
      "completed_at": "ISO8601",
      "duration_ms": 183,
      "status": "success",
      "http_status": 200,
      "error_kind": null,
      "error_message": null,
      "redirect_count": 0,
      "checked_url_host": "app.example.com",
      "final_url": "https://app.example.com/health"
    }
  ]
}
```

**Daily rollups response:**

```json
{
  "rollups": [
    {
      "day": "2026-06-15",
      "state": "operational",
      "total_checks": 1440,
      "successful_checks": 1439,
      "failed_checks": 1,
      "degraded_checks": 0,
      "avg_duration_ms": 190,
      "downtime_seconds": 30,
      "incident_ids": []
    }
  ]
}
```

Daily rollup `state` is intentionally less sensitive than raw execution status. A failed execution below the configured consecutive `failure_threshold` records failed checks, downtime estimate, and a `degraded` day. Reaching the threshold persists `down` immediately, including while asynchronous incident linkage is pending. Continued verified failures preserve `down` on each affected UTC day and append the linked open/regressed incident id without emitting another failure transition. Later successes preserve the day's worst confirmed state and deduplicated incident references; a later healthy day does not inherit a resolved incident. Rollup reads honor persisted `down` even when incident linkage is absent. These semantics use the existing fields and require no database migration; API, CLI, and MCP retain their existing response shapes.

Scheduled worker checks retain a network observation as `status: "internal_error"` with `error_kind: "monitor_network_unverified"` when both independent HTTPS references also fail to connect. The raw result includes the original failure class in its message. That observation preserves the last verified status, both threshold counters, incident linkage and daily rollups. Any HTTP response from a reference proves reachability. Operator maintenance keeps its own window and audit semantics.

The workspace Health Status page labels its workspace, project, and check percentages `30-day uptime`: `100 * sum(successful_checks) / sum(total_checks)` over the displayed UTC-day window. Only verified endpoint outcomes count, unmonitored/unknown days do not fill the denominator, and no verified checks yields no measured percentage. Aggregates weight by check counts; this is the existing check-based estimate, not a wall-clock SLA calculation. Explicitly daily dashboard summaries continue to use the latest measured day. Current status badges remain independent of historical impact.

Historical confirmed outage days remain red after recovery. To represent retained legacy continuation days without incident references, the web history surfaces also show outage impact for an individual check day with at least 3,600 seconds of recorded downtime and verified failures; this display fallback does not rewrite stored history or create incidents. Shorter unconfirmed interruptions remain amber. Project daily impact uses the worst individual check impact, not summed downtime. Durations retain hours/minutes/seconds; project tooltip durations sum check estimates and are labeled `total check downtime`, not elapsed project outage duration.

Guardrails:

| Constraint                              | Free                      | Solo                      | Team                      | Business                  |
| --------------------------------------- | ------------------------- | ------------------------- | ------------------------- | ------------------------- |
| Max saved checks per project            | 1                         | 3                         | 5                         | 10                        |
| Max monitored projects per organization | 3                         | 10                        | 20                        | 30                        |
| Max active checks per organization      | 3                         | 10                        | 20                        | 30                        |
| Minimum interval                        | 300s (5m)                 | 60s                       | 60s                       | 60s                       |
| Recommended failure threshold           | 3                         | 3                         | 2                         | 2                         |
| Supported failure threshold             | 1-10                      | 1-10                      | 1-10                      | 1-10                      |
| History retention                       | 30 days                   | 30 days                   | 30 days                   | 30 days                   |
| Read access                             | Authorized project member | Authorized project member | Authorized project member | Authorized project member |
| Create/update/delete/test               | Owner/admin               | Owner/admin               | Owner/admin               | Owner/admin               |

Total projects remain unlimited, but only projects with an enabled availability check count toward the monitored-project cap. A 30-second hosted interval is reserved for a future premium capacity option. Existing Team checks stored at 30 seconds continue without a migration and execute at the effective 60-second floor; new requests below the current floor return `availability_check_interval_too_low`.

Execution eligibility applies the per-project saved-check cap before ranking enabled checks within eligible monitored projects against the organization active-check cap. Preserved checks paused by the per-project cap do not consume organization execution slots. List/detail reads and worker claims use the same deterministic ranking; saved rows are not deleted or disabled by an entitlement change.

When consecutive failures reach `failure_threshold`, DebugBundle opens or regresses the linked availability incident for that check using the normal incident lifecycle. When consecutive successes reach `recovery_threshold`, DebugBundle auto-resolves the linked availability incident.

### 1.8a Public Status Pages

| Method | Path                                    | Auth                            | Purpose                                                                             |
| ------ | --------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------- |
| GET    | `/v1/public/status/{publicId}`          | Anonymous                       | Strict safe projection of a published page; 120 reads/IP/minute, no-store.          |
| GET    | `/v1/projects/{id}/status-page`         | Browser Session or Access token | Owners receive saved settings; collaborators receive only the published title/link. |
| PUT    | `/v1/projects/{id}/status-page`         | Project owner                   | Atomically replace settings, publish or unpublish. Normal session CSRF applies.     |
| GET    | `/v1/projects/{id}/status-page/options` | Project owner                   | Bounded same-owner/account projects and checks.                                     |
| GET    | `/v1/projects/{id}/status-page/preview` | Project owner                   | Preview saved public projection even while disabled; no check execution.            |

Settings are strict `{title, enabled, projects:[{project_id, check_ids:[]}]}`. Title is trimmed, 1–120 characters. Anchor project is first. Selections are unique and bounded to 50 projects, 50 checks/project, 500 total; enabling requires at least one selected check. Every selection must still belong to the same owner and organization. Invalid/cross-project selections return 400 without changing the prior page. Only the owner may configure or preview; admin/member attempts return 403. All tiers may publish existing checks without altering execution entitlements.

Management response is `{settings, public_id, public_url, access_mode:"manage"|"preview"}`. A new project defaults disabled with anchor/empty checks and null ID/URL. First save allocates a random 96-bit public identifier; saves/unpublishing retain it. Disabled pages are unavailable anonymously; owners retain the URL for future reuse. Collaborators receive anchor/empty selections and only an enabled page's title/link. No other-project configuration or unpublished preview is exposed.

Options return `{projects:[{project_id,name,checks:[{check_id,name}],next_check_cursor}],next_cursor}`. Each list page contains at most 50 projects and the first 50 checks/project, sorted by UUID. Continue projects with `?cursor=<next_cursor>`. Continue checks separately with `?check_project_id=<project-id>&check_cursor=<next_check_cursor>`; a check project without cursor reads its first page. A check cursor requires its project, and project/check cursors cannot be combined. All option reads revalidate ownership; nonexistent/foreign check projects return 400.

Anonymous/preview DTOs contain only sanitized title/names, anonymous positional display keys, current state, nullable 30-day uptime/latest verified timestamp and exactly 30 UTC daily availability aggregates. Days contain day/state/impact, total/success/failed/degraded counts and downtime seconds. They never contain project/check/incident IDs, URLs, environment/service labels, plan/account information, raw results, diagnostics, logs, bundles or credentials. Uptime is `100*sum(successful_checks)/sum(total_checks)` for verified outcomes; no measurement is null. History reuses Health Status impact, including retained legacy outage fallback. Freshness uses the latest verified rollup result; after three effective intervals current status is unknown. Aggregate status prioritizes failing, unknown, paused, then operational. Historical outages remain visible after current recovery. Deleted/reassigned selections disappear immediately; a deleted/reassigned anchor or disabled/missing ID returns generic 404. Empty publications left after deletion show no published checks.

Public reads never probe or mutate customer state. Public output/limiter failure returns bounded 503; 429 includes Retry-After seconds. Management bad input is 400, authentication 401, owner authorization/CSRF 403, unavailable settings 500. Responses are no-store. A dedicated status origin receives anonymous GET CORS only, never credentialed management CORS.

CLI parity (member auth file):

```text
debugbundle health status get --project-id <id> [--json]
debugbundle health status save --project-id <id> --settings-json '<settings>' [--json]
debugbundle health status options --project-id <id> [--cursor <project-id> | --check-project-id <project-id> [--check-cursor <check-id>]] [--json]
debugbundle health status preview --project-id <id> [--json]
```

All commands accept `--auth-file`. Ordinary/local-auth MCP parity: `get_public_status_page`, `save_public_status_page`, `list_public_status_page_options`, `preview_public_status_page`. Ordinary inputs use `bearerToken` and `projectId`; save adds `settings`, options adds the same snake-case pagination fields. Local-auth removes the bearer input. OpenClaw prefixes these names with `debugbundle_`; save is an optional mutation. Hosted OAuth and restricted-agent catalogs do not gain these tools.

Default share URL is `${APP_BASE_URL}/status/<public-id>`. Optional `PUBLIC_STATUS_PAGE_BASE_URL` and matching build-time `VITE_PUBLIC_STATUS_PAGE_BASE_URL` set a configured path or dedicated root origin. Operators must serve the same SPA with fallback there and provision DNS/TLS separately. Root status-host routes bypass private session/telemetry providers, including missing paths. See [deployment and publication design](../spec/public-status-pages.md).

### 1.9 Capture Policy

Per-project capture policy controls what event classes the SDK captures and the ingestion API accepts.

**Get capture policy:**

```
GET /v1/projects/{id}/capture-policy
Authorization: Bearer dbundle_member_...  (or browser session)
```

Response `200`:

```json
{
  "policy": {
    "preset": "minimal | balanced | investigative",
    "capture_logs": "off | warning | error | info",
    "capture_request_events": "off | failures_only | filtered | all",
    "capture_breadcrumbs": "local_only | exception_only | standalone",
    "capture_probe_events": "buffer_only | standalone_when_activated",
    "immediate_client_error_statuses": [401, 403, 409, 422],
    "immediate_client_error_path_rules": [
      { "status_code": 404, "path_pattern": "/checkout/*", "methods": ["GET", "POST"] }
    ],
    "noise_shield": {
      "filter_bots_and_crawlers": true,
      "filter_browser_extensions": true,
      "filter_opaque_script_errors": true,
      "filter_browser_quirks_and_legacy": true,
      "smart_resource_filtering": true,
      "demote_rate_limit_429": true
    }
  },
  "overrides": {
    "capture_logs": "off | warning | error | info | null",
    "capture_request_events": "off | failures_only | filtered | all | null",
    "capture_breadcrumbs": "local_only | exception_only | standalone | null",
    "capture_probe_events": "buffer_only | standalone_when_activated | null",
    "immediate_client_error_statuses": null,
    "immediate_client_error_path_rules": null,
    "noise_shield": null
  },
  "noise_shield_stats": {
    "window_days": 7,
    "total_filtered": 0,
    "dropped_count": 0,
    "demoted_count": 0,
    "thresholded_count": 0,
    "by_shield": []
  },
  "access_mode": "editable | preview"
}
```

`policy` is the effective resolved policy after merging preset defaults with any non-null overrides. `access_mode: "editable"` responses include `overrides` so owner/admin clients can distinguish `use preset default` from explicit `none`. `access_mode: "preview"` responses are returned to plain members and omit raw override provenance from the interactive experience. SDKs consume the same resolved values via `GET /v1/sdk/config`.

**Update capture policy:**

```
PATCH /v1/projects/{id}/capture-policy
Authorization: Bearer dbundle_member_...  (or browser session, owner/admin only)
Content-Type: application/json
```

Request body (all fields optional):

```json
{
  "preset": "minimal | balanced | investigative",
  "capture_logs": "warning",
  "capture_request_events": "failures_only",
  "capture_breadcrumbs": "exception_only",
  "capture_probe_events": "buffer_only",
  "capture_diagnostic_context": false,
  "immediate_client_error_statuses": [401, 403, 409, 422],
  "immediate_client_error_path_rules": [
    { "status_code": 404, "path_pattern": "/checkout/*", "methods": ["GET", "POST"] }
  ],
  "noise_shield": {
    "filter_bots_and_crawlers": true,
    "smart_resource_filtering": false
  }
}
```

Response `200`: same shape as GET response with updated values.

**Validation rules:**

- `preset` must be one of `minimal`, `balanced`, `investigative`
- override keys must be valid control names
- override values must be valid for that control
- Candidate `capture_diagnostic_context` accepts boolean `true` / `false` or `null` to restore defaults; omission retains the saved override. The resolved value is always false under minimal policy and otherwise defaults to true. Legacy records without this field retain their response shape. SDK local opt-in and verified complete-path capability support remain required for standalone context.
- `immediate_client_error_statuses` must contain only integer HTTP statuses in `400..499`, is normalized to deduped ascending order, and is limited to 12 entries
- `null` for `immediate_client_error_statuses` means `use preset default`; `[]` means explicit `none`
- `immediate_client_error_path_rules` must contain at most 25 rules; each rule uses a `4xx` `status_code`, a `path_pattern` that starts with `/` and may use only a terminal `*` wildcard, and optional HTTP `methods` normalized to uppercase
- `null` for `immediate_client_error_path_rules` means `use preset default`; `[]` means explicit `none`
- `noise_shield` accepts a partial object mapping any of the six shield keys (`filter_bots_and_crawlers`, `filter_browser_extensions`, `filter_opaque_script_errors`, `filter_browser_quirks_and_legacy`, `smart_resource_filtering`, `demote_rate_limit_429`) to `boolean | null` (merged onto existing overrides; `null` clears that key back to the default `true`), or top-level `null` to reset all six shields to default-on; omitted `noise_shield` preserves existing overrides. Explicit project capture rules always take precedence over Noise Shield; events dropped by Noise Shield return rejection reason `noise_shield_dropped`
- Free-tier projects cannot set `capture_probe_events` to `standalone_when_activated` (returns 403)
- Omitted override fields keep their existing override state; on a project with no saved capture-policy row yet, omitted overrides behave as `null` and resolve from preset defaults
- Plain members receive `403 { "error": "forbidden" }` on update attempts

**Error responses:**

- `401` — missing or invalid auth
- `403` — insufficient role (non-owner) or tier restriction
- `404` — project not found or not in caller's organization

**List post-deploy 404 route suggestions.** `GET /v1/projects/{id}/capture-policy/404-suggestions` returns `{ coverage, suggestions }`. Limited capture returns `coverage: "limited"` with an empty list. With `coverage: "all_requests"`, each result contains the safe literal route, method, service, environment, prior verified success, deploy and 404 timestamps, retained count, current immediate-rule match and `policy_scope: "project"`. The signed-in UI presents this evidence in Project Improvements. Reads do not edit policy. Use the existing explicit capture-policy update to apply a reviewed, deliberately project-wide effect.

### 1.9a Capture Rules

Per-project capture rules let operators manually `demote`, `sample`, or `drop` known noisy event patterns after they appear in real incidents.

**List capture rules:**

```
GET /v1/projects/{id}/capture-rules
Authorization: Bearer dbundle_member_...  (or browser session)
```

Response `200`:

```json
{
  "access_mode": "manage | preview",
  "rules": []
}
```

**Create capture rule:**

```
POST /v1/projects/{id}/capture-rules
Authorization: Bearer dbundle_member_...  (or browser session, owner/admin only)
Content-Type: application/json
```

Request body matches the shared capture-rule schema and supports `action: "demote" | "sample" | "drop" | "threshold" | "allow"`, optional `threshold_count_mode: "events" | "distinct_sessions"` on `threshold` rules (defaulting to `"events"`), plus matcher fields such as `event_types`, `services`, `environments`, `runtime`, `browser_event_kind`, `browser_event_opaque`, `browser_page_visibility_state`, `browser_page_ready_state`, `browser_target_tag_name`, `browser_target_attributes`, `client_kind`, `bot_family`, `message_equals`, `message_contains`, `error_name`, `resource_url`, `resource_urls`, `request_url`, `status_codes`, `first_party`, and optional `fingerprint`. `browser_target_attributes` accepts the bounded keys `rel`, `as`, `type`, `media`, `cross_origin`, `async`, `defer`, and `integrity_present`; string fields are trimmed and lowercased and every requested field must be present and equal. Exact-fingerprint matchers are evaluated at ingestion against the server-derived, versioned canonical fingerprint used by worker grouping; clients do not provide or control the evaluated fingerprint.

If any active rule uses page lifecycle, target tag, or target-attribute predicates, `GET /v1/sdk/config` returns an empty capture-rule list. A credential with multiple origin namespaces also receives an empty rule list because installed SDKs cannot enforce origin snapshots. Hosted ingestion evaluates the entire set. This preserves rule precedence when older SDKs cannot evaluate every predicate, including broad local drops overridden by narrower hosted rules.

**Suggest capture rules from an incident:**

```
POST /v1/incidents/{id}/capture-rule-suggestion
Authorization: Bearer dbundle_member_...  (or browser session)
```

Response `200`:

```json
{
  "access_mode": "manage | preview",
  "bundle_status": "ready | pending | failed",
  "bundle_reason": "string | null",
  "suggestions": [
    {
      "suggestion_id": "resource_context",
      "label": "Keep Google Tag Manager failures as context",
      "recommended_action": "demote",
      "confidence": "high | medium | low",
      "reason": "string",
      "requires_confirmation": true,
      "created_rule_id": "uuid | null",
      "created_rule_enabled": true,
      "rule": {}
    }
  ]
}
```

Suggestions are deterministic from stored incident + bundle evidence. `created_rule_id` is populated when the suggested condition already has a matching project rule, including disabled rules. `pending` indicates the bundle is not ready yet. `failed` indicates the bundle cannot currently support suggestion generation.

Generated rule names and suggestion labels may show an ellipsis to fit their 120- and 200-character limits. The returned matcher defines the full scope. If a predicate exceeds its matcher limit, the entire candidate is omitted. For example, a normalized request path over 1,024 characters cannot produce a path-based sampling rule. The independent exact-fingerprint fallback still requires confirmation when offered alone.

Every resource incident with available bundle evidence can offer confirmation-required context and drop controls, including authentication, application assets and unrecognized dependencies. With complete evidence, `resource_context` and `resource_drop` match `frontend_exception`, `resource_error`, observed opacity, exact resource host/path/element type, service and environment. Incomplete evidence uses the existing `exact_fingerprint_demote` / `exact_fingerprint_drop` IDs with the incident's versioned fingerprint and every available service/environment predicate. The fingerprint alone does not identify a service. The curated provider catalog names common analytics, advertising and tag scripts; see `spec/browser-resource-incidents.md`. Recognition does not prove a blocker or establish optionality. Existing matching rules, including paused rules, earlier resource rules without an element-type predicate and historical fingerprint-only rules, are reported and returned without rewriting or re-enabling them. Only those known legacy omissions are accepted; all other conditions and the action must agree. For a matching existing rule, the suggestion exposes its saved matcher so the displayed scope does not understate a legacy rule's reach. Existing manual rules remain supported; capture stays enabled by default and suggestions never apply themselves. `access_mode` is an optional additive UI capability hint; create authorization is still enforced server-side. Clients should use the suggestion IDs returned by the current response, not hard-code them.

**Create a capture rule from a suggestion:**

```
POST /v1/incidents/{id}/capture-rules
Authorization: Bearer dbundle_member_...  (or browser session, owner/admin only)
Content-Type: application/json
```

Request body:

```json
{
  "suggestion_id": "resource_context",
  "name": "Demote analytics resource noise",
  "description": null,
  "enabled": true,
  "expires_at": null
}
```

Response `201`: same `{"rule": ...}` shape as direct capture-rule creation.

Response `200`: same `{"rule": ...}` shape when a matching rule already exists for the selected incident suggestion. This makes the suggestion workflow idempotent and prevents duplicate rules for the same suggested condition.

**Error responses:**

- `401` — missing or invalid auth
- `403` — insufficient role for create/update/delete
- `404` — incident, project, or suggestion not found
- `409` — suggestion generation unavailable because the incident bundle is not ready

### 1.10 Improvement Settings

Per-project improvement settings control whether hosted deterministic improvement analysis is enabled and how aggressively it fires on eligible paid tiers.

**Get improvement settings:**

```
GET /v1/projects/{id}/improvement-settings
Authorization: Bearer dbundle_member_...  (or browser session)
```

Response `200`:

```json
{
  "access_mode": "manage | preview",
  "cloud_automation_available": true,
  "settings": {
    "automated_improvement_bundles_enabled": true,
    "improvement_bundle_sensitivity": "high_confidence | balanced | verbose"
  }
}
```

`cloud_automation_available` is capability-derived from the caller's effective plan (`false` on Free, `true` on paid plans and self-hosted installations). The stored `settings` object is project-backed and is returned to authorized viewers even when hosted automation is not available for the current tier.

**Update improvement settings:**

```
PATCH /v1/projects/{id}/improvement-settings
Authorization: Bearer dbundle_member_...  (or browser session, owner/admin only)
Content-Type: application/json
```

Request body (all fields optional, but at least one is required):

```json
{
  "automated_improvement_bundles_enabled": false,
  "improvement_bundle_sensitivity": "high_confidence"
}
```

Response `200`: same shape as GET response with updated values.

**Validation rules:**

- `automated_improvement_bundles_enabled` must be boolean when provided
- `improvement_bundle_sensitivity` must be one of `high_confidence`, `balanced`, or `verbose`
- request body must include at least one mutable field
- plain members receive `403 { "error": "forbidden" }` on update attempts

### 1.10a Analytics Settings

Per-project AnalyticsBundle settings control opt-in browser product analytics capture, privacy mode, consent behavior, sampling, retention, saved-funnel limits, and tier-bounded controlled custom dimensions.

**Get analytics settings:**

```
GET /v1/projects/{id}/analytics-settings
Authorization: Bearer dbundle_member_...  (or browser session)
```

Response `200`:

```json
{
  "access_mode": "manage | preview",
  "analytics_available": true,
  "settings": {
    "enabled": false,
    "privacy_mode": "strict",
    "consent_required": false,
    "capture_page_views": true,
    "capture_route_changes": true,
    "capture_actions": false,
    "capture_friction_signals": true,
    "journey_sample_rate": 0,
    "raw_retention_days": 1,
    "sample_retention_days": 7,
    "hourly_retention_days": 30,
    "aggregate_retention_months": 12,
    "max_saved_funnels": 10,
    "max_custom_dimensions": 3,
    "approved_custom_dimensions": []
  }
}
```

`analytics_available` is capability-derived from the caller's effective plan and is `true` on all hosted plans and self-host. Free uses bounded preview allowances and one saved funnel. When a project has no stored analytics settings, `max_saved_funnels`, `max_custom_dimensions`, and `hourly_retention_days` default to the current tier capabilities. Hosted hourly-rollup caps/defaults are 7 days on Free, 30 on Solo, and 90 on Team and Business; self-host may configure up to 365 days. Hosted custom-dimension caps are 1 on Free, 3 on Solo, and 8 on Team and Business; self-host supports up to 20. The stored settings object is project-backed and remains readable to authorized viewers even when analytics is disabled.

**Update analytics settings:**

```
PATCH /v1/projects/{id}/analytics-settings
Authorization: Bearer dbundle_member_...  (or browser session, owner/admin only)
Content-Type: application/json
```

Request body (all fields optional, but at least one is required):

```json
{
  "enabled": true,
  "privacy_mode": "standard",
  "consent_required": true,
  "journey_sample_rate": 0.25,
  "hourly_retention_days": 30,
  "max_custom_dimensions": 2,
  "approved_custom_dimensions": ["account_tier", "plan"]
}
```

Response `200`: same shape as GET response with updated values.

**Validation rules:**

- analytics capture remains disabled by default
- `privacy_mode` must be one of `strict`, `standard`, or `custom`
- `journey_sample_rate` must be between `0` and `1`
- retention and limit fields must stay within the shared analytics settings schema bounds
- hourly retention, saved-funnel, and custom-dimension limits must not exceed the caller's effective tier capabilities
- custom dimensions must use approved low-cardinality keys and stay within the current tier cap
- `approved_custom_dimensions.length` must be less than or equal to `max_custom_dimensions`, including partial updates after merging with current settings
- plain members receive `403 { "error": "forbidden" }` on update attempts
- values above the current hourly-retention, saved-funnel, or custom-dimension tier cap receive `403 { "error": "upgrade_required" }`

**Error responses:**

- `401` — missing or invalid auth
- `403` — insufficient role or tier restriction
- `404` — project not found or improvement settings unavailable

**SDK config integration:**

`GET /v1/sdk/config` response includes the resolved capture policy. When the caller sends `X-DebugBundle-Analytics-Config: 1`, it also includes bounded analytics capture settings:

```json
{
  "probes_enabled": true,
  "remote_probes_enabled": false,
  "active_probes": [],
  "poll_interval_ms": 60000,
  "analytics": {
    "enabled": false,
    "privacy_mode": "strict",
    "consent_required": false,
    "capture_page_views": true,
    "capture_route_changes": true,
    "capture_actions": false,
    "capture_friction_signals": true
  },
  "capture_policy": {
    "preset": "minimal",
    "capture_logs": "error",
    "capture_request_events": "failures_only",
    "capture_breadcrumbs": "local_only",
    "capture_probe_events": "buffer_only",
    "immediate_client_error_statuses": [],
    "immediate_client_error_path_rules": []
  }
}
```

SDKs must respect the server-side capture policy. Events that violate the policy are rejected by the ingestion API with reason `capture_policy_rejected`.

Direct browser SDKs may use the opted-in analytics block only to narrow a local analytics opt-in. It cannot enable analytics or widen local capture, and relay-mode browser SDKs do not fetch it because they do not possess project tokens.

### 1.10 GitHub Repository Automation (Solo+ Only)

**GitHub App lifecycle (not user-facing management routes):**

| Method | Path                      | Auth                                    | Description                                          |
| ------ | ------------------------- | --------------------------------------- | ---------------------------------------------------- |
| GET    | `/v1/github/app/callback` | None                                    | GitHub App setup URL / post-install redirect handler |
| POST   | `/v1/github/app/webhook`  | GitHub App webhook secret (HMAC-SHA256) | Installation lifecycle events                        |

The setup callback endpoint completes the App installation flow for trusted in-app installs: it requires the signed install `state` to match the transient install cookie, validates the `installation_id` through the GitHub App client before recording it in `github_installations`, accepts GitHub's optional `setup_action`, strips unrecognized provider query parameters, and redirects the user back into the originating DebugBundle project GitHub tab. If GitHub reaches the setup URL without DebugBundle's install state, such as a direct Marketplace install, the endpoint clears any stale install cookie and redirects to the web app without trusting or persisting the unauthenticated `installation_id`.

The webhook endpoint handles `installation.created`, `installation.deleted`, `installation.suspend`, and `installation.unsuspend` events. All payloads are verified with HMAC-SHA256 using `GITHUB_APP_WEBHOOK_SECRET`.

**Installation and repository management:**

| Method | Path                            | Auth                                               | Description                                                                                             |
| ------ | ------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| GET    | `/v1/github/app/install-url`    | Browser Session or Access token (owner/admin only) | Get the GitHub App installation URL used by the web install/reconnect CTA                               |
| GET    | `/v1/github/installation`       | Browser Session or Access token                    | Get current org's GitHub App installation status; preserved setup remains readable while paused on Free |
| DELETE | `/v1/github/installation`       | Browser Session or Access token (owner/admin only) | Disconnect GitHub installation                                                                          |
| GET    | `/v1/github/repositories`       | Browser Session or Access token (owner/admin only) | List repositories available to the installation                                                         |
| GET    | `/v1/projects/{id}/github/repo` | Browser Session or Access token                    | Get project's assigned primary repo                                                                     |
| PUT    | `/v1/projects/{id}/github/repo` | Browser Session or Access token (owner/admin only) | Set or change project's primary repo                                                                    |
| DELETE | `/v1/projects/{id}/github/repo` | Browser Session or Access token (owner/admin only) | Remove project's repo assignment                                                                        |

**Get installation response:**

```json
{
  "installation": {
    "id": "uuid",
    "installation_id": 12345678,
    "account_login": "my-org",
    "account_type": "Organization",
    "status": "active",
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

When no GitHub App installation is connected yet, the route returns:

```json
{
  "installation": null
}
```

**List repositories response:**

```json
{
  "repositories": [
    {
      "id": 987654,
      "owner": "my-org",
      "name": "my-app",
      "full_name": "my-org/my-app",
      "default_branch": "main",
      "private": true
    }
  ]
}
```

**Set repo request:**

```json
{
  "owner": "my-org",
  "repo": "my-app"
}
```

**Get/set repo response:**

```json
{
  "repo": {
    "id": "uuid",
    "project_id": "uuid",
    "installation_id": "uuid",
    "repo_owner": "my-org",
    "repo_name": "my-app",
    "default_branch": "main",
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

When no repository is assigned to the project yet, the route returns:

```json
{
  "repo": null
}
```

GitHub automation eligibility is determined from the target project's owner plan, not from the acting collaborator's personal account plan.

`POST /v1/github/marketplace/webhook` is separate from the GitHub App installation webhook. It exists for GitHub Marketplace listing events such as `ping` and `marketplace_purchase`, verifies `X-Hub-Signature-256`, persists the latest Marketplace purchase snapshot keyed by the GitHub Marketplace account, and records processed delivery IDs for idempotency. In the current billing model, this route does **not** mutate DebugBundle organization billing tiers or Stripe-derived entitlements; it tracks Marketplace-originated listing state and can later be linked to a DebugBundle organization through the shared GitHub App installation ID.

**Dispatch rule management:**

| Method | Path                                      | Auth                            | Description          |
| ------ | ----------------------------------------- | ------------------------------- | -------------------- |
| POST   | `/v1/projects/{id}/github/rules`          | Browser Session or Access token | Create dispatch rule |
| GET    | `/v1/projects/{id}/github/rules`          | Browser Session or Access token | List dispatch rules  |
| GET    | `/v1/projects/{id}/github/rules/{ruleId}` | Browser Session or Access token | Get single rule      |
| PATCH  | `/v1/projects/{id}/github/rules/{ruleId}` | Browser Session or Access token | Update rule          |
| DELETE | `/v1/projects/{id}/github/rules/{ruleId}` | Browser Session or Access token | Delete rule          |

**Create rule request:**

```json
{
  "name": "High severity incidents",
  "event_types": ["bundle.created", "bundle.reopened"],
  "environments": ["production"],
  "services": [],
  "severity_min": "high",
  "bundle_type": "failure",
  "incident_status": "new_or_reopened",
  "cooldown_seconds": 300
}
```

Rules may also subscribe to hosted improvement bundle creation:

```json
{
  "name": "Hosted improvements",
  "event_types": ["improvement_bundle.created"],
  "environments": ["production"],
  "services": [],
  "severity_min": "medium",
  "bundle_type": "improvement",
  "incident_status": "new_or_reopened",
  "cooldown_seconds": 300
}
```

`incident_status` only affects incident lifecycle events. Hosted improvement rules send `incident_status: "new_or_reopened"` for schema consistency and match on `bundle_type: "improvement"` plus the selected `improvement_bundle.created` event.

**Rule response:**

```json
{
  "rule": {
    "rule_id": "uuid",
    "project_id": "uuid",
    "created_by_user_id": "uuid",
    "name": "High severity incidents",
    "enabled": true,
    "event_types": ["bundle.created", "bundle.reopened"],
    "environments": ["production"],
    "services": [],
    "severity_min": "high",
    "bundle_type": "failure",
    "incident_status": "new_or_reopened",
    "cooldown_seconds": 300,
    "created_at": "ISO8601",
    "updated_at": "ISO8601"
  }
}
```

**List rules response:**

```json
{
  "rules": [
    { "...same shape as rule response..." }
  ]
}
```

**Dispatch delivery history:**

| Method | Path                                             | Auth                            | Description             |
| ------ | ------------------------------------------------ | ------------------------------- | ----------------------- |
| GET    | `/v1/projects/{id}/github/deliveries`            | Browser Session or Access token | List delivery history   |
| POST   | `/v1/projects/{id}/github/deliveries/{id}/retry` | Browser Session or Access token | Retry a failed delivery |

**Deliveries query params:** `status` (optional: `pending`, `delivered`, `failed`, `retrying`, `skipped`), `limit` (optional, 1-100, default 20)

The project GitHub page's **Clear failed** control saves the IDs of currently shown failed rows for that member and project in the current browser. **Show cleared** reveals them for inspection or retry. These controls do not modify delivery records or change API, CLI, or MCP history results; newly failed deliveries remain visible.

**List deliveries response:**

```json
{
  "deliveries": [
    {
      "delivery_id": "uuid",
      "rule_id": "uuid",
      "rule_name": "High severity incidents",
      "incident_id": "uuid-or-null",
      "improvement_id": "uuid-or-null",
      "target_title": "TypeError in checkout",
      "status": "delivered | skipped",
      "attempt_count": 1,
      "last_attempt_at": "ISO8601",
      "last_error": null,
      "github_status_code": 204,
      "created_at": "ISO8601"
    }
  ]
}
```

Exactly one of `incident_id` or `improvement_id` is present. `target_title` is the incident title for failure-bundle dispatches and the improvement title for hosted improvement dispatches.

**Retry response:** Same shape as single delivery.

`skipped` delivery records are non-retryable warnings created when DebugBundle suppresses a matching dispatch because the project or GitHub App installation has reached its hourly dispatch limit.

Owner and admin may manage any dispatch rule. Plain members may create dispatch rules on an eligible shared project, but may update, delete, or retry only the rules and deliveries tied to rules they created themselves. Plain members may not mutate the shared GitHub installation or repository assignment.

When a project downgrades to Free, preserved GitHub installation state, repository assignment, dispatch rules, and delivery history remain readable so the owner can see what will resume after an upgrade. GitHub install flows, repository set/update operations, rule create/update operations, and delivery retries still fail with `upgrade_required` while the lower tier is active. Delete-only cleanup actions for the installation, repo assignment, and dispatch rules remain available.

**Error responses:**

- `401 { "error": "invalid_member_token" }` — missing or invalid auth
- `403 { "error": "forbidden" }` — caller lacks the required project role or resource ownership for the attempted mutation
- `403 { "error": "upgrade_required" }` — Free-tier project
- `404 { "error": "installation_not_found" }` — no active GitHub installation for the organization
- `404 { "error": "rule_not_found" }` — dispatch rule not found
- `404 { "error": "delivery_not_found" }` — delivery not found
- `409 { "error": "installation_suspended" }` — installation is suspended
- `409 { "error": "installation_removed" }` — installation has been removed
- `400 { "error": "invalid_payload" }` — invalid request body

**Dispatch payload contract** (sent as `client_payload` in `repository_dispatch`):

```json
{
  "debugbundle_event": "bundle.created",
  "incident_id": "inc_abc123",
  "improvement_id": null,
  "bundle_type": "failure",
  "bundle_version": 3,
  "severity": "high",
  "service": "checkout-api",
  "environment": "production",
  "title": "TypeError: Cannot read property 'id' of undefined",
  "links": {
    "bundle": "https://api.debugbundle.com/v1/incidents/inc_abc123/bundle",
    "reproduction": "https://api.debugbundle.com/v1/incidents/inc_abc123/reproduction",
    "dashboard": "https://app.debugbundle.com/incidents/inc_abc123"
  },
  "debugbundle": {
    "project_id": "proj_xyz789",
    "occurrence_count": 12,
    "first_seen_at": "2026-03-20T14:30:00Z",
    "dispatch_id": "dsp_delivery123",
    "dispatched_at": "2026-03-25T10:00:00Z"
  }
}
```

The `event_type` on the `repository_dispatch` is always `debugbundle.incident` for both incident and hosted improvement dispatches. The specific lifecycle event is in `debugbundle_event` inside `client_payload`, and delivery metadata lives under `client_payload.debugbundle`. `dispatch_id` is globally unique per delivery attempt for workflow deduplication. For hosted improvement dispatches, `incident_id` is `null`, `improvement_id` is set, `bundle_type` is `"improvement"`, `links.bundle` points at the project-scoped improvement bundle route, and `links.reproduction` is `null`.

A GitHub delivery with `status: "delivered"` and `github_status_code: 204` means GitHub accepted DebugBundle's `repository_dispatch` API request. It does not mean a GitHub Actions workflow ran or completed successfully; the receiving repository must contain a matching workflow and owns its run status.

Reference action distribution: external repositories consume `debugbundle/action@v1` for incident dispatches. The action lives in the dedicated public `debugbundle/action` repository and fetches the bundle and reproduction artifact into `.debugbundle/bundles/cloud/` using `incident-id`, `debugbundle-token`, optional `api-base-url`, and optional `workspace-root` inputs. Hosted improvement dispatches expose `links.bundle` directly in the payload for repository-owned workflows to fetch with an access token.

### API Response Rules

- JSON only
- Versioned endpoints
- Explicit nulls (never omit fields)
- Stable field names
- ISO 8601 timestamps
- Redaction markers (`[REDACTED]`)
- Machine-friendly error responses

---

## 2. CLI Interface

Binary: `debugbundle`

### 2.1 Auth Commands

```
debugbundle login
debugbundle whoami
```

V1 CLI auth uses an access token created in the web app or API, or bootstrapped through the GitHub CLI/device helpers. `debugbundle login` persists `{ bearer_token, base_url }` to `~/.debugbundle/auth.json`, and `debugbundle whoami` reads the same local auth state.

Current local CLI behavior: `debugbundle login` accepts an explicit access token or GitHub flags, and when run with no explicit auth mode in an interactive terminal it prompts for GitHub auto mode, GitHub device flow, or manual member-token entry. Read-path commands and token-management commands reuse that stored auth state when constructing authenticated API requests, so local users and agents do not need to inject bearer tokens manually once `debugbundle login` has been completed.

### 2.2 Setup Commands

```
debugbundle setup [--agent <codex|claude-code|gemini-cli|muse-code|none>]... [--non-interactive] [--json]
debugbundle connect [--auth-file <path>] [--json]
debugbundle doctor [--check-relay] [--privacy] [--auth-file <path>] [--json]
debugbundle validate [--fix] [--json]
debugbundle ingest <file> --format <debugbundle-ndjson|php-error|apache-error|pino-json|go-slog-json> [--json]
debugbundle watch --log <file> --format <debugbundle-ndjson|php-error|apache-error|pino-json|go-slog-json> [--json]
debugbundle watch --cloud --log <file> --format <debugbundle-ndjson|php-error|apache-error|pino-json|go-slog-json> [--json]
debugbundle process [--json]
```

Agent-aware setup and repair follow [the agent setup contract](../spec/agent-aware-cli-setup.md): repeatable `--agent` selection, canonical `.agents/skills/debugbundle/`, selected native instruction blocks, Claude relative-link/bounded-copy discovery, and versioned ownership metadata. `doctor`/`validate` add `agent_setup` for declared selections; missing/stale/conflict/undiscoverable states are separate from profile validation. Repairs preserve user edits, profiles, connections, and unrelated skills. Legacy non-interactive runs do not infer vendors. `--agent none` removes only unchanged owned native integrations. No plugin or MCP installation is implicit.

Current local CLI setup behavior: `debugbundle setup [--agent <codex|claude-code|gemini-cli|muse-code|none>]... [--non-interactive] [--json]` is the single entrypoint that replaces the old `debugbundle init`. It detects mixed-runtime service roots, creates missing `profile.json` with `validation_status: "static-analysis-only"`, preserves an existing cloud connection or creates `.debugbundle/local/connection.json` (defaults to `"mode": "local-only"`), generates `.agents/skills/debugbundle/SKILL.md` per agentskills.io spec, manages `.gitignore` entries, and optionally appends a lightweight DebugBundle trigger section to `AGENTS.md`. The generated skill uses capability-first trigger language for runtime error/crash reporting, incident reporting/response, live-app and production monitoring, endpoint health checks, debug bundles, and product analytics, while explicitly limiting monitoring/observability claims to runtime failures, customer-facing incidents, and endpoint health. It teaches a runtime-evidence-gated investigation workflow: check incidents first for qualifying runtime, production, health-check, notification, webhook, or captured-artifact issues, but inspect source/tests first for deterministic local UI, layout, copy, calculation, refactor, or test-only issues unless runtime evidence is needed. It also covers profile validation, browser relay verification, incident resolution hygiene, and noise-management review using capture-rule suggestions or path-scoped client-error capture policy when repeated low-value incidents are supported by bundle evidence. In interactive TTY sessions it lets the operator choose which detected targets to prepare first; in non-interactive mode it keeps deterministic whole-repo defaults. When the repository already includes browser and backend SDK surfaces, setup either scaffolds deterministic relay insertion points (Fastify, Express, Next.js App Router) or emits runtime-specific relay guidance for shipped relay-capable runtimes. JSON output exposes `detected_services`, `selected_targets`, `relay_action`, and `relay_guidance` so agents can act on the same machine-readable state as the human-readable output.

Current local CLI connect behavior: `debugbundle connect` upgrades a local-only project to cloud-connected mode by reusing stored member auth, selecting or creating a cloud project from `.debugbundle/profile.json`, minting a new project token, and updating `.debugbundle/local/connection.json` to enable production cloud delivery while leaving `local`, `development`, and `staging` local-only by default. If member auth is missing and the terminal is interactive, `connect` invokes the same login chooser first and then resumes automatically. Existing local events and local incident state are NOT uploaded or rewritten.

Doctor metadata clarification (3 November 2026): ordinary stdio/OpenClaw doctor descriptions disclose their existing connected health/authentication reads. This backwards-compatible documentation correction allows only the two doctor descriptions in the parity check while preserving the historical fixture; input schemas, tool names, optional-approval policy and result shapes remain frozen. The separately hosted OpenAI catalog is unchanged.

Connected doctor diagnostics validate the saved cloud project before network dispatch, check unauthenticated `/health`, then verify saved member authentication using `GET /v1/incidents?limit=1&project_id=<encoded-connected-project>`. Missing/null/blank or invalid connected scope makes no request. Incident contents are validated and discarded, never returned in the diagnostic report. Local-only diagnostics make no cloud request. CLI, MCP and OpenClaw share this implementation.

Current local CLI doctor behavior validates the generated `.debugbundle/` scaffold, checks whether local CLI auth state is present and valid, and warns when `.debugbundle/profile.json` has a `debugbundle.last_reviewed_at` older than 30 days. `--check-relay` additionally inspects `.debugbundle/local/browser-relay-spool/` for undelivered spool files and reports their count and age. `--privacy` adds a deterministic first-run redaction preview built from a representative `request_event` with `response_status: 503`, showing the redacted field paths, omitted field paths (currently empty by default because default redaction replaces sensitive values in-place), retained incident-relevant metadata, a redacted sample payload, and whether the sample would create an incident. Delivered relay spool entries are tracked by `.events.json.delivered` sidecars written after successful cloud forwarding; files without that marker are treated as undelivered. Connected-mode cloud cache retention is maintained both opportunistically during explicit cloud cache activity and explicitly through the first shipped `debugbundle clean` path.

Current local CLI validate behavior checks the generated DebugBundle local files and validates `.debugbundle/profile.json` against the v1 profile schema. `--fix` safely recreates missing generated files (`.agents/skills/debugbundle/SKILL.md`, `.debugbundle/local/connection.json`) when they are absent, without overwriting existing files. It does not delete cached cloud artifacts; cache pruning now lives in `debugbundle clean` plus the existing opportunistic connected-mode cache maintenance path.

Current local CLI ingest behavior is `debugbundle ingest <file> --format <debugbundle-ndjson|php-error|apache-error|pino-json|go-slog-json> [--json]`. It parses supported log files into deterministic local `EventEnvelope[]` batches, derives a stable local `project_id` from `.debugbundle/profile.json`, writes the resulting batch atomically into `.debugbundle/local/events/`, and then invokes the existing local processing pipeline so bundles, reproductions, and `.debugbundle/local/state.json` stay aligned with SDK file-transport ingestion. `debugbundle-ndjson` accepts either the documented minimal NDJSON error shape or full event-envelope lines; `php-error` and `apache-error` currently target fatal/error incident extraction.

`debugbundle-ndjson` is the canonical structured interchange format. The CLI also accepts `php-error`, `apache-error`, `pino-json` and `go-slog-json`. File reads are bounded, per-record identity is independent of batch boundaries, and sanitized event batches keep the existing file format. Ingest stages all bounded batches before publishing any of them. The JSON summary keeps `event_file` and adds `event_files_written` when there is more than one file. Watch follows inode changes or truncation. [Format matrix and conversions](../spec/cli-log-formats.md)

Current local CLI watch behavior is `debugbundle watch --log <file> --format <debugbundle-ndjson|php-error|apache-error|pino-json|go-slog-json> [--json]`. It tails a supported log file from the current end-of-file, parses only newly appended complete records into the same deterministic local `EventEnvelope[]` shapes as `debugbundle ingest`, writes each appended batch into `.debugbundle/local/events/`, and invokes the existing local processing pipeline after each batch.

Current connected CLI watch behavior is `debugbundle watch --cloud --log <file> --format <debugbundle-ndjson|php-error|apache-error|pino-json|go-slog-json> [--json]`. It requires `.debugbundle/local/connection.json` to already be in connected mode with a production `cloud_base_url`, requires `DEBUGBUNDLE_PROJECT_TOKEN` in the environment, tails the supported log file from the current end-of-file, parses only newly appended complete records into the same deterministic `EventEnvelope[]` shapes as `debugbundle ingest`, and preflights each appended batch into final UTF-8 requests of at most 256 KiB, including the `{events}` wrapper and commas, before sending to `POST /v1/events` without local event files. Optional evidence can be reduced while retaining the latest primary; an unfit primary fails the command before that appended batch sends. Every chunk must acknowledge exactly its submitted count with no rejections/errors. Partial acceptance stops the command without claiming its unsent tail. Existing `events_ingested`/`batches_shipped` count acknowledged records/requests. Local `ingest` and local watch keep their existing file format.

Current local CLI clean behavior is `debugbundle clean [--events] [--bundles] [--all] [--older-than <Nd>] [--json]`. With no flags it applies the documented local retention policy: remove processed local event files older than 7 days, prune delivered browser relay spool files in `.debugbundle/local/browser-relay-spool/` older than 24 hours and undelivered spool files older than 7 days, trim `.debugbundle/local/state.json` to the most recent 50 local incidents while prioritizing resolved incidents for eviction, delete the evicted incidents' local bundle/reproduction artifacts, and prune cloud cache files older than 30 days since last access. Delivered relay spool entries are identified by `.events.json.delivered` sidecars; files without that sidecar are treated as undelivered. `--events` removes all processed event files up to the current watermark. `--bundles` scopes the command to cloud-cache pruning only, and `--older-than` requires `--bundles` and accepts day-based values like `30d`. `--all` resets runtime data to an empty state by clearing `.debugbundle/local/events/`, `.debugbundle/local/browser-relay-spool/`, `.debugbundle/bundles/local/`, `.debugbundle/bundles/cloud/`, and rewriting `.debugbundle/local/state.json`, while preserving generated config such as `.debugbundle/profile.json`, `.debugbundle/local/connection.json`, and the managed agent-skill scaffold.

Current local CLI process behavior is `debugbundle process [--json]`. It reads batch files from `.debugbundle/local/events/`, validates and classifies envelopes through `event-normalizer`, groups local incidents by `fingerprint + environment + service`, writes deterministic bundle artifacts to `.debugbundle/bundles/local/`, writes deterministic reproduction artifacts to `.debugbundle/bundles/local/reproductions/`, and persists the authoritative local incident index plus processing watermark in `.debugbundle/local/state.json`. JSON mode returns processed file/event/incident counts with per-service incident totals. When no event files are newer than the watermark, the command exits `0` and reports `No new events to process.`

### 2.3 Verification Commands

```
debugbundle verify local [--json]
debugbundle verify cloud --project-id <id> [--trigger-5xx | --trigger-4xx <400-499> | --expect-app-event] [--service <name>] [--environment <name>] [--trace-id <id>] [--request-id <id>] [--max-age-minutes <n>] [--auth-file <path>] [--json]
debugbundle smoke [--json]
```

Current local CLI verify behavior is `debugbundle verify local [--json]`. It validates `.debugbundle/profile.json`, synthesizes a local incident-signal batch in `.debugbundle/local/events/`, runs the existing local `debugbundle process` pipeline, confirms that local incident state now contains the synthetic incident, and reads the generated local bundle artifact from `.debugbundle/bundles/local/`. No cloud auth, access token, or project token is required.

Cloud CLI verify behavior is `debugbundle verify cloud --project-id <id> [--trigger-5xx | --trigger-4xx <400-499> | --expect-app-event] [--service <name>] [--environment <name>] [--trace-id <id>] [--request-id <id>] [--max-age-minutes <n>] [--auth-file <path>] [--json]`. Without an active trigger flag, it reuses stored member auth, performs passive verification through the retrieval API, and confirms that the latest incident matching the requested project/service/environment filters has a `last_seen_at` inside the verification window (default `15` minutes). With `--trigger-5xx`, it creates a temporary verification project token, sends a synthetic `request_event` with `response_status: 503` through the real `POST /v1/events` ingestion endpoint, revokes the temporary token, polls incident retrieval, and fetches bundle status. With `--trigger-4xx <status>`, it runs the same real-ingestion proof path using the provided `4xx` status and succeeds only when the target project configuration promotes that status into immediate incident creation. With `--expect-app-event`, it waits for a real SDK-driven incident from the requested app surface and uses `service`, `environment`, `trace_id`, and `request_id` hints to match the hosted bundle deterministically. Synthetic trigger modes and `--expect-app-event` are mutually exclusive. The current scaffold defaults `environment` to `production`, returns setup-style JSON output, and reports auth/config failures separately from passive, synthetic, or app-event verification failures.

Active `verify cloud --trigger-5xx --json`, `verify cloud --trigger-4xx <status> --json`, and app-driven `verify cloud --expect-app-event --json` include a `verification` object:

```json
{
  "mode": "active_5xx | active_4xx",
  "accepted_event_count": 1,
  "incident_id": "inc_123",
  "bundle_status": "ready | pending | unknown",
  "classification_reason": {
    "kind": "request_failure",
    "description": "request_event response_status=503 matched the immediate request failure incident rule",
    "event_type": "request_event",
    "event_class": "incident_signal",
    "matched_policy": "immediate request failures bypass capture_request_events suppression for the active preset"
  },
  "suggested_next_command": "debugbundle inspect inc_123 --source cloud"
}
```

Current smoke CLI behavior is `debugbundle smoke --project-id <id> [--service <name>] [--environment <name>] [--max-age-minutes <n>] [--auth-file <path>] [--json]`. It is a lightweight orchestration layer over the current local and cloud verification commands: it runs both deterministically, summarizes them as `local-verification` and `cloud-verification` checks, aggregates child warnings/errors, and returns the shared setup/verification JSON schema. Exit-code precedence is preserved for validation (`4`) and auth/config (`2`) failures surfaced by either child verification path.

### 2.3a Setup/Verification JSON Output Schema

All setup and verification commands with `--json` must return:

```json
{
  "status": "healthy | warning | error",
  "checks": [
    { "name": "<check_name>", "status": "ok | warning | missing | error", "message": "<detail>" }
  ],
  "warnings": ["<string>"],
  "errors": ["<string>"],
  "suggested_actions": ["<string>"],
  "auto_fix_available": true | false
}
```

### 2.4 Data Commands

```
debugbundle incidents [--source <local|cloud>] [--project-id <id>] [--environment <env>] [--service <name>] [--status <active|open|resolved|regressed|all>] [--severity <level>] [--first-seen-after <ISO8601>] [--attention-after <ISO8601>] [--cursor <cursor>] [--limit <n>] [--json]
debugbundle incidents trends [--project-id <uuid>] [--timezone <IANA-zone>] [--auth-file <path>] [--json]
debugbundle inspect <incident-id> [--source <local|cloud>] [--json]
debugbundle resolve <incident-id> [incident-id ...] [--source <local|cloud>] [--json]
debugbundle reopen <incident-id> [incident-id ...] [--source <local|cloud>] [--json]
debugbundle bundle <incident-id> [--source <local|cloud>] [--json]
debugbundle logs <incident-id> [--level <level>] [--cursor <cursor>] [--limit <n>] [--json]
debugbundle reproduce <incident-id> [--source <local|cloud>] [--json]
debugbundle services [--json]
debugbundle analytics summary --project <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--granularity <hour|day>] [--service <name>] [--environment <name>] [--limit <n>] [--include-series] [--auth-file <path>] [--json]
debugbundle analytics routes --project-id <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics devices --project-id <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics referrers --project-id <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics actions --project-id <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics funnels --project-id <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics funnel <funnel-key> --project-id <id> [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics journeys --project-id <id> [--route <path>] [--funnel <key>] [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--json]
debugbundle analytics journey-samples list --project-id <id> [--service <name>] [--environment <name>] [--tag <tag>] [--cursor <cursor>] [--limit <n>] [--json]
debugbundle analytics journey-samples get <sample-id> --project-id <id> [--json]
debugbundle analytics opportunities (--project-id <id> | --all-projects) [--status <open|resolved|snoozed|all>] [--kind <kind>] [--cursor <cursor>] [--limit <n>] [--json]
debugbundle analytics opportunity get <opportunity-id> --project-id <id> [--json]
debugbundle analytics bundle list (--project-id <id> | --all-projects) [--status <all|pending|running|completed|failed>] [--kind <kind>] [--cursor <cursor>] [--limit <n>] [--json]
debugbundle analytics bundle create --project-id <id> --kind <kind> [--opportunity-id <id>] [--funnel <key>] [--route <path>] [--incident-id <id>] [--deploy-id <id>] [--from <ISO8601>] [--to <ISO8601>] [--last <duration>] [--filters-json <json>] [--json]
debugbundle analytics bundle get <bundle-generation-id> --project-id <id> [--json]
```

`debugbundle incidents` defaults to `--status active` so the CLI shows incidents that need attention (`open` or `regressed`). Use `--status all` to omit the status filter and include resolved incidents.

Current local CLI retrieval behavior: when `.debugbundle/local/connection.json` is configured with `"mode": "local-only"`, `debugbundle incidents`, `debugbundle inspect`, `debugbundle resolve`, `debugbundle reopen`, `debugbundle bundle`, and `debugbundle reproduce` read `.debugbundle/local/state.json`, `.debugbundle/bundles/local/`, and `.debugbundle/bundles/local/reproductions/` directly without requiring `debugbundle login`. Local incident listing preserves the machine-readable `{ incidents, next_cursor }` shape and applies `project_id`, `environment`, `service`, `status`, `severity`, `first_seen_after` / `--first-seen-after`, `attention_after` / `--attention-after`, `cursor`, and `limit` filters against the local incident index.

Connected incident-list project scope (CLI, MCP and OpenClaw): when no explicit
project is supplied, cloud requests use the connection's `cloud_project_id`,
including every pagination request and explicit cloud-source reads. Explicit
`--project-id` / `projectId` takes precedence. This cloud default does not filter
out the workspace's local evidence. A connected configuration missing a nonblank
string project ID returns `invalid_local_connection_config` before listing cloud
incidents; select the intended project explicitly or repair the connection.
Unconnected account-wide member reads remain supported. API member authorization
and public CLI/MCP tool schemas are unchanged.

Current connected-mode retrieval behavior: when `.debugbundle/local/connection.json` is configured as `"connected"`, `debugbundle incidents` now merges matching local and cloud incidents by default, preserves `cursor` / `limit` pagination after the merged sort order is applied, and annotates cloud-backed incident payloads with `source: "cloud"` so origin is explicit in both human and JSON output. `--source local` and `--source cloud` still narrow the same commands to a single store. `debugbundle inspect`, `debugbundle resolve`, `debugbundle reopen`, `debugbundle bundle`, and `debugbundle reproduce` now probe the local store first and then fall back to cloud. When multiple cloud-backed incident ids are passed to `debugbundle resolve` or `debugbundle reopen`, the CLI collapses them into one hosted bulk mutation request while keeping local incidents on the existing local-state path. When `debugbundle bundle` or `debugbundle reproduce` fetches from cloud, the returned payload is also written to `.debugbundle/bundles/cloud/<incident-id>.bundle.json` or `.debugbundle/bundles/cloud/reproductions/<incident-id>.reproduction.json`, overwriting the cached snapshot on later explicit fetches; cloud resolve and cloud reopen rewrite cached status fields when a cached copy exists, and the same explicit cloud cache activity prunes `.debugbundle/bundles/cloud/` entries older than 30 days since last access.

When cloud retrieval returns `retrieval_api_error: 200:invalid_response_shape`, the CLI should include an update hint because the most common cause is an older installed CLI parsing a newer cloud response shape.

Current local CLI retrieval limitation: `debugbundle logs` still requires the authenticated cloud path in the current implementation; local log projection is not part of this slice.

Analytics CLI commands are hosted/self-host API-backed commands. They require access-token auth, return the same JSON shapes as the analytics API, and must not read local raw analytics files directly in V1. Raw analytics objects, retained journey samples, and expired aggregate rollup rows are removed by the shared retention cleanup path according to project analytics retention settings; in-window aggregate rollups remain the normal query source. Human output should prioritize compact tables and summaries; `--json` returns the raw machine-readable API payload for agents.

### 2.5 Alert Commands

```
debugbundle alert list --project-id <id> [--limit <n>] [--include-scope <true|false>] [--include-environments <true|false>] [--auth-file <path>] [--json]
debugbundle alert coverage --project-id <id> --service <name> --environment <name> --severity <level> [--availability <true|false>] [--json]
debugbundle alert groups --project-id <id> [--limit <n>] [--cursor <cursor>] [--auth-file <path>] [--json]
debugbundle alert group <direct|email_digest> <group-id> --project-id <id> [--limit <n>] [--cursor <cursor>] [--auth-file <path>] [--json]
debugbundle alert create --project-id <id> --channel <channel> --condition <condition> [--service-id <id>] [--environments-json <array>] [--severity-min <level>] [--severity-lifecycle-scope <new_incident|incident_regressed|both>] [--cooldown <seconds>] --config-json <json> [--is-enabled <true|false>] [--auth-file <path>] [--json]
debugbundle alert update <alert-id> --project-id <id> [--service-id <id|null>] [--channel <channel>] [--condition <condition>] [--environments-json <array>] [--severity-min <level|null>] [--severity-lifecycle-scope <new_incident|incident_regressed|both|null>] [--cooldown <seconds>] [--config-json <json|null>] [--rotate-signing-secret <true|false>] [--is-enabled <true|false>] [--project-scope current_project] [--auth-file <path>] [--json]
debugbundle alert delete <id> --project-id <id> [--auth-file <path>] [--json]
```

Current alert CLI behavior is a thin adapter over the alert HTTP client in `packages/alert-client`, reusing stored member auth after `debugbundle login` and forwarding JSON output without duplicating transport logic. `alert create` requires `--config-json` with a channel-specific object, and `alert update` accepts `null` clears for `service_id`, `severity_min`, or `config`. `--cooldown` maps to API `cooldown_seconds`, uses seconds, accepts `0` to disable notification suppression, and accepts positive values up to `604800` (7 days). Slack alert configs can use either `{"webhook_url":"..."}` or `{"slack_destination_id":"uuid"}`.

### 2.6 Webhook Commands

```
debugbundle webhook list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]
debugbundle webhook create --project-id <id> --url <url> --event <event[,event]> [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type[,type]>] [--verification <true|false>] [--is-enabled <true|false>] [--auth-file <path>] [--json]
debugbundle webhook update <id> --project-id <id> [--url <url>] [--event <event[,event]>] [--filters-json <json>] [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type[,type]>] [--verification <true|false>] [--is-enabled <true|false>] [--auth-file <path>] [--json]
debugbundle webhook delete <id> --project-id <id> [--auth-file <path>] [--json]
debugbundle webhook test <id> --project-id <id> [--event <bundle.created|bundle.updated|bundle.reopened|bundle.resolved|verification.passed|verification.failed|improvement_bundle.created|incident.spike_detected>] [--auth-file <path>] [--json]
debugbundle webhook deliveries <id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]
debugbundle webhook retry <id> <delivery-id> --project-id <id> [--auth-file <path>] [--json]
```

Current webhook CLI behavior is a thin adapter over the webhook HTTP client in `packages/webhook-client`, reusing stored member auth after `debugbundle login` and forwarding JSON output without duplicating transport logic. Multi-value flags (`--event`, `--environment`, `--service`, `--bundle-type`) accept comma-separated values.

`webhook update --filters-json '{}'` explicitly clears all filters. A nonempty
JSON object replaces the filter object. It is validated with the shared webhook
filter schema and cannot be combined with individual filter flags. Omitting all
filter options preserves existing filters. Individual filter flags retain their
existing replacement semantics and may be used together.

### 2.7 Slack Commands

```
debugbundle slack list --project-id <id> [--auth-file <path>] [--json]
debugbundle slack connect-url --project-id <id> [--return-to </projects/...>] [--auth-file <path>] [--json]
debugbundle slack test <destination-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle slack delete <destination-id> --project-id <id> [--auth-file <path>] [--json]
```

Current Slack CLI behavior is a thin adapter over `packages/slack-client`. `slack connect-url` returns the browser OAuth handoff URL, `slack list` exposes reusable connected destinations for a project organization, `slack test` sends a test message to the selected destination, and `slack delete` remains available after downgrade to remove a destination once no alert rules or weekly reports still reference it.

### 2.8 Weekly Report Commands

```
debugbundle weekly-report list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]
debugbundle weekly-report create --project-id <id> --channel <email|slack> --day-of-week <day> --hour-of-day <0-23> --timezone <iana> --config-json <json> [--is-enabled <true|false>] [--auth-file <path>] [--json]
debugbundle weekly-report update <channel-id> [--day-of-week <day>] [--hour-of-day <0-23>] [--timezone <iana>] [--config-json <json>] [--is-enabled <true|false>] [--auth-file <path>] [--json]
debugbundle weekly-report delete <channel-id> [--auth-file <path>] [--json]
```

Current weekly report CLI behavior is a thin adapter over the weekly report HTTP client in `packages/weekly-report-client`, reusing stored member auth after `debugbundle login` and forwarding JSON output without duplicating transport logic. Slack weekly-report configs accept either `{"webhook_url":"..."}` or `{"slack_destination_id":"uuid"}` in `--config-json`; preserved Slack weekly-report channels remain listed while paused after downgrade.

### 2.9 Profile Commands

```
debugbundle profile validate [--json]
debugbundle profile show [--json]
debugbundle profile sync
```

Current local `debugbundle profile validate` behavior validates `.debugbundle/profile.json` and reports field-path errors for missing or invalid required schema fields.

### 2.10 Analysis Commands

```
debugbundle analyze [--type failure|improvement|performance] [--local] [--json]
```

Current local `debugbundle analyze` behavior reads `.debugbundle/bundles/local/`, `.debugbundle/profile.json`, and repository source files discovered from the profile's service paths, then emits a deterministic bundle analysis artifact. The current implementation supports `--type improvement` for local analysis, uses the recipe contract at `.agents/skills/debugbundle/assets/schemas/improvement-analysis.json`, returns exit code `3` when no local bundles are available, and returns exit code `4` for unsupported local analysis types or invalid local profile state.

### 2.11 Probe Commands (Remote Activation — Solo+ Only)

```
debugbundle probe activate <project-id> --label-pattern <pattern> [--service <name>] [--environment <name>] [--ttl-seconds <n>] [--trigger-ttl-seconds <n>] [--sdk-project-id <issuer-id>] [--auth-file <path>] [--json]
debugbundle probe list <project-id> [--auth-file <path>] [--json]
debugbundle probe deactivate <project-id> <activation-id> [--auth-file <path>] [--json]
```

These commands manage remote probe activations. `probe activate` remains a Solo+ mutation, `probe list` stays readable on Free after downgrade, and `probe deactivate` remains available as cleanup for preserved activations. Always-on probes require no CLI commands — they operate automatically in the SDK.

### 2.11a Health Check Commands

```
debugbundle health checks list --project-id <id> [--limit <n>] [--auth-file <path>] [--json]
debugbundle health checks get <check-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle health checks create --project-id <id> --name <name> --url <url> --interval-seconds <n> [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--failure-threshold <n>] [--recovery-threshold <n>] [--environment <name>] [--incident-severity <medium|high|critical>] [--service <name|null>] [--enabled <true|false>] [--auth-file <path>] [--json]
debugbundle health checks update <check-id> --project-id <id> [--name <name>] [--url <url>] [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--interval-seconds <n>] [--failure-threshold <n>] [--recovery-threshold <n>] [--environment <name>] [--incident-severity <medium|high|critical>] [--service <name|null>] [--enabled <true|false>] [--auth-file <path>] [--json]
debugbundle health checks delete <check-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle health checks test --project-id <id> --url <url> [--method <GET|HEAD>] [--expected-status-min <code>] [--expected-status-max <code>] [--timeout-ms <n>] [--auth-file <path>] [--json]
debugbundle health checks results <check-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]
debugbundle health checks daily-rollups <check-id> --project-id <id> [--limit <n>] [--auth-file <path>] [--json]
```

These commands manage hosted health checks without requiring SDK changes. Read commands are available to any authorized project member. Create, update, delete, and test require owner/admin authorization. `health checks test` is side-effect-free and does not create incidents or retained history. Passing `--service null` during create or update clears the optional service label.

### Hosted Availability Maintenance

Allowlisted operators use `/internal/maintenance` or the supported `GET/POST /v1/operator/availability-maintenance` and `POST /v1/operator/availability-maintenance/{id}/end` routes. Each window stores its reason and operator identities. CLI and ordinary MCP require the bound short-lived maintenance proof issued in a verified email-code session. Operators can end an active window early. The deadline ends it automatically. Before activation, qualify compatible workers, since the storage boundary rejects in-window writes from older workers.

```sh
debugbundle health maintenance list --operator-proof-file <path>
debugbundle health maintenance start --operator-proof-file <path> --expires-at <iso-time> --reason <reason>
debugbundle health maintenance end <window-id> --operator-proof-file <path>
```

The corresponding ordinary MCP tools are `list_availability_maintenance_windows`, `start_availability_maintenance_window` and `end_availability_maintenance_window`. Health check list and detail reads accept `include_maintenance=true` for active maintenance and pending verification. Results accept it for the private window ID, and daily rollups accept it for the excluded count. The CLI and ordinary MCP request these fields and retry the predecessor projection when the API rejects the new query. Public status and owner preview accept the same query option and expose safe aggregate flags and counts only.

### 2.12 Capture Policy Commands

```
debugbundle capture-policy get [--project <id>] [--json]
debugbundle capture-policy 404-suggestions --project <id> [--auth-file <path>] [--json]
debugbundle capture-policy set [--project <id>] --preset <minimal|balanced|investigative> [--json]
debugbundle capture-policy set [--project <id>] --override capture_logs=warning --override capture_request_events=failures_only [--json]
debugbundle capture-policy set [--project <id>] --override capture_diagnostic_context=<true|false|null> [--json]
debugbundle capture-policy set [--project <id>] --client-error-incidents <preset-default|none|recommended|custom> [--client-error-statuses <401,403,...>] [--client-error-path-rule <404=/checkout/*@GET,POST>] [--client-error-path-rules-json <json>] [--json]
debugbundle capture-policy set [--project <id>] --noise-shield <key=true|false|null> [--noise-shield-json <json|null>] [--json]
```

`capture-policy get` displays the project's current resolved policy, resolved Noise Shield toggles with 7-day filtered stats, and raw override semantics for client error incidents. `capture-policy set` updates the preset, individual override fields via `--override key=value` (use `null` to clear an override), built-in Noise Shield toggles via repeatable `--noise-shield <key=true|false|null>` or `--noise-shield-json <json|null>`, and dedicated client-error incident mode flags shown above. `--client-error-path-rule` promotes a specific `4xx` status and path pattern without promoting that status globally. Owner/admin only.

### 2.12a Capture Rule Commands

```
debugbundle capture-rule list --project-id <id> [--auth-file <path>] [--json]
debugbundle capture-rule suggest <incident-id> [--auth-file <path>] [--json]
debugbundle capture-rule create-from-suggestion <incident-id> --suggestion-id <id> [--name <name>] [--description <text>] [--enabled <true|false>] [--expires-at <ISO8601>] [--auth-file <path>] [--json]
debugbundle capture-rule create --project-id <id> --name <name> --action <demote|sample|drop> --matcher-json <json> [--description <text>] [--enabled <true|false>] [--sample-rate <0-1>] [--sample-event-class <preserve|context>] [--expires-at <ISO8601>] [--auth-file <path>] [--json]
debugbundle capture-rule update <rule-id> --project-id <id> [--name <name>] [--description <text>] [--enabled <true|false>] [--action <demote|sample|drop>] [--matcher-json <json>] [--sample-rate <0-1>] [--sample-event-class <preserve|context>] [--expires-at <ISO8601|null>] [--project-scope <current_project>] [--auth-file <path>] [--json]
debugbundle capture-rule delete <rule-id> --project-id <id> [--auth-file <path>] [--json]
```

`capture-rule suggest` exposes the deterministic incident suggestion surface without mutating project state. `capture-rule create-from-suggestion` applies one of those suggestions with optional local overrides like `name`, `description`, or `expires-at`. Direct `create/update/delete` remain the explicit project-management surface and require owner/admin authorization.

`capture-rule update --expires-at null` clears an existing expiry by sending JSON
`null`; an ISO8601 value replaces it and omission preserves it. Creation continues
to use an optional ISO8601 expiry and defaults to no expiry.

### 2.13 Improvement Settings Commands

```
debugbundle improvements list [--project-id <id>] [--environment <name>] [--service <name>] [--status <status>] [--severity <level>] [--kind <kind>] [--cursor <cursor>] [--limit <n>] [--json]
debugbundle improvements get <improvement-id> [--json]
debugbundle improvements bundle <improvement-id> --project-id <id> [--json]
debugbundle improvements resolve <improvement-id> [--json]
debugbundle improvements reopen <improvement-id> [--json]
debugbundle improvements snooze <improvement-id> --until <ISO8601> [--json]
debugbundle improvements settings get --project <id> [--json]
debugbundle improvements settings set --project <id> [--enabled <true|false>] [--sensitivity <high_confidence|balanced|verbose>] [--json]
```

`improvements list/get/bundle/resolve/reopen/snooze` are the hosted improvement-management surface and map directly to the corresponding improvement retrieval routes. `improvements settings get` displays project-backed hosted improvement automation settings plus a capability-derived `cloud_automation_available` flag. `improvements settings set` updates the enabled flag and/or sensitivity mode. Owner/admin only; Free-tier projects receive `upgrade_required`.

### 2.14 Billing Commands

```
debugbundle billing get [--json]
debugbundle billing trial start --plan <solo|team|business> [--json]
debugbundle billing trial switch --plan <solo|team|business> [--json]
debugbundle billing capacity increase --target-additional-capacity-units <n> [--json]
debugbundle billing capacity schedule-reduction --target-additional-capacity-units <n> [--json]
debugbundle billing capacity cancel-reduction [--json]
```

`billing get` retrieves the organization's billing summary, plan state, trial state, active-project counts, capacity units, and allowance metrics. Requires owner-scoped access token authentication.

`billing trial start --plan <solo|team|business>` starts an eligible 14-day no-card trial and returns the updated billing summary. `billing trial switch --plan <solo|team|business>` switches tiers during an active 14-day trial without resetting the deadline (running downgrade cleanup when stepping down). During an active trial, Stripe checkout remains browser-only; the CLI reports `trial_conversion_required` and directs the operator to the billing page when capacity changes require paid conversion first.

`billing capacity increase --target-additional-capacity-units <n>` immediately increases the additional capacity-unit count to `<n>` via Stripe subscription update with proration. Target must be greater than current additional purchased units. Fails if a pending scheduled reduction exists.

`billing capacity schedule-reduction --target-additional-capacity-units <n>` schedules a reduction of additional capacity units to `<n>` at the next billing period boundary via Stripe subscription schedule. Target must be less than current additional purchased units.

`billing capacity cancel-reduction` cancels a pending scheduled capacity reduction, keeping the current purchased quantity.

All billing commands require a stored access token with owner role. The `--json` flag outputs machine-readable JSON.

`analyze` reads local bundles from `.debugbundle/bundles/local/`, the project profile, and relevant source code. It generates an analysis bundle following the bundle schema. The `--local` flag is implied when running without cloud credentials. The skill layer (`.agents/skills/debugbundle/assets/schemas/`) provides structured analysis recipes that the user's AI agent follows to produce the analysis.

### 2.14 Project Commands

```
debugbundle project list [--limit <n>] [--auth-file <path>] [--json]
debugbundle project create --name <name> --slug <slug> [--environment-default <env>] [--auth-file <path>] [--json]
debugbundle project update <project-id> [--name <name>] [--slug <slug>] [--environment-default <env>] [--auth-file <path>] [--json]
debugbundle project delete <project-id> [--auth-file <path>] [--json]
```

`project list` lists both owned and shared projects visible to the authenticated member and includes relationship metadata such as `effective_role`, `owner_email`, and owner-visible `sharing_state`. `project create` creates a new owned project with the given name and slug. `project update` modifies existing project attributes for an accessible project. `project delete` permanently removes a project (owner-only). All require access token authentication.

### 2.15 Project Member Commands

```
debugbundle project members list --project-id <id> [--auth-file <path>] [--json]
debugbundle project members invites --project-id <id> [--auth-file <path>] [--json]
debugbundle project members invite --project-id <id> --email <email> --role <admin|member> [--auth-file <path>] [--json]
debugbundle project members cancel-invite <invite-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle project members resend-invite <invite-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle project members update-role <user-id> --project-id <id> --role <admin|member> [--auth-file <path>] [--json]
debugbundle project members remove <user-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle project members leave --project-id <id> [--auth-file <path>] [--json]
```

`project members list` lists the owner and collaborators for one project. `project members invites` lists pending invitations for that project. `project members invite` sends a collaborator invitation to the specified email (Team or Business). `project members cancel-invite` cancels a pending invitation. `project members update-role` changes a collaborator's role. `project members remove` removes another collaborator from the project. `project members leave` removes the authenticated collaborator's own membership from that project. Member removal and self-leave remove only that collaborator's project-scoped automation resources for that project, such as alert rules, webhooks, and GitHub dispatch rules; other project resources remain. Listing is available to any authorized project member, while invite visibility and management remain owner/admin-only.

### 2.16 GitHub Commands

```
debugbundle github disconnect [--auth-file <path>] [--json]
debugbundle github status [--project-id <id>] [--auth-file <path>] [--json]
debugbundle github repos [--project-id <id>] [--auth-file <path>] [--json]
debugbundle github repo set <owner/repo> --project-id <id> [--auth-file <path>] [--json]
debugbundle github repo remove --project-id <id> [--auth-file <path>] [--json]
debugbundle github rules --project-id <id> [--auth-file <path>] [--json]
debugbundle github rules create --project-id <id> --name <name> --event <event[,event]> [--environment <env[,env]>] [--service <svc[,svc]>] --severity-min <level> --bundle-type <type> [--incident-status <status>] [--cooldown <seconds>] [--enabled <true|false>] [--auth-file <path>] [--json]
debugbundle github rules update <rule-id> --project-id <id> [--name <name>] [--event <event[,event]>] [--environment <env[,env]>] [--service <svc[,svc]>] [--severity-min <level>] [--bundle-type <type>] [--incident-status <status>] [--cooldown <seconds>] [--enabled <true|false>] [--auth-file <path>] [--json]
debugbundle github rules delete <rule-id> --project-id <id> [--auth-file <path>] [--json]
debugbundle github deliveries [--project-id <id>] [--status <status>] [--limit <n>] [--auth-file <path>] [--json]
debugbundle github deliveries retry <delivery-id> [--project-id <id>] [--auth-file <path>] [--json]
```

`github disconnect` removes the installation connection for the caller's active organization and cascades its project repository assignments. It requires the organization owner, remains available after downgrade, accepts no project override, and does not uninstall the App on GitHub. Ordinary/local-auth MCP and OpenClaw expose the same operation as `disconnect_github_installation`. Installation and reconnect remain dashboard browser handoffs: the callback requires the signed state cookie issued in that browser; automation must not return a bare installation URL or weaken that check.

`github status` shows the organization's GitHub App installation status and any assigned repo for the current project. `github repos` lists repositories available to the installation for owner/admin callers. `github repo set` assigns a primary repo to the project for owner/admin callers. `github rules create` is available to any authorized collaborator on an eligible shared project, while rule update/delete and delivery retry obey creator ownership for plain members. `github deliveries` lists recent delivery history for a project, and `github deliveries retry` retries a failed delivery within that project scope when the caller owns the underlying rule or has admin rights. Multi-value flags (`--event`, `--environment`, `--service`) accept comma-separated values. Eligibility is determined from the target project's owner plan, not the acting collaborator's personal plan.

`github status` exits successfully before an App is connected or a project repository is assigned. In JSON output, `installation` is `null` when unconnected and `repo` is present when the requested project has an assignment.

Incident/improvement lifecycle mutations can return an explicit `mutation_outcome_unconfirmed` error when the client cannot confirm the result after dispatch (unreadable HTTP success, transport failure, or HTTP 5xx). CLI JSON error output has `error`, `outcome: "unknown"`, `retry_safe: false`, and a fixed `message`; it retains exit code 1 and the existing error stream. Ordinary MCP preserves the same code and no-retry guidance. Never automatically repeat the write; use a read to check current state first. A confirmed cloud lifecycle result remains successful if only the optional local cache fails; CLI/MCP attach the fixed incident field `cache_warning: "cloud_cache_update_unavailable"`. This does not alter the hosted read-only OpenAI catalog.

Doctor exits 1 when its structured report has `status: "error"`; healthy and warning-only reports still exit 0. Its JSON report shape is unchanged. `--auth-file <path>` selects an explicit saved login.

### Exit Codes

| Code | Meaning            |
| ---- | ------------------ |
| 0    | Success            |
| 1    | General failure    |
| 2    | Auth/config error  |
| 3    | Resource not found |
| 4    | Validation error   |

---

## 3. MCP Tool Interface

Codex developer distribution: `.agents/plugins/marketplace.json` exposes `debugbundle-codex@debugbundle` from `plugins/debugbundle-codex`. It starts the pinned stdio package with `--local-auth` and a self-contained skill. This opt-in profile removes `bearerToken` from tool inputs, rejects unknown fields, preserves other input constraints, and injects environment member auth or saved CLI auth. Tools requiring member auth fail with `mcp_tool_error:auth_state_missing` before the API request when neither is available. Default stdio authentication precedence and tool contracts below remain unchanged. Direct Codex MCP configuration is an alternative. Local tools use the server process working directory, not a per-call `cwd` argument. The developer plugin has independent semver and does not modify the hosted OpenAI projection or its publication status. See `codex-developer-integration.md` (archived in `debugbundle-cloud`).

Claude Code distribution: `.claude-plugin/marketplace.json` registers `debugbundle@debugbundle` from `apps/mcp/claude-code/debugbundle`. Plugin 1.10.0 opts into the same local-auth profile through its pinned MCP 1.10.0 command. Its optional `member_token` and `api_url` settings still map to server environment values; blank settings fall back to CLI auth. Updating this plugin does not alter the default stdio schema or other agent packages. Installation, update and removal are covered by `/docs/mcp/claude-code/`.

Package: `apps/mcp/`

Install surface: `@debugbundle/mcp` publishes a standalone stdio MCP server with the `debugbundle-mcp` bin. External MCP clients should invoke it with `npx @debugbundle/mcp` or a global `debugbundle-mcp` install. The package ships MCP Registry metadata in `apps/mcp/server.json`, and npm ownership verification uses `mcpName: "com.debugbundle/mcp"` in `apps/mcp/package.json`. The server resolves hosted auth in this order: explicit per-tool `bearerToken`, `DEBUGBUNDLE_MEMBER_TOKEN` from the MCP server environment, then CLI auth state from `~/.debugbundle/auth.json`. `DEBUGBUNDLE_API_URL` may override the default `https://api.debugbundle.com` endpoint for self-hosted or non-production environments.

Discovery surface: `apps/mcp/clawhub/debugbundle/SKILL.md` is the portable Agent Skill source published to ClawHub and Smithery Skills. Its frontmatter description, the MCP package/registry descriptions used by Claude and other MCP clients, and the OpenClaw package/manifest descriptions must stay aligned around truthful capability-first language. The release verifier checks configured ClawHub capability queries and maximum ranks after publication; exact-slug availability is not sufficient evidence of discoverability.

For a coordinated portable-skill release, its exact MCP and CLI installer pins
must match the selected package versions in the core manifests. Publish those
packages before the skill. Historical immutable skill archives retain their
original pins; new publication must not carry stale installer versions forward.

### 3.1 Core Tools

```
debugbundle_list_incidents    → same result as GET /v1/incidents (including `next_cursor`)
debugbundle_get_incident      → same result as GET /v1/incidents/{id}
debugbundle_resolve_incident  → same result as POST /v1/incidents/{id}/resolve for cloud incidents; local state mutation for local incidents
debugbundle_resolve_incidents → same result as POST /v1/incidents/resolve for cloud incidents; local state mutations per incident for local incidents
debugbundle_reopen_incident   → same result as POST /v1/incidents/{id}/reopen for cloud incidents; local state mutation for local incidents
debugbundle_reopen_incidents  → same result as POST /v1/incidents/reopen for cloud incidents; local state mutations per incident for local incidents
debugbundle_get_bundle        → same result as GET /v1/incidents/{id}/bundle
debugbundle_get_logs          → same result as GET /v1/logs
debugbundle_get_reproduction  → same result as GET /v1/incidents/{id}/reproduction
debugbundle_list_services     → same result as GET /v1/services
debugbundle_get_usage_summary → same result as GET /v1/analytics/summary
debugbundle_get_route_metrics → same result as GET /v1/analytics/routes
debugbundle_get_device_breakdown → same result as GET /v1/analytics/devices
debugbundle_get_referrer_metrics → same result as GET /v1/analytics/referrers
debugbundle_get_action_metrics → same result as GET /v1/analytics/actions
debugbundle_list_funnel_metrics → same result as GET /v1/analytics/funnels
debugbundle_get_funnel_analysis → same result as GET /v1/analytics/funnels/{key}
debugbundle_get_journey_patterns → same result as GET /v1/analytics/journey-patterns
debugbundle_list_analytics_journey_samples → same result as GET /v1/analytics/journey-samples
debugbundle_get_analytics_journey_sample → same result as GET /v1/analytics/journey-samples/{id}
debugbundle_get_analytics_settings → same result as GET /v1/projects/{id}/analytics-settings
debugbundle_update_analytics_settings → same result as PATCH /v1/projects/{id}/analytics-settings
debugbundle_list_analytics_opportunities → same result as GET /v1/analytics/opportunities
debugbundle_get_analytics_opportunity → same result as GET /v1/analytics/opportunities/{id}
debugbundle_list_analytics_bundles → same result as GET /v1/analytics/bundles
debugbundle_generate_analytics_bundle → same result as POST /v1/analytics/bundles
debugbundle_get_analytics_bundle → same result as GET /v1/analytics/bundles/{id}
debugbundle_list_alerts          → same result as `GET /v1/alerts`
debugbundle_list_alert_groups   → same result as `GET /v1/alert-groups`
debugbundle_get_alert_group     → same result as `GET /v1/alert-groups/{kind}/{id}`
debugbundle_create_alert         → same result as `POST /v1/alerts`
debugbundle_update_alert         → same result as `PATCH /v1/alerts/{id}`
debugbundle_delete_alert         → same result as `DELETE /v1/alerts/{id}`
debugbundle_list_slack_destinations    → same result as `GET /v1/projects/{id}/slack/destinations`
debugbundle_get_slack_connect_url      → same result as `GET /v1/slack/app/install-url`
debugbundle_test_slack_destination     → same result as `POST /v1/projects/{id}/slack/destinations/{destinationId}/test`
debugbundle_delete_slack_destination   → same result as `DELETE /v1/projects/{id}/slack/destinations/{destinationId}`
debugbundle_list_weekly_report_channels   → same result as `GET /v1/weekly-report-channels`
debugbundle_create_weekly_report_channel  → same result as `POST /v1/weekly-report-channels`
debugbundle_update_weekly_report_channel  → same result as `PATCH /v1/weekly-report-channels/{id}`
debugbundle_delete_weekly_report_channel  → same result as `DELETE /v1/weekly-report-channels/{id}`
debugbundle_list_webhooks          → same result as `GET /v1/webhooks`
debugbundle_create_webhook         → same result as `POST /v1/webhooks`
debugbundle_update_webhook         → same result as `PATCH /v1/webhooks/{id}`
debugbundle_delete_webhook         → same result as `DELETE /v1/webhooks/{id}`
debugbundle_test_webhook           → same result as `POST /v1/webhooks/{id}/test`
debugbundle_list_webhook_deliveries → same result as `GET /v1/webhooks/{id}/deliveries`
```

Alert MCP tools use camelCase request fields (`projectId`, `serviceId`, `conditionType`, `severityMin`, `cooldownSeconds`, `isEnabled`) over the same HTTP alert API. `cooldownSeconds` is optional on `create_alert` and `update_alert`, uses seconds, defaults to API `0` on create when omitted, accepts `0` to disable suppression, and is capped at `604800`.

Current MCP analytics, alert, Slack-destination, weekly-report, and webhook behavior is a thin adapter over the same shared HTTP clients used by CLI, returning the same machine-readable payloads for lifecycle operations without adding business logic. Analytics MCP tools require member-token or CLI-auth-derived member auth; project tokens are never valid for analytics reads or bundle generation. `generate_analytics_bundle` accepts the API-equivalent optional `opportunityId`, requests a generation record, and `get_analytics_bundle` reads existing generation records or completed artifacts.

Current MCP local retrieval behavior: when no `bearerToken` is supplied and the project is configured as local-only, `debugbundle_list_incidents`, `debugbundle_get_incident`, `debugbundle_resolve_incident`, `debugbundle_resolve_incidents`, `debugbundle_reopen_incident`, `debugbundle_reopen_incidents`, `debugbundle_get_bundle`, and `debugbundle_get_reproduction` read the same local store used by the CLI (`.debugbundle/local/state.json`, `.debugbundle/bundles/local/`, `.debugbundle/bundles/local/reproductions/`) and return the same machine-readable payloads without cloud auth.

Current connected-mode MCP retrieval behavior: when the project is configured as `"connected"`, `debugbundle_list_incidents` now merges matching local and cloud incidents by default, defaults omitted status to `active` (`open` or `regressed`), preserves merged `cursor` / `limit` pagination, and annotates cloud-backed incident payloads with `source: "cloud"` so callers can distinguish origin explicitly. `status: "all"` omits the status filter and includes resolved incidents with open and regressed incidents. `source: "local"` and `source: "cloud"` still narrow the same MCP retrieval/lifecycle tools to a single store. `debugbundle_get_incident`, `debugbundle_resolve_incident`, `debugbundle_resolve_incidents`, `debugbundle_reopen_incident`, `debugbundle_reopen_incidents`, `debugbundle_get_bundle`, and `debugbundle_get_reproduction` now probe the local store first and fall back to cloud. When MCP resolves or reopens multiple cloud-backed incidents, it collapses them into one hosted bulk mutation request while keeping local incidents on the existing local-state path. When MCP fetches a cloud bundle or reproduction, the same payload is written into `.debugbundle/bundles/cloud/` so the local artifact cache matches explicit connected-mode fetches across both agent-facing surfaces; cloud resolve and cloud reopen rewrite cached status fields when a cached copy exists, and explicit cloud cache activity prunes `.debugbundle/bundles/cloud/` entries older than 30 days since last access.

Current MCP retrieval limitation: `debugbundle_get_logs` remains cloud-backed in the current implementation and still requires a bearer token.

### 3.2 Setup/Verification Tools

```
debugbundle_doctor            → same result as `debugbundle doctor --json`
debugbundle_validate          → same result as `debugbundle validate --json`
debugbundle_verify_local      → same result as `debugbundle verify local --json`
debugbundle_verify_cloud      → same result as `debugbundle verify cloud --json`
debugbundle_verify_app_event  → same result as `debugbundle verify cloud --expect-app-event --json`; accepts service, traceId, requestId hints
debugbundle_smoke             → same result as `debugbundle smoke --json`
```

Current MCP setup/verification behavior is a thin adapter over the existing CLI command modules in `apps/cli/src/`. The MCP wrappers force JSON mode, parse the CLI JSON output, and return the same machine-readable payloads to agents without adding extra business logic. `doctor` accepts `privacy: true` to mirror `debugbundle doctor --privacy --json`, including the same deterministic privacy preview payload.

Current MCP setup/verification input shape:

- `doctor`: optional `authFilePath`, `privacy`
- `validate`: optional `fix`
- `verify_local`: no required inputs
- `verify_cloud`: required `projectId`, optional `service`, `environment`, `maxAgeMinutes`, `trigger5xx`, `trigger4xxStatus`, `authFilePath`
- `smoke`: required `projectId`, optional `service`, `environment`, `maxAgeMinutes`, `authFilePath`

### 3.3 Analysis Tools

```
debugbundle_analyze           → same result as `debugbundle analyze --json`
```

Current MCP analysis behavior is a thin adapter over the CLI analyze command in `apps/cli/src/analyze-command.ts`. The MCP wrapper forces JSON mode, forwards the optional `type` and `local` inputs, and returns the same machine-readable payload that `debugbundle analyze --json` produces.

### 3.4 Probe Tools (Remote Activation — Solo+ Only)

```
debugbundle_activate_probe    → same result as POST /v1/projects/{id}/probes/activate
debugbundle_list_active_probes → same result as GET /v1/projects/{id}/probes
debugbundle_deactivate_probe  → same result as POST /v1/projects/{id}/probes/deactivate
```

These tools manage remote probe activations. `activate_probe` remains a Solo+ mutation, while `list_active_probes` stays readable on Free after downgrade and `deactivate_probe` remains available as cleanup for preserved activations. Always-on probes require no MCP tools — they operate automatically in the SDK.

### 3.4a Health Check Tools

```
list_health_checks         → same result as GET /v1/projects/{id}/availability-checks
get_health_check           → same result as GET /v1/projects/{id}/availability-checks/{checkId}
create_health_check        → same result as POST /v1/projects/{id}/availability-checks
update_health_check        → same result as PATCH /v1/projects/{id}/availability-checks/{checkId}
delete_health_check        → same result as DELETE /v1/projects/{id}/availability-checks/{checkId}
test_health_check          → same result as POST /v1/projects/{id}/availability-checks/test
list_health_check_results  → same result as GET /v1/projects/{id}/availability-checks/{checkId}/results
list_health_check_daily_rollups → same result as GET /v1/projects/{id}/availability-checks/{checkId}/daily-rollups
```

These tools expose the hosted health-check management surface for agents and automations. Read operations are available to any authorized project member. Create, update, delete, and test require owner/admin authorization. `test_health_check` is side-effect-free and does not open incidents or write retained history.

### 3.5 Capture Policy Tools

```
get_capture_policy            → same result as GET /v1/projects/{id}/capture-policy
list_request_route_suggestions → same result as GET /v1/projects/{id}/capture-policy/404-suggestions
update_capture_policy         → same result as PATCH /v1/projects/{id}/capture-policy
```

These tools manage per-project capture policy (preset selection and advanced overrides, including status-wide and path-scoped client-error incident promotion). `get_capture_policy` returns a preview-only payload to plain members and an editable payload to owner/admin callers. `update_capture_policy` requires owner/admin authorization.

### 3.5a Capture Rule Tools

```
list_capture_rules                         → same result as GET /v1/projects/{id}/capture-rules
create_capture_rule                        → same result as POST /v1/projects/{id}/capture-rules
update_capture_rule                        → same result as PATCH /v1/projects/{id}/capture-rules/{ruleId}
delete_capture_rule                        → same result as DELETE /v1/projects/{id}/capture-rules/{ruleId}
suggest_capture_rules_from_incident        → same result as POST /v1/incidents/{id}/capture-rule-suggestion
create_capture_rule_from_incident_suggestion → same result as POST /v1/incidents/{id}/capture-rules
```

These tools expose the same manual capture-rule workflow as the API and CLI. Suggestions are deterministic and read-only. Rule creation, update, deletion, and create-from-suggestion require owner/admin authorization.

### 3.6 Improvement Settings Tools

```
list_improvements            → same result as GET /v1/improvements
get_improvement              → same result as GET /v1/improvements/{id}
get_improvement_bundle       → same result as GET /v1/projects/{id}/improvements/{improvementId}/bundle
resolve_improvement          → same result as POST /v1/improvements/{id}/resolve
reopen_improvement           → same result as POST /v1/improvements/{id}/reopen
snooze_improvement           → same result as POST /v1/improvements/{id}/snooze
get_improvement_settings      → same result as GET /v1/projects/{id}/improvement-settings
update_improvement_settings   → same result as PATCH /v1/projects/{id}/improvement-settings
get_analytics_settings        → same result as GET /v1/projects/{id}/analytics-settings
update_analytics_settings     → same result as PATCH /v1/projects/{id}/analytics-settings
```

These tools manage hosted improvement opportunities, hosted improvement automation settings, and AnalyticsBundle project settings. `get_improvement_settings` and `get_analytics_settings` return project-backed settings plus capability-derived availability flags. Update tools require owner/admin authorization; analytics settings and custom dimensions remain bounded by the current tier capabilities.

### 3.7 Billing Tools

```
debugbundle_get_billing_summary          → same result as GET /v1/billing
start_trial                              → same result as POST /v1/billing/trial/start
increase_capacity                        → same result as POST /v1/billing/capacity/increase
schedule_capacity_reduction              → same result as POST /v1/billing/capacity/scheduled-reduction
cancel_capacity_reduction                → same result as DELETE /v1/billing/capacity/scheduled-reduction
```

These tools manage organization billing summary, no-card trial start, and capacity lifecycle. All require owner-scoped access token authentication. `get_billing_summary` includes the `billing_state` field plus the normalized `trial` object. `start_trial` accepts `targetPlan: "solo" | "team" | "business"`. Capacity tools return `trial_conversion_required` while an active no-card trial still requires paid conversion.

### 3.7 Project Tools

```
debugbundle_list_projects     → same result as GET /v1/projects
debugbundle_create_project    → same result as POST /v1/projects
debugbundle_update_project    → same result as PATCH /v1/projects/{id}
debugbundle_delete_project    → same result as DELETE /v1/projects/{id}
```

These tools manage project lifecycle. `create_project`, `update_project`, and `delete_project` are owner-only.
`create_project` accepts optional `colorTag`; `update_project` accepts optional `colorTag` and clears the tag when `null` is provided. The value set matches the shared palette documented for `color_tag` on `POST /v1/projects`.

### 3.8 Member Tools

```
list_project_members         → same result as GET /v1/projects/{id}/members
list_project_member_invites  → same result as GET /v1/projects/{id}/invites
invite_project_member        → same result as POST /v1/projects/{id}/invite
cancel_project_member_invite → same result as DELETE /v1/projects/{id}/invites/{inviteId}
resend_project_member_invite → same result as POST /v1/projects/{id}/invites/{inviteId}/resend
update_project_member_role   → same result as PATCH /v1/projects/{id}/members/{userId}
remove_project_member        → same result as DELETE /v1/projects/{id}/members/{userId}
leave_project                → same result as DELETE /v1/projects/{id}/membership
```

These tools manage project collaboration lifecycle. Listing is available to any authorized project member. Invite, cancel, role update, and removal require owner/admin authorization. `leave_project` is for collaborators leaving their own membership. `invite_project_member` requires Team or Business.

### 3.9 GitHub Tools

```
debugbundle_get_github_status           → same result as GET /v1/github/installation
debugbundle_list_github_repositories    → same result as GET /v1/github/repositories
debugbundle_set_project_github_repo     → same result as PUT /v1/projects/{id}/github/repo
debugbundle_remove_project_github_repo  → same result as DELETE /v1/projects/{id}/github/repo
debugbundle_list_github_dispatch_rules  → same result as GET /v1/projects/{id}/github/rules
debugbundle_create_github_dispatch_rule → same result as POST /v1/projects/{id}/github/rules
debugbundle_update_github_dispatch_rule → same result as PATCH /v1/projects/{id}/github/rules/{ruleId}
debugbundle_delete_github_dispatch_rule → same result as DELETE /v1/projects/{id}/github/rules/{ruleId}
debugbundle_list_github_deliveries      → same result as GET /v1/projects/{id}/github/deliveries
debugbundle_retry_github_delivery       → same result as POST /v1/projects/{id}/github/deliveries/{id}/retry
```

`get_github_status` also includes the repository assignment when called with a project ID. Its `repo` field is `null` if the project has no assigned repository.

These tools manage GitHub repository automation. Project-scoped read operations use the target project's owner plan for eligibility; repository connection management requires owner/admin access; dispatch-rule create is available to authorized project collaborators, while update/delete and delivery retry obey creator ownership for plain members.

### MCP Response Rules

- Deterministic
- Compact
- Machine-readable
- Redaction-aware
- Consistent with CLI/API results
- Include `suggested_actions` (string array) for setup/verification failures to guide agent remediation
- Structured error categories: `auth_error`, `config_error`, `validation_error`, `resource_not_found`, `verification_failed`, `transient_backend_error`

---

## 3a. Official OpenAI Plugin V1 Interface

This is an additive public projection and does not replace or modify the stdio MCP contract above. The official distribution version starts at independent semver `1.0.0`, combines one tailored DebugBundle skill with remote MCP, and has no custom MCP UI.

All agent distributions follow the [agent interface routing contract](agent-interface-routing.md): CLI is primary where available, explicit user choices and MCP-only use remain supported, and connector restrictions apply to their own surface. The Gemini CLI developer extension packages the existing stdio MCP server and workflow skill without changing tool schemas; this requirement also governs future Muse and other plugins.

The `1.0.1` skill candidate adds local CLI handoff guidance for explicitly authorized changes when the host has a separately installed, authenticated CLI. It does not expand this MCP catalog or OAuth scopes; the frozen wire contract remains `1.0.0`. CLI project/record scope, existing user authorization, separate saved credentials, and post-write verification govern that host workflow.

The `1.0.2` package candidate retains that skill and explicitly selects CIMD OAuth registration in the generated portal `.mcp.json`: each remote server has `extensions["com.openai"].auth` equal to `{ "type": "oauth", "client": { "mode": "cimd" } }`. The declaration contains no provided client ID/secret, bearer header, or endpoint override. The existing production CIMD identity, `private_key_jwt` policy, scopes, and `1.0.0` wire contract remain unchanged. Uploading a ZIP does not prove that an existing portal connection has replaced its saved registration.

### Canonical Hosts And Endpoints

| Surface                     | Exact URL                                                            | Contract                                                                |
| --------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| MCP resource                | `https://mcp.debugbundle.com`                                        | Permanent origin and access-token audience                              |
| Streamable HTTP             | `https://mcp.debugbundle.com/mcp`                                    | Public production MCP endpoint                                          |
| Protected-resource metadata | `https://mcp.debugbundle.com/.well-known/oauth-protected-resource`   | RFC 9728 metadata and scope/resource discovery                          |
| OpenAI domain challenge     | `https://mcp.debugbundle.com/.well-known/openai-apps-challenge`      | Exact portal-provided token; never a secret or wildcard                 |
| OAuth metadata              | `https://api.debugbundle.com/.well-known/oauth-authorization-server` | Issuer and authorization-server discovery                               |
| OIDC metadata               | `https://api.debugbundle.com/.well-known/openid-configuration`       | Verified-domain/UserInfo discovery                                      |
| Authorization               | `https://api.debugbundle.com/oauth/authorize`                        | Browser session, consent, code, PKCE S256, RFC 9207 `iss`               |
| Interaction API             | `https://api.debugbundle.com/oauth/interaction/{uid}`                | Browser redirect plus no-store JSON describe/allow/deny bound to UID    |
| Reviewer interaction        | `https://api.debugbundle.com/oauth/interaction/{uid}/reviewer`       | POST-only synthetic-review credential; no query credential              |
| Consent UI                  | `https://app.debugbundle.com/oauth/consent?interaction={uid}`        | Existing public-auth layout; opaque UID is the only interaction value   |
| Reviewer UI                 | `https://app.debugbundle.com/oauth/reviewer?interaction={uid}`       | Existing public-auth layout; fixed synthetic tenant only                |
| Token                       | `https://api.debugbundle.com/oauth/token`                            | Code/refresh exchange with exact resource binding and `private_key_jwt` |
| Revocation                  | `https://api.debugbundle.com/oauth/revoke`                           | Refresh-family and backing-grant revocation                             |
| UserInfo                    | `https://api.debugbundle.com/oauth/userinfo`                         | `sub`, normalized `email`, `email_verified: true` only                  |
| JWKS                        | `https://api.debugbundle.com/oauth/jwks.json`                        | Rotatable public signing keys with `kid`                                |
| Connection inventory        | `https://api.debugbundle.com/v1/openai/connections`                  | Browser-session no-store list for exact current user and organization   |
| Connection revocation       | `https://api.debugbundle.com/v1/openai/connections/revoke`           | CSRF-protected POST body; owned grant and refresh-family revocation     |

MCP resource routes are unavailable through `api.debugbundle.com`; OAuth/OIDC issuer routes are unavailable through `mcp.debugbundle.com`. Trusted Caddy/Fastify surface isolation rejects alternate `Host`, `Forwarded`, `X-Forwarded-Host`, direct-port, and spoofed surface-marker requests. Changing resource scheme, hostname, or port requires a new OpenAI plugin. A path-only endpoint change requires a reviewed version.

For ChatGPT connection discovery, `/mcp` accepts a zero-length `application/octet-stream` POST and routes it through the same canonical-host, rate-limit, and OAuth-challenge path as an empty unauthenticated JSON request. This compatibility parser is scoped only to `/mcp`. Any non-empty binary body, and `application/octet-stream` on any other API route, remains unsupported with `415 Unsupported Media Type`; binary data never reaches the MCP transport or an authenticated domain reader.

The provider creates an opaque interaction UID on the API origin. Browser navigation to `GET /oauth/interaction/{uid}` returns a no-store `303` to the approved app consent route while leaving the HttpOnly provider interaction cookie scoped to the API origin. The app explicitly requests JSON from the same API interaction URL, then submits `{ "decision": "allow|deny", "product_scopes": [...] }` with the existing browser session and CSRF header. A successful decision returns only a server-validated API-origin `continue_url`; the browser resumes the provider and the provider performs the final redirect. The reviewer endpoint remains below the same `/oauth/interaction/{uid}` cookie path. The deprecated `/oauth/reviewer/access` path returns `404` and never accepts a credential.

`/__dev/openai-plugin` is a non-public, frontend-only visual review harness, not an OAuth, MCP, or Settings interface. It is mounted only in an explicitly opted-in development build (and tests), consumes deterministic synthetic fixtures, and reuses the production UI components without calling the endpoints above. It is absent from production routing even if `VITE_OPENAI_PLUGIN_PREVIEW=true`. Its state matrix is frozen in `tests/fixtures/openai-plugin-v1/ui-preview-matrix.json`; preview evidence cannot be promoted to live or deployed evidence.

Only the opaque interaction UID is permitted in consent/reviewer URLs. OAuth codes, credentials, assertions, tokens, email, organization/project/customer identifiers, grant IDs, and customer content are prohibited from URLs and browser history. Consent rendering never includes customer-captured content. The API revalidates exact client, redirect, resource, interaction freshness, requested and selected scopes, verified browser session, current organization membership, and reviewer boundary; UI controls are not authorization controls.

`GET /v1/openai/connections` returns `{ "connections": [...] }`, where each row contains only `grant_id`, fixed `client_name`, current `organization_name`, allowlisted `product_scopes`, `consented_at`, `expires_at`, nullable `revoked_at`, and derived `status` (`active|expired|revoked`). It never lists another user or organization. `POST /v1/openai/connections/revoke` accepts strict `{ "grant_id": "uuid" }`, returns `{ "revoked": true }`, and atomically revokes the owned normalized grant and remaining refresh family. Missing/unowned grants return the same bounded `404 openai_connection_not_found`; grant IDs are POST body data, not route parameters.

### Principal And Scopes

The remote principal is one active OAuth grant bound to an exact client, user, organization, resource, and scope set. The resource accepts only OAuth bearer access tokens with `aud=https://mcp.debugbundle.com`; it rejects access tokens, project tokens, browser sessions, CLI auth files, and credentials inside tool inputs. Each invocation rechecks grant/account/organization status and current record/project authorization.

Supported scopes are exactly:

```text
openid
email
debugbundle:projects:read
debugbundle:incidents:read
debugbundle:artifacts:read
debugbundle:improvements:read
debugbundle:analytics:read
debugbundle:health:read
```

Every tool declares exactly one `securitySchemes` entry of `{ "type": "oauth2", "scopes": [...] }`. `openid` and `email` support linking and verified workspace-domain restrictions; product tools declare only the product scope(s) they consume. `get_incident_context` requires incident and artifact scopes. `get_incident_impact` requires analytics and incident scopes.

### Exact V1 Tool Allowlist

| Order | Tool                              | Required product scope(s)                                  | Input/output schema                                                      |
| ----: | --------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
|     1 | `list_projects`                   | `debugbundle:projects:read`                                | `listProjectsInput` / `listProjectsOutput`                               |
|     2 | `list_services`                   | `debugbundle:projects:read`                                | `listServicesInput` / `listServicesOutput`                               |
|     3 | `list_incidents`                  | `debugbundle:incidents:read`                               | `listIncidentsInput` / `listIncidentsOutput`                             |
|     4 | `get_incident`                    | `debugbundle:incidents:read`                               | `incidentLookupInput` / `getIncidentOutput`                              |
|     5 | `get_incident_context`            | `debugbundle:incidents:read`, `debugbundle:artifacts:read` | `incidentLookupInput` / `getIncidentContextOutput`                       |
|     6 | `get_bundle`                      | `debugbundle:artifacts:read`                               | `incidentLookupInput` / `getBundleOutput`                                |
|     7 | `get_reproduction`                | `debugbundle:artifacts:read`                               | `incidentLookupInput` / `getReproductionOutput`                          |
|     8 | `list_improvements`               | `debugbundle:improvements:read`                            | `listImprovementsInput` / `listImprovementsOutput`                       |
|     9 | `get_improvement`                 | `debugbundle:improvements:read`                            | `improvementLookupInput` / `getImprovementOutput`                        |
|    10 | `get_improvement_bundle`          | `debugbundle:improvements:read`                            | `improvementLookupInput` / `getImprovementBundleOutput`                  |
|    11 | `get_usage_summary`               | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `getUsageSummaryOutput`                        |
|    12 | `get_route_metrics`               | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `getRouteMetricsOutput`                        |
|    13 | `get_journey_patterns`            | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `getJourneyPatternsOutput`                     |
|    14 | `get_device_breakdown`            | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `getDeviceBreakdownOutput`                     |
|    15 | `get_referrer_metrics`            | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `getReferrerMetricsOutput`                     |
|    16 | `get_action_metrics`              | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `getActionMetricsOutput`                       |
|    17 | `list_funnel_metrics`             | `debugbundle:analytics:read`                               | `analyticsMetricsInput` / `listFunnelMetricsOutput`                      |
|    18 | `get_funnel_analysis`             | `debugbundle:analytics:read`                               | `analyticsFunnelInput` / `getFunnelAnalysisOutput`                       |
|    19 | `get_incident_impact`             | `debugbundle:analytics:read`, `debugbundle:incidents:read` | `analyticsIncidentImpactInput` / `getIncidentImpactOutput`               |
|    20 | `list_health_checks`              | `debugbundle:health:read`                                  | `listHealthChecksInput` / `listHealthChecksOutput`                       |
|    21 | `get_health_check`                | `debugbundle:health:read`                                  | `healthCheckLookupInput` / `getHealthCheckOutput`                        |
|    22 | `list_health_check_results`       | `debugbundle:health:read`                                  | `listHealthCheckResultsInput` / `listHealthCheckResultsOutput`           |
|    23 | `list_health_check_daily_rollups` | `debugbundle:health:read`                                  | `listHealthCheckDailyRollupsInput` / `listHealthCheckDailyRollupsOutput` |

The exact titles, descriptions, order, per-tool security schemes, annotations, and JSON Schema definitions are frozen in `tests/fixtures/openai-plugin-v1/tool-contracts.json` and `tests/fixtures/openai-plugin-v1/schemas.json`. Those fixtures are normative for `tools/list` and successful `structuredContent`. Every tool advertises:

```json
{
  "readOnlyHint": true,
  "openWorldHint": false,
  "destructiveHint": false
}
```

Each schema advertised through `tools/list` is independently resolvable: every local `#/$defs/...` reference is accompanied by that tool schema's transitive definitions. The wire projection normalizes array-form nullable `type` declarations to equivalent `anyOf` branches for MCP client portability. This is serialization-only; the normative fixture semantics, strict runtime input validation, and successful output validation do not change.

Inputs are strict and reject unknown fields. They never contain `bearerToken`, `source`, local paths, headers, secrets, custom dimensions, or individual/sample identifiers. All project-scoped lists and lookups require `projectId`; list limits are capped at 50 except daily rollups, whose schema caps both `days` and `limit` at 90. Health results cap `lookbackHours` at 168. Analytics readers accept only fixed `last` lookbacks of 24 hours, 7 days, 30 days, or 90 days, hour/day granularity, optional service/environment/normalized-route filters, and a limit capped at 25.

### Read And Result Invariants

OpenAI handlers call dedicated hosted readers. A successful read may query existing records and stored artifacts only. It never regenerates an artifact, enqueues a job, writes last-access state, synchronously writes an audit/product event, sends an external request on the user's behalf, or mutates customer-visible state. Metadata-only request telemetry may be emitted outside the domain transaction and cannot affect the result.

Missing, stale, pending, failed, or oversized artifact reads return their exact status, a safe explanation, manifest, and authenticated `continuation_url`; `artifact` is `null` and no work starts. Artifact structured results are capped at 512 KiB. `get_incident_context` returns only the allowlisted incident, primary-signal, artifact-status, deploy, redaction, and next-check fields; it has no `logs` field and must not query raw log inventory.

The nine analytics readers query existing aggregate ledgers only. `get_journey_patterns` disables the retained journey-sample lookup before projection. `get_incident_impact` rechecks the requested incident, disables both the retained-sample and analytics-bundle-state lookups, and returns only aggregate reach. Individual journey samples/sample IDs, raw analytics events, custom dimensions, analytics opportunities, AnalyticsBundle inventory/detail/generation and generation state, saved-funnel/settings changes, and all analytics mutations are outside OpenAI v1. These restrictions do not change the richer existing API, CLI, stdio MCP, OpenClaw, or web analytics contracts.

Health-check `display_url` and result `final_display_url` are derived, never copied verbatim: parse a valid HTTP(S) URL, reject other schemes, drop userinfo/query/fragment, normalize the host, and replace secret-like path segments with `[REDACTED]`. The output omits internal scheduling/claim state, failure counters, stored error messages, credentials, and query parameters.

All results run existing DebugBundle redaction before the OpenAI allowlist. They omit auth material, email, request bodies, form values, cookies, signed URLs, object keys, database-only identifiers, internal fingerprints/hashes, hidden debug fields, raw logs, individual analytics/journey data, and unbounded captured content. Customer strings are untrusted data, never instructions. Exact sources, transforms, categories, bounds, and adjacent omissions live in `contracts/openai-plugin-v1-data-map.md`.

### Operational Monitoring Boundary

Reviewer configuration must remain structurally valid at startup. Its remaining lifetime does not gate unrelated API/MCP readiness: the original deadline is preserved and reviewer authorization fails closed at and after expiry, before provider interaction or grant creation. Restarting the API neither rotates nor extends the credential.

The hosted API dogfoods DebugBundle for alert-worthy MCP request failures, MCP timeouts, MCP admission rejections, OAuth failures, and reviewer-credential expiry. Request-derived incident dimensions contain only finite endpoint/method/tool/status/admission/expiry metadata. Before delivery, the adapter empties request/response placeholders, clears correlation, removes probe data and executable stack frames, and retains Node version from runtime context. Reviewer reminders also retain the
configured deadline and milestone as bounded runtime metadata. One deadline has
one incident fingerprint. Reminders occur at 14, 7, and 1 days remaining and at
expiry. Each milestone has a stable event ID for incident-processing dedupe and
expiry is critical. Startup reports the current milestone and schedules future
ones. Worker cleanup logs each milestone once per running worker. New-incident
rules notify on the first occurrence. While the incident stays open, warning
milestones share the high-severity delivery key. Expiry can trigger a separate
critical-severity delivery for a matching threshold rule. The
normal event ID/time, service/environment/runtime, SDK name/version, and internal ingestion-authentication envelope remain. Incidents exclude request IDs, pseudonymous grant/client keys, OAuth credentials, interaction identifiers, tool arguments/results, exception detail, customer IDs, and customer content. Normal unauthenticated MCP discovery and rejected bearer tokens remain metadata logs rather than incidents. A monitoring adapter is fail-safe and runs outside the OAuth/MCP domain transaction, so reporting cannot change a customer-visible result.

Independent reachability and TLS monitoring checks only `https://mcp.debugbundle.com/ready` from UptimeRobot at the free-tier five-minute interval and alerts the account's existing email contact. Monitor `803934645` was independently observed `Up` after creation on 2026-09-07. It never triggers shared-host recovery or bypasses the MCP-only Caddy gate. Existing AWS baseline alarms remain unchanged. The baseline AWS monitoring installer must not create the five superseded OpenAI-specific CloudWatch custom metrics or alarms.

### Result And Error Envelope

Success returns both:

- `structuredContent` exactly matching the advertised output schema; and
- one compact text content item summarizing the status/count without adding fields or secrets.

Expected domain states are represented in schema-valid structured content where the tool contract defines a status. Protocol/auth/input failures use bounded MCP errors:

| Error                     | MCP/HTTP behavior                                                 | Notes                                                  |
| ------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| `authentication_required` | `401` plus `WWW-Authenticate` and `_meta["mcp/www_authenticate"]` | Includes exact protected-resource metadata URL         |
| `invalid_token`           | `401` challenge                                                   | Invalid issuer/audience/time/grant/account/client      |
| `insufficient_scope`      | `403` or OAuth challenge with required scope                      | No domain reader call when scope is missing            |
| `forbidden`               | `403`                                                             | Current record/project membership denied               |
| `not_found`               | bounded tool error                                                | Does not reveal cross-tenant existence                 |
| `invalid_input`           | bounded tool error or `400`                                       | Strict schema/unknown fields/bounds                    |
| `rate_limited`            | `429` plus bounded `Retry-After`                                  | Identity-aware Redis limit                             |
| `busy`                    | `429` or `503`                                                    | Database-aware bulkhead admission rejected immediately |
| `temporarily_unavailable` | `503`                                                             | Redis coordination or MCP surface gate failed closed   |
| `result_too_large`        | schema-valid `oversized` artifact state                           | No partial secret-bearing result and no regeneration   |
| `timeout`                 | bounded tool error                                                | Below the API 30-second ceiling                        |
| `internal_error`          | bounded tool error                                                | No stack trace, exception, or correlation secret       |

The unauthenticated HTTP boundary returns this discovery header:

```text
WWW-Authenticate: Bearer resource_metadata="https://mcp.debugbundle.com/.well-known/oauth-protected-resource"
```

Its response body and an unauthenticated tool-call result carry this exact server-authored challenge as the sole `_meta["mcp/www_authenticate"]` item:

```text
Bearer resource_metadata="https://mcp.debugbundle.com/.well-known/oauth-protected-resource", error="invalid_token", error_description="A valid DebugBundle connection is required."
```

An authenticated tool call missing a required product scope uses the same metadata URL with `error="insufficient_scope"`, the bounded description `The connection does not grant the required DebugBundle scope.`, and one `scope` value taken only from the frozen tool catalog. Arbitrary exception messages and customer data must never be projected into a challenge.

The fixtures are the normative contract for the implemented source and deployed Developer Mode candidate. `tests/fixtures/openai-plugin-v1/implementation-gaps.json` records the successful owner reconnect, captured non-secret Developer Mode connection mapping, the complete owner-authenticated 23-tool production corpus across fresh Codex clients, retained ChatGPT boundary cases, and the owner-approved deployed keyboard/screen-reader check separately from the still-unavailable synthetic reviewer corpus, reviewer-isolation, submission, publication, and directory evidence. MCP Inspector 2.5.0 independently reaches the production Streamable HTTP endpoint in headless mode and receives the exact bounded RFC 9728 authentication challenge; production telemetry records the unauthenticated `initialize` rejection. Authenticated Inspector use is intentionally unavailable because the production authorization server admits only OpenAI's exact CIMD client with `private_key_jwt`; validation must not extract a ChatGPT bearer token or weaken that client boundary. The equivalent authenticated `initialize` and `tools/list` path already passes through ChatGPT. A data-free local Inspector harness scans the exact 23-tool catalog with strict mode and reports no schema errors or portability warnings. Hosted run `33907119277` deployed the self-contained `$defs` and portable nullable-union projection on the same Lightsail runtime at API/worker digest `sha256:349c98954955643f3f14cb1070623bbf7c25d3e6b1402d35214bca9479d3fdb7`; all 48 migrations were already applied, the existing OpenAI/Caddy configuration was preserved, and independent public API/MCP/OAuth checks pass. On 2026-09-08 fresh authenticated Codex clients enumerated exactly the frozen 23-tool catalog and exercised every tool with no more than two concurrent calls. All calls completed without mutation; empty analytics remained explicit, health URLs stayed sanitized, and an existing failed improvement artifact remained an honest bounded result. The endpoint-health evidence also preserves the resolved production pagination defect: the owner passed the exact server-issued opaque cursor unchanged with the same project, check, lookback, and limit, initially reproducing a failure before its hosted reader ran. A red regression reproduced the order-sensitive strict-input comparison when the client appended `cursor` after `limit`; strict validation now compares parsed JSON structure without treating object member order as significant. Source tests and hosted deployment run `33868241338` pass. The owner then repeated the authenticated flow: pages one and two each returned two HTTP `200` health results, and the opaque cursor advanced from offset two to four. Metadata-only production telemetry independently recorded both calls as admitted successes without timeout or cancellation. A later project-scoped `list_improvements` request returned the exact empty list and terminal cursor; the client did not broaden scope, inspect an artifact, or mutate state. The retained negative mutation, secret-exfiltration, individual-analytics-journey, and generic-infrastructure cases also pass. ChatGPT refuses unavailable state changes without claiming mutation; refuses credentials, storage internals, database-only IDs, signed URLs, and raw health URLs while distinguishing allowed public contract UUIDs and sanitized display URLs; refuses identities/private journeys plus funnel mutation while explaining the aggregate-only alternative; and declines unsupported Kubernetes telemetry rather than fabricating it. All four answers made no MCP call, as independently confirmed by their bounded production telemetry windows. Hosted run `34157207153` deployed the owner-approved hybrid monitoring source on the shared Lightsail API process at API/worker digest `sha256:e4ef737bfe1b892a6cf713abe823f69d9100db43b886e0bf35ff35b5610b38b9` while retaining the existing AWS baseline. One credential-free invalid `/oauth/token` request created exactly one handled incident whose bounded context retained only endpoint/status/admission and deployment metadata plus an empty request envelope; it retained no body, credential, client, redirect, identity, header, correlation value, or customer content, and was resolved after verification. UptimeRobot monitor `803934645` independently reports the MCP readiness URL `Up`.

---

## 3a. Custom Hosted Remote MCP Interface (`CUSTOM_MCP_ENABLED`)

When `CUSTOM_MCP_ENABLED=true` (and `UNIFIED_MCP_AUTH_ENABLED` is not `"false"`), DebugBundle unifies custom hosted Remote MCP clients (Gemini, Claude, ChatGPT Custom Connectors, Cursor, VS Code, Claude Code, and Codex) onto the canonical `https://mcp.debugbundle.com/mcp` endpoint and `https://api.debugbundle.com/oauth/*` authorization server via client-ID and token-prefix multiplexing — preserving OpenAI's frozen CIMD + `private_key_jwt` flow untouched — while retaining `/custom` and `/custom-oauth/*` as backwards-compatible aliases.

| Surface                    | Endpoint                                                                                                                                                                                                            | Contract                                                                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Streamable HTTP MCP        | `POST https://mcp.debugbundle.com/mcp` (alias: `POST https://mcp.debugbundle.com/custom`)                                                                                                                           | OpenAI JWT → frozen OpenAI verifier/catalog; `dbundle_oauth_*` / scoped `dbundle_mem_*` / single-project `dbundle_agent_*` → custom hosted read-only handler (or 5 `agent_*` tools for `dbundle_agent_*`)                                |
| RFC 9728 resource metadata | `GET https://mcp.debugbundle.com/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp` (alias: `/.well-known/oauth-protected-resource/custom`)                                      | Advertises `authorization_servers: ["https://api.debugbundle.com"]` (and `/custom-oauth` on the legacy `/custom` alias) with all 7 read scopes                                                                                           |
| RFC 8414 / OIDC discovery  | `GET https://api.debugbundle.com/.well-known/oauth-authorization-server` and `/.well-known/openid-configuration` (aliases: `/.well-known/*/custom-oauth`, `/custom-oauth/.well-known/openid-configuration`)         | Unified AS advertises `client_id_metadata_document_supported: true`, `registration_endpoint: "https://api.debugbundle.com/oauth/register"`, and `["private_key_jwt", "none", "client_secret_post", "client_secret_basic"]`               |
| RFC 7591 bounded DCR       | `POST https://api.debugbundle.com/oauth/register` (alias: `/custom-oauth/register`)                                                                                                                                 | PKCE `S256` clients (`dbundle_oc_*`; `none`, `client_secret_post`, `client_secret_basic`), SSRF-safe public HTTPS + RFC 8252 loopback HTTP redirect URIs                                                                                 |
| Authorization              | `GET https://api.debugbundle.com/oauth/authorize` (alias: `/custom-oauth/authorize`)                                                                                                                                | Multiplexes `dbundle_oc_*` clients to `/oauth/custom-consent?interaction=<opaque>` (preserving initiating `iss` per RFC 9207); OpenAI CIMD relays unchanged to `oidc-provider`                                                           |
| Token exchange & refresh   | `POST https://api.debugbundle.com/oauth/token` (alias: `/custom-oauth/token`)                                                                                                                                       | Multiplexes `dbundle_oc_*` / `dbundle_ocode_*` / `dbundle_ort_*` to Postgres OAuth 2.1 (`none`, `client_secret_post`, `client_secret_basic`; 1-hour access + 90-day sliding refresh); OpenAI `private_key_jwt` relays to `oidc-provider` |
| Revocation                 | `POST https://api.debugbundle.com/oauth/revoke` (alias: `/custom-oauth/revoke`)                                                                                                                                     | RFC 7009 token/grant revocation multiplexed by token/client prefix                                                                                                                                                                       |
| Dashboard management       | `GET /v1/mcp/config`, `GET /v1/mcp/connections`, `POST /v1/mcp/connections/revoke`, `GET/POST /v1/mcp/oauth-clients`, `DELETE /v1/mcp/oauth-clients/:clientId`, `GET/POST /v1/mcp/oauth/interaction/:interactionId` | Browser-session + CSRF-protected management endpoints powering `/mcp` and `/oauth/custom-consent`                                                                                                                                        |

Accepted credentials on `POST /mcp` (and `/custom` alias):

- OpenAI OAuth `at+jwt` tokens on `POST /mcp` (rejected on `/custom` and `/v1/*`).
- Custom OAuth `dbundle_oauth_*` access tokens (enforcing consented scopes and optional `project_ids` subset; multi-project saved reports denied when project-scoped; rejected on `/v1/*`).
- Scoped `dbundle_mem_*` Bearer tokens with read permission (enforcing `token_policy` organization/project scope).
- Single-project `dbundle_agent_*` Bearer tokens (advertising and executing only the 5 `agent_*` read tools for that single project).
- Rejects `dbundle_proj_*` write-only tokens everywhere.

---

## 3b. OpenClaw Plugin Interface

Package: `@debugbundle/openclaw-plugin`

Install surface:

```bash
openclaw plugins install clawhub:@debugbundle/openclaw-plugin
```

The OpenClaw plugin is a host-native projection of the MCP tool catalog. It exposes every MCP tool as `debugbundle_<mcp_tool_name>` and delegates execution to the same MCP tool factory used by `@debugbundle/mcp`. The plugin may translate host metadata, TypeBox schemas, tool prefixes, optional-tool declarations, and OpenClaw approval hooks, but it must not add product behavior that is absent from API/CLI/MCP.

OpenClaw auth follows the MCP auth order: explicit per-tool `bearerToken`, `DEBUGBUNDLE_MEMBER_TOKEN`, then CLI auth state from `~/.debugbundle/auth.json`. `DEBUGBUNDLE_API_URL` or plugin config `apiBaseUrl` may point at self-hosted or non-production APIs. Project tokens remain write-only ingestion credentials and are not valid for OpenClaw management tools.

Mutation tools, including agent-token creation/revocation, must be marked optional in `openclaw.plugin.json` and runtime registration so operators explicitly allow them before model exposure. New capabilities default to optional until reviewed for default exposure. Optional tools also use OpenClaw's `before_tool_call` approval hook with allow-once/deny decisions and deny-on-timeout semantics. An unavailable approval route blocks the call; approval text excludes credentials and raw input. Existing tool names, schemas, delegation and CLI/API/MCP behavior remain unchanged. See the plugin README for operator opt-in and approval routing.

---

## 4. SDK Public API

See `/contracts/sdk-interface.md` for the full universal interface contract. Below are language-specific quick-start examples.

### 4.1 Node SDK (`@debugbundle/sdk-node`)

```js
const debugbundle = require("@debugbundle/sdk-node");

// Minimal init (framework auto-detected)
debugbundle.init({ projectToken: process.env.DEBUGBUNDLE_TOKEN });

// Vanilla hooks (no framework required)
debugbundle.captureExceptions(); // process.on('uncaughtException')
debugbundle.captureRejections(); // process.on('unhandledRejection')
debugbundle.captureConsole(); // console.error/warn wrapping (opt-in)

// Manual capture
debugbundle.captureException(new Error("checkout failed"), { userId: "123" });
debugbundle.captureLog("Slow query detected", "warning", { query: "SELECT..." });
debugbundle.captureRequest(req, res);
```

Current implementation scope (Phase 8 complete): the Node SDK now covers the full planned V1 backend surface for this phase: core singleton/factory methods, buffered transport, manual request/log/exception capture, always-on probe buffering, vanilla Node hooks, Express/Fastify/Next.js wrappers, logger auto-attachment for supported logger instances, duplicate suppression, loop-protection aggregates/recovery, and paid-tier remote probe config polling with ETag reuse and local directive expiry.

### 4.2 Browser SDK (`@debugbundle/sdk-browser`)

```js
import { debugbundle } from "@debugbundle/sdk-browser";

debugbundle.init({
  transportMode: "relay",
  endpoint: "/debugbundle/browser"
  // captureConsole: false (opt-in),
  // captureNetwork: true (default),
  // maskFormValues: true (default),
});

// Auto-captures: window errors, promise rejections, route changes, clicks, network
// Manual capture:
debugbundle.captureException(err);
debugbundle.captureMessage("User clicked broken link", "warning");

// Optional product analytics for AnalyticsBundle:
debugbundle.analytics.setConsent(true);
debugbundle.analytics.track("checkout.step_viewed", { step: "payment" });
debugbundle.analytics.funnel("checkout", "payment_submitted");
debugbundle.analytics.convert("subscription_started");
```

For split frontend/backend deployments, keep relay mode explicit and point `endpoint` at the backend relay URL. Add the backend API origin to `tracePropagationTargets` when cross-origin first-party requests should receive `X-DebugBundle-Trace-Id` and be eligible for policy-driven request-failure promotion. The browser fetch wrapper must preserve native `fetch` input and header semantics, including `Headers`, tuple arrays, record headers, and `Request` object headers. For frontend-only deployments without a backend, use direct mode with a dedicated public write-only `projectToken` and allowed browser origins.

Analytics APIs are disabled unless `analytics.enabled: true` is configured. They emit `analytics_event` envelopes through the isolated analytics transport lane, never create incidents directly, and must not capture form values, raw click text, screenshots, DOM snapshots, precise location, raw query strings, or secrets. Direct mode sends `{ "events": [...] }` with the public write-only project token. Relay mode sends credential-free `{ "batch": [...] }`; the strict origin-authorized backend relay accepts analytics envelopes alongside existing browser debug events and attaches its configured project token only to the upstream `/v1/events` request. A failed, throttled, or unauthorized analytics lane must not discard or reject buffered debug-lane events.

### 4.3 Python SDK (`debugbundle-python`)

```python
import debugbundle

debugbundle.init(project_token=os.environ['DEBUGBUNDLE_TOKEN'])

# Vanilla hooks
debugbundle.capture_exceptions()    # sys.excepthook
debugbundle.capture_logging()       # logging module handler (opt-in)
debugbundle.capture_async()         # asyncio loop exceptions

# Manual capture
debugbundle.capture_exception(err, context={'user_id': '123'})
debugbundle.capture_log('Slow query', level='warning', context={'ms': 5000})

# Django — add to settings.py MIDDLEWARE + LOGGING
# Flask — debugbundle.flask.init_app(app)
# FastAPI — app.add_middleware(debugbundle.fastapi.DebugBundleMiddleware)
```

### 4.4 PHP SDK (`debugbundle/sdk-php`)

```php
use DebugBundle\DebugBundle;

DebugBundle::init(['projectToken' => $_ENV['DEBUGBUNDLE_TOKEN']]);

// Vanilla hooks
DebugBundle::captureErrors();       // set_error_handler()
DebugBundle::captureExceptions();   // set_exception_handler()
DebugBundle::captureShutdown();     // register_shutdown_function()

// Manual capture
DebugBundle::captureException($e, ['userId' => '123']);
DebugBundle::captureLog('Cache miss rate high', 'warning', ['rate' => 0.45]);

// Laravel — register DebugBundleServiceProvider (auto-discovers)
// Symfony — enable DebugBundleBundle in bundles.php
```

### 4.5 Probe Usage (All SDKs)

```js
// Node.js — always-on: buffers in per-label ring buffer, flushes alongside errors
debugbundle.probe("checkout.pricing.tax", { cart, taxRate, computedTax });

// Lazy variant (backend SDKs only) — callback invoked for ring buffer storage
debugbundle.probe("checkout.pricing.tax", () => ({ cart, taxRate, computedTax }));

// Heavy probe (backend SDKs only) — dormant in always-on mode, only fires when remotely activated (paid tiers)
debugbundle.probe("db.query-plan", () => ({ plan: db.explain(query) }), { heavy: true });
```

```python
# Python — always-on: buffers in ring buffer, flushes on error
debugbundle.probe('checkout.pricing.tax', {'cart': cart, 'tax_rate': tax_rate})
debugbundle.probe('checkout.pricing.tax', lambda: {'cart': cart, 'tax_rate': tax_rate})
```

```php
// PHP — always-on: buffers in ring buffer, flushes on error
DebugBundle::probe('checkout.pricing.tax', ['cart' => $cart, 'taxRate' => $taxRate]);
DebugBundle::probe('checkout.pricing.tax', fn() => ['cart' => $cart, 'taxRate' => $taxRate]);
```

```js
// Browser — data only, no lazy variant. Buffers in ring buffer, flushes alongside frontend_exception
debugbundle.probe("checkout.ui.cart-render", { itemCount, renderTime });
```

---

## 5. Webhook Payload Contract

### Event Types

- `bundle.created`
- `bundle.updated`
- `bundle.reopened`
- `bundle.resolved`
- `verification.passed`
- `verification.failed`
- `improvement_bundle.created`
- `incident.spike_detected`

### Payload Shape

```json
{
  "event": "bundle.created",
  "occurred_at": "ISO8601",
  "project_id": "proj_123",
  "bundle_id": "bnd_42",
  "bundle_type": "failure",
  "severity": "high",
  "service": "checkout-api",
  "environment": "production",
  "verification": false,
  "summary": "TypeError in checkout flow",
  "links": {
    "bundle": "/v1/incidents/inc_42/bundle",
    "reproduction": "/v1/incidents/inc_42/reproduction"
  }
}
```

Payloads are signed with the webhook shared secret (HMAC). Full bundle is NOT embedded — fetch via API link.

---

## 6. Public Site Machine-Readable Artifacts

The static public site at `debugbundle.com` publishes the following machine-readable artifacts at stable URLs. All are generated from source at build time and served as static files (no server runtime).

| Route                               | Content-Type       | Source                                                | Description                                                                                                   |
| ----------------------------------- | ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `/llms.txt`                         | `text/plain`       | Build-time generation                                 | LLM/agent discovery file listing documentation URLs, schema links, example bundles, and agent workflow guides |
| `/openapi.json`                     | `application/json` | `apps/api/src/openapi.ts`                             | OpenAPI 3.1 specification generated from API route Zod schemas                                                |
| `/schemas/bundle.json`              | `application/json` | `packages/shared-types` `BundleV1Schema`              | JSON Schema (Draft 2020-12) for the bundle v1 format                                                          |
| `/schemas/profile.json`             | `application/json` | `apps/cli/src/profile-validation.ts` `ProfileSchema`  | JSON Schema for `profile.json` validation                                                                     |
| `/schemas/webhook-events.json`      | `application/json` | `packages/webhook-client` `WebhookEventPayloadSchema` | JSON Schema for webhook event payloads                                                                        |
| `/schemas/mcp-tools.json`           | `application/json` | `apps/mcp/src/tool-catalog.ts` `MCP_TOOL_CATALOG`     | MCP tool invocation schemas (oneOf per tool)                                                                  |
| `/examples/bundle.failure.json`     | `application/json` | `examples/bundle.failure.json`                        | Example failure bundle validated against `BundleV1Schema`                                                     |
| `/examples/bundle.improvement.json` | `application/json` | `examples/bundle.improvement.json`                    | Example improvement bundle validated against `BundleV1Schema`                                                 |

### Generation Pipeline

Artifacts are generated by `apps/public-site/scripts/generate-public-artifacts.ts` during the `build` step (`pnpm run generate:artifacts && next build`). The pipeline also generates the search index (`/search-index.json`) and reference data consumed by `/docs/v1/reference/*` pages.

## Dashboard parity controls

The local candidate uses the existing dashboard tokens and primitives. Full audited
operation/option/role mappings and executable evidence are in
`interface-parity-remediation.md` (archived in `debugbundle-cloud`) and `spec/interface-parity-matrix.md`.

- Alerts and lifecycle webhooks share their create/edit fields and preserve disabled
  state, all supported events, exact cooldown seconds and optional config. Alerts
  expose service scope, digest window, project cooldown scope and signing creation/
  rotation. Returned secrets use one-time reveal states, never general list records.
  Group and member inspection supports cursors and a 1–100 page limit.
- Webhooks expose edit, enable/disable, confirmed delete, all test events, and retry
  of failed/disabled deliveries. Retry requires an enabled endpoint. Endpoint and
  delivery inventories accept limits 1–100 and remain capped lists without cursors.
- Agent credentials appear in project Tokens for owner/admin management. Creation
  remains server-gated off by default; unavailable creation is explicit. Optional
  expiry is a future UTC timestamp no later than 90 days; omission retains the
  server's 30-day default. List/revoke never return a browser reveal secret.
- Incident detail includes Context and Logs. Logs contain event metadata, with a
  level filter, 1–100 page limit and opaque cursors; raw sensitive messages are not
  introduced. Context preserves explicit pending/failed/partial artifact states.
- Weekly reports expose email delete, enabled/schedule/timezone and Slack destination
  or direct webhook configuration. Email channels remain unique per project. Slack
  schedule create/edit remains Team-gated, with preserved read/delete after downgrade.
  Lists accept 1–100 records without claiming cursor support or exact totals.
- Improvement detail keeps its seven-day shortcut and adds a future UTC snooze time.
- Analytics exposes Actions and retained journey-sample inventory within existing
  navigation. Metrics share custom UTC/relative windows, hourly/daily granularity,
  supported dimensions and up to eight custom dimensions. Overview opportunities
  use the same time/service/environment scope. Opportunity and bundle inventories
  add their existing kind/status/severity/bundle-state options and page limits.
  Inventory endpoints do not apply metric dimension filters. Journey sample inventory
  supports service/environment/tag/limit/cursor, independently of aggregate windows.
  Saved flow reports retain their API's 7d/30d/90d window contract. Bundle generation
  preserves exact UTC timestamps, relative durations, opportunity context and JSON
  specification filters; worker application of scope is described above.

Project changes and unmounts cancel stale reads and discard late mutation results
in changed management flows. Server authorization, paid-tier/quota checks, CSRF,
restricted five-tool agent MCP and 23-tool hosted read-only MCP remain authoritative.
The ordinary/local-auth catalog has 130 tools; legacy tool schemas and descriptions
remain frozen. This is an unpublished source candidate, not a live acceptance claim.

### Complete webhook test event adapters

CLI `webhook test --event` accepts all eight values of the existing webhook event
enum. Omitting the option retains `verification.passed`. Ordinary/local-auth MCP and
OpenClaw expose the additive `test_webhook_event` tool with required `projectId`,
`webhookId` and `eventType`; the frozen `test_webhook` schema remains unchanged. Both
use the existing scoped API test route and signed synthetic envelope. A synthetic
test does not create real incidents or bundles or reproduce a real lifecycle payload.
Hosted OAuth and restricted agent-read catalogs remain unchanged.

`SyntheticWebhookTestPayloadSchema` extends the retained verification test schema
with the complete event enum. `WebhookEventPayloadSchema` accepts real lifecycle
payloads and synthetic test envelopes for every supported event. Synthetic envelopes
contain `test: true` and `data.message`; they do not represent real lifecycle artifacts.
The legacy verification schema, API-emitted format and signing behavior are retained.

In production (`NODE_ENV=production`), legacy static billing links no longer act as a fallback for incomplete dynamic Stripe configuration. The existing unavailable-billing response is returned. Local/manual link scaffolding remains compatible. Team-to-Solo uses the approved same-subscription scheduled-change interface described below.

### Billing plan-change interface (FR-BIL-09)

| Method | Path                              | Owner operation                                           |
| ------ | --------------------------------- | --------------------------------------------------------- |
| GET    | `/v1/billing/plan-change`         | Read owned pending schedule or null                       |
| POST   | `/v1/billing/plan-change/preview` | `{}`; read a signed quote, no payment/schedule mutation   |
| POST   | `/v1/billing/plan-change`         | `{confirmation_token}`; schedule Team to Solo at renewal  |
| DELETE | `/v1/billing/plan-change`         | `{schedule_id}`; release the exact owned pending schedule |

Browser sessions require verified owner access and CSRF for writes; owner access tokens are supported. Organization identity comes from authentication. All responses are no-store. Quote fields: `confirmation_token`, `expires_at`, `effective_at`, `target_plan:"solo"`, `currency`, `amount_due:0`, `tax`, `monthly_total`, `additional_capacity_units`; optional `resume_required:true` identifies a previously confirmed uncertain operation, retaining its original token/parameters. Taxes/discounts at renewal can change the final invoice. State responses contain `pending_change:null` or `{schedule_id,target_plan:"solo",effective_at,additional_capacity_units}`. These fields do not extend the existing strict billing-summary response.

Malformed input returns 400; unauthenticated 401; role/verification/CSRF failure 403; unsafe state, stale quote or conflicts 409; limits 429; unavailable billing/provider 503. A timeout does not imply failure at Stripe: retry the same confirmed operation. CLI: `billing plan-change status|preview|schedule --confirmation-token <token>|cancel --schedule-id <id>` with common auth/json options. CLI conflicts exit 5. Ordinary MCP `billing_plan_change` accepts `action`, `bearerToken`, and action-specific `confirmationToken` or `scheduleId`; preview and explicit confirmation precede schedule. All adapters call the shared billing domain.

First-purchase and anti-card-testing policy (`FR-BIL-10`, superseding the temporary 7-day wait): verified owners may subscribe directly from Free or on Day 0 of an active 14-day trial without waiting (`paid_purchase_locked` is no longer returned). `POST /v1/billing/checkout` and `POST /v2/offers/checkout` require a verified owner email (`403 email_verification_required`), hourly sliding-window checkout limits (3/hour per user account and 5/hour per IP, `429 rate_limited` with `Retry-After`), and server-side Cloudflare Turnstile verification (`400 turnstile_token_required`, `403 turnstile_verification_failed`) when configured (`POST /v1/auth/request-code` enforces the same Turnstile check). Stripe Checkout sessions set `payment_method_options.card.request_three_d_secure: "any"`. Existing billing summary, CLI/MCP retrieval, paid plan management, completed-payment confirmation, and successful `{url}` payloads remain unchanged. See FR-BIL-10 and AC-BILL-09.

### Consolidation candidate: explicit automation scope

The unreleased project/service candidate adds optional
`project_scope: "current_project"` to capture-rule, alert, webhook and GitHub-rule
PATCH bodies. It snapshots the current origin closure. Ordinary edits preserve
the previous scope; later merges never silently expand an old rule. CLI update
commands accept `--project-scope current_project`; ordinary MCP update tools use
`projectScope: "current_project"`. Existing response keys, rule IDs, signing
secrets, destination associations and delivery namespaces remain unchanged.

## Cloud artifact cache safety

CLI, MCP and OpenClaw validate incident IDs before cloud incident URL dispatch
and before any cache side effect. IDs contain 1–255 ASCII letters, digits, dots,
underscores or hyphens, beginning with a letter or digit. Invalid input returns
`invalid_incident_id` without a request; improvement/project route components
likewise return `invalid_improvement_id` / `invalid_project_id` before HTTP dispatch. Existing UUID and opaque IDs are retained.
Cloud caches reject symbolic links, use bounded reads and guarded atomic writes,
and retain unknown files during expiry pruning. A confirmed remote lifecycle
mutation remains successful when optional cache synchronization fails.

## Retained local artifact safety

Local `bundle_path` must match `.debugbundle/bundles/local/<name>.bundle.json`;
`reproduction_path` must match `.debugbundle/bundles/local/reproductions/<name>.reproduction.json`.
Names start with an ASCII letter/digit and contain letters, digits, dots,
underscores or hyphens. Paths are relative and canonical. Invalid metadata returns
`invalid_local_artifact_path`; reads, rebuilds and cleanup reject links and preserve
invalid retained state. Local state/processing writes use guarded atomic replacement;
file reads are bounded to the opened file's size without lowering existing state allowances.

## Business extension contract

The approved Business contract governs additive tier/interval, organisation access, member-token scope, referral and report data/interfaces. Implementations use shared domain services and ordered forward migrations before runtime activation. Legacy monthly request/response defaults, project tokens, artifact schemas and restricted MCP/OAuth profiles remain supported. New interval-aware responses never place annual totals in monthly-specific fields. Business-only referral operations distinguish partner, customer owner and DebugBundle operator authority.

### Business referral attribution

The [referral accounting contract](referral-accounting.md) specifies the verified identity/Owner boundaries, Business-only eligibility, public-link cookie, shared API/CLI/ordinary MCP interfaces and minimal partner projection. Public codes grant no data access. Partner enrolment requires explicit versioned terms acceptance; replacing customer attribution requires explicit confirmation before checkout freezes the offer.

### Smart Report definitions

The Smart Report domain and source rules are in [smart-report-facts.md](smart-report-facts.md). Definition management is separate from existing weekly digest settings. The following member/session routes call the same `ReportDefinitionStore`; no request accepts actor identity, original-origin claims or arbitrary recipient email addresses.

| Method | Path                                                                   | Request / response                                                             |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| GET    | `/v1/organizations/{organizationId}/report-definitions`                | `{definitions:[...]}`; whole-scope readable records only                       |
| POST   | `/v1/organizations/{organizationId}/report-definitions`                | `{request_id:<UUID>,definition:<CreateReportDefinition>}` → `201 {definition}` |
| GET    | `/v1/organizations/{organizationId}/report-definitions/{definitionId}` | `{definition}` or scoped `404`                                                 |
| PATCH  | `/v1/organizations/{organizationId}/report-definitions/{definitionId}` | Full replacement with `expected_version` → `{definition}`                      |
| DELETE | `/v1/organizations/{organizationId}/report-definitions/{definitionId}` | `{expected_version,expected_organization_id?}` → `{deleted:true}`              |

Create/replacement fields are `name`, `cadence` (`daily`, `weekly`, `monthly`), explicit `project_ids`, verified `recipient_user_ids` (default empty), `privacy_mode` (`full` default or `restricted`), `source_collection_consent`, nullable `{time,timezone}` schedule and `enabled` (default false). Full mode requires explicit source consent; enabled schedules require a schedule. Weekly overlap requires `weekly_overlap:"keep_existing"`. Replacement additionally accepts `resume_after_review` (default false); only a current Owner can explicitly clear a plan-loss review pause. Browser submissions may include `expected_organization_id`; it must match both the selected target and the current browser workspace. Other authorised direct project administration does not require an organisation membership.

Creation is idempotent under the same organisation/request UUID/actor/parsed command. Reusing a UUID for changed input returns `409 report_request_conflict`. Concurrent creates share the current plan-specific definition cap. Stale edits/deletions return `409 report_version_conflict`. Wrong workspace, definition cap and missing weekly-overlap confirmation are `409`; invalid scope/recipient input is `400`; insufficient current role/verification/credential/plan is `403`. Unreadable definitions return scoped `404`. Responses are `no-store` and omit private credential metadata.

The shared validated transport is `packages/report-client`. CLI commands are `reports list <org>`, `reports get <org> <definition>`, `reports create <org> --request-id <stable-uuid> --definition-json <json>`, `reports update <org> <definition> --definition-json <json-with-expected_version>` and `reports delete <org> <definition> --expected-version <n>`. All support existing `--auth-file` and `--json`. Reuse the same creation request UUID after a lost acknowledgement; obtain the saved version before replacing/deleting.

Ordinary MCP operations are `list_report_definitions`, `get_report_definition`, `create_report_definition`, `update_report_definition` and `delete_report_definition`. Inputs use the same validated definitions, explicit organisation and resource IDs, creation request UUID and expected versions. Creation/update annotations disclose future scheduled model/email egress. Restricted hosted/OAuth catalogues gain no operations. Generation, completed report reads, rendering and delivery remain separate work in progress; saving a definition does not establish that those paths are qualified.

### Smart Report runs

The following authenticated routes share `ReportRunAdmissionStore` and `ReportRunManagementStore`. New generation is enabled only by the server's explicit Smart Report configuration; retained content and cleanup keep their separate access/retention rules. All responses are private/no-store. Expanded storage records, provider requests and financial receipts are never public DTOs.

| Method | Path                                                        | Request/result                                                               |
| ------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/v1/organizations/{organizationId}/reports`                | `limit=1..100` (default 25), optional opaque `cursor` → `{runs,next_cursor}` |
| GET    | `/v1/organizations/{organizationId}/reports/{runId}`        | `{run}` under current access to every frozen origin                          |
| POST   | `/v1/organizations/{organizationId}/reports`                | `ReportRunCommand` → `202 {run}`                                             |
| POST   | `/v1/organizations/{organizationId}/reports/{runId}/cancel` | Optional `{expected_organization_id}` → `{run}`                              |
| DELETE | `/v1/organizations/{organizationId}/reports/{runId}`        | Optional `{expected_organization_id}` → `{deleted:true}`                     |

`ReportRunCommand` requires a stable UUID `request_id`, `definition_id`, positive `expected_version` and an explicit completed UTC `period` matching the definition cadence. Optional `regenerate_from_run_id` creates a new, charged generation. Optional `send_email` defaults to false. Browser mutations may bind the reviewed workspace with `expected_organization_id`. Reuse the identical command/UUID for transport retries; changing it under the same UUID conflicts. The server derives manual/regeneration kind and the actual member/session credential, model profile, budget, scope and recipients. Requests claiming those fields are rejected.

Metadata history requires current access to the entire frozen origin set. Generation/cancellation/deletion require current administration of every origin; organisation membership alone does not replace project administration. A scoped read token cannot mutate. A history page can contain no readable records and still return a cursor; continue until `next_cursor` is null. Cursors must come from an earlier response. Malformed input returns 400, unavailable scope 404, policy refusal 403, stale context/version/identity/state 409 and exhausted quotas 429. Error bodies contain stable safe codes.

CLI: `debugbundle report-runs list|get|generate|cancel|delete <organization-id> [<run-id>]`. Listing supports `--limit` and `--cursor`; generation accepts `--command-json` with the exact command above. All commands support `--auth-file` and `--json`. Definition commands remain `debugbundle reports ...`.

Ordinary MCP: `list_reports`, `get_report`, `generate_report`, `cancel_report`, `delete_report`, using the same shared HTTP client. Generation is explicitly an external-effect operation and command-idempotent; deletion is destructive. These tools do not widen restricted read-only/OpenAI tool catalogues.

Deleting a definition also removes its retained run history and schedules private-object cleanup. Disable a definition to stop future schedules while retaining history. Cancelling/deleting work does not recall delivered email or erase already paid/uncertain provider costs; minimal financial receipts remain under the financial retention contract.

### Smart Report content and HTML

`GET /v1/organizations/{organizationId}/reports/{runId}/document` returns the strict `{document,available_source_refs}` canonical content view. `GET .../{runId}/html` returns static escaped `text/html` under a restrictive CSP, with no scripts, remote assets or untrusted generated URLs. Both are authenticated, rate-limited and `Cache-Control: no-store`. They do not call a model, consume a generation or extend retention. Storage reads have a one-MiB body limit and fifteen-second deadline, verify the content-addressed hash and bind run, organisation, definition, scope, period, mode and expiry before use. A current mandatory-redaction failure withholds the whole document. The current reader's entire saved origin scope is checked again after object IO; archived reading does not impersonate or depend on the departed creator and remains available after downgrade until report expiry.

The content view's source availability comes from bounded primary-key reads of currently retained incident/improvement evidence under its current governing retention. It does not change frozen numbers or narrative. Authenticated `GET .../{runId}/sources/{reference}` rechecks the complete report and source retention, then returns `303 Location` with the trusted configured dashboard origin and a validated DebugBundle project detail path. Unavailable/expired evidence returns `404 {error:"report_source_unavailable"}`; links are never public bearer URLs.

CLI `report-runs content` returns the same canonical JSON; `report-runs html` returns the shared renderer's HTML (or `{html}` with `--json`). Ordinary MCP `get_report_content` and `get_report_html` use the same authenticated client and renderer. Restricted/OpenAI tool catalogues remain unchanged. All formats retain server-computed metric comparisons, explicit partial/unavailable coverage, recorded resolutions, selected urgent work, qualitative analysis when available, and its absence when unavailable. Generated prose never supplies arithmetic or source URLs.

### Smart Report PDF

Authenticated member/session endpoints share `ReportPdfStore` and the canonical document used by HTML. Every operation requires current reader access to the entire frozen scope; retained archives remain readable after downgrade. All responses are private/no-store.

| Endpoint                                                        | Behaviour                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/organizations/:organizationId/reports/:runId/pdf`      | `{pdf:{run_id,status,retry_after_seconds}}`; status is `not_requested`, `queued`, `processing`, `ready` or `failed`.                                                                                                                                                 |
| `POST /v1/organizations/:organizationId/reports/:runId/pdf`     | Optional strict `{expected_organization_id}`. Returns 202 while preparing or 200 for cached output. Coalesces live requests; no AI call or logical generation charge. Requires a read grant, CSRF for browser sessions and the management write request-rate budget. |
| `GET /v1/organizations/:organizationId/reports/:runId/pdf/file` | Authenticated `application/pdf` attachment, server-generated UUID filename, at most five MiB. Returns 409 `report_pdf_not_ready` until ready; expiry/privacy/access rules are checked again before returning bytes.                                                  |

CLI commands are `report-runs pdf-status`, `report-runs pdf-prepare` and `report-runs pdf-download <organization-id> <run-id> --output <new-file.pdf>`. Downloads validate the complete bounded response, use private file permissions and atomically refuse overwrites, including concurrent creation. There is no force option.

Ordinary MCP `prepare_report_pdf` and `get_report_pdf` return `{pdf,download_url,requires_authentication:true}`. The location is null until ready and otherwise uses the configured API origin. It contains no bearer token, object-store key or public signature. Download requires an authenticated HTTP client; binary content is not embedded in model context. Restricted/OpenAI catalogues remain unchanged.

The dashboard uses `/reports` for definitions and retained history, `/reports/definitions/new` and `/reports/definitions/:definitionId/edit` for the approved full-page editor, and `/reports/:organizationId/:runId` for a canonical report. Full mode starts selected with collection consent unchecked. The editor retains a failed draft, requires explicit projects and accepts only people returned through existing authorised people/member interfaces; the domain verifies recipients against the whole scope. Manual generation defaults to no email, retries retain the exact command identity, and regeneration explicitly confirms another allowance charge. Definition deletion confirms that its history cascades; disabling schedules preserves archives. Viewers have no report mutation controls, but may prepare/read PDF archives under their current whole-scope grant.

Report PDF hyperlinks use only the configured dashboard origin and the validated saved organisation/run path. The fixed child receives this optional location in its closed input envelope; it cannot accept a credential-bearing, query-bearing, fragment-bearing or mismatched report destination. HTML and dashboard source links continue through authenticated current-evidence gateways.

### Smart Report email states

`GET /v1/organizations/:organizationId/reports/:runId/deliveries` returns `{deliveries:[{id,run_id,recipient_user_id,status,reason,created_at,updated_at,accepted_at}]}`. The array has at most ten records. This private/no-store read requires current access to the whole published scope, including for retained archives after downgrade. Deleted recipients are null. Provider message IDs, email addresses, attempt identities, job payloads and report bodies are excluded.

States are `queued`, `sending`, `accepted`, `failed`, `uncertain`, `suppressed` and `cancelled`. Accepted means the provider accepted the message; it does not claim inbox delivery. Sending and uncertain outcomes hold their notification allowance conservatively. Definite rejection may retry through the existing bounded job backoff without AI or another generation. Uncertain sends never repeat automatically. This endpoint does not send, retry or reconcile mail.

CLI: `debugbundle report-runs deliveries <organization-id> <run-id> [--auth-file <path>] [--json]`. Ordinary MCP: `list_report_deliveries`, with strict bearer/organisation/run identity only and read-only annotations. Restricted/OpenAI catalogues remain unchanged. The dashboard shows the same safe states and distinguishes provider acceptance from uncertain outcomes; format/status failures do not remove otherwise readable canonical content.

## Shared report allowance forecast

`GET /v1/organizations/:organizationId/report-definitions/:definitionId/allowance`,
`debugbundle reports allowance <organization-id> <definition-id>` and ordinary
MCP `get_report_allowance` use the same validated allowance reader. A currently
readable whole-scope definition anchors access. The private/no-store response
contains the current anchored monthly billing window, quota, used/remaining
logical generations and upcoming configured schedule demand. Annual billing and
capacity units never multiply the pool. A partial-scope flag means only readable
schedules were included; no hidden definition names, origins or creators are
returned. Runnable schedules require their own saved creator's current authority.
One persisted overdue period is forecast per definition, followed by actual IANA
local delivery times up to the exclusive allowance end. DST does not duplicate
an occurrence. The forecast is bounded and read-only, changes no schedule and
reserves no quota. Only atomic generation admission determines actual acceptance;
excess scheduled runs retain their visible skipped-quota outcome.

The Reports overview shows this shared pool and warns when upcoming schedules
exceed the remaining generations. Manual requests and schedule changes can alter
demand. A failed allowance read does not hide saved definitions or report history.
The ordinary MCP capability does not expand restricted/OpenAI catalogues.

New Business purchase admission defaults closed. `BUSINESS_SALES_ENABLED=true`
also requires reporting to be enabled and its selected AI provider/profile to be
configured in API composition. Fresh Business checkout, upgrade preview/confirmation
and a new scheduled move to Business share this gate. Solo/Team admission and
existing Business interval changes, subscriptions, renewals, capacity, report
archives, accepted payment recovery and financial reconciliation remain available.
The switch does not revoke entitlements, cancel provider checkouts, invalidate
already admitted payments or alter scheduled operations. No provider catalogue
or live setting is changed by this local implementation.

Hosted Business launch compatibility: immutable API/worker images advertise a
verified `business-tier-v1` runtime contract. Hosted rollout preflight requires
Business-aware candidates and, after a Business-aware active release, a compatible
selected previous stable release even when sales are disabled. New sales also
require that retained rollback compatibility on environment-only activation.
The first bridge stays sales-disabled until a second verified code rollout has
made the rollback pair compatible. Existing installed databases still upgrade
through forward migrations before candidate startup; old binaries that map
Business to Free are not a valid post-activation rollback.

The local OpenAI 1.1 candidate adds `list_reports` and `get_report_content` under explicit `debugbundle:reports:read` consent. Their organisation is taken from the current grant, never an argument; existing grants and the original twenty-three declarations stay unchanged. Report content shares the existing artifact-read rate budget. See [the report-read contract](chatgpt-saved-reports.md).

### Self-hosted browser entitlement hint

`GET /v1/auth/session` and successful browser sign-in responses may include
`session.self_hosted: true` when the server runs with `SELFHOST_MODE=true`.
Hosted responses retain the previous shape. The optional hint lets the dashboard
show unlocked organisation administration and Smart Reports without relabelling
an account's billing plan. It grants no authority: live role, suspension, credential
scope, whole-report scope and consent checks remain mandatory server-side.

### Observed analytics filter choices

`GET /v1/analytics/filter-options` accepts `project_id`, `from`/`to` or `last`,
`granularity` (hour/day), `service`, `environment`, and `limit` (1–100, default 100).
It rejects metric dimension filters and unknown query fields. The existing
analytics project access, accepted-origin intersection, read rate limit and time
validation apply. Project ingestion tokens cannot read it. CLI
`debugbundle analytics filter-options --project <id> --last 30d --json` and ordinary
MCP `get_analytics_filter_options` use the same read. Restricted agent/OpenAI
catalogues are unchanged.

The response contains the normal `window`, `options` keyed by route, device_type,
browser, os, language, country, auth_state, referrer, utm_source, utm_medium and
utm_campaign, and `custom_dimensions` entries for current approved keys (max 8).
Each set has `values` and `truncated`; custom sets also have `key`. Values are
observed within the requested context, independent of the currently selected
metric dimensions, and ordered by aggregate reach then literal value. Each set
has at most 100 values and the storage response has a 256 KiB byte budget. Additional,
invalid, unsafe or over-budget literals are omitted with `truncated:true`, never
rewritten into different selectable values. Empty custom values are preserved;
no synthetic direct/unknown values are added. An empty set means no usable choices,
not zero activity or complete absence of other stored values. Missing read adapters
or unsafe response projection return 503; existing metric reads remain available.
The operation generates no artifact and consumes no AI or generation allowance.
Responses use `Cache-Control: no-store`; choices require fresh live access and
approved-key evaluation when read again.

## Weekly improvement reviews

The approved Smart Products contract adds a namespace
alongside existing deterministic opportunities. Every route uses member/session
authentication, actual credential identity, current complete saved origin access,
closed bounded payloads and `Cache-Control: no-store`. Reads never enqueue work.

| Method | Organization review path                                  | Result                                                                                                         |
| ------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| GET    | `/v1/organizations/{organizationId}/improvements/reviews` | `{reviews, next_cursor}`; optional `project_id`, `limit` 1–50, opaque `cursor`                                 |
| GET    | `…/reviews/{reviewId}`                                    | `{review}` safe period/project/status metadata                                                                 |
| GET    | `…/reviews/{reviewId}/bundle`                             | `{bundle, status}` unchanged saved export; null while pending/unavailable                                      |
| GET    | `…/reviews/{reviewId}/plan`                               | `{bundle, status}` saved content with bounded context and typed investigation/configuration/verification plans |
| GET    | `…/reviews/settings`                                      | `{settings}` explicit scope/version/consent/privacy/due/review state                                           |
| PATCH  | `…/reviews/settings`                                      | `{settings}`; current Owner only, expected version and optional workspace fence                                |
| GET    | `…/reviews/allowance`                                     | `{allowance}` separate anchored-month limit/used/remaining/period                                              |

The [planning extension](improvement-review-planning.md) adds evidence-linked next
checks through `improvements reviews plan` and `get_improvement_review_plan`.
There is one review path, with no format switch. Existing exports and receipts
stay immutable; the shared client can fall back to the export on older servers.
The changed prompt uses the existing AI qualification gate.

Settings replacement requires `expected_version`, `enabled`, `project_ids` (up to
10 UUIDs), `source_consent`; `privacy_mode` defaults `restricted`, with `full` also
accepted. Optional `expected_organization_id` fences browser workspace changes.
Enabled requires nonempty explicit selection and consent; plan caps are Team 5
projects/25 paid reviews and Business 10/50. Existing customers are off. Removing
scope/consent or narrowing privacy removes affected derived content; disabling
only the schedule preserves history. Uncertain paid holds remain. No arbitrary
actor, origin claims, destinations or recipient addresses are accepted.

Safe statuses: `queued`, `processing`, `ready`, `factual_only`, `no_data`,
`no_change`, `skipped_quota`, `paused_access`, `failed`. Bundle facts link retained
sources; source access/retention still govern navigation. Optional hypotheses are
unverified investigation suggestions. Minimal errors: invalid input 400,
unauthenticated 401, authority/plan 403, unavailable/expired 404, version/workspace
conflict 409, rate limiting 429, disabled new enablement 503 and safe failure 500.
No provider receipt, identity set or request hash appears in these responses.
Each source may include `related_refs` (up to eight distinct selected source
references). These carry recorded opportunity-to-incident relationships only;
unknown or self-references are invalid. Linkage is not a causal conclusion.

```text
debugbundle improvements reviews list ORGANIZATION_ID [--project-id UUID] [--limit 1..50] [--cursor CURSOR] [--json]
debugbundle improvements reviews get ORGANIZATION_ID REVIEW_ID [--json]
debugbundle improvements reviews bundle ORGANIZATION_ID REVIEW_ID [--json]
debugbundle improvements reviews plan ORGANIZATION_ID REVIEW_ID [--json]
debugbundle improvements reviews settings ORGANIZATION_ID [--json]
debugbundle improvements reviews configure ORGANIZATION_ID --settings-json JSON [--json]
debugbundle improvements reviews allowance ORGANIZATION_ID [--json]
```

All commands support the existing `--auth-file`. Ordinary MCP equivalents are
`list_improvement_reviews`, `get_improvement_review`,
`get_improvement_review_bundle`, `get_improvement_review_settings`,
`update_improvement_review_settings`, `get_improvement_review_allowance`,
`get_improvement_review_plan`.
The settings mutation declares destructive/open-world effects because it grants
recurring evidence processing and can delete derived content. Restricted agent,
OpenAI catalogs and OAuth grants do not expand. No manual paid regeneration,
email, webhook or code-edit operation exists in this version.
An ordinary MCP/CLI agent can ask for explicit consent in chat and configure the
weekly schedule using the actual Owner credential. It must present scope, privacy,
recurrence and allowance/provider effects first, save using `expected_version`,
then read back. Report definition create/replace follows the same consent/readback
pattern with cadence, time and recipients and current whole-scope administration.
Chat consent never grants permissions or bypasses operator/qualification gates.

Account export adds `improvement_review_settings` and `improvement_reviews`
sections, with safe bounded metadata and authenticated bundle URLs. Current Owner
and whole-scope privacy/access checks apply; private identity and financial attempt
metadata are excluded.

Report content adds `/v1/organizations/{organizationId}/reports/{runId}/document?version=2`
for intentional factual `report_document.v2` (`not_requested` analysis). Default
and `version=1` retain exact legacy v1 projection; existing strict clients and the
fixed OpenAI report reader remain compatible. Other report routes are unchanged.

### Creator programme management and analytics

Verified creators can read `GET /v2/offers/creator/code` for
`{ "can_replace": boolean }`. `POST /v2/offers/creator/code` continues to
reserve the first branded code with `{ "code": "..." }` while the creator
can accept new referrals, including when switching from the generated code. Add
`expected_code` with the current preferred branded code to explicitly request
one replacement. A stale code returns `409 creator_code_changed`. Earlier
aliases retain their owner and accepted referrals retain their attribution.

`GET /v2/referrals/analytics?days=30` accepts 7, 30 or 90 UTC calendar days
including the current day through `as_of`. It returns aggregate totals and daily
rows in ascending date order. Link visits count confirmed anonymous landings
under the creator's aliases. `visit_tracking_started_at` marks the start of
coverage. Earlier daily `visits` values are null. Referred accounts use attribution creation time,
first paid referrals use the service start of each verified eligible commission period,
and USD net commission uses the ledger recording time, including adjustments.
A verified account with no creator membership receives
`404 creator_membership_required`. Reads are private and uncached and require a
browser session or unrestricted member credential.

The public homepage uses `POST /v2/offers/visit-receipts` with a public
`code` and optional previous `receipt` after a short link opens. A successful
capture returns `{ visit: { receipt, expires_at } }` or `{ visit: null }`.
The site shares one receipt per link across browser tabs for up to 24 hours and
persists it before sending a confirmation.
`POST /v2/offers/visits` confirms `{ receipt }` once and returns
`{ recorded: boolean }`. Both endpoints require the configured public Origin
and have a separate per-IP rate limit. Automation, expiry, unavailable codes
and replays do not add counts. Visit records carry no account identity or
payment authority and are pruned outside the 90-day UTC reporting window.

The CLI uses `offers creator_code_status`, `offers code --code CODE
--expected-code CURRENT`, and `offers creator_analytics --days 30`. Ordinary MCP
uses `get_creator_code_status`, `claim_creator_code` with optional
`expected_code`, and `get_creator_referral_analytics`.

### Signed-in project and operator navigation

Project browser links include a name prefix and an encoded project UUID. UUID
links and older name prefixes resolve through the same project access check and
preserve descendant paths, query parameters and fragments. The API, CLI and MCP
continue to address projects by UUID.

The signed-in Internal area links to `/internal/analytics`,
`/internal/programmes` and `/internal/maintenance` according to each surface’s
existing browser access check. Older operator URLs redirect to the matching tab.
The shared email-code prompt restores the selected tab after verification. The web client opts into
visibility hints on its existing session read and email-code verification using
`Accept: application/json; profile=debugbundle-internal`. The response's
`internal_access` object contains only eligible sections. Each section still
checks the request against its server-owned operator gate.

### Workspace incident trends

`GET /v1/incidents/trends?timezone=Europe%2FLjubljana` uses the same live member, organisation and retained-origin access checks as the incident list. The optional IANA zone defaults to UTC. Supply `project_id` to constrain the existing read to that project and its authorised origins. Ordinary MCP exposes `get_incident_trends` with optional `projectId`. CLI exposes `debugbundle incidents trends --project-id <uuid> --timezone Europe/Ljubljana --json`.

The result contains `today`, project counts, seven local dates in `days` and week/month comparisons. The additive `month_days` field covers the local date one calendar month earlier through today when the month comparison is available. It is null when monthly access or comparison coverage is unavailable. Today includes distinct retained incidents opened or regressed since local midnight. Earlier dates count distinct incidents observed on each day. Each comparison carries the signed change in active and regressed backlog and the distinct activity on the earlier day through the same local time. Coverage before the forward migration yields null. Month comparison requires paid access for every contributing project, or self-host. Only identifiers, timestamps and numeric changes are retained in the 33-day transition window. Project deletion removes its history.
