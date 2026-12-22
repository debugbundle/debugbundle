import { createAnalyticsFlowClient, type AnalyticsFlowClient } from "@debugbundle/sdk-browser";
import { sanitizeTelemetry } from "../../../../packages/redaction/src/index.js";

export interface WebFlowEnv {
  VITE_API_URL?: string;
  VITE_DEBUGBUNDLE_FLOW_PROJECT_ID?: string;
  VITE_DEBUGBUNDLE_FLOW_PROJECT_TOKEN?: string;
}

export interface WebFlowAttribution {
  source?: string;
  campaign?: string;
}

const FLOW_ATTRIBUTION_STORAGE_KEY = "debugbundle.web.flow_attribution.v1";
const FLOW_LABEL_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._~+-]{0,99}$/;

let acquisition: AnalyticsFlowClient | undefined;
let activation: AnalyticsFlowClient | undefined;
let captureAllowed = false;
let arrival: Promise<unknown> = Promise.resolve();

function sanitizeFlowLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!FLOW_LABEL_PATTERN.test(trimmed)) return undefined;
  const checked = sanitizeTelemetry(trimmed);
  return checked.ok && checked.value === trimmed ? trimmed : undefined;
}

function readStoredAttribution(): WebFlowAttribution {
  try {
    const raw: unknown = JSON.parse(
      window.sessionStorage.getItem(FLOW_ATTRIBUTION_STORAGE_KEY) ?? "null"
    );
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const record = raw as Record<string, unknown>;
    const source = sanitizeFlowLabel(record["source"]);
    const campaign = sanitizeFlowLabel(record["campaign"]);
    return {
      ...(source === undefined ? {} : { source }),
      ...(campaign === undefined ? {} : { campaign })
    };
  } catch {
    return {};
  }
}

export function clearWebFlowAttribution(): void {
  try {
    window.sessionStorage.removeItem(FLOW_ATTRIBUTION_STORAGE_KEY);
  } catch {
    /* unavailable storage */
  }
}

/** Reads safe UTM or external referrer attribution and retains it for the active browser tab. */
export function readWebFlowAttribution(): WebFlowAttribution {
  const fresh: WebFlowAttribution = {};
  let currentHostname: string | null = null;
  try {
    const parsed = new URL(window.location.href);
    currentHostname = parsed.hostname.toLowerCase();
    const utmSource = sanitizeFlowLabel(parsed.searchParams.get("utm_source"));
    const utmCampaign = sanitizeFlowLabel(parsed.searchParams.get("utm_campaign"));
    if (utmSource !== undefined) fresh.source = utmSource;
    if (utmCampaign !== undefined) fresh.campaign = utmCampaign;
  } catch {
    /* ignore malformed location */
  }

  if (fresh.source === undefined) {
    try {
      const referrer = typeof document !== "undefined" ? document.referrer.trim() : "";
      if (referrer.length > 0) {
        const refUrl = new URL(referrer);
        if (refUrl.protocol === "http:" || refUrl.protocol === "https:") {
          const refHost = refUrl.hostname.toLowerCase();
          if (refHost.length > 0 && refHost !== currentHostname) {
            const safeHost = sanitizeFlowLabel(refHost);
            if (safeHost !== undefined) fresh.source = safeHost;
          }
        }
      }
    } catch {
      /* ignore malformed referrer */
    }
  }

  if (fresh.source !== undefined || fresh.campaign !== undefined) {
    try {
      window.sessionStorage.setItem(FLOW_ATTRIBUTION_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      /* unavailable storage */
    }
    return fresh;
  }

  const stored = readStoredAttribution();
  if (stored.source !== undefined || stored.campaign !== undefined) {
    return stored;
  }

  return { source: "direct" };
}

function beginArrival(): void {
  const client = acquisition;
  if (!client || !captureAllowed) return;
  const attribution = readWebFlowAttribution();
  arrival = client
    .arrive()
    .then((linked) => {
      if (!linked && captureAllowed) return client.start("app_opened", attribution);
      return linked;
    })
    .catch(() => false);
}

/** DebugBundle consumes the same public flow client available to customer projects. */
export function initializeWebFlows(
  env: WebFlowEnv,
  allowed: boolean,
  createClient: typeof createAnalyticsFlowClient = createAnalyticsFlowClient
): void {
  acquisition = undefined;
  activation = undefined;
  captureAllowed = false;
  arrival = Promise.resolve();
  if (
    !env.VITE_API_URL ||
    !env.VITE_DEBUGBUNDLE_FLOW_PROJECT_ID ||
    !env.VITE_DEBUGBUNDLE_FLOW_PROJECT_TOKEN
  )
    return;
  const options = {
    endpoint: env.VITE_API_URL,
    projectId: env.VITE_DEBUGBUNDLE_FLOW_PROJECT_ID,
    projectToken: env.VITE_DEBUGBUNDLE_FLOW_PROJECT_TOKEN,
    enabled: true,
    consentRequired: true,
    requestTimeoutMs: 500
  };
  acquisition = createClient({ ...options, flowKey: "site-acquisition" });
  activation = createClient({ ...options, flowKey: "product-activation" });
  setWebFlowCaptureAllowed(allowed);
}

export function setWebFlowCaptureAllowed(allowed: boolean): void {
  const shouldStart = allowed && !captureAllowed;
  captureAllowed = allowed;
  if (!allowed) clearWebFlowAttribution();
  acquisition?.setConsent(allowed);
  activation?.setConsent(allowed);
  if (shouldStart) beginArrival();
}

export async function observeWebFlowAuthentication(authenticated: boolean): Promise<void> {
  if (!authenticated || !captureAllowed || !acquisition) return;
  await arrival;
  if (captureAllowed) await acquisition.step("signed_in").catch(() => false);
}

/** Call only after the corresponding application read/write has succeeded. */
export async function observeWebActivationStep(
  step: "project_created" | "incident_opened" | "bundle_retrieved"
): Promise<void> {
  if (!captureAllowed || !activation) return;
  if (step === "project_created") {
    await activation.start(step, readWebFlowAttribution()).catch(() => false);
  } else {
    await activation.step(step).catch(() => false);
  }
}
