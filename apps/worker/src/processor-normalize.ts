import { createHash } from "node:crypto";
import {
  FINGERPRINT_VERSION,
  buildEventFingerprintContext,
  fingerprintVersion,
  classifyEvent,
  extractVerifiedOccurrenceContext,
  fingerprint,
  inferMatchedFields,
  normalizeEvent,
  parseStoredEvent
} from "../../../packages/event-normalizer/src/index.js";
import {
  describeBrowserResource,
  normalizeResourceRoute,
  applyCaptureRuleEventClass,
  getRequestAnomalyThreshold
} from "../../../packages/shared-types/src/index.js";
import type {
  CaptureRuleThresholdJobConfig,
  NoiseShieldThresholdJobConfig
} from "../../../packages/storage/src/index.js";
import { isObjectMissing } from "../../../packages/storage/src/object-store-errors.js";
import { evaluateRequestAnomalyCandidate } from "./request-anomaly.js";
import { inferSeverity } from "./severity.js";
import { maybeGenerateHostedImprovementBundle } from "./improvement-bundles.js";
import { buildAnalyticsIncidentCorrelationJobFields } from "./analytics-incident-correlation.js";
import {
  type NormalizeWorkerDependencies,
  buildAlertNotificationContext,
  type WorkerProcessResult
} from "./processor-shared.js";

