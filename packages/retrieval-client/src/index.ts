import { MutationOutcomeUnconfirmedError } from "./mutation-outcome.js";
export { MutationOutcomeUnconfirmedError, formatMutationOutcomeError } from "./mutation-outcome.js";
import { z } from "zod";
import {
  ProjectColorTagSchema,
  EvidenceInterpretationSchema,
  type ProjectColorTag
} from "../../shared-types/src/index.js";

const ProjectColorTagResponseSchema = z
  .unknown()
  .optional()
  .transform((value, context): ProjectColorTag | null => {
    if (value === undefined || value === null) {
      return null;
    }

    const parsed = ProjectColorTagSchema.safeParse(value);
    if (!parsed.success) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid project color tag"
      });
      return z.NEVER;
    }

    return parsed.data;
  });

export const IncidentReasonSchema = z.object({
  kind: z.enum(["backend_exception", "frontend_exception", "request_failure", "error_log"]),
  description: z.string(),
  event_type: z.enum(["backend_exception", "frontend_exception", "request_event", "log_event"]),
  event_class: z.literal("incident_signal"),
  matched_policy: z.string()
});

export const IncidentSchema = z.object({
  incident_id: z.string(),
  project_id: z.string(),
  project_name: z.string(),
  project_color_tag: ProjectColorTagResponseSchema,
  service_id: z.string().nullable(),
  service_name: z.string().nullable(),
  latest_deployment_id: z.string().nullable(),
  environment: z.string(),
  fingerprint: z.string(),
  fingerprint_version: z.string(),
  title: z.string(),
  severity: z.string(),
  status: z.string(),
  first_seen_at: z.string(),
  last_seen_at: z.string(),
  occurrence_count: z.number().int(),
  spike_detected_at: z.string().nullable(),
  resolved_at: z.string().nullable().optional(),
  regressed_at: z.string().nullable(),
  matched_fields: z.array(z.string()),
  incident_reason: IncidentReasonSchema.optional()
});

export const ImprovementSchema = z.object({
  improvement_id: z.string(),
  project_id: z.string(),
  project_name: z.string(),
  project_color_tag: ProjectColorTagResponseSchema,
  project_slug: z.string(),
  service_id: z.string().nullable(),
  service_name: z.string(),
  service_runtime: z.string().nullable(),
  service_framework: z.string().nullable(),
  environment: z.string(),
  kind: z.enum([
    "warning_hotspot",
    "slow_request",
    "request_failure_pattern",
    "recurring_incident",
    "post_deploy_regression"
  ]),
  status: z.enum(["open", "resolved", "snoozed"]),
  severity: z.enum(["low", "medium", "high", "critical"]),
  confidence: z.number(),
  fingerprint: z.string(),
  title: z.string(),
  summary: z.string(),
  occurrence_count: z.number().int(),
  evidence: z.record(z.string(), z.unknown()),
  related_incident_ids: z.array(z.string()),
  first_detected_at: z.string(),
  last_detected_at: z.string(),
  resolved_at: z.string().nullable(),
  snoozed_until: z.string().nullable(),
  bundle_generation_number: z.number().int(),
  bundle_created_at: z.string().nullable(),
  bundle_updated_at: z.string().nullable(),
  bundle_failure_reason: z.string().nullable()
});

type ParsedIncidentRecord = z.infer<typeof IncidentSchema>;
export type IncidentRecord = Omit<ParsedIncidentRecord, "project_color_tag"> & {
  project_color_tag: ProjectColorTag | null;
};

type ParsedImprovementRecord = z.infer<typeof ImprovementSchema>;
export type ImprovementRecord = Omit<ParsedImprovementRecord, "project_color_tag"> & {
  project_color_tag: ProjectColorTag | null;
};

export const ServiceSchema = z.object({
  service_id: z.string(),
  project_id: z.string(),
  name: z.string(),
  runtime: z.string().nullable(),
  framework: z.string().nullable(),
  environment: z.string()
});

export const LogSchema = z.object({
  event_id: z.string(),
  event_type: z.string(),
  occurred_at: z.string(),
  is_sampled: z.boolean(),
  level: z.string().nullable()
});

