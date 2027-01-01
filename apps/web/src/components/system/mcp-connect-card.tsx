import {
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  KeyRoundIcon
} from "lucide-react";
import React, { useState } from "react";
import { Link } from "react-router-dom";

import {
  createCustomMcpOAuthClient,
  type CreatedCustomMcpOAuthClient,
  type CustomMcpConfigRecord
} from "../../lib/custom-mcp-api.js";
import { ApiRequestError } from "../../lib/api.js";
import { resolveDocumentationUrl } from "../../lib/external-links.js";
import { showErrorToast, showSuccessToast } from "../../lib/notify.js";
import { usePendingAction } from "../../lib/use-pending-action.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card.js";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible.js";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "../ui/field.js";
import { Input } from "../ui/input.js";
import { Notice } from "../ui/notice.js";
import { Tabs, TabsContent, TabsList, TabsScrollArea, TabsTrigger } from "../ui/tabs.js";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.js";
import { HighlightedCodeBlock } from "./highlighted-code-block.js";
import { PendingButton } from "./pending-button.js";
import { PlaintextTokenReveal } from "./plaintext-token-reveal.js";
import { ReadOnlyCopyInput } from "./read-only-copy-input.js";
import { TitleBadgeRow } from "./title-badge-row.js";

const CHATGPT_PLUGIN_INSTALL_URL =
  "https://chatgpt.com/plugins/plugin_asdk_app_6ac3a285ec848191a61ae75159bc7bba";

function CopyableCodeBlock({
  label,
  code,
  language = "text"
}: {
  label: string;
  code: string;
  language?: "json" | "text";
}): JSX.Element {
  const [copied, setCopied] = useState(false);

  async function handleCopy(): Promise<void> {
    try {
      if (!navigator.clipboard) throw new Error("unavailable");
      await navigator.clipboard.writeText(code);
      setCopied(true);
      showSuccessToast(`${label} copied.`);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      showErrorToast("Could not copy snippet.");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()}>
          {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <HighlightedCodeBlock code={code} language={language} />
    </div>
  );
}

function StepList({ steps }: { steps: readonly string[] }): JSX.Element {
  return (
    <ol className="flex flex-col gap-2 pl-5 text-sm text-foreground list-decimal">
      {steps.map((step, index) => (
        <li key={index} className="leading-relaxed">
          {step}
        </li>
      ))}
    </ol>
  );
}

function RemoteMcpUrlField({ url }: { url: string }): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <ReadOnlyCopyInput
        id="custom-mcp-server-url"
        label="Remote MCP Server URL"
        value={url}
        copyLabel="Copy MCP Server URL"
        successMessage="MCP Server URL copied."
      />
      <p className="text-xs text-muted-foreground">
        OAuth defaults to Read-only. Opt into Full management or specific projects during sign-in.
      </p>
    </div>
  );
}

interface ManualOAuthClientDisclosureProps {
  defaultName: string;
  onClientCreated: (created: CreatedCustomMcpOAuthClient) => void;
}

