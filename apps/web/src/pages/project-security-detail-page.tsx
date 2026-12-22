import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useOutletContext, useParams } from "react-router-dom";
import {
  parseSecurityDetail,
  type SecurityFinding
} from "../../../../packages/shared-types/src/security-events.js";
import { CalloutCard } from "../components/system/callout-card.js";
import { useRegisterBreadcrumbTitle } from "../components/system/site-header-context.js";
import { MetadataSeparator } from "../components/system/metadata-separator.js";
import { PendingButton } from "../components/system/pending-button.js";
import type { ProjectContext } from "../components/system/project-layout.js";
import {
  findingLabel,
  findingOrigin,
  SecurityInvestigationDetails,
  securitySeverityVariant,
  securityStatusLabel,
  securityStatusVariant
} from "../components/system/security-investigation.js";
import { SnoozeDialog } from "../components/system/snooze-dialog.js";
import { TitleBadgeRow } from "../components/system/title-badge-row.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { securityErrorMessage, sendSecurityOperation } from "../lib/api-security.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { useDelayedVisibility } from "../lib/use-delayed-visibility.js";

export function ProjectSecurityDetailPage(): JSX.Element {
  const { findingId } = useParams<{ findingId: string }>();
  const { projectId, projectPath, canViewSecurity, canTriageSecurity } =
    useOutletContext<ProjectContext>();
  const [finding, setFinding] = useState<SecurityFinding | null | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const showLoading = useDelayedVisibility(finding === undefined);
  const generation = useRef(0);
  useRegisterBreadcrumbTitle(finding ? findingLabel(finding) : null);

  async function refresh(targetId: string, requestGeneration: number): Promise<void> {
    const raw = await sendSecurityOperation(projectId, { op: "detail", id: targetId });
    if (generation.current !== requestGeneration) return;
    setFinding(parseSecurityDetail(raw, targetId));
  }

  useEffect(() => {
    const requestGeneration = ++generation.current;
    setFinding(undefined);
    setErrorMessage(null);
    setPendingAction(null);
    if (!findingId) return;
    void refresh(findingId, requestGeneration).catch((error) => {
      if (generation.current !== requestGeneration) return;
      setErrorMessage(securityErrorMessage(error));
      setFinding(null);
    });
    return () => {
      generation.current += 1;
    };
  }, [projectId, findingId]);

  if (!canViewSecurity) return <Navigate replace to={projectPath} />;
  if (!findingId) return <Navigate replace to={`${projectPath}/security`} />;

  const backDestination = `${projectPath}/security`;

  async function runTriage(
    actionKey: string,
    operation:
      | { op: "resolve"; id: string }
      | { op: "reopen"; id: string }
      | { op: "expect"; id: string }
      | { op: "snooze"; id: string; snoozed_until: string },
    successToast: string
  ): Promise<void> {
    const requestGeneration = generation.current;
    setPendingAction(actionKey);
    try {
      await sendSecurityOperation(projectId, operation);
      await refresh(operation.id, requestGeneration);
      if (generation.current === requestGeneration) showSuccessToast(successToast);
    } catch (error) {
      if (generation.current === requestGeneration) showErrorToast(securityErrorMessage(error));
    } finally {
      if (generation.current === requestGeneration) setPendingAction(null);
    }
  }

  const busy = pendingAction !== null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to={backDestination}>
            <ArrowLeftIcon className="size-4" />
            Back to security
          </Link>
        </Button>
      </div>

      {finding === undefined ? (
        showLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-80" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : null
      ) : finding === null ? (
        <CalloutCard
          eyebrow="Not found"
          title="Security finding not available"
          description={
            errorMessage ??
            "This security finding could not be found or is older than the 30-day retention window."
          }
          tone="warning"
        >
          <Button asChild type="button" variant="outline">
            <Link to={backDestination}>Back to security</Link>
          </Button>
        </CalloutCard>
      ) : (
        <>
          <div className="space-y-2">
            <TitleBadgeRow
              title={
                <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">
                  {findingLabel(finding)}
                </h2>
              }
              badges={
                <>
                  <Badge variant={securitySeverityVariant[finding.severity]}>
                    {finding.severity}
                  </Badge>
                  <Badge variant={securityStatusVariant[finding.status]}>
                    {securityStatusLabel[finding.status]}
                  </Badge>
                </>
              }
              actions={
                canTriageSecurity ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {finding.status !== "open" ? (
                      <PendingButton
                        type="button"
                        variant="outline"
                        size="sm"
                        pending={pendingAction === "reopen"}
                        disabled={busy}
                        onClick={() =>
                          void runTriage(
                            "reopen",
                            { op: "reopen", id: finding.id },
                            "Security finding reopened."
                          )
                        }
                      >
                        {pendingAction === "reopen" ? "Reopening..." : "Reopen"}
                      </PendingButton>
                    ) : null}
                    {finding.status !== "resolved" ? (
                      <PendingButton
                        type="button"
                        variant="outline"
                        size="sm"
                        pending={pendingAction === "resolve"}
                        disabled={busy}
                        onClick={() =>
                          void runTriage(
                            "resolve",
                            { op: "resolve", id: finding.id },
                            "Security finding marked resolved."
                          )
                        }
                      >
                        {pendingAction === "resolve" ? "Resolving..." : "Mark resolved"}
                      </PendingButton>
                    ) : null}
                    {finding.status === "open" ? (
                      <PendingButton
                        type="button"
                        variant="outline"
                        size="sm"
                        pending={pendingAction === "snooze7"}
                        disabled={busy}
                        onClick={() =>
                          void runTriage(
                            "snooze7",
                            {
                              op: "snooze",
                              id: finding.id,
                              snoozed_until: new Date(Date.now() + 7 * 86_400_000).toISOString()
                            },
                            "Security finding snoozed for 7 days."
                          )
                        }
                      >
                        {pendingAction === "snooze7" ? "Snoozing..." : "Snooze 7 days"}
                      </PendingButton>
                    ) : null}
                    {finding.status === "open" || finding.status === "snoozed" ? (
                      <SnoozeDialog
                        key={finding.id}
                        id="security-snooze-until"
                        title="Snooze security finding"
                        description="Mute alerts for this finding until a specific time. It returns to Open automatically when the snooze window ends."
                        submitLabel="Snooze finding"
                        successMessage="Security finding snoozed."
                        disabled={busy}
                        onPendingChange={(active) => setPendingAction(active ? "snooze" : null)}
                        errorMessage={securityErrorMessage}
                        onSubmit={async (snoozedUntil) => {
                          const requestGeneration = generation.current;
                          await sendSecurityOperation(projectId, {
                            op: "snooze",
                            id: finding.id,
                            snoozed_until: snoozedUntil
                          });
                          await refresh(finding.id, requestGeneration);
                        }}
                      />
                    ) : null}
                    {finding.status === "open" || finding.status === "snoozed" ? (
                      <PendingButton
                        type="button"
                        variant="outline"
                        size="sm"
                        pending={pendingAction === "expect"}
                        disabled={busy}
                        onClick={() =>
                          void runTriage(
                            "expect",
                            { op: "expect", id: finding.id },
                            "Security finding marked expected."
                          )
                        }
                      >
                        {pendingAction === "expect" ? "Saving..." : "Mark expected"}
                      </PendingButton>
                    ) : null}
                  </div>
                ) : undefined
              }
            />
            <p className="text-sm text-muted-foreground">
              {findingOrigin(finding)}
              <MetadataSeparator />
              {finding.service}
              <MetadataSeparator />
              {finding.environment}
              {finding.name === "admin.action_denied" && finding.action ? (
                <>
                  <MetadataSeparator />
                  {finding.action.replaceAll("_", " ")}
                </>
              ) : null}
            </p>
          </div>

          <SecurityInvestigationDetails detail={finding} projectPath={projectPath} />
        </>
      )}
    </div>
  );
}
