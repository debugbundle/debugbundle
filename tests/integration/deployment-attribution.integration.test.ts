import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import {
  createPostgresMetadataStore,
  migrateStorageSchema
} from "../../packages/storage/src/index.js";
import { upsertDeploymentFromEvent } from "../../packages/storage/src/metadata-incident-shared.js";
import {
  createIntegrationPool,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.ts";

runIntegration("deployment attribution", () => {
  const pool = createIntegrationPool();
  beforeAll(async () => {
    await bootstrapStorageSchema(pool);
    await migrateStorageSchema(pool);
  });
  afterAll(async () => {
    await pool.end();
  });
  it("uses only project/service/environment deployment history before the occurrence", async () => {
    const projectId = randomUUID();
    const otherProjectId = randomUUID();
    const projectOrgId = randomUUID();
    const otherOrgId = randomUUID();
    for (const [id, orgId] of [
      [projectId, projectOrgId],
      [otherProjectId, otherOrgId]
    ] as const) {
      await seedOwnedProject({
        pool,
        organizationId: orgId,
        projectId: id,
        organizationName: "Deploy test",
        organizationSlug: `deploy-${id}`,
        projectName: "Deploy test",
        projectSlug: `deploy-${id}`
      });
    }
    const installationRowId = randomUUID();
    const installationExternalId = Math.floor(Math.random() * 1_000_000_000) + 1_000;
    await pool.query(
      `INSERT INTO github_installations(id, organization_id, installation_id, account_login, account_type, status)
       VALUES($1, $2, $3, 'acme', 'Organization', 'active')`,
      [installationRowId, projectOrgId, installationExternalId]
    );
    await pool.query(
      `INSERT INTO project_github_repos(id, project_id, installation_id, repo_owner, repo_name, default_branch)
       VALUES($1, $2, $3, 'acme', 'customer-api', 'main')`,
      [randomUUID(), projectId, installationRowId]
    );
    const api = randomUUID();
    const otherApi = randomUUID();
    const staging = randomUUID();
    const otherProjectService = randomUUID();
    const previousApiSha = "1".repeat(40);
    for (const [id, project, name, environment] of [
      [api, projectId, "api", "production"],
      [otherApi, projectId, "other-api", "production"],
      [staging, projectId, "api", "staging"],
      [otherProjectService, otherProjectId, "api", "production"]
    ]) {
      await pool.query(
        "INSERT INTO services(id, project_id, name, environment) VALUES($1,$2,$3,$4)",
        [id, project, name, environment]
      );
      if (id === api) {
        await upsertDeploymentFromEvent({
          db: pool,
          event_id: randomUUID(),
          project_id: project!,
          service_id: id,
          environment: environment!,
          commit_sha: previousApiSha,
          version: "prev-release",
          branch: "main",
          deployed_at: "2026-09-13T09:00:00.000Z"
        });
      }
      await upsertDeploymentFromEvent({
        db: pool,
        event_id: randomUUID(),
        project_id: project!,
        service_id: id!,
        environment: environment!,
        commit_sha: id!,
        version: "release",
        branch: "main",
        deployed_at: "2026-09-13T10:00:00.000Z"
      });
    }
    await upsertDeploymentFromEvent({
      db: pool,
      event_id: randomUUID(),
      project_id: projectId,
      service_id: api,
      environment: "production",
      commit_sha: "future",
      version: "future",
      branch: "main",
      deployed_at: "2026-09-14T10:00:00.000Z"
    });
    const store = createPostgresMetadataStore(pool);
    const input = {
      project_id: projectId,
      service_id: api,
      environment: "production",
      occurred_at: "2026-09-13T12:00:00.000Z"
    };
    expect(await store.getDeploymentForServiceAt!(input)).toMatchObject({
      commit_sha: api,
      previous_commit_sha: previousApiSha,
      previous_deploy_version: "prev-release",
      github_repo_full_name: "acme/customer-api"
    });
    expect(
      await store.getDeploymentForServiceAt!({
        project_id: otherProjectId,
        service_id: otherProjectService,
        environment: "production",
        occurred_at: "2026-09-13T12:00:00.000Z"
      })
    ).toMatchObject({
      commit_sha: otherProjectService,
      github_repo_full_name: null
    });
    expect(
      await store.getDeploymentForServiceAt!({ ...input, project_id: otherProjectId })
    ).toBeNull();
    expect(await store.getDeploymentForServiceAt!({ ...input, environment: "staging" })).toBeNull();
    expect(
      await store.getDeploymentForServiceAt!({ ...input, occurred_at: "2026-09-13T08:00:00.000Z" })
    ).toBeNull();
  });
});
