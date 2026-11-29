import { randomUUID } from "node:crypto";

import { afterAll, beforeAll } from "vitest";

import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import { createIntegrationPool, createQueryable, seedOwnedProject } from "./integration-setup.ts";

export function setupAlertDeliveryIntegration() {
  const pool = createIntegrationPool();

  beforeAll(async (): Promise<void> => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
    const db = createQueryable(pool);
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });

  afterAll(async (): Promise<void> => {
    await pool.end();
  });

  async function seedAlertContext(input: {
    channel: "email" | "slack" | "discord" | "webhook";
    suffix: string;
  }): Promise<{
    alertId: string;
    incidentId: string;
    projectId: string;
    organizationId: string;
    ownerUserId: string;
    notificationKey: string;
  }> {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const incidentId = randomUUID();
    const alertId = randomUUID();
    const notificationKey = `availability_check:${input.suffix}`;
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: `Alert delivery ${input.suffix}`,
      organizationSlug: `alert-delivery-${input.suffix}`,
      projectName: "Production app",
      projectSlug: `production-app-${input.suffix}`,
      organizationPlan: "team"
    });

    await pool.query(
      `
        INSERT INTO incidents (
          id,
          project_id,
          environment,
          fingerprint,
          fingerprint_version,
          title,
          severity,
          status,
          first_seen_at,
          last_seen_at,
          occurrence_count
        )
        VALUES ($1, $2, 'production', $3, 'v1', 'Availability check failed', 'high', 'regressed', now(), now(), 4)
      `,
      [incidentId, projectId, notificationKey]
    );
    await pool.query(
      `
        INSERT INTO alert_rules (
          id,
          project_id,
          created_by_user_id,
          channel,
          condition_type,
          severity_min,
          severity_lifecycle_scope,
          cooldown_seconds,
          config,
          is_enabled
        )
        VALUES ($1, $2, $3, $4, 'severity_threshold', 'high', 'both', 0, $5::jsonb, true)
      `,
      [
        alertId,
        projectId,
        ownerUserId,
        input.channel,
        JSON.stringify(
          input.channel === "email"
            ? { to: "alerts@example.com" }
            : input.channel === "webhook"
              ? { target_url: "https://example.com" }
              : { webhook_url: "https://example.com" }
        )
      ]
    );

    return { alertId, incidentId, projectId, organizationId, ownerUserId, notificationKey };
  }

  return { pool, seedAlertContext };
}
