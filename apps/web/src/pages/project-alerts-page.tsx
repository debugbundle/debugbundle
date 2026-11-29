import { AlertRulesTable } from "../components/system/alert-rules-table.js";
import { getAlertScope, reconcileAlertScopeRead } from "../lib/alert-scope.js";
import { PendingButton } from "../components/system/pending-button.js";
import {
  TEAM_ALERT_CHANNEL_OPTIONS,
  STANDARD_ALERT_CHANNEL_OPTIONS,
  ALERT_SEVERITY_LIFECYCLE_DEFAULT,
  SECONDS_PER_DAY,
  buildAlertRulePayload,
  getDefaultCooldownDays,
  getDestinationLabel,
  getDestinationDescription
} from "../lib/alert-form.js";
export * from "../lib/alert-form.js";
import { AlertGroupsCard } from "../components/system/alert-groups-card.js";
import { AlertDeliveryFields } from "../components/system/alert-delivery-fields.js";
import { AlertRuleFields } from "../components/system/alert-rule-fields.js";
import { durationFromSeconds } from "../lib/duration-form.js";
import { PlaintextTokenReveal } from "../components/system/plaintext-token-reveal.js";
import { BellRingIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { getTierCapabilities } from "../../../../packages/shared-types/src/index.js";
import { DialogFormContent } from "../components/system/dialog-form-content.js";
import { CalloutCard } from "../components/system/callout-card.js";
import { ConnectedSlackDestinationField } from "../components/system/connected-slack-destination-field.js";
import { ProjectResourceEmptyState } from "../components/system/project-resource-empty-state.js";
import { ProjectTabActions, type ProjectContext } from "../components/system/project-layout.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Dialog, DialogTrigger } from "../components/ui/dialog.js";
import { Field, FieldDescription, FieldLabel } from "../components/ui/field.js";
import { Input } from "../components/ui/input.js";

import { Skeleton } from "../components/ui/skeleton.js";
import {
  createProjectAlert,
  deleteAlert,
  listProjectAlerts,
  updateProjectAlert,
  type AlertChannel,
  type AlertConditionType,
  type AlertSeverityLifecycleScope,
  type AlertRecord
} from "../lib/api.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { getProjectEffectiveRole } from "../lib/project-access.js";
import { useSession } from "../lib/session.js";
import {
  deleteProjectSlackDestination,
  getSlackInstallUrl,
  listProjectSlackDestinations,
  testProjectSlackDestination,
  type SlackDestinationRecord
} from "../lib/slack-api.js";
import {
  formatSlackDestinationLabel,
  getSlackDestinationErrorMessage,
  resolveSlackDestinationSelection
} from "../lib/slack-destinations.js";
import { useDelayedVisibility } from "../lib/use-delayed-visibility.js";

const ALERT_RULE_LIST_LIMIT = 100;

export function ProjectAlertsPage({
  healthCheckNotification
}: {
  healthCheckNotification?: { environment: string; severity: "medium" | "high" | "critical" };
} = {}): JSX.Element {
  const { project, projectId } = useOutletContext<ProjectContext>();
  const { session } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [alerts, setAlerts] = useState<AlertRecord[] | null>(null);
  const [alertsError, setAlertsError] = useState(false);
  const [alertsRevision, setAlertsRevision] = useState(0);
  const projectGeneration = useRef(0);
  const alertsReadGeneration = useRef(0);
  const alertsLoaded = useRef(false);
  const deletedAlertIds = useRef(new Set<string>());
  const showAlertsLoading = useDelayedVisibility(alerts === null && !alertsError);
  const [slackDestinations, setSlackDestinations] = useState<SlackDestinationRecord[]>([]);
  const [slackDestinationsLoaded, setSlackDestinationsLoaded] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isConnectingSlack, setIsConnectingSlack] = useState(false);
  const [slackTestDestinationId, setSlackTestDestinationId] = useState<string | null>(null);
  const [slackDeleteDestinationId, setSlackDeleteDestinationId] = useState<string | null>(null);
  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [serviceId, setServiceId] = useState("");
  const [environments, setEnvironments] = useState<string[] | undefined>();
  const [enabled, setEnabled] = useState(true);
  const [digestWindow, setDigestWindow] = useState("");
  const [cooldownScope, setCooldownScope] = useState("");
  const [signingRequested, setSigningRequested] = useState(false);
  const [signingSecret, setSigningSecret] = useState<string | null>(null);
  const [slackDirect, setSlackDirect] = useState(false);
  const [channel, setChannel] = useState<AlertChannel>("email");
  const [conditionType, setConditionType] = useState<AlertConditionType>("new_incident");
  const [severityLifecycleScope, setSeverityLifecycleScope] = useState<AlertSeverityLifecycleScope>(
    ALERT_SEVERITY_LIFECYCLE_DEFAULT
  );
  const [severityMin, setSeverityMin] = useState<"" | "low" | "medium" | "high" | "critical">("");
  const [cooldown, setCooldown] = useState(() => durationFromSeconds(SECONDS_PER_DAY));
  const [isCooldownPristine, setIsCooldownPristine] = useState(true);
  const [emailRecipient, setEmailRecipient] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [selectedSlackDestinationId, setSelectedSlackDestinationId] = useState("");
  const [preferredSlackDestinationId, setPreferredSlackDestinationId] = useState<string | null>(
    null
  );
  const slackEnabled = getTierCapabilities(project.organization_plan).slack_integration;
  const effectiveRole = getProjectEffectiveRole(project);
  const canManageIntegrations = effectiveRole === "owner" || effectiveRole === "admin";
  const channelOptions = slackEnabled ? TEAM_ALERT_CHANNEL_OPTIONS : STANDARD_ALERT_CHANNEL_OPTIONS;
  useEffect(() => {
    let active = true;
    alertsReadGeneration.current += 1;
    alertsLoaded.current = false;
    deletedAlertIds.current = new Set();
    setAlerts(null);
    setAlertsError(false);
    void listProjectAlerts(projectId, ALERT_RULE_LIST_LIMIT, {
      includeScope: true,
      includeEnvironments: true
    }).then(
      (records) => {
        if (!active || alertsLoaded.current) return;
        alertsLoaded.current = true;
        setAlerts((current) =>
          reconcileAlertScopeRead(current, records, true, deletedAlertIds.current)
        );
        setAlertsError(false);
      },
      () => {
        if (active && !alertsLoaded.current) setAlertsError(true);
      }
    );
    return () => {
      active = false;
    };
  }, [projectId, alertsRevision]);
  useEffect(() => {
    projectGeneration.current += 1;
    setIsCreateOpen(false);
    setEditingAlertId(null);
    setSigningSecret(null);
    setSlackDestinations([]);
    setSlackDestinationsLoaded(false);
    setIsConnectingSlack(false);
    setSlackTestDestinationId(null);
    setSlackDeleteDestinationId(null);
    setIsSaving(false);
    return () => {
      projectGeneration.current += 1;
    };
  }, [projectId]);

  const resolvedProjectId = projectId;

  async function refreshAlertScopes(): Promise<void> {
    const generation = projectGeneration.current;
    const readGeneration = ++alertsReadGeneration.current;
    try {
      const records = await listProjectAlerts(projectId, ALERT_RULE_LIST_LIMIT, {
        includeScope: true,
        includeEnvironments: true
      });
      if (
        generation !== projectGeneration.current ||
        readGeneration !== alertsReadGeneration.current
      )
        return;
      const includeMissing = !alertsLoaded.current;
      alertsLoaded.current = true;
      setAlerts((current) =>
        reconcileAlertScopeRead(current, records, includeMissing, deletedAlertIds.current)
      );
      setAlertsError(false);
    } catch {
      // The mutation already succeeded. Keep its result and unavailable scope;
      // never retry the write or report a failed save because this read failed.
    }
  }

  async function refreshSlackDestinations(
    nextPreferredDestinationId: string | null = preferredSlackDestinationId
  ): Promise<void> {
    const generation = projectGeneration.current;
    try {
      const destinations = await listProjectSlackDestinations(projectId);
      if (generation !== projectGeneration.current) return;
      setSlackDestinations(destinations);
      const resolvedDestinationId = resolveSlackDestinationSelection(
        destinations,
        nextPreferredDestinationId
      );
      if (resolvedDestinationId !== null) {
        setSelectedSlackDestinationId(resolvedDestinationId);
      }
    } catch {
      if (generation === projectGeneration.current) setSlackDestinations([]);
    } finally {
      if (generation === projectGeneration.current) setSlackDestinationsLoaded(true);
    }
  }

  useEffect(() => {
    void refreshSlackDestinations();
  }, [projectId, slackEnabled]);

  useEffect(() => {
    if (editingAlertId !== null) return;
    if (channelOptions.some((option) => option.value === channel && option.disabled !== true)) {
      return;
    }

    setChannel(channelOptions.find((option) => option.disabled !== true)?.value ?? "email");
  }, [channel, channelOptions, editingAlertId]);

  function resetAlertForm(nextChannel: AlertChannel = "email"): void {
    setChannel(nextChannel);
    setServiceId("");
    setEnvironments(healthCheckNotification ? [healthCheckNotification.environment] : undefined);
    setEnabled(true);
    setDigestWindow("");
    setCooldownScope("");
    setSigningRequested(false);
    setSlackDirect(false);
    setConditionType(healthCheckNotification ? "severity_threshold" : "new_incident");
    setSeverityLifecycleScope(ALERT_SEVERITY_LIFECYCLE_DEFAULT);
    setSeverityMin(healthCheckNotification?.severity ?? "");
    setCooldown(durationFromSeconds(Number(getDefaultCooldownDays(nextChannel)) * SECONDS_PER_DAY));
    setIsCooldownPristine(true);
    setEmailRecipient(session?.email ?? "");
    setDestinationUrl("");
    setSelectedSlackDestinationId(
      resolveSlackDestinationSelection(slackDestinations, preferredSlackDestinationId) ?? ""
    );
  }

  function handleCreateOpenChange(nextOpen: boolean): void {
    setIsCreateOpen(nextOpen);

    if (nextOpen) {
      if (editingAlertId === null) {
        resetAlertForm();
      }
    } else {
      setEditingAlertId(null);
    }
  }

  useEffect(() => {
    if (!slackEnabled || channel !== "slack" || selectedSlackDestinationId.length > 0) {
      return;
    }

    const resolvedDestinationId = resolveSlackDestinationSelection(
      slackDestinations,
      preferredSlackDestinationId
    );
    if (resolvedDestinationId !== null) {
      setSelectedSlackDestinationId(resolvedDestinationId);
    }
  }, [
    channel,
    preferredSlackDestinationId,
    selectedSlackDestinationId,
    slackDestinations,
    slackEnabled
  ]);

  useEffect(() => {
    if (!isCooldownPristine) {
      return;
    }

    setCooldown(durationFromSeconds(Number(getDefaultCooldownDays(channel)) * SECONDS_PER_DAY));
  }, [channel, isCooldownPristine]);

  useEffect(() => {
    const slackConnectStatus = searchParams.get("slack_connect");
    if (slackConnectStatus === null) {
      return;
    }

    const nextPreferredDestinationId = searchParams.get("slack_destination_id");
    setPreferredSlackDestinationId(nextPreferredDestinationId);

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("slack_connect");
    nextSearchParams.delete("slack_destination_id");
    setSearchParams(nextSearchParams, { replace: true });

    if (slackConnectStatus === "success") {
      resetAlertForm("slack");
      setIsCreateOpen(true);
      showSuccessToast("Slack channel connected successfully.");
      void refreshSlackDestinations(nextPreferredDestinationId);
      return;
    }

    if (slackConnectStatus === "cancelled") {
      showErrorToast("Slack connection was cancelled.");
      return;
    }

    showErrorToast("We could not connect Slack. Please try again.");
  }, [searchParams, setSearchParams]);

  async function handleConnectSlack(): Promise<void> {
    const generation = projectGeneration.current;
    try {
      setIsConnectingSlack(true);
      const installUrl = await getSlackInstallUrl(projectId, `/projects/${projectId}/alerts`);
      if (generation !== projectGeneration.current) return;
      window.location.assign(installUrl);
    } catch {
      if (generation !== projectGeneration.current) return;
      setIsConnectingSlack(false);
      showErrorToast("Could not start the Slack connect flow.");
    }
  }

  async function handleTestSlackDestination(destinationId: string): Promise<void> {
    const generation = projectGeneration.current;
    try {
      setSlackTestDestinationId(destinationId);
      await testProjectSlackDestination(projectId, destinationId);
      if (generation !== projectGeneration.current) return;
      showSuccessToast("Slack test message sent successfully.");
    } catch (error) {
      if (generation !== projectGeneration.current) return;
      showErrorToast(getSlackDestinationErrorMessage(error, "test"));
    } finally {
      if (generation === projectGeneration.current) setSlackTestDestinationId(null);
    }
  }

  async function handleDeleteSlackDestination(destinationId: string): Promise<void> {
    const generation = projectGeneration.current;
    try {
      setSlackDeleteDestinationId(destinationId);
      await deleteProjectSlackDestination(projectId, destinationId);
      if (generation !== projectGeneration.current) return;
      const remainingDestinations = slackDestinations.filter(
        (destination) => destination.slack_destination_id !== destinationId
      );
      setSlackDestinations(remainingDestinations);
      const nextSelectedDestinationId =
        resolveSlackDestinationSelection(remainingDestinations, null) ?? "";
      setSelectedSlackDestinationId(nextSelectedDestinationId);
      setPreferredSlackDestinationId(
        nextSelectedDestinationId.length > 0 ? nextSelectedDestinationId : null
      );
      showSuccessToast("Slack channel disconnected successfully.");
    } catch (error) {
      if (generation !== projectGeneration.current) return;
      showErrorToast(getSlackDestinationErrorMessage(error, "delete"));
    } finally {
      if (generation === projectGeneration.current) setSlackDeleteDestinationId(null);
    }
  }

  function populateAlertForm(alert: AlertRecord): void {
    setChannel(alert.channel);
    setServiceId(alert.service_id ?? "");
    setEnvironments(undefined);
    setEnabled(alert.is_enabled);
    setDigestWindow(
      typeof alert.config["aggregation_window_seconds"] === "number"
        ? String(alert.config["aggregation_window_seconds"])
        : ""
    );
    setCooldownScope(
      typeof alert.config["cooldown_scope"] === "string" ? alert.config["cooldown_scope"] : ""
    );
    setSigningRequested(false);
    setSlackDirect(alert.channel === "slack" && typeof alert.config["webhook_url"] === "string");
    setConditionType(alert.condition_type);
    setSeverityLifecycleScope(alert.severity_lifecycle_scope ?? ALERT_SEVERITY_LIFECYCLE_DEFAULT);
    setSeverityMin(alert.severity_min ?? "");
    setCooldown(durationFromSeconds(alert.cooldown_seconds));
    setIsCooldownPristine(false);

    if (alert.channel === "email") {
      const recipient = alert.config["to"];
      setEmailRecipient(typeof recipient === "string" ? recipient : "");
      setDestinationUrl("");
      setSelectedSlackDestinationId("");
      return;
    }

    if (alert.channel === "slack") {
      const slackDestinationId = alert.config["slack_destination_id"];
      setEmailRecipient("");
      setDestinationUrl(
        typeof alert.config["webhook_url"] === "string" ? alert.config["webhook_url"] : ""
      );
      setSelectedSlackDestinationId(
        typeof slackDestinationId === "string" ? slackDestinationId : ""
      );
      return;
    }

    const destinationKey = alert.channel === "webhook" ? "target_url" : "webhook_url";
    const configuredDestination = alert.config[destinationKey];
    setEmailRecipient("");
    setDestinationUrl(typeof configuredDestination === "string" ? configuredDestination : "");
    setSelectedSlackDestinationId("");
  }

  function openEditAlertDialog(alert: AlertRecord): void {
    setEditingAlertId(alert.alert_id);
    populateAlertForm(alert);
    setIsCreateOpen(true);
  }

  function buildAlertDraft():
    | (ReturnType<typeof buildAlertRulePayload> & { environments?: string[] })
    | null {
    try {
      const draft = buildAlertRulePayload({
        channel,
        conditionType,
        severityLifecycleScope,
        severityMin,
        cooldown,
        emailRecipient,
        destinationUrl,
        selectedSlackDestinationId,
        serviceId,
        enabled,
        digestWindow,
        cooldownScope,
        slackDirect,
        editing: editingAlertId !== null,
        previousConfig: alerts?.find(
          (alert) => alert.alert_id === editingAlertId && alert.channel === channel
        )?.config
      });
      return { ...draft, ...(environments === undefined ? {} : { environments }) };
    } catch (error) {
      showErrorToast(error instanceof Error ? error.message : "Could not validate alert rule.");
      return null;
    }
  }

  async function handleCreateAlert(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSaving) return;
    const draft = buildAlertDraft();
    if (draft === null) {
      return;
    }

    const { severity_min, service_id, ...createDraft } = draft;
    const createPayload: Parameters<typeof createProjectAlert>[0] = {
      project_id: resolvedProjectId,
      ...createDraft,
      ...(severity_min == null ? {} : { severity_min }),
      ...(service_id == null ? {} : { service_id }),
      is_enabled: enabled,
      ...(channel === "webhook" && signingRequested ? { signing: "hmac_sha256_v1" as const } : {})
    };

    const generation = projectGeneration.current;
    try {
      setIsSaving(true);
      const { signing_secret, ...created } = await createProjectAlert(createPayload);
      if (generation !== projectGeneration.current) return;
      setSigningSecret(signing_secret ?? null);

      setAlerts((current) => [...(current ?? []), { ...created, scope: null }]);
      void refreshAlertScopes();
      resetAlertForm();
      setIsCreateOpen(false);
      showSuccessToast("Alert rule created successfully.");
    } catch (error) {
      if (generation === projectGeneration.current)
        showErrorToast(
          error instanceof Error && error.message === "alert_environment_writes_disabled"
            ? "Environment filter editing is temporarily unavailable."
            : "Could not create alert rule."
        );
    } finally {
      if (generation === projectGeneration.current) setIsSaving(false);
    }
  }

  async function handleUpdateAlert(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSaving) return;

    if (editingAlertId === null) {
      return;
    }

    const draft = buildAlertDraft();
    if (draft === null) {
      return;
    }

    const generation = projectGeneration.current;
    const payload: Parameters<typeof updateProjectAlert>[2] = {
      ...draft,
      ...(channel === "webhook" && signingRequested ? { rotate_signing_secret: true as const } : {})
    };
    const editingAlert = alerts?.find((alert) => alert.alert_id === editingAlertId);
    if (!editingAlert || getAlertScope(editingAlert) === null) delete payload.service_id;
    try {
      setIsSaving(true);
      const { signing_secret, ...updated } = await updateProjectAlert(
        editingAlertId,
        resolvedProjectId,
        payload
      );
      if (generation !== projectGeneration.current) return;
      setSigningSecret(signing_secret ?? null);
      setAlerts((current) => [
        ...(current ?? []).filter((alert) => alert.alert_id !== updated.alert_id),
        {
          ...(editingAlert?.environments === undefined
            ? {}
            : { environments: editingAlert.environments }),
          ...updated,
          scope: null
        }
      ]);
      void refreshAlertScopes();
      setIsCreateOpen(false);
      setEditingAlertId(null);
      showSuccessToast("Alert rule updated successfully.");
    } catch (error) {
      if (generation === projectGeneration.current)
        showErrorToast(
          error instanceof Error && error.message === "alert_environment_writes_disabled"
            ? "Environment filter editing is temporarily unavailable."
            : "Could not update alert rule."
        );
    } finally {
      if (generation === projectGeneration.current) setIsSaving(false);
    }
  }

  async function handleDeleteAlert(alertId: string): Promise<void> {
    const generation = projectGeneration.current;
    try {
      await deleteAlert(alertId, resolvedProjectId);
      if (generation !== projectGeneration.current) return;
      alertsReadGeneration.current += 1;
      deletedAlertIds.current.add(alertId);
      setAlerts((current) => (current ?? []).filter((a) => a.alert_id !== alertId));
      showSuccessToast("Alert rule deleted successfully.");
    } catch {
      if (generation === projectGeneration.current) showErrorToast("Could not delete alert rule.");
    }
  }

  const destinationFields =
    channel === "email" ? (
      <Field>
        <FieldLabel htmlFor="project-alert-email-recipient">Recipient email</FieldLabel>
        <FieldDescription>
          Send this alert to a single email address. Create additional alert rules if multiple
          people should receive it.
        </FieldDescription>
        <Input
          id="project-alert-email-recipient"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={session?.email ?? "oncall@example.com"}
          value={emailRecipient}
          onChange={(event) => setEmailRecipient(event.currentTarget.value)}
          required
        />
      </Field>
    ) : channel === "slack" && !slackDirect ? (
      <ConnectedSlackDestinationField
        label={getDestinationLabel(channel)}
        description={getDestinationDescription(channel)}
        slackDestinations={slackDestinations}
        slackDestinationsLoaded={slackDestinationsLoaded}
        selectedSlackDestinationId={selectedSlackDestinationId}
        canManageIntegrations={canManageIntegrations}
        isConnectingSlack={isConnectingSlack}
        slackTestDestinationId={slackTestDestinationId}
        slackDeleteDestinationId={slackDeleteDestinationId}
        onSelectedSlackDestinationIdChange={setSelectedSlackDestinationId}
        onConnectSlack={() => void handleConnectSlack()}
        onTestSlackDestination={(destinationId) => void handleTestSlackDestination(destinationId)}
        onDeleteSlackDestination={(destinationId) =>
          void handleDeleteSlackDestination(destinationId)
        }
        emptyManageText="Connect Slack once, choose a channel in Slack, and it will become available for alert rules here."
        emptyReadOnlyText="A project admin needs to connect Slack before this project can send Slack alerts."
      />
    ) : (
      <Field>
        <FieldLabel htmlFor="project-alert-destination">{getDestinationLabel(channel)}</FieldLabel>
        <FieldDescription>{getDestinationDescription(channel)}</FieldDescription>
        <Input
          id="project-alert-destination"
          type="url"
          inputMode="url"
          placeholder="https://example.com/..."
          value={destinationUrl}
          onChange={(event) => setDestinationUrl(event.currentTarget.value)}
          required
        />
      </Field>
    );

  const editor = (
    <Dialog open={isCreateOpen} onOpenChange={handleCreateOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={healthCheckNotification ? "outline" : "default"}
          size={healthCheckNotification ? "sm" : "default"}
        >
          <PlusIcon data-icon="inline-start" />
          Create alert rule
        </Button>
      </DialogTrigger>
      <DialogFormContent
        title={editingAlertId === null ? "Create alert rule" : "Edit alert rule"}
        description={
          editingAlertId === null
            ? healthCheckNotification
              ? "This rule can also notify on application incidents that match its scope and severity."
              : "Add a project-scoped delivery rule for incident lifecycle changes."
            : "Update this project-scoped delivery rule for incident lifecycle changes."
        }
        size="lg"
        footer={
          <PendingButton
            pending={isSaving}
            type="submit"
            disabled={
              isSaving ||
              (channel === "slack" &&
                !slackDirect &&
                (!slackEnabled || selectedSlackDestinationId.length === 0))
            }
          >
            {isSaving
              ? "Saving..."
              : editingAlertId === null
                ? "Create alert rule"
                : "Save changes"}
          </PendingButton>
        }
        onSubmit={(event) =>
          void (editingAlertId === null ? handleCreateAlert(event) : handleUpdateAlert(event))
        }
      >
        <AlertRuleFields
          channel={channel}
          setChannel={setChannel}
          channelOptions={channelOptions}
          conditionType={conditionType}
          setConditionType={setConditionType}
          severityLifecycleScope={severityLifecycleScope}
          setSeverityLifecycleScope={setSeverityLifecycleScope}
          severityMin={severityMin}
          setSeverityMin={setSeverityMin}
          cooldown={cooldown}
          onCooldownChange={(value) => {
            setCooldown(value);
            setIsCooldownPristine(false);
          }}
          destinationFields={destinationFields}
          advancedFields={
            <AlertDeliveryFields
              projectId={projectId}
              serviceId={serviceId}
              setServiceId={setServiceId}
              environmentDefault={project.environment_default}
              environments={environments}
              setEnvironments={setEnvironments}
              enabled={enabled}
              setEnabled={setEnabled}
              digestWindow={digestWindow}
              setDigestWindow={setDigestWindow}
              cooldownScope={cooldownScope}
              setCooldownScope={setCooldownScope}
              signingRequested={signingRequested}
              setSigningRequested={setSigningRequested}
              editingAlertId={editingAlertId}
              editingAlert={alerts?.find((alert) => alert.alert_id === editingAlertId) ?? null}
              channel={channel}
            />
          }
        />
      </DialogFormContent>
    </Dialog>
  );
  const signingReveal =
    signingSecret === null ? null : (
      <div className="flex flex-col gap-3">
        <PlaintextTokenReveal
          value={signingSecret}
          title="New alert signing secret"
          regionLabel="New alert signing secret"
          description="This verification key is shown once. Copy it into your receiver now."
        />
        <Button type="button" variant="outline" onClick={() => setSigningSecret(null)}>
          Dismiss secret
        </Button>
      </div>
    );

  if (healthCheckNotification) {
    return (
      <div className="flex flex-col items-start gap-3">
        {editor}
        {signingReveal}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ProjectTabActions>{editor}</ProjectTabActions>
      {signingReveal}
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Alert rules</CardTitle>
            <CardDescription>
              Rules for sending incident events to external channels.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {alertsError ? (
              <div className="flex flex-col gap-3">
                <p role="alert" className="text-sm text-destructive">
                  Could not load alert rules.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAlertsRevision((current) => current + 1)}
                >
                  Retry alert rules
                </Button>
              </div>
            ) : null}
            {alerts === null ? (
              showAlertsLoading && !alertsError ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : null
            ) : alerts.length === 0 ? (
              <ProjectResourceEmptyState
                icon={BellRingIcon}
                title="No alert rules yet"
                description="Create a rule to send incident events where your team will see them."
                actionLabel="Create alert rule"
                onAction={() => setIsCreateOpen(true)}
              />
            ) : (
              <AlertRulesTable
                alerts={alerts}
                slackDestinations={slackDestinations}
                userId={session?.user_id}
                effectiveRole={effectiveRole}
                onEdit={openEditAlertDialog}
                onDelete={handleDeleteAlert}
              />
            )}
          </CardContent>
        </Card>

        {!slackEnabled && slackDestinationsLoaded && slackDestinations.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Connected Slack destinations</CardTitle>
              <CardDescription>
                Preserved Slack channel setup saved for this project organization.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <CalloutCard
                eyebrow="Slack delivery paused"
                title="Saved Slack channels will resume after an upgrade"
                description="This project is currently on Free, so Slack alert delivery and channel management are paused. The connected destinations below are preserved and will become usable again after the owner upgrades back to Team."
                tone="warning"
              />
              <div className="space-y-2">
                {slackDestinations.map((destination) => (
                  <div
                    key={destination.slack_destination_id}
                    className="rounded-lg border border-border/80 bg-background/60 px-3 py-2"
                  >
                    <div className="font-medium text-foreground">
                      {formatSlackDestinationLabel(destination)}
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      Saved destination ID: {destination.slack_destination_id}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
      <AlertGroupsCard key={projectId} projectId={projectId} />
    </div>
  );
}
