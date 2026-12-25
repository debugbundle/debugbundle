import { memberReadScope } from "./member-access-scope.js";
import type { FastifyReply, FastifyRequest } from "fastify";

import {
  canPerformProjectAction,
  tokenAllowsProject,
  SESSION_COOKIE_NAME,
  readCookieValue,
  requireMemberToken
} from "../../../packages/auth/src/index.js";
import { sanitizeEvent } from "../../../packages/event-normalizer/src/index.js";
import { isSelfHostMode } from "../../../packages/shared-types/src/index.js";
import type { EventEnvelope } from "../../../packages/shared-types/src/index.js";
import {
  markEventSanitized,
  type ProjectAccessRecord,
  type ResolveMemberResult
} from "../../../packages/storage/src/index.js";
import { z } from "zod";
import type { ApiDependencies } from "./api-types.js";
import { rejectConsolidatedProjectWrite } from "./project-consolidation-http.js";
import { ImprovementsCursorSchema, IncidentsCursorSchema, LogsCursorSchema } from "./schemas.js";

export type RequestRateLimitBucket =
  | "retrieval-read"
  | "retrieval-write"
  | "management-read"
  | "management-write"
  | "billing-checkout-account"
  | "billing-checkout-ip";

const requestMembers = new WeakMap<FastifyRequest, Promise<ResolveMemberResult | null>>();

/** Reuse the authenticated principal between the scope gate and route guards. */
export function requireRequestMemberAuth(
  request: FastifyRequest,
  dependencies: Pick<ApiDependencies, "memberAuth" | "webAuth">
): Promise<ResolveMemberResult | null> {
  let pending = requestMembers.get(request);
  if (pending === undefined) {
    pending = requireMemberAuth(request.headers, dependencies);
    requestMembers.set(request, pending);
  }
  return pending;
}

const BILLING_CHECKOUT_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1_000;

const REQUEST_RATE_LIMIT_PER_WINDOW: Record<RequestRateLimitBucket, number> = {
  "retrieval-read": 300,
  "retrieval-write": 30,
  "management-read": 200,
  "management-write": 30,
  "billing-checkout-account": 3,
  "billing-checkout-ip": 5
};

const REQUEST_RATE_LIMIT_WINDOW_MS: Partial<Record<RequestRateLimitBucket, number>> = {
  "billing-checkout-account": BILLING_CHECKOUT_RATE_LIMIT_WINDOW_MS,
  "billing-checkout-ip": BILLING_CHECKOUT_RATE_LIMIT_WINDOW_MS
};

function toRetryAfterSeconds(retryAfterMs: number): string {
  return String(Math.max(1, Math.ceil(retryAfterMs / 1_000)));
}

export function redactEvent(event: EventEnvelope): EventEnvelope {
  return markEventSanitized(sanitizeEvent(event));
}

export function isObjectNotFoundError(error: unknown): boolean {
  return error instanceof Error && error.message === "s3_object_not_found";
}

function normalizeCursorTimestamp(rawValue: string): string | null {
  const strictIso = z.string().datetime().safeParse(rawValue);
  if (strictIso.success) {
    return strictIso.data;
  }

  const parsedMillis = Date.parse(rawValue);
  if (Number.isNaN(parsedMillis)) {
    return null;
  }

  return new Date(parsedMillis).toISOString();
}

export function serializeCursorTimestamp(rawValue: string): string {
  const normalized = normalizeCursorTimestamp(rawValue);
  return normalized ?? rawValue;
}

export function parseLogsCursor(
  rawCursor: string | undefined
): { occurred_at: string; event_id: string } | null {
  if (rawCursor === undefined) {
    return null;
  }

  const separatorIndex = rawCursor.lastIndexOf("|");
  if (separatorIndex <= 0 || separatorIndex >= rawCursor.length - 1) {
    return null;
  }

  const occurredAt = rawCursor.slice(0, separatorIndex);
  const eventId = rawCursor.slice(separatorIndex + 1);
  const normalizedOccurredAt = normalizeCursorTimestamp(occurredAt);
  if (normalizedOccurredAt === null) {
    return null;
  }

  const parsed = LogsCursorSchema.safeParse({
    occurred_at: normalizedOccurredAt,
    event_id: eventId
  });
  if (!parsed.success) {
    return null;
  }

  return parsed.data;
}

