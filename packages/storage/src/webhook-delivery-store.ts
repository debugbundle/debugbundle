import { randomUUID } from "node:crypto";
import { createWebhookManagementStore } from "./webhook-management-store.js";
import { findLifecycleDeliveryReplay, reserveWebhookDelivery } from "./webhook-delivery-admission.js";
import { resolveSigningSecretEncryptionKey, unsealSigningSecret } from "./signing-secret-crypto.js";
import { runInTransaction } from "./transaction.js";

import type {
  CreateWebhookDeliveryIntentInput,
  DeliverWebhookJob,
  MarkWebhookDeliveryAttemptInput,
  MarkWebhookDeliveryAttemptResult,
  MatchingWebhook,
  MatchingWebhookInput,
  Queryable,
  WebhookDeliveryStatus,
  WebhookDeliveryIntent,
  WebhookDeliveryStore,
  WebhookEventType
} from "./types.js";

const WEBHOOK_DELIVERY_RETRY_DELAYS_SECONDS = [1, 5, 30, 120, 600] as const;
const WEBHOOK_CONSECUTIVE_FAILURE_DISABLE_THRESHOLD = 50;

const SEVERITY_RANK: Record<"low" | "medium" | "high" | "critical", number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};

async function insertLifecycleDelivery(
  db: Queryable,
  input: CreateWebhookDeliveryIntentInput,
  deliveryId: string,
  webhookId: string | null,
  admittedAt: string | null
): Promise<void> {
  const persistedDeliverySecret =
    webhookId !== null && resolveSigningSecretEncryptionKey() !== null ? "" : input.signing_secret;
  await db.query(
    `INSERT INTO webhook_deliveries (
      id,webhook_id,project_id,incident_id,event_type,target_url,signing_secret,
      status,attempt_count,occurred_at,payload,created_at,updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',0,$8::timestamptz,$9::jsonb,
      COALESCE($10::timestamptz,now()),COALESCE($10::timestamptz,now()))`,
    [
      deliveryId,
      webhookId,
      input.project_id,
      input.incident_id,
      input.event_type,
      input.target_url,
      persistedDeliverySecret,
      input.occurred_at,
      JSON.stringify(input.payload),
      admittedAt
    ]
  );
}

