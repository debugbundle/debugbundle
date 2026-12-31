import { createHash, randomUUID } from "node:crypto";

import { afterAll, beforeAll, expect, it } from "vitest";

import {
  createPostgresCustomMcpOAuthStore,
  isCustomOAuthGrantActive
} from "../../packages/storage/src/index.js";
import {
  bootstrapStorageAndCreateBucket,
  createIntegrationPool,
  createQueryable,
  createS3AdminClient,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.ts";

runIntegration("Custom MCP OAuth store Postgres integration", () => {
  const pool = createIntegrationPool();
  const s3Admin = createS3AdminClient();

  beforeAll(async (): Promise<void> => {
    await bootstrapStorageAndCreateBucket(pool, s3Admin);
  });

  afterAll(async (): Promise<void> => {
    await pool.end();
  });

  it("handles DCR + manual client lifecycles, PKCE exchange, sliding refresh rotation, replay revocation, and cleanup", async () => {
    const organizationId = randomUUID();
    const projectId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: `Custom MCP ${organizationId}`,
      organizationSlug: `custom-mcp-${organizationId}`,
      projectName: "Custom MCP App",
      projectSlug: `custom-mcp-${projectId}`
    });
    const db = createQueryable(pool);
    const store = createPostgresCustomMcpOAuthStore(db);

    const { client: dcr } = await store.createDynamicClient({
      clientName: "Gemini Integration",
      redirectUris: ["https://gemini.google.com/mcp/callback"]
    });
    const verifier = "k".repeat(64);
    const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");

    const interaction = await store.createInteraction({
      clientId: dcr.clientId,
      redirectUri: "https://gemini.google.com/mcp/callback",
      scopes: ["debugbundle:projects:read", "debugbundle:reports:read"],
      codeChallenge: challenge,
      state: "st-1"
    });
    const approved = await store.consumeInteractionAndApprove({
      interactionId: interaction.interactionId,
      userId: ownerUserId,
      organizationId,
      scopes: ["debugbundle:projects:read", "debugbundle:reports:read"],
      projectIds: [projectId]
    });
    expect(approved).toBeDefined();

    const exchanged = await store.exchangeAuthorizationCode({
      code: approved!.code,
      clientId: dcr.clientId,
      redirectUri: "https://gemini.google.com/mcp/callback",
      codeVerifier: verifier
    });
    expect(exchanged).toBeDefined();

    // Code replay must fail
    await expect(
      store.exchangeAuthorizationCode({
        code: approved!.code,
        clientId: dcr.clientId,
        redirectUri: "https://gemini.google.com/mcp/callback",
        codeVerifier: verifier
      })
    ).resolves.toBeUndefined();

    const verified = await store.verifyAccessToken(exchanged!.accessToken);
    expect(verified).toMatchObject({
      clientId: dcr.clientId,
      userId: ownerUserId,
      organizationId,
      projectIds: [projectId]
    });

    // Project-scoped grant must fail requireUnscopedProjects check (for multi-project reports)
    await expect(
      isCustomOAuthGrantActive(db, {
        grantId: verified!.grantId,
        userId: ownerUserId,
        organizationId,
        scopes: ["debugbundle:reports:read"],
        requireUnscopedProjects: true
      })
    ).resolves.toBe(false);

    // Simulate >33% elapsed lifetime on the refresh token so refresh rotates & slides grant expiry
    await pool.query(
      `
        UPDATE custom_oauth_refresh_tokens
        SET issued_at = now() - interval '40 days',
            expires_at = now() + interval '50 days'
        WHERE grant_id = $1::uuid
      `,
      [verified!.grantId]
    );
    await pool.query(
      `
        UPDATE custom_oauth_grants
        SET expires_at = now() + interval '50 days'
        WHERE id = $1::uuid
      `,
      [verified!.grantId]
    );

    const rotated = await store.refreshTokens({
      refreshToken: exchanged!.refreshToken,
      clientId: dcr.clientId
    });
    expect(rotated).toBeDefined();
    expect(rotated!.refreshToken).not.toBe(exchanged!.refreshToken);

    const grantAfterRotation = await pool.query<{ expires_at: Date }>(
      "SELECT expires_at FROM custom_oauth_grants WHERE id = $1::uuid",
      [verified!.grantId]
    );
    expect(grantAfterRotation.rows[0]!.expires_at.getTime()).toBeGreaterThan(
      Date.now() + 85 * 24 * 60 * 60 * 1_000
    );

    // Replaying the old rotated refresh token must revoke the entire family, grant, and access tokens
    await expect(
      store.refreshTokens({
        refreshToken: exchanged!.refreshToken,
        clientId: dcr.clientId
      })
    ).resolves.toBeUndefined();
    await expect(store.verifyAccessToken(rotated!.accessToken)).resolves.toBeUndefined();

    // Manual client creation + cascade deletion
    const manual = await store.createManualClient({
      ownerUserId,
      organizationId,
      clientName: "Manual Client",
      redirectUri: "https://claude.ai/api/mcp/auth_callback"
    });
    const manualInteraction = await store.createInteraction({
      clientId: manual.client.clientId,
      redirectUri: "https://claude.ai/api/mcp/auth_callback",
      scopes: ["debugbundle:projects:read", "debugbundle:reports:read"],
      codeChallenge: challenge,
      state: null
    });
    const manualApproved = await store.consumeInteractionAndApprove({
      interactionId: manualInteraction.interactionId,
      userId: ownerUserId,
      organizationId,
      scopes: ["debugbundle:projects:read", "debugbundle:reports:read"],
      projectIds: null
    });
    const manualExchanged = await store.exchangeAuthorizationCode({
      code: manualApproved!.code,
      clientId: manual.client.clientId,
      redirectUri: "https://claude.ai/api/mcp/auth_callback",
      codeVerifier: verifier
    });
    const manualVerified = await store.verifyAccessToken(manualExchanged!.accessToken);
    expect(manualVerified?.projectIds).toBeNull();
    await expect(
      isCustomOAuthGrantActive(db, {
        grantId: manualVerified!.grantId,
        userId: ownerUserId,
        organizationId,
        scopes: ["debugbundle:reports:read"],
        requireUnscopedProjects: true
      })
    ).resolves.toBe(true);

    expect(
      await store.deleteManualClientForUser({
        clientId: manual.client.clientId,
        userId: ownerUserId,
        organizationId
      })
    ).toBe(true);
    await expect(store.verifyAccessToken(manualExchanged!.accessToken)).resolves.toBeUndefined();

    // Unified canonical resource (/mcp) + issuer (https://api.debugbundle.com) works end-to-end
    const unifiedInteraction = await store.createInteraction({
      clientId: dcr.clientId,
      redirectUri: "https://gemini.google.com/mcp/callback",
      issuer: "https://api.debugbundle.com",
      resource: "https://mcp.debugbundle.com/mcp",
      scopes: ["debugbundle:projects:read"],
      codeChallenge: challenge,
      state: "unified-it"
    });
    const foundUnified = await store.findInteraction(unifiedInteraction.interactionId);
    expect(foundUnified?.issuer).toBe("https://api.debugbundle.com");
    expect(foundUnified?.resource).toBe("https://mcp.debugbundle.com/mcp");
    const approvedUnified = await store.consumeInteractionAndApprove({
      interactionId: unifiedInteraction.interactionId,
      userId: ownerUserId,
      organizationId,
      scopes: ["debugbundle:projects:read"],
      projectIds: [projectId]
    });
    expect(approvedUnified?.issuer).toBe("https://api.debugbundle.com");
    const exchangedUnified = await store.exchangeAuthorizationCode({
      code: approvedUnified!.code,
      clientId: dcr.clientId,
      redirectUri: "https://gemini.google.com/mcp/callback",
      codeVerifier: verifier
    });
    expect(exchangedUnified?.accessToken).toMatch(/^dbundle_oauth_/);
    const verifiedUnified = await store.verifyAccessToken(exchangedUnified!.accessToken);
    expect(verifiedUnified?.projectIds).toEqual([projectId]);

    // Cleanup runs cleanly without error
    const cleaned = await store.cleanupExpiredRecords({ limit: 50 });
    expect(cleaned).toMatchObject({
      interactions: expect.any(Number),
      authorizationCodes: expect.any(Number),
      accessTokens: expect.any(Number),
      refreshTokens: expect.any(Number),
      grants: expect.any(Number),
      staleDcrClients: expect.any(Number)
    });

    await pool.query("DELETE FROM custom_oauth_clients WHERE id = ANY($1::text[])", [
      [dcr.clientId, manual.client.clientId]
    ]);
    await pool.query("DELETE FROM organizations WHERE id = $1::uuid", [organizationId]);
  });
});
