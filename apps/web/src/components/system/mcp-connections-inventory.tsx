import {
  ChevronRightIcon,
  KeyRoundIcon,
  LinkIcon,
  LoaderCircleIcon,
  Trash2Icon
} from "lucide-react";
import { useState } from "react";

import type { OpenAiConnectionRecord } from "../../lib/api-types.js";
import {
  isCustomMcpWriteScope,
  type CustomMcpConnectionRecord,
  type CustomMcpOAuthClientRecord,
  type CustomMcpScope
} from "../../lib/custom-mcp-api.js";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "../ui/alert-dialog.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible.js";
import { Notice } from "../ui/notice.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { TablePlaceholder } from "./loading-placeholders.js";
import { ResourceEmptyState } from "./resource-empty-state.js";

const SCOPE_NAMES: Record<CustomMcpScope, string> = {
  "debugbundle:projects:read": "Projects",
  "debugbundle:incidents:read": "Incidents",
  "debugbundle:artifacts:read": "Artifacts",
  "debugbundle:improvements:read": "Improvements",
  "debugbundle:analytics:read": "Analytics",
  "debugbundle:reports:read": "Saved reports",
  "debugbundle:health:read": "Health",
  "debugbundle:security:read": "Security",
  "debugbundle:automation:read": "Automation",
  "debugbundle:incidents:write": "Manage incidents & probes",
  "debugbundle:security:write": "Triage security",
  "debugbundle:monitoring:write": "Manage monitoring",
  "debugbundle:automation:write": "Manage automation",
  "debugbundle:reports:write": "Manage reports"
};

