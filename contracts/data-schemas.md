# Data Schemas — DebugBundle

Version: v1
Last updated: 2026-10-29

---

## 0. Event Envelope Schema

SDK ingestion events use the canonical `EventEnvelopeSchema` exported by `packages/shared-types`.

Top-level envelope fields are strict. SDKs may include optional application metadata in `context`, but must not add ad-hoc root fields such as `sdk_language`.

### Evidence additions (unreleased candidate)

[The evidence specification](../spec/bundle-evidence-quality.md) freezes the new
optional blocks and the closed `diagnostic_context` variants. Candidate envelope,
privacy, ingestion, storage, worker, local-processing and reader paths preserve
these fields. Generic application context remains compatible, including unrelated
historical `context.evidence_reference` values. A strict typed reference and scoped
association are required before it becomes evidence. No producer may infer
complete-path support from shared exports or a package version alone.

The frozen exception graph uses flat integer node references, at most eight nodes,
four edges of depth, five children/32 frames per node and 32 KiB total UTF-8 JSON.
Native text/outer identity stays intact. Diagnostic context is always
`context_signal`, never fingerprinted or used to change incident lifecycle.
The specification defines policy/metering, capability negotiation and the additive
reference-index migration required before activation. Legacy envelopes, bundle
field types, fingerprints and stored history remain authoritative.

All added exception JSON together, including optional execution/resource evidence
and a valid typed reference, must fit 32 KiB. This new limit does not constrain an
old event's arbitrary custom context. Privacy/budget failure drops optional evidence
before sacrificing an otherwise admissible original error.

Capability discovery uses the existing SDK-config and ingestion responses, opted
into with `debugbundle_evidence=1` or `X-DebugBundle-Evidence: 1`. Missing, invalid
or unknown descriptors disable new evidence. Non-opted-in responses retain their
existing shape. The candidate JavaScript relay also retains its string `errors`
array and adds optional indexed `evidence_errors` for opted-in browser clients;
counts and indices refer to the original input batch. It never advertises support
beyond the intersection of its parser and verified downstream capabilities.

The default acceptor claims first receipt and a hash of the protected payload for
diagnostic events/typed failure references before time admission or raw writes.
Changed content under an already claimed evidence event ID is `invalid_event`;
ordinary events perform no receipt query. Rejected future context keeps its
receipt until bounded cleanup. Custom persistence adapters may implement the
optional `claimEvidenceReceipt` method; absent support advertises an empty
descriptor and retains legacy API/reader behavior. Available hashes are checked
when hydrating context so overwritten raw bytes cannot supply a replacement
recovery outcome. The additive evidence migration includes this receipt table
and must run before API/worker readiness permits activation.

Ingestion ACK discovery grants proof only after canonical counts/error indices
validate for the submitted batch. Malformed ACKs revoke advertised proof rather
than enabling features. Bodyless explicit custom transports retain legacy
compatibility; they supply no new negotiated proof.

```json
{
  "schema_version": "2026-03-01",
  "event_id": "550e8400-e29b-41d4-a716-446655440000",
  "event_type": "backend_exception",
  "sdk_name": "@debugbundle/sdk-node",
  "sdk_version": "1.2.0",
  "service": {
    "name": "checkout-api",
    "runtime": "node",
    "framework": "express",
    "environment": "production"
  },
  "occurred_at": "2026-06-19T08:00:00.000Z",
  "correlation": {
    "request_id": "req_123",
    "trace_id": "trace_123"
  },
  "context": {
    "tenant": "acme",
    "route_template": "/orders/{id}"
  },
  "payload": {}
}
```

Rules:

1. `payload` is closed per `event_type`; SDKs must not put arbitrary app context into event payloads.
2. Cross-cutting app or framework context belongs in optional envelope `context`.
3. Correlation identifiers belong in optional envelope `correlation`. SDKs may emit sparse correlation objects and may omit unknown fields.
4. Compatibility normalization may accept older installed SDK shapes, but new SDK releases must emit the canonical envelope directly and validate emitted events against this contract.

## 1. Bundle Schema

The canonical debugging artifact. A bundle is a **captured image in time** of a debugging-relevant failure or improvement signal. It must be portable, self-explaining, agent-readable, and support partial/optional contexts.

### Versioning Model

**Envelope versioning:** `bundle_version: 1` (integer). Bumps only when the overall contract changes in a major way (layout changes, required semantics change substantially, or major structural compatibility breaks).

**Context block versioning:** Each context block contains `version: 1` (integer) inside the block itself. This allows individual blocks to evolve independently without forcing a whole-bundle version change.

**Compatibility rules:**

1. Unknown context blocks must be ignored safely by consumers.
2. Missing context blocks are allowed.
3. Additive fields should be preferred over breaking changes.
4. A context block version bump should happen only when that block's meaning or structure changes incompatibly.
5. A new optional context block does not require a new `bundle_version`.

### Optional evidence contexts (unreleased candidate)

The strict schemas in `packages/shared-types/src/bundle-evidence.ts` and
`exception-evidence.ts` implement [FR-EVID-01 and FR-EVID-08](../spec/bundle-evidence-quality.md).
All additions remain optional in Bundle v1; older artifacts need no rewrite.

| Context                    | Version 1 meaning and bounds                                                                                                                                                                                                                                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error.exception_evidence` | The bounded exception graph defined above, retaining the outer error and original sanitised text. Existing `error.top_frames` remains strings.                                                                                                                                                                                         |
| `evidence`                 | Primary event ID, retained input count and first/last capture times, plus at most 20 source-event observations. Observation kinds are `exception`, `resource_observation`, `recovery` and `probe`; availability is `observed`, `unknown`, `unsupported`, `truncated` or `not_retained`.                                                |
| `recovery`                 | An overall `unknown`, `recovered`, `persisted` or `conflicting` outcome, truncation flag and at most five attempts with at most 20 observations in total. Each observation retains its source event ID, capture time and explicit recovery state; optional operation, HTTP status and duration retain the diagnostic payload's bounds. |
| `resource_observations`    | At most ten items pairing a source event ID with the strict passive timing or CSP observation defined in FR-EVID-04.                                                                                                                                                                                                                   |

Retained counts and ranges describe available input, not total incident impact.
`captured_at` and `signal.signal_id` identify the primary failure; incident first/last
times describe occurrence history and metadata generation times describe the artifact.
A context-triggered rebuild preserves the primary failure's identity and capture
time. HTTP completion alone cannot establish recovery. Missing or conflicting
observations remain explicit. Restricted readers retain their existing allowlists.

### Full Top-Level Structure

```json
{
  "bundle_version": 1,
  "bundle_id": "bnd_42",
  "bundle_type": "failure | improvement",
  "captured_at": "ISO8601",

  "sdk": {
    "name": "debugbundle-node",
    "version": "0.1.0"
  },

  "project": {
    "id": "proj_123",
    "slug": "main-app",
    "environment": "production"
  },

  "service": {
    "id": "svc_1",
    "name": "checkout-api",
    "runtime": "node",
    "framework": "nextjs",
    "version": "2026.03.09.1",
    "region": "eu-west-1"
  },

  "signal": {
    "signal_id": "sig_123",
    "signal_type": "exception | fatal_error | request_failure | frontend_exception | warning | deprecation | performance_issue | retry_loop | slow_query",
    "severity": "low | medium | high | critical",
    "fingerprint": "string",
    "first_seen_at": "ISO8601",
    "last_seen_at": "ISO8601",
    "occurrence_count": 238,
    "source_event_types": ["backend_exception", "request_event", "log_event"]
  },

  "summary": {
    "title": "string (short)",
    "description": "string (compact, factual)",
    "likely_cause": "string | null",
    "confidence": 0.87,
    "recommended_action": "string | null",
    "severity": "low | medium | high | critical",
    "error_type": "string | null",
    "error_message": "string | null",
    "first_application_frame": {
      "file": "string | null",
      "line": 0,
      "function": "string | null"
    },
    "primary_signal": "string | null",
    "signals": {
      "new_deploy": false,
      "regression_suspected": false,
      "customer_visible": false
    }
  },

  "impact": {
    "affected_users_estimate": 73,
    "affected_requests_estimate": 238,
    "business_criticality": "low | medium | high | critical",
    "customer_visible": true,
    "regression_suspected": true
  },

  "context": {
    "error": {
      "version": 1,
      "name": "string",
      "message": "string",
      "stack": "string",
      "handled": false,
      "top_frames": ["checkout.ts:42", "router.ts:19"]
    },

    "request": {
      "version": 1,
      "method": "string",
      "path": "string",
      "route_template": "string | null",
      "query": {},
      "headers": {},
      "body": {},
      "request_id": "string | null"
    },

    "response": {
      "version": 1,
      "status_code": 500,
      "duration_ms": 122,
      "headers": { "content-type": "application/json" },
      "body": { "error": "internal_server_error" }
    },

    "logs": {
      "version": 1,
      "items": [
        {
          "level": "string",
          "message": "string",
          "timestamp": "ISO8601",
          "attributes": {}
        }
      ]
    },

    "frontend": {
      "version": 1,
      "route_changes": [{ "from": "string", "to": "string", "ts": "ISO8601" }],
      "clicks": [{ "selector": "string", "label": "string", "ts": "ISO8601" }],
      "form_submissions": [{ "form": "string", "fields": {}, "ts": "ISO8601" }],
      "console_logs": [],
      "network_requests": [
        {
          "method": "string",
          "url": "string",
          "status": 0,
          "ts": "ISO8601",
          "duration_ms": 0,
          "caller_trace": ["getSession (api.ts:21)"],
          "response_body": { "error": "string" },
          "request_body": {},
          "response_headers": { "content-type": "application/json" },
          "response_content_length": 0
        }
      ],
      "exceptions": [],
      "dom_context": { "mode": "lightweight", "html_excerpt": "string" }
    },

    "environment": {
      "version": 1,
      "os": "string | null",
      "host": "string | null",
      "container_id": "string | null"
    },

    "deploy": {
      "version": 1,
      "commit_sha": "string | null",
      "deploy_version": "string | null",
      "branch": "string | null",
      "deployed_at": "ISO8601 | null",
      "regression_window": "boolean | null"
    },

    "runtime": {
      "version": 1,
      "name": "node | php | python | browser-js | unknown",
      "runtime_version": "string | null",
      "platform": "string | null",
      "arch": "string | null",
      "pid": 123,
      "cwd": "string | null",
      "uptime_sec": 123.45,
      "hostname": "string | null",
      "thread_id": "string | number | null",
      "framework": "string | null",
      "framework_version": "string | null",
      "memory": {
        "rss": 0,
        "heap_total": 0,
        "heap_used": 0,
        "external": 0,
        "peak": 0
      },
      "framework_extras": {}
    },

    "git": {
      "version": 1,
      "commit": "string | null",
      "commit_short": "string | null",
      "branch": "string | null",
      "repo": "string | null",
      "dirty": false,
      "source": "config | env | local | unknown"
    },

    "dependencies": {
      "version": 1,
      "items": [
        { "name": "string", "status": "ok | degraded | failed | unknown", "notes": "string | null" }
      ]
    },

    "probe_data": {
      "version": 1,
      "items": [
        {
          "label": "string",
          "data": {},
          "timestamp": "ISO8601",
          "activation_id": "uuid | null"
        }
      ]
    },

    "device": {
      "version": 1,
      "user_agent": "string | null",
      "browser": { "name": "string | null", "version": "string | null" },
      "os": { "name": "string | null", "version": "string | null" },
      "device_type": "desktop | mobile | tablet | unknown",
      "screen": { "width": 0, "height": 0 },
      "viewport": { "width": 0, "height": 0 },
      "device_pixel_ratio": 2.0,
      "touch_capable": true,
      "language": "string | null",
      "connection_type": "string | null",
      "color_scheme_preference": "light | dark | no-preference | null"
    }
  },

  "reproduction": {
    "possible": true,
    "confidence": 0.87,
    "reason": "string",
    "artifacts": {
      "curl": "string",
      "httpie": "string",
      "json_spec": { "method": "string", "url": "string", "headers": {}, "query": {}, "body": {} }
    },
    "feasibility_reference": {
      "standard_http_bugs": "high",
      "frontend_interaction_plus_failing_request": "medium-high",
      "background_jobs": "medium",
      "race_conditions": "low",
      "external_outage_timing": "low-medium"
    }
  },

  "verification": {
    "verification_type": "string | null",
    "synthetic": false,
    "local_verified": true,
    "production_verified": true
  },

  "links": {
    "self": "string",
    "reproduction": "string",
    "incident": "string",
    "project": "string",
    "docs": "string"
  },

  "redaction": {
    "redacted": true,
    "fields": [
      "context.request.headers.authorization",
      "context.frontend.form_submissions[0].fields.email"
    ],
    "notes": "string"
  },

  "metadata": {
    "created_at": "ISO8601",
    "updated_at": "ISO8601",
    "generator_version": "string",
    "generation_number": 1
  }
}
```

### Top-Level Additions (vs prior draft)

| Field         | Purpose                                                                                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `captured_at` | ISO8601 timestamp of the **primary signal event** (`occurred_at` of the triggering error/exception). Not the bundle generation time (that is `metadata.created_at`). |
| `sdk.name`    | SDK package that captured the events (e.g., `debugbundle-node`, `debugbundle-python`, `@debugbundle/sdk-browser`).                                                   |
| `sdk.version` | SDK version that captured the events. Helps correlate SDK upgrades with bundle quality changes.                                                                      |

### Summary Derivation Logic

All `summary` fields are **derived at bundle generation time** from existing context. They are not stored separately.

| Field                          | Derived from                                                     |
| ------------------------------ | ---------------------------------------------------------------- |
| `severity`                     | `signal.severity`                                                |
| `error_type`                   | `context.error.name`                                             |
| `error_message`                | `context.error.message`                                          |
| `first_application_frame`      | Stack parsing — top application frame from `context.error.stack` |
| `primary_signal`               | `signal.signal_type`                                             |
| `signals.new_deploy`           | Deploy correlation / `context.deploy.regression_window`          |
| `signals.regression_suspected` | `impact.regression_suspected`                                    |
| `signals.customer_visible`     | `impact.customer_visible`                                        |

### Context Block Reference

#### `context.environment` — Host/Infrastructure

Describes the host/infrastructure where the service runs. Correlation identifiers (`trace_id`, `session_id`, `user_id_hash`) belong on the event envelope's `correlation` block, not here.

| Field          | Type           |
| -------------- | -------------- |
| `os`           | string or null |
| `host`         | string or null |
| `container_id` | string or null |

#### `context.runtime` — Runtime/Process State

Describes the executing runtime and process state at capture time. Distinct from `environment` (host-level).

| Field               | Type                    | Notes                                                                               |
| ------------------- | ----------------------- | ----------------------------------------------------------------------------------- |
| `name`              | string                  | Normalized: `node`, `php`, `python`, `browser-js`, `unknown`                        |
| `runtime_version`   | string or null          | Exact runtime version (e.g., `22.2.0`)                                              |
| `platform`          | string or null          | OS/platform                                                                         |
| `arch`              | string or null          | CPU architecture                                                                    |
| `pid`               | number or null          | Process ID                                                                          |
| `cwd`               | string or null          | Working directory                                                                   |
| `uptime_sec`        | number or null          | Process uptime                                                                      |
| `hostname`          | string or null          | Host/container hostname                                                             |
| `thread_id`         | string, number, or null | Thread/worker identifier                                                            |
| `framework`         | string or null          | Detected framework (e.g., `nextjs`, `express`, `django`)                            |
| `framework_version` | string or null          | Framework version                                                                   |
| `memory`            | object or null          | `{ rss, heap_total, heap_used, external, peak }` — best-effort runtime memory stats |
| `framework_extras`  | object or null          | Optional framework-specific context (see below)                                     |

**Omission rule:** If a field cannot be determined, omit it or set to `null`.

**Java mapping:** Java SDK `1.3.1+` maps `Runtime.totalMemory()` to `heap_total`, calculates `heap_used` as `totalMemory() - freeMemory()`, and uses `null` for unavailable `rss`, `external`, and `peak`. JVM-specific `jvm_name` and `jvm_max_bytes` values belong under `framework_extras`; `Runtime.maxMemory()` is a heap ceiling and must not be reported as observed `peak` usage. Authenticated ingestion retains a narrowly gated compatibility conversion for the exact legacy Java runtime-memory shape emitted through `1.3.0`.

**`framework_extras`:** Optional, best-effort, namespaced inside `framework_extras`. Documented shape per runtime/framework is available in the bundle schema addendum but not required for bundle validity. Typical fields: `route`, `handler`, `middleware[]`, `render_mode`, `task_name`, `queue`.

#### `context.git` — Source/Revision Metadata

Describes the git/source state associated with the running build.

| Field          | Type           | Notes                                                                |
| -------------- | -------------- | -------------------------------------------------------------------- |
| `commit`       | string or null | Full commit SHA                                                      |
| `commit_short` | string or null | Short commit SHA                                                     |
| `branch`       | string or null | Branch or ref name                                                   |
| `repo`         | string or null | Repository identifier                                                |
| `dirty`        | boolean        | Meaningful primarily in development/local                            |
| `source`       | string         | How git metadata was determined: `config`, `env`, `local`, `unknown` |

**Collection priority:** SDKs should populate in order: (1) explicit application config, (2) CI/CD environment variables, (3) local `.git` inspection, (4) omit / mark `unknown`.

**Relationship with `context.deploy`:** Both blocks coexist. `deploy` answers "what release is active?" (`deploy.version`, `deploy.deployed_at`). `git` answers "what source revision is this code from?" (`git.commit`, `git.branch`). They may overlap on `commit_sha`/`commit` and `branch` — that is expected.

#### `context.device` — Client Device/Browser Metadata

Describes the end-user's device and browser environment. Populated by browser SDKs only. Backend SDKs omit this block.

| Field                     | Type            | Notes                                                                                 |
| ------------------------- | --------------- | ------------------------------------------------------------------------------------- |
| `user_agent`              | string or null  | Raw `navigator.userAgent` string                                                      |
| `browser`                 | object          | `{ name, version }` — parsed from UA or `navigator.userAgentData`                     |
| `os`                      | object          | `{ name, version }` — client operating system                                         |
| `device_type`             | string          | `desktop`, `mobile`, `tablet`, or `unknown` — derived from UA                         |
| `screen`                  | object          | `{ width, height }` — `screen.width` × `screen.height` (physical pixels)              |
| `viewport`                | object          | `{ width, height }` — `window.innerWidth` × `window.innerHeight` (CSS pixels)         |
| `device_pixel_ratio`      | number or null  | `window.devicePixelRatio`                                                             |
| `touch_capable`           | boolean or null | `navigator.maxTouchPoints > 0`                                                        |
| `language`                | string or null  | `navigator.language` (BCP 47 tag, e.g. `en-US`)                                       |
| `connection_type`         | string or null  | `navigator.connection.effectiveType` if available (e.g. `4g`, `3g`)                   |
| `color_scheme_preference` | string or null  | `light`, `dark`, `no-preference`, or `null` — from `prefers-color-scheme` media query |

**Privacy note:** The raw `user_agent` string is included for debugging but subject to normal redaction rules. SDKs must not collect fine-grained hardware identifiers (GPU model, serial numbers, etc.).

**Collection rule:** Browser SDKs collect device context once per session (on `init()`) and attach it to all outgoing events. Values are snapshot — they do not update mid-session if the user resizes the window.

**Relationship with `context.runtime`:** `runtime` describes the executing JavaScript runtime (`browser-js`, memory stats, framework). `device` describes the physical/logical device and browser environment. Both blocks coexist for frontend events.

**Relationship with `frontend_exception.browser`:** The `frontend_exception` payload also includes a `browser` field at the event level. When `context.device` is present on the bundle, it is the authoritative source for browser and device info. The `frontend_exception.browser` field is populated from the same source and they will always agree.

#### Array-Wrapped Blocks

`logs`, `dependencies`, and `probe_data` use a wrapped object form for uniform block-level versioning:

```json
{
  "version": 1,
  "items": [...]
}
```

### Rules

- All top-level fields present unless explicitly optional
- Missing values represented as `null`, not omitted
- `context.error` may be `null` for improvement bundles
- `context.frontend` subfields may be empty arrays or `null`
- `context.runtime`, `context.git`, `context.device` are optional blocks — omit when unavailable
- DOM context must remain lightweight
- Sensitive form fields must be redacted
- User identifiers must be hashed or privacy-safe
- `confidence` always numeric (0–1)
- Large blobs avoided unless necessary
- `generation_number` starts at 1 and increments each time the bundle is regenerated for the same incident (see AMB-12). One active bundle per incident — only the latest is retained.

### Design Goals

The bundle schema optimizes for:

1. **Fast machine parsing** — flat structure, no deep nesting
2. **Minimal ambiguity** — explicit types, no overloaded fields
3. **Stable field names** — no renaming without a version bump
4. **Compact but sufficient context** — everything needed, nothing more
5. **Clear redaction signaling** — `redaction` section always present
6. **Support for agent workflows** — deterministic, numeric confidence, explicit nulls
7. **Support for future schema evolution** — integer version fields, additive-safe design, per-context versioning
8. **Fast debugging entrypoint** — `summary` block gives agents instant understanding without deep traversal

### Business Criticality Assignment

| Value      | When to assign                                         |
| ---------- | ------------------------------------------------------ |
| `critical` | Customer data loss, revenue impact, or security breach |
| `high`     | Core feature broken for many users                     |
| `medium`   | Degraded UX, non-critical path failures                |
| `low`      | Edge cases, cosmetic issues, rare paths                |

### Improvement Bundle Differences

An improvement bundle uses the same top-level structure as failure bundles, with these differences:

- `bundle_type` = `"improvement"`
- `context.error` is typically `null`
- `signal.signal_type` is one of: `warning`, `deprecation`, `performance_issue`, `retry_loop`, `slow_query`
- `reproduction.possible` is more often `false`
- `summary.recommended_action` focuses on optimization or prevention rather than bug fixes

This structural similarity is intentional — agents treat both bundle classes consistently.

Not every improvement opportunity has a standalone improvement bundle artifact. Incident-derived opportunities such as `recurring_incident` and `post_deploy_regression` carry `related_incident_ids` and should route agents to the existing failure bundles for those incidents instead of duplicating the same debugging context. When every related incident is resolved, the incident-derived opportunity is resolved automatically.

### Schema Evolution Rules

- New required fields require a `bundle_version` bump (e.g., `1` → `2`)
- New optional fields may be added without a major version break
- New optional context blocks may be added without a `bundle_version` bump
- Individual context blocks may evolve independently via their internal `version` field
- Field meanings must not change silently
- Removed fields require a `bundle_version` bump

---

## 2. Debug Event Envelope Schema

Common wrapper for the canonical debug SDK event family:

```json
{
  "schema_version": "2026-03-01",
  "event_id": "uuid",
  "event_type": "backend_exception | request_event | log_event | frontend_breadcrumb | frontend_exception | deploy_metadata | error_suppressed | probe_event",
  "event_class": "incident_signal | context_signal | operational_signal",
  "project_token": "dbundle_proj_...",
  "project_id": "uuid",
  "sdk_name": "string",
  "sdk_version": "string",
  "service": {
    "name": "string (required)",
    "runtime": "string",
    "framework": "string",
    "environment": "string (required)"
  },
  "occurred_at": "ISO8601 (required)",
  "correlation": {
    "request_id": "string | null",
    "trace_id": "string | null",
    "session_id": "string | null",
    "user_id_hash": "string | null"
  },
  "payload": {}
}
```

**Required envelope fields:** `schema_version`, `event_id`, `event_type`, `occurred_at`, `sdk_name`, `sdk_version`, `service.name`, `service.environment`, `payload`

**Closed mobile representation:** Android, Swift, and React Native use this same envelope. Mobile device/app facts belong in the event-type payload's closed optional `device` field; application-owned diagnostic values belong in envelope `context`. Mobile SDKs must not add root `device`, root `environment`, string-valued `service`, or SDK-specific payload extras.

**`event_class` assignment:** This field is NOT set by SDKs. It is assigned by the event-normalizer during worker processing based on the following classification rules:

| event_type            | Assigned event_class                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend_exception`   | `incident_signal`                        | Always                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `frontend_exception`  | `incident_signal`                        | Always                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `log_event`           | `incident_signal` or `context_signal`    | `incident_signal` when `level` is `error`, `fatal`, or `critical`, except Java redirected-stderr stack continuation lines (`Caused by:`, `at`, `... N more`, and related frames) from `stderr` or `org.jboss.stdio` logger identities, which are `context_signal` and attach to the parent exception when the SDK can assemble it; `context_signal` otherwise. An ordinary Java application ERROR with similar text remains an incident. |
| `request_event`       | `incident_signal` or `context_signal`    | `incident_signal` when `response_status` matches the active capture preset's immediate request-failure statuses (`minimal`: `5xx`; `balanced`: `5xx`, `408`, `423`, `424`, `425`, `429`; `investigative`: balanced plus `409`), the project's resolved `immediate_client_error_statuses`, or a matching `immediate_client_error_path_rules` rule; `context_signal` otherwise                                                             |
| `frontend_breadcrumb` | `context_signal`                         | Journey context for exceptions                                                                                                                                                                                                                                                                                                                                                                                                           |
| `deploy_metadata`     | `context_signal`                         | Release correlation                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `error_suppressed`    | `operational_signal`                     | Platform operations only                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `probe_event`         | `context_signal` or `operational_signal` | `context_signal` when flushed with an error (always-on); `operational_signal` when standalone remote-activated                                                                                                                                                                                                                                                                                                                           |

