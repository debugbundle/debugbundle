import { randomBytes, randomUUID } from "node:crypto";
import type { SecurityFinding, SecuritySeverity } from "../../shared-types/src/security-events.js";
import { getTierCapabilities, isSelfHostMode } from "../../shared-types/src/index.js";
import { nextDailyNotificationAt } from "../../shared-types/src/notification-schedule.js";
import type { EmailTransport } from "../../email/src/email-types.js";
import { buildEmailBrandMarkUrl } from "../../email/src/email-layout.js";
import { lockAlertAdmissionForProject } from "./alert-delivery-admission.js";
import { readMatchingAlertCandidates } from "./alert-delivery-store.js";
import { decryptIntegrationSecret } from "./integration-secret-crypto.js";
import {
  queueAllowanceLimitReachedNotification,
  queueAllowanceThresholdNotifications
} from "./operational-email-notifications.js";
import type { NotificationPreferencesStore } from "./notification-preferences-store.js";
import {
  buildSecurityDiscordPayload,
  buildSecuritySlackPayload,
  buildSecurityWebhookPayload,
  dashboardBaseSchema,
  postGuardedSecurityJson,
  renderSecurityEmailBatch,
  resolveSecurityDestinationKey,
  safeSecurityAlertPayload,
  type ClaimedSecurityDeliveryRow
} from "./security-delivery-format.js";
import type { SlackDestinationStore } from "./slack-destination-store.js";
import { runInTransaction } from "./transaction.js";
import type {
  AlertConditionType,
  AlertRuleForDelivery,
  OperationalEmailDeliveryStore,
  Queryable
} from "./types.js";

export { dashboardBaseSchema };

const DEFAULT_EMAIL_AGGREGATION_WINDOW_SECONDS = 10;
const MAX_EMAIL_BATCH_SIZE = 25;
const MAX_DELIVERY_ATTEMPTS = 4;
const DEFAULT_HTTP_TIMEOUT_MS = 10_000;

export function securityAlertShareLimit(monthlyLimit: number): number {
  if (monthlyLimit <= 0) return 0;
  return Math.min(monthlyLimit, Math.max(5, Math.floor(monthlyLimit * 0.2)));
}

export interface SecurityAlertEnqueueInput {
  db: Queryable;
  preferences: Pick<NotificationPreferencesStore, "decide">;
  emailAggregationWindowSeconds?: number;
}

export interface SecurityAlertDeliveryInput {
  db: Queryable;
  transport: EmailTransport | null;
  baseUrl: string | null;
  emailAssetBaseUrl?: string | null;
  preferences: Pick<NotificationPreferencesStore, "decide">;
  slackDestinationStore?: Pick<SlackDestinationStore, "getSlackDestinationSecretForDelivery">;
  integrationSecretEncryptionKey?: string;
  operationalEmailDeliveryStore?: Pick<
    OperationalEmailDeliveryStore,
    "queueProjectOperationalEmailDelivery"
  >;
  httpTimeoutMs?: number;
}

type PendingFindingRow = {
  id: string;
  source_id: string;
  project_id: string;
  service: string;
  environment: string;
  name: SecurityFinding["name"];
  action: string;
  severity: SecuritySeverity;
  episode_count: number;
  last_at: Date;
  eligible: boolean;
};

function matchingConditionTypesForFinding(
  severity: SecuritySeverity,
  episodeCount: number
): AlertConditionType[] {
  // Always honor dedicated security_finding rules (including low-severity probes).
  if (severity === "low") return ["security_finding"];
  // Medium+ findings automatically flow through standard incident alert rules.
  const conditions: AlertConditionType[] = [
    "security_finding",
    "new_incident",
    "severity_threshold"
  ];
  if (episodeCount > 1) conditions.push("incident_regressed");
  return conditions;
}

/** Stage A: match newly opened or recurred security findings against existing enabled
 * project alert rules and enqueue durable, deduplicated deliveries. */