export function createPostgresWebhookDeliveryStore(
  db: Queryable,
  { enforceMonthlyAllowance = false }: { enforceMonthlyAllowance?: boolean } = {}
): WebhookDeliveryStore {
  return {
    ...createWebhookManagementStore(db, enforceMonthlyAllowance),
    enforcesMonthlyAllowance: enforceMonthlyAllowance,
    async listMatchingWebhooks(input: MatchingWebhookInput): Promise<MatchingWebhook[]> {
      const result = await db.query<{
        webhook_id: string;
        target_url: string;
        signing_secret: string;
        signing_secret_ciphertext?: string | null;
        filters: Record<string, unknown>;
        has_service_filter?: boolean;
      }>(
        `
          SELECT
            id AS webhook_id,
            url AS target_url,
            secret_hash AS signing_secret,
            signing_secret_ciphertext,
            CASE WHEN jsonb_typeof(filters->'service')='array' AND jsonb_array_length(filters->'service')>0
              THEN jsonb_set(filters,'{service}',to_jsonb(debugbundle_rule_service_names(COALESCE(filter_project_id,project_id),$1,filters->'service')))
              ELSE filters END AS filters,
            (jsonb_typeof(filters->'service')='array' AND jsonb_array_length(filters->'service')>0) AS has_service_filter
          FROM agent_webhooks
          WHERE project_id=ANY(debugbundle_project_origins(debugbundle_canonical_project($1::uuid)))
            AND $1::uuid=ANY(COALESCE(scope_origin_ids,ARRAY[project_id]))
            AND is_enabled = true
            AND ($2 = ANY(events))
        `,
        [input.project_id, input.event_type]
      );

      const eventSeverityRank = SEVERITY_RANK[input.severity];

      return result.rows
        .filter((row) => {
        const filters = row.filters;
        const environmentFilter = filters["environment"];
        if (Array.isArray(environmentFilter) && environmentFilter.length > 0) {
          const values = environmentFilter.filter(
            (value): value is string => typeof value === "string"
          );
          if (values.length > 0 && !values.includes(input.environment)) {
            return false;
          }
        }

        const serviceFilter = filters["service"];
        if (row.has_service_filter && (!Array.isArray(serviceFilter) || serviceFilter.length === 0))
          return false;
        if (Array.isArray(serviceFilter) && serviceFilter.length > 0) {
          const values = serviceFilter.filter(
            (value): value is string => typeof value === "string"
          );
          if (values.length > 0 && !values.includes(input.service_name)) {
            return false;
          }
        }

        const severityMin = filters["severity_min"];
        if (typeof severityMin === "string" && severityMin in SEVERITY_RANK) {
          if (eventSeverityRank < SEVERITY_RANK[severityMin as keyof typeof SEVERITY_RANK]) {
            return false;
          }
        }

        const bundleTypeFilter = filters["bundle_type"];
        if (
          Array.isArray(bundleTypeFilter) &&
          bundleTypeFilter.length > 0 &&
          input.bundle_type !== undefined
        ) {
          const values = bundleTypeFilter.filter(
            (value): value is string => typeof value === "string"
          );
          if (values.length > 0 && !values.includes(input.bundle_type)) {
            return false;
          }
        }

        const verificationFilter = filters["verification"];
        if (typeof verificationFilter === "boolean" && input.is_verification !== undefined) {
          if (verificationFilter !== input.is_verification) {
            return false;
          }
        }

        return true;
      })
        .map(({ signing_secret_ciphertext, ...row }) => ({
          ...row,
          signing_secret:
            unsealSigningSecret({
              signing_secret_ciphertext: signing_secret_ciphertext ?? null,
              signing_secret: row.signing_secret
            }) ?? row.signing_secret
        }));
    },

    async createDeliveryIntent(input) {
      const deliveryId = randomUUID();
      const webhookId = input.webhook_id === `fallback-${input.project_id}` ? null : input.webhook_id;
      if (!enforceMonthlyAllowance) {
        await insertLifecycleDelivery(db, input, deliveryId, webhookId, null);
        return { delivery_id: deliveryId };
      }
      return runInTransaction(db, async (tx) => {
        const account = await tx.query<{ id: string }>(
          `SELECT id FROM organizations
            WHERE id=(SELECT organization_id FROM projects WHERE id=$1)
            FOR NO KEY UPDATE`,
          [input.project_id]
        );
        const organizationId = account.rows[0]?.id;
        if (organizationId === undefined) throw new Error("webhook_admission_billing_unavailable");
        const scopedProject = await tx.query<{ id: string }>(
          "SELECT id FROM projects WHERE id=$1 AND organization_id=$2 FOR KEY SHARE",
          [input.project_id, organizationId]
        );
        if (scopedProject.rows[0] === undefined) throw new Error("webhook_admission_project_missing");
        const { operationKey, previousDeliveryId } = await findLifecycleDeliveryReplay(
          tx,
          organizationId,
          input,
          webhookId
        );
        if (previousDeliveryId !== undefined) {
          return { delivery_id: previousDeliveryId, created: false };
        }
        const reservation = await reserveWebhookDelivery(tx, {
          organizationId,
          deliveryId,
          operationKey
        });
        await insertLifecycleDelivery(tx, input, deliveryId, webhookId, reservation.admittedAt);
        return {
          delivery_id: deliveryId,
          created: true,
          monthly_allowance: reservation.allowance
        };
      });
    },

    async getDeliveryIntent(deliveryId: string): Promise<WebhookDeliveryIntent | null> {
      const result = await db.query<{
        delivery_id: string;
        webhook_id: string | null;
        project_id: string;
        incident_id: string | null;
        event_type: WebhookEventType;
        status: WebhookDeliveryStatus;
        attempt_count: number;
        occurred_at: string;
        target_url: string;
        next_attempt_at: string | null;
        last_response_code: number | null;
        last_attempted_at: string | null;
        last_error: string | null;
        payload: Record<string, unknown>;
        signing_secret: string;
        webhook_signing_secret?: string | null;
        webhook_signing_secret_ciphertext?: string | null;
      }>(
        `
          SELECT
            wd.id AS delivery_id,
            wd.webhook_id,
            wd.project_id,
            wd.incident_id,
            wd.event_type,
            wd.status,
            wd.attempt_count,
            wd.occurred_at::text AS occurred_at,
            wd.target_url,
            wd.next_attempt_at::text AS next_attempt_at,
            wd.last_response_code,
            wd.last_attempted_at::text AS last_attempted_at,
            wd.last_error,
            wd.payload,
            wd.signing_secret,
            aw.secret_hash AS webhook_signing_secret,
            aw.signing_secret_ciphertext AS webhook_signing_secret_ciphertext
          FROM webhook_deliveries wd
          LEFT JOIN agent_webhooks aw ON aw.id = wd.webhook_id
          WHERE wd.id = $1
          LIMIT 1
        `,
        [deliveryId]
      );

      const row = result.rows[0];
      if (row === undefined) {
        return null;
      }
      const { webhook_signing_secret, webhook_signing_secret_ciphertext, ...intent } = row;
      const resolvedSecret =
        unsealSigningSecret({
          signing_secret_ciphertext: webhook_signing_secret_ciphertext ?? null,
          signing_secret:
            intent.signing_secret.length > 0
              ? intent.signing_secret
              : (webhook_signing_secret ?? null)
        }) ?? intent.signing_secret;
      return {
        ...intent,
        signing_secret: resolvedSecret
      };
    },

    async claimDueDeliveries(limit: number): Promise<DeliverWebhookJob[]> {
      const result = await db.query<{ delivery_id: string; attempt: number }>(
        `
          WITH due AS (
            SELECT id, attempt_count
            FROM webhook_deliveries
            WHERE
              (status = 'pending' AND attempt_count = 0)
              OR (status = 'retrying' AND next_attempt_at IS NOT NULL AND next_attempt_at <= now())
            ORDER BY created_at ASC
            LIMIT $1
            FOR UPDATE SKIP LOCKED
          )
          UPDATE webhook_deliveries wd
          SET
            status = 'retrying',
            next_attempt_at = now() + interval '30 seconds',
            updated_at = now()
          FROM due
          WHERE wd.id = due.id
          RETURNING wd.id AS delivery_id, due.attempt_count + 1 AS attempt
        `,
        [limit]
      );

      return result.rows;
    },

    async listDeliveriesForWebhook(
      webhookId: string,
      limit: number
    ): Promise<
      Array<{
        delivery_id: string;
        event_type: WebhookEventType;
        status: WebhookDeliveryStatus;
        attempt_count: number;
        next_attempt_at: string | null;
        last_response_code: number | null;
        last_attempted_at: string | null;
        last_error: string | null;
      }>
    > {
      const result = await db.query<{
        delivery_id: string;
        event_type: WebhookEventType;
        status: WebhookDeliveryStatus;
        attempt_count: number;
        next_attempt_at: string | null;
        last_response_code: number | null;
        last_attempted_at: string | null;
        last_error: string | null;
      }>(
        `
          SELECT
            id AS delivery_id,
            event_type,
            status,
            attempt_count,
            next_attempt_at::text AS next_attempt_at,
            last_response_code,
            last_attempted_at::text AS last_attempted_at,
            last_error
          FROM webhook_deliveries
          WHERE webhook_id = $1
          ORDER BY created_at DESC
          LIMIT $2
        `,
        [webhookId, limit]
      );

      return result.rows;
    },

    async listDeliveriesForWebhookInOrganization(input: {
      webhookId: string;
      organizationId: string;
      limit: number;
    }): Promise<{
      deliveries: Array<{
        delivery_id: string;
        event_type: WebhookEventType;
        status: WebhookDeliveryStatus;
        attempt_count: number;
        next_attempt_at: string | null;
        last_response_code: number | null;
        last_attempted_at: string | null;
        last_error: string | null;
      }>;
    } | null> {
      const scopedWebhook = await db.query<{ webhook_id: string }>(
        `
          SELECT aw.id AS webhook_id
          FROM agent_webhooks aw
          JOIN projects p ON p.id = debugbundle_canonical_project(aw.project_id)
          WHERE aw.id = $1
            AND p.organization_id = $2
          LIMIT 1
        `,
        [input.webhookId, input.organizationId]
      );

      if (scopedWebhook.rows[0] === undefined) {
        return null;
      }

      const deliveriesResult = await db.query<{
        delivery_id: string;
        event_type: WebhookEventType;
        status: WebhookDeliveryStatus;
        attempt_count: number;
        next_attempt_at: string | null;
        last_response_code: number | null;
        last_attempted_at: string | null;
        last_error: string | null;
      }>(
        `
          SELECT
            id AS delivery_id,
            event_type,
            status,
            attempt_count,
            next_attempt_at::text AS next_attempt_at,
            last_response_code,
            last_attempted_at::text AS last_attempted_at,
            last_error
          FROM webhook_deliveries
          WHERE webhook_id = $1
          ORDER BY created_at DESC
          LIMIT $2
        `,
        [input.webhookId, input.limit]
      );

      return { deliveries: deliveriesResult.rows };
    },

    async markDeliveryAttempt(
      input: MarkWebhookDeliveryAttemptInput
    ): Promise<MarkWebhookDeliveryAttemptResult> {
      if (input.delivered) {
        await db.query(
          `
            UPDATE webhook_deliveries
            SET status = 'delivered',
                attempt_count = $2,
                next_attempt_at = NULL,
                last_error = NULL,
                last_response_code = $3,
                last_attempted_at = now(),
                updated_at = now()
            WHERE id = $1
          `,
          [input.delivery_id, input.attempt, input.response_code]
        );

        return {
          status: "delivered",
          next_attempt: null
        };
      }

      const retryDelay = WEBHOOK_DELIVERY_RETRY_DELAYS_SECONDS[input.attempt - 1];
      if (retryDelay !== undefined) {
        await db.query(
          `
            UPDATE webhook_deliveries
            SET status = 'retrying',
                attempt_count = $2,
                next_attempt_at = now() + ($3::text || ' seconds')::interval,
                last_error = $4,
                last_response_code = $5,
                last_attempted_at = now(),
                updated_at = now()
            WHERE id = $1
          `,
          [input.delivery_id, input.attempt, retryDelay, input.error_message, input.response_code]
        );

        return {
          status: "retrying",
          next_attempt: input.attempt + 1
        };
      }

      const failedResult = await db.query<{ webhook_id: string | null }>(
        `
          UPDATE webhook_deliveries
          SET status = 'failed',
              attempt_count = $2,
              next_attempt_at = NULL,
              last_error = $3,
              last_response_code = $4,
              last_attempted_at = now(),
              updated_at = now()
          WHERE id = $1
          RETURNING webhook_id
        `,
        [input.delivery_id, input.attempt, input.error_message, input.response_code]
      );

      const webhookId = failedResult.rows[0]?.webhook_id;
      if (webhookId != null) {
        const statuses = await db.query<{ status: WebhookDeliveryStatus }>(
          `
            SELECT status
            FROM webhook_deliveries
            WHERE webhook_id = $1
              AND last_attempted_at IS NOT NULL
            ORDER BY last_attempted_at DESC, updated_at DESC
            LIMIT $2
          `,
          [webhookId, WEBHOOK_CONSECUTIVE_FAILURE_DISABLE_THRESHOLD]
        );

        let failureStreak = 0;
        for (const row of statuses.rows) {
          if (row.status !== "failed") {
            break;
          }
          failureStreak += 1;
        }

        if (failureStreak >= WEBHOOK_CONSECUTIVE_FAILURE_DISABLE_THRESHOLD) {
          await db.query(
            `
              WITH management_scope AS MATERIALIZED (SELECT debugbundle_begin_project_rule_write((SELECT debugbundle_canonical_project(project_id) FROM agent_webhooks WHERE id=$1)))
              UPDATE agent_webhooks
              SET is_enabled = false,
                  updated_at = now()
              FROM management_scope WHERE id = $1
                AND is_enabled = true
            `,
            [webhookId]
          );

          await db.query(
            `
              UPDATE webhook_deliveries
              SET status = 'disabled',
                  next_attempt_at = NULL,
                  updated_at = now()
              WHERE webhook_id = $1
                AND status IN ('pending', 'retrying')
            `,
            [webhookId]
          );

          return {
            status: "failed",
            next_attempt: null,
            webhook_disabled: true,
            webhook_id: webhookId
          };
        }
      }

      return {
        status: "failed",
        next_attempt: null
      };
    }
  };
}