export const IncidentsResponseSchema = z.object({
  incidents: z.array(IncidentSchema),
  next_cursor: z.string().nullable().optional(),
  total_pages: z.number().int().positive().optional(),
  total_count: z.number().int().nonnegative().optional()
});

export const IncidentResponseSchema = z.object({
  incident: IncidentSchema
});

export const BulkIncidentResponseSchema = z.object({
  incidents: z.array(IncidentSchema)
});

export const ImprovementResponseSchema = z.object({
  improvement: ImprovementSchema
});

export const IncidentContextArtifactSchema = z.object({
  status: z.enum(["ready", "pending", "failed"]),
  body: z.unknown().optional(),
  reason: z.string().nullable().optional()
});

export const IncidentContextLogsSchema = z.object({
  source: z.enum(["retrieval", "bundle_context", "none"]),
  items: z.array(z.unknown()),
  next_cursor: z.string().nullable()
});

export const IncidentContextDeploySchema = z.object({
  latest_deployment_id: z.string().nullable(),
  commit_sha: z.string().nullable(),
  deploy_version: z.string().nullable(),
  branch: z.string().nullable(),
  deployed_at: z.string().nullable(),
  regression_window: z.boolean().nullable()
});

export const IncidentContextGroupingSchema = z.object({
  fingerprint: z.string(),
  fingerprint_version: z.string(),
  matched_fields: z.array(z.string())
});

export const IncidentContextVisibilitySchema = z.object({
  grouping: z.string(),
  bundle_regeneration: z.string(),
  spike_detection: z.string(),
  notification_cooldown: z.string()
});

export const IncidentContextRedactionSchema = z.object({
  redacted: z.boolean(),
  fields: z.array(z.string()),
  notes: z.string().nullable()
});

export const IncidentContextPrimarySignalSchema = z.object({
  kind: IncidentReasonSchema.shape.kind.nullable(),
  event_type: z.string().nullable(),
  event_class: z.string().nullable(),
  description: z.string(),
  severity: z.string(),
  service_name: z.string().nullable(),
  environment: z.string(),
  error_type: z.string().nullable(),
  error_message: z.string().nullable(),
  request_method: z.string().nullable(),
  request_path: z.string().nullable(),
  route_template: z.string().nullable(),
  response_status: z.number().nullable(),
  first_application_frame: z
    .object({
      file: z.string().nullable(),
      line: z.number().nullable(),
      function: z.string().nullable()
    })
    .nullable()
});

export const IncidentContextBrowserSignalSchema = z.object({
  browser_event_kind: z.string().nullable(),
  browser_event_opaque: z.boolean().nullable(),
  browser_event_message: z.string().nullable(),
  client_kind: z.enum(["human", "bot", "unknown"]),
  bot_family: z.string().nullable()
});

export const IncidentContextSchema = z.object({
  incident: IncidentSchema,
  incident_reason: IncidentReasonSchema.nullable(),
  primary_signal: IncidentContextPrimarySignalSchema,
  bundle: IncidentContextArtifactSchema,
  reproduction: IncidentContextArtifactSchema,
  logs: IncidentContextLogsSchema,
  deploy: IncidentContextDeploySchema,
  grouping: IncidentContextGroupingSchema,
  visibility: IncidentContextVisibilitySchema,
  redaction: IncidentContextRedactionSchema.nullable(),
  browser_signal: IncidentContextBrowserSignalSchema.nullable().optional(),
  evidence_interpretation: EvidenceInterpretationSchema.optional(),
  suggested_next_checks: z.array(z.string())
});

export const CompactIncidentContextSchema = z.object({
  compact: z.literal(true),
  incident: IncidentSchema,
  brief: z.record(z.string(), z.unknown()),
  reproduction: IncidentContextArtifactSchema
});

type ParsedIncidentContext = z.infer<typeof IncidentContextSchema>;
export type IncidentContextRecord = Omit<ParsedIncidentContext, "incident"> & {
  incident: IncidentRecord;
};

type ParsedCompactIncidentContext = z.infer<typeof CompactIncidentContextSchema>;
export type CompactIncidentContextRecord = Omit<ParsedCompactIncidentContext, "incident"> & {
  incident: IncidentRecord;
};

export const ServicesResponseSchema = z.object({
  services: z.array(ServiceSchema)
});

