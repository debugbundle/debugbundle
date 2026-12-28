import { inventoryTitle } from "../../lib/inventory-title.js";
import { LightbulbIcon } from "lucide-react";
import { useState } from "react";
import {
  listAnalyticsOpportunities,
  type AnalyticsOpportunityInventoryQuery,
  type ProjectRecord
} from "../../lib/api.js";
import { useCursorPagination } from "../../lib/use-cursor-pagination.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty.js";
import { Notice } from "../ui/notice.js";
import { AnalyticsOpportunitiesTable } from "./analytics-opportunities-table.js";
import { TablePlaceholder } from "./loading-placeholders.js";
import { AppliedAnalyticsFilterList } from "./analytics-filter-panel.js";
import { CursorPaginationControls } from "./cursor-pagination-controls.js";
import { TableListFooter } from "./table-list-footer.js";
import { ResourceListState } from "./resource-list-state.js";
import { TableRefreshButton } from "./table-refresh-button.js";
import {
  clearWorkspaceAnalyticsFilter,
  createWorkspaceAnalyticsAppliedFilters,
  createWorkspaceAnalyticsFilters,
  toAnalyticsDateEnd,
  toAnalyticsDateStart,
  WorkspaceAnalyticsFilters,
  type WorkspaceAnalyticsFilterKey,
  type WorkspaceAnalyticsFilterValues
} from "./workspace-analytics-filters.js";

export function WorkspaceAnalyticsOpportunities({
  projects
}: {
  projects: ProjectRecord[];
}): JSX.Element {
  const [draftFilters, setDraftFilters] = useState(() =>
    createWorkspaceAnalyticsFilters("opportunities")
  );
  const [filters, setFilters] = useState(draftFilters);
  const [pageSize, setPageSize] = useState(20);
  const pagination = useCursorPagination(
    async (cursor) => {
      const response = await listAnalyticsOpportunities(
        buildOpportunityQuery(filters, cursor, pageSize)
      );
      return {
        items: response.opportunities,
        nextCursor: response.next_cursor,
        totalPages: response.total_pages,
        totalCount: response.total_count
      };
    },
    [filters, pageSize],
    {
      cacheKey: `/v1/analytics/opportunities?view=workspace&filters=${JSON.stringify(filters)}&limit=${pageSize}`
    }
  );

  function resetFilters(): void {
    const nextFilters = createWorkspaceAnalyticsFilters("opportunities");
    setDraftFilters(nextFilters);
    setFilters(nextFilters);
  }

  function removeFilter(key: WorkspaceAnalyticsFilterKey): void {
    const nextFilters = clearWorkspaceAnalyticsFilter("opportunities", filters, key);
    setDraftFilters(nextFilters);
    setFilters(nextFilters);
  }

  const appliedFilters = createWorkspaceAnalyticsAppliedFilters(
    "opportunities",
    filters,
    projects,
    removeFilter
  );

  return (
    <Card className="w-full min-w-0">
      <CardHeader className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <CardTitle>{inventoryTitle("Analytics opportunities", pagination.totalCount)}</CardTitle>
        <div
          role="group"
          aria-label="Analytics inventory controls"
          className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto"
        >
          <TableRefreshButton
            isLoading={pagination.isLoading}
            onRefresh={pagination.refreshPage}
            mobileIconOnly
          />
          <WorkspaceAnalyticsFilters
            mode="opportunities"
            projects={projects}
            value={draftFilters}
            activeFilterCount={appliedFilters.length}
            onChange={setDraftFilters}
            onApply={() => setFilters(normalizeFilters(draftFilters))}
            onReset={resetFilters}
            onDismiss={() => setDraftFilters(filters)}
          />
        </div>
        <AppliedAnalyticsFilterList filters={appliedFilters} className="sm:col-span-2" />
      </CardHeader>
      <CardContent>
        {pagination.hasError ? (
          <Notice title="Could not load analytics opportunities" tone="destructive">
            <div className="flex flex-col items-start gap-2">
              <p>The cross-project analytics opportunity inventory is temporarily unavailable.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void pagination.refreshPage()}
              >
                Retry analytics opportunities
              </Button>
            </div>
          </Notice>
        ) : (
          <ResourceListState
            items={pagination.items}
            isRefreshing={pagination.isTransitioning}
            loading={
              <TablePlaceholder
                variant="inventory"
                rows={5}
                ariaLabel="Loading analytics opportunities"
              />
            }
            empty={
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LightbulbIcon />
                  </EmptyMedia>
                  <EmptyTitle>No analytics opportunities match these filters</EmptyTitle>
                  <EmptyDescription>
                    Adjust the filters or wait for aggregate usage patterns to cross a supported
                    analysis threshold.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            }
          >
            {(opportunities) => (
              <div className="flex flex-col gap-4">
                <AnalyticsOpportunitiesTable opportunities={opportunities} />
              </div>
            )}
          </ResourceListState>
        )}
      </CardContent>
      <TableListFooter
        id="workspace-analytics-opportunities-page-size"
        ariaLabel="Analytics opportunities rows per page"
        value={pageSize}
        onChange={setPageSize}
        disabled={pagination.isLoading}
      >
        <CursorPaginationControls
          embedded
          page={pagination.page}
          totalPages={pagination.totalPages}
          hasNextPage={pagination.hasNextPage}
          isLoading={pagination.isLoading}
          onPreviousPage={pagination.goToPreviousPage}
          onNextPage={() => void pagination.goToNextPage()}
        />
      </TableListFooter>
    </Card>
  );
}

function buildOpportunityQuery(
  filters: WorkspaceAnalyticsFilterValues,
  cursor: string | null,
  limit: number
): AnalyticsOpportunityInventoryQuery {
  const from = toAnalyticsDateStart(filters.from);
  const to = toAnalyticsDateEnd(filters.to);
  return {
    limit,
    status: filters.status as Exclude<AnalyticsOpportunityInventoryQuery["status"], undefined>,
    ...(filters.projectId === "all" ? {} : { projectId: filters.projectId }),
    ...(filters.kind === "all"
      ? {}
      : {
          kind: filters.kind as Exclude<AnalyticsOpportunityInventoryQuery["kind"], undefined>
        }),
    ...(filters.service.length === 0 ? {} : { service: filters.service }),
    ...(filters.environment.length === 0 ? {} : { environment: filters.environment }),
    ...(filters.severity === "all"
      ? {}
      : {
          severity: filters.severity as Exclude<
            AnalyticsOpportunityInventoryQuery["severity"],
            undefined
          >
        }),
    ...(filters.bundleStatus === "all"
      ? {}
      : {
          bundleStatus: filters.bundleStatus as Exclude<
            AnalyticsOpportunityInventoryQuery["bundleStatus"],
            undefined
          >
        }),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(cursor === null ? {} : { cursor })
  };
}

function normalizeFilters(filters: WorkspaceAnalyticsFilterValues): WorkspaceAnalyticsFilterValues {
  return {
    ...filters,
    service: filters.service.trim(),
    environment: filters.environment.trim()
  };
}
