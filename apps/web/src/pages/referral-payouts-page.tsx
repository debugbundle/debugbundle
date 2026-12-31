import { TableActionsHead, TableRowActions } from "../components/system/table-row-actions.js";
import { OperatorPayoutReviewCard } from "../components/system/operator-payout-review-card.js";
import { offerApi, offerErrorMessage } from "../lib/offer-api.js";
import { OfferApiError } from "../../../../packages/referral-client/src/offer-api.js";
import type { z } from "zod";
import type { PayoutProgrammeBalanceSchema } from "../../../../packages/referrals/src/payout-preferences.js";
import type {
  EnrichedPayout,
  OperatorHoldsSummary,
  OperatorPartnerReadiness,
  OperatorReconciliationEventHold
} from "../../../../packages/referrals/src/payout-evidence-contracts.js";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup
} from "../components/ui/select.js";
import { useEffect, useRef, useState } from "react";
import { AlertTriangleIcon, WalletIcon } from "lucide-react";
import type { ReferralPartnerEarnings } from "../../../../packages/referrals/src/referral-ledger-contracts.js";
import { referralApi, referralErrorMessage, formatReferralAmount } from "../lib/referral-api.js";
import { useSession } from "../lib/session.js";
import { usePendingAction } from "../lib/use-pending-action.js";
import { PageHeader } from "../components/system/page-header.js";
import { LoadErrorCallout } from "../components/system/load-error-callout.js";
import { CalloutCard } from "../components/system/callout-card.js";
import { PendingButton } from "../components/system/pending-button.js";
import { ReferralHistory } from "../components/system/referral-history.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Field, FieldLabel, FieldError } from "../components/ui/field.js";
import { Input } from "../components/ui/input.js";
import { Checkbox } from "../components/ui/checkbox.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { Notice } from "../components/ui/notice.js";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription
} from "../components/ui/empty.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/ui/table.js";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel
} from "../components/ui/alert-dialog.js";

function fallbackReadiness(row: ReferralPartnerEarnings): OperatorPartnerReadiness {
  return {
    partner_id: row.partner_id,
    code: row.code,
    balance: row.balance,
    account_linked: true,
    contact_email: null,
    configured_programmes_count: 0,
    missing_preferences_programmes_count: 0,
    ready_for_routine_payout: row.balance.available_minor >= 5000 && row.balance.claimed_minor <= 0,
    has_active_batch: row.balance.claimed_minor > 0
  };
}

