import type { AlertMonthlyAllowance } from "../../../packages/storage/src/alert-delivery-admission.js";
import { createHash } from "node:crypto";
import { filterNotificationDigest } from "../../../packages/storage/src/notification-legacy-delivery.js";
import { resolveAlertNoisePolicy } from "../../../packages/shared-types/src/alert-notification-policy.js";
import type { AlertConditionType } from "../../../packages/storage/src/index.js";
import {
  queueAllowanceLimitReachedNotification,
  queueAllowanceThresholdNotifications
} from "../../../packages/storage/src/index.js";
import { recordProjectMetricDeltas } from "./account-analytics.js";
import {
  AlertDeliveryError,
  type EvaluateAlertsWorkerDependencies,
  type DeliverAlertEmailDigestWorkerDependencies,
  type WorkerProcessResult
} from "./processor-shared.js";

export const ALERT_EMAIL_DIGEST_WINDOW_SECONDS = 10;

const SAFE_DELIVERY_ERRORS = new Set([
  "alert_payload_unsafe",
  "alert_timeout",
  "alert_transport_error",
  "alert_email_not_configured",
  "alert_email_recipients_missing",
  "alert_email_error",
  "alert_slack_destination_store_missing",
  "alert_slack_encryption_key_missing",
  "alert_slack_destination_not_found",
  "alert_slack_webhook_secret_invalid",
  "alert_slack_webhook_url_missing",
  "alert_discord_webhook_url_missing",
  "alert_target_url_missing",
  "alert_target_blocked",
  "alert_redirect_blocked"
]);

function safeDeliveryFailure(error: unknown): AlertDeliveryError {
  return error instanceof AlertDeliveryError &&
    (SAFE_DELIVERY_ERRORS.has(error.message) ||
      /^alert_http_error_[1-5][0-9]{2}$/.test(error.message))
    ? error
    : new AlertDeliveryError("alert_delivery_transport_failed");
}

