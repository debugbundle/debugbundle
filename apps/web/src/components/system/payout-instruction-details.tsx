import { useState } from "react";
import { offerApi, offerErrorMessage } from "../../lib/offer-api.js";
import { usePendingAction } from "../../lib/use-pending-action.js";
import { PendingButton } from "./pending-button.js";
import { ReadOnlyCopyInput } from "./read-only-copy-input.js";
import { Notice } from "../ui/notice.js";
type Instructions = import("zod").z.output<
  (typeof import("../../../../../packages/referral-client/src/payout-operations.js"))["PAYOUT_OPERATIONS"]["payout_instructions"]["response"]
>;
const read = (batchId: string): Promise<Instructions> =>
  offerApi.execute("payout_instructions", { batch_id: batchId });

const METHOD_DISPLAY: Record<string, string> = {
  iban: "IBAN",
  wise: "WISE",
  revolut: "REVOLUT",
  paypal: "PAYPAL",
  us_ach: "US ACH"
};

/** Full destinations are fetched only by explicit operator action; the parent
 * keys this component by batch so switching payments clears revealed details. */
export function PayoutInstructionDetails({ batchId }: { batchId: string }): JSX.Element {
  const [result, setResult] = useState<Instructions | null>(null),
    [error, setError] = useState<string | null>(null);
  const { pending, run } = usePendingAction();
  const reveal = (): void =>
    void run(async () => {
      setError(null);
      try {
        setResult(await read(batchId));
      } catch (reason) {
        setError(offerErrorMessage(reason));
      }
    });
  const details = result?.instructions?.details;
  const destinationLabel =
    details?.method === "iban"
      ? "IBAN"
      : details?.method === "paypal"
        ? "PayPal email"
        : details?.method === "us_ach"
          ? "Account number"
          : details?.method === "wise" && !details.destination.startsWith("@")
            ? "Wise email"
            : "Payment tag";

  return (
    <div className="flex flex-col gap-3">
      {!result ? (
        <div>
          <PendingButton
            type="button"
            variant="outline"
            pending={pending}
            pendingLabel="Loading instructions"
            onClick={reveal}
          >
            Show payment instructions
          </PendingButton>
        </div>
      ) : details ? (
        <>
          <p className="text-sm font-medium">
            Frozen payment preferences ·{" "}
            {METHOD_DISPLAY[details.method] ?? details.method.toUpperCase()} ·{" "}
            {details.currency.toUpperCase()} · {details.country}
          </p>
          <ReadOnlyCopyInput
            id={`payout-holder-${batchId}`}
            label="Account holder / recipient name"
            value={details.holder}
          />
          {details.routing_number ? (
            <ReadOnlyCopyInput
              id={`payout-routing-${batchId}`}
              label="Routing number (ABA)"
              value={details.routing_number}
            />
          ) : null}
          <ReadOnlyCopyInput
            id={`payout-destination-${batchId}`}
            label={destinationLabel}
            value={details.destination}
          />
          {details.bic ? (
            <ReadOnlyCopyInput
              id={`payout-bic-${batchId}`}
              label="BIC / SWIFT"
              value={details.bic}
            />
          ) : null}
          <p className="text-sm text-muted-foreground">
            The balance is in USD. Confirm the recipient, settlement currency, amount and any
            conversion before sending manually. Later preference edits do not change these
            instructions.
          </p>
        </>
      ) : (
        <Notice>Legacy payment: use the recipient details agreed outside the product.</Notice>
      )}
      {error ? <Notice tone="warning">{error}</Notice> : null}
    </div>
  );
}