`event_class` is immutable after normalization (INV-15). It drives billing (Free meters only `incident_signal`), incident eligibility (only `incident_signal` creates incidents), and surfacing rules.

---

## 2a. Analytics Event Envelope Schema

Analytics events are opt-in browser product-usage events. They share the ingestion transport with debug events, but they use a separate processing lane and must never participate in debug event classification, incident grouping, incident alerting, lifecycle webhooks, or GitHub incident automation.

```json
{
  "schema_version": "2026-07-analytics-01",
  "event_id": "uuid",
  "event_type": "analytics_event",
  "project_token": "string (optional)",
  "project_id": "uuid | null (server-assigned optional)",
  "occurred_at": "ISO8601",
  "sdk_name": "@debugbundle/sdk-browser",
  "sdk_version": "semver",
  "service": {
    "name": "string (required)",
    "runtime": "browser",
    "framework": "string | null",
    "environment": "string (required)"
  },
  "correlation": {
    "session_id": "string (required)",
    "visitor_id_hash": "string | null",
    "user_id_hash": "string | null",
    "trace_id": "string | null",
    "deploy_id": "string | null"
  },
  "payload": {
    "kind": "session_start | page_view | route_change | action | funnel_step | conversion | journey_marker | session_summary",
    "signal": {
      "action_key": "string | null",
      "funnel_key": "string | null",
      "step_key": "string | null",
      "conversion_key": "string | null",
      "marker_key": "string | null"
    },
    "route": {
      "path": "string | null",
      "normalized_path": "string | null",
      "title": "string | null"
    },
    "dimensions": {
      "auth_state": "anonymous | authenticated | unknown",
      "device_type": "desktop | mobile | tablet | unknown",
      "browser_family": "string | null",
      "browser_major": "number | null",
      "os_family": "string | null",
      "os_major": "number | null",
      "language": "string | null",
      "locale": "string | null",
      "viewport_bucket": "small | medium | large | unknown",
      "referrer_domain": "string | null",
      "utm_source": "string | null",
      "utm_medium": "string | null",
      "utm_campaign": "string | null",
      "country_code": "string | null",
      "region_code": "string | null"
    },
    "custom_dimensions": {}
  }
}
```

**Required envelope fields:** `schema_version`, `event_id`, `event_type`, `occurred_at`, `sdk_name`, `sdk_version`, `service.name`, `service.environment`, `correlation.session_id`, `payload.kind`, `payload.dimensions`.

**Privacy rules:**

- `event_type` is always `analytics_event`; specific analytics behavior is represented by `payload.kind`.
- `event_class` is not present on analytics events and must not be inferred later.
- `payload.signal` contains bounded aggregation keys only. `action` requires `action_key`; `funnel_step` requires `funnel_key` and `step_key`; `conversion` requires `conversion_key`; `journey_marker` requires `marker_key`.
- `session_id` is required for analytics correlation.
- `visitor_id_hash` is nullable and allowed only for privacy modes that support returning-visitor metrics.
- `user_id_hash` is customer-supplied and must be a privacy-safe hash; SDKs must not derive raw identity.
- Route `path` and `normalized_path` must strip query strings by default before long-term storage.
- Raw user-agent strings, raw IP addresses, form values, raw click text, screenshots, DOM snapshots, precise coordinates, precise location, tokens, secrets, names, emails, phone numbers, and payment data are not analytics fields.
- `custom_dimensions` accepts only bounded low-cardinality values that pass project/tier allowlists and redaction.

Analytics event fields may be derived from the same browser SDK primitives that produce debug breadcrumbs, such as normalized route keys, sanitized action selectors, session ids, and device context. The stored schemas remain separate: debug breadcrumbs and frontend exceptions stay in the debug event family and may feed failure bundles, while `analytics_event` envelopes feed analytics rollups, journey samples, opportunities, and AnalyticsBundle artifacts. Disabling, rejecting, or failing analytics processing must not remove or mutate debug event fields.

### Incident And Deploy Correlation Metadata

- `deploy_id` is retained as a bounded aggregate dimension and on the unique-rollup ledger so deploy comparison inputs do not require raw analytics scans.
- Analytics route-session subjects and debug-event `session_id` values use the same project-scoped SHA-256 subject hash. Optional `trace_id` values are also SHA-256 hashed before correlation metadata is persisted.
- `analytics_incident_correlations` stores only project/incident/event scope, service/environment, occurrence time, and nullable hashed session/trace identifiers. It does not retain raw session ids, raw trace ids, analytics payloads, URLs, or user identity.
- `analytics_incident_session_links` records idempotent incident-to-aggregate-route-session links. A separate `incident_route_session` unique-ledger kind ensures `analytics_route_rollups.linked_incident_sessions` counts each affected route session once even when several incident events or incidents match it.
- Correlation reconciles in either arrival order: a newly grouped incident links existing aggregate route sessions, while a newly inserted or correlation-enriched route session links existing incident correlations.
- Correlation metadata expires with the project aggregate-retention window. Project and incident deletion continue to cascade through the correlation tables.
- Debug incident grouping treats analytics correlation as fail-open enrichment. Correlation storage failures must not prevent incident persistence, bundle generation, alerts, or other existing debug behavior.

---

## 2b. AnalyticsBundleV1 Schema

AnalyticsBundle artifacts summarize an analysis unit such as a funnel dropoff, route-health issue, journey-friction pattern, feature-usage analysis, incident impact, deploy comparison, or conversion path. They are not generated per visit.

```json
{
  "schema_version": "analytics_bundle.v1",
  "bundle_type": "analytics",
  "analysis_kind": "usage_summary | route_health | funnel_dropoff | journey_friction | feature_usage | incident_impact | deploy_comparison | conversion_path",
  "project": {
    "project_id": "uuid",
    "service": "string | null",
    "environment": "string | null"
  },
  "analysis_window": {
    "from": "ISO8601",
    "to": "ISO8601",
    "granularity": "hour | day | week | month"
  },
  "summary": {
    "title": "string",
    "description": "string",
    "confidence": "low | medium | high",
    "severity": "low | medium | high"
  },
  "metrics": {
    "sessions_analyzed": "number",
    "affected_sessions": "number | null",
    "baseline": {},
    "current": {}
  },
  "segments": [],
  "journey_patterns": [],
  "representative_journeys": [],
  "linked_incidents": [],
  "linked_deploys": [],
  "recommendations": [],
  "redaction": {
    "rules_applied": [],
    "omitted_fields": []
  },
  "metadata": {
    "input_fingerprint": "sha256:<hex>"
  }
}
```

**Determinism rules:**

