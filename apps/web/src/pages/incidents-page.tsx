import { inventoryTitle } from "../lib/inventory-title.js";
import { ChevronRightIcon, SirenIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { CursorPaginationControls } from "../components/system/cursor-pagination-controls.js";
import { TableListFooter } from "../components/system/table-list-footer.js";
import {
  TableTimestampCell,
  tableTimestampHeadClassName
} from "../components/system/table-timestamp-cell.js";
import { BoundedTableTitle } from "../components/system/bounded-table-title.js";
import { ProjectColorTagDot } from "../components/system/project-color-tag-dot.js";
import { PageHeader } from "../components/system/page-header.js";
import { WorkspaceIncidentsDigest } from "../components/system/workspace-incidents-digest.js";
import { useOptionalWorkspaceProjects } from "../components/system/workspace-projects-context.js";
import { TablePlaceholder } from "../components/system/loading-placeholders.js";
import { ResourceListState } from "../components/system/resource-list-state.js";
import {
  SelectableTableActions,
  TableSelectionCheckbox,
  TableSelectAllCheckbox,
  tableSelectionCellClassName,
  StickyMobileTableActions,
  shouldIgnoreTableRowActivation,
  useVisibleRowSelection
} from "../components/system/selectable-table-actions.js";
import {
  SortableTableHead,
  toggleSort,
  type SortState
} from "../components/system/sortable-table-head.js";
import { TableRefreshButton } from "../components/system/table-refresh-button.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.js";
import {
  Empty,
  EmptyContent,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/ui/table.js";
import {
  bulkReopenIncidents,
  bulkResolveIncidents,
  listIncidents,
  type IncidentRecord
} from "../lib/api.js";
import { formatIncidentMatchedFields } from "../lib/incident-copy.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { useCursorPagination } from "../lib/use-cursor-pagination.js";

export function IncidentsPage(): JSX.Element {
  const navigate = useNavigate();
  const workspaceProjects = useOptionalWorkspaceProjects();
  const [query, setQuery] = useSearchParams();
  const statusFilter =
    INCIDENT_STATUS_FILTER_OPTIONS.find((option) => option.value === query.get("status"))?.value ??
    "active";
  const projectFilter = query.get("project_id");
  function setStatusFilter(status: string): void {
    const next = new URLSearchParams(query);
    if (status === "active") next.delete("status");
    else next.set("status", status);
    setQuery(next, { replace: true });
  }
  function setProjectFilter(projectId: string | null): void {
    const next = new URLSearchParams(query);
    if (projectId === null) next.delete("project_id");
    else next.set("project_id", projectId);
    setQuery(next, { replace: true });
  }
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState<IncidentSortField>>({
    field: "last_seen_at",
    direction: "desc"
  });
  const [bulkAction, setBulkAction] = useState<"resolved" | "unresolved" | null>(null);
  const {
    items: incidents,
    isLoading,
    isTransitioning,
    page,
    totalPages,
    totalCount,
    hasNextPage,
    goToNextPage,
    goToPreviousPage,
    refreshPage
  } = useCursorPagination(
    async (cursor) => {
      const response = await listIncidents({
        limit: pageSize,
        ...(cursor === null ? {} : { cursor }),
        ...(statusFilter === "all" ? {} : { status: statusFilter }),
        ...(projectFilter === null ? {} : { projectId: projectFilter })
      });
      return {
        items: response.incidents,
        nextCursor: response.nextCursor,
        totalPages: response.totalPages,
        totalCount: response.totalCount
      };
    },
    [statusFilter, projectFilter, pageSize],
    {
      cacheKey: `/v1/incidents?view=workspace&status=${statusFilter}&project=${projectFilter ?? "all"}&limit=${pageSize}`
    }
  );

  const sortedIncidents = useMemo(() => sortIncidents(incidents, sort), [incidents, sort]);
  const emptyState = getWorkspaceIncidentEmptyState(statusFilter);
  const selection = useVisibleRowSelection(
    useMemo(() => sortedIncidents.map((incident) => incident.incident_id), [sortedIncidents])
  );
  const selectedIncidents = useMemo(
    () => sortedIncidents.filter((incident) => selection.selectedIdSet.has(incident.incident_id)),
    [sortedIncidents, selection.selectedIdSet]
  );

  async function handleRefreshIncidents(): Promise<void> {
    await Promise.all([refreshPage(), workspaceProjects?.refreshProjects({ refresh: true })]);
  }

  async function handleBulkIncidentAction(action: "resolved" | "unresolved"): Promise<void> {
    const incidentsToUpdate = selectedIncidents.filter((incident) =>
      action === "resolved" ? incident.status !== "resolved" : incident.status === "resolved"
    );

    if (incidentsToUpdate.length === 0) {
      return;
    }

    setBulkAction(action);

    try {
      const updatedIncidents =
        action === "resolved"
          ? await bulkResolveIncidents(incidentsToUpdate.map((incident) => incident.incident_id))
          : await bulkReopenIncidents(incidentsToUpdate.map((incident) => incident.incident_id));

      if (updatedIncidents.length > 0) {
        selection.clearSelection();
        await handleRefreshIncidents();
      }

      showSuccessToast(
        `Marked ${updatedIncidents.length} incident${updatedIncidents.length === 1 ? "" : "s"} as ${action}.`
      );
    } catch {
      showErrorToast(`Could not mark the selected incidents as ${action}.`);
    } finally {
      setBulkAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader description="Grouped incident inventory across this workspace. Open any incident to view its debug bundle and reproduction artifacts." />
      <WorkspaceIncidentsDigest
        selectedProjectId={projectFilter}
        onSelectProjectId={setProjectFilter}
      />

      <Card className="min-w-0">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
            <CardTitle id="workspace-incidents-title" tabIndex={-1}>
              {inventoryTitle("Incident inventory", totalCount)}
            </CardTitle>
            <TableRefreshButton
              isLoading={isLoading}
              onRefresh={handleRefreshIncidents}
              mobileIconOnly
              className="shrink-0 sm:hidden"
            />
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto sm:justify-end">
            <TableRefreshButton
              isLoading={isLoading}
              onRefresh={handleRefreshIncidents}
              className="hidden sm:inline-flex"
            />
            <label
              id="workspace-incidents-status-filter-label"
              htmlFor="workspace-incidents-status-filter"
              className="sr-only sm:not-sr-only sm:text-sm sm:font-medium sm:text-foreground"
            >
              Status
            </label>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                id="workspace-incidents-status-filter"
                aria-labelledby="workspace-incidents-status-filter-label workspace-incidents-status-filter"
                className="w-full sm:w-fit sm:min-w-40"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {INCIDENT_STATUS_FILTER_OPTIONS.map((option) => (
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
            items={incidents}
            isRefreshing={isTransitioning}
            loading={<TablePlaceholder variant="inventory" selectable rows={6} />}
            empty={
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SirenIcon />
                  </EmptyMedia>
                  <EmptyTitle>{emptyState.title}</EmptyTitle>
                  <EmptyDescription>{emptyState.description}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button asChild type="button" variant="outline">
                    <Link to="/projects">
                      Open projects
                      <ChevronRightIcon data-icon="inline-end" />
                    </Link>
                  </Button>
                </EmptyContent>
              </Empty>
            }
          >
            {() => (
              <Table className="min-w-[980px]">
                <TableHeader>
                  <TableRow>
                    <TableHead
                      className={tableSelectionCellClassName}
                      aria-label="Select incidents"
                    >
                      <TableSelectAllCheckbox
                        label="Select all visible incidents"
                        ids={sortedIncidents.map((incident) => incident.incident_id)}
                        selectedIds={selection.selectedIdSet}
                        onToggle={selection.toggleSelectAll}
                      />
                    </TableHead>
                    <SortableTableHead
                      label="Incident"
                      field="title"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                      className="w-[28%]"
                    />
                    <SortableTableHead
                      label="Project"
                      field="project_name"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                      className="w-[13%]"
                    />
                    <SortableTableHead
                      label="Service"
                      field="service_name"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                      className="w-[13%]"
                    />
                    <SortableTableHead
                      label="Environment"
                      field="environment"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                      className="w-[12%]"
                    />
                    <SortableTableHead
                      label="Severity"
                      field="severity"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                    <SortableTableHead
                      label="Status"
                      field="status"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                    <SortableTableHead
                      label="Occurrences"
                      field="occurrence_count"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                      className="whitespace-nowrap"
                    />
                    <SortableTableHead
                      label="Last seen"
                      field="last_seen_at"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                      className={tableTimestampHeadClassName}
                      align="right"
                    />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedIncidents.map((incident) => (
                    <TableRow
                      key={incident.incident_id}
                      className="cursor-pointer"
                      data-state={
                        selection.selectedIdSet.has(incident.incident_id) ? "selected" : undefined
                      }
                      onClick={(event) => {
                        if (shouldIgnoreTableRowActivation(event.target)) {
                          return;
                        }

                        void navigate(`/incidents/${incident.incident_id}`);
                      }}
                    >
                      <TableCell
                        className={tableSelectionCellClassName}
                        data-row-interactive="true"
                      >
                        <TableSelectionCheckbox
                          label={`Select incident ${incident.title}`}
                          checked={selection.selectedIdSet.has(incident.incident_id)}
                          onToggle={() => {
                            selection.toggleId(incident.incident_id);
                          }}
                        />
                      </TableCell>
                      <TableCell className="align-top whitespace-normal">
                        <BoundedTableTitle
                          title={incident.title}
                          to={`/incidents/${incident.incident_id}`}
                          rowInteractive
                        />
                        <p className="mt-1 text-xs text-muted-foreground whitespace-normal break-words">
                          {formatIncidentMatchedFields(incident.matched_fields)}
                        </p>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground whitespace-normal break-words align-middle">
                        <Link
                          to={`/projects/${incident.project_id}`}
                          className="inline-flex items-center gap-2 hover:underline"
                          data-row-interactive="true"
                        >
                          <ProjectColorTagDot colorTag={incident.project_color_tag} />
                          {incident.project_name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground whitespace-normal break-words align-middle">
                        {formatServiceName(incident.service_name)}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground whitespace-normal break-words align-middle">
                        {incident.environment}
                      </TableCell>
                      <TableCell>
                        <Badge variant={severityVariantMap[incident.severity]}>
                          {incident.severity}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariantMap[incident.status]}>{incident.status}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatOccurrenceSummary(incident.occurrence_count)}
                      </TableCell>
                      <TableTimestampCell value={incident.last_seen_at} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </ResourceListState>
        </CardContent>
        <TableListFooter
          id="workspace-incidents-page-size"
          ariaLabel="Incident inventory rows per page"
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

      <SelectableTableActions
        focusTargetId="workspace-incidents-title"
        className="hidden sm:flex"
        itemLabel="incident"
        selectedCount={selection.selectedCount}
        isBusy={bulkAction !== null}
        primaryActionLabel={
          bulkAction === "resolved" ? "Marking resolved..." : "Mark selected resolved"
        }
        secondaryActionLabel={
          bulkAction === "unresolved" ? "Marking unresolved..." : "Mark selected unresolved"
        }
        primaryActionDisabled={
          selection.selectedCount === 0 ||
          selectedIncidents.every((incident) => incident.status === "resolved")
        }
        secondaryActionDisabled={
          selection.selectedCount === 0 ||
          selectedIncidents.every((incident) => incident.status !== "resolved")
        }
        onClearSelection={selection.clearSelection}
        onPrimaryAction={() => {
          void handleBulkIncidentAction("resolved");
        }}
        onSecondaryAction={() => {
          void handleBulkIncidentAction("unresolved");
        }}
      />

      <StickyMobileTableActions
        focusTargetId="workspace-incidents-title"
        selectedCount={selection.selectedCount}
        totalCount={sortedIncidents.length}
        allSelected={selection.allSelected}
        isBusy={bulkAction !== null}
        primaryActionLabel={bulkAction === "resolved" ? "Marking resolved..." : "Mark resolved"}
        secondaryActionLabel={
          bulkAction === "unresolved" ? "Marking unresolved..." : "Mark unresolved"
        }
        primaryActionDisabled={
          selection.selectedCount === 0 ||
          selectedIncidents.every((incident) => incident.status === "resolved")
        }
        secondaryActionDisabled={
          selection.selectedCount === 0 ||
          selectedIncidents.every((incident) => incident.status !== "resolved")
        }
        onToggleSelectAll={selection.toggleSelectAll}
        onClearSelection={selection.clearSelection}
        onPrimaryAction={() => {
          void handleBulkIncidentAction("resolved");
        }}
        onSecondaryAction={() => {
          void handleBulkIncidentAction("unresolved");
        }}
      />
    </div>
  );
}

const severityVariantMap: Record<
  IncidentRecord["severity"],
  "secondary" | "warning" | "destructive"
> = {
  low: "secondary",
  medium: "secondary",
  high: "warning",
  critical: "destructive"
};

const statusVariantMap: Record<IncidentRecord["status"], "destructive" | "warning" | "success"> = {
  open: "warning",
  resolved: "success",
  regressed: "destructive"
};

function formatOccurrenceSummary(value: number): string {
  return `${value} occurrence${value === 1 ? "" : "s"}`;
}

function formatServiceName(value: string | null): string {
  return value ?? "Unknown service";
}

type IncidentSortField =
  | "title"
  | "project_name"
  | "service_name"
  | "environment"
  | "severity"
  | "status"
  | "occurrence_count"
  | "last_seen_at";
type IncidentStatusFilter = "active" | IncidentRecord["status"] | "all";

const INCIDENT_STATUS_FILTER_OPTIONS: Array<{ value: IncidentStatusFilter; label: string }> = [
  { value: "active", label: "Needs attention" },
  { value: "open", label: "Open" },
  { value: "regressed", label: "Regressed" },
  { value: "all", label: "All statuses" },
  { value: "resolved", label: "Resolved" }
];

function getWorkspaceIncidentEmptyState(statusFilter: IncidentStatusFilter): {
  title: string;
  description: string;
} {
  switch (statusFilter) {
    case "active":
      return {
        title: "No incidents need attention",
        description:
          "Open and regressed incidents will appear here when grouped failures need attention."
      };
    case "open":
      return {
        title: "No open incidents",
        description:
          "Incoming open incidents will appear here once grouped failures are available for this workspace."
      };
    case "resolved":
      return {
        title: "No resolved incidents",
        description:
          "Resolved incidents will appear here after grouped failures have been reviewed and marked resolved."
      };
    case "regressed":
      return {
        title: "No regressed incidents",
        description:
          "Regressed incidents will appear here when a resolved issue starts happening again."
      };
    case "all":
      return {
        title: "No incidents captured yet",
        description:
          "Incoming incidents will appear here once grouped failures are available for this workspace."
      };
  }
}

function sortIncidents(
  incidents: IncidentRecord[] | null,
  sort: SortState<IncidentSortField>
): IncidentRecord[] {
  if (incidents === null) {
    return [];
  }

  const severityRank: Record<IncidentRecord["severity"], number> = {
    low: 0,
    medium: 1,
    high: 2,
    critical: 3
  };
  const statusRank: Record<IncidentRecord["status"], number> = {
    resolved: 0,
    open: 1,
    regressed: 2
  };

  const sorted = [...incidents].sort((left, right) => {
    switch (sort.field) {
      case "title":
        return left.title.localeCompare(right.title);
      case "project_name":
        return left.project_name.localeCompare(right.project_name);
      case "service_name":
        return formatServiceName(left.service_name).localeCompare(
          formatServiceName(right.service_name)
        );
      case "environment":
        return left.environment.localeCompare(right.environment);
      case "severity":
        return severityRank[left.severity] - severityRank[right.severity];
      case "status":
        return statusRank[left.status] - statusRank[right.status];
      case "occurrence_count":
        return left.occurrence_count - right.occurrence_count;
      case "last_seen_at":
        return new Date(left.last_seen_at).getTime() - new Date(right.last_seen_at).getTime();
      default:
        return 0;
    }
  });

  return sort.direction === "asc" ? sorted : sorted.reverse();
}
