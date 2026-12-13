import type { EmailTransport } from "../../../packages/email/src/email-types.js";
import type {
  OperationalEmailDeliveryStore,
  Queryable,
  SlackDestinationStore
} from "../../../packages/storage/src/index.js";
import type { NotificationPreferencesStore } from "../../../packages/storage/src/notification-preferences-store.js";
import {
  deliverSecurityAlerts,
  enqueueDueSecurityAlerts
} from "../../../packages/storage/src/security-delivery.js";
import { processSecurityWindow } from "../../../packages/storage/src/security-worker.js";

export interface SecurityDeliveryStepDependencies {
  db: Queryable;
  preferences: Pick<NotificationPreferencesStore, "decide">;
  emailTransport: EmailTransport | null;
  appBaseUrl: string | null;
  emailAssetBaseUrl: string | null;
  slackDestinationStore: Pick<SlackDestinationStore, "getSlackDestinationSecretForDelivery">;
  integrationSecretEncryptionKey: string | undefined;
  operationalEmailDeliveryStore: Pick<
    OperationalEmailDeliveryStore,
    "queueProjectOperationalEmailDelivery"
  >;
  httpTimeoutMs: number;
}

export async function runSecurityDeliverySteps(
  runStep: (
    name: string,
    work: () => Promise<{ processed: boolean; reason?: string }>
  ) => Promise<void>,
  deps: SecurityDeliveryStepDependencies
): Promise<void> {
  await runStep("security-observations", () => processSecurityWindow(deps.db));
  await runStep("security-alerts-enqueue", () =>
    enqueueDueSecurityAlerts({ db: deps.db, preferences: deps.preferences })
  );
  await runStep("security-alerts-deliver", () =>
    deliverSecurityAlerts({
      db: deps.db,
      preferences: deps.preferences,
      transport: deps.emailTransport,
      baseUrl: deps.appBaseUrl,
      emailAssetBaseUrl: deps.emailAssetBaseUrl,
      slackDestinationStore: deps.slackDestinationStore,
      ...(deps.integrationSecretEncryptionKey === undefined
        ? {}
        : { integrationSecretEncryptionKey: deps.integrationSecretEncryptionKey }),
      operationalEmailDeliveryStore: deps.operationalEmailDeliveryStore,
      httpTimeoutMs: deps.httpTimeoutMs
    })
  );
}