- Same analysis specification plus same rollup/sample/incident/deploy inputs must produce byte-identical deterministic evidence after stable serialization.
- Arrays must be sorted deterministically.
- Representative journeys must be selected through deterministic scoring and tie-breaking. Incident-impact candidates rank by correlation-backed affected-session reach; other candidates rank by unique-session reach, transition count, transition share, route transition, and sample ID. Hydrated records expose `selection_rank`, `selection_basis`, and aggregate-only selection counts so agents can interpret the evidence order.
- Generated representative journeys may be hydrated from retained redacted journey samples referenced by aggregate journey patterns. Incident-impact hydration additionally requires the sample's internal project-scoped correlation session hash to match an affected incident-session link, together with the service/environment, transition tag, bounded window, and completed unexpired artifact. Hydrated records must remain bounded, use a keyed timeline object for ordered steps, and must not add raw session IDs, raw user identifiers, raw text, URLs with query strings, object-storage keys, or unredacted analytics payloads.
- Wall-clock generation timing belongs in bundle-generation metadata rows, not in deterministic bundle evidence.

**Relationship to `BundleV1`:** `AnalyticsBundleV1` is a separate artifact schema. It does not replace failure or improvement `BundleV1` artifacts and must not be returned from incident failure bundle endpoints.

---

## 3. Event Payload Schemas

### 3.1 `backend_exception`

```json
{
  "name": "string",
  "message": "string",
  "stack": "string",
  "handled": "boolean",
  "request": { "method": "string", "path": "string", "query": {}, "headers": {}, "body": {} },
  "response": { "status_code": 0, "headers": {}, "body": {} },
  "runtime": {
    "version": "string",
    "platform": "string | null, optional",
    "arch": "string | null, optional",
    "pid": "number | null, optional",
    "cwd": "string | null, optional",
    "uptime_sec": "number | null, optional",
    "hostname": "string | null, optional",
    "thread_id": "string | number | null, optional",
    "framework_version": "string | null, optional",
    "memory": "{ rss, heap_total, heap_used, external, peak } | null, optional",
    "framework_extras": "object | null, optional"
  }
}
```

Backend SDKs should fill the optional runtime fields from safe process facts when available. SDKs must not include environment variables in this block.

### 3.2 `request_event`

```json
{
  "method": "string",
  "path": "string",
  "query": {},
  "headers": {},
  "body": {},
  "response_status": 0,
  "duration_ms": 0,
  "route_template": "string",
  "response_headers": {},
  "response_body": {}
}
```

### 3.3 `log_event`

```json
{
  "level": "string",
  "message": "string",
  "attributes": {}
}
```

### 3.4 `frontend_breadcrumb`

```json
{
  "breadcrumb_type": "route_change | click | form_submit | console_log | network_request",
  "route": "string",
  "data": {
    "url": "string",
    "method": "string",
    "status_code": 0,
    "duration_ms": 0,
    "caller_trace": ["function (file.ts:line:col)"],
    "response_body": {},
    "request_body": {},
    "response_headers": { "content-type": "application/json" },
    "response_content_length": 0
  }
}
```

Note: `data` fields shown above are for `network_request` breadcrumbs. Other breadcrumb types have their own data shapes.

### 3.5 `frontend_exception`

```json
{
  "name": "string",
  "message": "string",
  "stack": "string",
  "route": "string",
  "browser": { "name": "string", "version": "string" },
  "browser_event": {
    "kind": "window_error | resource_error",
    "message": "string | null",
    "file_name": "string | null",
    "line_number": "number | null",
    "column_number": "number | null",
    "target": {
      "tag_name": "string | null",
      "source_url": "string | null",
      "attributes": {
        "rel": "string",
        "as": "string",
        "type": "string",
        "media": "string",
        "cross_origin": "string",
        "async": true,
        "defer": false,
        "integrity_present": true
      }
    },
    "page": {
      "url": "string | null",
      "referrer": "string | null",
      "ready_state": "loading | interactive | complete | null",
      "visibility_state": "visible | hidden | prerender | unloaded | null"
    },
    "opaque": true
  },
  "rejection_reason": {
    "kind": "error | string | object | null | undefined | unknown",
    "name": "string",
    "message": "string",
    "preview": "string"
  },
  "device": {
    "user_agent": "string | null",
    "os": { "name": "string | null", "version": "string | null" },
    "device_type": "desktop | mobile | tablet | unknown",
    "screen": { "width": 0, "height": 0 },
    "viewport": { "width": 0, "height": 0 },
    "device_pixel_ratio": 2.0,
    "touch_capable": true,
    "language": "string | null",
    "connection_type": "string | null",
    "color_scheme_preference": "light | dark | no-preference | null"
  },
  "dom_context": { "mode": "lightweight", "html_excerpt": "string" }
}
```

`browser_event` is present when the Browser SDK captured the exception through a browser-native global hook such as `window` `error`. When `opaque` is `true`, the browser did not provide a usable JavaScript `Error` object; inspect `file_name`, `line_number`, `column_number`, `target.source_url`, optional technical `target.attributes`, or optional `page` lifecycle state for the best available source clue.

`rejection_reason` is present when the Browser SDK captured a global `unhandledrejection` event. It preserves a bounded, sanitized description of the original rejection reason so generic messages such as `Unhandled promise rejection` can be triaged without relying only on the fallback exception message.

### 3.6 `deploy_metadata`

```json
{
  "commit_sha": "string",
  "version": "string",
  "branch": "string",
  "environment": "string",
  "deployed_at": "ISO8601"
}
```

### 3.7 `probe_event`

```json
{
  "label": "string",
  "data": {},
  "activation_id": "uuid | null",
  "probe_label_pattern": "string"
}
```

`probe_event` is emitted in two scenarios: (1) **always-on flush** — when an error occurs, all probe ring buffers flush alongside the error event; in this case `activation_id` is `null`; (2) **remote-activated shipping** (paid tiers only) — when a remote activation matches the label, data ships independently with the `activation_id` set. Probe events are NOT fingerprinted or grouped into incidents. They are diagnostic context: if a probe event shares a `trace_id` or falls within the same time window + service as an incident, it is attached to the bundle as `context.probe_data[]`.

Probe input remains language-idiomatic and may be any serializable value, but the wire representation is always an object. Object/map input remains an object; scalar, `null`, and list/array input is wrapped as `{ "value": <redacted value> }`. The same rule applies to every inline `probe_data.items[].data` value so a buffered probe can never invalidate its parent exception.

---

## 4. Aggregate Suppression Event

Emitted by SDKs when duplicate suppression is active:

```json
{
  "event_type": "error_suppressed",
  "fingerprint": "string",
  "suppressed_count": 0,
  "window_seconds": 30,
  "first_seen": "ISO8601",
  "last_seen": "ISO8601"
}
```

An SDK may also emit a bounded aggregate for local queue pressure. It retains the required fields above and adds `reason: "queue_pressure"` plus a bounded `level` class such as `info`, `warning`, `error`, or `exception`. `suppressed_count` is the number omitted in that class. Consumers must treat these as operational counts, not separate application incidents.

---

## 5. Database Schema (PostgreSQL)

### 5.1 users

| Column     | Type        | Constraints            |
| ---------- | ----------- | ---------------------- |
| id         | uuid        | PK                     |
| email      | text        | UNIQUE NOT NULL        |
| name       | text        |                        |
| created_at | timestamptz | NOT NULL DEFAULT now() |
| updated_at | timestamptz | NOT NULL DEFAULT now() |

### 5.2 organizations

| Column             | Type        | Constraints             |
| ------------------ | ----------- | ----------------------- |
| id                 | uuid        | PK                      |
| name               | text        | NOT NULL                |
| plan               | text        | NOT NULL DEFAULT 'free' |
| stripe_customer_id | text        |                         |
| created_at         | timestamptz | NOT NULL DEFAULT now()  |
| updated_at         | timestamptz | NOT NULL DEFAULT now()  |

### 5.2a billing_checkout_attempts (local candidate)

One internal row per organization: `organization_id` (primary key, organization foreign key with cascade deletion), unique UUID `id`, `target_plan` (`solo`/`team`), fixed `parameters` JSON object, unique nullable `stripe_session_id`, and `created_at`. Migration `202610220001_add_billing_checkout_attempts` precedes runtime. Parameters contain existing billing routing/email when needed, never card data or credentials. Ambiguous attempts are retained, never rotated on age; exact provider-confirmed expiry or completed-terminal-subscription reconciliation fences retirement by attempt/session identity.

### 5.2b billing_subscription_operations (local candidate)

One internal row per organization: `organization_id` (primary key, organization foreign key with cascade deletion), unique UUID `id`, `subscription_id`, `customer_id`, `kind` (`upgrade`, `capacity_increase`, `capacity_schedule`, `capacity_cancel`, `plan_schedule`, `plan_cancel`), `intent` JSON object, nullable immutable `parameters` JSON object, nullable `resource_id` (invoice/schedule reference), `created_at`, and nullable `completed_at`. Migration `202610220002_add_billing_subscription_operations` follows the checkout migration and is required at readiness. Organization locking serializes claims; parameter/resource/completion writes fence by attempt ID. Prepared uncertain work remains reserved. Completed work can yield to the next explicit operation. `completed_at` also retires unprepared or provider-voided operations without erasing their revision. Plan-change quotes bind to that revision, checked atomically at claim; identical pending retries retain their identity. No card data or credentials are stored, and no age-based cleanup can discard uncertain charges. The later additive migration `202610220004_add_billing_plan_change_operations` expands accepted kinds while preserving existing reservations and earlier checksums. Prepared plan changes also retain their original signed quote for reload recovery, with no signing secret stored. All migrations precede activation; bootstrap remains empty-schema-only.

### 5.3 organization_members

| Column          | Type                       | Constraints                 |
| --------------- | -------------------------- | --------------------------- |
| organization_id | uuid                       | FK → organizations, CASCADE |
| user_id         | uuid                       | FK → users, CASCADE         |
| role            | text                       | NOT NULL DEFAULT 'owner'    |
| created_at      | timestamptz                | NOT NULL DEFAULT now()      |
| PK              | (organization_id, user_id) |                             |

### 5.4 projects

| Column              | Type                    | Constraints                   |
| ------------------- | ----------------------- | ----------------------------- |
| id                  | uuid                    | PK                            |
| organization_id     | uuid                    | FK → organizations, CASCADE   |
| name                | text                    | NOT NULL                      |
| slug                | text                    | NOT NULL                      |
| environment_default | text                    | NOT NULL DEFAULT 'production' |
| created_at          | timestamptz             | NOT NULL DEFAULT now()        |
| updated_at          | timestamptz             | NOT NULL DEFAULT now()        |
| UNIQUE              | (organization_id, slug) |                               |

### 5.5 project_tokens

| Column       | Type        | Constraints                                                                                                 |
| ------------ | ----------- | ----------------------------------------------------------------------------------------------------------- |
| id           | uuid        | PK                                                                                                          |
| project_id   | uuid        | FK → projects, CASCADE                                                                                      |
| token_hash   | text        | UNIQUE NOT NULL                                                                                             |
| label        | text        | NOT NULL                                                                                                    |
| last_used_at | timestamptz | Advances after successful active-token authentication; writes may be coalesced for high-frequency ingestion |
| created_at   | timestamptz | NOT NULL DEFAULT now()                                                                                      |
| revoked_at   | timestamptz |                                                                                                             |

### 5.5a member_tokens

| Column          | Type        | Constraints                                                                                               |
| --------------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| id              | uuid        | PK                                                                                                        |
| user_id         | uuid        | FK → users, CASCADE                                                                                       |
| organization_id | uuid        | FK → organizations, CASCADE                                                                               |
| token_hash      | text        | UNIQUE NOT NULL                                                                                           |
| label           | text        | NOT NULL                                                                                                  |
| last_used_at    | timestamptz | Advances after successful active-token authentication; writes may be coalesced for high-frequency API use |
| created_at      | timestamptz | NOT NULL DEFAULT now()                                                                                    |
| revoked_at      | timestamptz |                                                                                                           |

### 5.5b project_invites

| Column             | Type                       | Constraints                                       |
| ------------------ | -------------------------- | ------------------------------------------------- |
| id                 | uuid                       | PK                                                |
| project_id         | uuid                       | FK → projects, CASCADE                            |
| email              | text                       | NOT NULL                                          |
| role               | text                       | NOT NULL                                          |
| invited_by_user_id | uuid                       | FK → users                                        |
| invite_token_hash  | text                       | UNIQUE NOT NULL                                   |
| accepted_at        | timestamptz                |                                                   |
| canceled_at        | timestamptz                |                                                   |
| expires_at         | timestamptz                | NOT NULL                                          |
| created_at         | timestamptz                | NOT NULL DEFAULT now()                            |
| UNIQUE             | (project_id, lower(email)) | WHERE accepted_at IS NULL AND canceled_at IS NULL |

### 5.5c oauth_identities

| Column           | Type                         | Constraints         |
| ---------------- | ---------------------------- | ------------------- |
| id               | uuid                         | PK                  |
| provider         | text                         | NOT NULL            |
| provider_user_id | text                         | NOT NULL            |
| user_id          | uuid                         | FK → users, CASCADE |
| created_at       | timestamptz                  |                     |
| updated_at       | timestamptz                  |                     |
| UNIQUE           | (provider, provider_user_id) |                     |
| INDEX            | (user_id, provider)          |                     |

### 5.5d oauth_authorization_grants (OpenAI Hosted MCP)

This additive table is implemented by the ordered `202608300001_add_openai_oauth_records` forward migration and the empty-schema bootstrap. Production still must apply and verify that migration before enabling OAuth/MCP code that depends on it.

| Column                 | Type                                            | Constraints                                                                            |
| ---------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| id                     | uuid                                            | PK                                                                                     |
| user_id                | uuid                                            | FK → users, CASCADE; NOT NULL                                                          |
| organization_id        | uuid                                            | FK → organizations, CASCADE; NOT NULL                                                  |
| client_id              | text                                            | NOT NULL; exact validated CIMD URL, initially `https://chatgpt.com/oauth/client.json`  |
| resource               | text                                            | NOT NULL CHECK (`resource = 'https://mcp.debugbundle.com'`)                            |
| scopes                 | text[]                                          | NOT NULL; non-empty subset of the eight frozen scopes, normalized/sorted/no duplicates |
| provider_grant_id_hash | text                                            | UNIQUE NOT NULL; HMAC lookup binding to the encrypted provider record                  |
| consented_at           | timestamptz                                     | NOT NULL                                                                               |
| expires_at             | timestamptz                                     | NOT NULL; initial active grant horizon 30 days                                         |
| revoked_at             | timestamptz                                     |                                                                                        |
| revocation_reason      | text                                            | bounded enum-like application value; no user text                                      |
| created_at             | timestamptz                                     | NOT NULL DEFAULT now()                                                                 |
| updated_at             | timestamptz                                     | NOT NULL DEFAULT now()                                                                 |
| INDEX                  | (user_id, organization_id, client_id, resource) | Active-grant lookup                                                                    |
| INDEX                  | (expires_at, id)                                | Bounded active-expiry processing                                                       |
| INDEX                  | (revoked_at, id)                                | Bounded physical-retention cleanup                                                     |

Rules:

- A grant binds exactly one user, organization, validated OpenAI client, resource, and scope set. It never stores email, member-token plaintext/hash, project-token plaintext/hash, customer payloads, or consent-page prose.
- The eight frozen values are `openid`, `email`, `debugbundle:projects:read`, `debugbundle:incidents:read`, `debugbundle:artifacts:read`, `debugbundle:improvements:read`, `debugbundle:analytics:read`, and `debugbundle:health:read`; adding a scope requires the independent reviewed plugin-version process but no schema migration because scopes remain normalized text values.
- Account suspension/deletion, membership removal, explicit revocation, refresh-family reuse, or signing-key security response must make the grant unusable immediately.
- Expired or revoked rows are physically deleted after 90 days, subject to the approved audit-evidence boundary. Required security evidence remains in normal bounded auth audit records, not in live credential tables.

### 5.5e oauth_authorization_codes (OpenAI Hosted MCP)

