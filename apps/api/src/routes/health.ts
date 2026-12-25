import { evidenceCapabilityResponse, sdkEvidencePolicy } from "../evidence-negotiation.js";
import { createHash } from "node:crypto";
import { SDK_CONFIG_MAX_BYTES } from "../../../../packages/shared-types/src/sdk-config-limits.js";
import type { FastifyInstance } from "fastify";

import {
  deriveProbeTriggerTokenKey,
  requireProjectToken
} from "../../../../packages/auth/src/index.js";
import {
  DEFAULT_NOISE_SHIELD,
  deriveClientNoiseShieldSettings,
  getTierCapabilities,
  resolvePolicy,
  PRESET_DEFAULTS,
  getDefaultPreset,
  captureRuleRequiresServerEvaluation
} from "../../../../packages/shared-types/src/index.js";
import type {
  AnalyticsSdkConfig,
  AnalyticsSettings,
  ResolvedCapturePolicy
} from "../../../../packages/shared-types/src/index.js";
import type { ApiDependencies, ApiServerContext } from "../api-types.js";
import { isProjectTokenOriginAllowed } from "../project-token-origins.js";

const API_SECURITY_TXT = [
  "Contact: https://github.com/debugbundle/debugbundle/security/advisories/new",
  "Policy: https://github.com/debugbundle/debugbundle/security/policy",
  "Canonical: https://api.debugbundle.com/.well-known/security.txt",
  "Preferred-Languages: en",
  "Expires: 2027-05-07T00:00:00.000Z"
].join("\n");

const API_ROBOTS_TXT = ["User-agent: *", "Disallow: /"].join("\n");
const DISABLED_ANALYTICS_SDK_CONFIG: AnalyticsSdkConfig = {
  enabled: false,
  privacy_mode: "strict",
  consent_required: false,
  capture_page_views: true,
  capture_route_changes: true,
  capture_actions: false,
  capture_friction_signals: true
};

