import { TableActionsHead, TableRowActions } from "./table-row-actions.js";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ReviewPlanDocument } from "../../../../../packages/smart-improvements/src/review-planning-contract.js";
import { ExternalLinkIcon, EyeIcon, LightbulbIcon } from "lucide-react";
import {
  reviewPolicy,
  type ReviewSettings,
  type ReviewRecord
} from "../../../../../packages/smart-improvements/src/review-contract.js";
import type { SessionRecord } from "../../lib/api.js";
import { improvementReviewApi, improvementReviewError } from "../../lib/improvement-review-api.js";
import { loadImprovementReviewInventory } from "../../lib/improvement-review-inventory.js";
import { inventoryTitle } from "../../lib/inventory-title.js";
import { TableListFooter } from "./table-list-footer.js";
import { CursorPaginationControls } from "./cursor-pagination-controls.js";
import { reportScope } from "../../lib/report-api.js";
import { reportPeriodLabel } from "../../../../../packages/smart-reports/src/report-presentation.js";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardContent
} from "../ui/card.js";
import { getDashboardReadScope, peekCachedView, writeCachedView } from "../../lib/api-client.js";
import { cn } from "../../lib/utils.js";
import { Button } from "../ui/button.js";
import { Badge } from "../ui/badge.js";
import { Notice } from "../ui/notice.js";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../ui/sheet.js";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "../ui/table.js";
import { TablePlaceholder } from "./loading-placeholders.js";
import { PendingContent } from "./pending-content.js";
import { ResourceEmptyState } from "./resource-empty-state.js";
import { PendingButton } from "./pending-button.js";
import { ImprovementReviewSettingsDialog } from "./improvement-review-settings-dialog.js";
import { ImprovementReviewContent } from "./improvement-review-content.js";
const labels: Record<ReviewRecord["status"], string> = {
  queued: "Queued",
  processing: "Generating",
  ready: "Ready",
  factual_only: "Evidence ready",
  no_data: "No retained evidence",
  no_change: "No new evidence",
  skipped_quota: "Allowance reached",
  paused_access: "Access changed",
  failed: "Failed"
};
type Data = {
  reviews: ReviewRecord[];
  settings: ReviewSettings | null;
  allowance: { remaining: number; limit: number } | null;
};
/** Reusable workspace/project review inventory. It owns read-only loading and
 * explicit settings/view intents; opening or refreshing never generates work. */
