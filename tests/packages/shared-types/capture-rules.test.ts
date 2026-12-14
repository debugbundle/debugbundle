import { describe, expect, it } from "vitest";
import { browserResourceEvent } from "../../helpers/browser-resource-fixtures.js";

import {
  CaptureRuleActionSchema,
  CaptureRuleCreateSchema,
  CaptureRuleMatcherSchema,
  CaptureRuleSchema,
  CaptureRuleUpdateSchema,
  CaptureRulesFileSchema,
  applyCaptureRuleEventClass,
  buildCaptureRuleEvaluationContext,
  classifyCaptureRuleClientFromUserAgent,
  captureRuleRequiresServerEvaluation,
  evaluateCaptureRules,
  getCaptureRuleSpecificityScore,
  isCaptureRuleActive,
  type CaptureRule
} from "../../../packages/shared-types/src/capture-rules.ts";

const baseRule: CaptureRule = {
  id: "00000000-0000-4000-8000-000000000101",
  project_id: "00000000-0000-4000-8000-000000000001",
  name: "Demote analytics resource noise",
  description: null,
  enabled: true,
  action: "demote",
  matcher: {
    event_types: ["frontend_exception"],
    browser_event_kind: "resource_error",
    resource_url: {
      host: "analytics.example.com"
    }
  },
  sample_rate: null,
  sample_event_class: null,
  created_by_user_id: null,
  created_from_incident_id: null,
  created_from_event_id: null,
  expires_at: null,
  hit_count: 0,
  last_matched_at: null,
  created_at: "2026-05-26T10:00:00.000Z",
  updated_at: "2026-05-26T10:00:00.000Z"
};