export function parseIncidentsCursor(
  rawCursor: string | undefined
): { last_seen_at: string; incident_id: string } | null {
  if (rawCursor === undefined) {
    return null;
  }

  const separatorIndex = rawCursor.lastIndexOf("|");
  if (separatorIndex <= 0 || separatorIndex >= rawCursor.length - 1) {
    return null;
  }

  const lastSeenAt = rawCursor.slice(0, separatorIndex);
  const incidentId = rawCursor.slice(separatorIndex + 1);
  const normalizedLastSeenAt = normalizeCursorTimestamp(lastSeenAt);
  if (normalizedLastSeenAt === null) {
    return null;
  }

  const parsed = IncidentsCursorSchema.safeParse({
    last_seen_at: normalizedLastSeenAt,
    incident_id: incidentId
  });
  if (!parsed.success) {
    return null;
  }

  return parsed.data;
}

export function parseImprovementsCursor(
  rawCursor: string | undefined
): { last_detected_at: string; improvement_id: string } | null {
  if (rawCursor === undefined) {
    return null;
  }

  const separatorIndex = rawCursor.lastIndexOf("|");
  if (separatorIndex <= 0 || separatorIndex >= rawCursor.length - 1) {
    return null;
  }

  const lastDetectedAt = rawCursor.slice(0, separatorIndex);
  const improvementId = rawCursor.slice(separatorIndex + 1);
  const normalizedLastDetectedAt = normalizeCursorTimestamp(lastDetectedAt);
  if (normalizedLastDetectedAt === null) {
    return null;
  }

  const parsed = ImprovementsCursorSchema.safeParse({
    last_detected_at: normalizedLastDetectedAt,
    improvement_id: improvementId
  });
  if (!parsed.success) {
    return null;
  }

  return parsed.data;
}

export async function requireMemberAuth(
  headers: {
    authorization?: string | undefined;
    cookie?: string | undefined;
  },
  dependencies: Pick<ApiDependencies, "memberAuth" | "webAuth">
): Promise<ResolveMemberResult | null> {
  if (headers.authorization === undefined) {
    const browserAuth = await resolveBrowserSession(headers.cookie, dependencies);
    if (browserAuth !== null) {
      return {
        credential_kind: "browser_session",
        member_id: browserAuth.user_id,
        organization_id: browserAuth.organization_id,
        email: browserAuth.email,
        role: browserAuth.role
      };
    }
  }

  const auth = await requireMemberToken({
    authorizationHeader: headers.authorization,
    resolveByTokenHash: (tokenHash) => dependencies.memberAuth.resolveMemberByTokenHash(tokenHash)
  });
  if (!auth.ok) {
    return null;
  }

  return auth.context;
}

export async function enforceRequestRateLimit(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: Pick<ApiDependencies, "authRateLimiter">,
  input: {
    bucket: RequestRateLimitBucket;
    subject: string;
  }
): Promise<boolean> {
  if (isSelfHostMode() || dependencies.authRateLimiter === undefined) {
    return true;
  }

  const windowMs = REQUEST_RATE_LIMIT_WINDOW_MS[input.bucket];
  const rateLimit = await dependencies.authRateLimiter.claimRequest({
    ip: request.ip,
    subject: input.subject,
    bucket: input.bucket,
    limit: REQUEST_RATE_LIMIT_PER_WINDOW[input.bucket],
    ...(windowMs === undefined ? {} : { window_ms: windowMs }),
    now: new Date().toISOString()
  });

  if (rateLimit.allowed) {
    return true;
  }

  await reply
    .header("Retry-After", toRetryAfterSeconds(rateLimit.retry_after_ms))
    .status(429)
    .send({
      error: "rate_limited"
    });
  return false;
}

export async function enforceTurnstileVerification(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: Pick<ApiDependencies, "turnstileVerifier">,
  input: {
    token: string | undefined;
    onRejected?: (
      reason: "turnstile_token_required" | "turnstile_verification_failed"
    ) => Promise<void>;
  }
): Promise<boolean> {
  if (isSelfHostMode() || dependencies.turnstileVerifier === undefined) {
    return true;
  }

  const verification = await dependencies.turnstileVerifier.verify({
    token: input.token,
    remoteIp: request.ip
  });

  if (verification.ok) {
    return true;
  }

  const errorCode =
    verification.reason === "missing_token"
      ? "turnstile_token_required"
      : "turnstile_verification_failed";
  const statusCode = verification.reason === "missing_token" ? 400 : 403;

  if (input.onRejected !== undefined) {
    await input.onRejected(errorCode);
  }

  await reply.status(statusCode).send({ error: errorCode });
  return false;
}

export async function requireRateLimitedMemberAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: Pick<ApiDependencies, "memberAuth" | "webAuth" | "authRateLimiter">,
  bucket: RequestRateLimitBucket
): Promise<ResolveMemberResult | null> {
  const member = await requireRequestMemberAuth(request, dependencies);
  if (member === null) {
    await reply.status(401).send({
      error: "invalid_member_token"
    });
    return null;
  }

  if (
    bucket.endsWith("-write") &&
    member.token_policy !== undefined &&
    !member.token_policy.permissions.some(
      (permission) =>
        permission === "project:write" ||
        permission === "project:admin" ||
        permission === "organization:admin"
    )
  ) {
    await reply.status(403).send({ error: "token_permission_denied" });
    return null;
  }

  if (
    !(await enforceRequestRateLimit(request, reply, dependencies, {
      bucket,
      subject: `member:${member.member_id}`
    }))
  ) {
    return null;
  }

  return member;
}

