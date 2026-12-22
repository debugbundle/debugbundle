import { afterEach, expect, it, vi } from "vitest";
import { configureSmartReports } from "../../../packages/smart-reports/src/report-runtime-config.js";
const key = "AQ.SyntheticReportRuntimeKey1234567890";
const standardKey = "AIzaSySyntheticReportRuntimeKey1234567890";
afterEach(() => vi.unstubAllEnvs());
it("keeps the report lane and provider disabled by default", () => {
  expect(configureSmartReports({})).toMatchObject({
    enabled: false,
    profile: null,
    model: null,
    monthly_budget_nano_usd: 1000000000
  });
});
it.each([
  {},
  { SMART_REPORT_AI_API_KEY: "invalid" },
  { SMART_REPORT_AI_API_KEY: "sk-legacy-openai-key-rejected" },
  { SMART_REPORT_AI_API_KEY: key, SMART_REPORT_AI_MONTHLY_BUDGET_NANO_USD: "NaN" },
  { SMART_REPORT_AI_API_KEY: key, SMART_REPORT_AI_MONTHLY_BUDGET_NANO_USD: "1000000001" },
  { SMART_REPORT_AI_API_KEY: key, SMART_REPORT_AI_MONTHLY_BUDGET_NANO_USD: "0" }
])(
  "keeps optional misconfigured AI factual without breaking reporting configuration: %j",
  (options) => {
    vi.stubEnv("SELFHOST_MODE", "false");
    expect(
      configureSmartReports({
        SMART_REPORTS_ENABLED: "true",
        SMART_REPORT_AI_ENABLED: "true",
        ...options
      })
    ).toMatchObject({ enabled: true, profile: null, model: null });
  }
);
it.each([key, standardKey])(
  "uses the active Gemini Helium profile and never serialises the key in configuration (%s)",
  (apiKey) => {
    vi.stubEnv("SELFHOST_MODE", "false");
    const config = configureSmartReports({
      SMART_REPORTS_ENABLED: "true",
      SMART_REPORT_AI_ENABLED: "true",
      SMART_REPORT_AI_API_KEY: apiKey
    });
    expect(config.profile).toMatchObject({
      model: "gemini-helium",
      max_input_tokens: 9000,
      max_output_tokens: 1500,
      max_paid_attempts: 1,
      regional_processing: false
    });
    expect(config.model).not.toBeNull();
    expect(JSON.stringify(config)).not.toContain(apiKey);
  }
);
it("allows an explicitly configured self-hosted operator budget without changing the hosted ceiling", () => {
  vi.stubEnv("SELFHOST_MODE", "true");
  expect(
    configureSmartReports({
      SMART_REPORTS_ENABLED: "true",
      SMART_REPORT_AI_ENABLED: "true",
      SMART_REPORT_AI_API_KEY: key,
      SMART_REPORT_AI_MONTHLY_BUDGET_NANO_USD: "2000000000"
    })
  ).toMatchObject({ monthly_budget_nano_usd: 2000000000, profile: { model: "gemini-helium" } });
});