export interface UnifiedAssistantConnection {
  source: "custom" | "openai";
  grant_id: string;
  client_name: string;
  organization_name: string;
  product_scopes: CustomMcpScope[];
  project_ids: string[] | null;
  consented_at: string;
  expires_at: string;
  status: "active" | "expired" | "revoked";
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

function hasWriteAccess(scopes: readonly CustomMcpScope[]): boolean {
  return scopes.some((scope) => isCustomMcpWriteScope(scope));
}

function splitScopeLabels(scopes: CustomMcpScope[]): {
  readLabels: string[];
  writeLabels: string[];
} {
  return {
    readLabels: scopes
      .filter((scope) => !isCustomMcpWriteScope(scope))
      .map((scope) => SCOPE_NAMES[scope] ?? scope),
    writeLabels: scopes
      .filter((scope) => isCustomMcpWriteScope(scope))
      .map((scope) => SCOPE_NAMES[scope] ?? scope)
  };
}

function ScopeAccessDetails({
  scopes,
  projectIds
}: {
  scopes: CustomMcpScope[];
  projectIds: string[] | null;
}): JSX.Element {
  const { readLabels, writeLabels } = splitScopeLabels(scopes);
  return (
    <div className="flex flex-col gap-0.5">
      {readLabels.length === 0 && writeLabels.length === 0 ? (
        <p>Identity only</p>
      ) : (
        <>
          {readLabels.length > 0 ? (
            <p>
              {writeLabels.length > 0 ? (
                <span className="font-medium text-muted-foreground">Read: </span>
              ) : null}
              {readLabels.join(", ")}
            </p>
          ) : null}
          {writeLabels.length > 0 ? (
            <p>
              <span className="font-medium text-muted-foreground">Manage: </span>
              {writeLabels.join(", ")}
            </p>
          ) : null}
        </>
      )}
      <p className="text-xs text-muted-foreground">{projectScopeLabel(projectIds)}</p>
    </div>
  );
}

function projectScopeLabel(projectIds: string[] | null): string {
  if (projectIds === null) {
    return "All authorized projects";
  }
  return projectIds.length === 1 ? "1 selected project" : `${projectIds.length} selected projects`;
}

function StatusBadge({ status }: { status: UnifiedAssistantConnection["status"] }): JSX.Element {
  const variant = status === "active" ? "success" : status === "expired" ? "warning" : "outline";
  return (
    <Badge variant={variant}>
      {status[0]?.toUpperCase()}
      {status.slice(1)}
    </Badge>
  );
}

function RevokeConnectionDialog({
  connection,
  isRevoking,
  onRevoke
}: {
  connection: UnifiedAssistantConnection;
  isRevoking: boolean;
  onRevoke: () => Promise<void>;
}): JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={isRevoking}>
          Revoke access
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke {connection.client_name} access?</AlertDialogTitle>
          <AlertDialogDescription>
            This immediately stops {connection.client_name} from{" "}
            {hasWriteAccess(connection.product_scopes)
              ? "reading or managing DebugBundle data"
              : "reading DebugBundle data"}{" "}
            using this connection. It does not delete any DebugBundle records.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isRevoking}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isRevoking}
            onClick={(event) => {
              event.preventDefault();
              void onRevoke().then(() => setOpen(false));
            }}
          >
            {isRevoking ? <LoaderCircleIcon className="animate-spin" aria-hidden="true" /> : null}
            Revoke access
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeleteOAuthClientDialog({
  client,
  isDeleting,
  onDelete
}: {
  client: CustomMcpOAuthClientRecord;
  isDeleting: boolean;
  onDelete: () => Promise<void>;
}): JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={isDeleting}>
          <Trash2Icon data-icon="inline-start" aria-hidden="true" />
          Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete OAuth client &ldquo;{client.client_name}&rdquo;?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This invalidates client ID <code>{client.client_id}</code> and immediately revokes every
            active connection created with it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isDeleting}
            onClick={(event) => {
              event.preventDefault();
              void onDelete().then(() => setOpen(false));
            }}
          >
            {isDeleting ? <LoaderCircleIcon className="animate-spin" aria-hidden="true" /> : null}
            Delete client
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ConnectionRows({
  connections,
  revokingKey,
  onRevoke
}: {
  connections: UnifiedAssistantConnection[];
  revokingKey: string | null;
  onRevoke: (connection: UnifiedAssistantConnection) => Promise<void>;
}): JSX.Element {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Assistant</TableHead>
              <TableHead>Access</TableHead>
              <TableHead>Consent and expiry</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections.map((connection) => {
              const rowKey = `${connection.source}:${connection.grant_id}`;
              return (
                <TableRow key={rowKey}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{connection.client_name}</span>
                      <Badge variant="outline">
                        {connection.source === "openai" ? "OpenAI Plugin" : "Custom MCP"}
                      </Badge>
                      <Badge
                        variant={
                          hasWriteAccess(connection.product_scopes) ? "secondary" : "outline"
                        }
                      >
                        {hasWriteAccess(connection.product_scopes) ? "Read & manage" : "Read-only"}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{connection.organization_name}</p>
                  </TableCell>
                  <TableCell className="max-w-64 whitespace-normal">
                    <ScopeAccessDetails
                      scopes={connection.product_scopes}
                      projectIds={connection.project_ids}
                    />
                  </TableCell>
                  <TableCell>
                    <p>{formatDate(connection.consented_at)}</p>
                    <p className="text-muted-foreground">
                      Expires {formatDate(connection.expires_at)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={connection.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    {connection.status === "active" ? (
                      <RevokeConnectionDialog
                        connection={connection}
                        isRevoking={revokingKey === rowKey}
                        onRevoke={() => onRevoke(connection)}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col gap-3 md:hidden">
        {connections.map((connection) => {
          const rowKey = `${connection.source}:${connection.grant_id}`;
          return (
            <div
              key={rowKey}
              className="flex flex-col gap-3 rounded-lg border bg-background/70 p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-medium">{connection.client_name}</p>
                    <Badge variant="outline">
                      {connection.source === "openai" ? "OpenAI Plugin" : "Custom MCP"}
                    </Badge>
                    <Badge
                      variant={hasWriteAccess(connection.product_scopes) ? "secondary" : "outline"}
                    >
                      {hasWriteAccess(connection.product_scopes) ? "Read & manage" : "Read-only"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">{connection.organization_name}</p>
                </div>
                <StatusBadge status={connection.status} />
              </div>
              <dl className="flex flex-col gap-2">
                <div>
                  <dt className="text-muted-foreground">Access</dt>
                  <dd>
                    <ScopeAccessDetails
                      scopes={connection.product_scopes}
                      projectIds={connection.project_ids}
                    />
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Consented</dt>
                  <dd>{formatDate(connection.consented_at)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Expires</dt>
                  <dd>{formatDate(connection.expires_at)}</dd>
                </div>
              </dl>
              {connection.status === "active" ? (
                <RevokeConnectionDialog
                  connection={connection}
                  isRevoking={revokingKey === rowKey}
                  onRevoke={() => onRevoke(connection)}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

export interface McpConnectionsInventoryProps {
  customMcpEnabled: boolean;
  customConnections: CustomMcpConnectionRecord[] | null;
  openAiConnections: OpenAiConnectionRecord[] | null;
  oauthClients: CustomMcpOAuthClientRecord[] | null;
  isLoading: boolean;
  loadError: boolean;
  revokingKey: string | null;
  deletingClientId: string | null;
  onRetry: () => void;
  onRevokeConnection: (connection: UnifiedAssistantConnection) => Promise<void>;
  onDeleteClient: (client: CustomMcpOAuthClientRecord) => Promise<void>;
}

export function McpConnectionsInventory({
  customMcpEnabled,
  customConnections,
  openAiConnections,
  oauthClients,
  isLoading,
  loadError,
  revokingKey,
  deletingClientId,
  onRetry,
  onRevokeConnection,
  onDeleteClient
}: McpConnectionsInventoryProps): JSX.Element {
  const unified: UnifiedAssistantConnection[] = [
    ...(customConnections ?? []).map((connection) => ({
      source: "custom" as const,
      grant_id: connection.grant_id,
      client_name: connection.client_name,
      organization_name: connection.organization_name,
      product_scopes: connection.product_scopes,
      project_ids: connection.project_ids,
      consented_at: connection.consented_at,
      expires_at: connection.expires_at,
      status: connection.status
    })),
    ...(openAiConnections ?? []).map((connection) => ({
      source: "openai" as const,
      grant_id: connection.grant_id,
      client_name: connection.client_name,
      organization_name: connection.organization_name,
      product_scopes: connection.product_scopes,
      project_ids: null,
      consented_at: connection.consented_at,
      expires_at: connection.expires_at,
      status: connection.status
    }))
  ].sort((a, b) => Date.parse(b.consented_at) - Date.parse(a.consented_at));

  const activeConnections = unified.filter((connection) => connection.status === "active");
  const historyConnections = unified.filter((connection) => connection.status !== "active");

  return (
    <div className="flex flex-col gap-6">
      <section id="connected-assistants" aria-labelledby="connected-assistants-title">
        <Card>
          <CardHeader>
            <CardTitle id="connected-assistants-title">Connected AI assistants</CardTitle>
            <CardDescription>
              Review and revoke active OAuth connections across Custom MCP and the official OpenAI
              plugin.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {loadError ? (
              <Notice tone="destructive">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Could not load connected AI assistants.</span>
                  <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                    Retry
                  </Button>
                </div>
              </Notice>
            ) : isLoading ? (
              <TablePlaceholder variant="compact" rows={3} columns={5} />
            ) : unified.length === 0 ? (
              <ResourceEmptyState
                icon={LinkIcon}
                title="No connected AI assistants yet"
                description="Authorized Gemini, Claude, ChatGPT, and editor MCP connections appear here so you can audit or revoke them at any time."
              />
            ) : (
              <>
                {activeConnections.length === 0 ? (
                  <ResourceEmptyState
                    icon={LinkIcon}
                    title="No active assistant connections"
                    description="Previous revoked or expired connections are retained in the history below."
                  />
                ) : (
                  <ConnectionRows
                    connections={activeConnections}
                    revokingKey={revokingKey}
                    onRevoke={onRevokeConnection}
                  />
                )}

                {historyConnections.length > 0 ? (
                  <Collapsible className="overflow-hidden rounded-lg border bg-muted/20">
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="group/disclosure flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                      >
                        <span>Connection history ({historyConnections.length})</span>
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/disclosure:rotate-90 motion-reduce:transition-none"
                        />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="flex flex-col gap-3 border-t px-4 py-4">
                      <p className="text-sm text-muted-foreground">
                        Revoked and expired connections are retained for up to 90 days for auditing
                        and removed automatically.
                      </p>
                      <ConnectionRows
                        connections={historyConnections}
                        revokingKey={revokingKey}
                        onRevoke={onRevokeConnection}
                      />
                    </CollapsibleContent>
                  </Collapsible>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </section>

      {customMcpEnabled ? (
        <Card>
          <CardHeader>
            <CardTitle>Manual OAuth clients</CardTitle>
            <CardDescription>
              Pre-registered OAuth credentials created for AI clients that require a manual Client
              ID and Secret instead of dynamic registration.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <TablePlaceholder variant="compact" rows={2} columns={4} />
            ) : (oauthClients?.length ?? 0) === 0 ? (
              <ResourceEmptyState
                icon={KeyRoundIcon}
                title="No manual OAuth clients"
                description="Most clients connect automatically with OAuth 2.1 dynamic registration. Generate a manual client from the Gemini, Claude, or ChatGPT tabs above if needed."
              />
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Client ID</TableHead>
                        <TableHead>Callback URL</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead>
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {oauthClients!.map((client) => (
                        <TableRow key={client.client_id}>
                          <TableCell className="font-medium">{client.client_name}</TableCell>
                          <TableCell>
                            <code className="font-mono text-xs">{client.client_id}</code>
                          </TableCell>
                          <TableCell className="max-w-64 truncate font-mono text-xs text-muted-foreground">
                            {client.redirect_uris[0] ?? "—"}
                          </TableCell>
                          <TableCell>{formatDate(client.created_at)}</TableCell>
                          <TableCell className="text-right">
                            <DeleteOAuthClientDialog
                              client={client}
                              isDeleting={deletingClientId === client.client_id}
                              onDelete={() => onDeleteClient(client)}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex flex-col gap-3 md:hidden">
                  {oauthClients!.map((client) => (
                    <div
                      key={client.client_id}
                      className="flex flex-col gap-3 rounded-lg border bg-background/70 p-4 text-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium">{client.client_name}</p>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(client.created_at)}
                        </span>
                      </div>
                      <dl className="flex flex-col gap-1.5">
                        <div>
                          <dt className="text-muted-foreground">Client ID</dt>
                          <dd>
                            <code className="break-all font-mono text-xs">{client.client_id}</code>
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Callback URL</dt>
                          <dd className="break-all font-mono text-xs text-muted-foreground">
                            {client.redirect_uris[0] ?? "—"}
                          </dd>
                        </div>
                      </dl>
                      <DeleteOAuthClientDialog
                        client={client}
                        isDeleting={deletingClientId === client.client_id}
                        onDelete={() => onDeleteClient(client)}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