| Column                | Type              | Constraints                                                             |
| --------------------- | ----------------- | ----------------------------------------------------------------------- |
| id                    | uuid              | PK                                                                      |
| grant_id              | uuid              | FK → oauth_authorization_grants, CASCADE; NOT NULL                      |
| user_id               | uuid              | FK → users, CASCADE; NOT NULL; immutable binding snapshot               |
| organization_id       | uuid              | FK → organizations, CASCADE; NOT NULL; immutable binding snapshot       |
| code_hash             | text              | UNIQUE NOT NULL; plaintext returned once and never persisted            |
| client_id             | text              | NOT NULL; exact validated CIMD URL                                      |
| redirect_uri          | text              | NOT NULL; exact `https://chatgpt.com/connector_platform_oauth_redirect` |
| resource              | text              | NOT NULL CHECK (`resource = 'https://mcp.debugbundle.com'`)             |
| scopes                | text[]            | NOT NULL; normalized/sorted/no duplicates                               |
| code_challenge        | text              | NOT NULL                                                                |
| code_challenge_method | text              | NOT NULL CHECK (`code_challenge_method = 'S256'`)                       |
| issued_at             | timestamptz       | NOT NULL DEFAULT now()                                                  |
| expires_at            | timestamptz       | NOT NULL; exactly five minutes after issue                              |
| consumed_at           | timestamptz       | Single-use marker                                                       |
| INDEX                 | (expires_at, id)  | Expiry and physical-retention cleanup                                   |
| INDEX                 | (consumed_at, id) | Consumed-code physical-retention cleanup                                |

Rules:

- Code exchange is atomic: hash match, unused state, expiry, client, redirect, resource, scope, and PKCE verifier checks succeed in the same transaction that sets `consumed_at`.
- Consumed or expired rows are physically deleted after 24 hours. Failed exchange attempts never restore usability.

### 5.5f oauth_refresh_tokens (OpenAI Hosted MCP)

| Column               | Type                                  | Constraints                                                             |
| -------------------- | ------------------------------------- | ----------------------------------------------------------------------- |
| id                   | uuid                                  | PK                                                                      |
| grant_id             | uuid                                  | FK → oauth_authorization_grants, CASCADE; NOT NULL                      |
| family_id            | uuid                                  | NOT NULL                                                                |
| parent_token_id      | uuid                                  | FK → oauth_refresh_tokens, SET NULL                                     |
| replacement_token_id | uuid                                  | FK → oauth_refresh_tokens, SET NULL                                     |
| token_hash           | text                                  | UNIQUE NOT NULL; plaintext returned once and never persisted            |
| client_id            | text                                  | NOT NULL; exact validated CIMD URL                                      |
| resource             | text                                  | NOT NULL CHECK (`resource = 'https://mcp.debugbundle.com'`)             |
| scopes               | text[]                                | NOT NULL; normalized/sorted/no duplicates; cannot exceed grant          |
| issued_at            | timestamptz                           | NOT NULL DEFAULT now()                                                  |
| expires_at           | timestamptz                           | NOT NULL; exactly 30 days after issue                                   |
| used_at              | timestamptz                           | Set atomically on rotation                                              |
| revoked_at           | timestamptz                           |                                                                         |
| revocation_reason    | text                                  | bounded enum-like application value; no user text                       |
| reuse_detected_at    | timestamptz                           | Set when a used/replaced token is presented again                       |
| INDEX                | (grant_id, family_id, issued_at DESC) | Family/current-token lookup                                             |
| INDEX                | (expires_at, id)                      | Expiry and physical-retention cleanup                                   |
| INDEX                | (revoked_at, id)                      | Revoked-history cleanup                                                 |
| UNIQUE               | (family_id)                           | Partial: at most one row where `used_at IS NULL AND revoked_at IS NULL` |

Rules:

- Rotation atomically marks the presented token used and creates its replacement. Reuse revokes the complete family and backing grant before any new access token can be issued.
- Expired/revoked/non-current refresh history is physically deleted after 30 days. The current active family is never deleted by retention cleanup.
- JWT access tokens are not stored. Their backing grant is checked on every MCP request so revocation does not wait for the exact 12-minute token expiry.

### 5.5g oauth_provider_artifacts (OpenAI Hosted MCP)

`oidc-provider` requires durable records for protocol models that do not map one-to-one to the product grant/code/refresh tables. The accepted library decision therefore adds this encrypted adapter table in the same ordered migration.

| Column           | Type                                  | Constraints                                                     |
| ---------------- | ------------------------------------- | --------------------------------------------------------------- |
| model            | text                                  | PK part; allowlisted `oidc-provider` model name                 |
| provider_id_hash | text                                  | PK part; HMAC-SHA-256 lookup value, never plaintext provider ID |
| payload          | jsonb                                 | NOT NULL; versioned integration-secret ciphertext envelope      |
| grant_id_hash    | text                                  | Optional HMAC lookup for grant revocation                       |
| session_uid_hash | text                                  | Optional unique HMAC lookup for interaction/session UID         |
| user_code_hash   | text                                  | Optional unique HMAC lookup for user-code models                |
| expires_at       | timestamptz                           | NOT NULL; provider-supplied model expiry                        |
| consumed_at      | timestamptz                           | Atomic provider consumption marker                              |
| created_at       | timestamptz                           | NOT NULL DEFAULT now()                                          |
| updated_at       | timestamptz                           | NOT NULL DEFAULT now()                                          |
| INDEX            | (grant_id_hash, expires_at)           | Grant revoke/expiry lookup                                      |
| INDEX            | (expires_at, model, provider_id_hash) | Bounded expiry cleanup                                          |

Rules:

- Provider IDs, grant IDs, session UIDs, and user codes are never stored in plaintext; category-separated HMAC values support exact lookup.
- Provider `Grant` rows set `grant_id_hash` from their own provider ID so normalized revocation deletes the provider grant atomically with its dependent artifacts. A legacy row without that index remains physically retained only until its bounded expiry, but `Grant.find` requires a current non-revoked normalized binding and therefore treats the legacy row as authorization-inert immediately.
- `payload` is encrypted before persistence and must fail closed when its version/key/ciphertext is invalid.
- Adapter writes mirror authorization code and refresh-family state into the normalized tables in the same transaction where supported. A mirror/binding failure aborts the provider write.
- Provider artifacts expire with their protocol model and are deleted by bounded indexed cleanup. They are implementation records, not an alternate customer-data or authorization surface.

### OpenAI OAuth Cleanup And Audit Contract

- Cleanup runs through the existing worker/maintenance mechanism; it adds no always-on process.
- Every transaction handles at most 500 rows, selects through the expiry/revocation indexes, is idempotent and retry-safe, and records only table/category counts and duration.
- Cleanup tests must prove that active grants, unconsumed non-expired codes, and the current refresh-family token survive.
- OAuth/reviewer security audit actions use the existing auth audit surface with bounded action/reason codes and actor/client/grant identifiers. They never contain codes, tokens, assertions, email, tool arguments/results, or customer payloads.
- Signing keys and reviewer credentials live in hosted secret/config ownership, not these tables, source control, build artifacts, logs, or the plugin package.

### OpenAI Connection Management Projection

The signed-in Settings projection is derived from `oauth_authorization_grants` joined to the exact current organization. It is not a separate table and does not persist display state.

- List queries require both `user_id` and `organization_id`, are capped at 100 newest-first rows, and return only grant UUID, fixed public client name, organization name, allowlisted product scopes, consent/expiry/revocation timestamps, and derived active/expired/revoked status.
- The web projection presents active rows immediately and keeps retained expired/revoked rows in a collapsed connection-history disclosure. It does not persist a separate display state or delete credential records early; history disappears through the bounded physical-retention cleanup above.
- Identity scopes are not presented as product-data permissions. Unknown or future stored scopes are excluded until a reviewed public contract adds them.
- User revocation requires the exact grant UUID, user, and organization in one database statement. It sets the grant's bounded `user_revoked` reason, revokes every remaining normalized refresh token, and deletes the provider protocol artifacts bound by the same HMAC grant lookup without deleting DebugBundle customer data.
- Provider replacement/revocation resolves only through the HMAC provider-grant binding and revokes the same normalized grant/refresh family. Missing or already-inaccessible grants do not disclose cross-tenant existence.
- Revocation audit records use the existing bounded audit store. Credential material, provider IDs, scope-toggle analytics, customer content, and raw interaction data are never written to the audit payload.

### 5.6 services

`service_definition_id` is an additive stable logical-service reference. Existing
`id`/public `service_id` continues to identify the environment-specific instance.
`service_definitions` owns `id`, canonical `project_id`, immutable
`origin_project_id`/`input_name` lineage, unique `(project_id,name)`, optional
`description`, `repository_url`, `repository_root`, and creation/update times.
An installed predecessor's instance inserts acquire the link at the database
boundary; no SDK upgrade is required. The real forward migration is
`202611030001_add_service_definitions`; dependent API/worker readiness requires
its checksum. Bootstrap only creates the final empty schema. Consolidation
contracts and outstanding qualification are in `spec/project-service-consolidation.md`.

The companion consolidation migration `202611030002_add_project_consolidation`
also adds `availability_checks.service_definition_id` (nullable FK to logical
services, RESTRICT), with exact configured-name backfill and origin validation.
Health results, rollups and check project IDs stay original. Analytics funnel
definitions and bundle generations add immutable `scope_origin_ids uuid[]`;
historical NULL means original project only. Weekly deliveries use the same
snapshot convention. `weekly_report_channel_aliases` retains and flattens
equivalent schedule identities and the originating operation reference. Weekly
channel deletion sets historical delivery channel IDs to NULL rather than deleting
accepted claims. All final bootstrap columns/functions are created directly;
existing databases receive these additions only through the forward migration.

| Column      | Type                            | Constraints                   |
| ----------- | ------------------------------- | ----------------------------- |
| id          | uuid                            | PK                            |
| project_id  | uuid                            | FK → projects, CASCADE        |
| name        | text                            | NOT NULL                      |
| runtime     | text                            |                               |
| framework   | text                            |                               |
| environment | text                            | NOT NULL DEFAULT 'production' |
| created_at  | timestamptz                     | NOT NULL DEFAULT now()        |
| updated_at  | timestamptz                     | NOT NULL DEFAULT now()        |
| UNIQUE      | (project_id, name, environment) |                               |

### 5.7 deployments

| Column      | Type        | Constraints             |
| ----------- | ----------- | ----------------------- |
| id          | uuid        | PK                      |
| project_id  | uuid        | FK → projects, CASCADE  |
| service_id  | uuid        | FK → services, SET NULL |
| environment | text        | NOT NULL                |
| commit_sha  | text        |                         |
| version     | text        |                         |
| branch      | text        |                         |
| deployed_at | timestamptz | NOT NULL                |
| metadata    | jsonb       | NOT NULL DEFAULT '{}'   |

### 5.8 incidents

| Column                  | Type        | Constraints                |
| ----------------------- | ----------- | -------------------------- |
| id                      | uuid        | PK                         |
| project_id              | uuid        | FK → projects, CASCADE     |
| service_id              | uuid        | FK → services, SET NULL    |
| environment             | text        | NOT NULL                   |
| fingerprint             | text        | NOT NULL                   |
| fingerprint_version     | text        | NOT NULL DEFAULT 'v1'      |
| title                   | text        | NOT NULL                   |
| severity                | text        | NOT NULL DEFAULT 'medium'  |
| status                  | text        | NOT NULL DEFAULT 'open'    |
| first_seen_at           | timestamptz | NOT NULL                   |
| last_seen_at            | timestamptz | NOT NULL                   |
| occurrence_count        | integer     | NOT NULL DEFAULT 1         |
| affected_users_estimate | integer     |                            |
| latest_deployment_id    | uuid        | FK → deployments, SET NULL |
| spike_detected_at       | timestamptz |                            |
| resolved_at             | timestamptz |                            |
| resolved_by_member_id   | uuid        | FK → users, SET NULL       |
| regressed_at            | timestamptz |                            |
| matched_fields          | text[]      |                            |
| bundle_object_key       | text        |                            |
| reproduction_object_key | text        |                            |
| created_at              | timestamptz | NOT NULL DEFAULT now()     |
| updated_at              | timestamptz | NOT NULL DEFAULT now()     |

**Status values:** `open`, `resolved`, `regressed`

**Rolling frequency counters:** Occurrence rates (1m, 5m, 1h, 24h sliding windows) are tracked in Redis sorted sets for real-time spike detection. The `occurrence_count` column is the authoritative durable total. Frequency snapshots are periodically persisted to Postgres (default every 60s) for counter recovery after Redis restart.

The worker's in-memory snapshot-throttling cache holds at most 10,000 incident IDs, ordered by successful persistence. Evicting the oldest entry can cause an additional snapshot write, but does not evict Redis counters or durable incident data. The existing timestamp guard prevents an older snapshot from replacing a newer persisted snapshot. This is an internal resource bound, not a schema or public interface change.

| Column                            | Type             | Constraints |
| --------------------------------- | ---------------- | ----------- |
| frequency_occurrences_1m          | integer          |             |
| frequency_occurrences_5m          | integer          |             |
| frequency_occurrences_1h          | integer          |             |
| frequency_occurrences_24h         | integer          |             |
| frequency_baseline_1h_per_5m      | double precision |             |
| frequency_spike_ratio_5m_to_1h    | double precision |             |
| frequency_has_sufficient_baseline | boolean          |             |
| frequency_is_spiking              | boolean          |             |
| frequency_snapshot_at             | timestamptz      |             |

**Occurrence sampling (FR-GRP-07):** Raw events are stored in S3-compatible object storage at ingestion. The `incident_events` junction table references all occurrences. Retention is evaluated at write time by `recordIncidentEventRetention`: each event is assigned boolean retention reasons (`retain_first`, `retain_latest`, `retain_after_deploy`, `retain_highest_severity`, `retain_deploy_metadata`). An event is sampled (`is_sampled = true`) when it holds at least one retention reason. When a new event displaces a previously retained event (e.g. a new "latest" replaces the old "latest"), the displaced event's raw S3 blob is deleted and its `is_sampled` flag is cleared. Bundle assembly queries only `is_sampled = true` events via `listIncidentEventReferences`.

**Indexes:**

- `incidents_project_last_seen_idx` on (project_id, last_seen_at DESC)
- `incidents_project_env_service_fingerprint_idx` UNIQUE on (project_id, environment, service_id, fingerprint)
- `incidents_status_idx` on (project_id, status)

### 5.8a availability_checks

| Column                    | Type        | Constraints                                                            |
| ------------------------- | ----------- | ---------------------------------------------------------------------- |
| id                        | uuid        | PK                                                                     |
| project_id                | uuid        | FK → projects, CASCADE                                                 |
| created_by_user_id        | uuid        | FK → users, SET NULL                                                   |
| name                      | text        | NOT NULL                                                               |
| url                       | text        | NOT NULL                                                               |
| method                    | text        | NOT NULL, CHECK IN (`GET`, `HEAD`)                                     |
| expected_status_min       | integer     | NOT NULL DEFAULT `200`, CHECK `100..599`                               |
| expected_status_max       | integer     | NOT NULL DEFAULT `399`, CHECK `100..599`                               |
| timeout_ms                | integer     | NOT NULL DEFAULT `2500`, CHECK `500..5000`                             |
| interval_seconds          | integer     | NOT NULL, CHECK `>= 30`                                                |
| failure_threshold         | integer     | NOT NULL DEFAULT `3`, CHECK `1..10`                                    |
| recovery_threshold        | integer     | NOT NULL DEFAULT `2`, CHECK `1..10`                                    |
| environment               | text        | NOT NULL DEFAULT `production`                                          |
| service_name              | text        |                                                                        |
| enabled                   | boolean     | NOT NULL DEFAULT `true`                                                |
| status                    | text        | NOT NULL DEFAULT `unknown`, CHECK IN (`unknown`, `passing`, `failing`) |
| consecutive_failures      | integer     | NOT NULL DEFAULT `0`                                                   |
| consecutive_successes     | integer     | NOT NULL DEFAULT `0`                                                   |
| linked_incident_id        | uuid        | FK → incidents, SET NULL                                               |
| last_checked_at           | timestamptz |                                                                        |
| next_check_at             | timestamptz |                                                                        |
| claimed_at                | timestamptz |                                                                        |
| last_result_status        | text        | nullable result-status enum                                            |
| last_result_http_status   | integer     |                                                                        |
| last_result_error_kind    | text        |                                                                        |
| last_result_error_message | text        |                                                                        |
| last_result_duration_ms   | integer     |                                                                        |
| deleted_at                | timestamptz | Soft-delete marker for future status-history surfaces                  |
| created_at                | timestamptz | NOT NULL DEFAULT now()                                                 |
| updated_at                | timestamptz | NOT NULL DEFAULT now()                                                 |

**Indexes:**