export function ImprovementReviewSection(props: {
  session: SessionRecord;
  projectId?: string;
}): JSX.Element {
  return (
    <ImprovementReviewInventory
      key={`${props.session.user_id}:${props.session.organization_id}:${props.session.role}:${props.session.organization_plan}:${props.projectId ?? ""}`}
      {...props}
    />
  );
}
function ImprovementReviewInventory({
  session,
  projectId
}: {
  session: SessionRecord;
  projectId?: string;
}): JSX.Element {
  const cacheKey = `/v1/organizations/${encodeURIComponent(session.organization_id)}/improvement-reviews?project=${projectId ?? "all"}`;
  const initialCached = peekCachedView<Data>(cacheKey);
  const [data, setData] = useState<Data | null>(() => initialCached ?? null),
    [isRefreshing, setIsRefreshing] = useState(false),
    [error, setError] = useState<string | null>(null),
    [revision, setRevision] = useState(0),
    [settingsOpen, setSettingsOpen] = useState(false);
  const [page, setPage] = useState(0),
    [pageSize, setPageSize] = useState(10),
    [selected, setSelected] = useState<ReviewRecord | null>(null),
    [bundle, setBundle] = useState<ReviewPlanDocument | null>(null),
    [viewError, setViewError] = useState<string | null>(null),
    [viewLoading, setViewLoading] = useState(false);
  const policy = reviewPolicy(session.organization_plan, session.self_hosted),
    key = `${session.user_id}:${session.organization_id}:${projectId ?? ""}`;
  const canManageSettings =
    session.role === "owner" &&
    data?.settings != null &&
    (policy.available || data.settings.version > 0);
  const canEnableReviews =
    canManageSettings && policy.available && data?.settings?.enabled === false;
  useEffect(() => {
    let active = true;
    const scope = getDashboardReadScope();
    const cached = revision === 0 ? peekCachedView<Data>(cacheKey) : undefined;
    if (cached !== undefined) {
      setData(cached);
      setIsRefreshing(false);
    } else if (revision > 0) {
      setIsRefreshing(true);
    } else {
      setData(null);
      setIsRefreshing(false);
    }
    setError(null);
    if (revision === 0) setPage(0);
    const scopeArg = reportScope(session.organization_id);
    void Promise.allSettled([
      loadImprovementReviewInventory(session.organization_id, projectId, () => active),
      improvementReviewApi.settings(scopeArg),
      improvementReviewApi.allowance(scopeArg)
    ]).then(([reviews, settings, allowance]) => {
      if (!active) return;
      setIsRefreshing(false);
      if (reviews.status !== "fulfilled") {
        setError(improvementReviewError(reviews.reason));
        return;
      }
      const nextData: Data = {
        reviews: reviews.value,
        settings: settings.status === "fulfilled" ? settings.value : null,
        allowance: allowance.status === "fulfilled" ? allowance.value : null
      };
      if (getDashboardReadScope() === scope) {
        writeCachedView(cacheKey, nextData);
      }
      setData(nextData);
    });
    return () => {
      active = false;
    };
  }, [cacheKey, key, session.organization_id, projectId, revision]);
  useEffect(() => {
    let active = true;
    setBundle(null);
    setViewError(null);
    setViewLoading(selected !== null);
    if (selected)
      void improvementReviewApi
        .plan({ ...reportScope(session.organization_id), reviewId: selected.id })
        .then((result) => {
          if (active) {
            setBundle(result.bundle);
            setViewLoading(false);
          }
        })
        .catch((reason) => {
          if (active) {
            setViewError(improvementReviewError(reason));
            setViewLoading(false);
          }
        });
    return () => {
      active = false;
    };
  }, [selected, key, session.organization_id]);
  const totalPages = Math.max(1, Math.ceil((data?.reviews.length ?? 0) / pageSize));
  const visibleReviews = data?.reviews.slice(page * pageSize, (page + 1) * pageSize) ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-wrap justify-between gap-4">
        <div className="flex min-w-0 max-w-lg flex-1 basis-80 flex-col gap-1">
          <CardTitle>
            {inventoryTitle("Weekly reviews", error ? null : (data?.reviews.length ?? null))}
          </CardTitle>
          <CardDescription>
            {policy.available
              ? "Priorities from incidents, analytics and health. No automatic actions."
              : "Included with Team and Business. Authorised saved reviews remain readable until expiry."}
            {data?.allowance ? (
              <span className="block">
                {data.allowance.remaining} of {data.allowance.limit} AI reviews left this month.
              </span>
            ) : null}
          </CardDescription>
        </div>
        <CardAction className="max-w-full">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!data && !error}
              onClick={() => setRevision((value) => value + 1)}
            >
              Refresh weekly reviews
            </Button>
            {canManageSettings ? (
              <Button size="sm" variant="outline" onClick={() => setSettingsOpen(true)}>
                Weekly review settings
              </Button>
            ) : null}
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error ? (
          <Notice tone="warning" title="Weekly reviews unavailable">
            {error}
          </Notice>
        ) : !data ? (
          <PendingContent className="min-h-[260px]" label="Loading weekly reviews">
            <TablePlaceholder variant="compact" rows={4} columns={3} />
          </PendingContent>
        ) : (
          <div
            aria-busy={isRefreshing || undefined}
            className={cn(
              "flex flex-col gap-4 transition-opacity duration-150 motion-reduce:transition-none",
              isRefreshing && "pointer-events-none opacity-60"
            )}
          >
            {data.settings?.requires_review ? (
              <Notice tone="warning" title="Review settings need attention">
                The Owner must review the selected scope and consent before automatic reviews
                resume.
              </Notice>
            ) : null}
            {!data.reviews.length ? (
              <ResourceEmptyState
                icon={LightbulbIcon}
                title="No weekly reviews yet"
                {...(canEnableReviews
                  ? { actionLabel: "Enable weekly review", onAction: () => setSettingsOpen(true) }
                  : {})}
                description={
                  data.settings?.enabled
                    ? "The next review covers a completed UTC week. Sparse or missing data is shown explicitly; no data does not mean everything is healthy."
                    : "The workspace Owner can enable weekly reviews with explicit project selection and evidence consent."
                }
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project / UTC week</TableHead>
                    <TableHead>State</TableHead>
                    <TableActionsHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleReviews.map((review) => (
                    <TableRow key={review.id}>
                      <TableCell>
                        <Link
                          className="block font-medium underline-offset-4 hover:underline"
                          to={`/improvements/reviews/${review.id}`}
                        >
                          {review.project_name}
                        </Link>
                        <span className="text-sm text-muted-foreground">
                          {reportPeriodLabel(review.period)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            review.status === "ready"
                              ? "success"
                              : review.status === "failed"
                                ? "destructive"
                                : review.status === "factual_only"
                                  ? "warning"
                                  : "outline"
                          }
                        >
                          {labels[review.status]}
                        </Badge>
                      </TableCell>
                      <TableRowActions
                        label={`Actions for review ${review.project_name}`}
                        actions={[
                          {
                            label: "View review",
                            icon: EyeIcon,
                            onSelect: () => setSelected(review)
                          },
                          {
                            label: "Open full page",
                            icon: ExternalLinkIcon,
                            to: `/improvements/reviews/${review.id}`
                          }
                        ]}
                      />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        )}
      </CardContent>
      <TableListFooter
        id="weekly-reviews-page-size"
        ariaLabel="Weekly reviews rows per page"
        value={pageSize}
        disabled={data === null}
        onChange={(value) => {
          setPageSize(value);
          setPage(0);
        }}
      >
        <CursorPaginationControls
          embedded
          page={page + 1}
          totalPages={totalPages}
          hasNextPage={page + 1 < totalPages}
          isLoading={data === null}
          onPreviousPage={() => setPage((current) => Math.max(0, current - 1))}
          onNextPage={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
        />
      </TableListFooter>
      {data?.settings ? (
        <ImprovementReviewSettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          settings={data.settings}
          session={session}
          onSaved={() => {
            setPage(0);
            setRevision((value) => value + 1);
          }}
        />
      ) : null}
      <Sheet
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-4xl">
          <SheetHeader className="sticky top-0 z-10 border-b bg-background/95 px-6 py-4 pr-12 backdrop-blur-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <SheetTitle className="text-lg font-semibold">
                  {selected
                    ? `${selected.project_name} — Weekly review`
                    : "Weekly improvement review"}
                </SheetTitle>
                <SheetDescription>
                  {selected
                    ? reportPeriodLabel(selected.period)
                    : "Saved evidence and suggested checks"}
                </SheetDescription>
              </div>
              {selected ? (
                <Button asChild size="sm" variant="outline">
                  <Link to={`/improvements/reviews/${selected.id}`}>
                    <ExternalLinkIcon data-icon="inline-start" />
                    Open full page
                  </Link>
                </Button>
              ) : null}
            </div>
          </SheetHeader>
          <div className="p-6">
            {viewLoading ? (
              <PendingButton pending pendingLabel="Loading review..." disabled>
                Loading review
              </PendingButton>
            ) : viewError ? (
              <Notice tone="warning" title="Review unavailable">
                {viewError}
              </Notice>
            ) : bundle ? (
              <ImprovementReviewContent bundle={bundle} />
            ) : (
              <Notice
                title={
                  selected?.status === "queued" || selected?.status === "processing"
                    ? "Review pending"
                    : "Review unavailable"
                }
              >
                This review is {selected ? labels[selected.status].toLowerCase() : "pending"}. Close
                and refresh the inventory to check again.
              </Notice>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </Card>
  );
}
