import { createHmac } from "node:crypto";
import { z } from "zod";
import {
  describeSecurityFinding,
  securityFindingTitle,
  type SecurityFinding,
  type SecuritySeverity
} from "../../shared-types/src/security-events.js";
import { sanitizeTelemetry } from "../../redaction/src/index.js";
import {
  escapeHtml,
  renderEmailButton,
  renderEmailLayout,
  renderEmailPanel,
  renderEmailParagraph,
  renderEmailSubheading,
  renderEmailTextLink
} from "../../email/src/email-layout.js";
import { assertAlertOutboundTarget, fetchGuardedOutbound } from "./alert-outbound-guard.js";
import type { AlertChannel } from "./types.js";

export type ClaimedSecurityDeliveryRow = {
  id: string;
  alert_id: string;
  project_id: string;
  project_name: string | null;
  organization_plan: string;
  finding_id: string;
  episode_number: number;
  channel: AlertChannel;
  destination_key: string;
  delivery_mode: "immediate" | "daily";
  attempts: number;
  rule_enabled: boolean;
  rule_config: Record<string, unknown>;
  signing_secret: string | null;
  service: string;
  environment: string;
  name: SecurityFinding["name"];
  action: string;
  severity: SecuritySeverity;
  status: SecurityFinding["status"];
  first_at: Date;
  last_at: Date;
  total: number;
  distinct_count: number;
  largest: number;
  reasons: string[];
  finding_eligible: boolean;
};

export const dashboardBaseSchema = z
  .string()
  .trim()
  .regex(/^https?:\/\//i)
  .url()
  .transform((value) => new URL(value))
  .refine((url) => !url.username && !url.password && !url.search && !url.hash)
  .transform((url) => url.origin + url.pathname.replace(/\/+$/, ""));

export function resolveSecurityDestinationKey(
  channel: AlertChannel,
  config: Record<string, unknown>
): string | null {
  if (channel === "email") {
    const raw = config["to"];
    if (typeof raw !== "string") return null;
    const normalized = raw.trim().toLowerCase();
    return normalized.length > 0 ? normalized : null;
  }
  if (channel === "slack") {
    const destId = config["slack_destination_id"];
    if (typeof destId === "string" && destId.trim().length > 0) {
      return `slack_dest:${destId.trim()}`;
    }
    const url = config["webhook_url"] ?? config["url"];
    return typeof url === "string" && url.trim().length > 0 ? url.trim() : null;
  }
  if (channel === "discord") {
    const url = config["webhook_url"] ?? config["url"];
    return typeof url === "string" && url.trim().length > 0 ? url.trim() : null;
  }
  const target = config["target_url"] ?? config["url"];
  return typeof target === "string" && target.trim().length > 0 ? target.trim() : null;
}

export function safeSecurityAlertPayload<T>(value: T): T {
  const sanitized = sanitizeTelemetry(value);
  if (!sanitized.ok) throw new Error("security_alert_payload_unsafe");
  return sanitized.value as T;
}

export function securityFindingUrl(dashboard: string, projectId: string, findingId: string): string {
  return `${dashboard}/projects/${projectId}/security/${findingId}`;
}

function severityLabel(severity: SecuritySeverity): string {
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

function discordSeverityColor(severity: SecuritySeverity): number {
  switch (severity) {
    case "critical":
      return 0xdc2626;
    case "high":
      return 0xea580c;
    case "medium":
      return 0xd97706;
    case "low":
      return 0x64748b;
  }
}

export async function postGuardedSecurityJson(input: {
  url: string;
  payload: Record<string, unknown>;
  signingSecret?: string;
  timeoutMs: number;
}): Promise<void> {
  try {
    assertAlertOutboundTarget(input.url);
  } catch {
    throw new Error("security_alert_target_blocked");
  }
  const serialized = JSON.stringify(safeSecurityAlertPayload(input.payload));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    const response = await fetchGuardedOutbound(input.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(input.signingSecret
          ? {
              "x-debugbundle-signature": `sha256=${createHmac("sha256", input.signingSecret).update(serialized).digest("hex")}`
            }
          : {})
      },
      body: serialized,
      signal: controller.signal
    });
    if (response.status >= 300 && response.status < 400) {
      throw new Error("security_alert_redirect_blocked");
    }
    if (!response.ok) {
      throw new Error(`security_alert_http_error_${response.status}`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("security_alert_timeout");
    }
    throw error instanceof Error ? error : new Error("security_alert_transport_error");
  } finally {
    controller.abort();
    clearTimeout(timer);
  }
}

