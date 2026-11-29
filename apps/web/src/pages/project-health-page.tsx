import { TableActionsHead, TableRowActions } from "../components/system/table-row-actions.js";
import { AvailabilityHistory } from "../components/system/availability-history.js";
import { PendingButton } from "../components/system/pending-button.js";
import { PublicStatusSettingsDialog } from "../components/system/public-status-settings.js";
import {
  ActivityIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  Trash2Icon
} from "lucide-react";
import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";

import { DialogFormContent } from "../components/system/dialog-form-content.js";
import { PlanUpgradeCallout } from "../components/system/plan-upgrade-callout.js";
import { useProjectScopeOptions } from "../components/system/project-scope-controls.js";
import { ProjectResourceEmptyState } from "../components/system/project-resource-empty-state.js";
import { ProjectTabActions, type ProjectContext } from "../components/system/project-layout.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Dialog, DialogTrigger } from "../components/ui/dialog.js";
import { Notice } from "../components/ui/notice.js";
import { Skeleton } from "../components/ui/skeleton.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/ui/table.js";
import {
  createProjectAvailabilityCheck,
  deleteProjectAvailabilityCheck,
  isInvalidSessionError,
  testProjectAvailabilityCheck,
  updateProjectAvailabilityCheck,
  type AvailabilityCheckDailyRollupRecord,
  type AvailabilityCheckLimits,
  type AvailabilityCheckRecord,
  type AvailabilityCheckResultRecord,
  type AvailabilityCheckTestResult
} from "../lib/api.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { getProjectEffectiveRole } from "../lib/project-access.js";
import { useDelayedVisibility } from "../lib/use-delayed-visibility.js";
import { ProjectAlertsPage } from "./project-alerts-page.js";
import { NotificationCoverage } from "../components/system/notification-coverage.js";
import { defaultAvailabilityIncidentSeverity } from "../../../../packages/shared-types/src/availability-severity.js";
import { AvailabilityCheckFormFields } from "./availability-check-form-fields.js";
import {
  availabilityResultVariant,
  availabilityStatusVariant,
  buildCheckDraft,
  formatAvailabilityStatus,
  formatDateTime,
  formatPausedReason,
  getDefaultAvailabilityFailureThreshold,
  getDefaultAvailabilityCheckIntervalSeconds,
  getHealthChecksAutoRefreshIntervalMs,
  hasPendingInitialHealthCheckResult,
  getAvailabilityErrorMessage,
  loadProjectAvailabilityCheckHistory,
  loadProjectAvailabilityChecks,
  PENDING_HEALTH_CHECK_REFRESH_INTERVAL_MS,
  refreshProjectAvailabilityChecks,
  type AvailabilityCheckFormState
} from "./project-health-page-utils.js";

const DEFAULT_FORM_STATE: AvailabilityCheckFormState = {
  name: "",
  url: "",
  method: "GET",
  expected_status_min: "200",
  expected_status_max: "399",
  timeout_ms: "2500",
  interval_seconds: String(getDefaultAvailabilityCheckIntervalSeconds(null)),
  failure_threshold: "3",
  recovery_threshold: "2",
  environment: "",
  service_name: "",
  enabled: true
};

type FormMode = "create" | "edit";

