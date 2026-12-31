import { renderCreatorPayoutEmail } from "../../email/src/payout-emails.js";
import {
  ReportEmailTransportError,
  type ReportEmailTransport
} from "../../email/src/ses-transport.js";
import type { PayoutEmailStore } from "../../storage/src/payout-email-store.js";

/** Deliver one queued payout notification with a committed send fence.
 * Explicit provider rejections retry up to five attempts; uncertain outcomes never resend. */
export async function deliverPayoutEmail(input: {
  store: PayoutEmailStore;
  transport: ReportEmailTransport;
  appBaseUrl: string;
  brandMarkUrl?: string;
}): Promise<{
  processed: boolean;
  attention?: { delivery_id: string; state: "rejected" | "uncertain" };
}> {
  const claim = await input.store.claim();
  if (!claim) return { processed: false };
  let message: ReturnType<typeof renderCreatorPayoutEmail>;
  try {
    message = renderCreatorPayoutEmail(claim.payload, {
      appBaseUrl: input.appBaseUrl,
      ...(input.brandMarkUrl ? { brandMarkUrl: input.brandMarkUrl } : {})
    });
  } catch {
    const recipient = await input.store.start(claim);
    if (recipient) await input.store.finish(claim, { state: "rejected" });
    return { processed: true };
  }
  const recipient = await input.store.start(claim);
  if (!recipient) return { processed: true };
  let result: { provider_message_id: string | null };
  try {
    result = await input.transport.send({ to: [recipient], ...message });
  } catch (error) {
    const state =
      error instanceof ReportEmailTransportError && error.state === "rejected"
        ? "rejected"
        : "uncertain";
    await input.store.finish(claim, { state });
    return { processed: true, attention: { delivery_id: claim.id, state } };
  }
  await input.store.finish(claim, {
    state: "sent",
    provider_message_id: result.provider_message_id
  });
  return { processed: true };
}