describe("capture rule schemas", () => {
  it("accepts valid rule actions", () => {
    expect(CaptureRuleActionSchema.safeParse("demote").success).toBe(true);
    expect(CaptureRuleActionSchema.safeParse("sample").success).toBe(true);
    expect(CaptureRuleActionSchema.safeParse("drop").success).toBe(true);
    expect(CaptureRuleActionSchema.safeParse("threshold").success).toBe(true);
    expect(CaptureRuleActionSchema.safeParse("allow").success).toBe(true);
  });

  it("rejects invalid rule actions", () => {
    expect(CaptureRuleActionSchema.safeParse("ignore").success).toBe(false);
  });

  it("normalizes structured host matchers", () => {
    const parsed = CaptureRuleMatcherSchema.parse({
      event_types: ["frontend_exception"],
      browser_event_kind: "resource_error",
      resource_url: {
        host: "ANALYTICS.EXAMPLE.COM",
        path_prefix: "/bundle.js"
      }
    });

    expect(parsed.resource_url).toEqual({
      host: "analytics.example.com",
      path_prefix: "/bundle.js"
    });
  });

  it("normalizes bot and opaque browser matchers", () => {
    const parsed = CaptureRuleMatcherSchema.parse({
      event_types: ["frontend_exception"],
      browser_event_kind: "window_error",
      browser_event_opaque: true,
      client_kind: "bot",
      bot_family: " Googlebot ",
      message_equals: "Window error"
    });

    expect(parsed).toEqual({
      event_types: ["frontend_exception"],
      browser_event_kind: "window_error",
      browser_event_opaque: true,
      client_kind: "bot",
      bot_family: "Googlebot",
      message_equals: "Window error"
    });
  });

  it("normalizes browser page, target, and link-attribute matchers", () => {
    const parsed = CaptureRuleMatcherSchema.parse({
      event_types: ["frontend_exception"],
      browser_event_kind: "resource_error",
      browser_page_visibility_state: "hidden",
      browser_page_ready_state: "interactive",
      browser_target_tag_name: " LINK ",
      browser_target_attributes: { rel: " MODULEPRELOAD ", as: " SCRIPT " },
      resource_url: { host: "APP.EXAMPLE.COM", path_prefix: "/assets/" }
    });

    expect(parsed).toMatchObject({
      browser_page_visibility_state: "hidden",
      browser_page_ready_state: "interactive",
      browser_target_tag_name: "link",
      browser_target_attributes: { rel: "modulepreload", as: "script" }
    });
  });

  it("rejects empty browser target-attribute matchers", () => {
    expect(
      CaptureRuleMatcherSchema.safeParse({
        browser_event_kind: "resource_error",
        browser_target_attributes: {},
        resource_url: { path_prefix: "/assets/" }
      }).success
    ).toBe(false);
  });

  it("classifies capture rule clients from user agents", () => {
    expect(classifyCaptureRuleClientFromUserAgent(null)).toEqual({ client_kind: "unknown" });
    expect(classifyCaptureRuleClientFromUserAgent("Mozilla/5.0 Googlebot/2.1")).toEqual({
      client_kind: "bot",
      bot_family: "Googlebot"
    });
    expect(classifyCaptureRuleClientFromUserAgent("ExampleCrawler/1.0")).toEqual({
      client_kind: "bot",
      bot_family: "OtherBot"
    });
    expect(
      classifyCaptureRuleClientFromUserAgent("Mozilla/5.0 Chrome/148.0.0.0 Safari/537.36")
    ).toEqual({
      client_kind: "human"
    });
  });

  it("rejects matchers that only constrain event type", () => {
    expect(
      CaptureRuleMatcherSchema.safeParse({
        event_types: ["frontend_exception"]
      }).success
    ).toBe(false);
  });

  it("rejects browser resource rules with no narrowing beyond browser_event_kind", () => {
    const parse = (matcher: Record<string, unknown>) =>
      CaptureRuleMatcherSchema.safeParse({
        browser_event_kind: "resource_error",
        event_types: ["frontend_exception"],
        ...matcher
      }).success;
    expect(parse({})).toBe(false);
    expect(parse({ first_party: false })).toBe(true);
    expect(parse({ client_kind: "bot" })).toBe(true);
  });

  it("accepts valid persisted rules", () => {
    expect(CaptureRuleSchema.safeParse(baseRule).success).toBe(true);
  });

  it("accepts prefixed project and user identifiers", () => {
    const parsed = CaptureRuleSchema.parse({
      ...baseRule,
      project_id: "proj_123",
      created_by_user_id: "usr_owner"
    });

    expect(parsed.project_id).toBe("proj_123");
    expect(parsed.created_by_user_id).toBe("usr_owner");
  });

  it("requires sample fields for sample rules", () => {
    expect(
      CaptureRuleSchema.safeParse({
        ...baseRule,
        id: "00000000-0000-4000-8000-000000000102",
        action: "sample"
      }).success
    ).toBe(false);

    const parsed = CaptureRuleSchema.parse({
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000103",
      action: "sample",
      sample_rate: 0.25,
      sample_event_class: "context"
    });

    expect(parsed.sample_rate).toBe(0.25);
    expect(parsed.sample_event_class).toBe("context");
  });

  it("defaults sample create event class to preserve", () => {
    const parsed = CaptureRuleCreateSchema.parse({
      name: "Sample noisy requests",
      action: "sample",
      matcher: {
        event_types: ["request_event"],
        request_url: { path_prefix: "/api/search" }
      },
      sample_rate: 0.25
    });

    expect(parsed.sample_event_class).toBe("preserve");
  });

  it("rejects sample-only fields on non-sample actions", () => {
    expect(
      CaptureRuleSchema.safeParse({
        ...baseRule,
        sample_rate: 0.5
      }).success
    ).toBe(false);
  });

  it("accepts partial rule updates when at least one field is present", () => {
    expect(
      CaptureRuleUpdateSchema.safeParse({
        enabled: false
      }).success
    ).toBe(true);
  });

  it("requires sample update fields to be paired with action sample", () => {
    expect(
      CaptureRuleUpdateSchema.safeParse({
        sample_rate: 0.25
      }).success
    ).toBe(false);

    expect(
      CaptureRuleUpdateSchema.safeParse({
        action: "sample",
        sample_rate: 0.25,
        sample_event_class: "preserve"
      }).success
    ).toBe(true);
  });

  it("allows non-sample action updates without sample fields", () => {
    expect(
      CaptureRuleUpdateSchema.safeParse({
        action: "drop"
      }).success
    ).toBe(true);
  });

  it("rejects empty rule updates", () => {
    expect(CaptureRuleUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("validates local capture-rules files", () => {
    expect(
      CaptureRulesFileSchema.parse({
        version: 1,
        rules: [baseRule]
      })
    ).toEqual({
      version: 1,
      rules: [baseRule]
    });
  });
});

describe("capture rule activity", () => {
  it("treats disabled rules as inactive", () => {
    expect(
      isCaptureRuleActive(
        {
          ...baseRule,
          enabled: false
        },
        "2026-05-26T10:00:00.000Z"
      )
    ).toBe(false);
  });

  it("treats expired rules as inactive", () => {
    expect(
      isCaptureRuleActive(
        {
          ...baseRule,
          expires_at: "2026-05-25T10:00:00.000Z"
        },
        "2026-05-26T10:00:00.000Z"
      )
    ).toBe(false);
  });
});

describe("capture rule matching", () => {
  it("matches server-verified aliases of the same service while keeping unrelated names separate", () => {
    const rule = { ...baseRule, matcher: { services: ["web"] } };
    const context = {
      project_id: baseRule.project_id,
      event_id: "00000000-0000-4000-8000-000000000209",
      event_type: "frontend_exception" as const,
      runtime: "browser" as const,
      service: "Site",
      service_aliases: ["web", "Site"]
    };
    expect(evaluateCaptureRules([rule], context, "2026-05-26T10:00:00.000Z")?.rule_id).toBe(
      baseRule.id
    );
    expect(
      evaluateCaptureRules(
        [rule],
        { ...context, service_aliases: ["api", "Site"] },
        "2026-05-26T10:00:00.000Z"
      )
    ).toBeNull();
  });
  it("prefers the most specific matching rule", () => {
    const broaderRule: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000104",
      name: "Broader analytics noise",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "resource_error",
        resource_url: {
          host_suffix: "example.com"
        }
      }
    };

    const result = evaluateCaptureRules(
      [broaderRule, baseRule],
      {
        project_id: baseRule.project_id,
        event_id: "00000000-0000-4000-8000-000000000201",
        event_type: "frontend_exception",
        runtime: "browser",
        service: "web",
        environment: "production",
        first_party: false,
        browser_event_kind: "resource_error",
        client_kind: "unknown",
        resource_url: {
          host: "analytics.example.com",
          path: "/bundle.js"
        }
      },
      "2026-05-26T10:00:00.000Z"
    );

    expect(result?.rule_id).toBe(baseRule.id);
    expect(result?.outcome).toBe("demote");
    expect(getCaptureRuleSpecificityScore(baseRule)).toBeGreaterThan(
      getCaptureRuleSpecificityScore(broaderRule)
    );
  });

  it("returns sampled_out deterministically for sample rules", () => {
    const sampleRule: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000105",
      action: "sample",
      sample_rate: 0,
      sample_event_class: "preserve"
    };

    const result = evaluateCaptureRules(
      [sampleRule],
      {
        project_id: baseRule.project_id,
        event_id: "00000000-0000-4000-8000-000000000202",
        event_type: "frontend_exception",
        runtime: "browser",
        service: "web",
        environment: "production",
        first_party: false,
        browser_event_kind: "resource_error",
        client_kind: "unknown",
        resource_url: {
          host: "analytics.example.com",
          path: "/bundle.js"
        }
      },
      "2026-05-26T10:00:00.000Z"
    );

    expect(result).toEqual({
      rule_id: sampleRule.id,
      action: "sample",
      outcome: "sampled_out",
      sample_rate: 0,
      sample_event_class: "preserve"
    });
  });

  it.each([false, true])(
    "supports exact fingerprint matching with a prior-version alias: %s",
    (legacyAlias) => {
      const fingerprintRule: CaptureRule = {
        ...baseRule,
        id: "00000000-0000-4000-8000-000000000106",
        matcher: {
          event_types: ["frontend_exception"],
          fingerprint: {
            version: "v1",
            value: "fp_browser_noise"
          }
        }
      };

      const result = evaluateCaptureRules(
        [fingerprintRule],
        {
          project_id: baseRule.project_id,
          event_id: "00000000-0000-4000-8000-000000000203",
          event_type: "frontend_exception",
          runtime: "browser",
          client_kind: "unknown",
          fingerprint: {
            version: legacyAlias ? "v2" : "v1",
            value: legacyAlias ? "new_fingerprint" : "fp_browser_noise"
          },
          fingerprint_aliases: legacyAlias ? [{ version: "v1", value: "fp_browser_noise" }] : []
        },
        "2026-05-26T10:00:00.000Z"
      );

      expect(result?.rule_id).toBe(fingerprintRule.id);
      expect(result?.outcome).toBe("demote");
    }
  );

  it("builds evaluation context from frontend resource exceptions", () => {
    const context = buildCaptureRuleEvaluationContext({
      project_id: baseRule.project_id,
      event: {
        event_id: "00000000-0000-4000-8000-000000000204",
        event_type: "frontend_exception",
        service: {
          name: "web",
          environment: "production",
          runtime: "browser"
        },
        payload: {
          name: "ResourceLoadError",
          message: "Failed to load resource",
          browser_event: {
            kind: "resource_error",
            page: {
              url: "https://app.example.com/checkout",
              ready_state: "interactive",
              visibility_state: "hidden"
            },
            file_name: "https://analytics.example.com/tag.js?v=1",
            target: {
              tag_name: "LINK",
              source_url: "https://analytics.example.com/tag.js?v=1",
              attributes: { rel: "modulepreload", as: "script", integrity_present: true }
            }
          }
        }
      }
    });

    expect(context).toEqual({
      project_id: baseRule.project_id,
      event_id: "00000000-0000-4000-8000-000000000204",
      event_type: "frontend_exception",
      service: "web",
      environment: "production",
      runtime: "browser",
      first_party: false,
      error_name: "ResourceLoadError",
      message: "Failed to load resource",
      browser_event_kind: "resource_error",
      browser_page_visibility_state: "hidden",
      browser_page_ready_state: "interactive",
      browser_target_tag_name: "link",
      browser_target_attributes: {
        rel: "modulepreload",
        as: "script",
        integrity_present: true
      },
      client_kind: "unknown",
      resource_url: {
        host: "analytics.example.com",
        path: "/tag.js"
      }
    });
  });

  it("matches browser lifecycle fields only when every requested value is present", () => {
    const interruptionRule: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000108",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "resource_error",
        browser_event_opaque: true,
        browser_page_visibility_state: "hidden",
        browser_page_ready_state: "interactive",
        browser_target_tag_name: "link",
        browser_target_attributes: { rel: "modulepreload", as: "script" },
        resource_url: { host: "app.example.com", path_prefix: "/assets/" }
      }
    };
    const matchingContext = {
      project_id: baseRule.project_id,
      event_id: "00000000-0000-4000-8000-000000000208",
      event_type: "frontend_exception" as const,
      runtime: "browser" as const,
      browser_event_kind: "resource_error" as const,
      browser_event_opaque: true,
      browser_page_visibility_state: "hidden" as const,
      browser_page_ready_state: "interactive" as const,
      browser_target_tag_name: "link",
      browser_target_attributes: { rel: "modulepreload", as: "script" },
      resource_url: { host: "app.example.com", path: "/assets/app-123.js" }
    };

    expect(
      evaluateCaptureRules([interruptionRule], matchingContext, "2026-05-26T10:00:00.000Z")?.rule_id
    ).toBe(interruptionRule.id);
    expect(
      evaluateCaptureRules(
        [interruptionRule],
        { ...matchingContext, browser_page_visibility_state: "visible" },
        "2026-05-26T10:00:00.000Z"
      )
    ).toBeNull();
    expect(
      evaluateCaptureRules(
        [interruptionRule],
        { ...matchingContext, browser_target_attributes: undefined },
        "2026-05-26T10:00:00.000Z"
      )
    ).toBeNull();
    expect(captureRuleRequiresServerEvaluation(interruptionRule)).toBe(true);
    expect(captureRuleRequiresServerEvaluation(baseRule)).toBe(false);
  });

  it("builds evaluation context for prefixed project identifiers", () => {
    const context = buildCaptureRuleEvaluationContext({
      project_id: "proj_123",
      event: {
        event_id: "00000000-0000-4000-8000-000000000205",
        event_type: "frontend_exception",
        service: {
          name: "web",
          environment: "production",
          runtime: "browser"
        },
        payload: {
          name: "ResourceLoadError",
          message: "Failed to load resource",
          browser_event: {
            kind: "resource_error",
            target: {
              source_url: "https://analytics.example.com/tag.js"
            }
          }
        }
      }
    });

    expect(context.project_id).toBe("proj_123");
    expect(context.resource_url).toEqual({
      host: "analytics.example.com",
      path: "/tag.js"
    });
  });

  it("matches opaque browser window errors with bot context", () => {
    const opaqueBotRule: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000107",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "window_error",
        browser_event_opaque: true,
        client_kind: "bot",
        bot_family: "Googlebot",
        message_equals: "Window error"
      }
    };

    const context = buildCaptureRuleEvaluationContext({
      project_id: baseRule.project_id,
      event: {
        event_id: "00000000-0000-4000-8000-000000000206",
        event_type: "frontend_exception",
        service: {
          name: "web",
          environment: "production",
          runtime: "browser"
        },
        payload: {
          name: "WindowError",
          message: "Window error",
          device: {
            user_agent:
              "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/148.0.0.0 Mobile Safari/537.36 Googlebot/2.1"
          },
          browser_event: {
            kind: "window_error",
            opaque: true
          }
        }
      }
    });

    expect(context).toEqual(
      expect.objectContaining({
        browser_event_kind: "window_error",
        browser_event_opaque: true,
        client_kind: "bot",
        bot_family: "Googlebot"
      })
    );
    expect(
      evaluateCaptureRules([opaqueBotRule], context, "2026-05-26T10:00:00.000Z")?.rule_id
    ).toBe(opaqueBotRule.id);
  });

  it("demotes event class when a demotion rule matched", () => {
    expect(
      applyCaptureRuleEventClass({
        event_class: "incident_signal",
        capture_rule: {
          rule_id: baseRule.id,
          action: "demote",
          outcome: "demote",
          sample_rate: null,
          sample_event_class: null
        }
      })
    ).toBe("context_signal");
  });
  it("keeps admitted context samples out of incident grouping", () => {
    expect(
      applyCaptureRuleEventClass({
        event_class: "incident_signal",
        capture_rule: {
          rule_id: baseRule.id,
          action: "sample",
          outcome: "sampled_in",
          sample_rate: 0.5,
          sample_event_class: "context"
        }
      })
    ).toBe("context_signal");
  });
});