- `availability_checks_project_created_idx` on `(project_id, created_at DESC)`
- `availability_checks_due_idx` on `(next_check_at, project_id)`
- `availability_checks_claimed_idx` on `(claimed_at)`

### 5.8b availability_check_results

| Column           | Type        | Constraints                                                                                                                                                               |
| ---------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id               | uuid        | PK                                                                                                                                                                        |
| check_id         | uuid        | FK → availability_checks, CASCADE                                                                                                                                         |
| project_id       | uuid        | FK → projects, CASCADE                                                                                                                                                    |
| started_at       | timestamptz | NOT NULL                                                                                                                                                                  |
| completed_at     | timestamptz | NOT NULL                                                                                                                                                                  |
| duration_ms      | integer     | NOT NULL                                                                                                                                                                  |
| status           | text        | NOT NULL, CHECK IN (`success`, `http_status_mismatch`, `timeout`, `dns_error`, `tls_error`, `connection_error`, `redirect_blocked`, `security_blocked`, `internal_error`) |
| http_status      | integer     |                                                                                                                                                                           |
| error_kind       | text        |                                                                                                                                                                           |
| error_message    | text        |                                                                                                                                                                           |
| redirect_count   | integer     | NOT NULL DEFAULT `0`                                                                                                                                                      |
| checked_url_host | text        | NOT NULL                                                                                                                                                                  |
| checked_url_path | text        | NOT NULL                                                                                                                                                                  |
| final_url        | text        | NOT NULL                                                                                                                                                                  |
| created_at       | timestamptz | NOT NULL DEFAULT now()                                                                                                                                                    |

Detailed execution history is retained for 30 days and then purged by retention cleanup. Response bodies and raw resolved IP addresses are intentionally not stored.
`internal_error` records an unverified failure of the DebugBundle monitor. It does not establish customer endpoint health and does not advance availability incident thresholds.

**Indexes:**

- `availability_check_results_check_started_idx` on `(check_id, started_at DESC)`
- `availability_check_results_project_started_idx` on `(project_id, started_at DESC)`

### 5.8c availability_check_daily_rollups

| Column            | Type              | Constraints                                                                 |
| ----------------- | ----------------- | --------------------------------------------------------------------------- |
| id                | uuid              | PK                                                                          |
| check_id          | uuid              | FK → availability_checks, CASCADE                                           |
| project_id        | uuid              | FK → projects, CASCADE                                                      |
| day               | date              | NOT NULL                                                                    |
| state             | text              | NOT NULL, CHECK IN (`unknown`, `operational`, `degraded`, `down`, `paused`) |
| total_checks      | integer           | NOT NULL DEFAULT `0`                                                        |
| successful_checks | integer           | NOT NULL DEFAULT `0`                                                        |
| failed_checks     | integer           | NOT NULL DEFAULT `0`                                                        |
| degraded_checks   | integer           | NOT NULL DEFAULT `0`                                                        |
| avg_duration_ms   | integer           |                                                                             |
| first_checked_at  | timestamptz       |                                                                             |
| last_checked_at   | timestamptz       |                                                                             |
| downtime_seconds  | integer           | NOT NULL DEFAULT `0`                                                        |
| incident_ids      | uuid[]            | NOT NULL DEFAULT empty array                                                |
| created_at        | timestamptz       | NOT NULL DEFAULT now()                                                      |
| updated_at        | timestamptz       | NOT NULL DEFAULT now()                                                      |
| UNIQUE            | `(check_id, day)` |

Daily rollups are retained for at least 30 days so project status-history surfaces can be layered on later without reshaping the data model.
The counters and uptime denominator include only verified endpoint outcomes. Monitor-internal errors remain in raw results but do not create or advance a customer daily rollup.

**Index:** `availability_check_daily_rollups_project_day_idx` on `(project_id, day DESC)`

### 5.9 incident_events

| Column                  | Type                    | Constraints             |
| ----------------------- | ----------------------- | ----------------------- |
| incident_id             | uuid                    | FK → incidents, CASCADE |
| event_id                | uuid                    | NOT NULL                |
| event_type              | text                    | NOT NULL                |
| event_class             | text                    | NOT NULL                |
| occurred_at             | timestamptz             | NOT NULL                |
| is_sampled              | boolean                 | NOT NULL DEFAULT false  |
| retain_first            | boolean                 | NOT NULL DEFAULT false  |
| retain_latest           | boolean                 | NOT NULL DEFAULT false  |
| retain_after_deploy     | boolean                 | NOT NULL DEFAULT false  |
| retain_highest_severity | boolean                 | NOT NULL DEFAULT false  |
| retain_deploy_metadata  | boolean                 | NOT NULL DEFAULT false  |
| severity_rank           | integer                 | NOT NULL DEFAULT 0      |
| PK                      | (incident_id, event_id) |                         |

`event_class` values: `incident_signal`, `context_signal`, `operational_signal`. Assigned by event-normalizer, immutable after write (INV-15). Used by billing-store to filter Free-tier event counts (`WHERE event_class = 'incident_signal'`).

**Index:** `incident_events_incident_sampled_idx` on (incident_id, is_sampled, occurred_at ASC, event_id ASC)

### 5.10 alert_rules

| Column                  | Type        | Constraints                                                                                      |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| id                      | uuid        | PK                                                                                               |
| project_id              | uuid        | FK → projects, CASCADE                                                                           |
| created_by_user_id      | uuid        | NOT NULL, FK → users                                                                             |
| service_id              | uuid        | FK → services, CASCADE                                                                           |
| channel                 | text        | NOT NULL                                                                                         |
| condition_type          | text        | NOT NULL                                                                                         |
| severity_min            | text        |                                                                                                  |
| cooldown_seconds        | integer     | NOT NULL DEFAULT 0                                                                               |
| config                  | jsonb       | NOT NULL DEFAULT '{}'                                                                            |
| signing_secret          | text        | Internal per-rule HMAC key; nullable for non-webhook rules and legacy rows awaiting provisioning |
| webhook_payload_version | smallint    | NOT NULL DEFAULT 0, CHECK IN (0, 1)                                                              |
| is_enabled              | boolean     | NOT NULL DEFAULT true                                                                            |
| created_at              | timestamptz | NOT NULL DEFAULT now()                                                                           |
| updated_at              | timestamptz | NOT NULL DEFAULT now()                                                                           |

Migration `202609250002_version_alert_webhook_payloads` preserves legacy custom webhook JSON with version 0 and marks existing explicitly signed rules as version 1. Every custom alert webhook is signed; eligible legacy rules atomically acquire a stable per-rule key before delivery. Explicit key creation or rotation selects version 1 with group references. Provider-native Slack/Discord requests retain their existing formats. Keys are excluded from ordinary management and group-read responses; explicit creation/rotation reveals the key once.

### 5.10a alert_deliveries

| Column           | Type                                | Constraints                         |
| ---------------- | ----------------------------------- | ----------------------------------- |
| id               | uuid                                | PK                                  |
| alert_id         | uuid                                | NOT NULL, FK → alert_rules, CASCADE |
| project_id       | uuid                                | NOT NULL, FK → projects, CASCADE    |
| incident_id      | uuid                                | NOT NULL, FK → incidents, CASCADE   |
| condition_type   | text                                | NOT NULL                            |
| dedupe_key       | text                                | NOT NULL                            |
| notification_key | text                                | NOT NULL DEFAULT ''                 |
| channel          | text                                | NOT NULL                            |
| status           | text                                | NOT NULL                            |
| payload          | jsonb                               | NOT NULL                            |
| last_error       | text                                |                                     |
| delivered_at     | timestamptz                         |                                     |
| created_at       | timestamptz                         | NOT NULL DEFAULT now()              |
| updated_at       | timestamptz                         | NOT NULL DEFAULT now()              |
| UNIQUE           | (alert_id, incident_id, dedupe_key) |                                     |

These rows represent immediate non-email alert sends. Email alerts use the digest queue below so bursty incidents can be aggregated before transport delivery.
Exact replay idempotency still keys on `(alert_id, incident_id, dedupe_key)`. Optional cooldown suppression uses `(alert_id, notification_key)` plus recent delivery history and does not merge incidents.

Opaque browser resource incidents retain per-resource notification identities and use a separate optional `coalescing_key` in `alert_deliveries`. This hashed key includes project/service/environment/session, page origin/path, resource host, interruption class and a fixed ten-second capture-time bucket. Alert evaluation scopes the burst key by severity so escalation is not suppressed by a lower-severity delivery. Immediate channels must pass both the existing configured cooldown and the burst check; the burst key remains effective through worker backlog rather than expiring with delivery wall-clock time. Distinct lifecycle transitions and later capture-time buckets remain eligible when configured cooldown permits. Database transactions lock before the suppression read snapshot. Email retains distinct per-incident items in the project/recipient digest. Email `config.aggregation_window_seconds` accepts 1–300 seconds, default 10. Immediate-channel `config.cooldown_scope` accepts `incident` (default) or `project`; project scope remains isolated to the selected rule, environment and severity. No raw session identifier or page query is stored in a notification key.

`browser_recovery_events` is an internal reference index introduced by migration `202609220001_add_browser_recovery_context`: `event_id` UUID primary key, cascading `project_id`, `service_name`, `environment`, `kind` (`resource` or `recovery`), `occurred_at`, nullable project-scoped `session_hash`/`trace_hash` (at least one required), and `expires_at`. Expiry is at most seven days after the earlier of capture and insertion. No request payload, URL or raw correlation value is stored. Scheduled retention prunes bounded batches; project deletion cascades. Indexes support scoped time-window reads and expiry. Requests and standalone network breadcrumbs can be indexed even when classified as context.

### Typed evidence indexes (unreleased candidate)

Forward migration `202610260001_add_typed_evidence_context` adds two separate
tables without changing `browser_recovery_events` or rewriting historical data:

- `evidence_ingestion_receipts`: composite primary key `(project_id, event_id)`,
  cascading project FK, capture time, immutable first receipt time, protected
  canonical payload SHA-256, diagnostic flag and expiry. Its expiry index supports
  bounded cleanup. A reused identity with changed protected bytes is rejected;
  replay cannot refresh admission time. Ordinary legacy events need no receipt.
- `evidence_context_events`: event UUID primary key, cascading project FK,
  service/environment, kind (`failure`, `resource_observation`, `recovery`), capture
  and first receipt times, failure/scope hashes, scope kind (`page`, `operation`),
  nullable session/trace/attempt hashes, expiry and `is_retained` (default true).
  Page scope requires a session hash. Scope/time and expiry indexes support bounded
  association and cleanup. Reference hashes are project-domain-separated; no raw
  correlation identifiers or payloads belong in this index.

The same migration adds nullable `capture_policies.capture_diagnostic_context`.
Resolved minimal policy disables it; balanced/investigative permit locally opted-in
diagnostics. Context remains subject to existing policy, metering and retention.
Association, immutable receipts and expiry follow FR-EVID-05–07 and the canonical
storage definitions in `packages/storage/src/evidence-context-schema.ts`.
Local CLI `.debugbundle/local/evidence-receipts.json` independently retains each
diagnostic event's first `received_at` and protected canonical `payload_hash`.
Processing-state loss cannot reset either identity. Timestamp-only entries remain
readable and bind the first available protected payload without renewing receipt
time; missing historical hashes do not prove historical byte identity. Malformed
durable receipts fail closed. Reordered JSON keys retain the same payload hash.
Bootstrap mirrors these tables only for an empty database. Run the ordered,
checksum-validated migration before activating API/worker code; readiness refuses
missing migrations. Rollback must retain the tables and an accepting reader while
new producers remain installed. An older strict-ledger runtime may reject the new
migration, so qualify the exact rollback runtime as described in the
[self-host update procedure](../deploy/selfhost/README.md).

### 5.10b alert_email_digests

| Column          | Type        | Constraints                      |
| --------------- | ----------- | -------------------------------- |
| id              | uuid        | PK                               |
| project_id      | uuid        | NOT NULL, FK → projects, CASCADE |
| recipient       | text        | NOT NULL                         |
| status          | text        | NOT NULL                         |
| next_attempt_at | timestamptz |                                  |
| claimed_at      | timestamptz |                                  |
| last_error      | text        |                                  |
| delivered_at    | timestamptz |                                  |
| created_at      | timestamptz | NOT NULL DEFAULT now()           |
| updated_at      | timestamptz | NOT NULL DEFAULT now()           |

Pending email digests aggregate for a fixed 10-second window per `(project_id, recipient)` before the worker claims them for send.
The worker loads a severity-prioritized sample of at most 25 digest matches plus the exact distinct-incident count for rendering. The email reports omitted incidents and links to the project's incident list. All accepted digest item rows remain stored; this render bound does not cap pending database membership.
A claimed digest whose scheduler stopped before durable enqueue becomes claimable again after ten minutes. Once enqueued, its durable delivery job retries a failed provider attempt with bounded backoff against the same digest ID; a timed-out provider may have accepted the first attempt, so email delivery is at-least-once. Failure diagnostics store a bounded internal code rather than provider exception text.

### 5.10c alert_email_digest_items

| Column           | Type                                | Constraints                                 |
| ---------------- | ----------------------------------- | ------------------------------------------- |
| id               | uuid                                | PK                                          |
| digest_id        | uuid                                | NOT NULL, FK → alert_email_digests, CASCADE |
| alert_id         | uuid                                | NOT NULL, FK → alert_rules, CASCADE         |
| project_id       | uuid                                | NOT NULL, FK → projects, CASCADE            |
| incident_id      | uuid                                | NOT NULL, FK → incidents, CASCADE           |
| condition_type   | text                                | NOT NULL                                    |
| dedupe_key       | text                                | NOT NULL                                    |
| notification_key | text                                | NOT NULL DEFAULT ''                         |
| payload          | jsonb                               | NOT NULL                                    |
| created_at       | timestamptz                         | NOT NULL DEFAULT now()                      |
| UNIQUE           | (alert_id, incident_id, dedupe_key) |                                             |

Digest-item notification keys follow the same cooldown semantics as immediate deliveries so repeated email notifications can be suppressed without changing per-incident digest dedupe.

### 5.11 agent_webhooks

| Column      | Type        | Constraints            |
| ----------- | ----------- | ---------------------- |
| id          | uuid        | PK                     |
| project_id  | uuid        | FK → projects, CASCADE |
| url         | text        | NOT NULL               |
| secret_hash | text        | NOT NULL               |
| events      | text[]      |                        |
| filters     | jsonb       | NOT NULL DEFAULT '{}'  |
| is_enabled  | boolean     | NOT NULL DEFAULT true  |
| created_at  | timestamptz | NOT NULL DEFAULT now() |
| updated_at  | timestamptz | NOT NULL DEFAULT now() |

### 5.12 webhook_deliveries

| Column             | Type        | Constraints                  |
| ------------------ | ----------- | ---------------------------- |
| id                 | uuid        | PK                           |
| webhook_id         | uuid        | FK → agent_webhooks, CASCADE |
| event_name         | text        | NOT NULL                     |
| target_url         | text        | NOT NULL                     |
| attempt_count      | integer     | NOT NULL DEFAULT 0           |
| last_response_code | integer     |                              |
| status             | text        | NOT NULL DEFAULT 'pending'   |
| created_at         | timestamptz | NOT NULL DEFAULT now()       |
| last_attempted_at  | timestamptz |                              |

### 5.13 usage_counters

| Column          | Type                                                | Constraints                 |
| --------------- | --------------------------------------------------- | --------------------------- |
| id              | uuid                                                | PK                          |
| organization_id | uuid                                                | FK → organizations, CASCADE |
| metric          | text                                                | NOT NULL                    |
| period_start    | date                                                | NOT NULL                    |
| period_end      | date                                                | NOT NULL                    |
| value           | bigint                                              | NOT NULL DEFAULT 0          |
| UNIQUE          | (organization_id, metric, period_start, period_end) |                             |

### 5.14 probe_activations (Remote Activations — Solo+ Only)

