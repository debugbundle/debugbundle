import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, it } from "vitest";

import {
  createPostgresOidcProviderAdapterFactory,
  createPostgresOpenAiOAuthStore,
  hashOpenAiOidcProviderLookup
} from "../../packages/storage/src/index.js";
import {
  bootstrapStorageAndCreateBucket,
  createIntegrationPool,
  createQueryable,
  createS3AdminClient,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.ts";

const OPENAI_CLIENT_ID = "https://chatgpt.com/oauth/client.json";
const OPENAI_RESOURCE = "https://mcp.debugbundle.com";

runIntegration("OpenAI OAuth grant revocation integration", () => {
  const pool = createIntegrationPool();
  const s3Admin = createS3AdminClient();

  beforeAll(async (): Promise<void> => {
    await bootstrapStorageAndCreateBucket(pool, s3Admin);
  });

  afterAll(async (): Promise<void> => {
    await pool.end();
  });

  it("deletes indexed provider Grants and rejects retained legacy Grants after revocation", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: `OAuth revocation ${organizationId}`,
      organizationSlug: `oauth-revocation-${organizationId}`,
      projectName: "OAuth revocation",
      projectSlug: `oauth-revocation-${projectId}`
    });
    const encryptionKey = randomBytes(32).toString("base64url");
    const db = createQueryable(pool);
    const Adapter = createPostgresOidcProviderAdapterFactory(db, encryptionKey);
    const store = createPostgresOpenAiOAuthStore(db, encryptionKey);
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    const createBoundGrant = async (providerGrantId: string): Promise<string> => {
      await new Adapter("Grant").upsert(
        providerGrantId,
        {
          jti: providerGrantId,
          kind: "Grant",
          accountId: ownerUserId,
          clientId: OPENAI_CLIENT_ID
        },
        3_600
      );
      return store.createGrant({
        providerGrantId,
        userId: ownerUserId,
        organizationId,
        clientId: OPENAI_CLIENT_ID,
        resource: OPENAI_RESOURCE,
        scopes: ["openid", "email", "debugbundle:projects:read"],
        consentedAt: new Date().toISOString(),
        expiresAt
      });
    };

    const indexedProviderGrantId = randomUUID();
    const indexedGrantId = await createBoundGrant(indexedProviderGrantId);
    await expect(new Adapter("Grant").find(indexedProviderGrantId)).resolves.toMatchObject({
      accountId: ownerUserId
    });
    await store.revokeGrant(indexedGrantId, "user_revoked");
    const indexedRows = await pool.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM oauth_provider_artifacts
        WHERE model = 'Grant' AND provider_id_hash = $1
      `,
      [hashOpenAiOidcProviderLookup(encryptionKey, "id", indexedProviderGrantId)]
    );
    expect(indexedRows.rows[0]?.count).toBe("0");

    const legacyProviderGrantId = randomUUID();
    const legacyGrantId = await createBoundGrant(legacyProviderGrantId);
    const legacyProviderIdHash = hashOpenAiOidcProviderLookup(
      encryptionKey,
      "id",
      legacyProviderGrantId
    );
    await pool.query(
      `
        UPDATE oauth_provider_artifacts
        SET grant_id_hash = NULL
        WHERE model = 'Grant' AND provider_id_hash = $1
      `,
      [legacyProviderIdHash]
    );
    await store.revokeGrant(legacyGrantId, "user_revoked");
    const legacyRows = await pool.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM oauth_provider_artifacts
        WHERE model = 'Grant' AND provider_id_hash = $1
      `,
      [legacyProviderIdHash]
    );
    expect(legacyRows.rows[0]?.count).toBe("1");
    await expect(new Adapter("Grant").find(legacyProviderGrantId)).resolves.toBeUndefined();

    await pool.query("DELETE FROM oauth_provider_artifacts WHERE provider_id_hash = $1", [
      legacyProviderIdHash
    ]);
    await pool.query("DELETE FROM organizations WHERE id = $1", [organizationId]);
  });

  it("atomically extends normalized and encrypted provider Grant expiry in Postgres on refresh rotation", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: `OAuth sliding ${organizationId}`,
      organizationSlug: `oauth-sliding-${organizationId}`,
      projectName: "OAuth sliding",
      projectSlug: `oauth-sliding-${projectId}`
    });
    const encryptionKey = randomBytes(32).toString("base64url");
    const db = createQueryable(pool);
    const Adapter = createPostgresOidcProviderAdapterFactory(db, encryptionKey);
    const store = createPostgresOpenAiOAuthStore(db, encryptionKey);

    const providerGrantId = randomUUID();
    const initialTtlSeconds = 3_600;
    const initialExp = Math.floor(Date.now() / 1_000) + initialTtlSeconds;
    await new Adapter("Grant").upsert(
      providerGrantId,
      {
        jti: providerGrantId,
        kind: "Grant",
        accountId: ownerUserId,
        clientId: OPENAI_CLIENT_ID,
        exp: initialExp
      },
      initialTtlSeconds
    );
    const grantId = await store.createGrant({
      providerGrantId,
      userId: ownerUserId,
      organizationId,
      clientId: OPENAI_CLIENT_ID,
      resource: OPENAI_RESOURCE,
      scopes: ["openid", "email", "debugbundle:projects:read"],
      consentedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + initialTtlSeconds * 1_000).toISOString()
    });

    const refreshAdapter = new Adapter("RefreshToken");
    const initialToken = `rt-initial-${randomUUID()}`;
    await refreshAdapter.upsert(
      initialToken,
      {
        jti: initialToken,
        kind: "RefreshToken",
        grantId: providerGrantId,
        accountId: ownerUserId,
        clientId: OPENAI_CLIENT_ID,
        resource: OPENAI_RESOURCE,
        scope: "openid email debugbundle:projects:read",
        rotations: 0
      },
      initialTtlSeconds
    );
    await refreshAdapter.consume(initialToken);

    const ninetyDaysSeconds = 90 * 24 * 60 * 60;
    const rotatedToken = `rt-rotated-${randomUUID()}`;
    await refreshAdapter.upsert(
      rotatedToken,
      {
        jti: rotatedToken,
        kind: "RefreshToken",
        grantId: providerGrantId,
        accountId: ownerUserId,
        clientId: OPENAI_CLIENT_ID,
        resource: OPENAI_RESOURCE,
        scope: "openid email debugbundle:projects:read",
        rotations: 1
      },
      ninetyDaysSeconds
    );

    const updatedGrantRow = await pool.query<{ expires_at: Date }>(
      "SELECT expires_at FROM oauth_authorization_grants WHERE id = $1",
      [grantId]
    );
    expect(updatedGrantRow.rows[0]!.expires_at.getTime()).toBeGreaterThan(
      Date.now() + 85 * 24 * 60 * 60 * 1_000
    );
    const updatedProviderGrant = await new Adapter("Grant").find(providerGrantId);
    expect(Number(updatedProviderGrant?.["exp"])).toBeGreaterThan(
      Math.floor(Date.now() / 1_000) + 85 * 24 * 60 * 60
    );

    await store.revokeGrant(grantId, "user_revoked");
    await pool.query("DELETE FROM organizations WHERE id = $1", [organizationId]);
  });
});
