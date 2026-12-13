import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import {
  SecurityPreviewSchema,
  SecurityRouteScopeSchema,
  SecuritySourceScopeSchema,
  type SecurityOverview,
  type SecurityPreview,
  type SecuritySource
} from "../../../../../packages/shared-types/src/security-events.js";
import { securityErrorMessage, sendSecurityOperation } from "../../lib/api-security.js";
import { showErrorToast, showSuccessToast } from "../../lib/notify.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { CollapsibleCard } from "../ui/collapsible-card.js";
import { Dialog, DialogTrigger } from "../ui/dialog.js";
import { Field, FieldDescription, FieldLabel } from "../ui/field.js";
import { Input } from "../ui/input.js";
import { Notice } from "../ui/notice.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../ui/select.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { DialogFormContent } from "./dialog-form-content.js";
import { MetadataSeparator } from "./metadata-separator.js";
import { PendingButton } from "./pending-button.js";
import { PlaintextTokenReveal } from "./plaintext-token-reveal.js";
import { ProjectScopeSelect, useProjectScopeOptions } from "./project-scope-controls.js";
import { ResourceDeleteDialog } from "./resource-delete-dialog.js";

const CredentialResponseSchema = z.object({ id: z.string().guid(), secret: z.string() });

function RouteCoverageResult({ preview }: { preview: SecurityPreview }): JSX.Element {
  const coverage = preview.coverage;
  const describeChannels = (states: Record<string, string>): string =>
    Object.entries(states)
      .filter(([, state]) => state !== "unconfigured")
      .map(([channel, state]) => `${channel} (${state})`)
      .join(", ") || "no matching destination";

  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
      <p className="font-medium">
        {preview.state === "inactive"
          ? "Inactive under current capture policy. Promote this status or route in Capture Policy to capture it."
          : preview.state === "threshold"
            ? `Threshold rule: ${preview.count} events in ${preview.window_seconds}s grouped by ${preview.group_by}.`
            : preview.state === "immediate"
              ? "Eligible for immediate capture and monitoring."
              : `Winning capture rule applies ${preview.state}.`}
      </p>
      {preview.incident_status ? (
        <p className="text-muted-foreground">
          {preview.incident_status === "resolved"
            ? "A matching incident is resolved; the next qualifying match can reopen it."
            : "A matching incident is currently active."}
        </p>
      ) : null}
      {coverage ? (
        <div className="space-y-1 text-muted-foreground">
          <p>New incident alerts: {describeChannels(coverage.new_incident)}</p>
          <p>Regression alerts: {describeChannels(coverage.incident_regressed)}</p>
        </div>
      ) : null}
    </div>
  );
}