function ManualOAuthClientDisclosure({
  defaultName,
  onClientCreated
}: ManualOAuthClientDisclosureProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [clientName, setClientName] = useState(defaultName);
  const [redirectUri, setRedirectUri] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedCustomMcpOAuthClient | null>(null);
  const { pending, run } = usePendingAction();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmedName = clientName.trim();
    const trimmedUri = redirectUri.trim();
    if (trimmedName.length === 0 || trimmedUri.length === 0) {
      setFormError("Enter a client name and the exact HTTPS callback URL shown by your AI client.");
      return;
    }
    await run(async () => {
      try {
        setFormError(null);
        const result = await createCustomMcpOAuthClient({
          clientName: trimmedName,
          redirectUri: trimmedUri
        });
        setCreated(result);
        setRedirectUri("");
        onClientCreated(result);
        showSuccessToast("Manual OAuth client created.");
      } catch (error) {
        if (error instanceof ApiRequestError && error.code === "invalid_redirect_uri") {
          setFormError(
            "Callback URL must be a valid public HTTPS URL (or localhost HTTP for CLI)."
          );
        } else if (
          error instanceof ApiRequestError &&
          error.code === "custom_oauth_client_limit_reached"
        ) {
          setFormError(
            "You have reached the limit of 25 active manual OAuth clients. Delete an unused client below first."
          );
        } else {
          setFormError("Could not create OAuth credentials. Check the callback URL and try again.");
        }
      }
    });
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="overflow-hidden rounded-lg border bg-muted/20"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="group/disclosure flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <span className="flex items-center gap-2.5">
            <KeyRoundIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>Need a manual OAuth Client ID and Secret?</span>
          </span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/disclosure:rotate-90 motion-reduce:transition-none"
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4 border-t px-4 py-4">
        <p className="text-sm text-muted-foreground">
          Most clients register automatically using OAuth 2.1 dynamic registration. Only create a
          manual client if your client asks for a pre-registered Client ID and Client Secret in
          Additional settings.
        </p>

        {created === null ? null : (
          <div className="flex flex-col gap-3">
            <ReadOnlyCopyInput
              id="created-custom-oauth-client-id"
              label="Client ID"
              value={created.client.client_id}
              copyLabel="Copy Client ID"
              successMessage="Client ID copied."
            />
            <PlaintextTokenReveal
              value={created.client_secret}
              title="Client Secret (shown once)"
              description="Copy this Client Secret into your AI client's Additional settings now. It cannot be viewed again after leaving this page."
              regionLabel="New OAuth client secret"
              copyLabel="Copy Client Secret"
            />
          </div>
        )}

        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <FieldGroup>
            <Field data-invalid={formError !== null || undefined}>
              <FieldLabel htmlFor={`manual-client-name-${defaultName}`}>Client name</FieldLabel>
              <Input
                id={`manual-client-name-${defaultName}`}
                value={clientName}
                maxLength={120}
                disabled={pending}
                required
                onChange={(event) => setClientName(event.currentTarget.value)}
              />
            </Field>
            <Field data-invalid={formError !== null || undefined}>
              <FieldLabel htmlFor={`manual-client-redirect-${defaultName}`}>
                OAuth Callback / Redirect URL
              </FieldLabel>
              <Input
                id={`manual-client-redirect-${defaultName}`}
                type="url"
                placeholder="https://..."
                value={redirectUri}
                maxLength={500}
                disabled={pending}
                required
                onChange={(event) => setRedirectUri(event.currentTarget.value)}
              />
              <FieldDescription>
                Paste the exact callback URL shown in your AI client&apos;s connector setup dialog.
              </FieldDescription>
            </Field>
            {formError === null ? null : <FieldError>{formError}</FieldError>}
          </FieldGroup>
          <div className="flex justify-end">
            <PendingButton type="submit" pending={pending} pendingLabel="Generating...">
              Generate OAuth credentials
            </PendingButton>
          </div>
        </form>
      </CollapsibleContent>
    </Collapsible>
  );
}

export interface McpConnectCardProps {
  config: CustomMcpConfigRecord;
  onClientCreated: (created: CreatedCustomMcpOAuthClient) => void;
}

