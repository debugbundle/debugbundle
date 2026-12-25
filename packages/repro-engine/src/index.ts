import type { BundleV1 } from "../../shared-types/src/index.js";

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
      left.localeCompare(right)
    );
    return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${stableStringify(entryValue)}`).join(",")}}`;
  }

  return JSON.stringify(value);
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

function sortRecordEntries(record: Record<string, unknown>): Array<[string, unknown]> {
  return Object.entries(record).sort(([left], [right]) => left.localeCompare(right));
}

const REPLAY_HEADER_PRIORITY = [
  "authorization",
  "cookie",
  "accept",
  "content-type",
  "origin",
  "accept-language",
  "access-control-request-method",
  "access-control-request-headers",
  "x-request-id",
  "x-correlation-id",
  "x-debugbundle-trace-id"
];

const DROPPED_REPLAY_HEADERS = new Set([
  "host",
  "x-forwarded-host",
  "x-forwarded-proto",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "proxy-connection",
  "accept-encoding",
  "content-length",
  "cache-control",
  "pragma",
  "priority",
  "sec-ch-ua",
  "sec-ch-ua-mobile",
  "sec-ch-ua-platform",
  "sec-fetch-dest",
  "sec-fetch-mode",
  "sec-fetch-site",
  "sec-fetch-user",
  "user-agent"
]);

function serializeScalarValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (value === null) {
    return "null";
  }

  return stableStringify(value);
}

function isAmbiguousScalarLikeString(value: string): boolean {
  return /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?)$/.test(value);
}

function sanitizeHeaderText(value: string): string {
  return value
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/ +/g, " ")
    .trim();
}

function sanitizeReplayTextBody(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function normalizeReplayJsonValue(value: unknown): unknown {
  if (typeof value === "string") {
    return sanitizeReplayTextBody(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeReplayJsonValue(item));
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entryValue]) => [
        key,
        normalizeReplayJsonValue(entryValue)
      ])
    );
  }

  return value;
}

function normalizeHeaderValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeHeaderText(serializeScalarValue(item)));
  }

  const serializedValue = serializeScalarValue(value);
  return sanitizeHeaderText(serializedValue);
}

function normalizeReplayQueryValue(value: unknown): unknown {
  if (typeof value === "string") {
    return sanitizeHeaderText(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeReplayQueryValue(item));
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      sortRecordEntries(value as Record<string, unknown>).map(([key, entryValue]) => [
        key,
        normalizeReplayQueryValue(entryValue)
      ])
    );
  }

  return value;
}

function hasStructuredQueryAmbiguity(value: unknown): boolean {
  if (typeof value === "string") {
    return isAmbiguousScalarLikeString(value);
  }

  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasStructuredQueryAmbiguity(item));
  }

  if (value !== null && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((item) =>
      hasStructuredQueryAmbiguity(item)
    );
  }

  return false;
}

function buildStructuredReplayQuery(
  query: Record<string, unknown>
): Record<string, unknown> | undefined {
  const normalizedQuery = Object.fromEntries(
    sortRecordEntries(query).map(([key, value]) => [key, normalizeReplayQueryValue(value)])
  );

  return hasStructuredQueryAmbiguity(normalizedQuery) ? normalizedQuery : undefined;
}

function sanitizeHeaderName(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F:]+/g, "").trim();
}

function buildReplayHeaders(headers: Record<string, unknown>): Record<string, unknown> {
  const entries = sortRecordEntries(headers)
    .map(([headerName, headerValue]) => [sanitizeHeaderName(headerName), headerValue] as [string, unknown])
    .filter(([headerName]) => headerName.length > 0 && !DROPPED_REPLAY_HEADERS.has(headerName.toLowerCase()))
    .map(
      ([headerName, headerValue]) =>
        [headerName, normalizeHeaderValue(headerValue)] as [string, unknown]
    );

  entries.sort(([left], [right]) => {
    const leftPriority = REPLAY_HEADER_PRIORITY.indexOf(left.toLowerCase());
    const rightPriority = REPLAY_HEADER_PRIORITY.indexOf(right.toLowerCase());
    if (leftPriority !== -1 || rightPriority !== -1) {
      if (leftPriority === -1) {
        return 1;
      }
      if (rightPriority === -1) {
        return -1;
      }
      return leftPriority - rightPriority;
    }

    return left.localeCompare(right);
  });

  return Object.fromEntries(entries);
}

function expandHeaderValues(headers: Record<string, unknown>): Array<[string, string]> {
  return Object.entries(headers).flatMap(([headerName, headerValue]) => {
    if (Array.isArray(headerValue)) {
      return headerValue.map((item): [string, string] => [headerName, serializeScalarValue(item)]);
    }

    return [[headerName, serializeScalarValue(headerValue)]];
  });
}