export async function processNextEvaluateAlertsJob(
  dependencies: EvaluateAlertsWorkerDependencies
): Promise<WorkerProcessResult> {
  const job = await dependencies.queue.dequeue("evaluate-alerts");
  if (job === null) {
    return { processed: false, reason: "no_jobs" };
  }

  const matchingAlertInput: {
    project_id: string;
    condition_type: AlertConditionType;
    service_name: string;
    environment: string;
    severity: "low" | "medium" | "high" | "critical";
    lifecycle_event?: "new_incident" | "incident_regressed";
  } = {
    project_id: job.project_id,
    condition_type: job.condition_type,
    service_name: job.service_name,
    environment: job.environment,
    severity: job.severity
  };
  if (job.lifecycle_event !== undefined) {
    matchingAlertInput.lifecycle_event = job.lifecycle_event;
  }

  const alerts = await dependencies.alertStore.listMatchingAlerts(matchingAlertInput);

  const atomicAdmission = dependencies.atomicMonthlyAlertAdmission === true;
  const atomicOptions = atomicAdmission ? { enforce_monthly_allowance: true } : {};
  let legacyAllowance: AlertMonthlyAllowance | undefined;
  const notificationKey = job.notification_key ?? job.dedupe_key;
  if (!atomicAdmission && dependencies.billingStore !== undefined) {
    const singleMeter =
      dependencies.billingStore.getAlertAllowanceForProject !== undefined
        ? await dependencies.billingStore.getAlertAllowanceForProject({
            project_id: job.project_id,
            now: new Date().toISOString()
          })
        : null;
    if (singleMeter !== null) {
      legacyAllowance = {
        ...singleMeter.usage_window,
        used: singleMeter.used,
        limit: singleMeter.limit
      };
    } else {
      const summary = await dependencies.billingStore.getBillingSummaryForProject({
        project_id: job.project_id,
        now: new Date().toISOString()
      });
      const allowance = summary?.allowances.monthly_alert_deliveries;
      if (summary != null && allowance !== undefined) {
        legacyAllowance = { ...summary.usage_window, ...allowance };
      }
    }
  }

  function mayStartDelivery(): boolean {
    return legacyAllowance === undefined || legacyAllowance.used < legacyAllowance.limit;
  }

  const recordAllowanceProgress = async (input: {
    allowance?: AlertMonthlyAllowance | undefined;
    created: boolean;
    blocked: boolean;
  }): Promise<void> => {
    const allowance = input.allowance ?? legacyAllowance;
    if (allowance === undefined) return;
    const { used, limit, starts_at, ends_at } = allowance;
    if (input.created && input.allowance === undefined && legacyAllowance !== undefined) {
      legacyAllowance.used += 1;
    }
    const store = dependencies.operationalEmailDeliveryStore;
    if (store === undefined) return;
    const notification = {
      store,
      project_id: job.project_id,
      meter: "monthly_alert_deliveries" as const,
      limit,
      usage_window_starts_at: starts_at,
      usage_window_ends_at: ends_at
    };
    if (input.created) {
      await queueAllowanceThresholdNotifications({
        ...notification,
        previous_used: used,
        next_used: used + 1
      });
    } else if (input.blocked && used >= limit) {
      await queueAllowanceLimitReachedNotification({ ...notification, used });
    }
  };

  let providerFailure: AlertDeliveryError | null = null;
  for (const alert of alerts) {
    const recipient =
      typeof alert.config["to"] === "string" ? alert.config["to"].trim().toLowerCase() : undefined;
    // A critical transition must not disappear behind a lower-severity burst send.
    const coalescingKey =
      job.coalescing_key === undefined
        ? undefined
        : createHash("sha256").update(`${job.coalescing_key}:${job.severity}`).digest("hex");
    // Escalate alert cooldown on flapping incidents (3+ regressions in 24h -> 2x, 6+ -> 4x, capped at 24h).
    const flappingMultiplier =
      typeof job.regression_count_24h === "number" && job.regression_count_24h >= 6
        ? 4
        : typeof job.regression_count_24h === "number" && job.regression_count_24h >= 3
          ? 2
          : 1;
    const effectiveCooldownSeconds =
      flappingMultiplier > 1
        ? Math.min(86_400, Math.max(alert.cooldown_seconds, 60) * flappingMultiplier)
        : alert.cooldown_seconds;
    const noisePolicy = resolveAlertNoisePolicy({
      channel: alert.channel,
      config: alert.config,
      projectId: job.project_id,
      incidentId: job.incident_id,
      environment: job.environment,
      severity: job.severity,
      notificationKey,
      cooldownSeconds: effectiveCooldownSeconds,
      ...(coalescingKey === undefined ? {} : { coalescingKey }),
      ...(job.coalescing_window_seconds === undefined
        ? {}
        : { coalescingWindowSeconds: job.coalescing_window_seconds })
    });
    const policy = await dependencies.notificationPreferences?.decide({
      project_id: job.project_id,
      channel: alert.channel,
      ...(recipient === undefined ? {} : { recipient }),
      incident_id: job.incident_id,
      occurred_at: job.occurred_at
    });
    if (policy?.mode === "off") continue;
    if (alert.channel === "email" && recipient !== undefined && policy?.mode === "daily") {
      if (dependencies.notificationDaily === undefined)
        throw new Error("notification_daily_store_unavailable");
      if (
        job.condition_type === "new_incident" ||
        job.condition_type === "incident_regressed" ||
        job.lifecycle_event === "new_incident" ||
        job.lifecycle_event === "incident_regressed"
      ) {
        const queued = await dependencies.notificationDaily.enqueue({
          alert_id: alert.alert_id,
          incident_id: job.incident_id,
          project_id: job.project_id,
          recipient,
          occurred_at: job.occurred_at,
          schedule: policy.daily,
          notification_key: noisePolicy.notification_key,
          cooldown_seconds: noisePolicy.cooldown_seconds,
          allow_new_delivery: mayStartDelivery(),
          ...atomicOptions
        });
        await recordAllowanceProgress({
          allowance: queued.monthly_allowance,
          created: queued.created_delivery,
          blocked: queued.allowance_exhausted === true
        });
      }
      continue;
    }
    const payload: Record<string, unknown> = {
      alert_id: alert.alert_id,
      condition_type: job.condition_type,
      incident_id: job.incident_id,
      project_id: job.project_id,
      occurred_at: job.occurred_at,
      summary: job.summary ?? null,
      ...(job.occurrence_context === undefined
        ? {}
        : { occurrence_context: job.occurrence_context }),
      service_name: job.service_name,
      environment: job.environment,
      severity: job.severity,
      regression_after_deploy:
        job.regression_deploy !== undefined && job.regression_deploy !== null,
      deploy_version: job.regression_deploy?.version ?? null,
      deploy_commit_sha: job.regression_deploy?.commit_sha ?? null,
      deploy_branch: job.regression_deploy?.branch ?? null,
      deploy_deployed_at: job.regression_deploy?.deployed_at ?? null,
      minutes_since_deploy: job.regression_deploy?.minutes_since_deploy ?? null
    };

    if (alert.channel === "email") {
      const toField = alert.config["to"];
      const recipient = typeof toField === "string" ? toField.trim().toLowerCase() : "";
      if (recipient.length === 0) {
        continue;
      }

      const queued = await dependencies.alertStore.queueAlertEmailDigestItem({
        alert_id: alert.alert_id,
        project_id: job.project_id,
        incident_id: job.incident_id,
        condition_type: job.condition_type,
        dedupe_key: job.dedupe_key,
        notification_key: noisePolicy.notification_key,
        cooldown_seconds: noisePolicy.cooldown_seconds,
        recipient,
        payload,
        aggregation_window_seconds: noisePolicy.aggregation_window_seconds,
        allow_new_digest: mayStartDelivery(),
        ...atomicOptions
      });

      await recordAllowanceProgress({
        allowance: queued.monthly_allowance,
        created: queued.created && queued.created_digest,
        blocked: !queued.created && queued.digest_id === null
      });
      continue;
    }

    const intent = await dependencies.alertStore.createAlertDeliveryIntent({
      evaluation_job_id: dependencies.queue.getActiveJobId?.() ?? null,
      alert_id: alert.alert_id,
      project_id: job.project_id,
      incident_id: job.incident_id,
      condition_type: job.condition_type,
      dedupe_key: job.dedupe_key,
      notification_key: noisePolicy.notification_key,
      allow_new_delivery: mayStartDelivery(),
      ...atomicOptions,
      cooldown_seconds: noisePolicy.cooldown_seconds,
      channel: alert.channel,
      ...(coalescingKey === undefined
        ? {}
        : {
            coalescing_key: coalescingKey,
            coalescing_window_seconds: job.coalescing_window_seconds ?? 10
          }),
      payload
    });

    if (intent.delivery_id === null) {
      await recordAllowanceProgress({
        allowance: intent.monthly_allowance,
        created: false,
        blocked: true
      });
      continue;
    }

    if (intent.created)
      await recordProjectMetricDeltas(dependencies, {
        projectId: job.project_id,
        occurredAt: job.occurred_at,
        source: "alert_delivery_created",
        dedupeKey: `alert_delivery_created:${intent.delivery_id}`,
        deltas: {
          alert_deliveries_created: 1
        }
      });

    await recordAllowanceProgress({
      allowance: intent.monthly_allowance,
      created: intent.created,
      blocked: false
    });

    const delivery = {
      delivery_id: intent.delivery_id,
      alert_id: alert.alert_id,
      project_id: job.project_id,
      incident_id: job.incident_id,
      channel: alert.channel,
      config: alert.config,
      signing_secret: alert.signing_secret ?? null,
      webhook_payload_version: alert.webhook_payload_version ?? 0,
      payload
    };
    try {
      const currentPolicy = await dependencies.notificationPreferences?.decide({
        project_id: job.project_id,
        channel: alert.channel,
        ...(recipient === undefined ? {} : { recipient }),
        incident_id: job.incident_id,
        occurred_at: job.occurred_at
      });
      const matchesCurrentEnvironment = await dependencies.alertStore.canDispatchDirectAlert?.({
        alert_id: alert.alert_id,
        project_id: job.project_id,
        environment: job.environment
      });
      if (currentPolicy?.mode === "off" || matchesCurrentEnvironment === false) {
        await dependencies.alertStore.markAlertDeliveryResult({
          delivery_id: intent.delivery_id,
          delivered: false,
          error_message: "notification_suppressed"
        });
        continue;
      }
      await dependencies.alertTransport.deliver(delivery);
    } catch (error) {
      const failure = safeDeliveryFailure(error);
      await dependencies.alertStore.markAlertDeliveryResult({
        delivery_id: intent.delivery_id,
        delivered: false,
        error_message: failure.message
      });
      await recordProjectMetricDeltas(dependencies, {
        projectId: job.project_id,
        occurredAt: job.occurred_at,
        source: "alert_delivery_result",
        dedupeKey: `alert_delivery_result:${intent.delivery_id}:failed`,
        deltas: {
          alert_deliveries_failed: 1
        }
      });
      providerFailure ??= failure;
      continue;
    }

    await dependencies.alertStore.markAlertDeliveryResult({
      delivery_id: intent.delivery_id,
      delivered: true,
      error_message: null
    });
    await recordProjectMetricDeltas(dependencies, {
      projectId: job.project_id,
      occurredAt: job.occurred_at,
      source: "alert_delivery_result",
      dedupeKey: `alert_delivery_result:${intent.delivery_id}:delivered`,
      deltas: {
        alert_deliveries_delivered: 1
      }
    });
  }

  // Keep the durable evaluation job retryable after all destinations were attempted.
  if (providerFailure !== null) throw providerFailure;

  return { processed: true };
}