export async function enqueueDueSecurityAlerts(
  input: SecurityAlertEnqueueInput
): Promise<{ processed: boolean }> {
  const { db, preferences } = input;
  const emailWindowSeconds =
    input.emailAggregationWindowSeconds ?? DEFAULT_EMAIL_AGGREGATION_WINDOW_SECONDS;

  return runInTransaction(db, async (tx) => {
    const finding = (
      await tx.query<PendingFindingRow>(
        `SELECT f.id, f.source_id, s.project_id, s.service, s.environment,
                f.name, f.action, f.severity, f.episode_count, f.last_at,
                (f.status = 'open'
                 AND f.last_at > now() - interval '30 hours'
                 AND s.enabled
                 AND s.revision = f.revision
                 AND (s.automatic OR s.secret_hash IS NOT NULL)
                 AND o.suspended_at IS NULL
                 AND s.project_id = debugbundle_canonical_project(s.project_id)) AS eligible
         FROM security_findings f
         JOIN security_sources s ON s.id = f.source_id
         JOIN projects p ON p.id = s.project_id
         JOIN organizations o ON o.id = p.organization_id
         WHERE f.alert_pending_at IS NOT NULL AND f.alert_pending_at <= now()
         ORDER BY f.alert_pending_at, f.id
         LIMIT 1
         FOR UPDATE OF f SKIP LOCKED`,
        []
      )
    ).rows[0];
    if (!finding) return { processed: false };

    await tx.query("UPDATE security_findings SET alert_pending_at = NULL WHERE id = $1", [
      finding.id
    ]);
    if (!finding.eligible) return { processed: true };

    const lifecycleEvent = finding.episode_count > 1 ? "incident_regressed" : "new_incident";
    const conditions = matchingConditionTypesForFinding(finding.severity, finding.episode_count);
    const matchedRules: AlertRuleForDelivery[] = [];
    for (const condition_type of conditions) {
      const page = await readMatchingAlertCandidates(tx, {
        project_id: finding.project_id,
        condition_type,
        service_name: finding.service,
        environment: finding.environment,
        severity: finding.severity,
        lifecycle_event: lifecycleEvent
      });
      matchedRules.push(...page.alerts);
    }

    const seenDestinations = new Set<string>();
    for (const rule of matchedRules) {
      const destinationKey = resolveSecurityDestinationKey(rule.channel, rule.config);
      if (!destinationKey) continue;
      const dedupeKey = `${rule.channel}:${destinationKey}`;
      if (seenDestinations.has(dedupeKey)) continue;
      seenDestinations.add(dedupeKey);

      if (rule.cooldown_seconds > 0) {
        const recent = await tx.query<{ id: string }>(
          `SELECT id FROM security_alert_deliveries
           WHERE alert_id = $1 AND finding_id = $2
             AND status IN ('pending', 'sending', 'delivered')
             AND created_at >= now() - ($3::int * interval '1 second')
           LIMIT 1`,
          [rule.alert_id, finding.id, rule.cooldown_seconds]
        );
        if (recent.rows.length > 0) continue;
      }

      const policy = await preferences.decide({
        project_id: finding.project_id,
        channel: rule.channel,
        ...(rule.channel === "email" ? { recipient: destinationKey } : {}),
        occurred_at: finding.last_at.toISOString()
      });

      if (policy.mode === "off") {
        await tx.query(
          `INSERT INTO security_alert_deliveries(
             id, alert_id, project_id, finding_id, episode_number, channel,
             destination_key, delivery_mode, status, next_attempt_at, last_error
           ) VALUES($1, $2, $3, $4, $5, $6, $7, 'immediate', 'suppressed', NULL, $8)
           ON CONFLICT (finding_id, episode_number, channel, destination_key) DO NOTHING`,
          [
            randomUUID(),
            rule.alert_id,
            finding.project_id,
            finding.id,
            finding.episode_count,
            rule.channel,
            destinationKey,
            policy.reason
          ]
        );
        continue;
      }

      let deliveryMode: "immediate" | "daily" = "immediate";
      let nextAttemptAt: string;
      if (rule.channel === "email" && policy.mode === "daily") {
        deliveryMode = "daily";
        nextAttemptAt = nextDailyNotificationAt(policy.daily, finding.last_at);
      } else if (rule.channel === "email" && emailWindowSeconds > 0) {
        nextAttemptAt = new Date(Date.now() + emailWindowSeconds * 1000).toISOString();
      } else {
        nextAttemptAt = new Date().toISOString();
      }

      await tx.query(
        `INSERT INTO security_alert_deliveries(
           id, alert_id, project_id, finding_id, episode_number, channel,
           destination_key, delivery_mode, status, next_attempt_at
         ) VALUES($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9::timestamptz)
         ON CONFLICT (finding_id, episode_number, channel, destination_key) DO NOTHING`,
        [
          randomUUID(),
          rule.alert_id,
          finding.project_id,
          finding.id,
          finding.episode_count,
          rule.channel,
          destinationKey,
          deliveryMode,
          nextAttemptAt
        ]
      );
    }

    return { processed: true };
  });
}

