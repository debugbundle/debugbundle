import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { statSync } from "node:fs";

import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();
const localComposePath = join(repoRoot, "docker-compose.yml");
const selfhostComposePath = join(repoRoot, "deploy", "selfhost", "docker-compose.yml");
const selfhostEnvExamplePath = join(repoRoot, "deploy", "selfhost", ".env.example");
const selfhostReadmePath = join(repoRoot, "deploy", "selfhost", "README.md");
const makefilePath = join(repoRoot, "Makefile");
const localstackInitHookPath = join(
  repoRoot,
  "deploy",
  "selfhost",
  "localstack-init",
  "01-create-bucket.sh"
);

describe("self-host deployment baseline", () => {
  it("pins LocalStack to the last Community image instead of the licensed latest image", () => {
    const localCompose = readFileSync(localComposePath, "utf8");
    const selfhostCompose = readFileSync(selfhostComposePath, "utf8");
    const makefile = readFileSync(makefilePath, "utf8");

    expect(localCompose).toContain("image: localstack/localstack:4.14.0");
    expect(selfhostCompose).toContain("image: localstack/localstack:4.14.0");
    expect(localCompose).not.toContain("image: localstack/localstack:latest");
    expect(selfhostCompose).not.toContain("image: localstack/localstack:latest");
    expect(makefile).toContain("$(INTEGRATION_COMPOSE) up -d --wait postgres redis localstack;");
  });

  it("requires explicit activation of changes that need compatible rollback writers", () => {
    const compose = readFileSync(selfhostComposePath, "utf8");
    const example = readFileSync(selfhostEnvExamplePath, "utf8");
    for (const flag of [
      "AVAILABILITY_SEVERITY_WRITES_ENABLED",
      "OBJECT_NAMESPACE_CLEANUP_ENABLED"
    ]) {
      const settings = compose
        .split("\n")
        .filter((line) => line.trimStart().startsWith(`${flag}:`));
      expect(settings).toHaveLength(flag === "OBJECT_NAMESPACE_CLEANUP_ENABLED" ? 2 : 1);
      expect(settings.every((line) => line.includes(`\${${flag}:-false}`))).toBe(true);
      expect(example).toContain(`${flag}=false`);
    }
    const alertEnvSettings = compose
      .split("\n")
      .filter((line) => line.trimStart().startsWith("ALERT_ENVIRONMENT_WRITES_ENABLED:"));
    expect(alertEnvSettings).toHaveLength(1);
    expect(alertEnvSettings[0]).toContain("${ALERT_ENVIRONMENT_WRITES_ENABLED:-true}");
    expect(example).toContain("ALERT_ENVIRONMENT_WRITES_ENABLED=true");
  });

  it("defines the full self-host service topology and bootstrap behavior", () => {
    const compose = readFileSync(selfhostComposePath, "utf8");

    expect(compose).toContain("web:");
    expect(compose).toContain("api:");
    expect(compose).toContain("worker:");
    expect(compose).toContain("postgres:");
    expect(compose).toContain("redis:");
    expect(compose).toContain("localstack:");
    expect(compose).toContain("db-migrate:");
    expect(compose).toContain("SELFHOST_MODE");
    expect(compose).toContain("http://127.0.0.1:3000/ready");
    expect(compose).toContain("http://127.0.0.1:${WEB_PORT:-5291}/");
    expect(compose).toContain("http://127.0.0.1:${WORKER_HEALTH_PORT:-3001}/ready");
    expect(compose).toContain("S3_BUCKET");
    expect(compose).toContain("WORKER_HEALTH_PORT");
    expect(compose).toContain("/etc/localstack/init/ready.d");
    expect(compose).toContain("corepack pnpm db:migrate");
    expect(compose).toContain("db-migrate:\n        condition: service_completed_successfully");
  });

  it("ships a self-host env template with the required runtime configuration", () => {
    expect(existsSync(selfhostEnvExamplePath)).toBe(true);

    const envExample = readFileSync(selfhostEnvExamplePath, "utf8");

    expect(envExample).toContain("SELFHOST_MODE=true");
    expect(envExample).toContain("DEBUGBUNDLE_PROBE_TRIGGER_SECRET=");
    expect(envExample).toContain("ANALYTICS_HASH_SECRET=");
    expect(envExample).toContain("APP_BASE_URL=");
    expect(envExample).toContain("API_PORT=");
    expect(envExample).toContain("WEB_PORT=");
    expect(envExample).toContain("POSTGRES_PORT=");
    expect(envExample).toContain("REDIS_PORT=");
    expect(envExample).toContain("LOCALSTACK_PORT=");
    expect(envExample).toContain("S3_BUCKET=");
    expect(envExample).toContain("AUTH_COOKIE_SECURE=");
    expect(envExample).toContain("WORKER_HEALTH_PORT=");
  });

  it("documents and exposes a repeatable self-host smoke command", () => {
    const readme = readFileSync(selfhostReadmePath, "utf8");
    const makefile = readFileSync(makefilePath, "utf8");

    expect(readme).toContain("make selfhost-smoke");
    expect(makefile).toContain("selfhost-smoke:");
    expect(makefile).toContain("SELFHOST_SMOKE_API_BASE_URL");
    expect(makefile).toContain("SELFHOST_SMOKE_GITHUB_ACCESS_TOKEN");
    expect(makefile).toContain("DEV_GITHUB_MOCK_LOGIN=true");
    expect(makefile).toContain("scripts/selfhost-smoke.ts");
    expect(readme).toContain("analytics_bundle.v1");
    expect(readme).toContain("three realistic browser analytics sessions");
  });

  it("ships an executable LocalStack bucket bootstrap hook", () => {
    expect(existsSync(localstackInitHookPath)).toBe(true);
    expect((statSync(localstackInitHookPath).mode & 0o111) !== 0).toBe(true);
  });
});