| Column                | Type        | Constraints                                                   |
| --------------------- | ----------- | ------------------------------------------------------------- |
| id                    | uuid        | PK                                                            |
| project_id            | uuid        | FK → projects, CASCADE                                        |
| label_pattern         | text        | NOT NULL                                                      |
| service               | text        | NOT NULL DEFAULT '\*'                                         |
| environment           | text        | NOT NULL DEFAULT '\*'                                         |
| created_by_member_id  | uuid        | NOT NULL; creating user identity                              |
| trigger_token_hash    | text        | Nullable for installed predecessors; SHA-256 for new tokens   |
| scope_origin_ids      | uuid[]      | Immutable snapshot; legacy NULL means original project only   |
| service_definition_id | uuid        | Nullable FK; named activation links immutable service lineage |
| expires_at            | timestamptz | NOT NULL                                                      |
| trigger_expires_at    | timestamptz | NOT NULL                                                      |
| deactivated_at        | timestamptz |                                                               |
| created_at            | timestamptz | NOT NULL DEFAULT now()                                        |

This table only tracks **remote activations** (Solo+). Always-on probe mode has no server-side state — ring buffers are purely local to the SDK.

The consolidation forward migration adds the token hash column expected by the
activation writer; it does not rewrite the predecessor ledger. Existing activation
IDs/expiry/signing keys remain intact. Named activations use original project/input
names; canonical management and SDK configuration project retained service names.
Only `deactivated_at` may change after creation. The five-active-probe limit spans
all canonical origins and is protected by the project write fence.

**Indexes:**

- `probe_activations_project_active_idx` on (project_id) WHERE deactivated_at IS NULL AND expires_at > now()

**Constraints:**

- `expires_at` must be ≤ `created_at + interval '1 hour'` (passive activation TTL, max 3600s)
- `trigger_expires_at` must be ≤ `created_at + interval '24 hours'` (trigger token TTL, max 86400s)
- `trigger_expires_at` defaults to `expires_at` when `trigger_ttl_seconds` is not provided at creation
- Max concurrent remote activations per project enforced at application level (Free: 0 — 403 on attempt, Solo+: 5)
- `trigger_token_hash` stores SHA-256 hash of the plaintext trigger token (shown once at activation, never stored in plaintext)

### 5.15 capture_policies

| Column                 | Type        | Constraints                |
| ---------------------- | ----------- | -------------------------- |
| project_id             | uuid        | PK, FK → projects, CASCADE |
| preset                 | text        | NOT NULL DEFAULT 'minimal' |
| capture_logs           | text        |                            |
| capture_request_events | text        |                            |
| capture_breadcrumbs    | text        |                            |
| capture_probe_events   | text        |                            |
| noise_shield           | jsonb       | Nullable partial override map for the six built-in Noise Shield toggles |
| updated_at             | timestamptz | NOT NULL DEFAULT now()     |

One row per project. Created on project creation with the `balanced` preset on known hosted plans. The SQL default remains `minimal` as a compatibility fallback. Nullable override columns (`capture_logs`, etc.) mean "inherit from preset"; non-null means explicit override.

**Preset defaults:**

| Preset          | capture_logs | capture_request_events | capture_breadcrumbs | capture_probe_events        |
| --------------- | ------------ | ---------------------- | ------------------- | --------------------------- |
| `minimal`       | `error`      | `failures_only`        | `local_only`        | `buffer_only`               |
| `balanced`      | `warning`    | `failures_only`        | `exception_only`    | `buffer_only`               |
| `investigative` | `info`       | `all`                  | `standalone`        | `standalone_when_activated` |

**Resolved policy:** For each control, use the explicit override if non-null, otherwise the preset default. This resolved policy is served via `GET /v1/sdk/config` and `GET /v1/projects/{id}/capture-policy`.

### 5.16 capture_rules

| Column                   | Type             | Constraints                                                              |
| ------------------------ | ---------------- | ------------------------------------------------------------------------ |
| id                       | uuid             | PK                                                                       |
| project_id               | text             | NOT NULL, FK -> projects, CASCADE                                        |
| name                     | text             | NOT NULL                                                                 |
| description              | text             |                                                                          |
| enabled                  | boolean          | NOT NULL DEFAULT true                                                    |
| action                   | text             | NOT NULL, CHECK IN (`demote`, `sample`, `drop`, `threshold`, `allow`)    |
| matcher                  | jsonb            | NOT NULL                                                                 |
| sample_rate              | double precision | Required only when `action = 'sample'`                                   |
| sample_event_class       | text             | Required only when `action = 'sample'`, CHECK IN (`preserve`, `context`) |
| threshold_count          | integer          | Required only when `action = 'threshold'` (`2..1000`)                    |
| threshold_window_seconds | integer          | Required only when `action = 'threshold'` (`60..86400`)                  |
| threshold_group_by       | text             | Required only when `action = 'threshold'` (`resource`, `fingerprint`)    |
| threshold_count_mode     | text             | Optional on `action = 'threshold'`, CHECK IN (`events`, `distinct_sessions`) |
| created_by_user_id       | text             |                                                                          |
| created_from_incident_id | text             |                                                                          |
| created_from_event_id    | uuid             |                                                                          |
| expires_at               | timestamptz      |                                                                          |
| hit_count                | integer          | NOT NULL DEFAULT 0                                                       |
| last_matched_at          | timestamptz      |                                                                          |
| created_at               | timestamptz      | NOT NULL DEFAULT now()                                                   |
| updated_at               | timestamptz      | NOT NULL DEFAULT now()                                                   |

Capture rules are project-level manual decisions for known noisy event patterns. `demote` keeps matching events as context, `sample` deterministically retains a fraction of matching events, and `drop` rejects matching events before raw persistence where possible. Active rules are served in `GET /v1/sdk/config` as `capture_rules`.

**Indexes:**

- `capture_rules_project_enabled_idx` on (project_id, enabled)
- `capture_rules_project_updated_idx` on (project_id, updated_at DESC)

### 5.16a noise_shield_threshold_events & noise_shield_daily_stats

Added by forward migration `202612140001_add_noise_shield_and_session_thresholds` (alongside `capture_policies.noise_shield`, `capture_rules.threshold_count_mode`, `capture_rule_threshold_events.session_key`, and `alert_email_digests_project_recipient_delivered_idx`):

- `noise_shield_threshold_events` holds bounded rolling-window candidate rows (`event_id`, `project_id`, `shield_key`, `service_name`, `environment`, `bucket_key`, hashed `session_key`, `resource_route`, `occurred_at`, `received_at`, `expires_at`) for built-in smart resource thresholding (default 3 distinct sessions for code/styles and 5 for media within 15 minutes).
- `noise_shield_daily_stats` holds compact per-project UTC daily rollup counts (`project_id`, `bucket_date`, `shield_key`, `outcome`, `event_count`, `last_sample_title`, `last_matched_at`) pruned after 30 days by retention cleanup and surfaced as 7-day observability stats in `GET /v1/projects/{id}/capture-policy`.

### 5.17 github_installations

| Column          | Type        | Constraints                                                             |
| --------------- | ----------- | ----------------------------------------------------------------------- |
| id              | uuid        | PK, DEFAULT gen_random_uuid()                                           |
| organization_id | uuid        | NOT NULL, FK → organizations, CASCADE                                   |
| installation_id | bigint      | NOT NULL, UNIQUE                                                        |
| account_login   | text        | NOT NULL                                                                |
| account_type    | text        | NOT NULL, CHECK IN ('Organization', 'User')                             |
| status          | text        | NOT NULL, DEFAULT 'active', CHECK IN ('active', 'suspended', 'removed') |
| created_at      | timestamptz | NOT NULL DEFAULT now()                                                  |
| updated_at      | timestamptz | NOT NULL DEFAULT now()                                                  |

One row per GitHub App installation. Scoped to one DebugBundle organization. `installation_id` is the GitHub-assigned numeric ID. `status` tracks installation lifecycle from GitHub App webhook events.

### 5.18 project_github_repos

| Column          | Type        | Constraints                              |
| --------------- | ----------- | ---------------------------------------- |
| id              | uuid        | PK, DEFAULT gen_random_uuid()            |
| project_id      | uuid        | NOT NULL, UNIQUE, FK → projects, CASCADE |
| installation_id | uuid        | NOT NULL, FK → github_installations      |
| repo_owner      | text        | NOT NULL                                 |
| repo_name       | text        | NOT NULL                                 |
| default_branch  | text        | NOT NULL, DEFAULT 'main'                 |
| created_at      | timestamptz | NOT NULL DEFAULT now()                   |
| updated_at      | timestamptz | NOT NULL DEFAULT now()                   |

One primary repo per project, enforced by `UNIQUE` on `project_id`. `installation_id` references the GitHub App installation (not the GitHub numeric ID).

### 5.19 github_dispatch_rules

| Column           | Type        | Constraints                                                                                    |
| ---------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| id               | uuid        | PK, DEFAULT gen_random_uuid()                                                                  |
| project_id       | uuid        | NOT NULL, FK → projects, CASCADE                                                               |
| name             | text        | NOT NULL                                                                                       |
| enabled          | boolean     | NOT NULL, DEFAULT true                                                                         |
| event_types      | text[]      | NOT NULL                                                                                       |
| environments     | text[]      |                                                                                                |
| services         | text[]      |                                                                                                |
| severity_min     | text        | CHECK IN ('low', 'medium', 'high', 'critical')                                                 |
| bundle_type      | text        | CHECK IN ('failure', 'improvement')                                                            |
| incident_status  | text        | NOT NULL, DEFAULT 'new_or_reopened', CHECK IN ('new_only', 'reopened_only', 'new_or_reopened') |
| cooldown_seconds | integer     | NOT NULL, DEFAULT 300                                                                          |
| created_at       | timestamptz | NOT NULL DEFAULT now()                                                                         |
| updated_at       | timestamptz | NOT NULL DEFAULT now()                                                                         |

Dispatch rules reuse the same filter field semantics as webhook filters (`event_types`, `environments`, `services`, `severity_min`, `bundle_type`). `incident_status` and `cooldown_seconds` are dispatch-specific. `cooldown_seconds` minimum configurable value is 60.

### 5.20 github_dispatch_deliveries

| Column                     | Type        | Constraints                                                                                     |
| -------------------------- | ----------- | ----------------------------------------------------------------------------------------------- |
| id                         | uuid        | PK, DEFAULT gen_random_uuid()                                                                   |
| rule_id                    | uuid        | NOT NULL, FK → github_dispatch_rules                                                            |
| project_id                 | uuid        | NOT NULL, FK → projects                                                                         |
| incident_id                | uuid        | NULL, FK → incidents                                                                            |
| improvement_opportunity_id | uuid        | NULL, FK → improvement_opportunities                                                            |
| target_fingerprint         | text        | NOT NULL                                                                                        |
| status                     | text        | NOT NULL, DEFAULT 'pending', CHECK IN ('pending', 'delivered', 'failed', 'retrying', 'skipped') |
| attempt_count              | integer     | NOT NULL, DEFAULT 0                                                                             |
| last_attempt_at            | timestamptz |                                                                                                 |
| last_error                 | text        |                                                                                                 |
| github_status_code         | integer     |                                                                                                 |
| dispatch_payload           | jsonb       | NOT NULL                                                                                        |
| created_at                 | timestamptz | NOT NULL DEFAULT now()                                                                          |
| updated_at                 | timestamptz | NOT NULL DEFAULT now()                                                                          |
| dedupe_key                 | text        | NOT NULL                                                                                        |

Exactly one of `incident_id` or `improvement_opportunity_id` must be present. Incident dispatches target a failure incident; hosted improvement dispatches target an improvement opportunity.

**Index:** `github_dispatch_deliveries_rule_dedupe_key_idx` on `(rule_id, target_fingerprint, dedupe_key)` suppresses duplicate delivery intents for the same rule, target lifecycle event, and dedupe key. Cooldown lookups use `target_fingerprint` so incident and hosted improvement dispatches share the same suppression model without requiring fake incident rows.

Delivery statuses: `pending` → `delivered` or `retrying` → `delivered` or `failed`. `skipped` records are non-retryable history rows for dispatches suppressed by DebugBundle-side hourly rate limits. Retry strategy: 1s → 5s → 30s → 2min → 10min (5 attempts). Rules are NOT auto-disabled after failures.

### 5.21 AnalyticsBundle Tables

Analytics storage is aggregate-first. Raw analytics events are short-lived object-storage inputs, not long-term Postgres event rows. Rollups are precomputed counters and summaries keyed by project, time bucket, granularity, route/action/funnel keys, and bounded dimensions; they are the query model for normal analytics reads and must not preserve per-visit raw payloads.

Retention cleanup removes raw analytics objects according to `raw_retention_days`, retained journey samples according to `sample_retention_days`/`expires_at`, hourly aggregate rows according to `hourly_retention_days`, and daily aggregate rows plus generated AnalyticsBundle artifacts/metadata according to `aggregate_retention_months`. Hourly defaults/caps are 7 days on Free, 30 on Solo, 90 on Team and Business, and up to 365 on self-host. In-window rollups remain the normal query model for analytics metrics.

Required table concepts for the AnalyticsBundle implementation:

Public project flows use migration `202610030001_add_public_analytics_flows`:
`analytics_flow_definitions` stores project-owned versioned definitions;
`analytics_flow_runs` stores hashed expiring tab contexts, ordered progress and bounded categorical attribution;
`analytics_flow_handoffs` stores hashed origin-bound single-use next-step tokens;
`analytics_flow_rollups` stores daily cohort/step/source/campaign counters and elapsed-time totals.
Runs expire in 10–1440 minutes, handoffs in at most ten minutes, and aggregates follow project retention.
Deletion cascades from project to definitions, runs, handoffs and aggregates. No DebugBundle account,
incident or bundle business records are used as customer conversions. Reports exclude older definition
versions. Retention drains bounded batches through durable continuation jobs; no-progress object-store
failures stop that chain until a scheduled retry. Expiry is not instantaneous physical deletion.

