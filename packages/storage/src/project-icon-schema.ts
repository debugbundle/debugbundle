import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const PROJECT_ICON_MIGRATION = defineStorageSchemaMigration({
  id: "202612220001_add_project_website_url_and_icons",
  description:
    "Add optional project website URL and S3-backed project icon/favicon metadata columns.",
  statements: [
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS website_url text",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon_object_key text",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon_content_type text",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon_source text",
    "ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon_updated_at timestamptz",
    "ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_icon_source_check",
    `
      ALTER TABLE projects
      ADD CONSTRAINT projects_icon_source_check
      CHECK (icon_source IN ('favicon', 'custom') OR icon_source IS NULL)
    `,
    "ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_icon_content_type_check",
    `
      ALTER TABLE projects
      ADD CONSTRAINT projects_icon_content_type_check
      CHECK (
        icon_content_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/x-icon')
        OR icon_content_type IS NULL
      )
    `,
    "DROP TRIGGER IF EXISTS projects_consolidation_guard ON projects",
    `
      CREATE TRIGGER projects_consolidation_guard BEFORE UPDATE OF
        organization_id,
        owner_user_id,
        name,
        slug,
        environment_default,
        color_tag,
        website_url,
        icon_object_key,
        icon_content_type,
        icon_source,
        automated_improvement_bundles_enabled,
        improvement_bundle_sensitivity
      ON projects
      FOR EACH ROW EXECUTE FUNCTION guard_project_configuration('id','updated_at')
    `
  ]
});

export async function projectIconSchemaAvailable(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ ready: boolean }>(
    `SELECT (
      SELECT count(*)
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'projects'
        AND is_nullable = 'YES'
        AND (column_name, data_type) IN (
          ('website_url', 'text'),
          ('icon_object_key', 'text'),
          ('icon_content_type', 'text'),
          ('icon_source', 'text'),
          ('icon_updated_at', 'timestamp with time zone')
        )
    ) = 5 AS ready`,
    []
  );
  return rows[0]?.ready === true;
}