/** Account-wide mail admission keeps many delegated admins from multiplying
 * the hosted invitation egress budget. Self-hosting retains its own limits. */
export function enforceOrganizationInvitationRateLimit(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: Pick<ApiDependencies, "authRateLimiter">,
  organizationId: string
): Promise<boolean> {
  return enforceRequestRateLimit(request, reply, dependencies, {
    bucket: "management-write",
    subject: `organization-invitation-email:${organizationId}`
  });
}

export async function requireRateLimitedOwnerMemberAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: Pick<ApiDependencies, "memberAuth" | "webAuth" | "authRateLimiter">,
  bucket: RequestRateLimitBucket
): Promise<ResolveMemberResult | "forbidden" | null> {
  const member = await requireRateLimitedMemberAuth(request, reply, dependencies, bucket);
  if (member === null) {
    return null;
  }

  if (member.role !== "owner") {
    return "forbidden";
  }

  return member;
}

export async function requireRateLimitedProjectAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  dependencies: Pick<
    ApiDependencies,
    "memberAuth" | "webAuth" | "authRateLimiter" | "projectManagement"
  >,
  input: {
    bucket: RequestRateLimitBucket;
    projectId: string;
    allowLegacyMutation?: boolean;
  }
): Promise<{ member: ResolveMemberResult; access: ProjectAccessRecord } | null> {
  const member = await requireRateLimitedMemberAuth(request, reply, dependencies, input.bucket);
  if (member === null) {
    return null;
  }

  if (dependencies.projectManagement?.resolveProjectAccessForUser === undefined) {
    await reply.status(404).send({ error: "project_not_found" });
    return null;
  }

  const access = await dependencies.projectManagement.resolveProjectAccessForUser({
    user_id: member.member_id,
    project_id: input.projectId,
    ...memberReadScope(member)
  });
  if (access === null) {
    await reply.status(404).send({ error: "project_not_found" });
    return null;
  }
  if (isSharedProjectAccessSuspended(access)) {
    await reply.status(403).send({ error: "shared_access_suspended" });
    return null;
  }
  const action = input.bucket.endsWith("-write") ? "write" : "read";
  if (
    !tokenAllowsProject(member.token_policy, {
      project_id: input.projectId,
      organization_id: access.organization_id,
      origin_project_ids: access.origin_project_ids ?? [input.projectId],
      action
    })
  ) {
    await reply.status(404).send({ error: "project_not_found" });
    return null;
  }
  if (!canPerformProjectAction(access.effective_role, action)) {
    await reply.status(403).send({ error: "forbidden" });
    return null;
  }
  if (
    input.bucket === "management-write" &&
    !input.allowLegacyMutation &&
    rejectConsolidatedProjectWrite(reply, access)
  ) {
    return null;
  }

  return { member, access };
}

export function isSharedProjectAccessSuspended(
  access: Pick<ProjectAccessRecord, "relationship" | "shared_access_suspended">
): boolean {
  return access.relationship === "shared" && access.shared_access_suspended;
}

export async function resolveBrowserSession(
  cookieHeader: string | undefined,
  dependencies: Pick<ApiDependencies, "webAuth">
): Promise<{
  user_id: string;
  email: string;
  organization_id: string;
  email_verified_at: string | null;
  role: "owner" | "admin" | "member";
} | null> {
  if (dependencies.webAuth === undefined) {
    return null;
  }

  const sessionToken = readCookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (sessionToken === null) {
    return null;
  }

  const session = await dependencies.webAuth.resolveSessionByToken(sessionToken, {
    now: new Date()
  });
  if (session === null) {
    return null;
  }

  return {
    user_id: session.user_id,
    email: session.email,
    organization_id: session.organization_id,
    email_verified_at: session.email_verified_at,
    role: session.role
  };
}

export async function requireOwnerMemberAuth(
  headers: {
    authorization?: string | undefined;
    cookie?: string | undefined;
  },
  dependencies: Pick<ApiDependencies, "memberAuth" | "webAuth">
): Promise<ResolveMemberResult | "forbidden" | null> {
  const principal = await requireMemberAuth(headers, dependencies);
  if (principal === null) {
    return null;
  }

  if (principal.role !== "owner") {
    return "forbidden";
  }

  return principal;
}
