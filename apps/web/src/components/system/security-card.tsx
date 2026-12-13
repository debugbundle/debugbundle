import { ChevronRightIcon, ShieldCheckIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  SecurityOverviewSchema,
  type SecurityFindingFilterStatus,
  type SecurityOverview
} from "../../../../../packages/shared-types/src/security-events.js";
import {
  securityAccessLost,
  securityErrorMessage,
  sendSecurityOperation
} from "../../lib/api-security.js";
import { inventoryTitle } from "../../lib/inventory-title.js";
import { showErrorToast, showSuccessToast } from "../../lib/notify.js";
import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { Notice } from "../ui/notice.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../ui/select.js";
import { Skeleton } from "../ui/skeleton.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../ui/table.js";
import { CursorPaginationControls } from "./cursor-pagination-controls.js";
import { MetadataSeparator } from "./metadata-separator.js";
import { ProjectResourceEmptyState } from "./project-resource-empty-state.js";
import {
  findingLabel,
  findingOrigin,
  securitySeverityVariant,
  securityStatusLabel,
  securityStatusVariant
} from "./security-investigation.js";
import { SecurityMonitoringCard } from "./security-monitoring-card.js";
import {
  SelectableTableActions,
  StickyMobileTableActions,
  TableSelectAllCheckbox,
  TableSelectionCheckbox,
  shouldIgnoreTableRowActivation,
  tableSelectionCellClassName,
  useVisibleRowSelection
} from "./selectable-table-actions.js";
import { TableListFooter } from "./table-list-footer.js";
import { TableRefreshButton } from "./table-refresh-button.js";
import { TableTimestampCell, tableTimestampHeadClassName } from "./table-timestamp-cell.js";

const STATUS_OPTIONS: Array<{ value: SecurityFindingFilterStatus; label: string }> = [
  { value: "open", label: "Needs attention" },
  { value: "all", label: "All findings" },
  { value: "resolved", label: "Resolved" },
  { value: "snoozed", label: "Snoozed" },
  { value: "expected", label: "Expected" }
];

type Props = {
  projectId: string;
  environment: string;
  projectPath: string;
  canTriageSecurity: boolean;
  canManageSecuritySources: boolean;
};

