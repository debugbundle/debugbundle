import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button.js";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible.js";
import type { AvailabilityCheckDailyRollupRecord } from "../../lib/api.js";
import {
  dailyStateVariant,
  dailyStateClassName,
  formatDailyStateLabel,
  formatDay,
  formatDowntime
} from "../../pages/project-health-page-utils.js";
import { Badge } from "../ui/badge.js";

export function AvailabilityHistory({
  rollups,
  failureThreshold
}: {
  rollups: AvailabilityCheckDailyRollupRecord[];
  failureThreshold: number;
}): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const older = rollups.slice(8);
  return (
    <Collapsible open={expanded} onOpenChange={setExpanded}>
      <div className="space-y-3">
        {rollups.slice(0, 8).map((rollup) => (
          <HistoryDay key={rollup.day} rollup={rollup} failureThreshold={failureThreshold} />
        ))}
        {older.length > 0 && (
          <>
            <CollapsibleContent className="space-y-3">
              {older.map((rollup) => (
                <HistoryDay key={rollup.day} rollup={rollup} failureThreshold={failureThreshold} />
              ))}
            </CollapsibleContent>
            <div className="flex justify-center [overflow-anchor:none]">
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm">
                  {expanded
                    ? "Show fewer"
                    : `Show ${older.length} more ${older.length === 1 ? "day" : "days"}`}
                  {expanded ? (
                    <ChevronUpIcon data-icon="inline-end" aria-hidden="true" />
                  ) : (
                    <ChevronDownIcon data-icon="inline-end" aria-hidden="true" />
                  )}
                </Button>
              </CollapsibleTrigger>
            </div>
          </>
        )}
      </div>
    </Collapsible>
  );
}

function HistoryDay({
  rollup,
  failureThreshold
}: {
  rollup: AvailabilityCheckDailyRollupRecord;
  failureThreshold: number;
}): JSX.Element {
  return (
    <div className="rounded-lg border border-border/80 px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{formatDay(rollup.day)}</p>
          <p className="text-xs text-muted-foreground">
            {rollup.total_checks} checks • {rollup.successful_checks} healthy •{" "}
            {rollup.failed_checks} failed
          </p>
          {!!rollup.maintenance_checks && (
            <p className="text-xs text-muted-foreground">
              {rollup.maintenance_checks} excluded during maintenance
            </p>
          )}
        </div>
        <Badge
          variant={dailyStateVariant(rollup.state)}
          className={dailyStateClassName(rollup, failureThreshold)}
        >
          {formatDailyStateLabel(rollup, failureThreshold)}
        </Badge>
      </div>
      <div className="mt-3 grid gap-2 text-xs text-muted-foreground">
        <p>
          Average duration:{" "}
          {rollup.avg_duration_ms === null ? "n/a" : `${rollup.avg_duration_ms}ms`}
        </p>
        <p>
          Downtime estimate: {rollup.total_checks ? formatDowntime(rollup.downtime_seconds) : "n/a"}
        </p>
      </div>
    </div>
  );
}
