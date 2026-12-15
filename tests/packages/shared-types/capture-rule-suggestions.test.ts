import { describe, expect, it } from "vitest";

import {
  buildCaptureRuleSuggestions,
  CaptureRuleSuggestionsResponseSchema
} from "../../../packages/shared-types/src/capture-rule-suggestions.ts";

function requestSuggestions(path: string, incidentId = "inc_request") {
  return buildCaptureRuleSuggestions({
    incident: {
      incident_id: incidentId,
      project_id: "project",
      fingerprint: "request-fingerprint",
      fingerprint_version: "v1",
      title: "Request failed",
      occurrence_count: 12,
      matched_fields: ["request_path"]
    },
    bundle: {
      signal: {
        signal_type: "request_failure",
        source_event_types: ["request_event"],
        fingerprint: "request-fingerprint"
      },
      context: { request: { path }, response: { status_code: 500 } }
    }
  });
}

describe("capture rule suggestions", () => {
  it("keeps a generated name at exactly the limit unchanged", () => {
    const label = "Sample 500 request events for ";
    const path = "/reports/".padEnd(120 - label.length, "a");
    const [suggestion] = requestSuggestions(path);
    expect(suggestion?.rule.name).toBe(label + path);
    expect(suggestion?.label).toBe(label + path);
  });

  it("still rejects unrelated schema errors even when the path is too long", () => {
    expect(() => requestSuggestions("/".padEnd(1025, "a"), "x".repeat(121))).toThrow(
      /created_from_incident_id/
    );
  });

  it.each([99, 220, 1024])("preserves the full matcher for a %i-character path", (length) => {
    const path = "/reports/".padEnd(length, "a");
    const suggestions = requestSuggestions(path + "?private=hidden#fragment");
    expect(suggestions[0]).toMatchObject({
      suggestion_id: "primary_request_status_sample",
      rule: { matcher: { request_url: { path_equals: path }, status_codes: [500] } }
    });
    expect(JSON.stringify(suggestions)).not.toContain("hidden");
    expect(CaptureRuleSuggestionsResponseSchema.parse({ suggestions }).suggestions).toEqual(
      suggestions
    );
  });

  it.each(["/data/", "/reports/"])("keeps Unicode intact when shortening %s", (prefix) => {
    const path = prefix + "🌍".repeat(110);
    const [suggestion] = requestSuggestions(path);
    expect(suggestion?.rule.matcher.request_url).toEqual({ path_equals: path });
    for (const text of [suggestion?.label, suggestion?.rule.name]) {
      expect(text).toContain("…");
      expect(() => encodeURIComponent(text ?? "")).not.toThrow();
    }
  });

  it("omits unrepresentable request sampling without silently shortening the path", () => {
    const suggestions = requestSuggestions("/reports/".padEnd(1025, "a"));
    expect(suggestions).toMatchObject([
      {
        suggestion_id: "exact_fingerprint_demote",
        requires_confirmation: true,
        rule: { matcher: { fingerprint: { value: "request-fingerprint" } } }
      }
    ]);
  });

  it("does not offer broader resource rules when the service cannot fit in a matcher", () => {
    const suggestions = buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc_resource",
        project_id: "project",
        fingerprint: "resource-fingerprint",
        fingerprint_version: "v1",
        title: "Resource error",
        occurrence_count: 1,
        matched_fields: []
      },
      bundle: {
        service: { name: "x".repeat(121) },
        signal: {
          signal_type: "frontend_exception",
          source_event_types: ["frontend_exception"],
          fingerprint: "resource-fingerprint"
        },
        context: {
          resource_failure: { host: "cdn.example.com", path: "/optional.js", type: "script" }
        }
      }
    });
    expect(suggestions).toEqual([]);
  });

  it("uses the incident fingerprint when only retained resource context remains", () => {
    const suggestions = buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc",
        project_id: "proj",
        fingerprint: "resource-fingerprint",
        fingerprint_version: "v3",
        title: "Resource failed",
        occurrence_count: 1,
        matched_fields: []
      },
      bundle: {
        signal: {
          signal_type: "frontend_exception",
          source_event_types: ["frontend_exception"],
          fingerprint: "resource-fingerprint"
        },
        context: {
          resource_failure: { host: "cdn.example.com", path: "/optional.js", type: "script" }
        }
      }
    });
    expect(suggestions.map((item) => item.suggestion_id)).toEqual([
      "exact_fingerprint_demote",
      "exact_fingerprint_drop"
    ]);
    expect(suggestions[0]?.rule.matcher).toEqual({
      event_types: ["frontend_exception"],
      fingerprint: { version: "v3", value: "resource-fingerprint" }
    });
  });
  it("offers reviewed fingerprint controls for an unrecognized resource with incomplete evidence", () => {
    const suggestions = buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc_123",
        project_id: "proj_123",
        fingerprint: "fp_browser_noise",
        fingerprint_version: "v1",
        title: "Browser resource load error",
        occurrence_count: 12,
        matched_fields: ["browser_event_kind", "resource_host"]
      },
      bundle: {
        signal: {
          signal_type: "frontend_exception",
          source_event_types: ["frontend_exception"],
          fingerprint: "fp_browser_noise"
        },
        context: {
          request: {
            path: "/checkout",
            headers: { host: "app.example.com" }
          },
          frontend: {
            exceptions: [
              {
                name: "ResourceLoadError",
                message: "Failed to load resource",
                route: "/checkout",
                browser_event: {
                  kind: "resource_error",
                  target: {
                    source_url: "https://analytics.example.com/tag.js?token=secret#frag"
                  }
                }
              }
            ]
          }
        }
      }
    });

    expect(suggestions.map((item) => item.suggestion_id)).toEqual([
      "exact_fingerprint_demote",
      "exact_fingerprint_drop"
    ]);
    expect(suggestions.every((item) => item.requires_confirmation)).toBe(true);
    expect(suggestions[0]?.rule.matcher).toEqual({
      event_types: ["frontend_exception"],
      fingerprint: { version: "v1", value: "fp_browser_noise" }
    });
    expect(JSON.stringify(suggestions)).not.toContain("secret");
  });

  it("does not suggest sampling application asset failures", () => {
    const suggestions = buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc_124",
        project_id: "proj_123",
        fingerprint: "fp_chunk_error",
        fingerprint_version: "v1",
        title: "Chunk load failure",
        occurrence_count: 3,
        matched_fields: ["browser_event_kind", "resource_path"]
      },
      bundle: {
        signal: {
          signal_type: "frontend_exception",
          source_event_types: ["frontend_exception"],
          fingerprint: "fp_chunk_error"
        },
        context: {
          request: {
            path: "/checkout",
            headers: { host: "app.example.com" }
          },
          frontend: {
            exceptions: [
              {
                name: "ResourceLoadError",
                message: "Failed to load resource",
                route: "/checkout",
                browser_event: {
                  kind: "resource_error",
                  target: {
                    source_url: "https://app.example.com/assets/chunk-9.js?token=secret"
                  }
                }
              }
            ]
          }
        }
      }
    });

    expect(suggestions.every((item) => item.rule.action !== "sample")).toBe(true);
    expect(suggestions.map((item) => item.suggestion_id)).toEqual([
      "exact_fingerprint_demote",
      "exact_fingerprint_drop"
    ]);
  });

  it("suggests request-event sampling for repeated narrow route failures", () => {
    const suggestions = buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc_125",
        project_id: "proj_123",
        fingerprint: "fp_request_404",
        fingerprint_version: "v1",
        title: "404 request failure",
        occurrence_count: 20,
        matched_fields: ["status_code", "request_path"]
      },
      bundle: {
        signal: {
          signal_type: "request_failure",
          source_event_types: ["request_event"],
          fingerprint: "fp_request_404"
        },
        context: {
          request: {
            path: "/v1/billing/checkout",
            headers: { host: "api.example.com" }
          },
          response: {
            status_code: 404
          }
        }
      }
    });

    expect(suggestions[0]).toMatchObject({
      suggestion_id: "primary_request_status_sample",
      confidence: "high",
      rule: {
        action: "sample",
        matcher: {
          event_types: ["request_event"],
          request_url: { path_equals: "/v1/billing/checkout" },
          status_codes: [404]
        }
      }
    });
  });

  function windowSuggestions(host?: string) {
    return buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc_126",
        project_id: "proj_123",
        fingerprint: "fp_window_error",
        fingerprint_version: "v1",
        title: "Window error",
        occurrence_count: 4,
        matched_fields: ["browser_event_kind", "normalized_message"]
      },
      bundle: {
        project: { environment: "production" },
        service: { name: "saycheese-frontend" },
        signal: {
          signal_type: "frontend_exception",
          source_event_types: ["frontend_exception"],
          fingerprint: "fp_window_error"
        },
        context: {
          frontend: {
            exceptions: [
              {
                name: "WindowError",
                message: "Window error",
                browser_event: {
                  kind: "window_error",
                  ...(host ? { file_name: `https://${host}/app.js` } : {}),
                  opaque: true
                }
              }
            ]
          }
        }
      }
    });
  }

  it("preserves the full window host even when both generated display fields overflow", () => {
    const host = ("a".repeat(50) + ".").repeat(4) + "example.com";
    const suggestion = windowSuggestions(host).find(
      (candidate) => candidate.suggestion_id === "primary_window_host_demote"
    );
    expect(suggestion).toMatchObject({
      suggestion_id: "primary_window_host_demote",
      rule: { matcher: { resource_url: { host } } }
    });
    expect(suggestion?.label).toContain("…");
    expect(suggestion?.rule.name).toContain("…");
  });

  it("suggests scoped demotion for generic opaque browser Window errors", () => {
    const suggestions = windowSuggestions();
    expect(suggestions[0]).toMatchObject({
      suggestion_id: "opaque_window_generic_demote",
      recommended_action: "demote",
      confidence: "medium",
      requires_confirmation: true,
      rule: {
        matcher: {
          event_types: ["frontend_exception"],
          runtime: ["browser"],
          services: ["saycheese-frontend"],
          environments: ["production"],
          browser_event_kind: "window_error",
          browser_event_opaque: true,
          message_equals: "Window error"
        }
      }
    });
  });

  it("suggests bot-scoped demotion for generic browser unhandled rejections", () => {
    const suggestions = buildCaptureRuleSuggestions({
      incident: {
        incident_id: "inc_127",
        project_id: "proj_123",
        fingerprint: "fp_googlebot_rejection",
        fingerprint_version: "v1",
        title: "Unhandled promise rejection",
        occurrence_count: 2,
        matched_fields: ["normalized_message"]
      },
      bundle: {
        project: { environment: "production" },
        service: { name: "saycheese-frontend" },
        signal: {
          signal_type: "frontend_exception",
          source_event_types: ["frontend_exception"],
          fingerprint: "fp_googlebot_rejection"
        },
        context: {
          device: {
            user_agent:
              "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/148.0.0.0 Mobile Safari/537.36 Googlebot/2.1"
          },
          frontend: {
            exceptions: [
              {
                name: "UnhandledRejection",
                message: "Unhandled promise rejection"
              }
            ]
          }
        }
      }
    });

    expect(suggestions[0]).toMatchObject({
      suggestion_id: "bot_unhandled_rejection_demote",
      recommended_action: "demote",
      requires_confirmation: true,
      rule: {
        matcher: {
          event_types: ["frontend_exception"],
          runtime: ["browser"],
          services: ["saycheese-frontend"],
          environments: ["production"],
          client_kind: "bot",
          bot_family: "Googlebot",
          message_equals: "Unhandled promise rejection"
        }
      }
    });
  });
});
