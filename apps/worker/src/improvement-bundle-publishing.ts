import { createLifecycleWebhookIntents } from "../../../packages/storage/src/lifecycle-webhook-intents.js";
import type {
  BillingStore,
  OperationalEmailDeliveryStore
} from "../../../packages/storage/src/index.js";
import {
  recordProjectMetricDeltas,
  type WorkerAccountAnalyticsDependencies
} from "./account-analytics.js";
import { type ImprovementWebhookStore } from "./improvement-bundle-shared.js";

export async function publishImprovementBundleCreated(
  input: WorkerAccountAnalyticsDependencies & {
    webhookDeliveryStore?: ImprovementWebhookStore;
    billingStore?: Pick<BillingStore, "getBillingSummaryForProject">;
    operationalEmailDeliveryStore?: Pick<
      OperationalEmailDeliveryStore,
      "queueProjectOperationalEmailDelivery"
    >;
    fallbackTargetUrl?: string | null;
    fallbackSigningSecret?: string | null;
    project_id: string;
    opportunity_id: string;
    operation_source_id?: string;
    occurred_at: string;
    service_name: string;
    environment: string;
    severity: "low" | "medium" | "high" | "critical";
    title: string;
    bundle_link: string | null;
    project_link: string | null;
  }
): Promise<void> {
  if (input.webhookDeliveryStore === undefined) {
    return;
  }

  const matching = await input.webhookDeliveryStore.listMatchingWebhooks({
    project_id: input.project_id,
    event_type: "improvement_bundle.created",
    environment: input.environment,
    service_name: input.service_name,
    severity: input.severity,
    bundle_type: "improvement",
    is_verification: false
  });

  const fallback =
    input.fallbackTargetUrl !== null &&
    input.fallbackTargetUrl !== undefined &&
    input.fallbackSigningSecret !== null &&
    input.fallbackSigningSecret !== undefined
      ? [
          {
            webhook_id: `fallback-${input.project_id}`,
            target_url: input.fallbackTargetUrl,
            signing_secret: input.fallbackSigningSecret
          }
        ]
      : [];

  const targets = matching.length > 0 ? matching : fallback;
  await createLifecycleWebhookIntents({
    projectId: input.project_id,
    targets,
    store: input.webhookDeliveryStore,
    billingStore: input.billingStore,
    emailStore: input.operationalEmailDeliveryStore,
    buildDelivery: (target) => ({
      webhook_id: target.webhook_id,
      project_id: input.project_id,
      incident_id: null,
      event_type: "improvement_bundle.created",
      occurred_at: input.occurred_at,
      target_url: target.target_url,
      signing_secret: target.signing_secret,
      ...(input.operation_source_id === undefined
        ? {}
        : { operation_source_id: input.operation_source_id }),
      payload: {
        event: "improvement_bundle.created",
        event_type: "improvement_bundle.created",
        incident_id: null,
        improvement_id: input.opportunity_id,
        project_id: input.project_id,
        occurred_at: input.occurred_at,
        service: input.service_name,
        environment: input.environment,
        severity: input.severity,
        bundle_type: "improvement",
        verification: false,
        summary: input.title,
        links: {
          bundle: input.bundle_link,
          project: input.project_link
        },
        regression_after_deploy: false,
        deploy_version: null,
        deploy_commit_sha: null,
        deploy_branch: null,
        deploy_deployed_at: null,
        minutes_since_deploy: null
      }
    }),
    async onCreated(deliveryId) {
      await recordProjectMetricDeltas(input, {
          projectId: input.project_id,
          occurredAt: input.occurred_at,
          source: "webhook_delivery_created",
          dedupeKey: `webhook_delivery_created:${deliveryId}`,
          deltas: {
            webhook_deliveries_created: 1
          }
        });
    }
  });
}
