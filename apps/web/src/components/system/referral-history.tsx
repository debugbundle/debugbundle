import { TableActionsHead, TableRowActions } from "./table-row-actions.js";
import { useEffect, useRef, useState } from "react";
import { BanknoteIcon, DownloadIcon, EyeIcon, FileTextIcon, UsersIcon } from "lucide-react";
import type { ReferralClient } from "../../../../../packages/referrals/src/referral-contracts.js";
import type { ReferralPayout } from "../../../../../packages/referrals/src/referral-ledger-contracts.js";
import type { EnrichedPayout } from "../../../../../packages/referrals/src/payout-evidence-contracts.js";
import { referralApi, formatReferralAmount } from "../../lib/referral-api.js";
import { downloadPayoutEvidence, offerApi, offerErrorMessage } from "../../lib/offer-api.js";
import { LoadErrorCallout } from "./load-error-callout.js";
import { Notice } from "../ui/notice.js";
import { Button } from "../ui/button.js";
import { Badge } from "../ui/badge.js";
import { Skeleton } from "../ui/skeleton.js";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from "../ui/empty.js";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../ui/select.js";

type Props = (
  | { kind: "clients" }
  | {
      kind: "payouts";
      operator?: boolean;
      onReview?: (payout: EnrichedPayout) => void;
    }
) & { refreshVersion?: number };

const clientStatuses: Record<string, string> = {
  awaiting_purchase: "Awaiting qualifying purchase",
  commission_period_active: "Commission period active",
  commission_period_ended: "Commission period ended",
  ineligible: "Ineligible"
};

const creatorPayoutStatuses: Record<string, string> = {
  claimed: "Processing",
  uncertain: "Under review",
  paid: "Paid",
  cancelled: "Cancelled"
};

const operatorPayoutStatuses: Record<string, string> = {
  claimed: "Claimed",
  uncertain: "Uncertain",
  paid: "Paid",
  cancelled: "Cancelled"
};

function toEnrichedFallback(row: ReferralPayout): EnrichedPayout {
  return {
    batch_id: row.batch_id,
    partner_id: row.partner_id,
    currency: row.currency,
    amount_minor: row.amount_minor,
    status: row.status,
    external_reference: row.external_reference,
    claimed_at: row.claimed_at,
    paid_at: row.paid_at,
    cancelled_at: null,
    cancellation_reason: null,
    programme_id: null,
    programme_name: null,
    method: null,
    country: null,
    preferred_currency: null,
    masked_destination: null,
    settled_currency: null,
    settled_amount_minor: null,
    operator_note: null,
    evidence: []
  };
}

function formatSettled(currency: string, minor: number): string {
  return `${new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase()
  }).format(minor / 100)} ${currency.toUpperCase()}`;
}

