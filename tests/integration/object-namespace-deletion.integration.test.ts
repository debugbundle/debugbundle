import { afterAll, beforeAll } from "vitest";
import { registerObjectNamespaceDeletionCases } from "../helpers/object-namespace-deletion.js";
import {
  bootstrapStorageAndCreateBucket,
  createIntegrationPool,
  createS3AdminClient,
  createTestObjectStore,
  runIntegration
} from "../helpers/integration-setup.js";

runIntegration("durable object namespace deletion", () => {
  const pool = createIntegrationPool();
  const admin = createS3AdminClient();
  const objects = createTestObjectStore();
  beforeAll(() => bootstrapStorageAndCreateBucket(pool, admin));
  afterAll(() => pool.end());
  registerObjectNamespaceDeletionCases(pool, objects);
});