function getHeaderValues(headers: Record<string, unknown>, headerName: string): string[] {
  const matchedEntry = sortRecordEntries(headers).find(
    ([candidateName]) => candidateName.toLowerCase() === headerName.toLowerCase()
  );
  if (matchedEntry === undefined) {
    return [];
  }

  const [, headerValue] = matchedEntry;
  if (Array.isArray(headerValue)) {
    return headerValue.map((item) => serializeScalarValue(item));
  }

  return [serializeScalarValue(headerValue)];
}

function getPrimaryContentType(headers: Record<string, unknown>): string | null {
  const values = getHeaderValues(headers, "content-type");
  const firstValue = values[0];
  if (firstValue === undefined) {
    return null;
  }

  return firstValue.split(";", 1)[0]?.trim().toLowerCase() ?? null;
}

function serializeFormValuePairs(prefix: string, value: unknown): Array<[string, string]> {
  if (Array.isArray(value)) {
    return value.flatMap((item) => serializeFormValuePairs(prefix, item));
  }

  return [[prefix, serializeScalarValue(value)]];
}

function buildFormEncodedBody(body: unknown): string {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return serializeScalarValue(body);
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of sortRecordEntries(body as Record<string, unknown>)) {
    for (const [pairKey, pairValue] of serializeFormValuePairs(key, value)) {
      searchParams.append(pairKey, pairValue);
    }
  }

  return searchParams.toString();
}

function buildReplayBody(body: unknown, headers: Record<string, unknown>): string | null {
  const contentType = getPrimaryContentType(headers);
  if (body === undefined) {
    return null;
  }

  if (body === null) {
    return contentType === "application/json" ? "null" : null;
  }

  if (typeof body === "string") {
    if (contentType === "application/json") {
      return stableStringify(normalizeReplayJsonValue(body));
    }

    return sanitizeReplayTextBody(body);
  }

  if (contentType === "application/x-www-form-urlencoded") {
    return buildFormEncodedBody(body);
  }

  return stableStringify(normalizeReplayJsonValue(body));
}

function buildDeterministicRequestUrl(
  request: NonNullable<BundleV1["context"]["request"]>
): string {
  const protoHeader = getHeaderValues(request.headers, "x-forwarded-proto")[0];
  const hostHeader = getHeaderValues(request.headers, "host")[0];
  const forwardedHostHeader = getHeaderValues(request.headers, "x-forwarded-host")[0];
  const protocol =
    typeof protoHeader === "string" && protoHeader.length > 0 ? protoHeader : "https";
  const host =
    typeof forwardedHostHeader === "string" && forwardedHostHeader.length > 0
      ? forwardedHostHeader
      : typeof hostHeader === "string" && hostHeader.length > 0
        ? hostHeader
        : "example.invalid";
  const url = new URL(request.path, `${protocol}://${host}`);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("request_url_invalid");
  }

  for (const [key, rawValue] of sortRecordEntries(request.query)) {
    if (Array.isArray(rawValue)) {
      for (const item of rawValue) {
        url.searchParams.append(key, sanitizeHeaderText(serializeScalarValue(item)));
      }
      continue;
    }

    url.searchParams.append(key, sanitizeHeaderText(serializeScalarValue(rawValue)));
  }

  return url.toString();
}

function collectRedactedPlaceholders(
  headers: Record<string, unknown>,
  body: unknown
): string[] {
  const placeholders = new Set<string>();
  for (const [key, value] of sortRecordEntries(headers)) {
    const text = serializeScalarValue(value);
    if (text.includes("[REDACTED]")) {
      placeholders.add(`header.${key.toLowerCase()}`);
    }
  }
  function walkBody(val: unknown, prefix: string, depth: number): void {
    if (depth > 8 || val === null || val === undefined) return;
    if (typeof val === "string") {
      if (val.includes("[REDACTED]")) placeholders.add(prefix);
      return;
    }
    if (Array.isArray(val)) {
      val.slice(0, 20).forEach((item, idx) => walkBody(item, `${prefix}[${idx}]`, depth + 1));
      return;
    }
    if (typeof val === "object") {
      for (const [k, v] of sortRecordEntries(val as Record<string, unknown>).slice(0, 40)) {
        walkBody(v, `${prefix}.${k}`, depth + 1);
      }
    }
  }
  walkBody(body, "body", 0);
  return [...placeholders].sort();
}

