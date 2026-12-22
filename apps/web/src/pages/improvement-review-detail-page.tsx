import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { z } from "zod";
import type { ReviewPlanDocument } from "../../../../packages/smart-improvements/src/review-planning-contract.js";
import type { ReviewRecord } from "../../../../packages/smart-improvements/src/review-contract.js";
import { reportPeriodLabel } from "../../../../packages/smart-reports/src/report-presentation.js";
import { ImprovementReviewContent } from "../components/system/improvement-review-content.js";
import { LoadErrorCallout } from "../components/system/load-error-callout.js";
import { useRegisterBreadcrumbTitle } from "../components/system/site-header-context.js";
import { TitleBadgeRow } from "../components/system/title-badge-row.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Card, CardHeader } from "../components/ui/card.js";
import { Notice } from "../components/ui/notice.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { improvementReviewApi, improvementReviewError } from "../lib/improvement-review-api.js";
import { reportScope } from "../lib/report-api.js";
import { useSession } from "../lib/session.js";

const STATUS_LABELS: Record<ReviewRecord["status"], string> = {
  queued: "Queued",
  processing: "Generating",
  ready: "Ready",
  factual_only: "Facts only",
  no_data: "No data",
  no_change: "No new signals",
  skipped_quota: "Skipped",
  paused_access: "Paused",
  failed: "Failed"
};

export function ImprovementReviewDetailPage(): JSX.Element {
  const { reviewId } = useParams();
  const { session } = useSession();
  const validId = z.uuid().safeParse(reviewId).success;
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<ReviewRecord | null>(null);
  const [status, setStatus] = useState<ReviewRecord["status"] | null>(null);
  const [bundle, setBundle] = useState<ReviewPlanDocument | null>(null);
  useRegisterBreadcrumbTitle(record?.project_name);

  useEffect(() => {
    setRecord(null);
    setStatus(null);
    setBundle(null);
    setError(null);
    if (!session || !reviewId || !validId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);

    const scope = { ...reportScope(session.organization_id), reviewId };
    void Promise.all([
      improvementReviewApi.plan(scope),
      improvementReviewApi.get(scope).catch(() => null)
    ])
      .then(([planResult, found]) => {
        if (!active) return;
        setBundle(planResult.bundle);
        setStatus(planResult.status);
        setRecord(found);
      })
      .catch((reason) => {
        if (!active) return;
        setError(improvementReviewError(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session?.organization_id, reviewId, validId, revision]);

  if (!reviewId || !validId) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit">
          <Link to="/improvements/reviews">
            <ArrowLeftIcon data-icon="inline-start" />
            Back to weekly reviews
          </Link>
        </Button>
        <Notice tone="destructive">Invalid weekly review location.</Notice>
      </div>
    );
  }

  const resolvedStatus = record?.status ?? status;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/improvements/reviews">
            <ArrowLeftIcon data-icon="inline-start" />
            Back to weekly reviews
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCwIcon data-icon="inline-start" />
          Refresh review
        </Button>
      </div>

      {loading ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-28 w-full" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="h-56 w-full" />
        </div>
      ) : error ? (
        <LoadErrorCallout
          title={error}
          pending={false}
          onRetry={() => setRevision((value) => value + 1)}
        />
      ) : bundle ? (
        <>
          <Card className="border-t-2 border-t-foreground">
            <CardHeader className="flex flex-col gap-2">
              <TitleBadgeRow
                title={
                  <h2 className="text-2xl font-semibold tracking-tight">
                    {record?.project_name ?? "Weekly improvement review"}
                  </h2>
                }
                badges={
                  resolvedStatus ? (
                    <Badge
                      variant={
                        resolvedStatus === "ready"
                          ? "success"
                          : resolvedStatus === "failed"
                            ? "destructive"
                            : resolvedStatus === "factual_only"
                              ? "warning"
                              : "outline"
                      }
                    >
                      {STATUS_LABELS[resolvedStatus]}
                    </Badge>
                  ) : (
                    <Badge variant="outline">Weekly action plan</Badge>
                  )
                }
              />
              <p className="text-sm text-muted-foreground">
                {reportPeriodLabel(bundle.facts.period)}
              </p>
            </CardHeader>
          </Card>
          <ImprovementReviewContent bundle={bundle} />
        </>
      ) : (
        <Notice
          title={
            resolvedStatus === "queued" || resolvedStatus === "processing"
              ? "Review pending"
              : "Review unavailable"
          }
          tone={resolvedStatus === "failed" ? "destructive" : "info"}
        >
          This weekly review is{" "}
          {resolvedStatus ? STATUS_LABELS[resolvedStatus].toLowerCase() : "unavailable"}. Refresh to
          check again or return to weekly reviews.
        </Notice>
      )}
    </div>
  );
}
