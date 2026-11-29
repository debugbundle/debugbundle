import type { FastifyRequest } from "fastify";
import type { WebSessionRecord } from "../../../packages/auth/src/primitives.js";
import type { ApiDependencies } from "./api-types.js";
import { operatorSessionReadiness } from "./offer-operator-auth.js";

export function withBrowserInternalAccess<T>(
  response: { session: T },
  request: FastifyRequest,
  session: WebSessionRecord,
  dependencies: Pick<ApiDependencies, "adminAnalytics" | "offers" | "availabilityMaintenance">
): { session: T } {
  if (
    request.headers.accept !== "application/json; profile=debugbundle-internal" ||
    request.headers.authorization !== undefined
  )
    return response;
  const statuses = {
    analytics: operatorSessionReadiness(
      session,
      (email) => dependencies.adminAnalytics?.isOperatorAllowed({ email }) === true
    ),
    programmes: operatorSessionReadiness(
      session,
      (email) => dependencies.offers?.operators.isAllowed(email) === true
    ),
    maintenance: operatorSessionReadiness(
      session,
      (email) => dependencies.availabilityMaintenance?.operators.isAllowed(email) === true
    )
  };
  const internal_access = Object.fromEntries(
    Object.entries(statuses).filter(([, status]) => status !== "not_found")
  );
  return { session: { ...response.session, internal_access } };
}
