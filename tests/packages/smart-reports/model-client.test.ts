import { describe, expect, it, vi } from "vitest";
import cases from "../../../evals/smart-reports/cases.json" with { type: "json" };
import { createReportModelClient } from "../../../packages/smart-reports/src/model-client.js";
import {
  GEMINI_PREFLIGHT_INPUT_OVERHEAD_TOKENS,
  isStandardGeminiServiceTier,
  matchesGeminiModelVersion
} from "../../../packages/smart-reports/src/model-transport.js";
import { configureSmartReports } from "../../../packages/smart-reports/src/report-runtime-config.js";
import { ReportDocumentSchema } from "../../../packages/smart-reports/src/report-document.js";
import { projectOpenAiReportDocument } from "../../../packages/mcp-core/src/openai-report-contract.js";
import { reportDocumentFixture } from "../../helpers/report-document.js";

const apiKey = "AQ.SyntheticGeminiEvaluationKey123456";
const narrative = {
  version: 1,
  overview: { text: "The observed period was quiet.", evidence_refs: ["p01_coverage"] },
  highlights: [],
  priorities: [],
  limitations: []
};
const usageMetadata = {
  promptTokenCount: 1000,
  candidatesTokenCount: 400,
  thoughtsTokenCount: 100,
  cachedContentTokenCount: 0,
  totalTokenCount: 1500,
  serviceTier: "standard"
};
const expectedUsage = {
  input_tokens: 1000,
  output_tokens: 500,
  total_tokens: 1500,
  input_tokens_details: {
    cached_tokens: 0,
    cache_write_tokens: 0,
    cache_write_tokens_details: { ttl_30m_tokens: 0, ttl_12h_tokens: 0 }
  },
  output_tokens_details: { reasoning_tokens: 100 }
};
function response(value: unknown) {
  return new Response(JSON.stringify(value), { status: 200 });
}
function completed(overrides: Record<string, unknown> = {}) {
  return {
    responseId: "lxkpa6P8IdDt7M8P4-XK2QI",
    modelVersion: "gemini-helium",
    usageMetadata,
    candidates: [
      {
        finishReason: "STOP",
        content: {
          role: "model",
          parts: [{ text: JSON.stringify(narrative) }]
        }
      }
    ],
    ...overrides
  };
}
describe("budgeted report model client", () => {
  it("keeps restricted identity metadata out of both requests and rejects an identity-bearing response once", async () => {
    const facts = structuredClone(cases.cases[0]!.facts);
    facts.privacy_mode = "restricted";
    facts.projects[0]!.notes = ["HiddenAcme has partial coverage."];
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ totalTokens: 1000 }))
      .mockResolvedValueOnce(
        response(
          completed({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  role: "model",
                  parts: [
                    {
                      text: JSON.stringify({
                        ...narrative,
                        overview: {
                          ...narrative.overview,
                          text: "HiddenAcme observations need review."
                        },
                        limitations: [
                          {
                            text: "Restricted evidence limits interpretation.",
                            evidence_refs: ["p01_coverage"]
                          }
                        ]
                      })
                    }
                  ]
                }
              }
            ]
          })
        )
      );
    const attempt = await createReportModelClient({
      apiKey,
      fetch: request
    }).prepare({ model: "gemini-helium", facts, identities: ["HiddenAcme"] });
    expect(await attempt.run(async () => {})).toMatchObject({
      state: "rejected",
      reason: "report_unsafe_prose",
      usage: expectedUsage,
      provider_response_id: "resp_gemini_lxkpa6P8IdDt7M8P4-XK2QI"
    });
    for (const [, init] of request.mock.calls) expect(init?.body).not.toContain("HiddenAcme");
    expect(request).toHaveBeenCalledTimes(2);
    await expect(attempt.run(async () => {})).rejects.toThrow("report_attempt_already_used");
  });
  it("preflights the full prompt/schema via countTokens then requires durable admission before a single Gemini generateContent request", async () => {
    const order: string[] = [],
      request = vi.fn<typeof fetch>().mockImplementation(async (url) => {
        if (typeof url !== "string") throw new Error("expected_fixed_url");
        order.push(url.endsWith(":countTokens") ? "count" : "send");
        return url.endsWith(":countTokens")
          ? response({ totalTokens: 1000 })
          : response(completed({ modelVersion: "gemini-4-helium" }));
      });
    const client = createReportModelClient({ apiKey, fetch: request });
    const prepared = await client.prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
    const result = await prepared.run(async () => {
      order.push("reserve");
    });
    expect(order).toEqual(["count", "reserve", "send"]);
    expect(result).toMatchObject({
      state: "succeeded",
      provider_response_id: "resp_gemini_lxkpa6P8IdDt7M8P4-XK2QI",
      cost_nano_usd: 1000 * 1500 + 500 * 7500
    });
    expect(request.mock.calls[0]?.[0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:countTokens"
    );
    expect(request.mock.calls[1]?.[0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent"
    );
    expect(request.mock.calls[1]?.[1]?.headers).toMatchObject({ "x-goog-api-key": apiKey });
    const encoded = request.mock.calls[1]?.[1]?.body;
    if (typeof encoded !== "string") throw new Error("expected_json_body");
    const body = JSON.parse(encoded);
    expect(body.generationConfig).toMatchObject({
      maxOutputTokens: 1500,
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: "application/json"
    });
    expect(body.generationConfig.responseJsonSchema).toHaveProperty("properties");
    expect(JSON.stringify(body.generationConfig.responseJsonSchema)).not.toContain('"pattern"');
    expect(JSON.stringify(body.generationConfig.responseJsonSchema)).not.toContain('"maxItems"');
    expect(body).not.toHaveProperty("tools");
    expect(JSON.stringify(body)).not.toContain(apiKey);
  });
  it("refuses a candidate input limit including preflight schema overhead without silently dropping source facts", async () => {
    const boundary = 9000 - GEMINI_PREFLIGHT_INPUT_OVERHEAD_TOKENS;
    const overLimit = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ totalTokens: boundary + 1 }));
    await expect(
      createReportModelClient({ apiKey, fetch: overLimit }).prepare({
        model: "gemini-helium",
        facts: cases.cases[1]!.facts
      })
    ).rejects.toThrow("report_input_limit_exceeded");
    expect(overLimit).toHaveBeenCalledTimes(1);

    const atBoundary = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ totalTokens: boundary }));
    const prepared = await createReportModelClient({ apiKey, fetch: atBoundary }).prepare({
      model: "gemini-helium",
      facts: cases.cases[0]!.facts
    });
    expect(prepared.input_tokens).toBe(boundary);
    expect(atBoundary).toHaveBeenCalledTimes(1);
  });
  it("accepts Helium revision snapshots and case-insensitive standard tier while rejecting other models or tiers", () => {
    for (const valid of [
      "gemini-helium",
      "gemini-4-helium",
      "gemini-helium-001",
      "gemini-helium-202612",
      "gemini-4-helium-001",
      "gemini-helium-12-2026"
    ]) {
      expect(matchesGeminiModelVersion("gemini-helium", valid), valid).toBe(true);
    }
    for (const invalid of [
      "gemini-helium-pro",
      "gemini-helium-ultra",
      "gemini-4-carbon",
      "gemini-4-neon",
      "gemini-4-hydrogen",
      "gpt-6.1-terra"
    ]) {
      expect(matchesGeminiModelVersion("gemini-helium", invalid), invalid).toBe(false);
    }
    expect(isStandardGeminiServiceTier(undefined)).toBe(true);
    expect(isStandardGeminiServiceTier("standard")).toBe(true);
    expect(isStandardGeminiServiceTier("STANDARD")).toBe(true);
    expect(isStandardGeminiServiceTier("priority")).toBe(false);
    expect(isStandardGeminiServiceTier("PRIORITY")).toBe(false);
  });
  it("refuses legacy non-Gemini model selection and stale OpenAI API keys", async () => {
    expect(() => createReportModelClient({ apiKey: "sk-synthetic-evaluation" })).toThrow(
      "report_invalid_api_key"
    );
    const request = vi.fn<typeof fetch>();
    const client = createReportModelClient({ apiKey, fetch: request });
    await expect(
      client.prepare({ model: "gpt-6.1-terra", facts: cases.cases[0]!.facts })
    ).rejects.toThrow("report_model_profile_not_selected");
    expect(request).not.toHaveBeenCalled();
  });
  it("does not call the model when durable admission or current authorisation refuses", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(response({ totalTokens: 1000 }));
    const client = createReportModelClient({ apiKey, fetch: request });
    const prepared = await client.prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
    await expect(
      prepared.run(async () => {
        throw new Error("report_budget_unavailable");
      })
    ).rejects.toThrow("report_budget_unavailable");
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("retains only the safe preflight HTTP status and never a provider error body", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("sensitive provider error", { status: 401 }));
    const client = createReportModelClient({ apiKey, fetch: request });
    await expect(
      client.prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts })
    ).rejects.toThrow("report_preflight_http_401");
  });
  it("settles known paid usage even when output is truncated, without retrying", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ totalTokens: 1000 }))
      .mockResolvedValueOnce(
        response(
          completed({
            candidates: [{ finishReason: "MAX_TOKENS", content: { role: "model", parts: [] } }]
          })
        )
      );
    const prepared = await createReportModelClient({
      apiKey,
      fetch: request
    }).prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
    expect(await prepared.run(async () => {})).toMatchObject({
      state: "rejected",
      reason: "report_output_incomplete",
      usage: expectedUsage
    });
    expect(request).toHaveBeenCalledTimes(2);
  });
  it.each([
    "Contact private@example.test for the evidence.",
    "The captured password=orchid needs review.",
    "The captured Bearer abcdefgh needs review."
  ])("rejects prose that the private report reader would withhold: %s", async (text) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ totalTokens: 1000 }))
      .mockResolvedValueOnce(
        response(
          completed({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  role: "model",
                  parts: [
                    {
                      text: JSON.stringify({
                        ...narrative,
                        overview: { ...narrative.overview, text }
                      })
                    }
                  ]
                }
              }
            ]
          })
        )
      );
    const prepared = await createReportModelClient({
      apiKey,
      fetch: request
    }).prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
    const outcome = await prepared.run(async () => {});
    expect(outcome).toMatchObject({
      state: "rejected",
      reason: "report_unsafe_prose",
      usage: expectedUsage
    });
    expect(outcome).not.toHaveProperty("narrative");
    expect(JSON.stringify(outcome)).not.toContain(text);
    await expect(prepared.run(async () => {})).rejects.toThrow("report_attempt_already_used");
    expect(request).toHaveBeenCalledTimes(2);
  });
  it.each([
    [
      completed({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              role: "model",
              parts: [
                {
                  text: JSON.stringify({
                    ...narrative,
                    highlights: [
                      {
                        kind: "outstanding",
                        text: "The linked observation describes active work.",
                        evidence_refs: ["p01_coverage"]
                      }
                    ]
                  })
                }
              ]
            }
          }
        ]
      }),
      "report_claim_not_supported"
    ],
    [
      completed({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] }),
      "report_model_refused"
    ],
    [
      completed({
        candidates: [{ finishReason: "SAFETY", content: { role: "model", parts: [] } }]
      }),
      "report_model_refused"
    ],
    [
      completed({
        candidates: [
          {
            finishReason: "STOP",
            content: { role: "model", parts: [{ text: "not JSON: private text" }] }
          }
        ]
      }),
      "report_invalid_json"
    ],
    [
      completed({
        candidates: [
          {
            finishReason: "STOP",
            content: { role: "model", parts: [{ text: "{}" }] }
          }
        ]
      }),
      "report_invalid_narrative"
    ],
    [
      completed({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              role: "model",
              parts: [
                {
                  text: JSON.stringify({
                    ...narrative,
                    overview: { text: "Untrusted fact.", evidence_refs: ["unknown"] }
                  })
                }
              ]
            }
          }
        ]
      }),
      "report_unknown_reference"
    ]
  ])(
    "classifies unusable paid output without retaining its text or retrying",
    async (payload, reason) => {
      const request = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response({ totalTokens: 1000 }))
        .mockResolvedValueOnce(response(payload));
      const prepared = await createReportModelClient({
        apiKey,
        fetch: request
      }).prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
      const result = await prepared.run(async () => {});
      expect(result).toMatchObject({ state: "rejected", reason, usage: expectedUsage });
      expect(JSON.stringify(result)).not.toContain("private");
      await expect(prepared.run(async () => {})).rejects.toThrow("report_attempt_already_used");
      expect(request).toHaveBeenCalledTimes(2);
    }
  );
  it("retains an uncertain reservation for missing usage, unexpected billing tier, transport failures and unexpected tools", async () => {
    for (const [result, expectedState] of [
      [completed({ usageMetadata: null }), "uncertain"],
      [completed({ usageMetadata: { ...usageMetadata, serviceTier: "PRIORITY" } }), "uncertain"],
      [completed({ modelVersion: "gemini-helium-pro" }), "uncertain"],
      [completed({ modelVersion: "gemini-4-carbon" }), "uncertain"],
      [
        completed({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                role: "model",
                parts: [{ functionCall: { name: "unexpected", args: {} } }]
              }
            }
          ]
        }),
        "rejected"
      ]
    ] as const) {
      const request = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response({ totalTokens: 1000 }))
        .mockResolvedValueOnce(response(result));
      const prepared = await createReportModelClient({
        apiKey,
        fetch: request
      }).prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
      const outcome = await prepared.run(async () => {});
      expect(outcome.state).toBe(expectedState);
      expect(request).toHaveBeenCalledTimes(2);
    }
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ totalTokens: 1000 }))
      .mockRejectedValueOnce(new Error("secret provider error"));
    const prepared = await createReportModelClient({
      apiKey,
      fetch: request
    }).prepare({ model: "gemini-helium", facts: cases.cases[0]!.facts });
    const outcome = await prepared.run(async () => {});
    expect(outcome.state).toBe("uncertain");
    expect(JSON.stringify(outcome)).not.toContain("secret");
  });
  it("handles real Gemini Helium response envelopes end-to-end through runtime config and document projection", async () => {
    const config = configureSmartReports({
      SMART_REPORTS_ENABLED: "true",
      SMART_REPORT_AI_ENABLED: "true",
      SMART_REPORT_AI_API_KEY: apiKey
    });
    expect(config.profile?.model).toBe("gemini-helium");
    expect(config.model).not.toBeNull();
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({
          totalTokens: 1444,
          promptTokensDetails: [{ modality: "TEXT", tokenCount: 1444 }]
        })
      )
      .mockResolvedValueOnce(
        response({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify(narrative),
                    thoughtSignature: "EqcBCqQBAVjVB3tIPrkbBwvn82wkSCDVrhqsla"
                  }
                ],
                role: "model"
              },
              finishReason: "STOP",
              index: 0
            }
          ],
          usageMetadata: {
            promptTokenCount: 2155,
            candidatesTokenCount: 279,
            cachedContentTokenCount: 155,
            totalTokenCount: 2434,
            promptTokensDetails: [{ modality: "TEXT", tokenCount: 2155 }],
            candidatesTokensDetails: [{ modality: "TEXT", tokenCount: 279 }],
            serviceTier: "standard"
          },
          modelVersion: "gemini-helium",
          responseId: "-Rgpa4uoEpLc7M8P6eiGwQs"
        })
      );
    const prepared = await createReportModelClient({ apiKey, fetch: request }).prepare({
      model: config.profile!.model,
      facts: cases.cases[0]!.facts
    });
    const outcome = await prepared.run(async () => {});
    expect(outcome).toMatchObject({
      state: "succeeded",
      provider_response_id: "resp_gemini_-Rgpa4uoEpLc7M8P6eiGwQs",
      cost_nano_usd: 2000 * 1500 + 155 * 75 + 279 * 7500,
      narrative
    });
    const base = reportDocumentFixture();
    const document = ReportDocumentSchema.parse({
      ...base,
      narrative: outcome.state === "succeeded" ? outcome.narrative : null,
      analysis: {
        status: "available",
        reason: null,
        model: config.profile!.model,
        request_sha256: prepared.request_hash
      }
    });
    expect(projectOpenAiReportDocument(document).analysis).toEqual({
      status: "available",
      reason: null,
      model: "gemini-helium"
    });
  });
});
