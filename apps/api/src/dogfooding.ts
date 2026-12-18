import { createHash, createHmac } from "node:crypto";
import { REFERRAL_PAYOUT_REDACT_FIELDS } from "../../../packages/referrals/src/payout-privacy.js";
import type { FastifyBaseLogger, FastifyInstance } from "fastify";

import {
  debugbundle,
  type CaptureExceptionContext,
  type DebugBundleNodeInitConfig
} from "@debugbundle/sdk-node";
import type { EventEnvelope } from "@debugbundle/shared-types";
import type { ApiDependencies } from "./api-types.js";
import { requireRateLimitedOwnerMemberAuth } from "./api-helpers.js";
import type {
  OpenAiOperationalMonitor,
  OpenAiOperationalSignal
} from "./openai-operational-monitoring.js";
import { createRuntimeLoggerFromEnv } from "../../../packages/runtime-logger/src/index.js";
import { createOperationalPressureSampler } from "../../../packages/mcp-core/src/operational-pressure.js";

const dogfoodingLogger = createRuntimeLoggerFromEnv({
  app: "api",
  defaultService: "debugbundle-api",
  env: process.env,
  ...(process.env["npm_package_version"] === undefined
    ? {}
    : { version: process.env["npm_package_version"] })
});

export interface ApiDogfoodingConfig {
  enabled: true;
  deliveryMode: "connected" | "local-only";
  projectToken: string | null;
  endpoint: string | null;
  environment: string;
  service: string;
  exposeTriggers: boolean;
  exposeOwnerTrigger: boolean;
  captureConsole: boolean;
}

export interface ApiDogfoodingSdk {
  init(config: DebugBundleNodeInitConfig): void;
  captureError(error: unknown, context?: CaptureExceptionContext): void;
  fastify(): (fastify: FastifyInstance, options: Record<string, unknown>, done: () => void) => void;
}

type DogfoodingAuthDependencies = Pick<
  ApiDependencies,
  "memberAuth" | "webAuth" | "authRateLimiter"
>;

const OPENAI_OPERATIONAL_EVENT_NAMES = new Set([
  "openai_mcp_request_failure",
  "openai_mcp_request_timeout",
  "openai_mcp_admission_rejected",
  "openai_mcp_admission_pressure",
  "openai_oauth_request_failure",
  "openai_oauth_admission_rejected",
  "openai_oauth_admission_pressure",
  "openai_reviewer_credential_expiring"
]);

const REVIEWER_REMINDER =
  /^openai_reviewer_credential_expiring deadline=(\S+) milestone=(fourteen_days|seven_days|one_day|expired)$/;

function projectReviewerReminder(
  message: string,
  service: EventEnvelope["service"],
  projectNamespace: string
): { message: string; eventId: string; extras: Record<string, string> } | null {
  const match = REVIEWER_REMINDER.exec(message);
  if (!match) return null;
  const deadlineMs = Date.parse(match[1]!);
  if (!Number.isFinite(deadlineMs)) return null;

  const deadline = new Date(deadlineMs).toISOString();
  const milestone = match[2]!;
  // Use letters so message normalization preserves the identity across reminders.
  const rotation = Array.from(
    createHash("sha256").update(deadline).digest("hex").slice(0, 16),
    (digit) => String.fromCharCode(103 + Number.parseInt(digit, 16))
  ).join("");
  const identity = createHmac("sha256", projectNamespace)
    .update(
      JSON.stringify([
        "openai-reviewer-reminder",
        service.name,
        service.environment,
        deadline,
        milestone
      ])
    )
    .digest("hex");
  // Retries, API restarts and overlapping slots use one event ID per reminder.
  const eventId = `${identity.slice(0, 8)}-${identity.slice(8, 12)}-5${identity.slice(13, 16)}-a${identity.slice(17, 20)}-${identity.slice(20, 32)}`;
  return {
    message: `openai_reviewer_credential_expiring rotation=${rotation}`,
    eventId,
    extras: { reviewer_deadline: deadline, reviewer_milestone: milestone }
  };
}

