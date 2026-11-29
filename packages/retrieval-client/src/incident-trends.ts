import {
  IncidentTrendsQuerySchema,
  IncidentTrendsSchema,
  type IncidentTrends
} from "../../shared-types/src/incident-trends.js";
import type { HttpClient } from "./index.js";
import { RetrievalApiError } from "./index.js";

export async function getIncidentTrends(
  client: HttpClient,
  bearerToken: string,
  zone?: string,
  projectId?: string
): Promise<IncidentTrends> {
  const { timezone, project_id } = IncidentTrendsQuerySchema.parse({
    timezone: zone,
    project_id: projectId
  });
  const query = new URLSearchParams({ timezone });
  if (project_id) query.set("project_id", project_id);
  const result = await client.request({
    method: "GET",
    path: "/v1/incidents/trends?" + query.toString(),
    bearerToken
  });
  if (result.status !== 200)
    throw new RetrievalApiError(result.status, "incident_trends_unavailable");
  return IncidentTrendsSchema.parse(result.body);
}