export function registerHealthRoutes(
  app: FastifyInstance,
  dependencies: ApiDependencies,
  context: ApiServerContext
): void {
  app.get("/robots.txt", async (_request, reply) => {
    reply.header("Content-Type", "text/plain; charset=utf-8");
    return reply.status(200).send(`${API_ROBOTS_TXT}\n`);
  });

  app.get("/.well-known/security.txt", async (_request, reply) => {
    reply.header("Content-Type", "text/plain; charset=utf-8");
    return reply.status(200).send(`${API_SECURITY_TXT}\n`);
  });

  app.get("/health", async (_request, reply) => {
    const uptime = (Date.now() - context.startedAtMs) / 1000;
    return reply.status(200).send({
      status: "ok",
      version: context.apiVersion,
      uptime
    });
  });

  app.get("/ready", async (_request, reply) => {
    if (context.readinessCheck !== undefined) {
      try {
        await context.readinessCheck();
      } catch (error) {
        return reply.status(503).send({
          status: "not_ready",
          reason: error instanceof Error ? error.message : String(error)
        });
      }
    }

    return reply.status(200).send({
      status: "ready"
    });
  });

  app.get("/live", async (_request, reply) => {
    return reply.status(200).send({
      status: "live"
    });
  });

  app.get("/v1/sdk/config", async (request, reply) => {
    // Probe verification keys and capture directives depend on the credential's
    // immutable origin snapshot, so shared caches must never reuse this response.
    reply.header("Cache-Control", "private, no-store");
    const projectAuth = await requireProjectToken({
      authorizationHeader: request.headers.authorization,
      resolveByTokenHash: (tokenHash) =>
        dependencies.ingestionMetadata.resolveProjectByTokenHash(tokenHash)
    });
    if (!projectAuth.ok) {
      return reply.status(401).send({
        error: "invalid_project_token"
      });
    }
    if (
      !isProjectTokenOriginAllowed({ headers: request.headers, projectToken: projectAuth.context })
    ) {
      return reply.status(403).send({
        error: "origin_not_allowed"
      });
    }

    const caps = getTierCapabilities(projectAuth.context.organization_plan);
    const nowIso = new Date().toISOString();
    const activations =
      dependencies.probeManagement === undefined
        ? []
        : await dependencies.probeManagement.listActiveProbesForProject({
            project_id: projectAuth.context.project_id,
            ...(projectAuth.context.scope_origin_ids
              ? { scope_origin_ids: projectAuth.context.scope_origin_ids }
              : {}),
            now: nowIso
          });

    const defaultPreset = getDefaultPreset(projectAuth.context.organization_plan);
    let capturePolicy: ResolvedCapturePolicy = {
      preset: defaultPreset,
      ...PRESET_DEFAULTS[defaultPreset],
      noise_shield: DEFAULT_NOISE_SHIELD
    };
    if (dependencies.capturePolicyManagement !== undefined) {
      const policyRecord = await dependencies.capturePolicyManagement.getCapturePolicyForProject({
        organization_id: "",
        project_id: projectAuth.context.project_id
      });
      if (policyRecord !== null) {
        capturePolicy = resolvePolicy(policyRecord);
      }
    }

    const activeCaptureRules =
      dependencies.captureRuleManagement === undefined
        ? []
        : await dependencies.captureRuleManagement.listActiveCaptureRulesForProject({
            project_id: projectAuth.context.project_id,
            now: nowIso
          });
    // Older SDKs cannot enforce origin snapshots or server-only predicates.
    // Evaluate the whole set at ingestion to preserve scope and precedence.
    const captureRules =
      projectAuth.context.capture_rules_require_server === true ||
      (projectAuth.context.scope_origin_ids?.length ?? 1) > 1 ||
      activeCaptureRules.some(captureRuleRequiresServerEvaluation)
        ? []
        : activeCaptureRules;

    const includesAnalyticsConfig = request.headers["x-debugbundle-analytics-config"] === "1";
    let analyticsConfig = DISABLED_ANALYTICS_SDK_CONFIG;
    if (
      includesAnalyticsConfig &&
      caps.analytics_bundle &&
      dependencies.analyticsSettingsManagement !== undefined
    ) {
      try {
        const analyticsSettings =
          await dependencies.analyticsSettingsManagement.getAnalyticsSettingsForProject({
            organization_id: "",
            project_id: projectAuth.context.project_id
          });
        if (analyticsSettings !== null) {
          analyticsConfig = toAnalyticsSdkConfig(analyticsSettings);
        }
      } catch {
        analyticsConfig = DISABLED_ANALYTICS_SDK_CONFIG;
      }
    }

    const clientNoiseShield = deriveClientNoiseShieldSettings({
      noise_shield: capturePolicy.noise_shield ?? DEFAULT_NOISE_SHIELD,
      has_browser_allow_rules: activeCaptureRules.some(
        (rule) =>
          rule.enabled &&
          rule.action === "allow" &&
          (rule.matcher.event_types === undefined ||
            rule.matcher.event_types.includes("frontend_exception"))
      )
    });

    const responseBody = {
      probes_enabled: true,
      remote_probes_enabled: caps.remote_probes,
      active_probes: caps.remote_probes ? activations : [],
      poll_interval_ms: 60000,
      ...(includesAnalyticsConfig ? { analytics: analyticsConfig } : {}),
      capture_policy: sdkEvidencePolicy(capturePolicy, request),
      client_noise_shield: clientNoiseShield,
      ...evidenceCapabilityResponse(
        request,
        dependencies.ingestionPersistence.claimEvidenceReceipt !== undefined
      ),
      capture_rules: captureRules,
      ...(caps.remote_probes
        ? {
            trigger_token_key: deriveProbeTriggerTokenKey(
              projectAuth.context.project_id,
              projectAuth.context.scope_origin_ids
            )
          }
        : {})
    };

    const encodedBody = JSON.stringify(responseBody);
    if (Buffer.byteLength(encodedBody) > SDK_CONFIG_MAX_BYTES)
      return reply.status(503).send({ error: "sdk_config_limit_exceeded" });
    const etag = `"${createHash("sha256").update(encodedBody, "utf8").digest("hex").slice(0, 16)}"`;
    reply.header(
      "Vary",
      "Authorization, Origin, X-DebugBundle-Analytics-Config, X-DebugBundle-Evidence"
    );
    reply.header("ETag", etag);

    const ifNoneMatch = request.headers["if-none-match"];
    if (ifNoneMatch === etag) {
      return reply.status(304).send();
    }

    return reply.status(200).send(responseBody);
  });
}

function toAnalyticsSdkConfig(settings: AnalyticsSettings): AnalyticsSdkConfig {
  return {
    enabled: settings.enabled,
    privacy_mode: settings.privacy_mode,
    consent_required: settings.consent_required,
    capture_page_views: settings.capture_page_views,
    capture_route_changes: settings.capture_route_changes,
    capture_actions: settings.capture_actions,
    capture_friction_signals: settings.capture_friction_signals
  };
}