export function sanitizeApiDogfoodingEvent(
  event: EventEnvelope,
  projectToken?: string | null
): EventEnvelope | null {
  // These routes have a dedicated metadata-only monitor. Generic HTTP capture
  // duplicates failures and can retain OAuth/MCP arguments and caller metadata.
  if (
    event.event_type === "request_event" &&
    (event.payload.path.split("?", 1)[0] === "/mcp" || event.payload.path.startsWith("/oauth/"))
  ) {
    return null;
  }
  if (
    event.event_type !== "backend_exception" ||
    !OPENAI_OPERATIONAL_EVENT_NAMES.has(event.payload.message.split(" ", 1)[0] ?? "")
  ) {
    return event;
  }

  const reviewer = projectReviewerReminder(
    event.payload.message,
    event.service,
    projectToken ?? event.project_id ?? "local"
  );
  const message = reviewer?.message ?? event.payload.message;
  return {
    ...event,
    ...(reviewer ? { event_id: reviewer.eventId } : {}),
    correlation: {
      request_id: null,
      trace_id: null,
      session_id: null,
      user_id_hash: null
    },
    payload: {
      name: "OpenAiOperationalSignal",
      message,
      stack: `OpenAiOperationalSignal: ${message}`,
      handled: true,
      request: {
        method: "UNKNOWN",
        path: "/",
        query: {},
        headers: {},
        body: null
      },
      response: { status_code: 0 },
      runtime: {
        version: event.payload.runtime.version,
        ...(reviewer ? { framework_extras: reviewer.extras } : {})
      }
    }
  };
}

function formatOpenAiOperationalSignal(signal: OpenAiOperationalSignal): string {
  if (signal.category === "reviewer_credential_expiring") {
    return [
      "openai_reviewer_credential_expiring",
      `deadline=${signal.expiresAt}`,
      `milestone=${signal.milestone}`
    ].join(" ");
  }
  if (
    signal.category === "oauth_request_failure" ||
    signal.category === "oauth_admission_rejected"
  ) {
    return [
      `openai_${signal.category}`,
      `endpoint=${signal.endpoint}`,
      `status=${signal.status}`,
      `admission=${signal.admission}`
    ].join(" ");
  }
  return [
    `openai_${signal.category}`,
    `method=${signal.method}`,
    `tool=${signal.tool ?? "none"}`,
    `status=${signal.status}`,
    `admission=${signal.admission}`
  ].join(" ");
}

export function createApiDogfoodingOpenAiMonitor(
  sdk: Pick<ApiDogfoodingSdk, "captureError"> = debugbundle,
  now: () => number = Date.now
): OpenAiOperationalMonitor {
  const mcpPressure = createOperationalPressureSampler(now);
  const oauthPressure = createOperationalPressureSampler(now);
  return (signal) => {
    if ("admission" in signal && signal.admission === "canonical_host_rejected") return;
    if (signal.category === "oauth_request_failure" && signal.status < 500) return;
    let message: string;
    if (signal.category === "mcp_admission_rejected") {
      if (!mcpPressure(signal.admission)) return;
      message = `openai_mcp_admission_pressure admission=${signal.admission} threshold=10 window_seconds=60`;
    } else if (signal.category === "oauth_admission_rejected") {
      if (!oauthPressure(signal.admission)) return;
      message = `openai_oauth_admission_pressure admission=${signal.admission} threshold=10 window_seconds=60`;
    } else {
      message = formatOpenAiOperationalSignal(signal);
    }
    const error = new Error(message);
    error.stack = `${error.name}: ${error.message}`;
    sdk.captureError(error, { handled: true, request: {} });
  };
}