export function SecurityCard({
  projectId,
  environment,
  projectPath,
  canTriageSecurity,
  canManageSecuritySources
}: Props): JSX.Element {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<SecurityFindingFilterStatus>("open");
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<SecurityOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<"resolve" | "reopen" | null>(null);
  const showLoading = useDelayedVisibility(isLoading && data === null);
  const generation = useRef(0);

  useEffect(() => {
    const currentGen = ++generation.current;
    setIsLoading(true);
    setError(null);
    void sendSecurityOperation(projectId, {
      op: "list",
      status: statusFilter,
      limit: pageSize,
      offset: (page - 1) * pageSize
    })
      .then((raw) => {
        if (generation.current !== currentGen) return;
        setData(SecurityOverviewSchema.parse(raw));
      })
      .catch((cause) => {
        if (generation.current !== currentGen) return;
        if (securityAccessLost(cause)) setData(null);
        setError(securityErrorMessage(cause));
      })
      .finally(() => {
        if (generation.current === currentGen) setIsLoading(false);
      });
    return () => {
      generation.current += 1;
    };
  }, [projectId, statusFilter, pageSize, page, revision]);

  const findings = data?.findings ?? [];
  const totalCount = data?.total_count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const hasNextPage = data?.more === true;

  const visibleIds = useMemo(() => findings.map((f) => f.id), [findings]);
  const selection = useVisibleRowSelection(visibleIds);
  const selectedFindings = useMemo(
    () => findings.filter((f) => selection.selectedIdSet.has(f.id)),
    [findings, selection.selectedIdSet]
  );
  const resolvableSelectedIds = useMemo(
    () => selectedFindings.filter((f) => f.status !== "resolved").map((f) => f.id),
    [selectedFindings]
  );
  const reopenableSelectedIds = useMemo(
    () => selectedFindings.filter((f) => f.status !== "open").map((f) => f.id),
    [selectedFindings]
  );

  async function runBulk(kind: "resolve" | "reopen"): Promise<void> {
    const ids = kind === "resolve" ? resolvableSelectedIds : reopenableSelectedIds;
    if (!ids.length || bulkBusy !== null) return;
    setBulkBusy(kind);
    try {
      await sendSecurityOperation(
        projectId,
        kind === "resolve" ? { op: "resolve_many", ids } : { op: "reopen_many", ids }
      );
      selection.clearSelection();
      showSuccessToast(
        kind === "resolve"
          ? `Marked ${ids.length} ${ids.length === 1 ? "finding" : "findings"} resolved.`
          : `Reopened ${ids.length} ${ids.length === 1 ? "finding" : "findings"}.`
      );
      setRevision((r) => r + 1);
    } catch (cause) {
      showErrorToast(securityErrorMessage(cause));
    } finally {
      setBulkBusy(null);
    }
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle>{inventoryTitle("Security findings", data ? totalCount : null)}</CardTitle>
            <CardDescription>
              Automatic request detections and backend SDK security findings from the last 30 days.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={statusFilter}
              onValueChange={(next) => {
                setStatusFilter(next as SecurityFindingFilterStatus);
                setPage(1);
                selection.clearSelection();
              }}
            >
              <SelectTrigger
                id="security-status-filter"
                aria-label="Filter security findings by status"
                className="w-44"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  {STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <TableRefreshButton
              isLoading={isLoading}
              label="Refresh security findings"
              onRefresh={() => setRevision((r) => r + 1)}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {error ? (
            <Notice tone="warning" title="Could not load security findings">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{error}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRevision((r) => r + 1)}
                >
                  Retry
                </Button>
              </div>
            </Notice>
          ) : null}

          {canTriageSecurity ? (
            <SelectableTableActions
              selectedCount={selection.selectedCount}
              itemLabel="finding"
              focusTargetId="security-status-filter"
              isBusy={bulkBusy !== null}
              primaryActionLabel={
                bulkBusy === "resolve" ? "Resolving..." : "Mark selected resolved"
              }
              secondaryActionLabel={
                bulkBusy === "reopen" ? "Reopening..." : "Reopen selected"
              }
              primaryActionDisabled={resolvableSelectedIds.length === 0}
              secondaryActionDisabled={reopenableSelectedIds.length === 0}
              onPrimaryAction={() => void runBulk("resolve")}
              onSecondaryAction={() => void runBulk("reopen")}
              className="hidden sm:flex"
            />
          ) : null}

          {data === null ? (
            showLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : null
          ) : findings.length === 0 ? (
            <ProjectResourceEmptyState
              icon={ShieldCheckIcon}
              title={
                statusFilter === "open"
                  ? "No security findings need attention"
                  : "No security findings match this filter"
              }
              description={
                statusFilter === "open"
                  ? "Automatic request monitoring is watching for unusual 401, 403, 404, and 429 bursts. Findings from the last 30 days will appear here."
                  : "Try switching the status filter to view other findings."
              }
              {...(statusFilter !== "all"
                ? {
                    actionLabel: "Show all findings",
                    onAction: () => {
                      setStatusFilter("all");
                      setPage(1);
                    }
                  }
                : {})}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  {canTriageSecurity ? (
                    <TableHead className={tableSelectionCellClassName}>
                      <TableSelectAllCheckbox
                        label="Select all security findings on this page"
                        ids={visibleIds}
                        selectedIds={selection.selectedIdSet}
                        onToggle={selection.toggleSelectAll}
                      />
                    </TableHead>
                  ) : null}
                  <TableHead>Finding</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Activity</TableHead>
                  <TableHead className={tableTimestampHeadClassName}>Last matched</TableHead>
                  <TableHead className="w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {findings.map((finding) => {
                  const detailHref = `${projectPath}/security/${finding.id}`;
                  const label = findingLabel(finding);
                  return (
                    <TableRow
                      key={finding.id}
                      className="cursor-pointer"
                      onClick={(event) => {
                        if (shouldIgnoreTableRowActivation(event.target)) return;
                        void navigate(detailHref);
                      }}
                    >
                      {canTriageSecurity ? (
                        <TableCell className={tableSelectionCellClassName}>
                          <TableSelectionCheckbox
                            label={`Select ${label}`}
                            checked={selection.selectedIdSet.has(finding.id)}
                            onToggle={() => selection.toggleId(finding.id)}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className="whitespace-normal">
                        <div className="space-y-0.5">
                          <div className="font-medium text-foreground">{label}</div>
                          <div className="text-xs text-muted-foreground">
                            {findingOrigin(finding)}
                            <MetadataSeparator />
                            {finding.service}
                            <MetadataSeparator />
                            {finding.environment}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={securitySeverityVariant[finding.severity]}>
                          {finding.severity}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={securityStatusVariant[finding.status]}>
                          {securityStatusLabel[finding.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {finding.total.toLocaleString()} reports
                        <MetadataSeparator />
                        {finding.episode_count}{" "}
                        {finding.episode_count === 1 ? "episode" : "episodes"}
                      </TableCell>
                      <TableTimestampCell value={finding.last_at} />
                      <TableCell className="text-right">
                        <Button
                          asChild
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Open ${label}`}
                        >
                          <a
                            href={detailHref}
                            onClick={(e) => {
                              e.preventDefault();
                              void navigate(detailHref);
                            }}
                          >
                            <ChevronRightIcon className="size-4" />
                          </a>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>

        {data && (totalCount > 0 || page > 1) ? (
          <TableListFooter
            id="security-page-size"
            value={pageSize}
            onChange={(next) => {
              setPageSize(next);
              setPage(1);
              selection.clearSelection();
            }}
            ariaLabel="Security findings per page"
            disabled={isLoading}
          >
            <CursorPaginationControls
              embedded
              page={page}
              totalPages={totalPages}
              hasNextPage={hasNextPage}
              isLoading={isLoading}
              onPreviousPage={() => {
                setPage((p) => Math.max(1, p - 1));
                selection.clearSelection();
              }}
              onNextPage={() => {
                setPage((p) => p + 1);
                selection.clearSelection();
              }}
            />
          </TableListFooter>
        ) : null}
      </Card>

      {canTriageSecurity ? (
        <StickyMobileTableActions
          selectedCount={selection.selectedCount}
          focusTargetId="security-status-filter"
          totalCount={visibleIds.length}
          allSelected={selection.allSelected}
          isBusy={bulkBusy !== null}
          primaryActionLabel={bulkBusy === "resolve" ? "Resolving..." : "Mark resolved"}
          secondaryActionLabel={bulkBusy === "reopen" ? "Reopening..." : "Reopen"}
          primaryActionDisabled={resolvableSelectedIds.length === 0}
          secondaryActionDisabled={reopenableSelectedIds.length === 0}
          onToggleSelectAll={selection.toggleSelectAll}
          onClearSelection={selection.clearSelection}
          onPrimaryAction={() => void runBulk("resolve")}
          onSecondaryAction={() => void runBulk("reopen")}
        />
      ) : null}

      <SecurityMonitoringCard
        projectId={projectId}
        projectPath={projectPath}
        defaultEnvironment={environment}
        sources={data?.sources ?? []}
        requestCoverage={data?.request_coverage ?? null}
        canManageSources={canManageSecuritySources}
        onChanged={() => setRevision((r) => r + 1)}
      />
    </div>
  );
}