it("rejects blank browser predicates instead of silently broadening a compound rule", () => {
  for (const predicate of [
    { browser_target_tag_name: " " },
    { browser_target_attributes: { rel: " ", as: "script" } }
  ]) {
    expect(CaptureRuleMatcherSchema.safeParse({ services: ["web"], ...predicate }).success).toBe(
      false
    );
  }
});

it("keeps valid existing events ingestible when captured DOM strings exceed matcher limits", () => {
  const event = browserResourceEvent({
    url: "https://app.example.com/assets/app.js",
    tag: "x".repeat(121),
    attributes: {
      rel: "r".repeat(121),
      as: "a".repeat(121),
      type: "t".repeat(256),
      media: "m".repeat(501),
      cross_origin: "c".repeat(121),
      defer: false
    }
  });
  const context = buildCaptureRuleEvaluationContext({ project_id: baseRule.project_id, event });
  expect(context.browser_target_tag_name).toBeUndefined();
  expect(context.browser_target_attributes).toEqual({ defer: false });
  expect(
    evaluateCaptureRules(
      [{ ...baseRule, matcher: { browser_target_attributes: { rel: "r".repeat(120) } } }],
      context,
      "2026-05-26T10:00:00.000Z"
    )
  ).toBeNull();
});

describe("threshold, allow, and multi-URL capture rules", () => {
  it("validates threshold create/update constraints and rejects invalid combinations", () => {
    const created = CaptureRuleCreateSchema.parse({
      name: "Threshold transient asset failures",
      action: "threshold",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "resource_error",
        resource_url: { host: "app.example.com", path_prefix: "/assets/" }
      },
      threshold_count: 10,
      threshold_window_seconds: 3600,
      threshold_group_by: "resource"
    });
    expect(created.threshold_count).toBe(10);
    expect(created.threshold_window_seconds).toBe(3600);
    expect(created.threshold_group_by).toBe("resource");
    expect(created.sample_rate).toBeNull();

    // Threshold requires all three parameters within bounds.
    expect(
      CaptureRuleCreateSchema.safeParse({
        name: "Missing count",
        action: "threshold",
        matcher: {
          event_types: ["frontend_exception"],
          browser_event_kind: "resource_error",
          resource_url: { host: "app.example.com", path_prefix: "/assets/" }
        },
        threshold_window_seconds: 3600,
        threshold_group_by: "resource"
      }).success
    ).toBe(false);
    expect(
      CaptureRuleCreateSchema.safeParse({
        name: "Count below min",
        action: "threshold",
        matcher: {
          event_types: ["frontend_exception"],
          browser_event_kind: "resource_error",
          resource_url: { host: "app.example.com", path_prefix: "/assets/" }
        },
        threshold_count: 1,
        threshold_window_seconds: 3600,
        threshold_group_by: "resource"
      }).success
    ).toBe(false);
    expect(
      CaptureRuleCreateSchema.safeParse({
        name: "Resource grouping on non-resource matcher",
        action: "threshold",
        matcher: {
          event_types: ["frontend_exception"],
          error_name: "PageAssetLoadError"
        },
        threshold_count: 5,
        threshold_window_seconds: 600,
        threshold_group_by: "resource"
      }).success
    ).toBe(false);
    expect(
      CaptureRuleCreateSchema.safeParse({
        name: "Fingerprint grouping on app exception",
        action: "threshold",
        matcher: {
          event_types: ["frontend_exception"],
          error_name: "ChunkLoadError"
        },
        threshold_count: 5,
        threshold_window_seconds: 600,
        threshold_group_by: "fingerprint"
      }).success
    ).toBe(true);
    expect(
      CaptureRuleCreateSchema.safeParse({
        name: "Non-threshold rule with threshold fields",
        action: "allow",
        matcher: {
          event_types: ["frontend_exception"],
          browser_event_kind: "resource_error",
          resource_url: { host: "app.example.com", path_prefix: "/assets/checkout-" }
        },
        threshold_count: 5
      }).success
    ).toBe(false);
    expect(
      CaptureRuleUpdateSchema.safeParse({
        threshold_count: 5
      }).success
    ).toBe(false);
    expect(
      CaptureRuleUpdateSchema.safeParse({
        action: "threshold",
        threshold_count: 5,
        threshold_window_seconds: 300,
        threshold_group_by: "fingerprint"
      }).success
    ).toBe(true);
  });

  it("normalizes bounded resource_urls lists and rejects combining with resource_url", () => {
    const parsed = CaptureRuleMatcherSchema.parse({
      event_types: ["frontend_exception"],
      browser_event_kind: "resource_error",
      resource_urls: [
        { host: "CDN-A.EXAMPLE.COM", path_equals: "widget.js" },
        { host: "cdn-a.example.com", path_equals: "/widget.js" },
        { host: "cdn-b.example.com", path_equals: "/fallback/widget.js" }
      ]
    });
    expect(parsed.resource_urls).toEqual([
      { host: "cdn-a.example.com", path_equals: "/widget.js" },
      { host: "cdn-b.example.com", path_equals: "/fallback/widget.js" }
    ]);

    expect(
      CaptureRuleMatcherSchema.safeParse({
        browser_event_kind: "resource_error",
        resource_url: { host: "cdn-a.example.com", path_equals: "/widget.js" },
        resource_urls: [{ host: "cdn-b.example.com", path_equals: "/widget.js" }]
      }).success
    ).toBe(false);

    expect(
      CaptureRuleMatcherSchema.safeParse({
        browser_event_kind: "resource_error",
        resource_urls: Array.from({ length: 11 }, (_, idx) => ({
          host: `cdn-${idx}.example.com`,
          path_equals: "/widget.js"
        }))
      }).success
    ).toBe(false);
  });

  it("evaluates resource_urls, longer path_prefix allow carve-outs, and server-only guards", () => {
    const assetsThreshold: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000301",
      action: "threshold",
      threshold_count: 10,
      threshold_window_seconds: 3600,
      threshold_group_by: "resource",
      updated_at: "2026-06-01T12:00:00.000Z",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "resource_error",
        resource_url: { host: "app.example.com", path_prefix: "/assets/" }
      }
    };
    const checkoutAllow: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000302",
      action: "allow",
      updated_at: "2026-05-01T12:00:00.000Z",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "resource_error",
        resource_url: { host: "app.example.com", path_prefix: "/assets/checkout-" }
      }
    };
    const multiUrlDemote: CaptureRule = {
      ...baseRule,
      id: "00000000-0000-4000-8000-000000000303",
      action: "demote",
      matcher: {
        event_types: ["frontend_exception"],
        browser_event_kind: "resource_error",
        resource_urls: [
          { host: "cdn-primary.example.com", path_equals: "/chat.js" },
          { host: "cdn-fallback.example.com", path_equals: "/chat-v2.js" }
        ]
      }
    };

    expect(captureRuleRequiresServerEvaluation(assetsThreshold)).toBe(true);
    expect(captureRuleRequiresServerEvaluation(checkoutAllow)).toBe(true);
    expect(captureRuleRequiresServerEvaluation(multiUrlDemote)).toBe(true);
    expect(getCaptureRuleSpecificityScore(checkoutAllow)).toBeGreaterThan(
      getCaptureRuleSpecificityScore(assetsThreshold)
    );

    const checkoutResult = evaluateCaptureRules(
      [assetsThreshold, checkoutAllow],
      {
        project_id: baseRule.project_id,
        event_id: "00000000-0000-4000-8000-000000000401",
        event_type: "frontend_exception",
        runtime: "browser",
        browser_event_kind: "resource_error",
        client_kind: "human",
        resource_url: { host: "app.example.com", path: "/assets/checkout-abc123.js" }
      },
      "2026-06-02T00:00:00.000Z"
    );
    expect(checkoutResult).toEqual({
      rule_id: checkoutAllow.id,
      action: "allow",
      outcome: "allow",
      sample_rate: null,
      sample_event_class: null
    });
    expect(
      applyCaptureRuleEventClass({
        event_class: "incident_signal",
        capture_rule: checkoutResult
      })
    ).toBe("incident_signal");

    const regularAssetResult = evaluateCaptureRules(
      [assetsThreshold, checkoutAllow],
      {
        project_id: baseRule.project_id,
        event_id: "00000000-0000-4000-8000-000000000402",
        event_type: "frontend_exception",
        runtime: "browser",
        browser_event_kind: "resource_error",
        client_kind: "human",
        resource_url: { host: "app.example.com", path: "/assets/App-abc123.css" }
      },
      "2026-06-02T00:00:00.000Z"
    );
    expect(regularAssetResult).toEqual({
      rule_id: assetsThreshold.id,
      action: "threshold",
      outcome: "threshold",
      sample_rate: null,
      sample_event_class: null,
      threshold_count: 10,
      threshold_window_seconds: 3600,
      threshold_group_by: "resource",
      rule_updated_at: "2026-06-01T12:00:00.000Z"
    });
    expect(
      applyCaptureRuleEventClass({
        event_class: "incident_signal",
        capture_rule: regularAssetResult
      })
    ).toBe("incident_signal");

    const fallbackMatch = evaluateCaptureRules(
      [multiUrlDemote],
      {
        project_id: baseRule.project_id,
        event_id: "00000000-0000-4000-8000-000000000403",
        event_type: "frontend_exception",
        runtime: "browser",
        browser_event_kind: "resource_error",
        client_kind: "human",
        resource_url: { host: "cdn-fallback.example.com", path: "/chat-v2.js" }
      },
      "2026-06-02T00:00:00.000Z"
    );
    expect(fallbackMatch?.rule_id).toBe(multiUrlDemote.id);

    const unlistedMatch = evaluateCaptureRules(
      [multiUrlDemote],
      {
        project_id: baseRule.project_id,
        event_id: "00000000-0000-4000-8000-000000000404",
        event_type: "frontend_exception",
        runtime: "browser",
        browser_event_kind: "resource_error",
        client_kind: "human",
        resource_url: { host: "cdn-fallback.example.com", path: "/other.js" }
      },
      "2026-06-02T00:00:00.000Z"
    );
    expect(unlistedMatch).toBeNull();
  });

  it("supports all maintained SDK runtimes and keeps newer runtime matchers server-evaluated", () => {
    const cases = [
      [".net", "dotnet"],
      ["rust", "rust"],
      ["android", "android"],
      ["ios", "swift"],
      ["react_native", "react-native"],
      ["jvm", "java"]
    ] as const;
    for (const [raw, expected] of cases) {
      const parsed = CaptureRuleCreateSchema.parse({
        name: `Match ${expected}`,
        action: "demote",
        matcher: { runtime: [expected] }
      });
      const ctx = buildCaptureRuleEvaluationContext({
        project_id: baseRule.project_id,
        event: {
          event_id: "00000000-0000-4000-8000-000000000499",
          event_type: "backend_exception",
          service: { name: "svc", environment: "production", runtime: raw },
          payload: { name: "Error", message: "boom" }
        }
      });
      expect(ctx.runtime).toBe(expected);
      expect(captureRuleRequiresServerEvaluation(parsed)).toBe(expected !== "java");
    }
  });
});