export const ImprovementsResponseSchema = z.object({
  improvements: z.array(ImprovementSchema),
  next_cursor: z.string().nullable().optional(),
  total_pages: z.number().int().positive().optional(),
  total_count: z.number().int().nonnegative().optional()
});

export const LogsResponseSchema = z.object({
  logs: z.array(LogSchema),
  next_cursor: z.string().nullable().optional()
});

export const PendingStatusSchema = z.object({
  status: z.literal("pending")
});

export const BundleSchema = z
  .object({
    bundle_version: z.number().int()
  })
  .passthrough();

export const ReproductionArtifactsSchema = z.object({
  curl: z.string().nullable().optional(),
  httpie: z.string().nullable().optional(),
  json_spec: z.unknown().nullable().optional()
});

export const ReproductionSchema = z.object({
  possible: z.boolean(),
  confidence: z.number(),
  reason: z.string(),
  artifacts: ReproductionArtifactsSchema.nullable(),
  feasibility_reference: z.unknown().nullable()
});

export const BundleResponseSchema = z.union([PendingStatusSchema, BundleSchema]);

export const ReproductionResponseSchema = z.union([PendingStatusSchema, ReproductionSchema]);

export const ApiErrorResponseSchema = z
  .object({
    error: z.string()
  })
  .strict();

export interface HttpRequestInput {
  method: "GET" | "POST";
  path: string;
  bearerToken: string;
  body?: unknown;
}

export interface HttpResponse {
  status: number;
  body: unknown;
}

export interface HttpClient {
  request(input: HttpRequestInput): Promise<HttpResponse>;
}

export class RetrievalApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(`retrieval_api_error: ${status}:${code}`);
    this.status = status;
    this.code = code;
  }
}

// IDs cross both URL path and local cache boundaries. Keep opaque legacy IDs,
// but never accept separators, URL syntax, encoded traversal or control bytes.
const ResourceIdSchema = z
  .string()
  .max(255)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
function parseResourceId(value: unknown, code: string): string {
  const parsed = ResourceIdSchema.safeParse(value);
  if (!parsed.success) throw new RetrievalApiError(400, code);
  return parsed.data;
}
export function parseIncidentId(value: unknown): string {
  return parseResourceId(value, "invalid_incident_id");
}

function parseApiError(status: number, body: unknown): never {
  const parsed = ApiErrorResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new RetrievalApiError(status, "unknown_error");
  }

  throw new RetrievalApiError(status, parsed.data.error);
}

async function expectParsed<TParsed>(
  responsePromise: Promise<HttpResponse>,
  schema: z.ZodType<TParsed, unknown>
): Promise<TParsed> {
  const response = await responsePromise;
  if (response.status < 200 || response.status >= 300) {
    parseApiError(response.status, response.body);
  }

  const parsed = schema.safeParse(response.body);
  if (!parsed.success) {
    throw new RetrievalApiError(response.status, "invalid_response_shape");
  }

  return parsed.data;
}

// A transport failure or unreadable success response cannot prove a write failed.
// Preserve definite HTTP rejections and never retry a mutation here.
async function expectMutation<TParsed>(
  responsePromise: Promise<HttpResponse>,
  schema: z.ZodType<TParsed, unknown>
): Promise<TParsed> {
  let response: HttpResponse;
  try {
    response = await responsePromise;
  } catch {
    throw new MutationOutcomeUnconfirmedError();
  }
  if (response.status >= 500) throw new MutationOutcomeUnconfirmedError(response.status);
  if (response.status < 200 || response.status >= 300)
    parseApiError(response.status, response.body);
  const parsed = schema.safeParse(response.body);
  if (!parsed.success) throw new MutationOutcomeUnconfirmedError(response.status);
  return parsed.data;
}

async function expectServices(
  responsePromise: Promise<HttpResponse>
): Promise<Array<z.infer<typeof ServiceSchema>>> {
  const parsed = await expectParsed(responsePromise, ServicesResponseSchema);
  return parsed.services;
}

function normalizeIncidentRecord(incident: ParsedIncidentRecord): IncidentRecord {
  return {
    ...incident,
    project_color_tag: incident.project_color_tag
  };
}

function normalizeIncidentContext(context: ParsedIncidentContext): IncidentContextRecord {
  return {
    ...context,
    incident: normalizeIncidentRecord(context.incident)
  };
}