function buildFrontendReproduction(bundle: BundleV1): BundleV1["reproduction"] | null {
  const frontend = bundle.context.frontend;
  if (frontend === null || frontend === undefined) {
    return null;
  }
  const hasSteps =
    frontend.route_changes.length > 0 ||
    frontend.clicks.length > 0 ||
    frontend.form_submissions.length > 0 ||
    frontend.network_requests.some((req) => req.status === 0 || req.status >= 400);
  if (!hasSteps) {
    return null;
  }

  const steps: string[] = [];
  const lines: string[] = [
    'import { test, expect } from "@playwright/test";',
    "",
    'test("reproduce frontend incident", async ({ page }) => {'
  ];
  const viewport = bundle.context.device?.viewport;
  if (viewport && viewport.width > 0 && viewport.height > 0) {
    lines.push(`  await page.setViewportSize({ width: ${viewport.width}, height: ${viewport.height} });`);
  }
  const firstRoute = frontend.route_changes[0]?.to ?? frontend.route_changes[0]?.from ?? "/";
  steps.push(`Navigate to ${firstRoute}`);
  lines.push(`  const baseUrl = process.env.DEBUGBUNDLE_TARGET_URL ?? "http://localhost:3000";`);
  lines.push(`  await page.goto(new URL(${JSON.stringify(firstRoute)}, baseUrl).toString());`);

  for (const rc of frontend.route_changes.slice(1, 6)) {
    steps.push(`Transition route ${rc.from} -> ${rc.to}`);
    lines.push(`  await page.goto(new URL(${JSON.stringify(rc.to)}, baseUrl).toString());`);
  }
  for (const click of frontend.clicks.slice(0, 6)) {
    const sel = click.selector.trim();
    if (sel.length > 0) {
      steps.push(`Click ${sel}`);
      lines.push(`  await page.locator(${JSON.stringify(sel)}).first().click();`);
    }
  }
  for (const form of frontend.form_submissions.slice(0, 3)) {
    steps.push(`Submit form ${form.form}`);
  }
  const failingReq = frontend.network_requests.find((req) => req.status === 0 || req.status >= 400);
  if (failingReq !== undefined) {
    steps.push(
      `Observe network failure: ${failingReq.method.toUpperCase()} ${failingReq.url} -> HTTP ${failingReq.status}`
    );
  }
  lines.push("});");

  return {
    possible: true,
    confidence: 0.55,
    confidence_level: "medium",
    reason: "frontend_interaction_context_available",
    artifacts: {
      curl: null,
      httpie: null,
      json_spec: null,
      playwright: lines.join("\n"),
      steps
    },
    feasibility_reference: null
  };
}

function buildBackgroundJobReproduction(bundle: BundleV1): BundleV1["reproduction"] | null {
  const execution = bundle.context.execution;
  if (execution === undefined || (execution.kind !== "job" && execution.kind !== "command")) {
    return null;
  }
  const steps = [
    `Inspect ${execution.kind} operation in service ${bundle.service.name} (${bundle.project.environment})`,
    ...(bundle.summary.first_application_frame?.file
      ? [
          `Start at ${bundle.summary.first_application_frame.file}:${bundle.summary.first_application_frame.line ?? "?"}`
        ]
      : []),
    ...(bundle.context.error
      ? [`Expect failure: ${bundle.context.error.name}: ${bundle.context.error.message.slice(0, 120)}`]
      : [])
  ];
  return {
    possible: false,
    confidence: 0.3,
    confidence_level: "low",
    reason: "background_execution_context_only",
    artifacts: {
      curl: null,
      httpie: null,
      json_spec: null,
      steps,
      job_hint: {
        kind: execution.kind,
        elapsed_ms: execution.elapsed_ms,
        limit_ms: execution.limit_ms,
        error_type: bundle.context.error?.name ?? null,
        first_frame: bundle.summary.first_application_frame
      }
    },
    feasibility_reference: null
  };
}