export function renderSecurityEmailBatch(input: {
  rows: readonly ClaimedSecurityDeliveryRow[];
  dashboard: string;
  brandMarkUrl?: string;
}): { subject: string; text: string; html: string } {
  const first = input.rows[0]!;
  const projectLabel = first.project_name?.trim() || "your project";
  const daily = first.delivery_mode === "daily";

  if (input.rows.length === 1) {
    const title = securityFindingTitle(first);
    const summary = describeSecurityFinding(first);
    const link = securityFindingUrl(input.dashboard, first.project_id, first.finding_id);
    const scopeLine = `${first.service} · ${first.environment} · ${severityLabel(first.severity)}`;
    const subject = `[DebugBundle Security] ${severityLabel(first.severity)}: ${title} (${first.service})`;
    const text = [
      `${title} (${severityLabel(first.severity)})`,
      `Project: ${projectLabel}`,
      scopeLine,
      "",
      summary,
      "",
      `Review finding: ${link}`
    ].join("\n");
    const html = renderEmailLayout({
      title: `${title}`,
      ...(input.brandMarkUrl ? { brandMarkUrl: input.brandMarkUrl } : {}),
      bodyHtml:
        renderEmailParagraph(escapeHtml(summary)) +
        renderEmailPanel(
          `<p style="margin:0 0 6px;font-weight:600;">${escapeHtml(projectLabel)}</p>` +
            `<p style="margin:0;color:#57534e;font-size:14px;">${escapeHtml(scopeLine)}</p>`
        ) +
        renderEmailButton({ label: "Review security finding", url: link })
    });
    return { subject, text, html };
  }

  const subject = daily
    ? `[DebugBundle Security] Daily summary: ${input.rows.length} findings in ${projectLabel}`
    : `[DebugBundle Security] ${input.rows.length} findings in ${projectLabel}`;
  const textLines = [`${input.rows.length} security findings detected in ${projectLabel}:`, ""];
  const itemHtml: string[] = [];
  for (const row of input.rows) {
    const title = securityFindingTitle(row);
    const summary = describeSecurityFinding(row);
    const link = securityFindingUrl(input.dashboard, row.project_id, row.finding_id);
    const meta = `${severityLabel(row.severity)} · ${row.service} · ${row.environment}`;
    textLines.push(`- ${title} (${meta})`, `  ${summary}`, `  ${link}`, "");
    itemHtml.push(
      renderEmailPanel(
        `<p style="margin:0 0 4px;font-weight:600;">${escapeHtml(title)}</p>` +
          `<p style="margin:0 0 8px;color:#57534e;font-size:13px;">${escapeHtml(meta)}</p>` +
          `<p style="margin:0 0 8px;color:#57534e;font-size:14px;">${escapeHtml(summary)}</p>` +
          renderEmailTextLink({ label: "Review finding", url: link })
      )
    );
  }
  const overviewLink = `${input.dashboard}/projects/${first.project_id}/security`;
  textLines.push(`All findings: ${overviewLink}`);
  const html = renderEmailLayout({
    title: daily ? "Daily security summary" : "Security findings",
    ...(input.brandMarkUrl ? { brandMarkUrl: input.brandMarkUrl } : {}),
    bodyHtml:
      renderEmailSubheading(`${input.rows.length} security findings in ${projectLabel}`) +
      itemHtml.join("") +
      renderEmailButton({ label: "Open security tab", url: overviewLink })
  });
  return { subject, text: textLines.join("\n"), html };
}

export function buildSecuritySlackPayload(
  primary: ClaimedSecurityDeliveryRow,
  dashboard: string | null
): Record<string, unknown> {
  const title = securityFindingTitle(primary);
  const summary = describeSecurityFinding(primary);
  const link = dashboard ? securityFindingUrl(dashboard, primary.project_id, primary.finding_id) : null;
  return {
    text: `[DebugBundle Security] ${severityLabel(primary.severity)}: ${title} (${primary.service} · ${primary.environment})`,
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: `Security: ${title}`, emoji: false }
      },
      {
        type: "section",
        fields: [
          ...(primary.project_name
            ? [{ type: "mrkdwn", text: `*Project*\n${primary.project_name}` }]
            : []),
          { type: "mrkdwn", text: `*Severity*\n${severityLabel(primary.severity)}` },
          { type: "mrkdwn", text: `*Service*\n${primary.service}` },
          { type: "mrkdwn", text: `*Environment*\n${primary.environment}` }
        ]
      },
      { type: "section", text: { type: "mrkdwn", text: summary } },
      ...(link
        ? [
            {
              type: "actions",
              elements: [
                {
                  type: "button",
                  text: { type: "plain_text", text: "Review finding", emoji: false },
                  url: link
                }
              ]
            }
          ]
        : [])
    ]
  };
}

export function buildSecurityDiscordPayload(
  primary: ClaimedSecurityDeliveryRow,
  dashboard: string | null
): Record<string, unknown> {
  const title = securityFindingTitle(primary);
  const summary = describeSecurityFinding(primary);
  const link = dashboard ? securityFindingUrl(dashboard, primary.project_id, primary.finding_id) : null;
  return {
    content: `**[DebugBundle Security]** ${severityLabel(primary.severity)}: ${title} (${primary.service} · ${primary.environment})`,
    embeds: [
      {
        title,
        description: summary,
        ...(link ? { url: link } : {}),
        color: discordSeverityColor(primary.severity),
        fields: [
          ...(primary.project_name
            ? [{ name: "Project", value: primary.project_name, inline: true }]
            : []),
          { name: "Service", value: primary.service, inline: true },
          { name: "Environment", value: primary.environment, inline: true },
          { name: "Severity", value: severityLabel(primary.severity), inline: true }
        ]
      }
    ]
  };
}

export function buildSecurityWebhookPayload(
  primary: ClaimedSecurityDeliveryRow,
  dashboard: string | null
): Record<string, unknown> {
  const title = securityFindingTitle(primary);
  const summary = describeSecurityFinding(primary);
  const link = dashboard ? securityFindingUrl(dashboard, primary.project_id, primary.finding_id) : null;
  return {
    event: "security.finding",
    event_type: "security.finding",
    condition_type: "security_finding",
    project_id: primary.project_id,
    ...(primary.project_name ? { project_name: primary.project_name } : {}),
    finding_id: primary.finding_id,
    episode_count: primary.episode_number,
    name: primary.name,
    action: primary.action || null,
    severity: primary.severity,
    status: primary.status,
    title,
    summary,
    service: primary.service,
    environment: primary.environment,
    total: primary.total,
    distinct_count: primary.distinct_count,
    largest: primary.largest,
    reasons: primary.reasons,
    first_at: primary.first_at.toISOString(),
    last_at: primary.last_at.toISOString(),
    ...(link ? { dashboard_url: link } : {})
  };
}
