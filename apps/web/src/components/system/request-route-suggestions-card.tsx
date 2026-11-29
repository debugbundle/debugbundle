import { ChevronRightIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";
import {
  RequestRouteSuggestionsSchema,
  type RequestRouteSuggestion,
  type RequestRouteSuggestions
} from "../../../../../packages/shared-types/src/request-route-suggestions.js";
import { buildApiUrl, readJson } from "../../lib/api-client.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { CollapsibleCard } from "../ui/collapsible-card.js";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible.js";
import { Skeleton } from "../ui/skeleton.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { CursorPaginationControls } from "./cursor-pagination-controls.js";

const title = "Post-deploy 404 suggestions";
const rowsPerPage = 10;

const utcTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short"
});

const evidenceTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "long",
  timeZone: "UTC"
});

function EvidenceTime({
  value,
  detailed = false
}: {
  value: string;
  detailed?: boolean;
}): JSX.Element {
  const formatter = detailed ? evidenceTime : utcTime;
  return (
    <time dateTime={value} title={value}>
      {formatter.format(new Date(value))}
    </time>
  );
}

export function RequestRouteSuggestionsCard({
  projectId,
  capturePolicyPath
}: {
  projectId: string;
  capturePolicyPath?: string;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <CollapsibleCard title={title} className="min-w-0" open={open} onOpenChange={setOpen}>
      {open ? (
        <div className="flex min-w-0 flex-col gap-3">
          <RequestRouteSuggestionsResult key={projectId} projectId={projectId} />
          {capturePolicyPath && (
            <Button asChild variant="outline" size="sm" className="self-start">
              <Link to={capturePolicyPath}>Review capture policy</Link>
            </Button>
          )}
        </div>
      ) : null}
    </CollapsibleCard>
  );
}

function RequestRouteSuggestionsResult({ projectId }: { projectId: string }): JSX.Element {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<RequestRouteSuggestions | "error" | null>(null);
  const showLoading = useDelayedVisibility(result === null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      buildApiUrl(`/v1/projects/${encodeURIComponent(projectId)}/capture-policy/404-suggestions`),
      {
        credentials: "include",
        signal: controller.signal
      }
    )
      .then((response) => readJson<unknown>(response))
      .then((body) => {
        if (!controller.signal.aborted) setResult(RequestRouteSuggestionsSchema.parse(body));
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult("error");
      });
    return () => controller.abort();
  }, [projectId, attempt]);

  if (result === null)
    return (
      <div className="min-h-16" aria-busy="true">
        {showLoading && <Skeleton className="h-16 w-full" aria-label="Loading route suggestions" />}
      </div>
    );
  if (result === "error") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-muted-foreground">
          Route suggestions could not be loaded.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (result.coverage === "limited")
    return (
      <p className="text-sm text-muted-foreground">
        The current capture policy provides limited request evidence.
      </p>
    );
  if (result.suggestions.length === 0)
    return <p className="text-sm text-muted-foreground">No routes met the evidence threshold.</p>;

  const pages = Math.ceil(result.suggestions.length / rowsPerPage);
  const start = (page - 1) * rowsPerPage;
  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Check whether the route was intentionally removed. A 404 rule added in Capture policy
        applies across the project.
      </p>
      <Table aria-label={title}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Route</TableHead>
            <TableHead scope="col" className="hidden md:table-cell">
              Service / environment
            </TableHead>
            <TableHead scope="col" className="w-px text-right">
              404s
            </TableHead>
            <TableHead scope="col" className="hidden md:table-cell">
              Last 404
            </TableHead>
            <TableHead scope="col" className="hidden lg:table-cell">
              Capture policy
            </TableHead>
          </TableRow>
        </TableHeader>
        {result.suggestions.slice(start, start + rowsPerPage).map((item) => (
          <SuggestionRow
            key={JSON.stringify([
              item.method,
              item.route,
              item.service,
              item.environment,
              item.deployed_at
            ])}
            item={item}
          />
        ))}
      </Table>
      <CursorPaginationControls
        page={page}
        totalPages={pages}
        hasNextPage={page < pages}
        isLoading={false}
        onPreviousPage={() => setPage(page - 1)}
        onNextPage={() => setPage(page + 1)}
      />
    </div>
  );
}

function SuggestionRow({ item }: { item: RequestRouteSuggestion }): JSX.Element {
  const route = item.method + " " + item.route;
  const scope = item.service + " / " + item.environment;
  return (
    <Collapsible asChild>
      <TableBody className="border-b last:border-b-0">
        <TableRow>
          <TableCell className="py-1">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Evidence for ${route} (${scope})`}
                className="h-auto min-h-10 max-w-full justify-start gap-2 text-left"
              >
                <ChevronRightIcon
                  aria-hidden="true"
                  className="group-data-[state=open]/button:rotate-90"
                />
                <span className="min-w-0 leading-snug whitespace-normal [overflow-wrap:anywhere]">
                  <span className="block">{route}</span>
                  <span className="block text-xs font-normal text-muted-foreground md:hidden">
                    {scope}
                  </span>
                </span>
              </Button>
            </CollapsibleTrigger>
          </TableCell>
          <TableCell className="hidden whitespace-normal text-muted-foreground [overflow-wrap:anywhere] md:table-cell">
            {scope}
          </TableCell>
          <TableCell className="text-right tabular-nums">{item.retained_404_count}</TableCell>
          <TableCell className="hidden text-muted-foreground md:table-cell">
            <EvidenceTime value={item.last_404_at} />
          </TableCell>
          <TableCell className="hidden lg:table-cell">
            {item.already_promoted ? <Badge variant="outline">Covered</Badge> : "No match"}
          </TableCell>
        </TableRow>
        <CollapsibleContent asChild>
          <TableRow>
            <TableCell colSpan={5} className="whitespace-normal bg-muted/30">
              <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ["Prior success", item.prior_success_at],
                    ["Matching deploy", item.deployed_at],
                    ["First 404", item.first_404_at],
                    ["Last 404", item.last_404_at]
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd>
                      <EvidenceTime value={value} detailed />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-muted-foreground lg:hidden">
                {item.already_promoted ? "Covered by capture policy" : "No matching capture rule"}
              </p>
            </TableCell>
          </TableRow>
        </CollapsibleContent>
      </TableBody>
    </Collapsible>
  );
}
