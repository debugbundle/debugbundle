import { createSesReportEmailTransport } from "../../../packages/email/src/ses-transport.js";
import {
  buildEmailBrandMarkUrl,
  formatProductFromEmail
} from "../../../packages/email/src/index.js";
import { deliverCreatorEmail } from "../../../packages/referrals/src/creator-email-delivery.js";
import { deliverPayoutEmail } from "../../../packages/referrals/src/payout-email-delivery.js";
import { createCreatorEmailStore } from "../../../packages/storage/src/creator-email-store.js";
import { createPayoutEmailStore } from "../../../packages/storage/src/payout-email-store.js";
import type { Queryable } from "../../../packages/storage/src/types.js";
import { resolveWorkerEmailAssetBaseUrl } from "./worker-env.js";
import type { RuntimeLogger } from "../../../packages/runtime-logger/src/index.js";

const DEFAULT_MAX_BATCH_PER_TICK = 20;

/** Reuse the SES transport with explicit acknowledgement and no SDK retry.
 * Drains payout notifications first (high priority) followed by programme
 * confirmations/digests in bounded batches so payout days never back up. */
export function createCreatorEmailProcessor(input: {
  db: Queryable;
  env: Record<string, string | undefined>;
  logger?: Pick<RuntimeLogger, "warn">;
  maxBatch?: number;
}): (() => Promise<{ processed: boolean }>) | null {
  const { env } = input;
  const from = env["SES_FROM_EMAIL"]?.trim(),
    region = env["SES_REGION"] ?? env["S3_REGION"],
    appBaseUrl = env["APP_BASE_URL"];
  if (!from || !region || !appBaseUrl) return null;
  const timeout = Number(env["WEEKLY_REPORT_EMAIL_TIMEOUT_MS"] ?? 10000);
  const transport = createSesReportEmailTransport({
    region,
    fromEmail: formatProductFromEmail(from),
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 10000,
    ...(env["AWS_ACCESS_KEY_ID"] ? { accessKeyId: env["AWS_ACCESS_KEY_ID"] } : {}),
    ...(env["AWS_SECRET_ACCESS_KEY"] ? { secretAccessKey: env["AWS_SECRET_ACCESS_KEY"] } : {}),
    ...(env["AWS_SESSION_TOKEN"] ? { sessionToken: env["AWS_SESSION_TOKEN"] } : {})
  });
  const store = createCreatorEmailStore(input.db);
  const payoutStore = createPayoutEmailStore(input.db);
  const brandMarkUrl = buildEmailBrandMarkUrl(resolveWorkerEmailAssetBaseUrl(env));
  const maxBatch = Math.max(1, Math.min(50, input.maxBatch ?? DEFAULT_MAX_BATCH_PER_TICK));
  const publicBaseUrl = env["REFERRAL_LANDING_URL"] ?? "https://debugbundle.com";

  return async () => {
    let schedulingFailed = false;
    try {
      await store.schedule();
    } catch {
      schedulingFailed = true;
    }

    let anyProcessed = false;
    let remaining = maxBatch;

    // 1. High-priority payout notifications (paid / cancelled) drain first.
    while (remaining > 0) {
      const payoutResult = await deliverPayoutEmail({
        store: payoutStore,
        transport,
        appBaseUrl,
        ...(brandMarkUrl ? { brandMarkUrl } : {})
      });
      if (payoutResult.attention) {
        input.logger?.warn(payoutResult.attention, "creator_payout_email_delivery_attention");
      }
      if (!payoutResult.processed) break;
      anyProcessed = true;
      remaining -= 1;
    }

    // 2. Creator programme confirmations, first-purchase celebrations and daily digests.
    while (remaining > 0) {
      const result = await deliverCreatorEmail({
        store,
        transport,
        appBaseUrl,
        publicBaseUrl,
        ...(brandMarkUrl ? { brandMarkUrl } : {})
      });
      if (result.attention) {
        input.logger?.warn(result.attention, "creator_email_delivery_attention");
      }
      if (!result.processed) break;
      anyProcessed = true;
      remaining -= 1;
    }

    if (schedulingFailed) throw new Error("creator_email_schedule_failed");
    return { processed: anyProcessed };
  };
}
