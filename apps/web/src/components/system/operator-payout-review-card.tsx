import { useId, useRef, useState } from "react";
import { DownloadIcon, FileTextIcon, MailIcon, Trash2Icon, UploadIcon } from "lucide-react";
import type {
  EnrichedPayout,
  PayoutCancellationReason,
  PayoutEvidenceSummary
} from "../../../../../packages/referrals/src/payout-evidence-contracts.js";
import {
  MAX_PAYOUT_EVIDENCE_BYTES,
  MAX_PAYOUT_EVIDENCE_PER_BATCH
} from "../../../../../packages/referrals/src/payout-evidence-contracts.js";
import { PAYOUT_CURRENCIES } from "../../../../../packages/referrals/src/payout-preferences.js";
import {
  downloadPayoutEvidence,
  offerApi,
  offerErrorMessage,
  removePayoutEvidence,
  uploadPayoutEvidence
} from "../../lib/offer-api.js";
import { formatReferralAmount, referralApi, referralErrorMessage } from "../../lib/referral-api.js";
import { usePendingAction } from "../../lib/use-pending-action.js";
import { PayoutInstructionDetails } from "./payout-instruction-details.js";
import { MetadataSeparator } from "./metadata-separator.js";
import { PendingButton } from "./pending-button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Checkbox } from "../ui/checkbox.js";
import { Field, FieldDescription, FieldError, FieldLabel } from "../ui/field.js";
import { Input } from "../ui/input.js";
import { Notice } from "../ui/notice.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../ui/select.js";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from "../ui/alert-dialog.js";

const CANCELLATION_LABELS: Record<PayoutCancellationReason, string> = {
  invalid_destination: "Invalid payout destination / bank details",
  transfer_returned: "Transfer returned by bank or payment provider",
  creator_updated_details: "Creator requested updated payout preferences",
  operator_cancelled: "Cancelled by operator before transfer"
};

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function parseOptionalMinor(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(trimmed)) return Number.NaN;
  const minor = Math.round(Number(trimmed) * 100);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : Number.NaN;
}

