import type { BillingStore } from "./billing-store.js";
import {
  queueAllowanceLimitReachedNotification,
  queueAllowanceThresholdNotifications
} from "./operational-email-notifications.js";
import type { OperationalEmailDeliveryStore } from "./types.js";
import {
  WebhookMonthlyAllowanceError,
  type WebhookMonthlyAllowance
} from "./webhook-delivery-admission.js";
import type {
  CreateWebhookDeliveryIntentInput,
  MatchingWebhook,
  WebhookDeliveryStore
} from "./webhook-types.js";

export async function createLifecycleWebhookIntents(input: {
  projectId: string;
  targets: MatchingWebhook[];
  store: Pick<WebhookDeliveryStore, "createDeliveryIntent" | "enforcesMonthlyAllowance">;
  billingStore?: Pick<BillingStore, "getBillingSummaryForProject"> | undefined;
  emailStore?:
    | Pick<OperationalEmailDeliveryStore, "queueProjectOperationalEmailDelivery">
    | undefined;
  buildDelivery: (target: MatchingWebhook) => CreateWebhookDeliveryIntentInput;
  onCreated: (deliveryId: string) => Promise<void>;
}): Promise<void> {
  if (input.targets.length === 0) return;
  let legacyAllowance: WebhookMonthlyAllowance | undefined;
  if (!input.store.enforcesMonthlyAllowance) {
    const summary = await input.billingStore?.getBillingSummaryForProject({
      project_id: input.projectId,
      now: new Date().toISOString()
    });
    const allowance = summary?.allowances.monthly_webhook_deliveries;
    if (summary != null && allowance !== undefined) {
      legacyAllowance = { ...summary.usage_window, ...allowance };
    }
  }

  const meter = "monthly_webhook_deliveries";
  async function notifyExhaustion(allowance: WebhookMonthlyAllowance): Promise<void> {
    if (input.emailStore === undefined) return;
    await queueAllowanceLimitReachedNotification({
      store: input.emailStore,
      project_id: input.projectId,
      meter,
      used: allowance.used,
      limit: allowance.limit,
      usage_window_starts_at: allowance.starts_at,
      usage_window_ends_at: allowance.ends_at
    });
  }

  for (const target of input.targets) {
    if (legacyAllowance !== undefined && legacyAllowance.used >= legacyAllowance.limit) {
      await notifyExhaustion(legacyAllowance);
      break;
    }

    let delivery;
    try {
      delivery = await input.store.createDeliveryIntent(input.buildDelivery(target));
    } catch (error) {
      if (!(error instanceof WebhookMonthlyAllowanceError)) throw error;
      await notifyExhaustion(error.allowance);
      break;
    }
    if (delivery.created === false) continue;

    await input.onCreated(delivery.delivery_id);
    const allowance = delivery.monthly_allowance ?? legacyAllowance;
    if (allowance !== undefined && input.emailStore !== undefined) {
      await queueAllowanceThresholdNotifications({
        store: input.emailStore,
        project_id: input.projectId,
        meter,
        previous_used: allowance.used,
        next_used: allowance.used + 1,
        limit: allowance.limit,
        usage_window_starts_at: allowance.starts_at,
        usage_window_ends_at: allowance.ends_at
      });
    }
    if (legacyAllowance !== undefined) legacyAllowance.used += 1;
  }
}