export function ProjectHealthPage(): JSX.Element {
  const { project, projectId } = useOutletContext<ProjectContext>();
  const [checks, setChecks] = useState<AvailabilityCheckRecord[] | null>(null);
  const [limits, setLimits] = useState<AvailabilityCheckLimits | null>(null);
  const [selectedCheckId, setSelectedCheckId] = useState<string | null>(null);
  const [results, setResults] = useState<AvailabilityCheckResultRecord[] | null>(null);
  const [rollups, setRollups] = useState<AvailabilityCheckDailyRollupRecord[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [historyKey, setHistoryKey] = useState("");
  const selectedHistoryKey = `${projectId}:${selectedCheckId ?? ""}`;
  const historyIsCurrent = selectedHistoryKey === historyKey;
  const showChecksLoading = useDelayedVisibility(checks === null);
  const showResultsLoading = useDelayedVisibility(!historyIsCurrent || results === null);
  const showRollupsLoading = useDelayedVisibility(!historyIsCurrent || rollups === null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>("create");
  const [notificationCheck, setNotificationCheck] = useState<{
    projectId: string;
    check: AvailabilityCheckRecord;
  } | null>(null);
  const [editingCheckId, setEditingCheckId] = useState<string | null>(null);
  const [formState, setFormState] = useState<AvailabilityCheckFormState>({
    ...DEFAULT_FORM_STATE,
    environment: project.environment_default
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<AvailabilityCheckTestResult | null>(null);
  const [testMessage, setTestMessage] = useState<string | null>(null);
  const [deletingCheckId, setDeletingCheckId] = useState<string | null>(null);
  const [loadErrorMessage, setLoadErrorMessage] = useState<string | null>(null);

  const effectiveRole = getProjectEffectiveRole(project);
  const canManageChecks = effectiveRole === "owner" || effectiveRole === "admin";
  const selectedCheck = useMemo(
    () => (checks ?? []).find((check) => check.check_id === selectedCheckId) ?? null,
    [checks, selectedCheckId]
  );
  const hasPausedChecks = (checks ?? []).some((check) => check.status === "paused");
  const createDisabled =
    !canManageChecks ||
    limits === null ||
    (checks !== null && checks.length >= limits.max_checks_per_project);
  const defaultIntervalSeconds = getDefaultAvailabilityCheckIntervalSeconds(limits);
  const defaultFailureThreshold = getDefaultAvailabilityFailureThreshold(limits);
  const autoRefreshIntervalMs = getHealthChecksAutoRefreshIntervalMs(checks);
  const refreshIntervalMs = hasPendingInitialHealthCheckResult(checks)
    ? PENDING_HEALTH_CHECK_REFRESH_INTERVAL_MS
    : autoRefreshIntervalMs;
  const scopeOptions = useProjectScopeOptions(projectId, project.environment_default);
  const testResultNotice =
    testMessage === null ? null : (
      <Notice
        tone={testResult?.result.status === "success" ? "success" : "warning"}
        title={testResult === null ? "Test failed" : "Latest test result"}
      >
        <div className="space-y-1">
          <p>{testMessage}</p>
          {testResult === null ? null : (
            <p className="font-mono text-xs">
              {testResult.result.status} • {testResult.result.http_status ?? "no-status"} •{" "}
              {testResult.result.duration_ms}ms
            </p>
          )}
        </div>
      </Notice>
    );

  useEffect(() => {
    void loadProjectAvailabilityChecks({ projectId, setChecks, setLimits, setLoadErrorMessage });
  }, [projectId]);

  useEffect(() => {
    if (checks === null) {
      return;
    }

    if (checks.length === 0) {
      setSelectedCheckId(null);
      return;
    }

    if (selectedCheckId === null || !checks.some((check) => check.check_id === selectedCheckId)) {
      setSelectedCheckId(checks[0]!.check_id);
    }
  }, [checks, selectedCheckId]);

  useEffect(() => {
    if (selectedCheckId === null) return;
    let cancelled = false;
    setResults(null);
    setRollups(null);
    setHistoryError(null);
    setHistoryKey(selectedHistoryKey);
    void loadProjectAvailabilityCheckHistory({
      projectId,
      selectedCheckId,
      setResults: (value) => {
        if (!cancelled) setResults(value);
      },
      setRollups: (value) => {
        if (!cancelled) setRollups(value);
      },
      setHistoryError: (value) => {
        if (!cancelled) setHistoryError(value);
      },
      refresh: historyRevision > 0
    });
    return () => {
      cancelled = true;
    };
  }, [projectId, selectedCheckId, selectedHistoryKey, historyRevision]);

  useEffect(() => {
    if (refreshIntervalMs === null) {
      return;
    }

    let disposed = false;
    let timeoutId: number | null = null;

    const clearScheduledRefresh = (): void => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const scheduleNextRefresh = (): void => {
      clearScheduledRefresh();

      if (disposed || document.visibilityState !== "visible") {
        return;
      }

      timeoutId = window.setTimeout(() => {
        void runRefresh();
      }, refreshIntervalMs);
    };

    const runRefresh = async (): Promise<void> => {
      clearScheduledRefresh();

      try {
        const refreshState = await refreshProjectAvailabilityChecks({
          projectId,
          setChecks,
          setLimits,
          setLoadErrorMessage,
          preferredCheckId: selectedCheckId,
          setSelectedCheckId
        });

        if (refreshState.selectedCheckId !== null) {
          await loadProjectAvailabilityCheckHistory({
            projectId,
            selectedCheckId: refreshState.selectedCheckId,
            setResults: (value) => {
              if (!disposed) setResults(value);
            },
            setRollups: (value) => {
              if (!disposed) setRollups(value);
            },
            setHistoryError: (value) => {
              if (!disposed) setHistoryError(value);
            },
            refresh: true
          });
        }
      } catch (error) {
        if (!isInvalidSessionError(error)) {
          setLoadErrorMessage(getAvailabilityErrorMessage(error));
        }
      } finally {
        scheduleNextRefresh();
      }
    };

    const handleVisibilityChange = (): void => {
      if (document.visibilityState === "visible") {
        void runRefresh();
        return;
      }

      clearScheduledRefresh();
    };

    scheduleNextRefresh();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      clearScheduledRefresh();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [projectId, refreshIntervalMs, selectedCheckId]);

  function resetForm(mode: FormMode, check?: AvailabilityCheckRecord): void {
    setFormMode(mode);
    setEditingCheckId(check?.check_id ?? null);
    setTestResult(null);
    setTestMessage(null);

    if (check === undefined) {
      const defaultEnvironment = project.environment_default;
      setFormState({
        ...DEFAULT_FORM_STATE,
        interval_seconds: String(defaultIntervalSeconds),
        failure_threshold: String(defaultFailureThreshold),
        environment: defaultEnvironment
      });
      return;
    }

    setFormState({
      name: check.name,
      url: check.url,
      method: check.method,
      expected_status_min: String(check.expected_status_min),
      expected_status_max: String(check.expected_status_max),
      timeout_ms: String(check.timeout_ms),
      interval_seconds: String(check.interval_seconds),
      failure_threshold: String(check.failure_threshold),
      recovery_threshold: String(check.recovery_threshold),
      environment: check.environment,
      service_name: check.service_name ?? "",
      enabled: check.enabled
    });
  }

  function openCreateDialog(): void {
    resetForm("create");
    setIsFormOpen(true);
  }

  function openEditDialog(check: AvailabilityCheckRecord): void {
    resetForm("edit", check);
    setIsFormOpen(true);
  }

  function closeDialog(nextOpen: boolean): void {
    setIsFormOpen(nextOpen);
    if (!nextOpen) {
      setEditingCheckId(null);
      setTestResult(null);
      setTestMessage(null);
    }
  }

  async function handleSaveCheck(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) return;

    const draft = buildCheckDraft(formState);
    if (draft === null) {
      showErrorToast("Complete the health check fields with valid numeric values before saving.");
      return;
    }

    setIsSubmitting(true);

    try {
      const saved =
        formMode === "create"
          ? await createProjectAvailabilityCheck(projectId, draft)
          : await updateProjectAvailabilityCheck(projectId, editingCheckId!, draft);

      setIsFormOpen(false);
      const previousSeverity = checks?.find(
        (check) => check.check_id === saved.check_id
      )?.incident_severity;
      setNotificationCheck({
        projectId,
        check: {
          ...saved,
          incident_severity:
            saved.incident_severity ??
            draft.incident_severity ??
            previousSeverity ??
            (formMode === "create" && limits?.incident_severity_configurable
              ? defaultAvailabilityIncidentSeverity(saved.environment)
              : "high")
        }
      });
      showSuccessToast(
        formMode === "create"
          ? "Health check created successfully."
          : "Health check updated successfully."
      );
      try {
        await refreshProjectAvailabilityChecks({
          projectId,
          setChecks,
          setLimits,
          setLoadErrorMessage,
          preferredCheckId: saved.check_id,
          setSelectedCheckId
        });
      } catch (error) {
        setLoadErrorMessage(getAvailabilityErrorMessage(error));
      }
    } catch (error) {
      showErrorToast(getAvailabilityErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRunTest(): Promise<void> {
    const draft = buildCheckDraft(formState);
    if (draft === null) {
      showErrorToast(
        "Complete the URL, status range, and timeout values before testing the endpoint."
      );
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    setTestMessage(null);

    try {
      const tested = await testProjectAvailabilityCheck(projectId, {
        url: draft.url,
        method: draft.method,
        expected_status_min: draft.expected_status_min,
        expected_status_max: draft.expected_status_max,
        timeout_ms: draft.timeout_ms
      });
      setTestResult(tested);
      setTestMessage(
        tested.result.status === "success"
          ? "The endpoint responded within the expected status range."
          : "The endpoint responded, but the result did not match the expected healthy state."
      );
    } catch (error) {
      setTestResult(null);
      setTestMessage(getAvailabilityErrorMessage(error));
    } finally {
      setIsTesting(false);
    }
  }

  async function handleDeleteCheck(checkId: string): Promise<void> {
    setDeletingCheckId(checkId);

    try {
      await deleteProjectAvailabilityCheck(projectId, checkId);
      await refreshProjectAvailabilityChecks({
        projectId,
        setChecks,
        setLimits,
        setLoadErrorMessage,
        preferredCheckId: null,
        setSelectedCheckId
      });
      showSuccessToast("Health check deleted successfully.");
    } catch (error) {
      showErrorToast(getAvailabilityErrorMessage(error));
    } finally {
      setDeletingCheckId(null);
    }
  }

  return (
    <div className="space-y-4">
      <ProjectTabActions>
        <PublicStatusSettingsDialog key={projectId} project={project} checks={checks} />
        {canManageChecks ? (
          <Dialog open={isFormOpen} onOpenChange={closeDialog}>
            <DialogTrigger asChild>
              <Button type="button" onClick={openCreateDialog} disabled={createDisabled}>
                <PlusIcon data-icon="inline-start" />
                Create health check
              </Button>
            </DialogTrigger>
            <DialogFormContent
              title={formMode === "create" ? "Create health check" : "Edit health check"}
              description="Health checks poll a project-owned URL. When the failure threshold is crossed, DebugBundle opens a standard incident and reuses the same bundle and alert pipeline."
              size="lg"
              footer={
                <div className="flex w-full flex-col gap-3">
                  {testResultNotice}
                  <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleRunTest()}
                      disabled={isTesting || isSubmitting}
                    >
                      <ActivityIcon data-icon="inline-start" />
                      {isTesting ? "Testing..." : "Test endpoint"}
                    </Button>
                    <PendingButton pending={isSubmitting} type="submit" disabled={isSubmitting}>
                      {isSubmitting
                        ? formMode === "create"
                          ? "Creating..."
                          : "Saving..."
                        : formMode === "create"
                          ? "Create check"
                          : "Save changes"}
                    </PendingButton>
                  </div>
                </div>
              }
              onSubmit={(submitEvent) => void handleSaveCheck(submitEvent)}
            >
              <AvailabilityCheckFormFields
                formState={formState}
                environmentDefault={project.environment_default}
                savedSeverity={
                  checks?.find((check) => check.check_id === editingCheckId)?.incident_severity
                }
                editing={formMode === "edit"}
                limits={limits}
                scopeOptions={scopeOptions}
                setFormState={setFormState}
              />
              {isFormOpen ? (
                <NotificationCoverage
                  projectId={projectId}
                  environment={formState.environment.trim() || project.environment_default}
                  service={formState.service_name.trim()}
                  severity={
                    formState.incident_severity ??
                    checks?.find((check) => check.check_id === editingCheckId)?.incident_severity ??
                    (formMode === "create" && limits?.incident_severity_configurable
                      ? defaultAvailabilityIncidentSeverity(
                          formState.environment || project.environment_default
                        )
                      : "high")
                  }
                />
              ) : null}
            </DialogFormContent>
          </Dialog>
        ) : null}
      </ProjectTabActions>

      {notificationCheck?.projectId === projectId && notificationCheck.check.incident_severity ? (
        <Notice tone="info" title="Health check saved">
          <div className="flex flex-col items-start gap-3">
            <span>Review outage notifications for {notificationCheck.check.name}.</span>
            <NotificationCoverage
              projectId={projectId}
              environment={notificationCheck.check.environment}
              service={notificationCheck.check.service_name ?? ""}
              severity={notificationCheck.check.incident_severity}
              setupAction={
                <ProjectAlertsPage
                  healthCheckNotification={{
                    environment: notificationCheck.check.environment,
                    severity: notificationCheck.check.incident_severity
                  }}
                />
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setNotificationCheck(null)}
            >
              Skip for now
            </Button>
          </div>
        </Notice>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Health checks</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {loadErrorMessage === null ? null : (
              <Notice tone="warning" title="Could not refresh health checks">
                {loadErrorMessage}
              </Notice>
            )}

            {hasPausedChecks ? (
              <PlanUpgradeCallout
                eyebrow="Plan limits"
                title="Some saved health checks are paused by the current plan"
                description="Paused checks stay visible for configuration and history, but deterministic excess checks stop executing when project or organization count limits are exceeded."
              />
            ) : null}

            {showChecksLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : checks !== null && checks.length === 0 ? (
              <ProjectResourceEmptyState
                icon={ShieldAlertIcon}
                title="No health checks yet"
                description="Create an external health check for this project to track uptime and automatically open incidents when the endpoint degrades or goes down."
                {...(canManageChecks
                  ? {
                      actionLabel: "Create health check",
                      onAction: openCreateDialog
                    }
                  : {})}
              />
            ) : (
              <div className="overflow-x-auto">
                <Table className="min-w-[820px] table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-44">Name</TableHead>
                      <TableHead className="w-32">Status</TableHead>
                      <TableHead>Target</TableHead>
                      <TableHead className="w-24">Interval</TableHead>
                      <TableHead className="w-32">Last check</TableHead>
                      <TableActionsHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(checks ?? []).map((check) => {
                      const isSelected = check.check_id === selectedCheckId;
                      return (
                        <TableRow
                          key={check.check_id}
                          data-state={isSelected ? "selected" : undefined}
                          className="cursor-pointer"
                          onClick={() => setSelectedCheckId(check.check_id)}
                        >
                          <TableCell className="w-44 max-w-44 whitespace-normal">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="block max-w-full truncate font-medium text-foreground">
                                  {check.name}
                                </span>
                                {!check.enabled ? <Badge variant="outline">Disabled</Badge> : null}
                                {hasVisibleLinkedIncident(check) ? (
                                  <Badge variant="warning">
                                    <Link to={`/incidents/${check.linked_incident_id}`}>
                                      Open incident
                                    </Link>
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="truncate text-xs text-muted-foreground">
                                {check.environment}
                                {check.service_name === null ? "" : ` • ${check.service_name}`}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={availabilityStatusVariant(check.status)}>
                              {formatAvailabilityStatus(check.status)}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            <div className="space-y-1">
                              <p className="break-all font-mono text-xs text-foreground">
                                {check.method} {check.url}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Healthy when {check.expected_status_min}-{check.expected_status_max}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {check.interval_seconds}s
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                            {check.last_checked_at === null
                              ? "Never"
                              : formatDateTime(check.last_checked_at)}
                          </TableCell>
                          <TableRowActions
                            label={`Actions for ${check.name}`}
                            actions={
                              canManageChecks
                                ? [
                                    {
                                      label: "Edit",
                                      icon: PencilIcon,
                                      onSelect: () => openEditDialog(check)
                                    },
                                    {
                                      label: "Delete",
                                      icon: Trash2Icon,
                                      destructive: true,
                                      disabled: deletingCheckId === check.check_id,
                                      confirm: {
                                        title: "Delete health check?",
                                        description: `Delete ${check.name} and stop future polling. Existing incidents and saved 30-day history remain until normal retention cleanup removes them.`,
                                        label: "Delete check"
                                      },
                                      onSelect: () => void handleDeleteCheck(check.check_id)
                                    }
                                  ]
                                : []
                            }
                          />
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Selected check</CardTitle>
            <CardDescription>
              Current state, thresholds, and the last observed execution for the check in focus.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {selectedCheck === null ? (
              <ProjectResourceEmptyState
                icon={ActivityIcon}
                title="Select a health check"
                description="Pick a check from the table to inspect its recent uptime history."
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={availabilityStatusVariant(selectedCheck.status)}>
                    {formatAvailabilityStatus(selectedCheck.status)}
                  </Badge>
                  <Badge variant="outline">{selectedCheck.method}</Badge>
                  {selectedCheck.paused_reason === null ? null : (
                    <Badge variant="warning">
                      {formatPausedReason(selectedCheck.paused_reason)}
                    </Badge>
                  )}
                </div>
                <DetailRow label="URL" value={selectedCheck.url} monospace />
                <DetailRow
                  label="Healthy status range"
                  value={`${selectedCheck.expected_status_min}-${selectedCheck.expected_status_max}`}
                />
                <DetailRow
                  label="Failure threshold"
                  value={`${selectedCheck.failure_threshold} consecutive failures`}
                />
                <DetailRow
                  label="Recovery threshold"
                  value={`${selectedCheck.recovery_threshold} consecutive successes`}
                />
                <DetailRow
                  label="Last result"
                  value={
                    selectedCheck.last_result_status === null
                      ? "No checks yet"
                      : `${selectedCheck.last_result_status}${selectedCheck.last_result_http_status === null ? "" : ` (${selectedCheck.last_result_http_status})`}`
                  }
                />
                <DetailRow
                  label="Last duration"
                  value={
                    selectedCheck.last_result_duration_ms === null
                      ? "No checks yet"
                      : `${selectedCheck.last_result_duration_ms}ms`
                  }
                />
                <DetailRow
                  label="Next scheduled check"
                  value={
                    selectedCheck.next_check_at === null
                      ? "Pending save"
                      : formatDateTime(selectedCheck.next_check_at)
                  }
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {selectedCheck?.maintenance_active ? (
        <Notice title="Platform maintenance in progress" />
      ) : selectedCheck?.maintenance_verification_pending ? (
        <Notice title="Awaiting verified checks after maintenance" />
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Recent executions</CardTitle>
            <CardDescription>
              The latest raw health-check attempts for the selected endpoint.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {selectedCheck === null ? (
              <ProjectResourceEmptyState
                icon={ActivityIcon}
                title="No check selected"
                description="Choose a health check to inspect its latest executions."
              />
            ) : showResultsLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : results !== null && results.length === 0 ? (
              <ProjectResourceEmptyState
                icon={ActivityIcon}
                title="No executions yet"
                description="This check has been saved, but DebugBundle has not recorded a completed poll yet."
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Status</TableHead>
                      <TableHead>HTTP</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Started</TableHead>
                      <TableHead>Final URL</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(historyIsCurrent ? (results ?? []) : []).map((result) => (
                      <TableRow key={result.result_id}>
                        <TableCell>
                          <Badge variant={availabilityResultVariant(result.status)}>
                            {result.status}
                          </Badge>
                          {result.maintenance_window_id ? (
                            <span className="ml-2 text-xs text-muted-foreground">Maintenance</span>
                          ) : null}
                        </TableCell>
                        <TableCell>{result.http_status ?? "none"}</TableCell>
                        <TableCell>{result.duration_ms}ms</TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                          {formatDateTime(result.started_at)}
                        </TableCell>
                        <TableCell className="max-w-80 truncate font-mono text-xs">
                          {result.final_url}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>30-day daily history</CardTitle>
          </CardHeader>
          <CardContent>
            {selectedCheck === null ? (
              <ProjectResourceEmptyState
                icon={RotateCcwIcon}
                title="No check selected"
                description="Choose a health check to inspect its retained daily uptime history."
              />
            ) : showRollupsLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : historyIsCurrent && historyError !== null ? (
              <Notice tone="warning" title="Could not load daily history">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setHistoryRevision((version) => version + 1)}
                >
                  Retry
                </Button>
              </Notice>
            ) : historyIsCurrent && rollups !== null && rollups.length === 0 ? (
              <ProjectResourceEmptyState
                icon={RotateCcwIcon}
                title="No daily history yet"
                description="Daily history appears after DebugBundle records completed checks for this endpoint."
              />
            ) : historyIsCurrent && rollups !== null ? (
              <AvailabilityHistory
                key={selectedHistoryKey}
                rollups={rollups}
                failureThreshold={selectedCheck.failure_threshold}
              />
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function hasVisibleLinkedIncident(check: AvailabilityCheckRecord): boolean {
  if (check.linked_incident_id === null) {
    return false;
  }

  return (
    check.linked_incident_status === "open" ||
    check.linked_incident_status === "regressed" ||
    check.linked_incident_status == null
  );
}

function DetailRow(input: { label: string; value: string; monospace?: boolean }): JSX.Element {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {input.label}
      </p>
      <p
        className={
          input.monospace
            ? "break-all font-mono text-sm text-foreground"
            : "text-sm text-foreground"
        }
      >
        {input.value}
      </p>
    </div>
  );
}