export function ReferralPayoutsPage(): JSX.Element {
  const { session } = useSession(),
    identity = session?.user_id;
  const [allowed, setAllowed] = useState<boolean | null>(null),
    [partners, setPartners] = useState<OperatorPartnerReadiness[] | null>(null),
    [holds, setHolds] = useState<OperatorHoldsSummary | null>(null),
    [readyOnly, setReadyOnly] = useState(false),
    [cursors, setCursors] = useState<string[]>([]),
    [revision, setRevision] = useState(0),
    [loadError, setLoadError] = useState(false),
    [error, setError] = useState<string | null>(null),
    [claim, setClaim] = useState<{ partner: OperatorPartnerReadiness; id: string } | null>(null),
    [selected, setSelected] = useState<EnrichedPayout | null>(null),
    [dismissTarget, setDismissTarget] = useState<OperatorReconciliationEventHold | null>(null),
    [dismissReason, setDismissReason] = useState(""),
    [notice, setNotice] = useState<string | null>(null);
  const generation = useRef(0),
    claims = useRef(new Map<string, string>()),
    { pending, run } = usePendingAction(),
    before = cursors.at(-1);
  const [programmes, setProgrammes] = useState<
      z.infer<typeof PayoutProgrammeBalanceSchema>[] | null
    >(null),
    [programme, setProgramme] = useState(""),
    [scopeAttempted, setScopeAttempted] = useState(false);

  useEffect(() => {
    if (!claim) return;
    let cancelled = false;
    setProgrammes(null);
    setProgramme("");
    setScopeAttempted(false);
    void offerApi
      .execute("payout_balances", { partner_id: claim.partner.partner_id })
      .then((result) => {
        if (cancelled) return;
        setProgrammes(result.programmes);
        setProgramme(
          result.programmes.find((p) => p.available_minor > 0)?.programme_id ?? "legacy"
        );
      })
      .catch((reason) => {
        if (!cancelled) {
          setProgrammes([]);
          setError(offerErrorMessage(reason));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [claim?.partner.partner_id]);

  const selectedProgramme = programmes?.find((p) => (p.programme_id ?? "legacy") === programme);

  useEffect(() => {
    setSelected(null);
    setClaim(null);
    setDismissTarget(null);
    claims.current.clear();
  }, [identity]);

  useEffect(() => {
    const current = ++generation.current;
    setLoadError(false);
    setPartners(null);
    void referralApi
      .earnings()
      .then(async (access) => {
        if (current !== generation.current) return;
        setAllowed(access.operator_access);
        if (!access.operator_access) {
          setSelected(null);
          setClaim(null);
          setHolds(null);
          return;
        }
        const page = { limit: 25, ...(before === undefined ? {} : { before }) };
        let rows: OperatorPartnerReadiness[];
        try {
          rows = (
            await offerApi.execute("operator_partners", {
              ...page,
              ...(readyOnly ? { ready_only: true } : {})
            })
          ).partners;
        } catch {
          const legacy = await referralApi.operatorBalances(page);
          const mapped = legacy.map(fallbackReadiness);
          rows = readyOnly ? mapped.filter((p) => p.ready_for_routine_payout) : mapped;
        }
        const holdsResult = await offerApi
          .execute("operator_holds", { limit: 25 })
          .catch(() => null);
        if (current === generation.current) {
          setPartners(rows);
          setHolds(holdsResult);
        }
      })
      .catch(() => {
        if (current === generation.current) setLoadError(true);
      });
    return () => {
      generation.current++;
    };
  }, [identity, before, readyOnly, revision]);

  const review = (payout: EnrichedPayout): void => {
    setSelected(payout);
    setError(null);
    setNotice(null);
  };

  const openClaim = (partner: OperatorPartnerReadiness): void => {
    let id = claims.current.get(partner.partner_id);
    if (!id) {
      id = crypto.randomUUID();
      claims.current.set(partner.partner_id, id);
    }
    setClaim({ partner, id });
    setError(null);
    setNotice(null);
  };

  const confirmClaim = (): void => {
    if (
      !claim ||
      !selectedProgramme ||
      (selectedProgramme.programme_id && !selectedProgramme.preference)
    )
      return;
    const requested = claim;
    const scope = selectedProgramme;
    void run(async () => {
      const current = ++generation.current;
      setError(null);
      setScopeAttempted(true);
      try {
        const result = scope.programme_id
          ? (
              await offerApi.execute("prepare_payout", {
                partner_id: requested.partner.partner_id,
                claim_id: requested.id,
                programme_id: scope.programme_id,
                preference_revision: scope.preference!.revision
              })
            ).payout
          : await referralApi.claim(requested.partner.partner_id, requested.id);
        if (current !== generation.current) return;
        claims.current.delete(requested.partner.partner_id);
        setClaim(null);
        const enriched: EnrichedPayout = {
          batch_id: result.batch_id,
          partner_id: result.partner_id,
          partner_code: requested.partner.code,
          currency: result.currency,
          amount_minor: result.amount_minor,
          status: result.status,
          external_reference: result.external_reference,
          claimed_at: result.claimed_at,
          paid_at: result.paid_at,
          cancelled_at: null,
          cancellation_reason: null,
          programme_id: scope.programme_id,
          programme_name: scope.name,
          method: scope.preference?.method ?? null,
          country: scope.preference?.country ?? null,
          preferred_currency: scope.preference?.currency ?? null,
          masked_destination: scope.preference?.masked_destination ?? null,
          settled_currency: null,
          settled_amount_minor: null,
          operator_note: null,
          evidence: [],
          email_deliveries: [],
          account_linked: requested.partner.account_linked
        };
        review(enriched);
        setRevision((value) => value + 1);
      } catch (reason) {
        if (current === generation.current)
          setError(
            reason instanceof OfferApiError
              ? offerErrorMessage(reason)
              : referralErrorMessage(reason)
          );
      }
    });
  };

  const confirmDismissHold = (): void => {
    if (!dismissTarget || dismissReason.trim().length < 3) return;
    const target = dismissTarget;
    void run(async () => {
      setError(null);
      try {
        await offerApi.execute("dismiss_reconciliation_hold", {
          event_id: target.event_id,
          reason: dismissReason.trim()
        });
        setDismissTarget(null);
        setDismissReason("");
        setNotice(`Dismissed orphaned reconciliation event ${target.event_id}.`);
        setRevision((value) => value + 1);
      } catch (reason) {
        setError(offerErrorMessage(reason));
      }
    });
  };

  if (loadError)
    return (
      <LoadErrorCallout
        title="Payout details could not be loaded"
        pending={false}
        onRetry={() => setRevision((value) => value + 1)}
      />
    );
  if (allowed === null) return <Skeleton className="h-32 w-full" />;
  if (!allowed)
    return (
      <CalloutCard
        eyebrow="Payouts"
        title="Operator access required"
        description="Only configured DebugBundle operators can review and record referral payments. Workspace ownership does not grant this access."
        tone="neutral"
      />
    );

  const hasHolds =
    holds !== null &&
    (holds.pending_reconciliation_events.length > 0 || holds.held_invoices_count > 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader description="Prepare eligible balances, send through the creator's saved payout details, attach transfer proof and record the verified reference." />
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {hasHolds && holds ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 text-amber-600" />
              <CardTitle>Reconciliation &amp; payout holds</CardTitle>
            </div>
            <CardDescription>
              {holds.global_payout_hold_active
                ? "An unbound Stripe event is currently holding all positive partner balances from becoming available."
                : `${holds.pending_reconciliation_events.length} pending reconciliation event(s) and ${holds.held_invoices_count} held invoice(s).`}
            </CardDescription>
          </CardHeader>
          {holds.pending_reconciliation_events.length > 0 ? (
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Attempts</TableHead>
                    <TableHead>Created</TableHead>
                    <TableActionsHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {holds.pending_reconciliation_events.map((event) => (
                    <TableRow key={event.event_id}>
                      <TableCell className="text-xs">
                        <span className="font-mono block">{event.event_id}</span>
                        <span className="text-muted-foreground">{event.event_type}</span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={event.blocks_all_partners ? "destructive" : "outline"}>
                          {event.blocks_all_partners ? "Global hold (unbound)" : "Single workspace"}
                        </Badge>
                      </TableCell>
                      <TableCell className="tabular-nums">{event.dispatch_generation}</TableCell>
                      <TableCell>{new Date(event.created_at).toLocaleString()}</TableCell>
                      <TableRowActions
                        label={`Actions for event ${event.event_id}`}
                        actions={
                          event.dismissible
                            ? [
                                {
                                  label: "Dismiss orphan event",
                                  icon: AlertTriangleIcon,
                                  onSelect: () => {
                                    setDismissTarget(event);
                                    setDismissReason("");
                                    setError(null);
                                  }
                                }
                              ]
                            : []
                        }
                      />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Partner balances</CardTitle>
              <CardDescription>
                USD balances after refunds and holds. Routine monthly payout review starts at $50
                USD available with saved payout preferences.
              </CardDescription>
            </div>
            <Field orientation="horizontal" className="w-auto">
              <Checkbox
                id="operator-ready-only"
                checked={readyOnly}
                onCheckedChange={(value) => {
                  setReadyOnly(value === true);
                  setCursors([]);
                }}
              />
              <FieldLabel htmlFor="operator-ready-only">Ready to pay only (≥ $50)</FieldLabel>
            </Field>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {partners === null ? (
            <Skeleton className="h-24 w-full" />
          ) : partners.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <WalletIcon />
                </EmptyMedia>
                <EmptyTitle>
                  {cursors.length
                    ? "No more partner balances"
                    : readyOnly
                      ? "No partners ready for routine payout"
                      : "No earned commissions yet"}
                </EmptyTitle>
                <EmptyDescription>
                  {cursors.length
                    ? "Return to the previous page to review earlier balances."
                    : readyOnly
                      ? "Turn off the filter to inspect smaller balances or partners missing payout preferences."
                      : "Partner balances appear when eligible paid plans earn commission."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Partner</TableHead>
                  <TableHead>Setup</TableHead>
                  <TableHead>Available</TableHead>
                  <TableHead>Pending</TableHead>
                  <TableHead>Claimed</TableHead>
                  <TableHead>Paid</TableHead>
                  <TableActionsHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {partners.map((partner) => (
                  <TableRow key={partner.partner_id}>
                    <TableCell>
                      <span className="font-mono block">{partner.code}</span>
                      {partner.contact_email ? (
                        <span className="text-xs text-muted-foreground block">
                          {partner.contact_email}
                        </span>
                      ) : !partner.account_linked ? (
                        <Badge variant="outline" className="mt-1">
                          Account unlinked
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {partner.ready_for_routine_payout ? (
                        <Badge variant="secondary">Ready (≥ $50)</Badge>
                      ) : partner.has_active_batch ? (
                        <Badge variant="outline">Active batch</Badge>
                      ) : partner.missing_preferences_programmes_count > 0 ? (
                        <Badge variant="outline">Needs payout setup</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Carrying forward</span>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatReferralAmount(partner.balance.available_minor)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatReferralAmount(partner.balance.pending_minor)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatReferralAmount(partner.balance.claimed_minor)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {formatReferralAmount(partner.balance.paid_minor)}
                    </TableCell>
                    <TableRowActions
                      label={`Actions for ${partner.code}`}
                      actions={[
                        {
                          label: "Claim balance",
                          icon: WalletIcon,
                          disabled:
                            pending ||
                            partner.balance.available_minor <= 0 ||
                            partner.balance.claimed_minor > 0,
                          onSelect: () => openClaim(partner)
                        }
                      ]}
                    />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {partners !== null && (partners.length > 0 || cursors.length > 0) ? (
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!cursors.length || partners === null}
                onClick={() => setCursors((previous) => previous.slice(0, -1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={partners === null || partners.length < 25}
                onClick={() => {
                  const last = partners?.at(-1);
                  if (last) setCursors((previous) => [...previous, last.partner_id]);
                }}
              >
                Next
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {selected ? (
        <OperatorPayoutReviewCard
          key={selected.batch_id}
          payout={selected}
          onClose={() => setSelected(null)}
          onNotice={setNotice}
          onUpdated={(next) => {
            setSelected(next);
            setRevision((value) => value + 1);
          }}
        />
      ) : null}

      <ReferralHistory kind="payouts" operator refreshVersion={revision} onReview={review} />

      <AlertDialog
        open={claim !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setClaim(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Prepare programme payout?</AlertDialogTitle>
            <AlertDialogDescription>
              Reserve one programme’s available USD earnings for {claim?.partner.code}. The server
              freezes its payment instructions and amount. Unpaid reversals from other programmes
              also reduce the amount. Transfers remain manual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {programmes === null ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <Field>
              <FieldLabel htmlFor="payout-programme">Programme</FieldLabel>
              <Select
                value={programme}
                disabled={pending || scopeAttempted}
                onValueChange={setProgramme}
              >
                <SelectTrigger id="payout-programme">
                  <SelectValue placeholder="Choose a programme" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {programmes.map((p) => (
                      <SelectItem
                        key={p.programme_id ?? "legacy"}
                        value={p.programme_id ?? "legacy"}
                      >
                        {p.name} · {formatReferralAmount(p.available_minor)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          {selectedProgramme?.preference ? (
            <p className="text-sm">
              {selectedProgramme.preference.method.toUpperCase()} ·{" "}
              {selectedProgramme.preference.masked_destination} ·{" "}
              {selectedProgramme.preference.currency.toUpperCase()}
            </p>
          ) : selectedProgramme?.programme_id ? (
            <Notice tone="warning">
              Ask the creator
              {claim?.partner.contact_email ? ` (${claim.partner.contact_email})` : ""} to save
              payout preferences for this programme before preparing payment.
            </Notice>
          ) : null}
          {selectedProgramme &&
          selectedProgramme.available_minor > 0 &&
          selectedProgramme.available_minor < 5000 ? (
            <p className="text-sm text-muted-foreground">
              This is below the routine $50 USD payout threshold. Proceed only for a manually agreed
              arrangement or final settlement.
            </p>
          ) : null}
          {error ? <FieldError role="alert">{error}</FieldError> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction asChild>
              <PendingButton
                pending={pending}
                pendingLabel="Claiming"
                disabled={
                  !selectedProgramme ||
                  selectedProgramme.available_minor <= 0 ||
                  Boolean(selectedProgramme.programme_id && !selectedProgramme.preference)
                }
                onClick={(event) => {
                  event.preventDefault();
                  confirmClaim();
                }}
              >
                Claim balance
              </PendingButton>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={dismissTarget !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setDismissTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dismiss orphaned reconciliation event?</AlertDialogTitle>
            <AlertDialogDescription>
              Event {dismissTarget?.event_id} ({dismissTarget?.event_type}) has no linked
              organization or referral history. Dismissing it records an immutable operator audit
              row and lifts the global payout hold.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field>
            <FieldLabel htmlFor="dismiss-hold-reason">Audit reason</FieldLabel>
            <Input
              id="dismiss-hold-reason"
              value={dismissReason}
              maxLength={300}
              disabled={pending}
              placeholder="e.g. Manual non-referral Stripe subscription unrelated to DebugBundle"
              onChange={(event) => setDismissReason(event.target.value)}
            />
          </Field>
          {error ? <FieldError role="alert">{error}</FieldError> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction asChild>
              <PendingButton
                pending={pending}
                pendingLabel="Dismissing"
                disabled={dismissReason.trim().length < 3}
                onClick={(event) => {
                  event.preventDefault();
                  confirmDismissHold();
                }}
              >
                Dismiss hold
              </PendingButton>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