| Table                              | Purpose                                                                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project_analytics_settings`       | Project-scoped analytics enablement, privacy mode, consent requirement, sampling, retention, saved-funnel/custom-dimension limits, and capture toggles                                                                                                                    |
| `analytics_usage_counters`         | Durable internal monthly analytics allowance counters for events, sessions, retained journey samples, and AnalyticsBundle generations                                                                                                                                     |
| `analytics_ingestion_ledger`       | Idempotency ledger keyed by project/event id so reprocessing does not double-count rollups                                                                                                                                                                                |
| `analytics_rollup_uniques`         | Idempotency ledger for unique session counts per rollup bucket, dimension hash, route/action/funnel key, and hashed session subject                                                                                                                                       |
| `analytics_session_rollups`        | Hourly/daily session, active-user, new/returning visitor, bounce, exit, duration, and pageview aggregates by bounded dimensions                                                                                                                                           |
| `analytics_route_rollups`          | Hourly/daily route/page aggregates including pageviews, unique sessions, entrances, exits, bounces, duration buckets, and linked incident sessions                                                                                                                        |
| `analytics_action_rollups`         | Semantic action and feature-usage aggregates by route and bounded dimensions                                                                                                                                                                                              |
| `analytics_funnel_definitions`     | Optional saved funnel definitions for named project funnels                                                                                                                                                                                                               |
| `analytics_funnel_rollups`         | Funnel-step conversion/dropoff/time aggregates by bounded dimensions                                                                                                                                                                                                      |
| `analytics_transition_rollups`     | Route-to-route transition aggregates for journey/path analysis                                                                                                                                                                                                            |
| `analytics_incident_correlations`  | Short-lived hashed debug incident session/trace correlation records used only to reconcile aggregate analytics evidence                                                                                                                                                   |
| `analytics_incident_session_links` | Idempotent incident-to-route-session links that support incident impact metrics without raw event scans                                                                                                                                                                   |
| `analytics_journey_samples`        | Short-lived retained representative journey sample index pointing to redacted object-storage artifacts; public reads expose only rows with completed artifacts, while an internal project-scoped correlation session hash supports exact incident-impact replay selection |
| `analytics_opportunities`          | Deterministic usage/friction/incident-impact/deploy-comparison opportunities with status, severity, confidence, evidence summary, related incident/deploy ids, and bundle state                                                                                           |
| `analytics_bundle_generations`     | On-demand or scheduled AnalyticsBundle generation metadata, input fingerprint, status, object key, and failure reason                                                                                                                                                     |

Dimension storage must remain bounded. Built-in dimensions include route, device type, browser family/major, OS family/major, language/locale, viewport bucket, referrer domain, UTM fields, auth state, country/region when enabled, deploy, and approved tier-bounded custom dimensions. Arbitrary raw JSON payloads must not be used as the long-term analytics query model.

`project_analytics_settings.approved_custom_dimensions` must remain a JSON array whose length is less than or equal to `max_custom_dimensions`; API, storage, and database constraints all preserve that invariant for full and partial settings updates.

Retained journey sample artifacts use object storage path `analytics-journeys/{project_id}/{sample_id}.json.gz` and are indexed by `analytics_journey_samples`. The worker writes at most one deterministic sample per project/session/UTC day when `journey_sample_rate` includes that session. Metadata also stores an internal nullable project-scoped `correlation_session_hash` for samples captured after the correlation migration. It is never returned by API, CLI, MCP, or the artifact; old rows remain readable but cannot be selected for incident-impact replay. The artifact schema is intentionally small and redacted:

```json
{
  "schema_version": "analytics_journey_sample.v1",
  "sample_id": "uuid",
  "project_id": "uuid",
  "service": "web",
  "environment": "production",
  "session_id_hash": "sha256:...",
  "visitor_id_hash": "sha256:...",
  "first_seen_at": "ISO8601",
  "last_seen_at": "ISO8601",
  "analysis_tags": ["route_change", "transition:/->/pricing"],
  "dimensions_summary": {},
  "events": []
}
```

`events` is capped at 100 safe journey steps, preserving the first and last portions when a session-day exceeds the cap. Each step may include event id, timestamp, analytics kind, safe route/previous-route objects, semantic action/funnel/marker keys, trace/deploy ids, bounded built-in dimensions, and approved custom dimensions. It must not include raw session IDs, raw user IDs, raw visitor IDs, form values, raw text content, DOM snapshots, screenshots, request/response bodies, raw URLs with query strings/fragments, tokens, emails, names, payment data, or arbitrary application payloads.

Aggregate journey-pattern metric responses may expose up to three retained `sample_ids` for each transition pattern and requested metrics window. These IDs are references into `analytics_journey_samples`; they do not expose object-storage keys, raw session IDs, or unredacted journey payloads, and expired samples must be omitted from responses.

Incident-impact journey-pattern rows use the same bounded `sample_ids` shape, but each ID must also be joined through `analytics_incident_session_links` on the internal project-scoped session subject and matched service/environment. This is deliberately not a raw session-ID join or an object-storage scan.

---

## 6. Object Storage Path Conventions

| Artifact                  | Path Pattern                                                                     |
| ------------------------- | -------------------------------------------------------------------------------- |
| Raw events                | `raw-events/{project_id}/{yyyy}/{mm}/{dd}/{hour}/{event_id}.json.gz`             |
| Bundles                   | `bundles/{project_id}/{incident_id}/bundle.json.gz`                              |
| Reproductions             | `reproductions/{project_id}/{incident_id}/reproduction.json.gz`                  |
| Raw analytics events      | `analytics-events/{project_id}/{yyyy}/{mm}/{dd}/{hour}/{event_id}.json.gz`       |
| Analytics journey samples | `analytics-journeys/{project_id}/{sample_id}.json.gz`                            |
| AnalyticsBundle artifacts | `analytics-bundles/{project_id}/{bundle_generation_id}/analytics-bundle.json.gz` |

---

## 6a. Local File Path Conventions (Browser Relay)

Browser relay events are written to the user's project root under `.debugbundle/`. These paths are local to the user's server, not cloud object storage.

| Artifact                | Path                                                                                  | When Used                                                      |
| ----------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Local-only relay events | `.debugbundle/local/events/<timestamp>-<sequence>-<service>.events.json`              | Relay in local-only mode (same dir as Node SDK file transport) |
| Connected relay spool   | `.debugbundle/local/browser-relay-spool/<timestamp>-<sequence>-<service>.events.json` | Relay in connected durable mode (pre-cloud-forward spool)      |

**Connected durable delivery marker:** when a spooled browser relay batch is successfully forwarded to cloud, the relay writes a sidecar marker file next to the spool entry: `<timestamp>-<sequence>-<service>.events.json.delivered`. The spool payload remains the source event batch; the marker file exists only to track delivered-vs-undelivered retention.

**Wire format:** Both paths use the same file format as the Node SDK file transport:

- Filename: `<timestamp>-<sequence>-<service>.events.json` (e.g., `1711036800000-0001-checkout-web.events.json`)
- Contents: JSON array of event envelopes (identical to Node SDK file transport output)
- Write mechanism: atomic temp-file + rename (no partial reads by `debugbundle process`)

**Spool retention (connected durable mode):**

- Delivered spool files: spool entries with a `.delivered` sidecar are pruned after 24 hours (default, measured from the marker mtime)
- Undelivered spool files: spool entries without a `.delivered` sidecar are retained for 7 days (default, configurable TTL, measured from the spool file mtime)

The `.debugbundle/local/browser-relay-spool/` directory is intentionally separate from `.debugbundle/local/events/` so connected relay durability does not create a second local incident-processing stream unless explicitly configured.

---

## 6. Availability Check API Record Schemas

Hosted availability checks are project-scoped external HTTP checks executed by DebugBundle infrastructure. These records back the API, CLI, MCP, and web `Health` tab surfaces.

### 6.1 AvailabilityCheckRecord

```json
{
  "check_id": "uuid",
  "project_id": "uuid",
  "name": "Checkout homepage",
  "url": "https://example.com/health",
  "method": "GET",
  "expected_status_min": 200,
  "expected_status_max": 399,
  "timeout_ms": 2500,
  "interval_seconds": 300,
  "failure_threshold": 3,
  "recovery_threshold": 2,
  "environment": "production",
  "service_name": "frontend",
  "enabled": true,
  "status": "passing",
  "paused_reason": null,
  "organization_plan": "free",
  "consecutive_failures": 0,
  "consecutive_successes": 4,
  "linked_incident_id": null,
  "last_checked_at": "ISO8601 | null",
  "next_check_at": "ISO8601 | null",
  "last_result_status": "success | http_status_mismatch | timeout | dns_error | tls_error | connection_error | redirect_blocked | security_blocked | internal_error | null",
  "last_result_http_status": 200,
  "last_result_error_kind": null,
  "last_result_error_message": null,
  "last_result_duration_ms": 184,
  "created_at": "ISO8601",
  "updated_at": "ISO8601"
}
```

### 6.2 AvailabilityCheckResultRecord

```json
{
  "result_id": "uuid",
  "check_id": "uuid",
  "project_id": "uuid",
  "started_at": "ISO8601",
  "completed_at": "ISO8601",
  "duration_ms": 184,
  "status": "success",
  "http_status": 200,
  "error_kind": null,
  "error_message": null,
  "redirect_count": 0,
  "checked_url_host": "example.com",
  "final_url": "https://example.com/health"
}
```

### 6.3 AvailabilityCheckDailyRollupRecord

```json
{
  "check_id": "uuid",
  "project_id": "uuid",
  "day": "YYYY-MM-DD",
  "state": "operational",
  "total_checks": 288,
  "successful_checks": 288,
  "failed_checks": 0,
  "degraded_checks": 0,
  "avg_duration_ms": 173,
  "first_checked_at": "ISO8601 | null",
  "last_checked_at": "ISO8601 | null",
  "downtime_seconds": 0,
  "incident_ids": []
}
```

### 6.4 AvailabilityCheckTestResult

```json
{
  "normalized_url": "https://example.com/health",
  "result": {
    "status": "success",
    "http_status": 200,
    "duration_ms": 184,
    "error_kind": null,
    "error_message": null,
    "checked_url_host": "example.com",
    "checked_url_path": "/health",
    "checked_url_query": {},
    "final_url": "https://example.com/health",
    "redirect_count": 0
  }
}
```

## 7. Project Profile Schema (profile.json)

```json
{
  "profile_version": "v1",
  "project": {
    "name": "string",
    "repo_url": "string",
    "primary_languages": ["string"],
    "package_managers": ["string"],
    "deployment_targets": ["string"]
  },
  "services": [
    {
      "name": "string",
      "kind": "frontend | backend | worker",
      "runtime": "string",
      "framework": "string",
      "paths": ["string"],
      "owns_routes": ["string"],
      "depends_on": ["string"]
    }
  ],
  "infrastructure": {
    "databases": ["string"],
    "queues": ["string"],
    "object_storage": ["string"],
    "external_services": ["string"]
  },
  "critical_paths": [{ "name": "string", "owner_service": "string", "notes": "string" }],
  "repo": {
    "root_paths": ["string"],
    "generated_paths": ["string"],
    "do_not_edit_paths": ["string"]
  },
  "developer_workflows": {
    "install": "string",
    "build": "string",
    "test": "string",
    "lint": "string"
  },
  "debugbundle": {
    "profile_owner": "string",
    "last_reviewed_at": "ISO8601",
    "validation_status": "static-analysis-only | agent-validated",
    "skill_path": "string",
    "notes": "string"
  }
}
```

---

## 8. Webhook Event Payload Schema

### 8.1 Bundle Lifecycle Events

Applies to: `bundle.created`, `bundle.updated`, `bundle.resolved`, `verification.passed`, `verification.failed`, `improvement_bundle.created`

```json
{
  "event_type": "string",
  "occurred_at": "ISO8601",
  "project_id": "string",
  "bundle_id": "string",
  "bundle_type": "failure | improvement",
  "severity": "low | medium | high | critical",
  "service": "string",
  "environment": "string",
  "verification": "boolean",
  "summary": "string",
  "links": {
    "bundle": "string (API path)",
    "reproduction": "string (API path)"
  }
}
```

### 8.2 Incident Lifecycle Events

Applies to: `bundle.reopened`, `incident.spike_detected`

```json
{
  "event_type": "bundle.reopened | incident.spike_detected",
  "incident_id": "string",
  "project_id": "string",
  "occurred_at": "ISO8601",
  "service_name": "string",
  "environment": "string",
  "severity": "low | medium | high | critical",
  "regression_after_deploy": "boolean",
  "deploy_version": "string | null",
  "deploy_commit_sha": "string | null",
  "deploy_branch": "string | null",
  "deploy_deployed_at": "ISO8601 | null",
  "minutes_since_deploy": "number | null"
}
```

**Deploy correlation fields** are populated when `regression_after_deploy` is `true` (the regression occurred within 24 hours of a deploy). When `false`, all deploy fields are `null`.

### Incident evidence integrity clarifications

The hosted worker cannot use its own process release identity as a fallback for customer `context.deploy` or `context.git`. Without customer evidence those blocks are null. The direct bundle-engine `configuredDeploy` option remains available to explicitly scoped local callers. No stored schema changes are required.

Reproduction feasibility is separate from the existence of a template. `UNKNOWN`/invalid HTTP methods and invalid or credentialed URLs return `possible: false`, confidence `0.1`, and null artifacts with `request_method_unavailable` or `request_url_invalid`. A relative request without a captured origin keeps the compatible `example.invalid` command template, but reports `possible: false`, confidence `0.1`, and `request_target_unavailable`. Consumers must check feasibility before attempting a replay.

### Internal durable worker jobs

Migration `202609130001_add_durable_worker_jobs` adds `worker_jobs`; it does not change public queue payloads or bundle schemas. Each row has a stable SHA-256 `id`, `job_name`, nullable project FK (scoped jobs cascade on project deletion), redacted JSON `payload` capped at 2 MiB, optional same-project `depends_on` FK, `status` (`pending`, `running`, `completed`, `failed`, `skipped`), automatic `attempts`, `operator_retries`, `available_at`, fenced `lease_token`/`lease_expires_at`, fixed `last_error_code`, and creation/update/expiry timestamps. Running status requires lease fields. Dependencies may be consumed only after successful completion; referenced receipts cannot be deleted independently.

Postgres adopts legacy Redis payloads before their Redis acknowledgement. The internal `ClaimedRedisJob.claim_id` is optional additive claim metadata; Redis wire payloads remain unchanged. Hosted workers advertise internal readiness protocol `postgres-v1` plus `processing_enabled`. Public API/CLI/MCP clients do not need a version change to read existing incidents. Source-event and quota idempotency remain in their owning stores. Internal operator inspection excludes payloads/tokens and does not create a public raw-job access surface. See `spec/worker-durability.md` for retry, retention and compatible-worker rollback semantics.

### Incident evidence compatibility notes

Browser `payload.browser_event` and existing frontend context remain optional and retain their current schema. Native inherited fields are read explicitly; HTTP(S) stack locations omit credentials/query/fragment while retaining line/column. Synthetic SDK listener frames are not evidence of an application failure. The additive OpenAI browser projection is defined in `contracts/openai-plugin-v1-data-map.md`.

Generated improvement timestamps are canonical ISO UTC, including when storage reads return PostgreSQL text timestamps. Opportunity first/last detection track occurrence bounds; artifact creation/update times track generation. Latest occurrence evidence and source identity remain aligned across delayed arrivals. Deployment context uses only the exact workload/environment history at the triggering occurrence; it is null when unavailable.

Non-resource grouping uses fingerprint v2 for the scoped WildFly calendar normalization. Concrete opaque browser resource errors use fingerprint v3 as described below. Existing rows retain their stored version and hash. Internal capture-rule evaluation context accepts at most two server-derived `fingerprint_aliases` (version/value pairs) to preserve installed prior-version rules. The public ingestion event does not accept authoritative fingerprint aliases, and no stored rule is rewritten.

Server ingestion also removes credentials/query/fragment from frontend exception HTTP(S) stack locations before persistence, including submissions from installed older SDKs. This protects new ingested events; historical stored artifacts still follow the bounded repair policy.

### Browser resource incident evidence

`bundle_version` remains `1`. Optional `context.resource_failure` uses `version: 1` and contains sanitized `host`, exact resource `path`, element `type`, nullable `first_party`, `role`, nullable `provider`, `title`, `optional_candidate`, `diagnosis`, and `routes`. Roles are `analytics`, `advertising`, `tag_manager`, `authentication`, `application_asset`, or `unknown`. Origin and dependency role are independent. Absolute targets without a page origin stay unknown; root-relative targets are same-origin even when the host is unavailable; `optional_candidate` is a provider-based review-confidence hint, never an automatic severity or capture decision or a prerequisite for explicit resource controls.

The same block may add `interruption` with exact `visibility_state` (`hidden`, `prerender`, or `unloaded`), `ready_state` (`loading` or `interactive`), `target_tag_name: "link"`, and `rel` (`preload`, `modulepreload`, or `prefetch`). It may also add up to ten `recovery_failures`, each with `source`, uppercase `method`, sanitized query-free `path`, `status_code`, ISO `occurred_at`, and `delay_ms` capped at 30 seconds. Recovery evidence is limited to correlated retained request events or frontend network breadcrumbs with explicit recovery-path semantics. Both additions are optional so old Bundle v1 artifacts remain valid.

`routes` contains at most 20 `{ route, occurrences }` entries, sorted by descending count then route, plus `recorded_occurrences`, `unattributed_occurrences`, `omitted_routes`, and `coverage` (`occurrence_metadata` or `retained_samples`). Counts are a bundle-generation snapshot. Samples must not be presented as a complete impact count. Routes omit query/fragment and normalize dynamic path segments; resource paths preserve asset filenames and versions. Bundle readers must accept old artifacts without this optional context. The fixed OpenAI v1 projection remains unchanged; its existing summary fields carry the cautious diagnosis.

Fingerprint v3 applies only to opaque `resource_error` events with a concrete HTTP(S) host, path and recognized DOM element type. It hashes environment, resource kind, host, exact path, type and algorithm revision; page route, generic error text and SDK stack frames are excluded. Project/service/environment storage isolation remains in force. Missing identity retains prior grouping. All unrelated event hashes remain v2-compatible. Installed v1/v2 exact-fingerprint rules use bounded, server-derived legacy aliases; neither rule records nor historical incident hashes are rewritten.

Forward migration `202609160001_add_browser_resource_routes` adds nullable `incident_events.resource_route`. Worker jobs carry optional `incident_title` and `resource_route`; old queued jobs remain accepted. The sanitized route survives raw-event sampling and uses the existing incident/event idempotency key. Old rows remain null; no backfill or historical merge runs. Required-migration readiness and the current-bootstrap sentinel include this migration. Run `db:migrate` before new API/worker code starts; `db:bootstrap` remains empty-schema-only. Rollback code can ignore the added column.

### Alert delivery membership candidate

Forward migration `202609250001_add_alert_evaluation_owner` adds nullable `alert_deliveries.evaluation_job_id`, recording the existing durable evaluation job ID when a new direct intent is created. Only that job may retry its pending or failed send; later occurrence jobs remain deduplicated even if their incident keys and capture timestamps are identical. The owner ID is internal and never appears in provider payloads or inspection output. Historical rows remain null and are not assigned an invented retry owner. The nullable column has no journal foreign key, so normal job-receipt retention remains independent. Run migrations before new API/worker code starts; required-migration readiness and clean-schema baseline checks include this change, and older runtimes may ignore the column.

Forward migration `202609240001_add_alert_delivery_members` adds `alert_delivery_members` with `id`, `delivery_id`, `incident_id`, `condition_type`, `dedupe_key`, and `created_at`. `(delivery_id, incident_id, condition_type, dedupe_key)` is unique; `delivery_id` cascades when its delivery is removed. The incident ID is retained without a foreign key so a member's identity survives individual incident retention until the owning delivery expires. The `(delivery_id, created_at, id)` index supports stable pagination. New direct alert intents atomically record their root incident, and later events sharing an eligible coalescing key attach their incident IDs without creating another direct delivery, including when the provider marked the first attempt failed. The same durable root evaluation job can retry its pending or failed delivery after a crash or provider error; later members do not trigger independent retries, and a retry does not consume a second delivery allowance. A provider may have accepted an attempt that timed out, so external delivery remains at-least-once rather than exactly-once. One direct delivery retains at most 1,000 membership rows; a longer same-key burst starts a new delivery rather than silently discarding accepted member identities. Member replay checks earlier deliveries with the same coalescing key even after their membership cap is reached, so a replay cannot attach the same incident to a later spill group or create a second logical alert; a later independent capture-time bucket stays eligible. Both direct delivery and email digest writes verify that the alert rule and incident belong to the same project before creating the delivery/digest. Existing historical deliveries are not backfilled by this migration; the inspection reader includes their root `incident_id` as a synthetic legacy member in counts and paginated member pages until it is backfilled. If a later member joins such a delivery, its root is recorded atomically with that member when both fit within the cap. A full historical delivery is never expanded past 1,000 rows by root backfill on replay; its root identity remains on the delivery record and in inspection even if its member row cannot be added. Historical direct deliveries whose root incident or alert rule belongs to a different project are excluded from group inspection. Existing direct member incident IDs from another project are excluded from counts and pages; a retained member ID remains visible when its incident has already been deleted. Historical email digest items whose incident or alert rule belongs to another project are excluded from group inspection and delivery rendering. Member pages recheck project and organization scope after the group lookup. The migration is additive, required before API/worker code starts using membership, and safe for older runtime code to ignore. This is a source candidate, not the complete bounded, four-channel alert-group contract in FR-ALT-06.

## Public status publication storage

Migration `202610080001_add_public_status_pages` adds three independent tables; existing availability data is unchanged.

| Table                         | Fields and constraints                                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public_status_pages`         | UUID primary key; unique `anchor_project_id` FK projects/cascade; owner user and organization FKs/cascade; unique 24-lowercase-hex `public_id`; 1–120 character title; enabled defaults false; created/updated timestamps. |
| `public_status_page_projects` | Page/project FKs/cascade; composite page/project primary key; position 0–49; project reverse index for deletion.                                                                                                           |
| `public_status_page_checks`   | Composite page/project FK/cascade; check FK/cascade; page/check primary key; check reverse index for deletion. Domain validates check membership and current ownership before writes and on public reads.                  |

