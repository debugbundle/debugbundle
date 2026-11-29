import { z } from "zod";
import {
  AvailabilityMaintenanceWindowInputSchema,
  AvailabilityMaintenanceWindowSchema,
  type AvailabilityMaintenanceWindow,
  type AvailabilityMaintenanceWindowInput
} from "../../../packages/shared-types/src/availability-maintenance.js";
import type { OfferHttpClient } from "../../../packages/referral-client/src/offer-api.js";

type Authorization = { bearerToken: string; operatorProof: string };
const ROOT = "/v1/operator/availability-maintenance";
export class AvailabilityMaintenanceApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
export function createAvailabilityMaintenanceClient(http: OfferHttpClient): {
  list(auth: Authorization, limit?: number): Promise<{ windows: AvailabilityMaintenanceWindow[] }>;
  start(
    auth: Authorization,
    window: AvailabilityMaintenanceWindowInput
  ): Promise<{ window: AvailabilityMaintenanceWindow }>;
  end(auth: Authorization, id: string): Promise<{ window: AvailabilityMaintenanceWindow }>;
} {
  async function request(
    path: string,
    auth: Authorization,
    status: number,
    body?: unknown
  ): Promise<unknown> {
    const result = await http.request({
      method: body === undefined ? "GET" : "POST",
      path,
      ...auth,
      ...(body === undefined ? {} : { body })
    });
    if (result.status !== status) {
      const error = z
        .object({
          error: z
            .string()
            .regex(/^[a-z_]+$/)
            .max(80)
        })
        .safeParse(result.body);
      throw new AvailabilityMaintenanceApiError(
        error.success ? error.data.error : "request_failed"
      );
    }
    return result.body;
  }
  const resultSchema = z.object({ window: AvailabilityMaintenanceWindowSchema }).strict();
  return {
    async list(auth, limit) {
      const query =
        limit === undefined ? "" : `?limit=${z.number().int().min(1).max(100).parse(limit)}`;
      return z
        .object({ windows: z.array(AvailabilityMaintenanceWindowSchema) })
        .strict()
        .parse(await request(`${ROOT}${query}`, auth, 200));
    },
    async start(auth, window) {
      return resultSchema.parse(
        await request(ROOT, auth, 201, AvailabilityMaintenanceWindowInputSchema.parse(window))
      );
    },
    async end(auth, id) {
      return resultSchema.parse(await request(`${ROOT}/${z.uuid().parse(id)}/end`, auth, 200, {}));
    }
  };
}
