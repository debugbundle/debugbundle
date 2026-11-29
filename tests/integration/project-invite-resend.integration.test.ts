import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createPostgresMetadataStore } from "../../packages/storage/src/index.js";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";

runIntegration("pending project invitation resend", () => {
  const pool = createIntegrationPool();
  const db = createQueryable(pool);
  const store = createPostgresMetadataStore(db);
  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });
  afterAll(async () => pool.end());

  it("rotates once for concurrent resend calls and preserves the recipient and role", async () => {
    const project_id = randomUUID();
    const organizationId = randomUUID();
    const { ownerUserId: user_id } = await seedOwnedProject({
      pool,
      projectId: project_id,
      organizationId,
      organizationName: "Resend",
      organizationSlug: organizationId,
      projectName: "App",
      projectSlug: project_id,
      organizationPlan: "team"
    });
    const recipient = randomUUID();
    const email = `${recipient}@example.test`;
    await pool.query("INSERT INTO users(id,email,email_verified_at) VALUES($1,$2,now())", [
      recipient,
      email
    ]);
    const oldHash = randomUUID();
    const created = await store.createInviteForProject!({
      project_id,
      user_id,
      email,
      role: "viewer",
      invited_by_user_id: user_id,
      invite_token_hash: oldHash,
      expires_at: new Date(Date.now() + 86_400_000).toISOString()
    });
    expect(created?.kind).toBe("created");
    if (created?.kind !== "created") throw new Error("fixture invite was not created");
    const invite_id = created.invite.invite_id;
    const candidates = [randomUUID(), randomUUID()];
    const resend = (hash: string) =>
      store.resendInviteForProject!({
        project_id,
        user_id,
        invite_id,
        invite_token_hash: hash
      });
    await expect(resend(candidates[0]!)).resolves.toEqual({ kind: "unverified" });
    await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [user_id]);
    await expect(resend(candidates[0]!)).resolves.toMatchObject({ kind: "cooldown" });
    await pool.query(
      "UPDATE project_invites SET created_at=now()-interval '2 minutes' WHERE id=$1",
      [invite_id]
    );
    const results = await Promise.all(candidates.map(resend));
    expect(results.map(({ kind }) => kind).sort()).toEqual(["cooldown", "rotated"]);
    const winner = results.findIndex(({ kind }) => kind === "rotated");
    const rotated = results[winner];
    expect(rotated).toMatchObject({ invite: { invite_id, project_id, email, role: "viewer" } });
    if (rotated?.kind !== "rotated") throw new Error("fixture resend was not saved");
    expect(Date.parse(rotated.invite.expires_at) - Date.now()).toBeGreaterThan(6.99 * 86_400_000);
    const accept = (hash: string) =>
      store.acceptProjectInviteForUser!({
        invite_token_hash: hash,
        user_id: recipient,
        email,
        accepted_at: new Date().toISOString()
      });
    await expect(accept(oldHash)).resolves.toEqual({ kind: "invalid_token" });
    await expect(accept(candidates[1 - winner]!)).resolves.toEqual({ kind: "invalid_token" });
    await expect(accept(candidates[winner]!)).resolves.toMatchObject({
      kind: "accepted",
      membership: { role: "viewer", project_id, user_id: recipient }
    });
    await expect(resend(randomUUID())).resolves.toEqual({ kind: "not_found" });
  });

  it("serializes token rotation with acceptance and cancellation", async () => {
    const project_id = randomUUID();
    const organizationId = randomUUID();
    const { ownerUserId: user_id } = await seedOwnedProject({
      pool,
      projectId: project_id,
      organizationId,
      organizationName: "Invite races",
      organizationSlug: organizationId,
      projectName: "App",
      projectSlug: project_id,
      organizationPlan: "team"
    });
    await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [user_id]);

    for (const terminalAction of ["accept", "cancel"] as const) {
      const recipient = randomUUID();
      const email = `${recipient}@example.test`;
      const invite_id = randomUUID();
      const previousHash = randomUUID();
      const newHash = randomUUID();
      await pool.query("INSERT INTO users(id,email,email_verified_at) VALUES($1,$2,now())", [
        recipient,
        email
      ]);
      await pool.query(
        `INSERT INTO project_invites(id,project_id,email,role,invited_by_user_id,invite_token_hash,expires_at,created_at)
         VALUES($1,$2,$3,'viewer',$4,$5,now()+interval '1 day',now()-interval '2 minutes')`,
        [invite_id, project_id, email, user_id, previousHash]
      );
      const scope = { project_id, user_id, invite_id };
      const accept = (hash: string) =>
        store.acceptProjectInviteForUser!({
          invite_token_hash: hash,
          user_id: recipient,
          email,
          accepted_at: new Date().toISOString()
        });
      const rotate = () => store.resendInviteForProject!({ ...scope, invite_token_hash: newHash });
      if (terminalAction === "accept") {
        const [accepted, rotated] = await Promise.all([accept(previousHash), rotate()]);
        if (accepted.kind === "accepted") {
          expect(rotated.kind).toBe("not_found");
          await expect(accept(newHash)).resolves.toEqual({ kind: "invalid_token" });
        } else {
          expect(accepted.kind).toBe("invalid_token");
          expect(rotated.kind).toBe("rotated");
          await expect(accept(newHash)).resolves.toMatchObject({ kind: "accepted" });
        }
      } else {
        const [canceled, rotated] = await Promise.all([
          store.cancelInviteForProject!(scope),
          rotate()
        ]);
        expect(canceled?.canceled_at).toBeTruthy();
        expect(["not_found", "rotated"]).toContain(rotated.kind);
        await expect(accept(previousHash)).resolves.toEqual({ kind: "invalid_token" });
        await expect(accept(newHash)).resolves.toEqual({ kind: "invalid_token" });
      }
    }
  });
});