function normalizeImprovementRecord(improvement: ParsedImprovementRecord): ImprovementRecord {
  return {
    ...improvement,
    project_color_tag: improvement.project_color_tag
  };
}

export function createRetrievalApi(client: HttpClient): {
  listIncidents(input: {
    bearerToken: string;
    projectId?: string;
    environment?: string;
    service?: string;
    status?: string;
    severity?: string;
    firstSeenAfter?: string;
    attentionAfter?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ incidents: IncidentRecord[]; next_cursor: string | null }>;
  getIncident(input: { bearerToken: string; incidentId: string }): Promise<IncidentRecord>;
  getIncidentContext(input: {
    bearerToken: string;
    incidentId: string;
    compact?: false;
  }): Promise<IncidentContextRecord>;
  getIncidentContext(input: {
    bearerToken: string;
    incidentId: string;
    compact: true;
  }): Promise<CompactIncidentContextRecord | IncidentContextRecord>;
  getIncidentContext(input: {
    bearerToken: string;
    incidentId: string;
    compact?: boolean;
  }): Promise<IncidentContextRecord | CompactIncidentContextRecord>;
  resolveIncident(input: { bearerToken: string; incidentId: string }): Promise<IncidentRecord>;
  resolveIncidents(input: {
    bearerToken: string;
    incidentIds: string[];
  }): Promise<IncidentRecord[]>;
  reopenIncident(input: { bearerToken: string; incidentId: string }): Promise<IncidentRecord>;
  reopenIncidents(input: { bearerToken: string; incidentIds: string[] }): Promise<IncidentRecord[]>;
  getBundle(input: {
    bearerToken: string;
    incidentId: string;
  }): Promise<z.infer<typeof PendingStatusSchema> | z.infer<typeof BundleSchema>>;
  listLogs(input: {
    bearerToken: string;
    incidentId: string;
    level?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ logs: Array<z.infer<typeof LogSchema>>; next_cursor: string | null }>;
  getReproduction(input: {
    bearerToken: string;
    incidentId: string;
  }): Promise<z.infer<typeof PendingStatusSchema> | z.infer<typeof ReproductionSchema>>;
  listServices(input: {
    bearerToken: string;
    projectId: string;
    limit?: number;
    offset?: number;
  }): Promise<Array<z.infer<typeof ServiceSchema>>>;
  listImprovements(input: {
    bearerToken: string;
    projectId?: string;
    environment?: string;
    service?: string;
    status?: string;
    severity?: string;
    kind?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ improvements: ImprovementRecord[]; next_cursor: string | null }>;
  getImprovement(input: { bearerToken: string; improvementId: string }): Promise<ImprovementRecord>;
  resolveImprovement(input: {
    bearerToken: string;
    improvementId: string;
  }): Promise<ImprovementRecord>;
  reopenImprovement(input: {
    bearerToken: string;
    improvementId: string;
  }): Promise<ImprovementRecord>;
  snoozeImprovement(input: {
    bearerToken: string;
    improvementId: string;
    snoozedUntil: string;
  }): Promise<ImprovementRecord>;
  getImprovementBundle(input: {
    bearerToken: string;
    projectId: string;
    improvementId: string;
  }): Promise<
    | z.infer<typeof PendingStatusSchema>
    | z.infer<typeof BundleSchema>
    | { status: "failed"; reason: string }
  >;
} {
  return {
    async listIncidents(input) {
      const query = new URLSearchParams();
      if (input.projectId !== undefined) {
        query.set("project_id", input.projectId);
      }
      if (input.environment !== undefined) {
        query.set("environment", input.environment);
      }
      if (input.service !== undefined) {
        query.set("service", input.service);
      }
      if (input.status !== undefined) {
        query.set("status", input.status);
      }
      if (input.severity !== undefined) {
        query.set("severity", input.severity);
      }
      if (input.firstSeenAfter !== undefined) {
        query.set("first_seen_after", input.firstSeenAfter);
      }
      if (input.attentionAfter !== undefined) {
        query.set("attention_after", input.attentionAfter);
      }
      if (input.cursor !== undefined) {
        query.set("cursor", input.cursor);
      }
      if (input.limit !== undefined) {
        query.set("limit", String(input.limit));
      }

      const path = query.size > 0 ? `/v1/incidents?${query.toString()}` : "/v1/incidents";
      const parsed = await expectParsed(
        client.request({
          method: "GET",
          path,
          bearerToken: input.bearerToken
        }),
        IncidentsResponseSchema
      );

      return {
        incidents: parsed.incidents.map(normalizeIncidentRecord),
        next_cursor: parsed.next_cursor ?? null
      };
    },
    async getIncident(input) {
      const parsed = await expectParsed(
        client.request({
          method: "GET",
          path: `/v1/incidents/${encodeURIComponent(parseIncidentId(input.incidentId))}`,
          bearerToken: input.bearerToken
        }),
        IncidentResponseSchema
      );

      return normalizeIncidentRecord(parsed.incident);
    },
    getIncidentContext: (async (input: {
      bearerToken: string;
      incidentId: string;
      compact?: boolean;
    }): Promise<IncidentContextRecord | CompactIncidentContextRecord> => {
      const encodedId = encodeURIComponent(parseIncidentId(input.incidentId));
      const path =
        input.compact === true
          ? `/v1/incidents/${encodedId}/context?compact=true`
          : `/v1/incidents/${encodedId}/context`;
      if (input.compact === true) {
        const parsed = await expectParsed(
          client.request({
            method: "GET",
            path,
            bearerToken: input.bearerToken
          }),
          z.union([CompactIncidentContextSchema, IncidentContextSchema])
        );
        if ("compact" in parsed) {
          return {
            ...parsed,
            incident: normalizeIncidentRecord(parsed.incident)
          };
        }
        return normalizeIncidentContext(parsed);
      }

      const parsed = await expectParsed(
        client.request({
          method: "GET",
          path,
          bearerToken: input.bearerToken
        }),
        IncidentContextSchema
      );

      return normalizeIncidentContext(parsed);
    }) as {
      (input: {
        bearerToken: string;
        incidentId: string;
        compact?: false;
      }): Promise<IncidentContextRecord>;
      (input: {
        bearerToken: string;
        incidentId: string;
        compact: true;
      }): Promise<CompactIncidentContextRecord | IncidentContextRecord>;
      (input: {
        bearerToken: string;
        incidentId: string;
        compact?: boolean;
      }): Promise<IncidentContextRecord | CompactIncidentContextRecord>;
    },
    async resolveIncident(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: `/v1/incidents/${encodeURIComponent(parseIncidentId(input.incidentId))}/resolve`,
          bearerToken: input.bearerToken
        }),
        IncidentResponseSchema
      );

      return normalizeIncidentRecord(parsed.incident);
    },
    async resolveIncidents(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: "/v1/incidents/resolve",
          bearerToken: input.bearerToken,
          body: {
            incident_ids: input.incidentIds
          }
        }),
        BulkIncidentResponseSchema
      );

      return parsed.incidents.map(normalizeIncidentRecord);
    },
    async reopenIncident(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: `/v1/incidents/${encodeURIComponent(parseIncidentId(input.incidentId))}/reopen`,
          bearerToken: input.bearerToken
        }),
        IncidentResponseSchema
      );

      return normalizeIncidentRecord(parsed.incident);
    },
    async reopenIncidents(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: "/v1/incidents/reopen",
          bearerToken: input.bearerToken,
          body: {
            incident_ids: input.incidentIds
          }
        }),
        BulkIncidentResponseSchema
      );

      return parsed.incidents.map(normalizeIncidentRecord);
    },
    async getBundle(input) {
      const bundle = await expectParsed(
        client.request({
          method: "GET",
          path: `/v1/incidents/${encodeURIComponent(parseIncidentId(input.incidentId))}/bundle`,
          bearerToken: input.bearerToken
        }),
        BundleResponseSchema
      );

      return bundle;
    },
    async listLogs(input) {
      const query = new URLSearchParams({ incident_id: input.incidentId });
      if (input.level !== undefined) {
        query.set("level", input.level);
      }
      if (input.cursor !== undefined) {
        query.set("cursor", input.cursor);
      }
      if (input.limit !== undefined) {
        query.set("limit", String(input.limit));
      }

      const parsed = await expectParsed(
        client.request({
          method: "GET",
          path: `/v1/logs?${query.toString()}`,
          bearerToken: input.bearerToken
        }),
        LogsResponseSchema
      );

      return {
        logs: parsed.logs,
        next_cursor: parsed.next_cursor ?? null
      };
    },
    async getReproduction(input) {
      const reproduction = await expectParsed(
        client.request({
          method: "GET",
          path: `/v1/incidents/${encodeURIComponent(parseIncidentId(input.incidentId))}/reproduction`,
          bearerToken: input.bearerToken
        }),
        ReproductionResponseSchema
      );

      return reproduction;
    },
    async listServices(input) {
      const query = new URLSearchParams({ project_id: input.projectId });
      if (input.limit !== undefined) {
        query.set("limit", String(input.limit));
      }
      if (input.offset !== undefined) query.set("offset", String(input.offset));

      return expectServices(
        client.request({
          method: "GET",
          path: `/v1/services?${query.toString()}`,
          bearerToken: input.bearerToken
        })
      );
    },
    async listImprovements(input) {
      const query = new URLSearchParams();
      if (input.projectId !== undefined) {
        query.set("project_id", input.projectId);
      }
      if (input.environment !== undefined) {
        query.set("environment", input.environment);
      }
      if (input.service !== undefined) {
        query.set("service", input.service);
      }
      if (input.status !== undefined) {
        query.set("status", input.status);
      }
      if (input.severity !== undefined) {
        query.set("severity", input.severity);
      }
      if (input.kind !== undefined) {
        query.set("kind", input.kind);
      }
      if (input.cursor !== undefined) {
        query.set("cursor", input.cursor);
      }
      if (input.limit !== undefined) {
        query.set("limit", String(input.limit));
      }

      const path = query.size > 0 ? `/v1/improvements?${query.toString()}` : "/v1/improvements";
      const parsed = await expectParsed(
        client.request({
          method: "GET",
          path,
          bearerToken: input.bearerToken
        }),
        ImprovementsResponseSchema
      );

      return {
        improvements: parsed.improvements.map(normalizeImprovementRecord),
        next_cursor: parsed.next_cursor ?? null
      };
    },
    async getImprovement(input) {
      const parsed = await expectParsed(
        client.request({
          method: "GET",
          path: `/v1/improvements/${encodeURIComponent(parseResourceId(input.improvementId, "invalid_improvement_id"))}`,
          bearerToken: input.bearerToken
        }),
        ImprovementResponseSchema
      );

      return normalizeImprovementRecord(parsed.improvement);
    },
    async resolveImprovement(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: `/v1/improvements/${encodeURIComponent(parseResourceId(input.improvementId, "invalid_improvement_id"))}/resolve`,
          bearerToken: input.bearerToken
        }),
        ImprovementResponseSchema
      );

      return normalizeImprovementRecord(parsed.improvement);
    },
    async reopenImprovement(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: `/v1/improvements/${encodeURIComponent(parseResourceId(input.improvementId, "invalid_improvement_id"))}/reopen`,
          bearerToken: input.bearerToken
        }),
        ImprovementResponseSchema
      );

      return normalizeImprovementRecord(parsed.improvement);
    },
    async snoozeImprovement(input) {
      const parsed = await expectMutation(
        client.request({
          method: "POST",
          path: `/v1/improvements/${encodeURIComponent(parseResourceId(input.improvementId, "invalid_improvement_id"))}/snooze`,
          bearerToken: input.bearerToken,
          body: { snoozed_until: input.snoozedUntil }
        }),
        ImprovementResponseSchema
      );

      return normalizeImprovementRecord(parsed.improvement);
    },
    async getImprovementBundle(input) {
      return await expectParsed(
        client.request({
          method: "GET",
          path: `/v1/projects/${encodeURIComponent(parseResourceId(input.projectId, "invalid_project_id"))}/improvements/${encodeURIComponent(parseResourceId(input.improvementId, "invalid_improvement_id"))}/bundle`,
          bearerToken: input.bearerToken
        }),
        z.union([
          PendingStatusSchema,
          BundleSchema,
          z.object({
            status: z.literal("failed"),
            reason: z.string(),
            related_incident_ids: z.array(z.string()).optional()
          })
        ])
      );
    }
  };
}