export async function processNextDeliverAlertEmailDigestJob(
  dependencies: DeliverAlertEmailDigestWorkerDependencies
): Promise<WorkerProcessResult> {
  const job = await dependencies.queue.dequeue("deliver-alert-email-digest");
  if (job === null) {
    return { processed: false, reason: "no_jobs" };
  }

  const digest = await dependencies.alertStore.getAlertEmailDigest(job.digest_id);
  if (
    digest === null ||
    (digest.digest.status !== "pending" && digest.digest.status !== "failed")
  ) {
    return { processed: true };
  }

  if (dependencies.notificationPreferences !== undefined) {
    if (dependencies.notificationDaily === undefined)
      throw new Error("notification_daily_store_unavailable");
    const eligible = await filterNotificationDigest({
      digestId: digest.digest.digest_id,
      recipient: digest.digest.recipient,
      preferences: dependencies.notificationPreferences,
      daily: dependencies.notificationDaily
    });
    digest.total_incident_count = eligible.total;
    digest.items = eligible.items;
  }

  if (digest.items.length === 0) {
    await dependencies.alertStore.markAlertEmailDigestResult({
      digest_id: digest.digest.digest_id,
      delivered: false,
      error_message: "alert_email_digest_empty"
    });
    return { processed: true };
  }

  let recentDeliveredEmailCount24h: number | undefined;
  if (dependencies.alertStore.countRecentDeliveredAlertEmails !== undefined) {
    try {
      const since = new Date(Date.now() - 86_400_000).toISOString();
      recentDeliveredEmailCount24h = await dependencies.alertStore.countRecentDeliveredAlertEmails({
        project_id: digest.digest.project_id,
        recipient: digest.digest.recipient,
        since
      });
    } catch {
      // Alert volume count is purely informational for the email footer; never fail delivery.
    }
  }

  try {
    await dependencies.alertEmailDigestTransport.deliver({
      digest_id: digest.digest.digest_id,
      project_id: digest.digest.project_id,
      recipient: digest.digest.recipient,
      total_incident_count: digest.total_incident_count ?? digest.items.length,
      ...(recentDeliveredEmailCount24h === undefined
        ? {}
        : { recent_delivered_email_count_24h: recentDeliveredEmailCount24h }),
      items: digest.items.map((item) => ({
        incident_id: item.incident_id,
        condition_type: item.condition_type,
        ...(item.condition_types === undefined ? {} : { condition_types: item.condition_types }),
        payload: item.payload
      }))
    });
  } catch (error) {
    const failure = safeDeliveryFailure(error);
    await dependencies.alertStore.markAlertEmailDigestResult({
      digest_id: digest.digest.digest_id,
      delivered: false,
      error_message: failure.message
    });
    throw failure;
  }

  await dependencies.alertStore.markAlertEmailDigestResult({
    digest_id: digest.digest.digest_id,
    delivered: true,
    error_message: null
  });
  await recordProjectMetricDeltas(dependencies, {
    projectId: digest.digest.project_id,
    occurredAt: digest.digest.created_at,
    source: "alert_email_digest_result",
    dedupeKey: `alert_email_digest_result:${digest.digest.digest_id}:delivered`,
    deltas: {
      alert_email_digests_sent: 1
    }
  });

  return { processed: true };
}