export function createHostedDogfoodingTransport(
  projectToken: string,
  fetchImpl: typeof fetch = globalThis.fetch
): NonNullable<DebugBundleNodeInitConfig["transport"]> {
  return async (request) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), request.timeout_ms);

    try {
      const response = await fetchImpl(request.endpoint, {
        method: "POST",
        headers: {
          ...request.headers,
          Authorization: `Bearer ${projectToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ events: request.events }),
        signal: controller.signal
      });

      return {
        status: response.status
      };
    } finally {
      clearTimeout(timeout);
    }
  };
}

function parseBooleanFlag(value: string | undefined, variableName: string): boolean | null {
  if (value === undefined) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "true") {
    return true;
  }
  if (normalized === "false") {
    return false;
  }

  throw new Error(`api_dogfooding_invalid_boolean: ${variableName}`);
}

function normalizeText(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed.length === 0 ? null : trimmed;
}

export function resolveApiDogfoodingConfig(
  env: Record<string, string | undefined>
): ApiDogfoodingConfig | null {
  const enabledFlag = parseBooleanFlag(
    env["DEBUGBUNDLE_DOGFOOD_ENABLED"],
    "DEBUGBUNDLE_DOGFOOD_ENABLED"
  );
  const projectToken = normalizeText(env["DEBUGBUNDLE_DOGFOOD_PROJECT_TOKEN"]);
  if (enabledFlag === false || (enabledFlag !== true && projectToken === null)) {
    return null;
  }

  const apiPort = normalizeText(env["API_PORT"]) ?? "3000";
  const endpoint =
    projectToken === null
      ? null
      : new URL(
          normalizeText(env["DEBUGBUNDLE_DOGFOOD_ENDPOINT"]) ??
            `http://127.0.0.1:${apiPort}/v1/events`
        ).toString();

  return {
    enabled: true,
    deliveryMode: projectToken === null ? "local-only" : "connected",
    projectToken,
    endpoint,
    environment:
      normalizeText(env["DEBUGBUNDLE_DOGFOOD_ENVIRONMENT"]) ??
      normalizeText(env["NODE_ENV"]) ??
      "development",
    service: normalizeText(env["DEBUGBUNDLE_DOGFOOD_SERVICE"]) ?? "debugbundle-api",
    exposeTriggers:
      parseBooleanFlag(
        env["DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS"],
        "DEBUGBUNDLE_DOGFOOD_EXPOSE_TRIGGERS"
      ) ?? false,
    exposeOwnerTrigger:
      parseBooleanFlag(
        env["DEBUGBUNDLE_DOGFOOD_EXPOSE_OWNER_TRIGGER"],
        "DEBUGBUNDLE_DOGFOOD_EXPOSE_OWNER_TRIGGER"
      ) ?? false,
    captureConsole:
      parseBooleanFlag(
        env["DEBUGBUNDLE_DOGFOOD_CAPTURE_CONSOLE"],
        "DEBUGBUNDLE_DOGFOOD_CAPTURE_CONSOLE"
      ) ?? false
  };
}

export function registerApiDogfooding(
  app: FastifyInstance,
  env: Record<string, string | undefined>,
  dependencies: DogfoodingAuthDependencies,
  sdk: ApiDogfoodingSdk = debugbundle,
  logger: Pick<FastifyBaseLogger, "warn"> = dogfoodingLogger as FastifyBaseLogger
): ApiDogfoodingConfig | null {
  try {
    const config = resolveApiDogfoodingConfig(env);
    if (config === null) {
      return null;
    }

    if (config.projectToken !== null && config.endpoint !== null) {
      sdk.init({
        redactFields: [...REFERRAL_PAYOUT_REDACT_FIELDS],
        projectToken: config.projectToken,
        endpoint: config.endpoint,
        environment: config.environment,
        service: config.service,
        framework: "fastify",
        captureConsole: config.captureConsole,
        projectMode: config.deliveryMode,
        beforeSend: (event) => sanitizeApiDogfoodingEvent(event, config.projectToken),
        transport: createHostedDogfoodingTransport(config.projectToken)
      });
      sdk.fastify()(app, {}, () => undefined);
    }

    if (config.exposeTriggers) {
      app.get("/__dogfood/backend-error", (_request, reply) => {
        reply.code(500);
        throw new Error("debugbundle_dogfood_backend_exception");
      });
    }

    if (config.exposeOwnerTrigger) {
      app.post("/v1/internal/dogfooding/backend-error", async (request, reply) => {
        const member = await requireRateLimitedOwnerMemberAuth(
          request,
          reply,
          dependencies,
          "management-write"
        );
        if (member === null) {
          return;
        }

        if (member === "forbidden") {
          return reply.status(403).send({ error: "forbidden" });
        }

        reply.code(500);
        throw new Error("debugbundle_dogfood_backend_exception");
      });
    }

    return config;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown_dogfooding_error";
    logger.warn({ error_message: message }, "api_dogfooding_disabled");
    return null;
  }
}