export function McpConnectCard({ config, onClientCreated }: McpConnectCardProps): JSX.Element {
  const remoteEnabled = config.custom_mcp_enabled;
  const mcpUrl = config.custom_mcp_url;
  const [ideMode, setIdeMode] = useState<"remote" | "local">(remoteEnabled ? "remote" : "local");
  const effectiveIdeMode = remoteEnabled ? ideMode : "local";
  const defaultTab = remoteEnabled ? "gemini" : "claude-code";

  const ideSnippet =
    effectiveIdeMode === "remote"
      ? JSON.stringify(
          {
            mcpServers: {
              debugbundle: {
                url: mcpUrl
              }
            }
          },
          null,
          2
        )
      : JSON.stringify(
          {
            mcpServers: {
              debugbundle: {
                command: "npx",
                args: ["-y", "@debugbundle/mcp"],
                env: {
                  DEBUGBUNDLE_MEMBER_TOKEN: "dbundle_mem_your_token_here"
                }
              }
            }
          },
          null,
          2
        );

  const codexRemoteSnippet = `[mcp_servers.debugbundle]\nurl = "${mcpUrl}"`;
  const codexLocalSnippet = `[mcp_servers.debugbundle]\ncommand = "npx"\nargs = ["-y", "@debugbundle/mcp"]`;
  const claudeDesktopLocalSnippet = JSON.stringify(
    {
      mcpServers: {
        debugbundle: {
          command: "npx",
          args: ["-y", "@debugbundle/mcp"],
          env: {
            DEBUGBUNDLE_MEMBER_TOKEN: "dbundle_mem_your_token_here"
          }
        }
      }
    },
    null,
    2
  );
  const cliSnippet = `npx @debugbundle/cli setup\nnpx @debugbundle/cli login\nnpx @debugbundle/cli projects list`;
  const bearerHeaderSnippet = `Authorization: Bearer dbundle_mem_your_token_here`;

  return (
    <Card>
      <CardHeader className="gap-3">
        <TitleBadgeRow
          title={<CardTitle>Connect an AI assistant</CardTitle>}
          badges={
            remoteEnabled ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">Streamable HTTP</Badge>
                <Badge variant="outline">OAuth 2.1</Badge>
                <Badge variant="outline">Read or manage</Badge>
              </div>
            ) : (
              <Badge variant="outline">Local stdio &amp; CLI</Badge>
            )
          }
        />
        <CardDescription>
          {remoteEnabled
            ? "Copy the remote MCP server URL into Gemini, Claude, ChatGPT, or your editor, then approve access in your browser."
            : "Connect AI coding assistants using the local DebugBundle MCP server or CLI with a scoped access token."}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {remoteEnabled ? null : (
          <Notice title="Hosted remote MCP is not enabled on this deployment">
            Use the local stdio MCP server or CLI tabs below with a personal{" "}
            <Link to="/access-tokens" className="underline underline-offset-4">
              access token
            </Link>
            .
          </Notice>
        )}

        <Tabs defaultValue={defaultTab} className="gap-4">
          <TabsScrollArea>
            <TabsList>
              {remoteEnabled ? <TabsTrigger value="gemini">Gemini</TabsTrigger> : null}
              {remoteEnabled ? <TabsTrigger value="claude">Claude</TabsTrigger> : null}
              {remoteEnabled ? <TabsTrigger value="chatgpt">ChatGPT</TabsTrigger> : null}
              <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
              <TabsTrigger value="codex">Codex</TabsTrigger>
              <TabsTrigger value="cursor-vscode">Antigravity / Cursor / VS Code</TabsTrigger>
              <TabsTrigger value="cli-rest">CLI / REST</TabsTrigger>
            </TabsList>
          </TabsScrollArea>

          {remoteEnabled ? (
            <TabsContent value="gemini" className="flex flex-col gap-4">
              <RemoteMcpUrlField url={mcpUrl} />
              <StepList
                steps={[
                  "In Gemini, open Settings and choose Connectors (or Extensions / Custom MCP).",
                  "Choose Add custom MCP server and paste the Remote MCP Server URL above.",
                  "Leave OAuth authentication enabled. When prompted, sign in to DebugBundle and choose Read-only or Full management access plus which projects to allow.",
                  "Ask Gemini to investigate incidents, review security findings, or update alerts and health checks."
                ]}
              />
              <CopyableCodeBlock
                label="Gemini CLI (remote HTTP)"
                code={`gemini mcp add --transport http debugbundle ${mcpUrl}`}
              />
              <ManualOAuthClientDisclosure defaultName="Gemini" onClientCreated={onClientCreated} />
            </TabsContent>
          ) : null}

          {remoteEnabled ? (
            <TabsContent value="claude" className="flex flex-col gap-4">
              <RemoteMcpUrlField url={mcpUrl} />
              <StepList
                steps={[
                  "In Claude web or Claude Desktop, open Settings → Connectors.",
                  "Click Add custom connector and paste the Remote MCP Server URL above.",
                  "Click Connect to complete OAuth 2.1 sign-in and choose Read-only or Full management access plus your projects."
                ]}
              />
              <CopyableCodeBlock
                label="Claude Desktop (optional local stdio)"
                code={claudeDesktopLocalSnippet}
                language="json"
              />
              <ManualOAuthClientDisclosure defaultName="Claude" onClientCreated={onClientCreated} />
            </TabsContent>
          ) : null}

          {remoteEnabled ? (
            <TabsContent value="chatgpt" className="flex flex-col gap-4">
              <RemoteMcpUrlField url={mcpUrl} />
              {config.openai_mcp_enabled ? (
                <Notice title="Official DebugBundle plugin available">
                  <div className="flex flex-col gap-3">
                    <p>
                      For standard ChatGPT and Codex accounts, install the official DebugBundle
                      plugin directly from the ChatGPT directory (read-only, backed by{" "}
                      <code>{config.openai_mcp_url}</code>).
                    </p>
                    <div>
                      <Button asChild variant="outline" size="sm">
                        <a href={CHATGPT_PLUGIN_INSTALL_URL} target="_blank" rel="noreferrer">
                          Install DebugBundle in ChatGPT
                          <ExternalLinkIcon data-icon="inline-end" aria-hidden="true" />
                        </a>
                      </Button>
                    </div>
                  </div>
                </Notice>
              ) : null}
              <StepList
                steps={[
                  "If you prefer adding DebugBundle as a Custom MCP connector in ChatGPT Developer Mode, open Settings → Connectors → Create.",
                  "Paste the Remote MCP Server URL above and choose OAuth authentication.",
                  "Complete consent in DebugBundle to choose specific projects and Read-only or Full management scopes."
                ]}
              />
              <ManualOAuthClientDisclosure
                defaultName="ChatGPT Custom Connector"
                onClientCreated={onClientCreated}
              />
            </TabsContent>
          ) : null}

          <TabsContent value="claude-code" className="flex flex-col gap-4">
            {remoteEnabled ? (
              <CopyableCodeBlock
                label="Remote MCP (OAuth 2.1, read or full management)"
                code={`claude mcp add --transport http debugbundle ${mcpUrl}`}
              />
            ) : null}
            <CopyableCodeBlock
              label="Local stdio MCP (optional, includes local repo commands)"
              code={`claude mcp add debugbundle -- npx -y @debugbundle/mcp`}
            />
            <p className="text-sm text-muted-foreground">
              {remoteEnabled
                ? "Remote OAuth defaults to Read-only with opt-in Full management on consent. The local stdio server uses your saved "
                : "The local stdio server uses your saved "}
              <code>debugbundle login</code> credentials or a <code>DEBUGBUNDLE_MEMBER_TOKEN</code>{" "}
              environment variable.
            </p>
          </TabsContent>

          <TabsContent value="codex" className="flex flex-col gap-4">
            {remoteEnabled ? (
              <CopyableCodeBlock
                label="~/.codex/config.toml (remote OAuth 2.1)"
                code={codexRemoteSnippet}
              />
            ) : null}
            <CopyableCodeBlock
              label="~/.codex/config.toml (local stdio)"
              code={codexLocalSnippet}
            />
            {remoteEnabled ? (
              <p className="text-xs text-muted-foreground">
                Remote OAuth defaults to Read-only. Opt into Full management or specific projects
                during sign-in.
              </p>
            ) : null}
          </TabsContent>

          <TabsContent value="cursor-vscode" className="flex flex-col gap-4">
            {remoteEnabled ? (
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-sm font-medium">Connection mode</span>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-label="Editor MCP connection mode"
                  value={effectiveIdeMode}
                  onValueChange={(next) => {
                    if (next === "remote" || next === "local") setIdeMode(next);
                  }}
                >
                  <ToggleGroupItem value="remote">Remote OAuth (recommended)</ToggleGroupItem>
                  <ToggleGroupItem value="local">Local stdio</ToggleGroupItem>
                </ToggleGroup>
              </div>
            ) : null}
            <CopyableCodeBlock
              label="MCP config (Antigravity, .cursor/mcp.json, or .vscode/mcp.json)"
              code={ideSnippet}
              language="json"
            />
            {remoteEnabled && effectiveIdeMode === "remote" ? (
              <p className="text-xs text-muted-foreground">
                OAuth defaults to Read-only. Opt into Full management or specific projects during
                sign-in.
              </p>
            ) : null}
          </TabsContent>

          <TabsContent value="cli-rest" className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Choose the CLI in terminal-capable coding agents for lower prompt-token overhead (via{" "}
              <code>.agents/skills/debugbundle/</code>) and local repository setup, log processing,
              and source-map workflows.
            </p>
            <CopyableCodeBlock label="DebugBundle CLI quickstart" code={cliSnippet} />
            {remoteEnabled ? (
              <div className="flex flex-col gap-2">
                <CopyableCodeBlock
                  label="Direct Bearer auth for headless MCP clients (scoped member or agent token)"
                  code={bearerHeaderSnippet}
                />
                <p className="text-sm text-muted-foreground">
                  Remote MCP also accepts scoped <code>dbundle_mem_*</code> tokens and
                  single-project <code>dbundle_agent_*</code> tokens via HTTP Bearer auth. Project
                  ingestion tokens (<code>dbundle_proj_*</code>) are write-only and rejected.
                </p>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to="/access-tokens">Manage access tokens</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <a
                  href={`${resolveDocumentationUrl().replace(/\/+$/, "")}/mcp`}
                  target="_blank"
                  rel="noreferrer"
                >
                  MCP documentation
                  <ExternalLinkIcon data-icon="inline-end" aria-hidden="true" />
                </a>
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
