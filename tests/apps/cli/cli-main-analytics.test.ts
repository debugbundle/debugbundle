import { describe, expect, it, vi } from "vitest";

import {
  getAnalyticsDevicesWithAuthCommand,
  getAnalyticsSummaryWithAuthCommand
} from "../../../apps/cli/src/analytics-metrics-commands.js";
import { runCli } from "../../../apps/cli/src/main.js";
import { CLI_USAGE_LINES } from "../../../apps/cli/src/usage.js";

describe("cli main analytics routing", () => {
  it("lists the analytics filter-options command once in public help", () => {
    expect(
      CLI_USAGE_LINES.filter((line) => line.startsWith("  debugbundle analytics filter-options "))
    ).toHaveLength(1);
  });

  it("routes filter options as a bounded context read and rejects metric dimensions", async () => {
    const getAnalyticsFilterOptionsCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "choices" });
    const args = [
      "analytics",
      "filter-options",
      "--project",
      "00000000-0000-0000-0000-000000000001",
      "--last",
      "30d",
      "--service",
      "web",
      "--limit",
      "50",
      "--json"
    ];
    await expect(runCli(args, { getAnalyticsFilterOptionsCommand })).resolves.toEqual({
      exitCode: 0,
      output: "choices"
    });
    expect(getAnalyticsFilterOptionsCommand).toHaveBeenCalledWith(
      expect.objectContaining({ last: "30d", service: "web", limit: 50, json: true })
    );
    getAnalyticsFilterOptionsCommand.mockClear();
    expect(
      (await runCli([...args, "--browser", "Chrome"], { getAnalyticsFilterOptionsCommand }))
        .exitCode
    ).not.toBe(0);
    expect(getAnalyticsFilterOptionsCommand).not.toHaveBeenCalled();
  });

  it("routes analytics summary arguments into the summary command", async () => {
    const getAnalyticsSummaryCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: "analytics-summary"
    });

    const result = await runCli(
      [
        "analytics",
        "summary",
        "--project-id",
        "proj_123",
        "--from",
        "2026-03-01T00:00:00.000Z",
        "--to",
        "2026-03-08T00:00:00.000Z",
        "--granularity",
        "day",
        "--service",
        "web",
        "--environment",
        "production",
        "--route",
        "/checkout",
        "--device-type",
        "mobile",
        "--browser",
        "Chrome",
        "--os",
        "iOS",
        "--language",
        "en",
        "--country",
        "US",
        "--auth-state",
        "authenticated",
        "--referrer",
        "example.com",
        "--utm-source",
        "google",
        "--utm-medium",
        "cpc",
        "--utm-campaign",
        "summer",
        "--custom-dimensions-json",
        '{"account_tier":"team"}',
        "--limit",
        "5",
        "--auth-file",
        "/tmp/auth.json",
        "--json"
      ],
      { getAnalyticsSummaryCommand }
    );

    expect(getAnalyticsSummaryCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-08T00:00:00.000Z",
      granularity: "day",
      service: "web",
      environment: "production",
      route: "/checkout",
      deviceType: "mobile",
      browser: "Chrome",
      os: "iOS",
      language: "en",
      country: "US",
      authState: "authenticated",
      referrer: "example.com",
      utmSource: "google",
      utmMedium: "cpc",
      utmCampaign: "summer",
      customDimensions: { account_tier: "team" },
      limit: 5,
      authFilePath: "/tmp/auth.json",
      json: true
    });
    expect(result).toEqual({ exitCode: 0, output: "analytics-summary" });
  });

  it("routes detailed analytics metric commands", async () => {
    const getAnalyticsRoutesCommand = vi.fn().mockResolvedValue({ exitCode: 0, output: "routes" });
    const getAnalyticsJourneysCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "journeys" });
    const getAnalyticsDevicesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "devices" });
    const getAnalyticsReferrersCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "referrers" });
    const getAnalyticsActionsCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "actions" });
    const listAnalyticsFunnelsCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "funnels" });
    const getAnalyticsFunnelCommand = vi.fn().mockResolvedValue({ exitCode: 0, output: "funnel" });
    const getAnalyticsIncidentImpactCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "impact" });
    const listAnalyticsOpportunitiesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "opportunities" });
    const getAnalyticsOpportunityCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "opportunity" });
    const listAnalyticsBundlesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "bundle-list" });
    const createAnalyticsBundleCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "bundle-create" });
    const getAnalyticsBundleCommand = vi.fn().mockResolvedValue({ exitCode: 0, output: "bundle" });
    const listAnalyticsJourneySamplesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "sample-list" });
    const getAnalyticsJourneySampleCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "sample" });

    await expect(
      runCli(["analytics", "routes", "--project", "proj_123"], { getAnalyticsRoutesCommand })
    ).resolves.toEqual({
      exitCode: 0,
      output: "routes"
    });
    await expect(
      runCli(["analytics", "journeys", "--project", "proj_123"], { getAnalyticsJourneysCommand })
    ).resolves.toEqual({
      exitCode: 0,
      output: "journeys"
    });
    await expect(
      runCli(["analytics", "devices", "--project", "proj_123"], { getAnalyticsDevicesCommand })
    ).resolves.toEqual({
      exitCode: 0,
      output: "devices"
    });
    await expect(
      runCli(["analytics", "referrers", "--project", "proj_123"], { getAnalyticsReferrersCommand })
    ).resolves.toEqual({
      exitCode: 0,
      output: "referrers"
    });
    await expect(
      runCli(["analytics", "actions", "--project", "proj_123"], { getAnalyticsActionsCommand })
    ).resolves.toEqual({
      exitCode: 0,
      output: "actions"
    });
    await expect(
      runCli(["analytics", "funnels", "--project", "proj_123"], { listAnalyticsFunnelsCommand })
    ).resolves.toEqual({
      exitCode: 0,
      output: "funnels"
    });
    await expect(
      runCli(["analytics", "funnel", "checkout", "--project", "proj_123"], {
        getAnalyticsFunnelCommand
      })
    ).resolves.toEqual({
      exitCode: 0,
      output: "funnel"
    });
    await expect(
      runCli(
        [
          "analytics",
          "incident-impact",
          "incident_123",
          "--project",
          "proj_123",
          "--environment",
          "production"
        ],
        { getAnalyticsIncidentImpactCommand }
      )
    ).resolves.toEqual({
      exitCode: 0,
      output: "impact"
    });
    await expect(
      runCli(
        [
          "analytics",
          "opportunities",
          "--project",
          "proj_123",
          "--status",
          "all",
          "--kind",
          "funnel_dropoff",
          "--cursor",
          "cursor-1",
          "--limit",
          "5"
        ],
        { listAnalyticsOpportunitiesCommand }
      )
    ).resolves.toEqual({
      exitCode: 0,
      output: "opportunities"
    });
    await expect(
      runCli(["analytics", "opportunity", "get", "opp_123", "--project", "proj_123"], {
        getAnalyticsOpportunityCommand
      })
    ).resolves.toEqual({
      exitCode: 0,
      output: "opportunity"
    });
    await expect(
      runCli(
        [
          "analytics",
          "bundle",
          "list",
          "--project",
          "proj_123",
          "--status",
          "completed",
          "--kind",
          "usage_summary",
          "--cursor",
          "cursor-1",
          "--limit",
          "5",
          "--json"
        ],
        { listAnalyticsBundlesCommand }
      )
    ).resolves.toEqual({
      exitCode: 0,
      output: "bundle-list"
    });
    await expect(
      runCli(
        [
          "analytics",
          "bundle",
          "create",
          "--project",
          "proj_123",
          "--opportunity-id",
          "00000000-0000-4000-8000-000000000101",
          "--kind",
          "funnel_dropoff",
          "--funnel",
          "checkout",
          "--last",
          "7d",
          "--filters-json",
          '{"auth_state":"logged_in"}',
          "--json"
        ],
        { createAnalyticsBundleCommand }
      )
    ).resolves.toEqual({
      exitCode: 0,
      output: "bundle-create"
    });
    await expect(
      runCli(["analytics", "bundle", "get", "gen_123", "--project", "proj_123", "--json"], {
        getAnalyticsBundleCommand
      })
    ).resolves.toEqual({
      exitCode: 0,
      output: "bundle"
    });
    await expect(
      runCli(
        [
          "analytics",
          "journey-samples",
          "list",
          "--project",
          "proj_123",
          "--service",
          "web",
          "--environment",
          "production",
          "--tag",
          "checkout",
          "--cursor",
          "cursor-1",
          "--limit",
          "5",
          "--json"
        ],
        { listAnalyticsJourneySamplesCommand }
      )
    ).resolves.toEqual({
      exitCode: 0,
      output: "sample-list"
    });
    await expect(
      runCli(
        ["analytics", "journey-samples", "get", "sample_123", "--project", "proj_123", "--json"],
        { getAnalyticsJourneySampleCommand }
      )
    ).resolves.toEqual({
      exitCode: 0,
      output: "sample"
    });

    expect(getAnalyticsRoutesCommand).toHaveBeenCalledWith({ projectId: "proj_123" });
    expect(getAnalyticsJourneysCommand).toHaveBeenCalledWith({ projectId: "proj_123" });
    expect(getAnalyticsDevicesCommand).toHaveBeenCalledWith({ projectId: "proj_123" });
    expect(getAnalyticsReferrersCommand).toHaveBeenCalledWith({ projectId: "proj_123" });
    expect(getAnalyticsActionsCommand).toHaveBeenCalledWith({ projectId: "proj_123" });
    expect(listAnalyticsFunnelsCommand).toHaveBeenCalledWith({ projectId: "proj_123" });
    expect(getAnalyticsFunnelCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      funnelKey: "checkout"
    });
    expect(getAnalyticsIncidentImpactCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      incidentId: "incident_123",
      environment: "production"
    });
    expect(listAnalyticsOpportunitiesCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      status: "all",
      kind: "funnel_dropoff",
      cursor: "cursor-1",
      limit: 5
    });
    expect(getAnalyticsOpportunityCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      opportunityId: "opp_123"
    });
    expect(listAnalyticsBundlesCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      status: "completed",
      kind: "usage_summary",
      cursor: "cursor-1",
      limit: 5,
      json: true
    });
    expect(createAnalyticsBundleCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      opportunityId: "00000000-0000-4000-8000-000000000101",
      analysisKind: "funnel_dropoff",
      from: undefined,
      to: undefined,
      last: "7d",
      funnel: "checkout",
      route: undefined,
      incidentId: undefined,
      deployId: undefined,
      filters: { auth_state: "logged_in" },
      json: true
    });
    expect(getAnalyticsBundleCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      bundleGenerationId: "gen_123",
      json: true
    });
    expect(listAnalyticsJourneySamplesCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      service: "web",
      environment: "production",
      tag: "checkout",
      cursor: "cursor-1",
      limit: 5,
      json: true
    });
    expect(getAnalyticsJourneySampleCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      sampleId: "sample_123",
      json: true
    });
  });

  it("routes analytics settings get arguments into the get command", async () => {
    const getAnalyticsSettingsCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: "analytics-settings-get"
    });

    const result = await runCli(
      [
        "analytics",
        "settings",
        "get",
        "--project",
        "proj_123",
        "--auth-file",
        "/tmp/auth.json",
        "--json"
      ],
      { getAnalyticsSettingsCommand }
    );

    expect(getAnalyticsSettingsCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      authFilePath: "/tmp/auth.json",
      json: true
    });
    expect(result).toEqual({ exitCode: 0, output: "analytics-settings-get" });
  });

  it("routes analytics settings set arguments into the set command", async () => {
    const setAnalyticsSettingsCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: "analytics-settings-set"
    });

    const result = await runCli(
      [
        "analytics",
        "settings",
        "set",
        "--project",
        "proj_123",
        "--enabled",
        "true",
        "--privacy-mode",
        "standard",
        "--journey-sample-rate",
        "0.25",
        "--hourly-retention-days",
        "30",
        "--max-custom-dimensions",
        "2",
        "--approved-custom-dimensions-json",
        '["account_tier","plan"]',
        "--auth-file",
        "/tmp/auth.json",
        "--json"
      ],
      { setAnalyticsSettingsCommand }
    );

    expect(setAnalyticsSettingsCommand).toHaveBeenCalledWith({
      projectId: "proj_123",
      update: {
        enabled: true,
        privacy_mode: "standard",
        journey_sample_rate: 0.25,
        hourly_retention_days: 30,
        max_custom_dimensions: 2,
        approved_custom_dimensions: ["account_tier", "plan"]
      },
      authFilePath: "/tmp/auth.json",
      json: true
    });
    expect(result).toEqual({ exitCode: 0, output: "analytics-settings-set" });
  });

  it("validates required analytics settings options and update values", async () => {
    const missingProject = await runCli(["analytics", "settings", "get"]);
    const missingUpdate = await runCli(["analytics", "settings", "set", "--project", "proj_123"]);
    const invalidPrivacy = await runCli([
      "analytics",
      "settings",
      "set",
      "--project",
      "proj_123",
      "--privacy-mode",
      "wide-open"
    ]);
    const invalidSample = await runCli([
      "analytics",
      "settings",
      "set",
      "--project",
      "proj_123",
      "--journey-sample-rate",
      "2"
    ]);

    expect(missingProject.exitCode).toBe(4);
    expect(missingProject.output).toContain("Missing required option --project.");
    expect(missingUpdate.exitCode).toBe(4);
    expect(missingUpdate.output).toContain(
      "At least one analytics settings field must be provided."
    );
    expect(invalidPrivacy.exitCode).toBe(4);
    expect(invalidPrivacy.output).toContain("Invalid value for --privacy-mode.");
    expect(invalidSample.exitCode).toBe(4);
    expect(invalidSample.output).toContain("Invalid value for --journey-sample-rate.");
  });

  it("rejects unknown analytics settings options", async () => {
    const result = await runCli([
      "analytics",
      "settings",
      "get",
      "--project",
      "proj_123",
      "--unknown",
      "value"
    ]);

    expect(result.exitCode).toBe(4);
    expect(result.output).toContain("Unknown option --unknown.");
  });

  it("requires explicit all-projects scope for organization analytics inventories", async () => {
    const listAnalyticsOpportunitiesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "opportunities" });
    const listAnalyticsBundlesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "bundles" });

    await expect(
      runCli(
        [
          "analytics",
          "opportunities",
          "--all-projects",
          "--service",
          "web",
          "--environment",
          "production",
          "--severity",
          "high",
          "--bundle-status",
          "completed",
          "--from",
          "2026-03-01T00:00:00.000Z",
          "--to",
          "2026-03-08T00:00:00.000Z"
        ],
        { listAnalyticsOpportunitiesCommand }
      )
    ).resolves.toEqual({ exitCode: 0, output: "opportunities" });
    await expect(
      runCli(
        [
          "analytics",
          "bundle",
          "list",
          "--all-projects",
          "--service",
          "web",
          "--environment",
          "production",
          "--from",
          "2026-03-01T00:00:00.000Z",
          "--to",
          "2026-03-08T00:00:00.000Z"
        ],
        { listAnalyticsBundlesCommand }
      )
    ).resolves.toEqual({ exitCode: 0, output: "bundles" });
    await expect(
      runCli(["analytics", "opportunities"], { listAnalyticsOpportunitiesCommand })
    ).resolves.toMatchObject({
      exitCode: 4,
      output: expect.stringContaining("Missing required option --project or --all-projects.")
    });
    await expect(
      runCli(["analytics", "bundle", "list", "--project", "proj_123", "--all-projects"], {
        listAnalyticsBundlesCommand
      })
    ).resolves.toMatchObject({
      exitCode: 4,
      output: expect.stringContaining("Use either --project or --all-projects.")
    });

    expect(listAnalyticsOpportunitiesCommand).toHaveBeenCalledWith({
      projectId: undefined,
      service: "web",
      environment: "production",
      severity: "high",
      bundleStatus: "completed",
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-08T00:00:00.000Z"
    });
    expect(listAnalyticsBundlesCommand).toHaveBeenCalledWith({
      projectId: undefined,
      service: "web",
      environment: "production",
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-08T00:00:00.000Z"
    });
  });

  it("parses boolean --include-series, --include-countries, --include-engagement, and --breakdown-by", async () => {
    const getAnalyticsSummaryCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "summary" });
    const getAnalyticsDevicesCommand = vi
      .fn()
      .mockResolvedValue({ exitCode: 0, output: "devices" });

    await expect(
      runCli(
        [
          "analytics",
          "summary",
          "--project",
          "proj_123",
          "--include-series",
          "--include-countries",
          "--include-engagement",
          "--breakdown-by",
          "country",
          "--json"
        ],
        { getAnalyticsSummaryCommand }
      )
    ).resolves.toEqual({ exitCode: 0, output: "summary" });

    expect(getAnalyticsSummaryCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "proj_123",
        includeSeries: true,
        includeCountries: true,
        includeEngagement: true,
        breakdownBy: "country",
        json: true
      })
    );

    await expect(
      runCli(
        ["analytics", "summary", "--project", "proj_123", "--include-series", "true", "--json"],
        { getAnalyticsSummaryCommand }
      )
    ).resolves.toEqual({ exitCode: 0, output: "summary" });
    expect(getAnalyticsSummaryCommand).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeSeries: true })
    );

    await expect(
      runCli(["analytics", "devices", "--project", "proj_123", "--include-countries"], {
        getAnalyticsDevicesCommand
      })
    ).resolves.toEqual({ exitCode: 0, output: "devices" });
    expect(getAnalyticsDevicesCommand).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "proj_123", includeCountries: true })
    );

    await expect(
      runCli(["analytics", "summary", "--project", "proj_123", "--breakdown-by", "bad-dimension"], {
        getAnalyticsSummaryCommand
      })
    ).resolves.toMatchObject({ exitCode: 4 });
  });

  it("forwards opt-in summary and device flags through authenticated CLI commands and formats engagement output", async () => {
    const readAuthState = vi.fn().mockResolvedValue({
      bearer_token: "dbundle_mem_saved",
      base_url: "https://selfhost.debugbundle.test"
    });
    const createHttpClient = vi.fn().mockReturnValue({ request: vi.fn() });
    const getUsageSummary = vi.fn().mockResolvedValue({
      summary: {
        project_id: "00000000-0000-0000-0000-000000000001",
        from: "2026-03-01T00:00:00.000Z",
        to: "2026-03-08T00:00:00.000Z",
        granularity: "day",
        service: "Site",
        environment: "production",
        sessions: 100,
        pageviews: 340,
        active_visitors: 80,
        new_visitors: 60,
        returning_visitors: 20,
        exits: 80,
        conversions: 12,
        bounces: 20,
        bounce_rate: 0.25,
        avg_session_duration_ms: 84_000,
        pages_per_session: 3.4,
        converting_sessions: 10,
        conversion_rate: 0.1
      },
      breakdowns: {
        device_types: [],
        browsers: [],
        os: [],
        languages: [],
        countries: [{ value: "GB", sessions: 60, pageviews: 210 }],
        referrers: [],
        auth_states: []
      }
    });
    const getDeviceBreakdown = vi.fn().mockResolvedValue({
      window: {
        project_id: "00000000-0000-0000-0000-000000000001",
        from: "2026-03-01T00:00:00.000Z",
        to: "2026-03-08T00:00:00.000Z",
        granularity: "day",
        service: null,
        environment: null
      },
      device_types: [],
      browsers: [],
      os: [],
      languages: [],
      countries: [{ value: "GB", sessions: 60, pageviews: 210 }]
    });
    const createApi = vi.fn().mockReturnValue({ getUsageSummary, getDeviceBreakdown });

    const summary = await getAnalyticsSummaryWithAuthCommand(
      {
        projectId: "00000000-0000-0000-0000-000000000001",
        includeSeries: true,
        includeCountries: true,
        includeEngagement: true,
        breakdownBy: "country"
      },
      { readAuthState, createHttpClient, createApi }
    );
    expect(summary.exitCode).toBe(0);
    expect(getUsageSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        includeSeries: true,
        includeCountries: true,
        includeEngagement: true,
        breakdownBy: "country"
      })
    );
    expect(summary.output).toContain("pages_per_session: 3.4");
    expect(summary.output).toContain("bounce_rate: 25.0%");
    expect(summary.output).toContain("conversion_rate: 10.0%");
    expect(summary.output).toContain("top_countries: GB (60 sessions, 210 pageviews)");

    const devices = await getAnalyticsDevicesWithAuthCommand(
      {
        projectId: "00000000-0000-0000-0000-000000000001",
        includeCountries: true
      },
      { readAuthState, createHttpClient, createApi }
    );
    expect(devices.exitCode).toBe(0);
    expect(getDeviceBreakdown).toHaveBeenCalledWith(
      expect.objectContaining({ includeCountries: true })
    );
    expect(devices.output).toContain("countries: GB (60 sessions, 210 pageviews)");
  });
});
