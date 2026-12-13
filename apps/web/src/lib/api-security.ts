import type { SecurityOperation } from "../../../../packages/shared-types/src/security-events.js";
import {
  API_BASE,
  ApiRequestError,
  buildBrowserSessionHeaders,
  readJson,
  isInvalidSessionError
} from "./api-client.js";

export async function sendSecurityOperation(
  projectId: string,
  operation: SecurityOperation
): Promise<unknown> {
  return readJson<unknown>(
    await fetch(`${API_BASE}/v1/projects/${encodeURIComponent(projectId)}/security`, {
      method: "POST",
      credentials: "include",
      headers: buildBrowserSessionHeaders(true),
      body: JSON.stringify(operation)
    })
  );
}

export function securityAccessLost(error: unknown): boolean {
  return (
    isInvalidSessionError(error) ||
    (error instanceof ApiRequestError && error.status === 401)
  );
}

export function securityErrorMessage(error: unknown): string {
  if (isInvalidSessionError(error)) return "Sign in again to access project security.";
  if (error instanceof ApiRequestError) {
    switch (error.status) {
      case 400:
        return error.code === "invalid_snooze_until"
          ? "Choose a valid future date and time to snooze this finding."
          : "The security request was invalid. Check your input and try again.";
      case 401:
        return "Sign in again to access project security.";
      case 403:
        if (error.code === "verified_security_admin_required") {
          return "Only a verified project owner or administrator can manage security sources.";
        }
        if (error.code === "canonical_project_required") {
          return "Security findings are managed on the active canonical project.";
        }
        return "Your project role cannot perform this security action.";
      case 404:
        return error.code === "finding_not_found"
          ? "This security finding was not found or is older than 30 days."
          : "Project security is unavailable in this installation.";
      case 409:
        return "This source could not be updated. Refresh and check active source limits.";
      case 429:
        return "Too many requests. Wait a moment and try again.";
      case 501:
        return "Project security is unavailable in this installation.";
      case 503:
        return "Project security is temporarily unavailable. Try again shortly.";
    }
  }
  return "Could not complete the security request. Try again.";
}