const DELIVERY_SELECT = `SELECT
  d.id, d.alert_id, d.project_id, p.name AS project_name,
  COALESCE(o.plan, 'free') AS organization_plan,
  d.finding_id, d.episode_number, d.channel, d.destination_key, d.delivery_mode, d.attempts,
  ar.is_enabled AS rule_enabled, ar.config AS rule_config, ar.signing_secret,
  s.service, s.environment, f.name, f.action, f.severity, f.status,
  f.first_at, f.last_at, f.total, f.distinct_count, f.largest, f.reasons,
  (f.status = 'open'
   AND f.last_at > now() - interval '30 hours'
   AND s.enabled
   AND s.revision = f.revision
   AND (s.automatic OR s.secret_hash IS NOT NULL)
   AND o.suspended_at IS NULL
   AND s.project_id = debugbundle_canonical_project(s.project_id)) AS finding_eligible
 FROM security_alert_deliveries d
 JOIN alert_rules ar ON ar.id = d.alert_id
 JOIN security_findings f ON f.id = d.finding_id
 JOIN security_sources s ON s.id = f.source_id
 JOIN projects p ON p.id = d.project_id
 JOIN organizations o ON o.id = p.organization_id`;

async function ensureWebhookSigningSecret(
  tx: Queryable,
  alertId: string,
  current: string | null
): Promise<string> {
  if (typeof current === "string" && current.length > 0) return current;
  const generated = `dbundle_asec_${randomBytes(32).toString("base64url")}`;
  const updated = await tx.query<{ signing_secret: string }>(
    `UPDATE alert_rules
     SET signing_secret = COALESCE(signing_secret, $2),
         updated_at = now()
     WHERE id = $1
     RETURNING signing_secret`,
    [alertId, generated]
  );
  return updated.rows[0]?.signing_secret ?? generated;
}

/** Stage B: claim due security alert deliveries (batching emails per project + recipient),
 * enforce the monthly allowance with a 20% (min 5) protective security share sub-cap,
 * and dispatch via Email, Slack, Discord, or HMAC-signed Webhook. */