export function OperatorPayoutReviewCard({
  payout,
  onUpdated,
  onClose,
  onNotice
}: {
  payout: EnrichedPayout;
  onUpdated: (next: EnrichedPayout | null) => void;
  onClose: () => void;
  onNotice: (message: string) => void;
}): JSX.Element {
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [evidence, setEvidence] = useState<PayoutEvidenceSummary[]>(payout.evidence);
  const [reference, setReference] = useState("");
  const [settledCurrency, setSettledCurrency] = useState<string>(
    payout.preferred_currency ?? "none"
  );
  const [settledAmount, setSettledAmount] = useState("");
  const [operatorNote, setOperatorNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [allowWithoutEvidence, setAllowWithoutEvidence] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<PayoutCancellationReason>("invalid_destination");
  const [cancelConfirmNoTransfer, setCancelConfirmNoTransfer] = useState(false);
  const [cancelNotifyCreator, setCancelNotifyCreator] = useState(true);
  const { pending, run } = usePendingAction();

  const isMutable = payout.status === "claimed" || payout.status === "uncertain";
  const canUploadMore =
    payout.status !== "cancelled" && evidence.length < MAX_PAYOUT_EVIDENCE_PER_BATCH;
  const latestEmail = payout.email_deliveries?.[0] ?? null;
  const canResendEmail =
    latestEmail !== null && (latestEmail.status === "failed" || latestEmail.status === "skipped");

  const handleFileSelected = (file: File | null): void => {
    if (!file) return;
    if (file.size === 0 || file.size > MAX_PAYOUT_EVIDENCE_BYTES) {
      setError("Receipt file must be between 1 byte and 5 MB.");
      return;
    }
    void run(async () => {
      setError(null);
      try {
        const uploaded = await uploadPayoutEvidence(payout.batch_id, file);
        const nextEvidence = [...evidence, uploaded];
        setEvidence(nextEvidence);
        onUpdated({ ...payout, evidence: nextEvidence });
        onNotice(`Uploaded receipt ${uploaded.filename}.`);
      } catch (reason) {
        setError(offerErrorMessage(reason));
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    });
  };

  const handleRemoveEvidence = (evidenceId: string): void => {
    void run(async () => {
      setError(null);
      try {
        await removePayoutEvidence(payout.batch_id, evidenceId);
        const nextEvidence = evidence.filter((item) => item.evidence_id !== evidenceId);
        setEvidence(nextEvidence);
        onUpdated({ ...payout, evidence: nextEvidence });
        onNotice("Receipt removed.");
      } catch (reason) {
        setError(offerErrorMessage(reason));
      }
    });
  };

  const handleRecord = (): void => {
    if (!confirmed || !reference.trim()) return;
    if (evidence.length === 0 && !allowWithoutEvidence) {
      setError(
        "Upload a transfer receipt before marking as paid, or check the override box if no receipt is available."
      );
      return;
    }
    const parsedSettled = parseOptionalMinor(settledAmount);
    if (Number.isNaN(parsedSettled)) {
      setError("Enter a valid positive settled amount (e.g. 114.80) or leave it blank.");
      return;
    }
    if (parsedSettled !== null && settledCurrency === "none") {
      setError("Choose the settled currency when entering a settled amount.");
      return;
    }
    void run(async () => {
      setError(null);
      try {
        const result = await offerApi.execute("record_payout", {
          batch_id: payout.batch_id,
          external_reference: reference.trim(),
          confirmed_external_payment: true,
          ...(parsedSettled !== null && settledCurrency !== "none"
            ? {
                settled_currency: settledCurrency as (typeof PAYOUT_CURRENCIES)[number],
                settled_amount_minor: parsedSettled
              }
            : {}),
          ...(operatorNote.trim().length > 0 ? { operator_note: operatorNote.trim() } : {}),
          allow_without_evidence: allowWithoutEvidence
        });
        onNotice("External payment recorded and creator notification queued.");
        onUpdated(result.payout);
      } catch (reason) {
        setError(offerErrorMessage(reason));
      }
    });
  };

  const handleUncertain = (): void => {
    void run(async () => {
      setError(null);
      try {
        const result = await referralApi.uncertain(payout.batch_id);
        onNotice("Payment remains claimed for reconciliation.");
        onUpdated({ ...payout, status: result.status });
      } catch (reason) {
        setError(referralErrorMessage(reason));
      }
    });
  };

  const handleCancel = (): void => {
    void run(async () => {
      setError(null);
      try {
        const result = await offerApi.execute("cancel_payout", {
          batch_id: payout.batch_id,
          reason: cancelReason,
          confirmed_no_external_transfer: cancelConfirmNoTransfer,
          notify_creator: cancelNotifyCreator
        });
        setCancelOpen(false);
        onNotice("Payout cancelled and balance returned to Available.");
        onUpdated(result.payout);
      } catch (reason) {
        setError(offerErrorMessage(reason));
      }
    });
  };

  const handleResendEmail = (): void => {
    void run(async () => {
      setError(null);
      try {
        const result = await offerApi.execute("resend_payout_email", {
          batch_id: payout.batch_id
        });
        onNotice("Payout notification re-queued for delivery.");
        onUpdated({
          ...payout,
          email_deliveries: [result.delivery, ...(payout.email_deliveries ?? [])]
        });
      } catch (reason) {
        setError(offerErrorMessage(reason));
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>{isMutable ? "Review manual payment" : "Payout record details"}</CardTitle>
            <CardDescription>
              {formatReferralAmount(payout.amount_minor)} USD
              {payout.partner_code ? (
                <>
                  <MetadataSeparator />
                  {payout.partner_code}
                </>
              ) : null}
              {payout.programme_name ? (
                <>
                  <MetadataSeparator />
                  {payout.programme_name}
                </>
              ) : null}
              <MetadataSeparator />
              {payout.batch_id}
              <MetadataSeparator />
              {payout.status}
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" disabled={pending} onClick={onClose}>
            Close
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {payout.account_linked === false ? (
          <Notice tone="warning" title="Creator account unlinked">
            This partner deleted or unlinked their user account. Automated payout emails cannot be
            delivered—confirm recipient identity manually before transferring funds.
          </Notice>
        ) : null}

        <PayoutInstructionDetails key={payout.batch_id} batchId={payout.batch_id} />

        {/* Proof of payment / evidence upload & download section */}
        <div className="flex flex-col gap-3 rounded-md border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium">Transfer proof &amp; receipts</h3>
              <p className="text-xs text-muted-foreground">
                Upload a PDF, PNG, JPEG or WebP receipt (max 5 MB, up to{" "}
                {MAX_PAYOUT_EVIDENCE_PER_BATCH} files). Creators can download attached receipts from
                their Payments tab.
              </p>
            </div>
            {canUploadMore ? (
              <div>
                <input
                  ref={fileInputRef}
                  id={`${id}-evidence-file`}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={pending}
                  onChange={(event) => handleFileSelected(event.target.files?.[0] ?? null)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadIcon className="mr-1.5 size-4" />
                  Upload receipt
                </Button>
              </div>
            ) : null}
          </div>

          {evidence.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {payout.status === "cancelled" ? "No receipt attached." : "No receipt uploaded yet."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {evidence.map((item) => (
                <li
                  key={item.evidence_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">{item.filename}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatFileSize(item.byte_size)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => {
                        void run(async () => {
                          setError(null);
                          try {
                            await downloadPayoutEvidence(
                              payout.batch_id,
                              item.evidence_id,
                              item.filename
                            );
                          } catch (reason) {
                            setError(offerErrorMessage(reason));
                          }
                        });
                      }}
                    >
                      <DownloadIcon className="mr-1 size-3.5" />
                      Download
                    </Button>
                    {isMutable ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        aria-label={`Remove ${item.filename}`}
                        onClick={() => handleRemoveEvidence(item.evidence_id)}
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Paid or cancelled summary + email delivery status */}
        {payout.status === "paid" ? (
          <div className="flex flex-col gap-2 rounded-md border bg-muted/20 p-4 text-sm">
            <p>
              <span className="text-muted-foreground">External reference: </span>
              <span className="font-mono">{payout.external_reference}</span>
            </p>
            {payout.paid_at ? (
              <p>
                <span className="text-muted-foreground">Recorded paid: </span>
                {new Date(payout.paid_at).toLocaleString()}
              </p>
            ) : null}
            {payout.settled_currency && payout.settled_amount_minor ? (
              <p>
                <span className="text-muted-foreground">Settled amount: </span>
                {new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: payout.settled_currency.toUpperCase()
                }).format(payout.settled_amount_minor / 100)}{" "}
                {payout.settled_currency.toUpperCase()}
              </p>
            ) : null}
            {payout.operator_note ? (
              <p>
                <span className="text-muted-foreground">Creator note: </span>
                {payout.operator_note}
              </p>
            ) : null}
          </div>
        ) : payout.status === "cancelled" ? (
          <Notice title="Payout cancelled">
            {payout.cancellation_reason
              ? CANCELLATION_LABELS[payout.cancellation_reason]
              : "Cancelled"}
            {payout.cancelled_at ? ` · ${new Date(payout.cancelled_at).toLocaleString()}` : ""}. All
            claimed ledger entries were returned to the partner’s Available balance.
          </Notice>
        ) : null}

        {latestEmail ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
            <div className="flex items-center gap-2">
              <MailIcon className="size-4 text-muted-foreground" />
              <span>
                Creator email ({latestEmail.kind === "payout_paid" ? "paid" : "cancelled"}):
              </span>
              <Badge variant="outline">{latestEmail.status}</Badge>
              {latestEmail.sent_at ? (
                <span className="text-xs text-muted-foreground">
                  {new Date(latestEmail.sent_at).toLocaleString()}
                </span>
              ) : latestEmail.reason ? (
                <span className="text-xs text-muted-foreground">{latestEmail.reason}</span>
              ) : null}
            </div>
            {canResendEmail ? (
              <PendingButton
                type="button"
                variant="outline"
                size="sm"
                pending={pending}
                pendingLabel="Queueing"
                onClick={handleResendEmail}
              >
                Resend email
              </PendingButton>
            ) : null}
          </div>
        ) : null}

        {/* Active batch actions: record paid, mark uncertain, or cancel & release */}
        {isMutable ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleRecord();
            }}
          >
            <p className="text-sm text-muted-foreground">
              Verify the beneficiary and external transfer for this exact batch. Recording a
              reference finalises this payout and queues the creator’s confirmation email.
            </p>
            <Field>
              <FieldLabel htmlFor="referral-payment-reference">
                External payment reference
              </FieldLabel>
              <Input
                id="referral-payment-reference"
                value={reference}
                maxLength={200}
                disabled={pending}
                placeholder="e.g. WISE-2026-12-001"
                onChange={(event) => setReference(event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`${id}-settled-currency`}>
                  Settled currency (optional)
                </FieldLabel>
                <Select
                  value={settledCurrency}
                  disabled={pending}
                  onValueChange={setSettledCurrency}
                >
                  <SelectTrigger id={`${id}-settled-currency`}>
                    <SelectValue placeholder="Same as USD" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="none">Not specified</SelectItem>
                      {PAYOUT_CURRENCIES.map((cur) => (
                        <SelectItem key={cur} value={cur}>
                          {cur.toUpperCase()}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-settled-amount`}>
                  Settled amount sent (optional)
                </FieldLabel>
                <Input
                  id={`${id}-settled-amount`}
                  value={settledAmount}
                  disabled={pending}
                  placeholder="e.g. 114.80"
                  onChange={(event) => setSettledAmount(event.target.value)}
                />
                <FieldDescription>
                  Optional converted amount sent if different from USD.
                </FieldDescription>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={`${id}-operator-note`}>Note for creator (optional)</FieldLabel>
              <Input
                id={`${id}-operator-note`}
                value={operatorNote}
                maxLength={500}
                disabled={pending}
                placeholder="e.g. Sent via Wise in EUR at mid-market rate"
                onChange={(event) => setOperatorNote(event.target.value)}
              />
            </Field>
            {evidence.length === 0 ? (
              <Field orientation="horizontal">
                <Checkbox
                  id={`${id}-no-evidence`}
                  checked={allowWithoutEvidence}
                  disabled={pending}
                  onCheckedChange={(value) => setAllowWithoutEvidence(value === true)}
                />
                <FieldLabel htmlFor={`${id}-no-evidence`}>
                  Proceed without uploading a receipt file (only if the payment provider does not
                  issue one).
                </FieldLabel>
              </Field>
            ) : null}
            <Field orientation="horizontal">
              <Checkbox
                id="referral-payment-confirmed"
                checked={confirmed}
                disabled={pending}
                onCheckedChange={(value) => setConfirmed(value === true)}
              />
              <FieldLabel htmlFor="referral-payment-confirmed">
                I have verified that this exact external payment completed.
              </FieldLabel>
            </Field>
            {error ? <FieldError role="alert">{error}</FieldError> : null}
            <div className="flex flex-wrap gap-2">
              <PendingButton
                type="submit"
                pending={pending}
                pendingLabel="Recording"
                disabled={
                  !confirmed ||
                  !reference.trim() ||
                  (evidence.length === 0 && !allowWithoutEvidence)
                }
              >
                Record external payment
              </PendingButton>
              <Button type="button" variant="outline" disabled={pending} onClick={handleUncertain}>
                Mark payment uncertain
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => {
                  setCancelConfirmNoTransfer(false);
                  setError(null);
                  setCancelOpen(true);
                }}
              >
                Cancel &amp; release payout
              </Button>
            </div>
          </form>
        ) : error ? (
          <FieldError role="alert">{error}</FieldError>
        ) : null}
      </CardContent>

      <AlertDialog
        open={cancelOpen}
        onOpenChange={(open) => {
          if (!open && !pending) setCancelOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel &amp; release payout?</AlertDialogTitle>
            <AlertDialogDescription>
              Cancel batch {payout.batch_id} ({formatReferralAmount(payout.amount_minor)} USD) and
              return all reserved commission entries back to the partner’s Available balance. Use
              this only when no external transfer settled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor={`${id}-cancel-reason`}>Cancellation reason</FieldLabel>
              <Select
                value={cancelReason}
                disabled={pending}
                onValueChange={(value) => setCancelReason(value as PayoutCancellationReason)}
              >
                <SelectTrigger id={`${id}-cancel-reason`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {(
                      Object.entries(CANCELLATION_LABELS) as [PayoutCancellationReason, string][]
                    ).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            {payout.status === "uncertain" ? (
              <Field orientation="horizontal">
                <Checkbox
                  id={`${id}-cancel-no-transfer`}
                  checked={cancelConfirmNoTransfer}
                  disabled={pending}
                  onCheckedChange={(value) => setCancelConfirmNoTransfer(value === true)}
                />
                <FieldLabel htmlFor={`${id}-cancel-no-transfer`}>
                  I confirmed with our payment provider that no transfer settled for this uncertain
                  batch.
                </FieldLabel>
              </Field>
            ) : null}
            <Field orientation="horizontal">
              <Checkbox
                id={`${id}-cancel-notify`}
                checked={cancelNotifyCreator}
                disabled={pending}
                onCheckedChange={(value) => setCancelNotifyCreator(value === true)}
              />
              <FieldLabel htmlFor={`${id}-cancel-notify`}>
                Email the creator that their balance was restored and ask them to verify payout
                details.
              </FieldLabel>
            </Field>
            {error ? <FieldError role="alert">{error}</FieldError> : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep batch</AlertDialogCancel>
            <AlertDialogAction asChild>
              <PendingButton
                variant="destructive"
                pending={pending}
                pendingLabel="Cancelling"
                disabled={payout.status === "uncertain" && !cancelConfirmNoTransfer}
                onClick={(event) => {
                  event.preventDefault();
                  handleCancel();
                }}
              >
                Cancel payout
              </PendingButton>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
