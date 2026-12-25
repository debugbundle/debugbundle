import { createHash } from "node:crypto";
import type {
  RawIngestionAllowance,
  RawIngestionDecision
} from "../../../../packages/storage/src/raw-ingestion-admission.js";
import type {
  PreparedRawEvent,
  RawEventPersistenceOptions
} from "../../../../packages/storage/src/types.js";
import { completeIngestion } from "./ingestion-completion.js";
import {
  decompressBoundedGzipBody,
  dedupeCaptureRuleMatches,
  runWithBoundedConcurrency
} from "./ingestion-helpers.js";
import { resolveIngestionProjectScopes } from "../ingestion-project-scopes.js";
import type { FastifyInstance } from "fastify";

import {
  hashToken,
  readBearerToken,
  requireProjectToken
} from "../../../../packages/auth/src/index.js";
import {
  buildEventFingerprintContext,
  classifyEvent,
  classifyInstalledJavaEventCompatibility,
  classifyInstalledMobileEventCompatibility,
  validateEvent,
  validateEventAtAdmission
} from "../../../../packages/event-normalizer/src/index.js";
import {
  countsTowardMonthlyIngestAllowance,
  queueAllowanceLimitReachedNotification
} from "../../../../packages/storage/src/index.js";
import {
  DEFAULT_NOISE_SHIELD,
  getTierCapabilities,
  EVENT_INGESTION_MAX_BODY_BYTES,
  resolvePolicy,
  PRESET_DEFAULTS,
  shouldCaptureEvent,
  getDefaultPreset,
  isSelfHostMode,
  type NoiseShieldEvaluationResult
} from "../../../../packages/shared-types/src/index.js";
import {
  applyNoiseShieldEventClass,
  evaluateEventNoiseShield,
  recordNoiseShieldHitsBestEffort,
  type NoiseShieldHitRecord
} from "./ingestion-noise-shield.js";
import {
  applyCaptureRuleEventClass,
  buildCaptureRuleEvaluationContext,
  evaluateCaptureRules,
  type CaptureRuleEvaluationResult,
  type EventClass,
  type ResolvedCapturePolicy
} from "../../../../packages/shared-types/src/index.js";
import type { ApiDependencies } from "../api-types.js";
import {
  claimAnalyticsIngestionQuotaAtBoundary,
  getAnalyticsQuotaClaimKeysForEvent,
  releaseAnalyticsQuotaClaimBestEffort,
  toRetryAfterSeconds as toAnalyticsRetryAfterSeconds
} from "../analytics-quota.js";
import { redactEvent } from "../api-helpers.js";
import { parseCompatibleIngestionRequest } from "../ingestion-request-compatibility.js";
import { isProjectTokenOriginAllowed } from "../project-token-origins.js";
import {
  isAnalyticsEventCandidate,
  parseAnalyticsEventCandidate,
  selectAcceptedAnalyticsEvents,
  type ValidAnalyticsEvent
} from "./analytics-ingestion.js";
import {
  buildRejectedDiagnosticFromCandidate,
  buildRejectedDiagnosticFromEvent,
  getQuotaRetryAfterMs,
  readRejectedMetricEventId,
  recordIngestionMetricBatchBestEffort,
  recordRejectedDiagnosticsBestEffort,
  toIngestionRetryAfterSeconds,
  type IngestionRejectedDiagnosticEvent,
  type IngestionRejectedMetricEvent
} from "./ingestion-observability.js";

type ValidDebugEvent = { index: number; event: ReturnType<typeof redactEvent> };

const DEFAULT_INGESTION_PERSIST_CONCURRENCY = 6;