export async function deliverSecurityAlerts(
  input: SecurityAlertDeliveryInput
): Promise<{ processed: boolean }> {
  const { db, transport, baseUrl, emailAssetBaseUrl, preferences } = input;
  const timeoutMs = input.httpTimeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const selfHost = isSelfHostMode();
  const dashboard = baseUrl ? dashboardBaseSchema.safeParse(baseUrl) : null;

  type OperationalNotice = {
    kind: "threshold" | "limit";
    projectId: string;
    previousUsed: number;
    nextUsed: number;
    limit: number;
    startsAt: string;
    endsAt: string;
  };

  const { claimed, operationalNotice } = await runInTransaction(db, async (tx) => {
    let notice: OperationalNotice | null = null;
    const lead = (
      await tx.query<ClaimedSecurityDeliveryRow>(
        `${DELIVERY_SELECT}
         WHERE d.status IN ('pending', 'sending') AND d.next_attempt_at <= now()
         ORDER BY d.next_attempt_at, d.id
         LIMIT 1
         FOR UPDATE OF d SKIP LOCKED`,
        []
      )
    ).rows[0];
    if (!lead) return { claimed: undefined, operationalNotice: null };

    const batch: ClaimedSecurityDeliveryRow[] = [lead];
    // Batch uncharged pending emails for the same recipient + mode into one delivery.
    if (lead.channel === "email" && lead.attempts === 0) {
      const peers = await tx.query<ClaimedSecurityDeliveryRow>(
        `${DELIVERY_SELECT}
         WHERE d.status = 'pending'
           AND d.attempts = 0
           AND d.id <> $1
           AND d.project_id = $2
           AND d.channel = 'email'
           AND d.destination_key = $3
           AND d.delivery_mode = $4
           AND d.next_attempt_at <= now()
         ORDER BY d.next_attempt_at, d.id
         LIMIT $5
         FOR UPDATE OF d SKIP LOCKED`,
        [
          lead.id,
          lead.project_id,
          lead.destination_key,
          lead.delivery_mode,
          MAX_EMAIL_BATCH_SIZE - 1
        ]
      );
      batch.push(...peers.rows);
    }

    const markIds = async (
      ids: readonly string[],
      status: string,
      lastError: string | null,
      nextAttemptAt: string | null = null
    ): Promise<void> => {
      if (!ids.length) return;
      await tx.query(
        `UPDATE security_alert_deliveries
         SET status = $2, last_error = $3, next_attempt_at = $4::timestamptz, updated_at = now()
         WHERE id = ANY($1::uuid[])`,
        [ids, status, lastError, nextAttemptAt]
      );
    };

    const eligible: ClaimedSecurityDeliveryRow[] = [];
    const suppressedIds: string[] = [];
    for (const row of batch) {
      const slackAllowed =
        row.channel !== "slack" || getTierCapabilities(row.organization_plan).slack_integration;
      if (!row.finding_eligible || !row.rule_enabled || !slackAllowed) {
        suppressedIds.push(row.id);
        continue;
      }
      if (row.attempts >= MAX_DELIVERY_ATTEMPTS) {
        await markIds([row.id], "failed", "max_attempts_exceeded");
        continue;
      }
      eligible.push(row);
    }
    if (suppressedIds.length) await markIds(suppressedIds, "suppressed", "finding_or_rule_inactive");
    if (!eligible.length) return { claimed: null, operationalNotice: null };

    const primary = eligible[0]!;
    const policy = await preferences.decide({
      project_id: primary.project_id,
      channel: primary.channel,
      ...(primary.channel === "email" ? { recipient: primary.destination_key } : {}),
      occurred_at: primary.last_at.toISOString()
    });
    if (policy.mode === "off") {
      await markIds(
        eligible.map((r) => r.id),
        "suppressed",
        policy.reason
      );
      return { claimed: null, operationalNotice: null };
    }

    if (primary.channel === "email" && (!transport || !dashboard?.success)) {
      await markIds(
        eligible.map((r) => r.id),
        "suppressed",
        "email_transport_unconfigured"
      );
      return { claimed: null, operationalNotice: null };
    }

    let webhookSigningSecret: string | undefined;
    if (primary.channel === "webhook") {
      webhookSigningSecret = await ensureWebhookSigningSecret(
        tx,
        primary.alert_id,
        primary.signing_secret
      );
    }

    // Enforce monthly alert allowance + protective 20% (min 5) security share sub-cap on first attempt.
    if (primary.attempts === 0) {
      const admission = await lockAlertAdmissionForProject(tx, primary.project_id);
      const { used, limit, starts_at, ends_at } = admission.allowance;
      if (used >= limit) {
        await markIds(
          eligible.map((r) => r.id),
          "limited",
          "monthly_alert_limit_reached"
        );
        if (!selfHost) {
          notice = {
            kind: "limit",
            projectId: primary.project_id,
            previousUsed: used,
            nextUsed: used,
            limit,
            startsAt: starts_at,
            endsAt: ends_at
          };
        }
        return { claimed: null, operationalNotice: notice };
      }
      const shareLimit = securityAlertShareLimit(limit);
      const securityUsed =
        (
          await tx.query<{ used: number }>(
            `SELECT count(*)::int AS used FROM alert_delivery_usage
             WHERE organization_id = $1 AND security
               AND accounted_at >= $2::timestamptz AND accounted_at < $3::timestamptz`,
            [admission.organizationId, starts_at, ends_at]
          )
        ).rows[0]?.used ?? 0;
      if (securityUsed >= shareLimit) {
        await markIds(
          eligible.map((r) => r.id),
          "limited",
          "security_alert_share_limit_reached"
        );
        return { claimed: null, operationalNotice: null };
      }

      const usageKind =
        primary.delivery_mode === "daily"
          ? "daily"
          : primary.channel === "email" && eligible.length > 1
            ? "short_digest"
            : "direct";
      // Clamp accounted_at inside [starts_at, ends_at) so boundary timestamps never leak out of the active window.
      await tx.query(
        `INSERT INTO alert_delivery_usage(
           kind, delivery_id, project_id, organization_id, admission_id, accounted_at, security
         ) VALUES(
           $1, $2, $3, $4, $2,
           LEAST(GREATEST($5::timestamptz, $6::timestamptz), $7::timestamptz - interval '1 microsecond'),
           true
         )
         ON CONFLICT (kind, delivery_id, project_id) DO NOTHING`,
        [
          usageKind,
          primary.id,
          primary.project_id,
          admission.organizationId,
          admission.admittedAt,
          starts_at,
          ends_at
        ]
      );
      if (!selfHost) {
        notice = {
          kind: "threshold",
          projectId: primary.project_id,
          previousUsed: used,
          nextUsed: used + 1,
          limit,
          startsAt: starts_at,
          endsAt: ends_at
        };
      }
    }

    const ids = eligible.map((r) => r.id);
    const nextAttemptNumber = primary.attempts + 1;
    await tx.query(
      `UPDATE security_alert_deliveries
       SET status = 'sending',
           attempts = attempts + 1,
           next_attempt_at = now() + interval '5 minutes',
           updated_at = now()
       WHERE id = ANY($1::uuid[])`,
      [ids]
    );

    return {
      claimed: {
        rows: eligible,
        ids,
        attempt: nextAttemptNumber,
        dashboard: dashboard?.success ? dashboard.data : null,
        webhookSigningSecret
      },
      operationalNotice: notice
    };
  });

  if (operationalNotice && input.operationalEmailDeliveryStore) {
    try {
      if (operationalNotice.kind === "limit") {
        await queueAllowanceLimitReachedNotification({
          store: input.operationalEmailDeliveryStore,
          project_id: operationalNotice.projectId,
          meter: "monthly_alert_deliveries",
          used: operationalNotice.nextUsed,
          limit: operationalNotice.limit,
          usage_window_starts_at: operationalNotice.startsAt,
          usage_window_ends_at: operationalNotice.endsAt
        });
      } else {
        await queueAllowanceThresholdNotifications({
          store: input.operationalEmailDeliveryStore,
          project_id: operationalNotice.projectId,
          meter: "monthly_alert_deliveries",
          previous_used: operationalNotice.previousUsed,
          next_used: operationalNotice.nextUsed,
          limit: operationalNotice.limit,
          usage_window_starts_at: operationalNotice.startsAt,
          usage_window_ends_at: operationalNotice.endsAt
        });
      }
    } catch {
      // Operational notice failures must never block or fail alert delivery.
    }
  }

  if (claimed === undefined) return { processed: false };
  if (claimed === null) return { processed: true };

  const primary = claimed.rows[0]!;
  const finish = async (
    status: "delivered" | "pending" | "failed",
    lastError: string | null = null,
    nextAttemptAt: string | null = null
  ): Promise<{ processed: boolean }> => {
    await db.query(
      `UPDATE security_alert_deliveries
       SET status = $2,
           last_error = $3,
           next_attempt_at = $4::timestamptz,
           delivered_at = CASE WHEN $2 = 'delivered' THEN now() ELSE delivered_at END,
           updated_at = now()
       WHERE id = ANY($1::uuid[]) AND status = 'sending' AND attempts = $5`,
      [claimed.ids, status, lastError, nextAttemptAt, claimed.attempt]
    );
    return { processed: true };
  };

  try {
    if (primary.channel === "email") {
      if (!transport || !claimed.dashboard) {
        throw new Error("email_transport_unconfigured");
      }
      const brandMarkUrl = buildEmailBrandMarkUrl(emailAssetBaseUrl ?? claimed.dashboard);
      const rendered = renderSecurityEmailBatch({
        rows: claimed.rows,
        dashboard: claimed.dashboard,
        ...(brandMarkUrl ? { brandMarkUrl } : {})
      });
      await transport.send({
        to: [primary.destination_key],
        subject: safeSecurityAlertPayload(rendered.subject),
        text: safeSecurityAlertPayload(rendered.text),
        html: rendered.html
      });
    } else if (primary.channel === "slack") {
      let webhookUrl = primary.rule_config["webhook_url"] ?? primary.rule_config["url"];
      const slackDestId = primary.rule_config["slack_destination_id"];
      if (typeof slackDestId === "string" && slackDestId.length > 0) {
        if (!input.slackDestinationStore || !input.integrationSecretEncryptionKey?.trim()) {
          throw new Error("security_alert_slack_unconfigured");
        }
        const dest = await input.slackDestinationStore.getSlackDestinationSecretForDelivery({
          slack_destination_id: slackDestId
        });
        if (!dest) throw new Error("security_alert_slack_destination_not_found");
        webhookUrl = decryptIntegrationSecret(
          dest.webhook_url_ciphertext,
          input.integrationSecretEncryptionKey
        );
      }
      if (typeof webhookUrl !== "string" || !webhookUrl) {
        throw new Error("security_alert_slack_url_missing");
      }
      await postGuardedSecurityJson({
        url: webhookUrl,
        payload: buildSecuritySlackPayload(primary, claimed.dashboard),
        timeoutMs
      });
    } else if (primary.channel === "discord") {
      const webhookUrl = primary.rule_config["webhook_url"] ?? primary.rule_config["url"];
      if (typeof webhookUrl !== "string" || !webhookUrl) {
        throw new Error("security_alert_discord_url_missing");
      }
      await postGuardedSecurityJson({
        url: webhookUrl,
        payload: buildSecurityDiscordPayload(primary, claimed.dashboard),
        timeoutMs
      });
    } else {
      const targetUrl = primary.rule_config["target_url"] ?? primary.rule_config["url"];
      if (typeof targetUrl !== "string" || !targetUrl) {
        throw new Error("security_alert_webhook_url_missing");
      }
      if (!claimed.webhookSigningSecret) {
        throw new Error("security_alert_signing_secret_missing");
      }
      await postGuardedSecurityJson({
        url: targetUrl,
        signingSecret: claimed.webhookSigningSecret,
        timeoutMs,
        payload: buildSecurityWebhookPayload(primary, claimed.dashboard)
      });
    }
    return finish("delivered");
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 120) : "delivery_failed";
    if (claimed.attempt >= MAX_DELIVERY_ATTEMPTS) {
      return finish("failed", message);
    }
    const retryAt = new Date(Date.now() + 60_000 * 2 ** (claimed.attempt - 1)).toISOString();
    return finish("pending", message, retryAt);
  }
}

/** Combined single-pass helper for worker scheduling. */
export async function processSecurityAlerts(
  input: SecurityAlertDeliveryInput & { emailAggregationWindowSeconds?: number }
): Promise<{ processed: boolean }> {
  const enqueued = await enqueueDueSecurityAlerts({
    db: input.db,
    preferences: input.preferences,
    ...(input.emailAggregationWindowSeconds === undefined
      ? {}
      : { emailAggregationWindowSeconds: input.emailAggregationWindowSeconds })
  });
  const delivered = await deliverSecurityAlerts(input);
  return { processed: enqueued.processed || delivered.processed };
}
