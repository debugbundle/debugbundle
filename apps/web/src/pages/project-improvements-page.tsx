import { RequestRouteSuggestionsCard } from "../components/system/request-route-suggestions-card.js";
import { getProjectEffectiveRole } from "../lib/project-access.js";
import { SparklesIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";

import { CursorPaginationControls } from "../components/system/cursor-pagination-controls.js";
import { TableListFooter } from "../components/system/table-list-footer.js";
import { inventoryTitle } from "../lib/inventory-title.js";
import { HostedImprovementsUpgradeCallout } from "../components/system/hosted-improvements-upgrade-callout.js";
import { ResourceListState } from "../components/system/resource-list-state.js";
import {
  SelectableTableActions,
  StickyMobileTableActions,
  shouldIgnoreTableRowActivation,
  useVisibleRowSelection
} from "../components/system/selectable-table-actions.js";
import { toggleSort, type SortState } from "../components/system/sortable-table-head.js";
import { TableRefreshButton } from "../components/system/table-refresh-button.js";
import type { ProjectContext } from "../components/system/project-layout.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "../components/ui/empty.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../components/ui/select.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { listProjectImprovements, reopenImprovement, resolveImprovement } from "../lib/api.js";
import { showErrorToast, showInfoToast, showSuccessToast } from "../lib/notify.js";
import { runRateLimitedBulkAction } from "../lib/rate-limited-bulk-actions.js";
import { useCursorPagination } from "../lib/use-cursor-pagination.js";
import {
  ImprovementsTable,
  type ImprovementSortField,
  type ImprovementStatusFilter
} from "./improvements-page.js";

const IMPROVEMENT_STATUS_FILTER_OPTIONS: Array<{ value: ImprovementStatusFilter; label: string }> =
  [
    { value: "open", label: "Open" },
    { value: "all", label: "All statuses" },
    { value: "resolved", label: "Resolved" },
    { value: "snoozed", label: "Snoozed" }
  ];

export function ProjectImprovementsPage(): JSX.Element {
  const navigate = useNavigate();
  const { project, projectId, projectPath } = useOutletContext<ProjectContext>();
  const [statusFilter, setStatusFilter] = useState<ImprovementStatusFilter>("open");
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState<ImprovementSortField>>({
    field: "last_detected_at",
    direction: "desc"
  });
  const [bulkAction, setBulkAction] = useState<"resolved" | "unresolved" | null>(null);
  const role = getProjectEffectiveRole(project);
  const canEditCapturePolicy = role === "owner" || role === "admin";
  const hostedImprovementsEnabled = project.organization_plan !== "free";
  const {
    items: improvements,
    isLoading,
    page,
    totalPages,
    totalCount,
    hasNextPage,
    goToNextPage,
    goToPreviousPage,
    refreshPage
  } = useCursorPagination(
    async (cursor) => {
      if (!hostedImprovementsEnabled) {
        return {
          items: [],
          nextCursor: null,
          totalPages: 1
        };
      }

      const response = await listProjectImprovements(
        projectId,
        pageSize,
        cursor ?? undefined,
        statusFilter === "all" ? undefined : statusFilter
      );
      return {
        items: response.improvements,
        nextCursor: response.nextCursor,
        totalPages: response.totalPages,
        totalCount: response.totalCount
      };
    },
    [projectId, statusFilter, hostedImprovementsEnabled, pageSize]
  );

  const sortedImprovements = useMemo(() => {
    if (improvements === null) {
      return [];
    }

    const severityRank = { low: 0, medium: 1, high: 2, critical: 3 } as const;
    const statusRank = { open: 0, snoozed: 1, resolved: 2 } as const;
    const sorted = [...improvements].sort((left, right) => {
      switch (sort.field) {
        case "title":
          return left.title.localeCompare(right.title);
        case "project_name":
          return left.project_name.localeCompare(right.project_name);
        case "service_name":
          return left.service_name.localeCompare(right.service_name);
        case "environment":
          return left.environment.localeCompare(right.environment);
        case "severity":
          return severityRank[left.severity] - severityRank[right.severity];
        case "status":
          return statusRank[left.status] - statusRank[right.status];
        case "occurrence_count":
          return left.occurrence_count - right.occurrence_count;
        case "last_detected_at":
          return (
            new Date(left.last_detected_at).getTime() - new Date(right.last_detected_at).getTime()
          );
      }
    });

    return sort.direction === "asc" ? sorted : sorted.reverse();
  }, [improvements, sort]);
  const selection = useVisibleRowSelection(
    useMemo(
      () => sortedImprovements.map((improvement) => improvement.improvement_id),
      [sortedImprovements]
    )
  );
  const selectedImprovements = useMemo(
    () =>
      sortedImprovements.filter((improvement) =>
        selection.selectedIdSet.has(improvement.improvement_id)
      ),
    [sortedImprovements, selection.selectedIdSet]
  );

  async function handleBulkImprovementAction(action: "resolved" | "unresolved"): Promise<void> {
    const improvementsToUpdate = selectedImprovements.filter((improvement) =>
      action === "resolved" ? improvement.status !== "resolved" : improvement.status !== "open"
    );

    if (improvementsToUpdate.length === 0) {
      return;
    }

    setBulkAction(action);

    try {
      const results = await runRateLimitedBulkAction({
        items: improvementsToUpdate,
        execute: (improvement) =>
          action === "resolved"
            ? resolveImprovement(improvement.improvement_id)
            : reopenImprovement(improvement.improvement_id)
      });
      const successCount = results.filter((result) => result.status === "fulfilled").length;

      if (successCount > 0) {
        selection.clearSelection();
        await refreshPage();
      }

      if (successCount === improvementsToUpdate.length) {
        showSuccessToast(
          `Marked ${successCount} improvement${successCount === 1 ? "" : "s"} as ${action}.`
        );
      } else if (successCount > 0) {
        showInfoToast(
          `Marked ${successCount} of ${improvementsToUpdate.length} improvements as ${action}.`
        );
      } else {
        showErrorToast(`Could not mark the selected improvements as ${action}.`);
      }
    } catch {
      showErrorToast(`Could not mark the selected improvements as ${action}.`);
    } finally {
      setBulkAction(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <RequestRouteSuggestionsCard
        projectId={projectId}
        {...(canEditCapturePolicy
          ? { capturePolicyPath: projectPath + "/settings#capture-policy" }
          : {})}
      />
      {!hostedImprovementsEnabled ? (
        <HostedImprovementsUpgradeCallout scope="project" />
      ) : (
        <Card className="min-w-0">
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex w-full items-start justify-between gap-3 sm:block sm:w-auto">
              <div className="space-y-1.5">
                <CardTitle id="project-improvements-title" tabIndex={-1}>
                  {inventoryTitle("Project improvements", totalCount)}
                </CardTitle>
                <CardDescription>
                  Deterministic improvement opportunities for this project.
                </CardDescription>
              </div>
              <TableRefreshButton
                isLoading={isLoading}
                onRefresh={() => void refreshPage()}
                mobileIconOnly
                className="shrink-0 sm:hidden"
              />
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto sm:justify-end">
              <TableRefreshButton
                isLoading={isLoading}
                onRefresh={() => void refreshPage()}
                className="hidden sm:inline-flex"
              />
              <label
                id="project-improvements-status-filter-label"
                htmlFor="project-improvements-status-filter"
                className="sr-only sm:not-sr-only sm:text-sm sm:font-medium sm:text-foreground"
              >
                Status
              </label>
              <Select
                value={statusFilter}
                onValueChange={(value) => setStatusFilter(value as ImprovementStatusFilter)}
              >
                <SelectTrigger
                  id="project-improvements-status-filter"
                  aria-labelledby="project-improvements-status-filter-label project-improvements-status-filter"
                  className="w-full sm:w-fit sm:min-w-40"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {IMPROVEMENT_STATUS_FILTER_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <ResourceListState
              items={improvements}
              loading={
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              }
              empty={
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <SparklesIcon />
                    </EmptyMedia>
                    <EmptyTitle>No improvements for this filter</EmptyTitle>
                    <EmptyDescription>
                      Improvement opportunities will appear here when hosted analysis has enough
                      signal for this project.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              }
            >
              {() => (
                <div className="flex flex-col gap-4">
                  <SelectableTableActions
                    focusTargetId="project-improvements-title"
                    className="hidden sm:flex"
                    itemLabel="improvement"
                    selectedCount={selection.selectedCount}
                    isBusy={bulkAction !== null}
                    primaryActionLabel={
                      bulkAction === "resolved" ? "Marking resolved..." : "Mark selected resolved"
                    }
                    secondaryActionLabel={
                      bulkAction === "unresolved"
                        ? "Marking unresolved..."
                        : "Mark selected unresolved"
                    }
                    primaryActionDisabled={
                      selection.selectedCount === 0 ||
                      selectedImprovements.every((improvement) => improvement.status === "resolved")
                    }
                    secondaryActionDisabled={
                      selection.selectedCount === 0 ||
                      selectedImprovements.every((improvement) => improvement.status === "open")
                    }
                    onPrimaryAction={() => {
                      void handleBulkImprovementAction("resolved");
                    }}
                    onSecondaryAction={() => {
                      void handleBulkImprovementAction("unresolved");
                    }}
                  />
                  <ImprovementsTable
                    improvements={sortedImprovements}
                    sort={sort}
                    onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    selectedImprovementIds={selection.selectedIdSet}
                    onToggleImprovementSelection={selection.toggleId}
                    onToggleSelectAll={selection.toggleSelectAll}
                    onImprovementRowClick={(event, improvement) => {
                      if (shouldIgnoreTableRowActivation(event.target)) {
                        return;
                      }

                      void navigate(`${projectPath}/improvements/${improvement.improvement_id}`);
                    }}
                    projectScoped
                  />
                </div>
              )}
            </ResourceListState>
          </CardContent>
          <TableListFooter
            id="project-improvements-page-size"
            ariaLabel="Project improvements rows per page"
            value={pageSize}
            onChange={setPageSize}
            disabled={isLoading || bulkAction !== null}
            className={selection.selectedCount > 0 ? "pb-28 sm:pb-4" : undefined}
          >
            <CursorPaginationControls
              embedded
              page={page}
              totalPages={totalPages}
              hasNextPage={hasNextPage}
              isLoading={isLoading || bulkAction !== null}
              onPreviousPage={goToPreviousPage}
              onNextPage={() => void goToNextPage()}
            />
          </TableListFooter>
        </Card>
      )}
      <StickyMobileTableActions
        focusTargetId="project-improvements-title"
        selectedCount={selection.selectedCount}
        totalCount={sortedImprovements.length}
        allSelected={selection.allSelected}
        isBusy={bulkAction !== null}
        primaryActionLabel={bulkAction === "resolved" ? "Marking resolved..." : "Mark resolved"}
        secondaryActionLabel={
          bulkAction === "unresolved" ? "Marking unresolved..." : "Mark unresolved"
        }
        primaryActionDisabled={
          selection.selectedCount === 0 ||
          selectedImprovements.every((improvement) => improvement.status === "resolved")
        }
        secondaryActionDisabled={
          selection.selectedCount === 0 ||
          selectedImprovements.every((improvement) => improvement.status === "open")
        }
        onToggleSelectAll={selection.toggleSelectAll}
        onClearSelection={selection.clearSelection}
        onPrimaryAction={() => {
          void handleBulkImprovementAction("resolved");
        }}
        onSecondaryAction={() => {
          void handleBulkImprovementAction("unresolved");
        }}
      />
    </div>
  );
}
