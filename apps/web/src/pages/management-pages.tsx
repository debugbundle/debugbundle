import { TableActionsHead, TableRowActions } from "../components/system/table-row-actions.js";
import { projectPath } from "../lib/project-url.js";
import { inventoryTitle } from "../lib/inventory-title.js";
import { PendingButton } from "../components/system/pending-button.js";
import { usePendingAction } from "../lib/use-pending-action.js";
import { FolderIcon, KeyRoundIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { CreateProjectDialog } from "../components/system/create-project-dialog.js";
import { TablePlaceholder } from "../components/system/loading-placeholders.js";
import { PageHeader } from "../components/system/page-header.js";
import { PendingContent } from "../components/system/pending-content.js";
import { ProjectAgentCredentialsCard } from "../components/system/project-agent-credentials-card.js";
import { PlaintextTokenReveal } from "../components/system/plaintext-token-reveal.js";
import { ProjectNameWithAccessIndicator } from "../components/system/project-name-with-access-indicator.js";
import { ProjectResourceEmptyState } from "../components/system/project-resource-empty-state.js";
import { ProjectTabActions, type ProjectContext } from "../components/system/project-layout.js";
import { ResourceListState } from "../components/system/resource-list-state.js";
import { useOptionalWorkspaceProjects } from "../components/system/workspace-projects-context.js";
import {
  SortableTableHead,
  toggleSort,
  type SortState
} from "../components/system/sortable-table-head.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Dialog, DialogTrigger } from "../components/ui/dialog.js";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "../components/ui/empty.js";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "../components/ui/field.js";
import { Input } from "../components/ui/input.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/ui/table.js";
import { Textarea } from "../components/ui/textarea.js";
import { DialogFormContent } from "../components/system/dialog-form-content.js";
import {
  createProjectToken,
  isInvalidSessionError,
  listProjects,
  listProjectTokens,
  peekProjects,
  revokeProjectToken,
  type CreatedProjectToken,
  type ProjectRecord,
  type ProjectTokenRecord
} from "../lib/api.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { getProjectEffectiveRole } from "../lib/project-access.js";

export { BillingPage } from "./billing-page.js";

export function ProjectsPage(): JSX.Element {
  const navigate = useNavigate();
  const workspaceProjects = useOptionalWorkspaceProjects();
  const [projects, setProjects] = useState<ProjectRecord[] | null>(
    () => workspaceProjects?.projects ?? peekProjects() ?? null
  );
  const [sort, setSort] = useState<SortState<ProjectSortField>>({
    field: "name",
    direction: "asc"
  });
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  useEffect(() => {
    if (workspaceProjects?.projects !== null && workspaceProjects?.projects !== undefined) {
      setProjects(workspaceProjects.projects);
    }
  }, [workspaceProjects?.projects]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const nextProjects = await listProjects();
        if (active) setProjects(nextProjects);
      } catch (error) {
        if (isInvalidSessionError(error)) {
          return;
        }

        throw error;
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const sortedProjects = useMemo(() => sortProjects(projects, sort), [projects, sort]);

  return (
    <div className="space-y-8">
      <PageHeader
        description="Create and manage projects in this workspace."
        actions={
          <Button type="button" onClick={() => setIsCreateOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            Create project
          </Button>
        }
      />
      <CreateProjectDialog
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        onCreated={(created) => {
          setProjects((current) => [...(current ?? []), created]);
          workspaceProjects?.upsertProject(created);
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle>{inventoryTitle("Project inventory", projects?.length ?? null)}</CardTitle>
        </CardHeader>
        <CardContent>
          <ResourceListState
            items={projects}
            loading={<TablePlaceholder variant="projects" rows={5} />}
            empty={
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FolderIcon />
                  </EmptyMedia>
                  <EmptyTitle>No projects yet</EmptyTitle>
                  <EmptyDescription>
                    You haven't created any projects yet. Get started by creating your first
                    project.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button type="button" onClick={() => setIsCreateOpen(true)}>
                    <PlusIcon data-icon="inline-start" />
                    Create project
                  </Button>
                </EmptyContent>
              </Empty>
            }
          >
            {() => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      label="Name"
                      field="name"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                    <SortableTableHead
                      label="Slug"
                      field="slug"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                    <SortableTableHead
                      label="Environment"
                      field="environment_default"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                    <SortableTableHead
                      label="Bundle Requests"
                      field="monthly_bundle_requests"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                    <SortableTableHead
                      label="Ingested Events"
                      field="monthly_raw_ingested_events"
                      sort={sort}
                      onSortChange={(field) => setSort((current) => toggleSort(current, field))}
                    />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedProjects.map((project) => (
                    <TableRow
                      key={project.project_id}
                      className="cursor-pointer"
                      onClick={() => {
                        void navigate(projectPath(project));
                      }}
                    >
                      <TableCell className="font-medium">
                        <ProjectNameWithAccessIndicator
                          project={project}
                          showAvatar
                          avatarSize="sm"
                        />
                      </TableCell>
                      <TableCell>{project.slug}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{project.environment_default}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {project.metrics.monthly_bundle_requests.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {project.metrics.monthly_raw_ingested_events.toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </ResourceListState>
        </CardContent>
      </Card>
    </div>
  );
}

export function ProjectTokensPage(): JSX.Element {
  const { projectId, project } = useOutletContext<ProjectContext>();
  const [tokens, setTokens] = useState<ProjectTokenRecord[] | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [allowedOriginsInput, setAllowedOriginsInput] = useState("");
  const [createdToken, setCreatedToken] = useState<CreatedProjectToken | null>(null);
  const effectiveRole = getProjectEffectiveRole(project);
  const canManageProjectTokens = effectiveRole === "owner" || effectiveRole === "admin";

  useEffect(() => {
    void (async () => {
      try {
        const nextTokens = await listProjectTokens(projectId);
        setTokens(nextTokens);
      } catch (error) {
        if (isInvalidSessionError(error)) {
          return;
        }

        throw error;
      }
    })();
  }, [projectId]);

  const resolvedProjectId = projectId;
  const { pending: isCreating, run: runCreate } = usePendingAction();

  async function handleCreateToken(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    await runCreate(async () => {
      try {
        const allowedOrigins = parseAllowedOriginsInput(allowedOriginsInput);
        const created = await createProjectToken(resolvedProjectId, {
          label,
          ...(allowedOrigins.length === 0 ? {} : { allowed_origins: allowedOrigins })
        });
        setCreatedToken(created);
        setTokens((current) => [...(current ?? []), { ...created, plaintext: undefined }]);
        setLabel("");
        setAllowedOriginsInput("");
        setIsCreateOpen(false);
        showSuccessToast("Project token created successfully.");
      } catch {
        showErrorToast("Could not create project token.");
      }
    });
  }

  async function handleRevokeToken(tokenId: string): Promise<void> {
    try {
      await revokeProjectToken(resolvedProjectId, tokenId);
      setTokens((current) => (current ?? []).filter((token) => token.token_id !== tokenId));
      showSuccessToast("Project token revoked successfully.");
    } catch {
      showErrorToast("Could not revoke project token.");
    }
  }

  return (
    <div className="space-y-4">
      <ProjectTabActions>
        {canManageProjectTokens ? (
          <Dialog
            open={isCreateOpen}
            onOpenChange={(next) => {
              if (!isCreating) setIsCreateOpen(next);
            }}
          >
            <DialogTrigger asChild>
              <Button type="button">
                <PlusIcon data-icon="inline-start" />
                Create project token
              </Button>
            </DialogTrigger>
            <DialogFormContent
              title="Create token"
              busy={isCreating}
              description="Create a project token for SDK ingestion."
              footer={
                <PendingButton type="submit" pending={isCreating} pendingLabel="Creating…">
                  Create token
                </PendingButton>
              }
              onSubmit={(event) => void handleCreateToken(event)}
            >
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="project-token-label">Token label</FieldLabel>
                  <Input
                    disabled={isCreating}
                    id="project-token-label"
                    value={label}
                    onChange={(event) => setLabel(event.currentTarget.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="project-token-allowed-origins">
                    Allowed browser origins for static-site tokens
                  </FieldLabel>
                  <FieldDescription>
                    Leave empty for server-side SDKs and relay tokens.
                  </FieldDescription>
                  <Textarea
                    disabled={isCreating}
                    id="project-token-allowed-origins"
                    value={allowedOriginsInput}
                    onChange={(event) => setAllowedOriginsInput(event.currentTarget.value)}
                    placeholder={"https://www.example.com\nhttps://preview.example.com"}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </Field>
              </FieldGroup>
            </DialogFormContent>
          </Dialog>
        ) : null}
      </ProjectTabActions>

      {createdToken?.plaintext === undefined ? null : (
        <PlaintextTokenReveal value={createdToken.plaintext} />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Issued project tokens</CardTitle>
          <CardDescription>
            Project-scoped credentials for SDK ingestion and environment-specific install flows.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {tokens === null ? (
            <PendingContent className="min-h-[220px]" label="Loading project tokens">
              <TablePlaceholder variant="compact" rows={4} columns={4} />
            </PendingContent>
          ) : tokens.length === 0 ? (
            <ProjectResourceEmptyState
              icon={KeyRoundIcon}
              title="No project tokens yet"
              description={
                canManageProjectTokens
                  ? "Create an ingestion token when you are ready to connect an SDK or environment-specific deploy flow to this project."
                  : "Project tokens are managed by project owners and admins."
              }
              {...(canManageProjectTokens
                ? {
                    actionLabel: "Create project token",
                    onAction: () => setIsCreateOpen(true)
                  }
                : {})}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Label</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Last used</TableHead>
                  {canManageProjectTokens ? <TableActionsHead /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {tokens.map((token) => (
                  <TableRow key={token.token_id}>
                    <TableCell>
                      <div className="font-medium">{token.label}</div>
                      <div className="mt-1 text-sm text-muted-foreground">
                        {formatProjectTokenAllowedOrigins(token.allowed_origins)}
                      </div>
                    </TableCell>
                    <TableCell>{formatDate(token.created_at)}</TableCell>
                    <TableCell>
                      {token.last_used_at === null ? "Never" : formatDate(token.last_used_at)}
                    </TableCell>
                    {canManageProjectTokens ? (
                      <TableRowActions
                        label={`Actions for token ${token.label}`}
                        actions={[
                          {
                            label: "Revoke",
                            icon: Trash2Icon,
                            destructive: true,
                            confirm: {
                              title: "Revoke project token",
                              description:
                                "This will stop SDK ingestion for any deployment still using the token.",
                              label: "Revoke token"
                            },
                            onSelect: () => void handleRevokeToken(token.token_id)
                          }
                        ]}
                      />
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {canManageProjectTokens ? (
        <ProjectAgentCredentialsCard key={projectId} projectId={projectId} />
      ) : null}
    </div>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(new Date(value));
}

function parseAllowedOriginsInput(value: string): string[] {
  return value
    .split(/[\n,]+/)
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function formatProjectTokenAllowedOrigins(allowedOrigins: string[]): string {
  if (allowedOrigins.length === 0) {
    return "Browser origins: unrestricted";
  }

  return `Browser origins: ${allowedOrigins.join(", ")}`;
}

type ProjectSortField =
  | "name"
  | "slug"
  | "environment_default"
  | "monthly_bundle_requests"
  | "monthly_raw_ingested_events";

export function sortProjects(
  projects: ProjectRecord[] | null,
  sort: SortState<ProjectSortField>
): ProjectRecord[] {
  if (projects === null) {
    return [];
  }

  const sorted = [...projects].sort((left, right) => {
    switch (sort.field) {
      case "name":
        return left.name.localeCompare(right.name);
      case "slug":
        return left.slug.localeCompare(right.slug);
      case "environment_default":
        return left.environment_default.localeCompare(right.environment_default);
      case "monthly_bundle_requests":
        return left.metrics.monthly_bundle_requests - right.metrics.monthly_bundle_requests;
      case "monthly_raw_ingested_events":
        return left.metrics.monthly_raw_ingested_events - right.metrics.monthly_raw_ingested_events;
      default:
        return 0;
    }
  });

  return sort.direction === "asc" ? sorted : sorted.reverse();
}