export function SecurityMonitoringCard({
  projectId,
  projectPath,
  defaultEnvironment,
  sources,
  requestCoverage,
  canManageSources,
  onChanged
}: {
  projectId: string;
  projectPath: string;
  defaultEnvironment: string;
  sources: SecuritySource[];
  requestCoverage: SecurityOverview["request_coverage"];
  canManageSources: boolean;
  onChanged: () => void;
}): JSX.Element {
  const normalizedDefaultEnv = defaultEnvironment || "production";
  const scopeOptions = useProjectScopeOptions(projectId, normalizedDefaultEnv);
  const serviceOptions = useMemo(
    () =>
      Array.from(
        new Set([...scopeOptions.services, ...sources.map((s) => s.service)].filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [scopeOptions.services, sources]
  );
  const environmentOptions = useMemo(
    () =>
      Array.from(
        new Set(
          [
            normalizedDefaultEnv,
            ...scopeOptions.environments,
            ...sources.map((s) => s.environment)
          ].filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [normalizedDefaultEnv, scopeOptions.environments, sources]
  );

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [service, setService] = useState(() => serviceOptions[0] ?? "api");
  const serviceTouched = useRef(false);
  const [environment, setEnvironment] = useState(normalizedDefaultEnv);
  const [createError, setCreateError] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewService, setPreviewService] = useState(() => serviceOptions[0] ?? "api");
  const previewServiceTouched = useRef(false);
  const [previewEnv, setPreviewEnv] = useState(normalizedDefaultEnv);

  // Align initial default service with the project's first known service once loaded.
  useEffect(() => {
    const firstKnown = serviceOptions[0];
    if (!firstKnown) return;
    if (!serviceTouched.current) setService(firstKnown);
    if (!previewServiceTouched.current) setPreviewService(firstKnown);
  }, [serviceOptions]);
  const [previewMethod, setPreviewMethod] = useState<
    "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS"
  >("POST");
  const [previewPath, setPreviewPath] = useState("/login");
  const [previewStatus, setPreviewStatus] = useState<401 | 403 | 429>(401);
  const [previewResult, setPreviewResult] = useState<SecurityPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  async function toggleSource(source: SecuritySource): Promise<void> {
    setBusyKey(`toggle:${source.id}`);
    try {
      await sendSecurityOperation(projectId, {
        op: "configure",
        id: source.id,
        enabled: !source.enabled
      });
      showSuccessToast(
        source.enabled ? "Security source paused." : "Security source resumed."
      );
      onChanged();
    } catch (error) {
      showErrorToast(securityErrorMessage(error));
    } finally {
      setBusyKey(null);
    }
  }

  async function rotateSource(source: SecuritySource): Promise<void> {
    setBusyKey(`rotate:${source.id}`);
    try {
      const result = CredentialResponseSchema.parse(
        await sendSecurityOperation(projectId, { op: "rotate", id: source.id })
      );
      setRevealedSecret(result.secret);
      showSuccessToast("Security source token rotated. Copy the new token now.");
      onChanged();
    } catch (error) {
      showErrorToast(securityErrorMessage(error));
    } finally {
      setBusyKey(null);
    }
  }

  async function confirmRevoke(source: SecuritySource): Promise<void> {
    setBusyKey(`revoke:${source.id}`);
    try {
      await sendSecurityOperation(projectId, { op: "revoke", id: source.id });
      showSuccessToast("Security source revoked.");
      onChanged();
    } catch (error) {
      showErrorToast(securityErrorMessage(error));
    } finally {
      setBusyKey(null);
    }
  }

  async function submitCreateSource(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = SecuritySourceScopeSchema.safeParse({
      service: service.trim(),
      environment: environment.trim()
    });
    if (!parsed.success) {
      setCreateError("Enter valid service and environment names (letters, digits, ., _, -).");
      return;
    }
    setBusyKey("create");
    setCreateError(null);
    try {
      const result = CredentialResponseSchema.parse(
        await sendSecurityOperation(projectId, { op: "create", ...parsed.data })
      );
      setRevealedSecret(result.secret);
      setCreateOpen(false);
      showSuccessToast("Server security source created. Copy the token now.");
      onChanged();
    } catch (error) {
      setCreateError(securityErrorMessage(error));
    } finally {
      setBusyKey(null);
    }
  }

  async function submitRoutePreview(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = SecurityRouteScopeSchema.safeParse({
      service: previewService.trim(),
      environment: previewEnv.trim(),
      method: previewMethod,
      path: previewPath.trim(),
      status: previewStatus
    });
    if (!parsed.success) {
      setPreviewError(
        "Enter a valid service, environment, and absolute path (for example /login or /wp-login.php)."
      );
      return;
    }
    setBusyKey("preview");
    setPreviewError(null);
    try {
      const result = SecurityPreviewSchema.parse(
        await sendSecurityOperation(projectId, { op: "preview", scope: parsed.data })
      );
      setPreviewResult(result);
    } catch (error) {
      setPreviewError(securityErrorMessage(error));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <>
      {revealedSecret ? (
        <div className="space-y-2">
          <PlaintextTokenReveal
            title="Server security source token"
            description="Store this secret in your backend environment as DEBUGBUNDLE_SECURITY_SECRET. It is shown only once."
            value={revealedSecret}
            regionLabel="Server security source token"
          />
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRevealedSecret(null)}
            >
              Hide token
            </Button>
          </div>
        </div>
      ) : null}

      <CollapsibleCard
        title="Monitoring and sources"
        description="Automatic request monitoring works out of the box. Add optional server sources for authenticated SDK security decisions."
        defaultOpen={sources.length === 0}
      >
        <div className="space-y-6">
          <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">Automatic request monitoring</span>
                {requestCoverage ? (
                  <Badge variant="outline">Preset: {requestCoverage.preset}</Badge>
                ) : null}
              </div>
              {requestCoverage ? (
                <div className="flex flex-wrap items-center gap-2">
                  {(["401", "403", "404", "429"] as const).map((code) => {
                    const state = requestCoverage.statuses[code];
                    return (
                      <Badge
                        key={code}
                        variant={
                          state === "inactive"
                            ? "secondary"
                            : state === "selected_routes"
                              ? "outline"
                              : "success"
                        }
                      >
                        HTTP {code}: {state.replaceAll("_", " ")}
                      </Badge>
                    );
                  })}
                </div>
              ) : (
                <p className="text-muted-foreground">
                  Capture policy status is temporarily unavailable.
                </p>
              )}
              <p className="text-muted-foreground">
                Qualifying medium, high, and critical security findings automatically use your{" "}
                <Link
                  className="text-foreground underline underline-offset-4"
                  to={`${projectPath}/alerts`}
                >
                  project alert rules
                </Link>
                .{" "}
                <Link
                  className="text-foreground underline underline-offset-4"
                  to={`${projectPath}/settings`}
                >
                  Adjust capture policy
                </Link>
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Dialog
                open={previewOpen}
                onOpenChange={(next) => {
                  setPreviewOpen(next);
                  if (next) {
                    setPreviewResult(null);
                    setPreviewError(null);
                  }
                }}
              >
                <DialogTrigger asChild>
                  <Button type="button" variant="outline" size="sm">
                    Check route coverage
                  </Button>
                </DialogTrigger>
                <DialogFormContent
                  title="Check route coverage"
                  description="Preview how your current capture policy and alert rules treat a specific HTTP status on a route."
                  onSubmit={(event) => void submitRoutePreview(event)}
                  footer={
                    <PendingButton pending={busyKey === "preview"} type="submit">
                      {busyKey === "preview" ? "Checking..." : "Check coverage"}
                    </PendingButton>
                  }
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="security-preview-service">Service</FieldLabel>
                      <ProjectScopeSelect
                        id="security-preview-service"
                        label="Service"
                        value={previewService}
                        options={serviceOptions}
                        allLabel="All services"
                        includeAll={false}
                        onValueChange={(next) => {
                          previewServiceTouched.current = true;
                          setPreviewService(next);
                        }}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="security-preview-env">Environment</FieldLabel>
                      <ProjectScopeSelect
                        id="security-preview-env"
                        label="Environment"
                        value={previewEnv}
                        options={environmentOptions}
                        allLabel="All environments"
                        includeAll={false}
                        onValueChange={setPreviewEnv}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="security-preview-method">Method</FieldLabel>
                      <Select
                        value={previewMethod}
                        onValueChange={(v) => setPreviewMethod(v as typeof previewMethod)}
                      >
                        <SelectTrigger id="security-preview-method">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const).map(
                            (m) => (
                              <SelectItem key={m} value={m}>
                                {m}
                              </SelectItem>
                            )
                          )}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="security-preview-status">HTTP status</FieldLabel>
                      <Select
                        value={String(previewStatus)}
                        onValueChange={(v) => setPreviewStatus(Number(v) as 401 | 403 | 429)}
                      >
                        <SelectTrigger id="security-preview-status">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="401">401 Unauthorized</SelectItem>
                          <SelectItem value="403">403 Forbidden</SelectItem>
                          <SelectItem value="429">429 Too Many Requests</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor="security-preview-path">Route path</FieldLabel>
                    <Input
                      id="security-preview-path"
                      value={previewPath}
                      placeholder="/login or /wp-login.php"
                      onChange={(e) => setPreviewPath(e.currentTarget.value)}
                    />
                    <FieldDescription>
                      Exact path without query string (dots such as .php are supported).
                    </FieldDescription>
                  </Field>
                  {previewError ? <Notice tone="warning">{previewError}</Notice> : null}
                  {previewResult ? <RouteCoverageResult preview={previewResult} /> : null}
                </DialogFormContent>
              </Dialog>

              {canManageSources ? (
                <Dialog
                  open={createOpen}
                  onOpenChange={(next) => {
                    setCreateOpen(next);
                    if (next) setCreateError(null);
                  }}
                >
                  <DialogTrigger asChild>
                    <Button type="button" size="sm">
                      Add server source
                    </Button>
                  </DialogTrigger>
                  <DialogFormContent
                    title="Add server security source"
                    description="Issue a dedicated server-only token for backend SDK security events such as failed sign-ins, admin denials, and revoked credentials."
                    onSubmit={(event) => void submitCreateSource(event)}
                    footer={
                      <PendingButton pending={busyKey === "create"} type="submit">
                        {busyKey === "create" ? "Creating..." : "Create source"}
                      </PendingButton>
                    }
                  >
                    <Field>
                      <FieldLabel htmlFor="security-source-service">Service</FieldLabel>
                      <ProjectScopeSelect
                        id="security-source-service"
                        label="Service"
                        value={service}
                        options={serviceOptions}
                        allLabel="All services"
                        includeAll={false}
                        onValueChange={(next) => {
                          serviceTouched.current = true;
                          setService(next);
                        }}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="security-source-env">Environment</FieldLabel>
                      <ProjectScopeSelect
                        id="security-source-env"
                        label="Environment"
                        value={environment}
                        options={environmentOptions}
                        allLabel="All environments"
                        includeAll={false}
                        onValueChange={setEnvironment}
                      />
                    </Field>
                    {createError ? <Notice tone="warning">{createError}</Notice> : null}
                  </DialogFormContent>
                </Dialog>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-medium">Active and historical sources</h4>
            {sources.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Automatic sources appear once qualifying request errors arrive. Add a server source
                to send structured SDK security decisions.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Source</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Received</TableHead>
                    {canManageSources ? <TableHead className="text-right">Actions</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sources.map((source) => (
                    <TableRow key={source.id}>
                      <TableCell className="font-medium">
                        {source.service}
                        <MetadataSeparator />
                        <span className="text-muted-foreground">{source.environment}</span>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {source.automatic ? "Automatic requests" : "Server SDK"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              source.revoked
                                ? "secondary"
                                : source.enabled
                                  ? "success"
                                  : "secondary"
                            }
                          >
                            {source.revoked
                              ? "Revoked"
                              : source.enabled
                                ? "Active"
                                : "Paused"}
                          </Badge>
                          {source.limited ? <Badge variant="warning">Limited</Badge> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {source.received.toLocaleString()}
                      </TableCell>
                      {canManageSources ? (
                        <TableCell className="text-right">
                          {source.revoked ? (
                            <span className="text-xs text-muted-foreground">Revoked</span>
                          ) : (
                            <div className="flex flex-wrap justify-end gap-2">
                              <PendingButton
                                type="button"
                                variant="outline"
                                size="sm"
                                pending={busyKey === `toggle:${source.id}`}
                                disabled={busyKey !== null}
                                onClick={() => void toggleSource(source)}
                              >
                                {source.enabled ? "Pause" : "Resume"}
                              </PendingButton>
                              {!source.automatic ? (
                                <>
                                  <PendingButton
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    pending={busyKey === `rotate:${source.id}`}
                                    disabled={busyKey !== null}
                                    onClick={() => void rotateSource(source)}
                                  >
                                    Rotate
                                  </PendingButton>
                                  <ResourceDeleteDialog
                                    label={`Revoke ${source.service} (${source.environment})`}
                                    triggerLabel="Revoke"
                                    description={`Revoking ${source.service} (${source.environment}) immediately stops event admission with its current token. Existing findings remain visible for 30 days.`}
                                    disabled={busyKey !== null}
                                    onConfirm={() => void confirmRevoke(source)}
                                  />
                                </>
                              ) : null}
                            </div>
                          )}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </CollapsibleCard>
    </>
  );
}