export function registerIngestionRoutes(app: FastifyInstance, dependencies: ApiDependencies): void {
  app.post(
    "/v1/events",
    {
      bodyLimit: EVENT_INGESTION_MAX_BODY_BYTES,
      preParsing: async (request, reply, payload) =>
        decompressBoundedGzipBody(request, reply, payload, EVENT_INGESTION_MAX_BODY_BYTES)
    },
    async (request, reply) => {
    const projectAuth = await requireProjectToken({
      authorizationHeader: request.headers.authorization,
      resolveByTokenHash: (tokenHash) =>
        dependencies.ingestionMetadata.resolveProjectByTokenHash(tokenHash)
    });
    if (!projectAuth.ok) {
      return reply.status(401).send({
        accepted: 0,
        rejected: 0,
        errors: [
          {
            index: -1,
            reason: "invalid_project_token"
          }
        ]
      });
    }

    const project = projectAuth.context;
    if (!isProjectTokenOriginAllowed({ headers: request.headers, projectToken: project })) {
      return reply.status(403).send({
        accepted: 0,
        rejected: 0,
        errors: [
          {
            index: -1,
            reason: "origin_not_allowed"
          }
        ]
      });
    }

    const now = new Date();

    const { parsedBody, compatibility } = parseCompatibleIngestionRequest(request.body);
    if (!parsedBody.success) {
      return reply.status(400).send({
        accepted: 0,
        rejected: 0,
        errors: [
          {
            index: -1,
            reason: "malformed_payload"
          }
        ]
      });
    }
    const compatibilityEventCounts = {
      legacy_java_runtime_event: 0,
      legacy_android_event: 0,
      legacy_swift_event: 0
    };
    for (const candidate of parsedBody.data.events) {
      const eventCompatibility = classifyInstalledMobileEventCompatibility(candidate);
      if (eventCompatibility !== null) {
        compatibilityEventCounts[eventCompatibility]++;
      }
      if (classifyInstalledJavaEventCompatibility(candidate) !== null) {
        compatibilityEventCounts.legacy_java_runtime_event++;
      }
    }
    const compatibilityEventCount =
      compatibilityEventCounts.legacy_java_runtime_event +
      compatibilityEventCounts.legacy_android_event +
      compatibilityEventCounts.legacy_swift_event;
    if (compatibility !== null || compatibilityEventCount > 0) {
      request.log.info(
        {
          compatibility_wrapper: compatibility,
          compatibility_event_counts: compatibilityEventCounts,
          compatibility_event_count: compatibilityEventCount,
          request_event_count: parsedBody.data.events.length
        },
        "ingestion_installed_sdk_compatibility_used"
      );
    }

    const errors: Array<{ index: number; reason: string }> = [];
    const rejectedMetricEvents: IngestionRejectedMetricEvent[] = [];
    const rejectedDiagnosticEvents: IngestionRejectedDiagnosticEvent[] = [];
    let validEvents: ValidDebugEvent[] = [];
    let validAnalyticsEvents: ValidAnalyticsEvent[] = [];

    for (const [index, candidate] of parsedBody.data.events.entries()) {
      if (isAnalyticsEventCandidate(candidate)) {
        const analyticsEvent = parseAnalyticsEventCandidate({
          candidate,
          index,
          projectId: project.project_id
        });
        if (analyticsEvent.error !== undefined) {
          errors.push(analyticsEvent.error);
          continue;
        }

        validAnalyticsEvents.push(analyticsEvent.event);
        continue;
      }

      const validation = validateEvent(candidate);
      if (!validation.success) {
        errors.push({
          index,
          reason: "invalid_event"
        });
        rejectedMetricEvents.push({
          event_id: readRejectedMetricEventId(candidate, index),
          reason: "invalid_event"
        });
        rejectedDiagnosticEvents.push(
          buildRejectedDiagnosticFromCandidate({
            project_id: project.project_id,
            rejection_reason: "invalid_event",
            candidate,
            ...(validation.error.issues[0] === undefined
              ? {}
              : { validation_issue: validation.error.issues[0] })
          })
        );
        continue;
      }

      let event: ReturnType<typeof redactEvent>;
      try {
        event = redactEvent(validation.data);
      } catch {
        // Mandatory sanitization failure is a permanent per-index rejection, never a raw fallback.
        errors.push({ index, reason: "unsafe_event" });
        rejectedMetricEvents.push({ event_id: validation.data.event_id, reason: "unsafe_event" });
        continue;
      }
      validEvents.push({ index, event });
    }

    const serviceScopes = await resolveIngestionProjectScopes(dependencies, project, [
      ...new Set([...validEvents, ...validAnalyticsEvents].map(({ event }) => event.service.name))
    ]);
    const eventOrigins = new Map<number, string>();
    function admitScope(entry: { index: number; event: { service: { name: string } } }): boolean {
      const origin = serviceScopes.get(entry.event.service.name)?.origin_project_id;
      if (origin == null) {
        errors.push({ index: entry.index, reason: "service_scope_denied" });
        return false;
      }
      eventOrigins.set(entry.index, origin);
      return true;
    }
    validEvents = validEvents.filter(admitScope);
    validAnalyticsEvents = validAnalyticsEvents.filter(admitScope).map((entry) => ({
      ...entry,
      event: { ...entry.event, project_id: eventOrigins.get(entry.index)! }
    }));
    const originFor = (index: number): string => eventOrigins.get(index)!;
    const eventOriginIds = new Map(
      [...validEvents, ...validAnalyticsEvents].map(({ index, event }) => [
        event.event_id,
        originFor(index)
      ])
    );
    const sharedRateLimitedEventCount = validEvents.length + validAnalyticsEvents.length;

    if (
      sharedRateLimitedEventCount > 0 &&
      dependencies.ingestionRateLimiter !== undefined &&
      !isSelfHostMode()
    ) {
      const bearerToken = readBearerToken(request.headers.authorization);
      if (bearerToken !== null) {
        const rateLimit = await dependencies.ingestionRateLimiter.claimEvents({
          token_hash: hashToken(bearerToken),
          project_id: project.project_id,
          event_count: sharedRateLimitedEventCount,
          limit: getTierCapabilities(project.organization_plan).ingestion_rate_per_min,
          now: new Date().toISOString()
        });

        if (!rateLimit.allowed) {
          errors.push(
            ...validEvents.map(({ index }) => ({
              index,
              reason: "rate_limited"
            })),
            ...validAnalyticsEvents.map(({ index }) => ({
              index,
              reason: "rate_limited"
            }))
          );
          rejectedMetricEvents.push(
            ...validEvents.map(({ event }) => ({
              event_id: event.event_id,
              reason: "rate_limited" as const
            }))
          );
          rejectedDiagnosticEvents.push(
            ...validEvents.map(({ index, event }) =>
              buildRejectedDiagnosticFromEvent({
                project_id: originFor(index),
                rejection_reason: "rate_limited",
                event
              })
            )
          );

          const metricRecordResult = await recordIngestionMetricBatchBestEffort({
            dependencies,
            log: request.log,
            organization_id: project.organization_id,
            project_id: project.project_id,
            organization_plan: project.organization_plan,
            occurred_at: now.toISOString(),
            accepted_events: [],
            rejected_events: rejectedMetricEvents,
            event_origins: eventOriginIds
          });
          if (metricRecordResult === "recorded") {
            await recordRejectedDiagnosticsBestEffort({
              dependencies,
              log: request.log,
              organization_id: project.organization_id,
              occurred_at: now.toISOString(),
              rejected_events: rejectedDiagnosticEvents
            });
          }

          return reply
            .header("Retry-After", toIngestionRetryAfterSeconds(rateLimit.retry_after_ms))
            .status(429)
            .send({
              accepted: 0,
              rejected: errors.length,
              errors,
              retry_after_ms: rateLimit.retry_after_ms
            });
        }
      }
    }

    const admittedDebugEvents: ValidDebugEvent[] = [];
    for (const { index, event } of validEvents) {
      // Persist first receipt before time-based admission, including future context
      // rejected now. Retry order must never refresh eligibility or raw identity.
      const receipt = await dependencies.ingestionPersistence.claimEvidenceReceipt?.(
        event,
        originFor(index),
        now.toISOString()
      );
      if (
        receipt?.matches === false ||
        !validateEventAtAdmission(event, receipt?.received_at ?? now.toISOString()).success
      ) {
        errors.push({ index, reason: "invalid_event" });
        rejectedMetricEvents.push({ event_id: event.event_id, reason: "invalid_event" });
        rejectedDiagnosticEvents.push(
          buildRejectedDiagnosticFromEvent({
            project_id: originFor(index),
            rejection_reason: "invalid_event",
            event
          })
        );
        continue;
      }
      admittedDebugEvents.push({ index, event });
    }
    validEvents = admittedDebugEvents;

    const caps = getTierCapabilities(project.organization_plan);
    const requestUserAgent =
      typeof request.headers["user-agent"] === "string" ? request.headers["user-agent"] : undefined;
    const analyticsSelection = await selectAcceptedAnalyticsEvents({
      dependencies,
      events: validAnalyticsEvents,
      organizationId: project.organization_id,
      organizationPlan: project.organization_plan,
      projectId: project.canonical_project_id ?? project.project_id,
      analyticsAvailable: caps.analytics_bundle,
      userAgent: requestUserAgent
    });
    errors.push(...analyticsSelection.errors);
    let acceptedAnalyticsEvents = analyticsSelection.acceptedEvents;

    const defaultPreset = getDefaultPreset(project.organization_plan);
    let capturePolicy: ResolvedCapturePolicy = {
      preset: defaultPreset,
      ...PRESET_DEFAULTS[defaultPreset],
      noise_shield: DEFAULT_NOISE_SHIELD
    };
    if (dependencies.capturePolicyManagement !== undefined) {
      const policyRecord = await dependencies.capturePolicyManagement.getCapturePolicyForProject({
        organization_id: "",
        project_id: project.canonical_project_id ?? project.project_id
      });
      if (policyRecord !== null) {
        capturePolicy = resolvePolicy(policyRecord);
      }
    }

    const capturedEvents: typeof validEvents = [];
    const rulesByOrigin = new Map(
      await Promise.all(
        [...new Set(validEvents.map(({ index }) => originFor(index)))].map(
          async (origin) =>
            [
              origin,
              dependencies.captureRuleManagement === undefined
                ? []
                : await dependencies.captureRuleManagement.listActiveCaptureRulesForProject({
                    project_id: origin,
                    now: now.toISOString()
                  })
            ] as const
        )
      )
    );
    let matchedRuleHits: Array<{ event_index: number; rule_id: string; matched_at: string }> = [];
    let noiseShieldHits: NoiseShieldHitRecord[] = [];
    const acceptedEvents: Array<{
      index: number;
      event: ReturnType<typeof redactEvent>;
      captureRule: CaptureRuleEvaluationResult | null;
      noiseShield: NoiseShieldEvaluationResult | null;
      eventClass: EventClass;
    }> = [];

    let clientNoiseShieldAcceptedCount = 0;

    for (const entry of validEvents) {
      // Client-side Noise Shield rollup reports record filtered counts directly into
      // noise_shield_daily_stats without creating incidents or persisting raw S3 payloads.
      if (
        entry.event.event_type === "error_suppressed" &&
        entry.event.payload.reason === "client_noise_shield" &&
        entry.event.payload.shield_key !== undefined
      ) {
        noiseShieldHits.push({
          event_index: entry.index,
          project_id: originFor(entry.index),
          shield_key: entry.event.payload.shield_key,
          outcome: "dropped",
          sample_title:
            entry.event.payload.sample_title ??
            `Client Noise Shield (${entry.event.payload.shield_key})`,
          matched_at: now.toISOString(),
          count: Math.max(1, entry.event.payload.suppressed_count)
        });
        clientNoiseShieldAcceptedCount += 1;
        continue;
      }

      const activeCaptureRules = rulesByOrigin.get(originFor(entry.index)) ?? [];
      const captureRulesNeedFingerprint = activeCaptureRules.some(
        (rule) => rule.matcher.fingerprint !== undefined
      );
      if (
        !caps.remote_probes &&
        entry.event.event_type === "probe_event" &&
        typeof entry.event.payload === "object" &&
        entry.event.payload !== null &&
        typeof entry.event.payload.activation_id === "string" &&
        entry.event.payload.activation_id.length > 0
      ) {
        errors.push({ index: entry.index, reason: "remote_probes_disabled" });
        rejectedMetricEvents.push({
          event_id: entry.event.event_id,
          reason: "remote_probes_disabled"
        });
        rejectedDiagnosticEvents.push(
          buildRejectedDiagnosticFromEvent({
            project_id: originFor(entry.index),
            rejection_reason: "remote_probes_disabled",
            event: entry.event
          })
        );
        continue;
      }

      if (
        shouldCaptureEvent(
          capturePolicy,
          entry.event.event_type,
          entry.event.payload as Record<string, unknown>
        )
      ) {
        const baseEventClass = classifyEvent(
          entry.event.event_type,
          entry.event.event_type === "log_event" ? entry.event.payload.level : undefined,
          entry.event.event_type === "probe_event" && "activation_id" in entry.event.payload
            ? entry.event.payload.activation_id
            : undefined,
          entry.event.payload as Record<string, unknown>,
          capturePolicy.preset,
          capturePolicy.immediate_client_error_statuses,
          capturePolicy.immediate_client_error_path_rules,
          entry.event.service.runtime
        );
        const captureRule =
          activeCaptureRules.length === 0
            ? null
            : evaluateCaptureRules(
                activeCaptureRules,
                buildCaptureRuleEvaluationContext({
                  project_id: originFor(entry.index),
                  service_aliases: serviceScopes.get(entry.event.service.name)?.service_aliases ?? [
                    entry.event.service.name
                  ],
                  event: {
                    event_id: entry.event.event_id,
                    event_type: entry.event.event_type,
                    service: {
                      name: entry.event.service.name,
                      environment: entry.event.service.environment,
                      ...(entry.event.service.runtime === undefined
                        ? {}
                        : { runtime: entry.event.service.runtime })
                    },
                    payload: entry.event.payload as Record<string, unknown>
                  },
                  ...(captureRulesNeedFingerprint
                    ? {
                        ...buildEventFingerprintContext(
                          entry.event,
                          activeCaptureRules.flatMap((rule) =>
                            rule.matcher.fingerprint === undefined
                              ? []
                              : [rule.matcher.fingerprint.version]
                          )
                        )
                      }
                    : {})
                }),
                now.toISOString()
              );

        if (captureRule?.outcome === "drop") {
          errors.push({ index: entry.index, reason: "capture_rule_dropped" });
          matchedRuleHits.push({
            event_index: entry.index,
            rule_id: captureRule.rule_id,
            matched_at: now.toISOString()
          });
          rejectedMetricEvents.push({
            event_id: entry.event.event_id,
            reason: "capture_rule_dropped"
          });
          rejectedDiagnosticEvents.push(
            buildRejectedDiagnosticFromEvent({
              project_id: originFor(entry.index),
              rejection_reason: "capture_rule_dropped",
              event: entry.event
            })
          );
          continue;
        }

        if (captureRule?.outcome === "sampled_out") {
          errors.push({ index: entry.index, reason: "capture_rule_sampled_out" });
          matchedRuleHits.push({
            event_index: entry.index,
            rule_id: captureRule.rule_id,
            matched_at: now.toISOString()
          });
          rejectedMetricEvents.push({
            event_id: entry.event.event_id,
            reason: "capture_rule_sampled_out"
          });
          rejectedDiagnosticEvents.push(
            buildRejectedDiagnosticFromEvent({
              project_id: originFor(entry.index),
              rejection_reason: "capture_rule_sampled_out",
              event: entry.event
            })
          );
          continue;
        }

        const noiseShield = evaluateEventNoiseShield({
          event: entry.event,
          capturePolicy,
          captureRule
        });

        // Only record immediately dropped/demoted hits at ingestion; thresholded events
        // are counted by the worker only if they remain below threshold (not when crossing).
        if (noiseShield !== null && noiseShield.outcome !== "thresholded") {
          noiseShieldHits.push({
            event_index: entry.index,
            project_id: originFor(entry.index),
            shield_key: noiseShield.shield_key,
            outcome: noiseShield.outcome,
            sample_title: noiseShield.sample_title,
            matched_at: now.toISOString()
          });
        }

        if (noiseShield?.outcome === "dropped") {
          errors.push({ index: entry.index, reason: "noise_shield_dropped" });
          rejectedMetricEvents.push({
            event_id: entry.event.event_id,
            reason: "noise_shield_dropped"
          });
          rejectedDiagnosticEvents.push(
            buildRejectedDiagnosticFromEvent({
              project_id: originFor(entry.index),
              rejection_reason: "noise_shield_dropped",
              event: entry.event
            })
          );
          continue;
        }

        if (captureRule !== null) {
          matchedRuleHits.push({
            event_index: entry.index,
            rule_id: captureRule.rule_id,
            matched_at: now.toISOString()
          });
        }

        const ruleEventClass = applyCaptureRuleEventClass({
          event_class: baseEventClass,
          capture_rule: captureRule
        });
        acceptedEvents.push({
          index: entry.index,
          event: entry.event,
          captureRule,
          noiseShield,
          eventClass: applyNoiseShieldEventClass({
            event_class: ruleEventClass,
            noise_shield: noiseShield
          })
        });
        capturedEvents.push(entry);
      } else {
        errors.push({ index: entry.index, reason: "capture_policy_rejected" });
        rejectedMetricEvents.push({
          event_id: entry.event.event_id,
          reason: "capture_policy_rejected"
        });
        rejectedDiagnosticEvents.push(
          buildRejectedDiagnosticFromEvent({
            project_id: originFor(entry.index),
            rejection_reason: "capture_policy_rejected",
            event: entry.event
          })
        );
      }
    }

    let billingCountedEventsCount = 0;
    let allowance: RawIngestionAllowance | undefined;
    let debugEventsToPersist = acceptedEvents;
    const atomic = isSelfHostMode() ? undefined : dependencies.ingestionPersistence.rawAdmission;
    const preparedEvents = new Map<
      number,
      { prepared: PreparedRawEvent; decision: RawIngestionDecision }
    >();
    const rejections = new Map<number, "monthly_quota_exceeded" | "invalid_event">();
    const persistenceOptions = (
      captureRule: CaptureRuleEvaluationResult | null,
      noiseShield: NoiseShieldEvaluationResult | null,
      eventType: string
    ): RawEventPersistenceOptions => ({
      receivedAt: now.toISOString(),
      capturePreset: capturePolicy.preset,
      ...(eventType === "request_event" &&
      capturePolicy.capture_request_events === "all" &&
      captureRule === null
        ? { requestRouteEvidence: true as const }
        : {}),
      immediateClientErrorStatuses: capturePolicy.immediate_client_error_statuses,
      immediateClientErrorPathRules: capturePolicy.immediate_client_error_path_rules,
      ...(captureRule === null ? {} : { captureRule }),
      ...(noiseShield === null ? {} : { noiseShield })
    });

    if (
      project.organization_id !== undefined &&
      atomic !== undefined &&
      acceptedEvents.length > 0
    ) {
      const prepared = new Array<{
        entry: (typeof acceptedEvents)[number];
        raw: PreparedRawEvent;
      }>(acceptedEvents.length);
      await runWithBoundedConcurrency(
        acceptedEvents,
        DEFAULT_INGESTION_PERSIST_CONCURRENCY,
        async (entry, offset) => {
          const raw = await atomic.prepare(
            entry.event,
            originFor(entry.index),
            persistenceOptions(entry.captureRule, entry.noiseShield, entry.event.event_type)
          );
          prepared[offset] = { entry, raw };
        }
      );
      const admitted = await atomic.reserve(
        project.organization_id,
        prepared.map(({ entry, raw }) => ({
          job: raw.job,
          event_class: entry.eventClass,
          body_sha256: createHash("sha256").update(raw.body).digest("hex")
        }))
      );
      allowance = admitted.allowance;
      prepared.forEach(({ entry, raw }, offset) => {
        const decision = admitted.decisions[offset];
        if (decision === undefined) throw new Error("raw_admission_result_missing");
        preparedEvents.set(entry.index, { prepared: raw, decision });
        if (decision.kind === "quota") rejections.set(entry.index, "monthly_quota_exceeded");
        if (decision.kind === "conflict") rejections.set(entry.index, "invalid_event");
      });
    } else if (
      capturedEvents.length > 0 &&
      project.organization_id !== undefined &&
      dependencies.billingManagement !== undefined &&
      !isSelfHostMode()
    ) {
      const countedEvents = acceptedEvents.filter(({ eventClass }) =>
        countsTowardMonthlyIngestAllowance(project.organization_plan, eventClass)
      );
      billingCountedEventsCount = countedEvents.length;

      if (countedEvents.length > 0) {
        const singleMeter =
          dependencies.billingManagement.getRawIngestionAllowanceForOrganization !== undefined
            ? await dependencies.billingManagement.getRawIngestionAllowanceForOrganization({
                organization_id: project.organization_id,
                now: now.toISOString()
              })
            : null;
        if (singleMeter !== null) {
          allowance = {
            ...singleMeter.usage_window,
            used: singleMeter.used,
            limit: singleMeter.limit
          };
          const remaining = Math.max(0, singleMeter.limit - singleMeter.used);
          billingCountedEventsCount = Math.min(countedEvents.length, remaining);
          for (const { index } of countedEvents.slice(remaining)) {
            rejections.set(index, "monthly_quota_exceeded");
          }
        } else {
          const summary = await dependencies.billingManagement.getBillingSummaryForOrganization({
            organization_id: project.organization_id,
            now: now.toISOString()
          });
          const meter = summary?.allowances.monthly_raw_ingested_events;
          if (summary !== null && meter !== undefined) {
            allowance = { ...summary.usage_window, ...meter };
            const remaining = Math.max(0, meter.limit - meter.used);
            billingCountedEventsCount = Math.min(countedEvents.length, remaining);
            for (const { index } of countedEvents.slice(remaining)) {
              rejections.set(index, "monthly_quota_exceeded");
            }
          }
        }
      }
    }

    if (rejections.size > 0) {
      debugEventsToPersist = acceptedEvents.filter(({ index, event }) => {
        const reason = rejections.get(index);
        if (reason === undefined) return true;
        errors.push({ index, reason });
        rejectedMetricEvents.push({ event_id: event.event_id, reason });
        rejectedDiagnosticEvents.push(
          buildRejectedDiagnosticFromEvent({
            project_id: originFor(index),
            rejection_reason: reason,
            event
          })
        );
        return false;
      });
      matchedRuleHits = matchedRuleHits.filter(({ event_index }) => !rejections.has(event_index));
      noiseShieldHits = noiseShieldHits.filter(({ event_index }) => !rejections.has(event_index));

      if (allowance !== undefined && [...rejections.values()].includes("monthly_quota_exceeded")) {
        if (dependencies.operationalEmailDelivery !== undefined) {
          await queueAllowanceLimitReachedNotification({
            store: dependencies.operationalEmailDelivery,
            project_id: project.project_id,
            meter: "monthly_raw_ingested_events",
            used: allowance.used,
            limit: allowance.limit,
            usage_window_starts_at: allowance.starts_at,
            usage_window_ends_at: allowance.ends_at
          });
        }
        if (debugEventsToPersist.length === 0 && acceptedAnalyticsEvents.length === 0) {
          const metricRecordResult = await recordIngestionMetricBatchBestEffort({
            dependencies,
            log: request.log,
            organization_id: project.organization_id,
            project_id: project.project_id,
            organization_plan: project.organization_plan,
            occurred_at: now.toISOString(),
            accepted_events: [],
            rejected_events: rejectedMetricEvents,
            event_origins: eventOriginIds
          });
          if (metricRecordResult === "recorded") {
            await recordRejectedDiagnosticsBestEffort({
              dependencies,
              log: request.log,
              organization_id: project.organization_id,
              occurred_at: now.toISOString(),
              rejected_events: rejectedDiagnosticEvents
            });
          }

          const retryAfterMs = getQuotaRetryAfterMs(allowance.ends_at, now);
          return reply
            .header("Retry-After", toIngestionRetryAfterSeconds(retryAfterMs))
            .status(429)
            .send({ accepted: 0, rejected: errors.length, errors, retry_after_ms: retryAfterMs });
        }
      }
    }

    let accepted = clientNoiseShieldAcceptedCount;
    if (
      debugEventsToPersist.length > 1 &&
      atomic === undefined &&
      dependencies.ingestionPersistence.persistAndEnqueueBatch !== undefined
    ) {
      const byOrigin = new Map<
        string,
        Array<{ event: ReturnType<typeof redactEvent>; options: RawEventPersistenceOptions }>
      >();
      for (const { index, event, captureRule, noiseShield } of debugEventsToPersist) {
        const origin = originFor(index);
        const list = byOrigin.get(origin) ?? [];
        list.push({
          event,
          options: persistenceOptions(captureRule, noiseShield, event.event_type)
        });
        byOrigin.set(origin, list);
      }
      for (const [origin, items] of byOrigin) {
        await dependencies.ingestionPersistence.persistAndEnqueueBatch(items, origin);
      }
      accepted += debugEventsToPersist.length;
    } else if (atomic !== undefined && debugEventsToPersist.length > 1) {
      await runWithBoundedConcurrency(
        debugEventsToPersist,
        DEFAULT_INGESTION_PERSIST_CONCURRENCY,
        async ({ index, event, captureRule, noiseShield }) => {
          const prepared = preparedEvents.get(index);
          if (prepared !== undefined) {
            const { decision } = prepared;
            if (decision.kind === "held") {
              const charged = await atomic.persist(prepared.prepared, decision.admission);
              if (charged && decision.new_reservation) billingCountedEventsCount += 1;
            } else if (decision.kind === "unmetered") {
              await atomic.persist(prepared.prepared);
            }
          } else {
            await dependencies.ingestionPersistence.persistAndEnqueue(
              event,
              originFor(index),
              persistenceOptions(captureRule, noiseShield, event.event_type)
            );
          }
          accepted += 1;
        }
      );
    } else {
      for (const { index, event, captureRule, noiseShield } of debugEventsToPersist) {
        const prepared = preparedEvents.get(index);
        if (prepared !== undefined && atomic !== undefined) {
          const { decision } = prepared;
          if (decision.kind === "held") {
            const charged = await atomic.persist(prepared.prepared, decision.admission);
            if (charged && decision.new_reservation) billingCountedEventsCount += 1;
          } else if (decision.kind === "unmetered") {
            await atomic.persist(prepared.prepared);
          }
        } else {
          await dependencies.ingestionPersistence.persistAndEnqueue(
            event,
            originFor(index),
            persistenceOptions(captureRule, noiseShield, event.event_type)
          );
        }
        accepted += 1;
      }
    }
    const persistAnalyticsAndEnqueue = dependencies.ingestionPersistence.persistAnalyticsAndEnqueue;
    if (persistAnalyticsAndEnqueue !== undefined) {
      const analyticsQuota = await claimAnalyticsIngestionQuotaAtBoundary({
        dependencies,
        organization_id: project.organization_id,
        organization_plan: project.organization_plan,
        events: acceptedAnalyticsEvents,
        now
      });
      if (analyticsQuota.rejected_events.length > 0) {
        errors.push(
          ...analyticsQuota.rejected_events.map(({ index }) => ({
            index,
            reason: "analytics_quota_exceeded"
          }))
        );
        acceptedAnalyticsEvents = analyticsQuota.accepted_events;
        if (accepted === 0 && acceptedAnalyticsEvents.length === 0) {
          const retryAfterMs = analyticsQuota.retry_after_ms ?? 1_000;
          return reply
            .header("Retry-After", toAnalyticsRetryAfterSeconds(retryAfterMs))
            .status(429)
            .send({
              accepted: 0,
              rejected: errors.length,
              errors,
              retry_after_ms: retryAfterMs
            });
        }
      }

      const persistedAnalyticsClaimKeys = new Set<string>();
      try {
        for (const entry of acceptedAnalyticsEvents) {
          const { event } = entry;
          const scope = analyticsQuota.scopes.get(entry);
          if (scope === undefined) await persistAnalyticsAndEnqueue(event, event.project_id!);
          else await persistAnalyticsAndEnqueue(event, event.project_id!, scope);
          for (const claimKey of getAnalyticsQuotaClaimKeysForEvent(event)) {
            persistedAnalyticsClaimKeys.add(claimKey);
          }
          accepted += 1;
        }
      } catch (error) {
        for (const release of analyticsQuota.releases) {
          await releaseAnalyticsQuotaClaimBestEffort({
            dependencies,
            release,
            exclude_claim_keys: persistedAnalyticsClaimKeys
          });
        }
        throw error;
      }
    }

    const captureRuleManagement = dependencies.captureRuleManagement;
    if (
      captureRuleManagement !== undefined &&
      captureRuleManagement.recordCaptureRuleMatch !== undefined &&
      matchedRuleHits.length > 0
    ) {
      const recordCaptureRuleMatch =
        captureRuleManagement.recordCaptureRuleMatch.bind(captureRuleManagement);
      const dedupedMatches = dedupeCaptureRuleMatches(matchedRuleHits, originFor);
      await Promise.allSettled(dedupedMatches.map((match) => recordCaptureRuleMatch(match)));
    }

    await recordNoiseShieldHitsBestEffort({
      store: dependencies.noiseShieldStore,
      log: request.log,
      hits: noiseShieldHits
    });

    const responseBody = await completeIngestion({
      dependencies,
      request,
      project,
      now,
      accepted,
      errors,
      events: debugEventsToPersist,
      event_origins: eventOriginIds,
      rejected_metrics: rejectedMetricEvents,
      rejected_diagnostics: rejectedDiagnosticEvents,
      billed_count: billingCountedEventsCount,
      usage_already_recorded: preparedEvents.size > 0,
      usage_starts_at: allowance?.starts_at ?? null,
      usage_ends_at: allowance?.ends_at ?? null,
      previous_used: allowance?.used ?? null,
      allowance_limit: allowance?.limit ?? null
    });
    return reply.status(202).send(responseBody);
  });
}
