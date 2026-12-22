import type {
  ProjectIconSource,
  StoredProjectIconContentType
} from "../../shared-types/src/index.js";
import type { ProjectIconMetadata, ProjectIconMetadataStore } from "./project-icon-service.js";
import type { Queryable } from "./types.js";

interface ProjectIconRow extends Record<string, unknown> {
  project_id: string;
  website_url: string | null;
  icon_object_key: string | null;
  icon_content_type: StoredProjectIconContentType | null;
  icon_source: ProjectIconSource | null;
  icon_updated_at: string | null;
}

function mapProjectIconRow(row: ProjectIconRow): ProjectIconMetadata {
  return {
    project_id: row.project_id,
    website_url: row.website_url ?? null,
    icon_object_key: row.icon_object_key ?? null,
    icon_content_type: row.icon_content_type ?? null,
    icon_source: row.icon_source ?? null,
    icon_updated_at: row.icon_updated_at ?? null
  };
}

export function createMetadataProjectIcons(db: Queryable): ProjectIconMetadataStore {
  return {
    async getProjectIconMetadata(projectId: string): Promise<ProjectIconMetadata | null> {
      const result = await db.query<ProjectIconRow>(
        `
          SELECT
            id AS project_id,
            website_url,
            icon_object_key,
            icon_content_type,
            icon_source,
            icon_updated_at::text AS icon_updated_at
          FROM projects
          WHERE id = $1::uuid
          LIMIT 1
        `,
        [projectId]
      );
      return result.rows[0] === undefined ? null : mapProjectIconRow(result.rows[0]);
    },

    async saveProjectIconMetadata(input): Promise<ProjectIconMetadata | null> {
      const result = await db.query<ProjectIconRow>(
        `
          UPDATE projects
          SET
            icon_object_key = $2,
            icon_content_type = $3,
            icon_source = $4,
            icon_updated_at = $5::timestamptz,
            updated_at = now()
          WHERE id = $1::uuid
          RETURNING
            id AS project_id,
            website_url,
            icon_object_key,
            icon_content_type,
            icon_source,
            icon_updated_at::text AS icon_updated_at
        `,
        [
          input.project_id,
          input.icon_object_key,
          input.icon_content_type,
          input.icon_source,
          input.icon_updated_at
        ]
      );
      return result.rows[0] === undefined ? null : mapProjectIconRow(result.rows[0]);
    },

    async clearProjectIconMetadata(input): Promise<ProjectIconMetadata | null> {
      const result = await db.query<ProjectIconRow>(
        `
          UPDATE projects
          SET
            icon_object_key = NULL,
            icon_content_type = NULL,
            icon_source = NULL,
            icon_updated_at = $2::timestamptz,
            updated_at = now()
          WHERE id = $1::uuid
          RETURNING
            id AS project_id,
            website_url,
            icon_object_key,
            icon_content_type,
            icon_source,
            icon_updated_at::text AS icon_updated_at
        `,
        [input.project_id, input.icon_updated_at]
      );
      return result.rows[0] === undefined ? null : mapProjectIconRow(result.rows[0]);
    }
  };
}
