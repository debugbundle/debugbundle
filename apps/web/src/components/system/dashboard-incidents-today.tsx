import { SirenIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { formatIncidentMatchedFields } from "../../lib/incident-copy.js";
import type { IncidentRecord } from "../../lib/api.js";
import type { useCursorPagination } from "../../lib/use-cursor-pagination.js";
import { shouldIgnoreTableRowActivation } from "./selectable-table-actions.js";
import { CursorPaginationControls } from "./cursor-pagination-controls.js";
import { TableListFooter } from "./table-list-footer.js";
import { inventoryTitle } from "../../lib/inventory-title.js";
import { BoundedTableTitle } from "./bounded-table-title.js";
import { TableRefreshButton } from "./table-refresh-button.js";
import { TableTimestampCell, tableTimestampHeadClassName } from "./table-timestamp-cell.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "../ui/empty.js";
import { TablePlaceholder } from "./loading-placeholders.js";
import { ProjectColorTagDot } from "./project-color-tag-dot.js";
import { ResourceListState } from "./resource-list-state.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";

export function DashboardIncidentsToday({
  pageSize,
  setPageSize,
  projectName,
  clearFilter,
  expectedCount,
  pagination
}: {
  projectName?: string | undefined;
  clearFilter?: () => void;
  pageSize: number;
  setPageSize: (size: number) => void;
  expectedCount?: number | undefined;
  pagination: ReturnType<typeof useCursorPagination<IncidentRecord>>;
}): JSX.Element {
  const placeholderRows =
    expectedCount === undefined
      ? Math.min(pageSize, 6)
      : expectedCount === 0
        ? 3
        : Math.min(pageSize, expectedCount);
  const loadingClassName =
    expectedCount === 0
      ? "min-h-[240px]"
      : placeholderRows >= 8
        ? "min-h-[540px]"
        : "min-h-[380px]";
  const navigate = useNavigate();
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
  } = pagination;

  return (
    <Card
      id="dashboard-incidents-today"
      tabIndex={-1}
      className="min-w-0 gap-3 focus-visible:ring-2 focus-visible:ring-ring sm:gap-4"
    >
      <CardHeader className="flex items-start justify-between gap-3 sm:items-center sm:gap-4">
        <div className="min-w-0 space-y-1.5">
          <CardTitle>{inventoryTitle("Incidents today", totalCount)}</CardTitle>
          <CardDescription>
            {projectName ? (
              <>
                Opened or regressed in {projectName}.{" "}
                <Button type="button" size="sm" variant="link" onClick={clearFilter}>
                  Clear project filter
                </Button>
              </>
            ) : (
              "Incidents opened or regressed today across this workspace."
            )}
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <TableRefreshButton isLoading={isLoading} onRefresh={refreshPage} mobileIconOnly />
          <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
            <Link to="/incidents">Open incidents</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <ResourceListState
          items={incidents}
          isRefreshing={isTransitioning}
          loadingClassName={loadingClassName}
          loadingDelayMs={0}
          loading={<TablePlaceholder variant="inventory" rows={placeholderRows} />}
          empty={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SirenIcon />
                </EmptyMedia>
                <EmptyTitle>No incidents today</EmptyTitle>
                <EmptyDescription>
                  Incidents opened or regressed today will appear here.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild type="button" variant="outline">
                  <Link to="/incidents">Open incidents</Link>
                </Button>
              </EmptyContent>
            </Empty>
          }
        >
          {() => (
            <div className="space-y-4">
              <Table className="min-w-[980px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[28%]">Incident</TableHead>
                    <TableHead className="w-[13%]">Project</TableHead>
                    <TableHead className="w-[13%]">Service</TableHead>
                    <TableHead className="w-[12%]">Environment</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="whitespace-nowrap">Occurrences</TableHead>
                    <TableHead className={tableTimestampHeadClassName}>Last seen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {incidents?.map((incident) => (
                    <DashboardIncidentRow
                      key={incident.incident_id}
                      incident={incident}
                      onOpen={(event, item) => {
                        if (shouldIgnoreTableRowActivation(event.target)) {
                          return;
                        }

                        void navigate(`/incidents/${item.incident_id}`);
                      }}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </ResourceListState>
      </CardContent>
      <TableListFooter
        id="dashboard-incidents-page-size"
        ariaLabel="Incidents today rows per page"
        value={pageSize}
        onChange={setPageSize}
        disabled={isLoading}
      >
        <CursorPaginationControls
          embedded
          page={page}
          totalPages={totalPages}
          hasNextPage={hasNextPage}
          isLoading={isLoading}
          onPreviousPage={goToPreviousPage}
          onNextPage={() => void goToNextPage()}
        />
      </TableListFooter>
    </Card>
  );
}

function DashboardIncidentRow(input: {
  incident: IncidentRecord;
  onOpen: (event: MouseEvent<HTMLTableRowElement>, incident: IncidentRecord) => void;
}): JSX.Element {
  const { incident } = input;

  return (
    <TableRow className="cursor-pointer" onClick={(event) => input.onOpen(event, incident)}>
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
        {incident.service_name ?? "Unknown service"}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground whitespace-normal break-words align-middle">
        {incident.environment}
      </TableCell>
      <TableCell>
        <Badge variant={severityVariantMap[incident.severity]}>{incident.severity}</Badge>
      </TableCell>
      <TableCell>
        <Badge variant={statusVariantMap[incident.status]}>{incident.status}</Badge>
      </TableCell>
      <TableCell className="whitespace-nowrap">
        {incident.occurrence_count.toLocaleString()}
      </TableCell>
      <TableTimestampCell value={incident.last_seen_at} />
    </TableRow>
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