export async function processNextNormalizeEventsJob(
  dependencies: NormalizeWorkerDependencies
): Promise<WorkerProcessResult> {
  const job = await dependencies.queue.dequeue("normalize-events");
  if (job === null) {
    return { processed: false, reason: "no_jobs" };
  }

  let rawBody: Buffer;
  if (dependencies.prefetchedRawBody !== undefined) {
    rawBody = dependencies.prefetchedRawBody;
  } else if (dependencies.prefetchedObjectMissing === true) {
    if (await dependencies.processedEventStore.hasProcessedEvent?.(job.project_id, job.event_id)) {
      return { processed: true };
    }
    throw new Error("s3_object_not_found");
  } else {
    try {
      rawBody = await dependencies.objectStore.getObject({ key: job.object_key });
    } catch (error) {
      // Retention can remove the raw object after normalization and its follow-ups commit.
      if (
        isObjectMissing(error) &&
        (await dependencies.processedEventStore.hasProcessedEvent?.(job.project_id, job.event_id))
      ) {
        return { processed: true };
      }
      throw error;
    }
  }
  const event = parseStoredEvent(rawBody);
  if (event === null) {
    return { processed: false, reason: "invalid_event" };
  }

  if (event.event_type === "diagnostic_context") {
    const receipt = await dependencies.processedEventStore.upsertProcessedEvent({
      event_id: event.event_id,
      project_id: job.project_id,
      event_type: event.event_type,
      fingerprint: "diagnostic_context",
      normalized_message: "diagnostic_context"
    });
    if (receipt?.inserted !== false)
      await dependencies.recordEvidenceContext?.(
        job.project_id,
        event,
        job.received_at ?? event.occurred_at,
        "context_signal"
      );
    return { processed: true };
  }

  const normalized = normalizeEvent(event);
  const captureRule = job.capture_rule ?? null;
  const noiseShield = job.noise_shield ?? null;
  let effectiveNormalized = normalized;
  let captureRuleThreshold: CaptureRuleThresholdJobConfig | undefined;
  let noiseShieldThreshold: NoiseShieldThresholdJobConfig | undefined;
  let computedFingerprint = fingerprint(effectiveNormalized);
  const rawSessionId = event.correlation?.session_id?.trim() ?? "";
  const sessionKey =
    rawSessionId.length > 0
      ? createHash("sha256").update(`${job.project_id}:session:${rawSessionId}`).digest("hex")
      : null;

  if (
    captureRule?.outcome === "threshold" &&
    captureRule.threshold_count != null &&
    captureRule.threshold_window_seconds != null &&
    captureRule.threshold_group_by != null
  ) {
    const receivedAt = job.received_at ?? event.occurred_at;
    const ruleUpdatedAt = captureRule.rule_updated_at ?? receivedAt;
    if (captureRule.threshold_group_by === "resource") {
      const browserEvent =
        event.event_type === "frontend_exception" ? event.payload.browser_event : undefined;
      const resource = describeBrowserResource(browserEvent);
      if (
        event.event_type === "frontend_exception" &&
        browserEvent?.kind === "resource_error" &&
        resource?.host != null &&
        resource.path.length > 0
      ) {
        // Legacy SDKs with a redacted tag_name lose resource_type; keep thresholded resource
        // failures in one deterministic v3 group scoped to that exact resource path.
        if (browserEvent.opaque === true && effectiveNormalized.resource_type === undefined) {
          effectiveNormalized = {
            ...effectiveNormalized,
            resource_host: resource.host,
            resource_path: resource.path,
            resource_type: "unknown"
          };
          computedFingerprint = fingerprint(effectiveNormalized);
        }
        captureRuleThreshold = {
          rule_id: captureRule.rule_id,
          threshold_count: captureRule.threshold_count,
          threshold_window_seconds: captureRule.threshold_window_seconds,
          threshold_group_by: "resource",
          ...(captureRule.threshold_count_mode === undefined
            ? {}
            : { threshold_count_mode: captureRule.threshold_count_mode }),
          ...(sessionKey === null ? {} : { session_key: sessionKey }),
          bucket_key: JSON.stringify(["resource", resource.host, resource.path]),
          rule_updated_at: ruleUpdatedAt,
          received_at: receivedAt
        };
      }
    } else {
      captureRuleThreshold = {
        rule_id: captureRule.rule_id,
        threshold_count: captureRule.threshold_count,
        threshold_window_seconds: captureRule.threshold_window_seconds,
        threshold_group_by: "fingerprint",
        ...(captureRule.threshold_count_mode === undefined
          ? {}
          : { threshold_count_mode: captureRule.threshold_count_mode }),
        ...(sessionKey === null ? {} : { session_key: sessionKey }),
        bucket_key: JSON.stringify(["fingerprint", computedFingerprint]),
        rule_updated_at: ruleUpdatedAt,
        received_at: receivedAt
      };
    }
  } else if (
    captureRule === null &&
    noiseShield?.outcome === "thresholded" &&
    noiseShield.threshold_count != null &&
    noiseShield.threshold_window_seconds != null
  ) {
    const receivedAt = job.received_at ?? event.occurred_at;
    const browserEvent =
      event.event_type === "frontend_exception" ? event.payload.browser_event : undefined;
    const resource = describeBrowserResource(browserEvent);
    let bucketKey = JSON.stringify(["fingerprint", computedFingerprint]);
    if (
      event.event_type === "frontend_exception" &&
      browserEvent?.kind === "resource_error" &&
      resource?.host != null &&
      resource.path.length > 0
    ) {
      if (browserEvent.opaque === true && effectiveNormalized.resource_type === undefined) {
        effectiveNormalized = {
          ...effectiveNormalized,
          resource_host: resource.host,
          resource_path: resource.path,
          resource_type: "unknown"
        };
        computedFingerprint = fingerprint(effectiveNormalized);
      }
      bucketKey = JSON.stringify(["resource", resource.host, resource.path]);
    }
    noiseShieldThreshold = {
      shield_key: noiseShield.shield_key,
      threshold_count: noiseShield.threshold_count,
      threshold_window_seconds: noiseShield.threshold_window_seconds,
      threshold_count_mode: noiseShield.threshold_count_mode ?? "distinct_sessions",
      ...(sessionKey === null ? {} : { session_key: sessionKey }),
      bucket_key: bucketKey,
      received_at: receivedAt
    };
  }

  const capturePreset = job.capture_preset ?? "minimal";
  const immediateClientErrorStatuses = job.immediate_client_error_statuses ?? [];
  const immediateClientErrorPathRules = job.immediate_client_error_path_rules ?? [];
  const baseEventClass = classifyEvent(
    event.event_type,
    event.event_type === "log_event" ? event.payload?.level : undefined,
    event.event_type === "probe_event" ? event.payload?.activation_id : undefined,
    event.payload as Record<string, unknown>,
    capturePreset,
    immediateClientErrorStatuses,
    immediateClientErrorPathRules,
    event.service.runtime
  );
  const ruleEventClass = applyCaptureRuleEventClass({
    event_class: baseEventClass,
    capture_rule: captureRule
  });
  const eventClass =
    captureRule === null && noiseShield?.outcome === "demoted" ? "context_signal" : ruleEventClass;
  const matchedFields = inferMatchedFields(effectiveNormalized);
  if (captureRule?.outcome === "demote") {
    matchedFields.push("capture_rule_demote");
  } else if (captureRule?.action === "sample" && captureRule.sample_event_class === "context") {
    matchedFields.push("capture_rule_sample_context");
  } else if (captureRuleThreshold !== undefined) {
    matchedFields.push("capture_rule_threshold");
  } else if (captureRule === null && noiseShield?.outcome === "demoted") {
    matchedFields.push("noise_shield_demote");
  } else if (noiseShieldThreshold !== undefined) {
    matchedFields.push("noise_shield_threshold");
  }
  const severity = inferSeverity(
    event,
    capturePreset,
    immediateClientErrorStatuses,
    immediateClientErrorPathRules
  );

  const processedEvent = await dependencies.processedEventStore.upsertProcessedEvent({
    event_id: event.event_id,
    project_id: job.project_id,
    event_type: event.event_type,
    fingerprint: computedFingerprint,
    normalized_message: normalized.normalized_message
  });

  if (processedEvent?.inserted === false) {
    return { processed: true };
  }

  await dependencies.recordBrowserRecoveryContext?.(job.project_id, event);
  await dependencies.recordEvidenceContext?.(
    job.project_id,
    event,
    job.received_at ?? event.occurred_at,
    eventClass
  );
  // Index contextual telemetry (logs, probes, breadcrumbs, and contextual requests/traces)
  // in incident_context_events so build-bundle can correlate them without inflating incidents.
  if (
    dependencies.recordIncidentContextEvent !== undefined &&
    (event.event_type === "log_event" ||
      event.event_type === "probe_event" ||
      event.event_type === "frontend_breadcrumb" ||
      (event.event_type === "request_event" &&
        (eventClass !== "incident_signal" ||
          (typeof event.correlation?.trace_id === "string" &&
            event.correlation.trace_id.length > 0))))
  ) {
    await dependencies.recordIncidentContextEvent({
      event_id: event.event_id,
      project_id: job.project_id,
      environment: event.service.environment,
      service_name: event.service.name,
      event_type: event.event_type,
      trace_id: event.correlation?.trace_id ?? null,
      request_id: event.correlation?.request_id ?? null,
      object_key: job.object_key,
      occurred_at: event.occurred_at
    });
  }
  if (
    event.event_type === "request_event" &&
    job.received_at &&
    (!captureRule || captureRule.outcome === "allow" || captureRule.outcome === "threshold")
  ) {
    await dependencies.recordRequestSecurity?.({
      projectId: job.project_id,
      event,
      receivedAt: job.received_at
    });
  }
  if (
    job.request_route_evidence === true &&
    job.received_at &&
    event.event_type === "request_event"
  ) {
    await dependencies.recordRequestRouteEvidence?.({
      projectId: job.project_id,
      event,
      routeTemplate: normalized.route_template,
      receivedAt: job.received_at
    });
  }

  const improvementInput = {
    project_id: job.project_id,
    event,
    normalized,
    event_class: eventClass
  };
  if (dependencies.deferImprovement) {
    // Only eligible context signals need the optional lane; exception ingestion stays lightweight.
    if (
      event.event_type === "request_event" ||
      (event.event_type === "log_event" && event.payload.level === "warning")
    ) {
      await dependencies.deferImprovement({ ...improvementInput, object_key: job.object_key });
    }
  } else {
    await maybeGenerateHostedImprovementBundle({
      ...improvementInput,
      dependencies: {
        objectStore: dependencies.objectStore,
        ...(dependencies.improvementBundleWorker ?? {})
      }
    });
  }

  const resourceRoute =
    effectiveNormalized.resource_type === undefined &&
    effectiveNormalized.route_independent_frontend !== true
      ? null
      : normalizeResourceRoute(effectiveNormalized.route_template);
  const occurrenceContext = extractVerifiedOccurrenceContext({
    event,
    route_template: effectiveNormalized.route_template,
    http_method: effectiveNormalized.http_method
  });
  const alertNotification = buildAlertNotificationContext({
    projectId: job.project_id,
    event,
    normalized: effectiveNormalized,
    fingerprint: computedFingerprint
  });

  const computedVersion = fingerprintVersion(effectiveNormalized);
  const legacyFingerprintAliases =
    computedVersion === "v5"
      ? Array.from(
          new Set(
            buildEventFingerprintContext(event, ["v2", "v3", "v4"])
              .fingerprint_aliases.map((alias) => alias.value)
              .filter((value) => value !== computedFingerprint)
          )
        )
      : [];
  const rawRelease =
    (typeof event.context?.["release"] === "string" && event.context["release"].trim().length > 0
      ? event.context["release"].trim()
      : null) ??
    (typeof event.context?.["version"] === "string" && event.context["version"].trim().length > 0
      ? event.context["version"].trim()
      : null);
  const logLevel = event.event_type === "log_event" ? event.payload.level : null;

  await dependencies.queue.enqueue("group-incident", {
    project_id: job.project_id,
    event_id: event.event_id,
    event_type: event.event_type,
    event_class: eventClass,
    ...(captureRuleThreshold === undefined ? {} : { capture_rule_threshold: captureRuleThreshold }),
    ...(noiseShieldThreshold === undefined ? {} : { noise_shield_threshold: noiseShieldThreshold }),
    service_name: event.service.name,
    environment: event.service.environment,
    fingerprint: computedFingerprint,
    ...(legacyFingerprintAliases.length > 0 ? { fingerprint_aliases: legacyFingerprintAliases } : {}),
    ...(rawRelease !== null ? { event_release_version: rawRelease } : {}),
    ...(logLevel !== null ? { log_level: logLevel } : {}),
    alert_notification_key: alertNotification.notification_key,
    ...(alertNotification.coalescing_window_seconds === undefined
      ? {}
      : { alert_coalescing_window_seconds: alertNotification.coalescing_window_seconds }),
    ...(alertNotification.coalescing_key === undefined
      ? {}
      : { alert_coalescing_key: alertNotification.coalescing_key }),
    fingerprint_version: computedVersion,
    normalized_message: effectiveNormalized.normalized_message,
    ...(effectiveNormalized.incident_title === undefined
      ? {}
      : { incident_title: effectiveNormalized.incident_title }),
    ...(occurrenceContext === undefined ? {} : { occurrence_context: occurrenceContext }),
    ...(resourceRoute === null ? {} : { resource_route: resourceRoute }),
    matched_fields: matchedFields,
    occurred_at: event.occurred_at,
    severity,
    ...buildAnalyticsIncidentCorrelationJobFields(job.project_id, event.correlation),
    ...(event.event_type === "deploy_metadata"
      ? {
          deploy_metadata: {
            commit_sha: event.payload.commit_sha,
            version: event.payload.version,
            branch: event.payload.branch,
            deployed_at: event.payload.deployed_at
          }
        }
      : {})
  });

  if (
    dependencies.requestAnomalyCounter !== undefined &&
    event.event_type === "request_event" &&
    eventClass === "context_signal" &&
    captureRule?.outcome !== "demote" &&
    !(captureRule?.action === "sample" && captureRule.sample_event_class === "context") &&
    noiseShield?.outcome !== "demoted" &&
    getRequestAnomalyThreshold({ responseStatus: normalized.http_status, capturePreset }) !== null
  ) {
    const anomalyJob = await evaluateRequestAnomalyCandidate({
      event,
      normalized,
      project_id: job.project_id,
      capture_preset: capturePreset,
      fingerprint_version: FINGERPRINT_VERSION,
      requestAnomalyCounter: dependencies.requestAnomalyCounter
    });

    if (anomalyJob !== null) {
      await dependencies.queue.enqueue("group-incident", anomalyJob);
    }
  }

  return { processed: true };
}
