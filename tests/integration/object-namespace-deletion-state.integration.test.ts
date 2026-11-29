import { afterAll, beforeAll } from "vitest";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import {
  registerObjectNamespaceDeletionCases,
  type NamespaceTestObjects
} from "../helpers/object-namespace-deletion.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration
} from "../helpers/integration-setup.js";

runIntegration("object namespace deletion database state", () => {
  const pool = createIntegrationPool();
  const data = new Map<string, Buffer>();
  const objects: NamespaceTestObjects = {
    async putObject({ key, body }) {
      data.set(key, Buffer.from(body));
    },
    async getObject({ key }) {
      const body = data.get(key);
      if (body === undefined) throw new Error("s3_object_not_found");
      return Buffer.from(body);
    },
    async deletePrefixPage(prefix) {
      const page = [...data.keys()].filter((key) => key.startsWith(prefix)).slice(0, 1000);
      for (const key of page) data.delete(key);
      return page.length === 0;
    }
  };
  beforeAll(async () => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
    const db = createQueryable(pool);
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
  });
  afterAll(() => pool.end());
  registerObjectNamespaceDeletionCases(pool, objects);
});
