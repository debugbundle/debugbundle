import { ChevronRightIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { AuthLayout } from "../components/system/auth-layout.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Checkbox } from "../components/ui/checkbox.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from "../components/ui/collapsible.js";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet
} from "../components/ui/field.js";
import { Notice } from "../components/ui/notice.js";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group.js";
import { ApiRequestError } from "../lib/api.js";
import {
  CUSTOM_MCP_READ_SCOPES,
  CUSTOM_MCP_WRITE_SCOPES,
  getCustomMcpOAuthInteraction,
  isCustomMcpOrgWideScope,
  isCustomMcpWriteScope,
  submitCustomMcpOAuthConsent,
  type CustomMcpOAuthInteractionRecord,
  type CustomMcpReadScope,
  type CustomMcpScope,
  type CustomMcpWriteScope
} from "../lib/custom-mcp-api.js";
import { useSession } from "../lib/session.js";

const INTERACTION_ID_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;

const SCOPE_COPY: Record<CustomMcpScope, { label: string; description: string }> = {
  "debugbundle:projects:read": {
    label: "Projects, services, and capture settings",
    description:
      "Project metadata, services, capture policy, Noise Shield stats, and capture rules."
  },
  "debugbundle:incidents:read": {
    label: "Incidents, logs, trends, and active probes",
    description: "Incident summaries, bounded logs, trend counts, and active remote probes."
  },
  "debugbundle:artifacts:read": {
    label: "Redacted bundles and reproductions",
    description: "Previously generated redacted bundles and reproductions."
  },
  "debugbundle:improvements:read": {
    label: "Reliability improvements and weekly reviews",
    description: "Improvement opportunities, evidence, automation settings, and weekly reviews."
  },
  "debugbundle:analytics:read": {
    label: "Product analytics, funnels, and insights",
    description:
      "Aggregate traffic, routes, devices, referrers, funnels, opportunities, and bundles."
  },
  "debugbundle:health:read": {
    label: "Health checks and public status pages",
    description: "Sanitized check targets, uptime results, daily rollups, and status page config."
  },
  "debugbundle:reports:read": {
    label: "Saved Smart Reports and schedules",
    description:
      "Multi-project report facts, analysis, and schedules. Available only for all authorized projects."
  },
  "debugbundle:security:read": {
    label: "Application Security findings and coverage",
    description: "Security summary, watch coverage, source metadata, and detected findings."
  },
  "debugbundle:automation:read": {
    label: "Alerts, webhooks, Slack, and GitHub rules",
    description:
      "Alert rules, grouped deliveries, webhook metadata, Slack channels, and GitHub rules."
  },
  "debugbundle:incidents:write": {
    label: "Triage incidents, improvements, and remote probes",
    description:
      "Resolve or reopen incidents, regenerate bundles, snooze improvements, and activate or deactivate probes."
  },
  "debugbundle:security:write": {
    label: "Triage Application Security findings",
    description:
      "Resolve, reopen, mark expected, or snooze security findings. Credential creation stays dashboard-only."
  },
  "debugbundle:monitoring:write": {
    label: "Manage projects, capture, health checks, status pages, and analytics",
    description:
      "Create/update projects (no deletion), capture rules, health checks, status pages (owner only), funnels, and analytics bundles."
  },
  "debugbundle:automation:write": {
    label: "Manage alerts, webhooks, and GitHub automation",
    description:
      "Create, update, or delete alert rules, webhooks, and GitHub dispatch rules, and retry deliveries."
  },
  "debugbundle:reports:write": {
    label: "Generate Smart Reports and manage schedules",
    description:
      "Trigger or cancel report runs, manage report definitions, and update weekly review settings. All projects and admin/owner role required."
  }
};

function interactionErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.code === "custom_oauth_client_owner_mismatch") {
      return "This manual OAuth client belongs to a different DebugBundle user or organization.";
    }
    if (error.code === "email_verification_required") {
      return "Verify your DebugBundle email address before authorizing an AI assistant.";
    }
    if (error.status === 404 || error.status === 400) {
      return "This authorization request is invalid or has expired. Return to your AI client and try again.";
    }
  }
  return "This authorization request is unavailable right now. Return to your AI client and try again.";
}

export function CustomOAuthConsentPage(): JSX.Element {
  const { session } = useSession();
  const [searchParams] = useSearchParams();
  const interactionId = searchParams.get("interaction") ?? "";
  const validInteractionId = INTERACTION_ID_PATTERN.test(interactionId);

  const [interaction, setInteraction] = useState<CustomMcpOAuthInteractionRecord | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<CustomMcpScope[]>([]);
  const [writeSectionOpen, setWriteSectionOpen] = useState(false);
  const [projectScopeMode, setProjectScopeMode] = useState<"all" | "selected">("all");
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [submittingDecision, setSubmittingDecision] = useState<"allow" | "deny" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (errorMessage !== null) {
      errorRef.current?.focus();
    }
  }, [errorMessage]);

  useEffect(() => {
    if (!validInteractionId) {
      setErrorMessage(
        "This authorization request is invalid. Return to your AI client and start the connection again."
      );
      return;
    }

    let cancelled = false;
    void getCustomMcpOAuthInteraction(interactionId)
      .then((value) => {
        if (cancelled) return;
        setInteraction(value);
        const availableRead = value.available_scopes?.read ?? CUSTOM_MCP_READ_SCOPES;
        const availableWrite = value.available_scopes?.write ?? CUSTOM_MCP_WRITE_SCOPES;
        const requestedSet = new Set(value.requested_scopes);
        const requestedAllAdvertised =
          availableRead.every((scope) => requestedSet.has(scope)) &&
          availableWrite.every((scope) => requestedSet.has(scope));
        const legacyOpenAiReadScopes: readonly CustomMcpScope[] = [
          "debugbundle:projects:read",
          "debugbundle:incidents:read",
          "debugbundle:artifacts:read",
          "debugbundle:improvements:read",
          "debugbundle:analytics:read",
          "debugbundle:health:read",
          "debugbundle:reports:read"
        ];
        const requestedLegacySevenRead =
          value.requested_scopes.length === legacyOpenAiReadScopes.length &&
          legacyOpenAiReadScopes.every((scope) => requestedSet.has(scope));

        // Standard RFC 9728 MCP clients request every scope from scopes_supported; keep
        // consent read-only by default while still honoring deliberate narrow requests.
        const initialSelection: CustomMcpScope[] =
          value.requested_scopes.length === 0 || requestedAllAdvertised || requestedLegacySevenRead
            ? [...availableRead]
            : [...value.requested_scopes];
        const initialHasWrite = initialSelection.some((scope) => isCustomMcpWriteScope(scope));
        setSelectedScopes(initialSelection);
        setWriteSectionOpen(initialHasWrite);
        setSelectedProjectIds((value.projects ?? []).map((project) => project.project_id));
        setErrorMessage(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setErrorMessage(interactionErrorMessage(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [interactionId, validInteractionId, session?.user_id, session?.organization_id]);

  const loginContinuation = useMemo(
    () => `/oauth/custom-consent?interaction=${encodeURIComponent(interactionId)}`,
    [interactionId]
  );

  const readScopes: readonly CustomMcpReadScope[] =
    interaction?.available_scopes?.read ?? CUSTOM_MCP_READ_SCOPES;
  const writeScopes: readonly CustomMcpWriteScope[] =
    interaction?.available_scopes?.write ?? CUSTOM_MCP_WRITE_SCOPES;

  const effectiveScopes = useMemo(
    () =>
      projectScopeMode === "selected"
        ? selectedScopes.filter((scope) => !isCustomMcpOrgWideScope(scope))
        : selectedScopes,
    [projectScopeMode, selectedScopes]
  );

  const selectedWriteCount = useMemo(
    () => effectiveScopes.filter((scope) => isCustomMcpWriteScope(scope)).length,
    [effectiveScopes]
  );

  const accessPreset = useMemo<"read-only" | "full-management" | "">(() => {
    const eligibleRead = readScopes.filter(
      (scope) => projectScopeMode !== "selected" || !isCustomMcpOrgWideScope(scope)
    );
    const eligibleWrite = writeScopes.filter(
      (scope) => projectScopeMode !== "selected" || !isCustomMcpOrgWideScope(scope)
    );
    const hasAllRead = eligibleRead.every((scope) => effectiveScopes.includes(scope));
    const hasAllWrite = eligibleWrite.every((scope) => effectiveScopes.includes(scope));
    if (hasAllRead && selectedWriteCount === 0) {
      return "read-only";
    }
    if (hasAllRead && hasAllWrite) {
      return "full-management";
    }
    return "";
  }, [effectiveScopes, projectScopeMode, readScopes, selectedWriteCount, writeScopes]);

  function applyAccessPreset(next: string): void {
    if (next === "read-only") {
      setSelectedScopes([...readScopes]);
      setWriteSectionOpen(false);
    } else if (next === "full-management") {
      setSelectedScopes([...readScopes, ...writeScopes]);
      setWriteSectionOpen(true);
    }
  }

  function toggleScope(scope: CustomMcpScope, nextChecked: boolean): void {
    setSelectedScopes((current) =>
      nextChecked ? [...new Set([...current, scope])] : current.filter((value) => value !== scope)
    );
  }

  async function submitDecision(decision: "allow" | "deny"): Promise<void> {
    if (interaction === null || submittingDecision !== null) {
      return;
    }
    if (decision === "allow") {
      if (effectiveScopes.length === 0) {
        setErrorMessage("Select at least one permission to allow access.");
        return;
      }
      if (projectScopeMode === "selected" && selectedProjectIds.length === 0) {
        setErrorMessage("Select at least one project or switch to All authorized projects.");
        return;
      }
    }

    setSubmittingDecision(decision);
    setErrorMessage(null);
    try {
      const redirectUrl = await submitCustomMcpOAuthConsent({
        interactionId,
        decision,
        ...(decision === "allow"
          ? {
              scopes: effectiveScopes,
              projectIds: projectScopeMode === "selected" ? selectedProjectIds : null
            }
          : {})
      });
      window.location.assign(redirectUrl);
    } catch (error) {
      setErrorMessage(interactionErrorMessage(error));
    } finally {
      setSubmittingDecision(null);
    }
  }

  const projects = interaction?.projects ?? [];

  return (
    <AuthLayout
      title={
        interaction ? `Connect DebugBundle to ${interaction.client_name}` : "Connect AI Assistant"
      }
      description="Choose which projects and permissions this MCP client can access in your DebugBundle workspace."
      contentClassName="max-w-xl"
    >
      <div className="space-y-6">
        {errorMessage === null ? null : (
          <div ref={errorRef} tabIndex={-1}>
            <Notice tone="destructive" title="Authorization unavailable">
              {errorMessage}
            </Notice>
          </div>
        )}

        {interaction === null && errorMessage === null ? (
          <div
            className="flex items-center justify-center gap-3 py-8 text-sm text-muted-foreground"
            role="status"
          >
            <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
            Loading authorization request
          </div>
        ) : null}

        {interaction !== null && (interaction.authentication_required || session === null) ? (
          <div className="space-y-4">
            <Notice title="Sign in required">
              Sign in to your DebugBundle account to authorize{" "}
              <strong>{interaction.client_name}</strong> ({interaction.redirect_host}).
            </Notice>
            <Button asChild className="w-full">
              <Link to={`/login?next=${encodeURIComponent(loginContinuation)}`}>
                Sign in to continue
              </Link>
            </Button>
          </div>
        ) : null}

        {interaction !== null && !interaction.authentication_required && session !== null ? (
          <>
            <dl className="grid gap-3 rounded-lg border bg-background/70 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Requesting assistant</dt>
                <dd className="font-medium">{interaction.client_name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Callback host</dt>
                <dd className="font-mono text-xs font-medium">{interaction.redirect_host}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">DebugBundle organization</dt>
                <dd className="font-medium">{interaction.organization_name}</dd>
              </div>
            </dl>

            <FieldSet>
              <FieldLegend>Project access</FieldLegend>
              <FieldDescription>
                Choose whether this assistant can access every project you can use in this
                organization or only specific projects.
              </FieldDescription>
              <ToggleGroup
                type="single"
                variant="outline"
                aria-label="Project access scope"
                value={projectScopeMode}
                disabled={submittingDecision !== null}
                onValueChange={(next) => {
                  if (next === "all" || next === "selected") {
                    setProjectScopeMode(next);
                  }
                }}
              >
                <ToggleGroupItem value="all">All authorized projects</ToggleGroupItem>
                <ToggleGroupItem value="selected" disabled={projects.length === 0}>
                  Selected projects
                </ToggleGroupItem>
              </ToggleGroup>

              {projectScopeMode === "selected" ? (
                <FieldGroup data-slot="checkbox-group" className="mt-2">
                  {projects.map((project) => {
                    const checked = selectedProjectIds.includes(project.project_id);
                    return (
                      <Field key={project.project_id} orientation="horizontal">
                        <Checkbox
                          id={`custom-oauth-project-${project.project_id}`}
                          checked={checked}
                          disabled={submittingDecision !== null}
                          onCheckedChange={(nextChecked) => {
                            setSelectedProjectIds((current) =>
                              nextChecked === true
                                ? [...current, project.project_id]
                                : current.filter((id) => id !== project.project_id)
                            );
                          }}
                        />
                        <FieldContent>
                          <FieldLabel htmlFor={`custom-oauth-project-${project.project_id}`}>
                            {project.name}
                          </FieldLabel>
                        </FieldContent>
                      </Field>
                    );
                  })}
                </FieldGroup>
              ) : null}
            </FieldSet>

            <FieldSet>
              <FieldLegend>Access level</FieldLegend>
              <FieldDescription>
                Start with Read-only to inspect incidents and telemetry, or choose Full management
                to let this assistant triage issues and update monitoring, alerts, and reports.
              </FieldDescription>
              <ToggleGroup
                type="single"
                variant="outline"
                aria-label="Connection access level"
                value={accessPreset}
                disabled={submittingDecision !== null}
                onValueChange={applyAccessPreset}
              >
                <ToggleGroupItem value="read-only">Read-only</ToggleGroupItem>
                <ToggleGroupItem value="full-management">Full management</ToggleGroupItem>
              </ToggleGroup>
            </FieldSet>

            <FieldSet>
              <FieldLegend>Read permissions</FieldLegend>
              <FieldDescription>
                Turn off any read capability this assistant does not need.
              </FieldDescription>
              <FieldGroup data-slot="checkbox-group">
                {readScopes.map((scope) => {
                  const copy = SCOPE_COPY[scope];
                  const disabledByProjectSubset =
                    projectScopeMode === "selected" && isCustomMcpOrgWideScope(scope);
                  const checked = !disabledByProjectSubset && selectedScopes.includes(scope);
                  return (
                    <Field key={scope} orientation="horizontal">
                      <Checkbox
                        id={`custom-oauth-scope-${scope}`}
                        checked={checked}
                        disabled={submittingDecision !== null || disabledByProjectSubset}
                        onCheckedChange={(nextChecked) => toggleScope(scope, nextChecked === true)}
                      />
                      <FieldContent>
                        <FieldLabel htmlFor={`custom-oauth-scope-${scope}`}>
                          {copy.label}
                        </FieldLabel>
                        <FieldDescription>{copy.description}</FieldDescription>
                      </FieldContent>
                    </Field>
                  );
                })}
              </FieldGroup>
            </FieldSet>

            <Collapsible
              open={writeSectionOpen}
              onOpenChange={setWriteSectionOpen}
              className="overflow-hidden rounded-lg border bg-muted/20"
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="group/disclosure flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span>Management permissions (opt-in)</span>
                    <Badge variant={selectedWriteCount > 0 ? "secondary" : "outline"}>
                      {selectedWriteCount > 0 ? `${selectedWriteCount} enabled` : "Off by default"}
                    </Badge>
                  </span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/disclosure:rotate-90 motion-reduce:transition-none"
                  />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="border-t px-4 py-4">
                <FieldSet>
                  <FieldLegend className="sr-only">Management permissions</FieldLegend>
                  <FieldDescription>
                    Every management action stays bounded by your project role and is recorded in
                    your audit log.
                  </FieldDescription>
                  <FieldGroup data-slot="checkbox-group">
                    {writeScopes.map((scope) => {
                      const copy = SCOPE_COPY[scope];
                      const disabledByProjectSubset =
                        projectScopeMode === "selected" && isCustomMcpOrgWideScope(scope);
                      const checked = !disabledByProjectSubset && selectedScopes.includes(scope);
                      return (
                        <Field key={scope} orientation="horizontal">
                          <Checkbox
                            id={`custom-oauth-scope-${scope}`}
                            checked={checked}
                            disabled={submittingDecision !== null || disabledByProjectSubset}
                            onCheckedChange={(nextChecked) =>
                              toggleScope(scope, nextChecked === true)
                            }
                          />
                          <FieldContent>
                            <FieldLabel htmlFor={`custom-oauth-scope-${scope}`}>
                              {copy.label}
                            </FieldLabel>
                            <FieldDescription>{copy.description}</FieldDescription>
                          </FieldContent>
                        </Field>
                      );
                    })}
                  </FieldGroup>
                </FieldSet>
              </CollapsibleContent>
            </Collapsible>

            {selectedWriteCount > 0 ? (
              <Notice tone="warning" title="Management access enabled">
                This assistant will be able to triage incidents and findings or change the selected
                monitoring, automation, and report settings within your role permissions. Project
                deletion, billing, account deletion, and credential minting stay disabled. Every
                change is audit logged, and you can revoke access anytime from{" "}
                <Link to="/mcp" className="underline underline-offset-4">
                  AI &amp; MCP
                </Link>
                .
              </Notice>
            ) : (
              <Notice title="Read-only connection">
                This connection cannot resolve incidents, change settings, or delete data. You can
                revoke access at any time from{" "}
                <Link to="/mcp" className="underline underline-offset-4">
                  AI &amp; MCP
                </Link>
                .
              </Notice>
            )}

            <FieldGroup>
              <Field
                role="group"
                aria-label="Authorization decision"
                className="gap-2 sm:flex-row-reverse sm:items-center sm:justify-start"
              >
                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={submittingDecision !== null || effectiveScopes.length === 0}
                  onClick={() => void submitDecision("allow")}
                >
                  {submittingDecision === "allow" ? (
                    <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
                  ) : null}
                  {submittingDecision === "allow"
                    ? "Allowing access..."
                    : selectedWriteCount > 0
                      ? "Allow management access"
                      : "Allow access"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={submittingDecision !== null}
                  onClick={() => void submitDecision("deny")}
                >
                  {submittingDecision === "deny" ? (
                    <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
                  ) : null}
                  {submittingDecision === "deny" ? "Denying access..." : "Deny"}
                </Button>
              </Field>
            </FieldGroup>
          </>
        ) : null}
      </div>
    </AuthLayout>
  );
}