export function buildReproduction(bundle: BundleV1): BundleV1["reproduction"] {
  const request = bundle.context.request;
  if (request === null || request === undefined) {
    const frontendRepro = buildFrontendReproduction(bundle);
    if (frontendRepro !== null) return frontendRepro;
    const jobRepro = buildBackgroundJobReproduction(bundle);
    if (jobRepro !== null) return jobRepro;
    return {
      possible: false,
      confidence: 0.1,
      reason: "request_context_missing",
      artifacts: null,
      feasibility_reference: null
    };
  }

  const method = request.method.toUpperCase();
  // SDKs use UNKNOWN for background/metadata-only captures. A placeholder is
  // not an HTTP snapshot, and untrusted methods must never become shell syntax.
  if (!/^[A-Z][A-Z0-9_-]{0,31}$/.test(method) || method === "UNKNOWN") {
    return {
      possible: false,
      confidence: 0.1,
      reason: "request_method_unavailable",
      artifacts: null,
      feasibility_reference: null
    };
  }
  let url: string;
  try {
    url = buildDeterministicRequestUrl(request);
  } catch {
    return {
      possible: false,
      confidence: 0.1,
      reason: "request_url_invalid",
      artifacts: null,
      feasibility_reference: null
    };
  }
  const replayHeaders = buildReplayHeaders(request.headers);
  const contentType = getPrimaryContentType(replayHeaders);
  const structuredReplayQuery = buildStructuredReplayQuery(request.query);
  const headerParts = expandHeaderValues(replayHeaders).map(
    ([headerName, headerValue]) => `${headerName}:${headerValue}`
  );
  const curlHeaderParts = headerParts.map(
    (header) => `-H ${shellQuote(header.replace(":", ": "))}`
  );
  const requestBody = buildReplayBody(request.body, replayHeaders);
  const jsonSpecBody =
    contentType === "application/json"
      ? request.body === undefined
        ? null
        : normalizeReplayJsonValue(request.body)
      : typeof request.body === "string"
        ? requestBody
        : request.body === null || request.body === undefined
          ? null
          : request.body;
  const curlBodyPart = requestBody === null ? [] : [`--data-raw ${shellQuote(requestBody)}`];
  const curl = [`curl -X ${method} ${shellQuote(url)}`, ...curlHeaderParts, ...curlBodyPart].join(
    " "
  );
  const httpieBase = [
    `http ${method} ${shellQuote(url)}`,
    ...headerParts.map((header) => shellQuote(header))
  ].join(" ");
  const httpie =
    requestBody === null ? httpieBase : `printf '%s' ${shellQuote(requestBody)} | ${httpieBase}`;
  const hasRequestTarget = new URL(url).hostname !== "example.invalid";

  return {
    possible: hasRequestTarget,
    confidence: hasRequestTarget ? 0.8 : 0.1,
    reason: hasRequestTarget ? "request_context_available" : "request_target_unavailable",
    artifacts: {
      curl,
      httpie,
      json_spec: {
        method,
        url,
        headers: replayHeaders,
        ...(structuredReplayQuery === undefined ? {} : { query: structuredReplayQuery }),
        body: jsonSpecBody
      }
    },
    feasibility_reference: null
  };
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Enhanced v2 reproduction builder with calibrated confidence (`INV-8`),
 * redacted-placeholder detection, mutating-method safety flags, and
 * parameterized `DEBUGBUNDLE_TARGET_URL` local-replay hints.
 */
export function buildReproductionV2(bundle: BundleV1): BundleV1["reproduction"] {
  const base = buildReproduction(bundle);
  if (base.artifacts === null || base.artifacts.json_spec === null) {
    return {
      ...base,
      confidence_level:
        base.confidence_level ??
        (base.confidence >= 0.7 ? "high" : base.confidence >= 0.4 ? "medium" : "low")
    };
  }

  const spec = base.artifacts.json_spec;
  const isMutating = MUTATING_METHODS.has(spec.method.toUpperCase());
  const placeholders = collectRedactedPlaceholders(spec.headers, spec.body);
  const hasAuthRedacted = placeholders.some(
    (entry) => entry === "header.authorization" || entry === "header.cookie"
  );
  const hasBodyRedacted = placeholders.some((entry) => entry.startsWith("body"));

  let confidence = base.possible ? 0.85 : 0.1;
  if (base.possible) {
    if (hasBodyRedacted) confidence = 0.35;
    else if (hasAuthRedacted) confidence = 0.55;
    else if (isMutating) confidence = 0.75;
  }

  const confidenceLevel: "high" | "medium" | "low" =
    confidence >= 0.7 ? "high" : confidence >= 0.4 ? "medium" : "low";

  let parameterizedCurl = base.artifacts.curl;
  if (parameterizedCurl !== null && base.possible) {
    try {
      const parsed = new URL(spec.url);
      const pathAndQuery = `${parsed.pathname}${parsed.search}`;
      parameterizedCurl = parameterizedCurl.replace(
        shellQuote(spec.url),
        `"\${DEBUGBUNDLE_TARGET_URL:-${parsed.origin}}${pathAndQuery.replaceAll('"', '\\"')}"`
      );
    } catch {
      // Keep deterministic curl string unchanged on URL fallback.
    }
  }

  return {
    ...base,
    confidence,
    confidence_level: confidenceLevel,
    is_mutating: isMutating,
    ...(placeholders.length > 0 ? { required_placeholders: placeholders } : {}),
    artifacts: {
      ...base.artifacts,
      curl: parameterizedCurl
    }
  };
}