Selections are an atomic replace under an anchor lock. The anchor must be first; project IDs and check IDs are unique; at most 50 projects, 50 checks/project and 500 checks/page. Publishing requires a selected check; enabled pages emptied later by deletion remain valid but render no published checks. The URL identifier is stable while the page exists. It is a public locator, not a credential. Nothing is published by migration or check creation.

Public DTO schemas live in `packages/shared-types/src/public-status.ts`. `PublicStatusPage` contains title and project rows. Each row/check contains only an anonymous key, sanitized name, current state, nullable uptime/latest verified timestamp and exactly 30 daily aggregates. Daily aggregates contain day/state/impact and total/success/failed/degraded counts plus downtime seconds; no internal IDs or incident references.

## Notification preferences and daily email

Forward migration `202610180001_add_notification_preferences` adds four tables. `notification_preferences` has exactly one user or organization owner, nullable project scope, JSON validated by `NotificationPreferencesSchema`, and unique-null scope identity. Personal preferences are keyed to users; shared preferences are keyed to the owning organization. JSON contains channel modes, optional daily schedule, per-channel pauses and persistent ordinary/health suppression cutoffs. Updates serialize by canonical scope using a transaction advisory lock and wake affected pending email batches in the same transaction.

`notification_daily_batches` stores recipient, local time/timezone, UTC due time, pending/delivered/suppressed/failed status, bounded retry state and a fenced ten-minute lease. Recipient/schedule/due identity is unique. Claiming serializes recipient/schedule, merges overdue pending windows and invalidates stale claims. `notification_daily_items` retains project/alert/incident references, lifecycle episode and occurrence times, billable marker, and optional member-recipient identity; it contains no copied telemetry. Alert/incident/episode identity prevents unchanged repeats. Current rule/destination, unresolved status and retained member access are rechecked before rendering. Legacy short-digest transfers are already accounted and marked non-billable. One new project/batch consumes one alert delivery allowance; retries/items do not multiply it.

Project, alert, incident and user references cascade appropriately. Supporting indexes cover organization/project policy lookup, incident/episode deduplication, project/user cascades and retention age. Owner exports contain the owner's personal policies, account shared policies and account-scoped items/batch metadata; other users' personal policies are excluded. Account deletion cancels queued email to the removed user and removes orphan batches. Retention removes at most 500 unleased batches older than 30 days per cleanup pass. Provider failures store a fixed error code and stop after eight attempts. Retries may duplicate a provider-accepted email when the acknowledgement is lost; this is not an exactly-once provider guarantee.

`notification_daily_allowance_usage` retains `(batch_id, project_id)` admission identity, `billable` and creation time. It deliberately has no batch/incident foreign key: cleanup must not refund usage. The project FK cascades on project/account deletion; account export includes only its projects' rows. Moving or coalescing batches preserves the original admission and adds non-billable target identities, so later appends do not charge again. Converted short digests are non-billable because their existing ledger already accounts for them. No recipient address or telemetry is retained in this minimal accounting ledger.

Pending schedule changes use their wake-up timestamp as the next local-time calculation anchor, including after worker downtime. Future windows may be claimed for policy re-evaluation but cannot be sent or coalesced into a due window early. Switching to immediate moves pending eligible items into a due summary. Rescheduling takes ordered source/target schedule locks and validates the source lease before any destination or accounting writes. Deferring re-evaluation preserves a newer concurrent settings wake-up.

Daily items also retain the existing privacy-safe `notification_key`, indexed with rule and creation time. Daily, immediate and short-digest admission share the rule/key advisory lock and pending/delivered cooldown history through `alert-notification-history.ts`. Switching delivery modes does not bypass a configured cooldown. Already-admitted short-digest transfers retain their key and bypass a second cooldown check.

The API and worker require this migration in readiness checks. Existing deployments must run `db:migrate` before switching to new API/worker images. Bootstrap definitions only support empty schemas; no destructive upgrade or backfill is required. Older binaries ignore the additive tables. Hosted source/image rollout already executes the migration before runtime activation; self-host updates must preserve that ordering.

Billing lifecycle notifications use the existing operational_email_deliveries outbox with kind billing_lifecycle and validated subject/text/html payload. Forward migration 202610220003 expands the kind constraint; API/worker readiness requires its ledger/checksum. Notification inserts share the webhook state/event transaction. Checkout reconciliation uses the PostgreSQL row revision for compare-and-swap; no business identifier is derived from that revision.

First-purchase wait (local candidate): no new billing-summary fields or database shape are introduced. Existing `trial_started_at` is the immutable elapsed-time anchor. The locked Checkout claim checks an organisation-scoped processed `invoice.paid` receipt for previous paid history, rather than treating a customer ID, incomplete subscription or conversion timestamp alone as proof. Retain these billing receipts for resubscription; blocked Checkout reservations are not deleted or age-rotated. The four existing forward billing migrations and readiness gates remain required.

## Business extension contract

The approved Business contract governs additive tier/interval, organisation access, member-token scope, referral and report data/interfaces. Implementations use shared domain services and ordered forward migrations before runtime activation. Legacy monthly request/response defaults, project tokens, artifact schemas and restricted MCP/OAuth profiles remain supported. New interval-aware responses never place annual totals in monthly-specific fields. Business-only referral operations distinguish partner, customer owner and DebugBundle operator authority.

### Referral partner and customer attribution

FR-BUS-04 / AC-BUS-04 use the additive referral migration and
[referral accounting contract](referral-accounting.md).
`referral_partners` records a user-bound public code, status, accepted terms and
fixed 5,000-basis-point commission rate. `referral_attributions` links a partner
to a customer organisation and records link/manual source plus its reserved
checkout attempt. `billing_customer_history` retains verified first-cash receipt
identity for new-customer eligibility. These are account/financial records and
never project grants.

Live user/organisation foreign keys clear on deletion; necessary opaque customer
IDs, keyed identity hashes, terms and obligations remain protected. No raw email
or provider payload is stored in these records. Partner projections omit private
customer identity, invoice and project data. Schema readiness and migration
attestation fail closed when the required financial structure is incomplete.

### Referral commission and payout ledger

Forward migration `202611070007_add_referral_commission_ledger` adds retained financial records independent of live project/account deletion:

- `referral_commission_periods`: attribution-keyed, frozen first collection identity/service start and eligible/ineligible status.
- `referral_receipt_snapshots`: immutable, bounded canonical financial facts, provider customer identity, protected owner hash, observation timestamp and unique canonical digest.
- `referral_invoice_balances`: current cumulative invoice target and dispute hold, referencing the canonical snapshot.
- `referral_commission_ledger`: immutable signed USD minor-unit deltas and availability timestamps.
- `referral_payout_batches`: immutable claimed amount/beneficiary, operator identities, claimed/uncertain/paid state and unique stable external payment reference. Paid records cannot be edited or deleted.
- `referral_payout_entries`: immutable, unique assignment of a ledger entry to one manual payout batch.

No financial row cascades with a deleted project or human identity. Deleting a partner identity clears the live user FK while retaining its purpose-separated protected identity hash. Project consolidation preserves these account-level records unchanged. See [referral accounting](referral-accounting.md) for cash verification, rounding, hold, authority and deletion/export boundaries.

### Smart Report recipient delivery receipts

Forward migration `202611070014_add_report_email_delivery` adds nullable `report_runs.email_scheduled_at` and `report_email_deliveries`. A unique run/recipient pair coalesces scheduling. Each live delivery uses a real `deliver-smart-report-email` job with a committed internal attempt identity before provider I/O. The receipt binds the frozen ready-document hash, status/reason, notification allowance window/hold, minimal acceptance identity and timestamps. No email address, report body, provider request or credential is stored in this table.

Organisation deletion cascades; run, user and job deletion clear their optional references. Minimal accepted/uncertain receipts and their usage survive ordinary report deletion. Before-delete and privacy/status triggers stop unsent jobs, cancel queued sends and preserve possible in-flight acceptance as uncertain. Known acceptance can settle the same committed attempt after deletion or lease loss without restoring content or creating another send. Expiry cannot erase a charge from a still-current allowance window.

API/worker readiness requires the new table, column, indexes and enabled guard functions. The current bootstrap creates the column directly in the empty-schema table; the forward migration performs the additive `ALTER` for installed schemas. Required migrations run before dependent runtime activation. No destructive migration, legacy data rewrite or real provider action is part of this change.

## Periodic report collection

Forward migration `202611070015_add_report_collection_progress` adds one cascading
progress row per definition. A worker pass visits at most one due definition and
250 retained numeric rows (hard maximum 500), using persisted lifecycle origin/ID
or availability day/check cursors. After the initial backfill, redacted bounded
source summaries refresh every five minutes; existing numeric capture triggers
continue independently. Definition-version changes restart the safe idempotent
backfill. Progress and facts commit together, and failed batches roll back to a
savepoint with a one-minute retry delay. Least recently processed definitions
progress first. Only enabled, unsuspended Business definitions qualify; the saved
creator's current whole-scope authority is checked before and after each batch.
Revocation pauses collection without substituting the account Owner. Disabling
`SMART_REPORTS_ENABLED` also stops this periodic collector. All work is local SQL;
no database locks span object storage, model or email calls. Existing retention
cleanup still expires source text and numeric facts while reporting is disabled.
Readiness requires the forward table/index before dependent API/worker startup;
bootstrap remains for empty databases only. The progress row has no source text
or credentials and is removed with its definition.

## Observed health recovery evidence

Forward migration `202611070016_add_report_health_recovery_facts` stores only
original project/check/result IDs and observed/recorded times for actual
failing-to-passing health executor transitions. A successful result must satisfy
the existing configured recovery threshold. An internal monitor error, manual
check edit, absence of failures or improved aggregate totals cannot create this
evidence. The fact commits with the existing check result/state transaction only
for an enabled, unsuspended, currently entitled report scope. It is idempotent by original
project/result and contains no endpoint name, URL, error or response body.

Generation selects at most ten period-bounded recovery observations per selected
project view, then includes at most one within its existing ten-evidence budget.
The canonical source/evidence type is `health`, status/event `observed_recovery`.
It has no reusable source text. Recovery is an observation, never proof of a
causal fix. Whole-scope report authorisation remains required. Numeric evidence
survives routine raw-result/check pruning for at most twelve UTC calendar months;
project/account deletion cascades. Existing bounded availability retention also
prunes these facts, including while reporting is disabled. Authenticated source
navigation opens the project's health view only while the exact successful raw
result and undeleted check remain retained; otherwise the canonical report marks
the source unavailable. Raw check results still expire after thirty days.
Readiness requires the forward table and indexes before dependent runtime starts.

## Referral customer invoice benefit

Forward candidate `202611070017_add_referral_invoice_benefit` adds
`referral_invoice_benefits` with primary identity hash, unique attribution and
eligible invoice, original organisation UUID, coupon ID, nullable checkout
attempt/customer/subscription bindings and timestamps. It retains eligibility
through account deletion without plaintext identity or payment details. Once the
eligible invoice is frozen, the enabled update guard forbids changing that invoice,
coupon or provider binding. Runtime readiness verifies this shape, index and
enabled trigger. The new table has an explicit unchanged-account consolidation
disposition. See [referral accounting](referral-accounting.md) for the approved
first-eligible-invoice benefit and pending provider integration.

## Smart Products candidate schemas

Smart Products extends the report document with an
opt-in `report_document.v2` discriminated branch. It requires null narrative and
`{status:"not_requested", reason:null, model:null, request_sha256:null}`. Existing
v1 AI available/unavailable documents remain valid and are the default wire shape.
Private definition/run `report_mode` freezes factual versus AI admission; a DB
constraint makes factual profiles/reservations/paid attempts impossible.

`improvement_review.v1` is separate from BundleV1 and AnalyticsBundle. Closed
facts contain weekly UTC period/cutoff, privacy mode, project ID, at most 25 typed
source references, aggregate analytics/monitored health coverage and limitations.
Optional `related_refs` on a source contains at most eight distinct references to
other selected sources, derived from recorded opportunity-to-incident links.
Unknown, duplicate and self-references are invalid. Provider input carries these
opaque relationships without private source or project identifiers.
At most 5 server priorities and 5 optional qualitative investigations reference
those actual sources. Guidance never replaces facts and `analysis=available`
requires it. Saved artifact hashes bind facts and guidance; private identities,
accepted authority/scope, budgets and immutable provider receipts are not public
artifact fields. Source payload, validation and bounded limits are defined in
`packages/smart-improvements/src/review-contract.ts`.

Forward migrations `202611100001_add_report_identity_snapshots`,
`202611100002_add_factual_report_products`, and
`202611100003_add_weekly_improvement_reviews` add identity/PDF projection
provenance, report mode and separate review settings/usage/content/attempts.
Readiness checks plus the ordered checksum ledger fail closed before runtime.
No previous migration or persisted settled receipt is rewritten. Content deletion
clears temporary guidance and invalidates queued work while retaining paid or
uncertain financial metadata/holds independently. Bootstrap is for empty schemas.
