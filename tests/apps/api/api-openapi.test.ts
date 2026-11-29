import { describe, expect, it } from "vitest";

import { buildPublicOpenApiSpec } from "../../../apps/api/src/openapi.ts";

describe("api openapi spec", () => {
  it("documents private report content with its actual HTML media type and authenticated source redirects", () => {
    const document = buildPublicOpenApiSpec() as {
      paths: Record<
        string,
        Record<
          string,
          {
            responses: Record<
              string,
              { content?: Record<string, unknown>; headers?: Record<string, unknown> }
            >;
          }
        >
      >;
    };
    const base = "/v1/organizations/{organizationId}/reports/{runId}";
    expect(document.paths[`${base}/document`]?.["get"]?.responses["200"]?.content).toHaveProperty(
      "application/json"
    );
    expect(document.paths[`${base}/html`]?.["get"]?.responses["200"]?.content).toHaveProperty(
      "text/html"
    );
    expect(document.paths[`${base}/pdf`]).toHaveProperty("post");
    expect(document.paths[`${base}/pdf`]?.["get"]?.responses["200"]?.content).toHaveProperty(
      "application/json"
    );
    expect(document.paths[`${base}/pdf/file`]?.["get"]?.responses["200"]?.content).toHaveProperty(
      "application/pdf"
    );
    expect(document.paths[`${base}/pdf/file`]?.["get"]?.responses).toHaveProperty("409");
    expect(document.paths[`${base}/deliveries`]?.["get"]?.responses["200"]?.content).toHaveProperty(
      "application/json"
    );
    expect(
      document.paths[`${base}/sources/{reference}`]?.["get"]?.responses["303"]?.headers
    ).toHaveProperty("Location");
  });
  it("documents versioned Smart Report definitions without exposing credential metadata", () => {
    const document = buildPublicOpenApiSpec() as {
      paths: Record<string, Record<string, unknown>>;
      components: {
        schemas: Record<string, { required?: string[]; properties?: Record<string, unknown> }>;
      };
    };
    const path = "/v1/organizations/{organizationId}/report-definitions";
    expect(document.paths[path]).toHaveProperty("post");
    expect(document.paths[`${path}/{definitionId}`]).toHaveProperty("patch");
    expect(document.paths[`${path}/{definitionId}`]).toHaveProperty("delete");
    expect(document.components.schemas["CreateReportDefinitionRequest"]?.required).toEqual(
      expect.arrayContaining(["request_id", "definition"])
    );
    expect(document.components.schemas["ReplaceReportDefinition"]?.required).toContain(
      "expected_version"
    );
    expect(document.components.schemas["DeleteReportDefinition"]?.required).toContain(
      "expected_version"
    );
    expect(JSON.stringify(document.components.schemas["ReportDefinitionResponse"])).not.toContain(
      "initiating_authority"
    );
  });
  it("documents personal referral finances separately from operator-only payout recording", () => {
    const document = buildPublicOpenApiSpec() as {
      paths: Record<string, Record<string, { security?: unknown; requestBody?: unknown }>>;
      components: {
        schemas: Record<string, { properties?: Record<string, unknown>; required?: string[] }>;
      };
    };
    for (const path of [
      "/v1/referrals/earnings",
      "/v1/referrals/payouts",
      "/v1/referrals/operator/balances",
      "/v1/referrals/operator/payouts"
    ])
      expect(document.paths[path]?.["get"]?.security).toEqual([
        { browserSession: [] },
        { memberBearerToken: [] }
      ]);
    expect(document.paths["/v1/referrals/operator/payouts/claim"]).toHaveProperty("post");
    expect(document.paths["/v1/referrals/operator/payouts/{id}/uncertain"]).toHaveProperty("post");
    expect(document.paths["/v1/referrals/operator/payouts/{id}/paid"]).toHaveProperty("post");
    const body = document.components.schemas["ReferralPayoutPaidBody"];
    expect(body?.required).toEqual(
      expect.arrayContaining(["external_reference", "confirmed_external_payment"])
    );
    expect(body?.properties).toHaveProperty("confirmed_external_payment", {
      type: "boolean",
      const: true
    });
    expect(body?.properties).not.toHaveProperty("operator_user_id");
    expect(body?.properties).not.toHaveProperty("amount_minor");
  });
  it("documents only the five agent reads with distinct agent authentication", () => {
    const document = buildPublicOpenApiSpec() as {
      paths: Record<string, Record<string, { security?: unknown; responses?: unknown }>>;
      components: { securitySchemes: Record<string, unknown> };
    };
    const paths = Object.entries(document.paths).filter(([path]) => path.startsWith("/v1/agent/"));
    expect(paths).toHaveLength(5);
    for (const [, operations] of paths) {
      expect(Object.keys(operations)).toEqual(["get"]);
      expect(operations["get"]?.security).toEqual([{ agentBearerToken: [] }]);
    }
    expect(document.components.securitySchemes).toHaveProperty("agentBearerToken");
    expect(document.paths["/v1/projects/{id}/agent-tokens"]?.["post"]?.security).toEqual([
      { browserSession: [] },
      { memberBearerToken: [] }
    ]);
    expect(document.paths["/v1/projects/{id}/agent-tokens/{tokenId}/revoke"]).toHaveProperty(
      "post"
    );
  });

  it("publishes github bootstrap routes and browser-session security directly from source", () => {
    const document = buildPublicOpenApiSpec() as {
      openapi?: string;
      paths?: Record<
        string,
        Record<
          string,
          {
            operationId?: string;
            security?: unknown;
            responses?: Record<string, unknown>;
            parameters?: Array<{ name?: string; in?: string; schema?: { pattern?: string } }>;
            requestBody?: { content?: { "application/json"?: { schema?: { $ref?: string } } } };
          }
        >
      >;
      components?: {
        securitySchemes?: Record<
          string,
          { type?: string; scheme?: string; in?: string; name?: string }
        >;
      };
    };

    expect(document.openapi).toBe("3.1.0");
    expect(document.components?.securitySchemes).toMatchObject({
      browserSession: { type: "apiKey", in: "cookie", name: "dbundle_session" },
      memberBearerToken: { type: "http", scheme: "bearer" },
      projectBearerToken: { type: "http", scheme: "bearer" }
    });
    expect(document.paths?.["/v1/auth/github/device/start"]?.["post"]?.operationId).toBe(
      "startGithubDeviceLogin"
    );
    expect(document.paths?.["/v1/auth/github/device/poll"]?.["post"]?.operationId).toBe(
      "pollGithubDeviceLogin"
    );
    expect(document.paths?.["/v1/auth/github/device/claim"]?.["post"]?.operationId).toBe(
      "claimGithubDeviceLogin"
    );
    expect(document.paths?.["/v1/auth/github/token/exchange"]?.["post"]?.operationId).toBe(
      "exchangeGithubAccessToken"
    );
    expect(document.paths?.["/v1/auth/logout"]?.["post"]?.security).toEqual([
      { browserSession: [] }
    ]);
    expect(document.paths?.["/v1/auth/github/start"]?.["get"]?.responses).toHaveProperty("302");
    expect(document.paths?.["/v1/projects/{id}/tokens"]?.["get"]?.responses).toHaveProperty("200");
    expect(document.paths?.["/v1/projects/{id}/availability-checks"]?.["get"]?.operationId).toBe(
      "listAvailabilityChecks"
    );
    expect(
      document.paths?.["/v1/projects/{id}/availability-checks/{checkId}"]?.["get"]?.parameters
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "include_maintenance", in: "query" })])
    );
    expect(
      document.paths?.["/v1/projects/{id}/availability-checks/{checkId}"]?.["patch"]?.operationId
    ).toBe("updateAvailabilityCheck");
    expect(
      document.paths?.["/v1/projects/{id}/availability-checks/test"]?.["post"]?.responses
    ).toHaveProperty("200");
    expect(document.paths?.["/v1/analytics/bundles"]?.["get"]?.operationId).toBe(
      "listAnalyticsBundles"
    );
    expect(document.paths?.["/v1/analytics/bundles"]?.["post"]?.operationId).toBe(
      "generateAnalyticsBundle"
    );
    expect(document.paths?.["/v1/analytics/bundles/{id}"]?.["get"]?.operationId).toBe(
      "getAnalyticsBundle"
    );
    expect(document.paths?.["/v1/analytics/journey-samples"]?.["get"]?.operationId).toBe(
      "listAnalyticsJourneySamples"
    );
    expect(document.paths?.["/v1/analytics/journey-samples/{id}"]?.["get"]?.operationId).toBe(
      "getAnalyticsJourneySample"
    );
    expect(document.paths?.["/v1/analytics/incidents/{id}/impact"]?.["get"]?.operationId).toBe(
      "getAnalyticsIncidentImpact"
    );
    expect(
      document.paths?.["/v1/projects/{id}/analytics/saved-funnels"]?.["post"]?.operationId
    ).toBe("createSavedAnalyticsFunnel");
    expect(
      document.paths?.["/v1/projects/{id}/analytics/saved-funnels/{funnelKey}"]?.["delete"]
        ?.operationId
    ).toBe("archiveSavedAnalyticsFunnel");
    expect(
      document.paths?.["/v1/analytics/opportunities"]?.["get"]?.parameters?.map(
        (parameter) => parameter.name
      )
    ).toEqual([
      "project_id",
      "status",
      "kind",
      "service",
      "environment",
      "severity",
      "bundle_status",
      "from",
      "to",
      "include_total",
      "include_total_count",
      "cursor",
      "limit"
    ]);
    expect(
      document.paths?.["/v1/analytics/bundles"]?.["get"]?.parameters?.map(
        (parameter) => parameter.name
      )
    ).toEqual([
      "project_id",
      "status",
      "kind",
      "service",
      "environment",
      "from",
      "to",
      "include_total",
      "include_total_count",
      "cursor",
      "limit"
    ]);
    expect(
      document.paths?.["/v1/analytics/summary"]?.["get"]?.parameters?.find(
        (parameter) => parameter.name === "route"
      )?.schema?.pattern
    ).toBe("^[^?#]+$");
    const availabilityCheckResponseSchema = (
      document as {
        components?: {
          schemas?: Record<
            string,
            { properties?: Record<string, { properties?: Record<string, unknown> }> }
          >;
        };
      }
    ).components?.schemas?.["AvailabilityCheckResponse"];
    expect(availabilityCheckResponseSchema?.properties?.["check"]?.properties).toHaveProperty(
      "linked_incident_status"
    );
    const analyticsBundleCreateSchema = (
      document as {
        components?: { schemas?: Record<string, { properties?: Record<string, unknown> }> };
      }
    ).components?.schemas?.["AnalyticsBundleCreate"];
    expect(analyticsBundleCreateSchema?.properties).toHaveProperty("opportunity_id");
    expect(
      (
        analyticsBundleCreateSchema?.properties?.["route"] as
          | { anyOf?: Array<{ pattern?: string }> }
          | undefined
      )?.anyOf?.[0]?.pattern
    ).toBe("^[^?#]+$");
  });
});
