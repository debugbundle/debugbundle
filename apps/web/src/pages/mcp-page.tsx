import { KeySquareIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { McpConnectCard } from "../components/system/mcp-connect-card.js";
import {
  McpConnectionsInventory,
  type UnifiedAssistantConnection
} from "../components/system/mcp-connections-inventory.js";
import { PageHeader } from "../components/system/page-header.js";
import { TablePlaceholder } from "../components/system/loading-placeholders.js";
import { Button } from "../components/ui/button.js";
import { Card, CardContent } from "../components/ui/card.js";
import { Notice } from "../components/ui/notice.js";
import { ApiRequestError } from "../lib/api.js";
import type { OpenAiConnectionRecord } from "../lib/api-types.js";
import {
  deleteCustomMcpOAuthClient,
  getCustomMcpConfig,
  listCustomMcpConnections,
  listCustomMcpOAuthClients,
  revokeCustomMcpConnection,
  type CreatedCustomMcpOAuthClient,
  type CustomMcpConfigRecord,
  type CustomMcpConnectionRecord,
  type CustomMcpOAuthClientRecord
} from "../lib/custom-mcp-api.js";
import { listOpenAiConnections, revokeOpenAiConnection } from "../lib/openai-oauth-api.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { useSession } from "../lib/session.js";

const FALLBACK_CONFIG: CustomMcpConfigRecord = {
  custom_mcp_enabled: false,
  custom_mcp_url: "https://mcp.debugbundle.com/custom",
  openai_mcp_enabled: false,
  openai_mcp_url: "https://mcp.debugbundle.com/mcp"
};

export function McpPage(): JSX.Element {
  const { session } = useSession();
  const [config, setConfig] = useState<CustomMcpConfigRecord | null>(null);
  const [configError, setConfigError] = useState(false);
  const [customConnections, setCustomConnections] = useState<CustomMcpConnectionRecord[] | null>(
    null
  );
  const [openAiConnections, setOpenAiConnections] = useState<OpenAiConnectionRecord[] | null>(null);
  const [oauthClients, setOauthClients] = useState<CustomMcpOAuthClientRecord[] | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState(false);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  const loadAll = useCallback(async (): Promise<void> => {
    setConfigError(false);
    setInventoryError(false);
    setInventoryLoading(true);
    let resolvedConfig = FALLBACK_CONFIG;
    try {
      resolvedConfig = await getCustomMcpConfig();
      setConfig(resolvedConfig);
    } catch {
      setConfig(FALLBACK_CONFIG);
      setConfigError(true);
    }

    const [customConnRes, openAiConnRes, clientsRes] = await Promise.allSettled([
      resolvedConfig.custom_mcp_enabled ? listCustomMcpConnections() : Promise.resolve([]),
      listOpenAiConnections(),
      resolvedConfig.custom_mcp_enabled ? listCustomMcpOAuthClients() : Promise.resolve([])
    ]);

    let anyHardError = false;
    if (customConnRes.status === "fulfilled") {
      setCustomConnections(customConnRes.value);
    } else if (
      customConnRes.reason instanceof ApiRequestError &&
      customConnRes.reason.status === 404
    ) {
      setCustomConnections([]);
    } else {
      anyHardError = true;
      setCustomConnections([]);
    }

    if (openAiConnRes.status === "fulfilled") {
      setOpenAiConnections(openAiConnRes.value);
    } else if (
      openAiConnRes.reason instanceof ApiRequestError &&
      openAiConnRes.reason.status === 404
    ) {
      setOpenAiConnections([]);
    } else {
      anyHardError = true;
      setOpenAiConnections([]);
    }

    if (clientsRes.status === "fulfilled") {
      setOauthClients(clientsRes.value);
    } else if (clientsRes.reason instanceof ApiRequestError && clientsRes.reason.status === 404) {
      setOauthClients([]);
    } else {
      anyHardError = true;
      setOauthClients([]);
    }

    setInventoryError(anyHardError);
    setInventoryLoading(false);
  }, []);

  useEffect(() => {
    if (session !== null) {
      void loadAll();
    }
  }, [session?.user_id, session?.organization_id, loadAll]);

  if (session === null) {
    return <Navigate replace to="/login" />;
  }

  async function handleRevokeConnection(connection: UnifiedAssistantConnection): Promise<void> {
    const key = `${connection.source}:${connection.grant_id}`;
    setRevokingKey(key);
    try {
      if (connection.source === "openai") {
        await revokeOpenAiConnection(connection.grant_id);
      } else {
        await revokeCustomMcpConnection(connection.grant_id);
      }
      await loadAll();
      showSuccessToast(`${connection.client_name} access revoked.`);
    } catch {
      showErrorToast(`Could not revoke ${connection.client_name} access.`);
    } finally {
      setRevokingKey(null);
    }
  }

  async function handleDeleteClient(client: CustomMcpOAuthClientRecord): Promise<void> {
    setDeletingClientId(client.client_id);
    try {
      await deleteCustomMcpOAuthClient(client.client_id);
      await loadAll();
      showSuccessToast(`OAuth client "${client.client_name}" deleted.`);
    } catch {
      showErrorToast(`Could not delete OAuth client "${client.client_name}".`);
    } finally {
      setDeletingClientId(null);
    }
  }

  function handleClientCreated(created: CreatedCustomMcpOAuthClient): void {
    setOauthClients((current) => [created.client, ...(current ?? [])]);
  }

  const showInventory =
    (config?.custom_mcp_enabled ?? false) ||
    (config?.openai_mcp_enabled ?? false) ||
    (openAiConnections?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        description="Connect Gemini, Claude, ChatGPT, coding editors, and CLI agents to your DebugBundle workspace using MCP."
        actions={
          <Button asChild variant="outline">
            <Link to="/access-tokens">
              <KeySquareIcon data-icon="inline-start" aria-hidden="true" />
              Access tokens
            </Link>
          </Button>
        }
      />

      {configError ? (
        <Notice tone="warning" title="Could not confirm hosted MCP status">
          Showing local MCP and CLI instructions while hosted connection status is unavailable.
        </Notice>
      ) : null}

      {config === null ? (
        <Card>
          <CardContent className="pt-6">
            <TablePlaceholder variant="compact" rows={4} columns={3} />
          </CardContent>
        </Card>
      ) : (
        <McpConnectCard config={config} onClientCreated={handleClientCreated} />
      )}

      {showInventory ? (
        <McpConnectionsInventory
          customMcpEnabled={config?.custom_mcp_enabled ?? false}
          customConnections={customConnections}
          openAiConnections={openAiConnections}
          oauthClients={oauthClients}
          isLoading={inventoryLoading}
          loadError={inventoryError}
          revokingKey={revokingKey}
          deletingClientId={deletingClientId}
          onRetry={() => void loadAll()}
          onRevokeConnection={handleRevokeConnection}
          onDeleteClient={handleDeleteClient}
        />
      ) : null}
    </div>
  );
}