export function ReferralHistory(props: Props): JSX.Element {
  const { kind, refreshVersion = 0 } = props,
    operator = kind === "payouts" && props.operator === true;
  const [rows, setRows] = useState<ReferralClient[] | EnrichedPayout[] | null>(null),
    [cursors, setCursors] = useState<string[]>([]),
    [statusFilter, setStatusFilter] = useState<string>("all"),
    [error, setError] = useState(false),
    [downloadError, setDownloadError] = useState<string | null>(null),
    [downloadingId, setDownloadingId] = useState<string | null>(null),
    [revision, setRevision] = useState(0);
  const generation = useRef(0),
    before = cursors.at(-1);

  useEffect(() => {
    const current = ++generation.current;
    setRows(null);
    setError(false);
    const page = { limit: 25, ...(before === undefined ? {} : { before }) };
    const load = async (): Promise<ReferralClient[] | EnrichedPayout[]> => {
      if (kind === "clients") return referralApi.clients(page);
      try {
        if (operator) {
          const result = await offerApi.execute("operator_payouts", {
            ...page,
            ...(statusFilter !== "all"
              ? { status: statusFilter as "claimed" | "uncertain" | "paid" | "cancelled" }
              : {})
          });
          return result.payouts;
        }
        const result = await offerApi.execute("list_payouts", page);
        return result.payouts;
      } catch {
        // Preserve compatibility with older backends or v1-only environments.
        const fallback = operator
          ? await referralApi.operatorPayouts(page)
          : await referralApi.payouts(page);
        const mapped = fallback.map(toEnrichedFallback);
        return statusFilter === "all" ? mapped : mapped.filter((p) => p.status === statusFilter);
      }
    };
    void load()
      .then((result) => {
        if (current === generation.current) setRows(result);
      })
      .catch(() => {
        if (current === generation.current) setError(true);
      });
    return () => {
      generation.current++;
    };
  }, [kind, operator, before, statusFilter, revision, refreshVersion]);

  const title = kind === "clients" ? "Referred clients" : "Payments";
  const next = (): void => {
    const last = rows?.at(-1);
    if (last)
      setCursors((previous) => [...previous, "client_id" in last ? last.client_id : last.batch_id]);
  };
  const statusLabels = operator ? operatorPayoutStatuses : creatorPayoutStatuses;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              {kind === "clients"
                ? "Private client references and programme status. Referrals grant no access to a client's workspace."
                : "Manual payments, transfer references and downloadable proof-of-payment receipts."}
            </CardDescription>
          </div>
          {operator ? (
            <div className="w-44">
              <Select
                value={statusFilter}
                onValueChange={(value) => {
                  setStatusFilter(value);
                  setCursors([]);
                }}
              >
                <SelectTrigger aria-label="Filter payouts by status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="claimed">Claimed</SelectItem>
                    <SelectItem value="uncertain">Uncertain</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {downloadError ? <Notice tone="warning">{downloadError}</Notice> : null}
        {error ? (
          <LoadErrorCallout
            title={`${title} could not be loaded`}
            pending={false}
            onRetry={() => setRevision((value) => value + 1)}
          />
        ) : rows === null ? (
          <Skeleton className="h-24 w-full" />
        ) : rows.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {kind === "clients" ? <UsersIcon /> : <BanknoteIcon />}
              </EmptyMedia>
              <EmptyTitle>
                {cursors.length
                  ? "No more records"
                  : statusFilter !== "all"
                    ? `No ${statusFilter} payments`
                    : `No ${kind === "clients" ? "referred clients" : "payments"} yet`}
              </EmptyTitle>
              <EmptyDescription>
                {cursors.length
                  ? "Return to the previous page to review earlier records."
                  : kind === "clients"
                    ? "Clients appear here after an eligible new customer uses your referral link or code."
                    : "Referral payments appear here after an eligible balance is prepared for payout."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{kind === "clients" ? "Client reference" : "Payment"}</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                {kind === "payouts" ? (
                  <>
                    <TableHead>Amount</TableHead>
                    <TableHead>Reference &amp; receipt</TableHead>
                    {operator ? <TableActionsHead /> : null}
                  </>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) =>
                "client_id" in row ? (
                  <TableRow key={row.client_id}>
                    <TableCell className="font-mono text-xs">{row.client_id}</TableCell>
                    <TableCell>{new Date(row.created_at).toLocaleDateString()}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{clientStatuses[row.status] ?? row.status}</Badge>
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={row.batch_id}>
                    <TableCell className="text-xs">
                      <span className="font-mono block">{row.batch_id}</span>
                      {operator ? (
                        <span className="block text-muted-foreground">
                          {row.partner_code
                            ? `${row.partner_code} (${row.partner_id})`
                            : `Partner ${row.partner_id}`}
                        </span>
                      ) : null}
                      {row.programme_name || row.masked_destination ? (
                        <span className="block text-muted-foreground">
                          {[
                            row.programme_name,
                            row.method ? row.method.toUpperCase() : null,
                            row.masked_destination
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {new Date(
                        row.paid_at ?? row.cancelled_at ?? row.claimed_at
                      ).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant="outline">{statusLabels[row.status] ?? row.status}</Badge>
                        {operator && row.email_deliveries?.[0] ? (
                          <span className="text-xs text-muted-foreground">
                            Email: {row.email_deliveries[0].status}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <div>{formatReferralAmount(row.amount_minor)}</div>
                      {row.settled_currency && row.settled_amount_minor ? (
                        <div className="text-xs text-muted-foreground">
                          Sent {formatSettled(row.settled_currency, row.settled_amount_minor)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span className="text-sm">
                          {row.external_reference ??
                            (row.status === "cancelled"
                              ? "Balance returned to Available"
                              : "Awaiting confirmation")}
                        </span>
                        {row.operator_note ? (
                          <span className="text-xs text-muted-foreground">{row.operator_note}</span>
                        ) : null}
                        {row.evidence.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {row.evidence.map((item) => (
                              <Button
                                key={item.evidence_id}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={downloadingId !== null}
                                onClick={() => {
                                  setDownloadError(null);
                                  setDownloadingId(item.evidence_id);
                                  void downloadPayoutEvidence(
                                    row.batch_id,
                                    item.evidence_id,
                                    item.filename
                                  )
                                    .catch((reason: unknown) => {
                                      setDownloadError(offerErrorMessage(reason));
                                    })
                                    .finally(() => {
                                      setDownloadingId(null);
                                    });
                                }}
                              >
                                <DownloadIcon className="mr-1 size-3" />
                                {row.evidence.length === 1 ? "Receipt" : item.filename}
                              </Button>
                            ))}
                          </div>
                        ) : operator && row.status === "paid" ? (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <FileTextIcon className="size-3" /> No receipt attached
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    {kind === "payouts" && operator ? (
                      <TableRowActions
                        label={`Actions for payment ${row.batch_id}`}
                        actions={[
                          {
                            label:
                              row.status === "paid" || row.status === "cancelled"
                                ? "View details"
                                : "Review payment",
                            icon:
                              row.status === "paid" || row.status === "cancelled"
                                ? EyeIcon
                                : BanknoteIcon,
                            onSelect: () => props.onReview?.(row)
                          }
                        ]}
                      />
                    ) : null}
                  </TableRow>
                )
              )}
            </TableBody>
          </Table>
        )}
        {rows !== null && (rows.length > 0 || cursors.length > 0) ? (
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!cursors.length || rows === null}
              onClick={() => setCursors((previous) => previous.slice(0, -1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={rows === null || rows.length < 25}
              onClick={next}
            >
              Next
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
