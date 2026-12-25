import {
  buildEmailBrandMarkUrl,
  escapeHtml,
  formatEmailDate,
  renderEmailButton,
  renderEmailKeyValueList,
  renderEmailLayout,
  renderEmailPanel,
  renderEmailParagraph,
  renderEmailTextLink
} from "./email-layout.js";
import { formatAlertDigestPreheader, formatAlertPreheader, titleCase } from "./email-preheaders.js";

export const DEFAULT_MANAGE_NOISE_DOCS_URL = "https://debugbundle.com/docs/managing-noise";

export interface IncidentEmailNoiseManagementHint {
  dailyDigestUrl: string;
  manageNoiseDocsUrl?: string | undefined;
  mode?: "immediate" | "daily_digest" | undefined;
}

export interface AlertEmailInput {
  conditionType: string;
  incidentId: string;
  summary?: string | null;
  observedOn?: string | null;
  projectName?: string | null;
  occurredAt: string;
  serviceName: string;
  environment: string;
  severity: "low" | "medium" | "high" | "critical";
  deployVersion?: string | null;
  deployCommitSha?: string | null;
  minutesSinceDeploy?: number | null;
  cliInspectCommand?: string | null;
  incidentUrl?: string | null;
  bundleUrl?: string | null;
  groupUrl?: string | null;
  brandMarkUrl?: string | undefined;
  noiseManagementHint?: IncidentEmailNoiseManagementHint | null | undefined;
}

export interface AlertDigestEmailEntryInput extends AlertEmailInput {
  summary: string | null;
  conditionTypes?: string[];
}

const MAX_ALERT_INCIDENT_TITLE_LENGTH = 180;

function boundAlertIncidentTitle(summary: string | null | undefined): string {
  const titleCharacters = Array.from(summary?.replace(/\s+/g, " ").trim() ?? "");
  return titleCharacters.length > MAX_ALERT_INCIDENT_TITLE_LENGTH
    ? `${titleCharacters
        .slice(0, MAX_ALERT_INCIDENT_TITLE_LENGTH - 1)
        .join("")
        .trimEnd()}…`
    : titleCharacters.join("");
}

function cleanObservedOn(value: string | null | undefined): string | null {
  const cleaned = boundAlertIncidentTitle(value);
  return cleaned.length > 0 ? cleaned : null;
}

function formatDeployCorrelation(input: {
  deployVersion?: string | null;
  deployCommitSha?: string | null;
  minutesSinceDeploy?: number | null;
}): string | null {
  const version = input.deployVersion?.trim() || null;
  const sha = input.deployCommitSha?.trim() ? input.deployCommitSha.trim().slice(0, 7) : null;
  if (version === null && sha === null) {
    return null;
  }
  const parts = [
    version ?? sha,
    version !== null && sha !== null ? `(${sha})` : null,
    typeof input.minutesSinceDeploy === "number" && Number.isFinite(input.minutesSinceDeploy)
      ? `${input.minutesSinceDeploy}m before error`
      : null
  ].filter((part): part is string => part !== null);
  return parts.join(" ");
}

function escapeSlackMrkdwn(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function renderNoiseManagementFooterHtml(
  hint: IncidentEmailNoiseManagementHint | null | undefined
): string | undefined {
  if (hint === null || hint === undefined) {
    return undefined;
  }

  const docsUrl = hint.manageNoiseDocsUrl ?? DEFAULT_MANAGE_NOISE_DOCS_URL;
  const settingsLabel =
    hint.mode === "daily_digest" ? "Manage notification preferences" : "Enable daily digest";

  return [
    `<p style="margin:0 0 10px;color:#57534e;font-size:13px;line-height:20px;">Receiving too many noisy incidents? ${renderEmailTextLink({ label: settingsLabel, url: hint.dailyDigestUrl })} or ${renderEmailTextLink({ label: "Learn how to manage noise", url: docsUrl })}.</p>`,
    '<p style="margin:0;color:#78716c;font-size:13px;line-height:20px;">This is an automated email from DebugBundle.</p>'
  ].join("");
}

function renderNoiseManagementFooterText(
  hint: IncidentEmailNoiseManagementHint | null | undefined
): string[] {
  if (hint === null || hint === undefined) {
    return [];
  }

  const docsUrl = hint.manageNoiseDocsUrl ?? DEFAULT_MANAGE_NOISE_DOCS_URL;
  const settingsLabel =
    hint.mode === "daily_digest" ? "Manage notification preferences" : "Enable daily digest";

  return [
    "",
    `Receiving too many noisy incidents? ${settingsLabel} (${hint.dailyDigestUrl}) or Learn how to manage noise (${docsUrl}).`
  ];
}

export function formatAlertConditionLabel(conditionType: string): string {
  switch (conditionType) {
    case "new_incident":
      return "New incident";
    case "incident_regressed":
      return "Incident regressed";
    case "regression_after_deploy":
      return "Regression after deploy";
    case "error_spike":
      return "Error spike";
    case "severity_threshold":
      return "Severity threshold reached";
    case "security_finding":
      return "Security finding";
    default:
      return "Alert triggered";
  }
}

function formatAlertSubject(conditionType: string): string {
  switch (conditionType) {
    case "new_incident":
      return "[DebugBundle Alert] A new incident was detected";
    case "incident_regressed":
      return "[DebugBundle Alert] A resolved incident regressed";
    case "regression_after_deploy":
      return "[DebugBundle Alert] A regression was detected after deploy";
    case "error_spike":
      return "[DebugBundle Alert] An incident spike was detected";
    case "severity_threshold":
      return "[DebugBundle Alert] An incident crossed the severity threshold";
    case "security_finding":
      return "[DebugBundle Alert] A security finding was detected";
    default:
      return "[DebugBundle Alert] An alert was triggered";
  }
}

function formatAlertIntro(conditionType: string): string {
  switch (conditionType) {
    case "new_incident":
      return "DebugBundle detected a new incident that matched your alert rule.";
    case "incident_regressed":
      return "DebugBundle detected a regression for an incident that had previously been resolved.";
    case "regression_after_deploy":
      return "DebugBundle detected a regression after a recent deploy.";
    case "error_spike":
      return "DebugBundle detected an incident spike that matched your alert rule.";
    case "severity_threshold":
      return "DebugBundle detected an incident that crossed your configured severity threshold.";
    case "security_finding":
      return "DebugBundle detected an application security finding that matched your alert rule.";
    default:
      return "DebugBundle triggered an alert that matched your configured rule.";
  }
}

function formatAlertHeadline(conditionType: string): string {
  return formatAlertSubject(conditionType).replace("[DebugBundle Alert] ", "");
}

export function renderAlertSlackMessage(input: AlertEmailInput): {
  text: string;
  blocks: Array<Record<string, unknown>>;
} {
  const headline = formatAlertHeadline(input.conditionType);
  const intro = formatAlertIntro(input.conditionType);
  const conditionLabel = formatAlertConditionLabel(input.conditionType);
  const severityLabel = titleCase(input.severity);
  const incidentTitle = boundAlertIncidentTitle(input.summary);
  const observedOn = cleanObservedOn(input.observedOn);
  const deployCorrelation = formatDeployCorrelation(input);
  const cliCommand = input.cliInspectCommand?.trim() || null;
  const escapedIncidentTitle = escapeSlackMrkdwn(incidentTitle);
  const titleLine = incidentTitle.length === 0 ? "" : `*Incident:* ${escapedIncidentTitle}\n`;
  const linkParts = [
    ...(input.incidentUrl === undefined || input.incidentUrl === null
      ? []
      : [`<${input.incidentUrl}|Open incident>`]),
    ...(input.bundleUrl === undefined || input.bundleUrl === null
      ? []
      : [`<${input.bundleUrl}|View bundle JSON>`])
  ];

  const text = [
    `[DebugBundle Alert] ${headline}${incidentTitle.length === 0 ? "" : `: ${escapedIncidentTitle}`}`,
    `Alert: ${conditionLabel}`,
    ...(input.projectName === undefined || input.projectName === null
      ? []
      : [`Project: ${input.projectName}`]),
    `Service: ${input.serviceName}`,
    `Environment: ${input.environment}`,
    `Severity: ${severityLabel}`,
    ...(observedOn === null ? [] : [`Observed on: ${escapeSlackMrkdwn(observedOn)}`]),
    ...(deployCorrelation === null ? [] : [`Deploy: ${escapeSlackMrkdwn(deployCorrelation)}`]),
    `Incident ID: ${input.incidentId}`,
    `Detected at: ${input.occurredAt}`,
    ...(cliCommand === null ? [] : [`CLI: ${cliCommand}`]),
    ...(input.incidentUrl === undefined || input.incidentUrl === null
      ? []
      : [`Open incident: ${input.incidentUrl}`]),
    ...(input.bundleUrl === undefined || input.bundleUrl === null
      ? []
      : [`View bundle: ${input.bundleUrl}`])
  ].join("\n");

  const detailFields = [
    {
      type: "mrkdwn",
      text: `*Alert*\n${escapeSlackMrkdwn(conditionLabel)}`
    },
    ...(input.projectName === undefined || input.projectName === null
      ? []
      : [
          {
            type: "mrkdwn",
            text: `*Project*\n${escapeSlackMrkdwn(input.projectName)}`
          }
        ]),
    {
      type: "mrkdwn",
      text: `*Severity*\n${escapeSlackMrkdwn(severityLabel)}`
    },
    {
      type: "mrkdwn",
      text: `*Service*\n${escapeSlackMrkdwn(input.serviceName)}`
    },
    {
      type: "mrkdwn",
      text: `*Environment*\n${escapeSlackMrkdwn(input.environment)}`
    },
    ...(observedOn === null
      ? []
      : [
          {
            type: "mrkdwn",
            text: `*Observed on*\n${escapeSlackMrkdwn(observedOn)}`
          }
        ]),
    ...(deployCorrelation === null
      ? []
      : [
          {
            type: "mrkdwn",
            text: `*Deploy*\n${escapeSlackMrkdwn(deployCorrelation)}`
          }
        ]),
    {
      type: "mrkdwn",
      text: `*Incident ID*\n${escapeSlackMrkdwn(input.incidentId)}`
    },
    {
      type: "mrkdwn",
      text: `*Detected at*\n${escapeSlackMrkdwn(input.occurredAt)}`
    }
  ];
  const detailBlocks: Array<Record<string, unknown>> = [];
  // Separate sections give each two-column row Slack's native spacing.
  for (let index = 0; index < detailFields.length; index += 2) {
    detailBlocks.push({ type: "section", fields: detailFields.slice(index, index + 2) });
  }

  const blocks: Array<Record<string, unknown>> = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*:rotating_light: ${escapeSlackMrkdwn(headline)}*\n${titleLine}${escapeSlackMrkdwn(intro)}`
      }
    },
    ...detailBlocks,
    ...(linkParts.length === 0
      ? []
      : [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: linkParts.join(" • ")
            }
          }
        ])
  ];

  return {
    text,
    blocks
  };
}

export function renderAlertEmail(input: AlertEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = formatAlertSubject(input.conditionType);
  const conditionLabel = formatAlertConditionLabel(input.conditionType);
  const severityLabel = titleCase(input.severity);
  const detectedAt = formatEmailDate(input.occurredAt);
  const incidentTitle = boundAlertIncidentTitle(input.summary);
  const observedOn = cleanObservedOn(input.observedOn);
  const deployCorrelation = formatDeployCorrelation(input);
  const cliCommand = input.cliInspectCommand?.trim() || null;
  const footerHtml = renderNoiseManagementFooterHtml(input.noiseManagementHint);
  const text = [
    formatAlertIntro(input.conditionType),
    "",
    `Alert: ${conditionLabel}`,
    ...(incidentTitle.length === 0 ? [] : [`Incident: ${incidentTitle}`]),
    ...(input.projectName === undefined || input.projectName === null
      ? []
      : [`Project: ${input.projectName}`]),
    `Service: ${input.serviceName}`,
    `Environment: ${input.environment}`,
    `Severity: ${severityLabel}`,
    ...(observedOn === null ? [] : [`Observed on: ${observedOn}`]),
    ...(deployCorrelation === null ? [] : [`Deploy: ${deployCorrelation}`]),
    `Incident ID: ${input.incidentId}`,
    `Detected at: ${detectedAt}`,
    ...(cliCommand === null ? [] : [`Inspect via CLI: ${cliCommand}`]),
    ...(input.incidentUrl === undefined || input.incidentUrl === null
      ? []
      : ["", `Open incident: ${input.incidentUrl}`]),
    ...(input.bundleUrl === undefined || input.bundleUrl === null
      ? [``, "Use the incident ID above to inspect the bundle in DebugBundle."]
      : ["", `View bundle: ${input.bundleUrl}`]),
    ...renderNoiseManagementFooterText(input.noiseManagementHint)
  ].join("\n");
  const html = renderEmailLayout({
    brandMarkUrl:
      input.brandMarkUrl ?? buildEmailBrandMarkUrl(input.incidentUrl ?? input.bundleUrl),
    eyebrow: "Alert",
    title: formatAlertHeadline(input.conditionType),
    intro: formatAlertIntro(input.conditionType),
    preheader: formatAlertPreheader({
      conditionLabel,
      environment: input.environment,
      occurredAt: input.occurredAt,
      projectName: input.projectName,
      serviceName: input.serviceName,
      severity: input.severity,
      ...(incidentTitle.length === 0 ? {} : { summary: incidentTitle })
    }),
    ...(footerHtml === undefined ? {} : { footerHtml }),
    bodyHtml: [
      ...(incidentTitle.length === 0
        ? []
        : [
            `<p class="db-email-alert-summary" style="margin:0 0 14px;color:#1c1917;font-size:16px;line-height:24px;font-weight:600;word-wrap:break-word;word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(incidentTitle)}</p>`
          ]),
      renderEmailKeyValueList(
        [
          { label: "Alert", valueHtml: escapeHtml(conditionLabel) },
          ...(input.projectName === undefined || input.projectName === null
            ? []
            : [{ label: "Project", valueHtml: escapeHtml(input.projectName) }]),
          { label: "Service", valueHtml: escapeHtml(input.serviceName) },
          { label: "Environment", valueHtml: escapeHtml(input.environment) },
          { label: "Severity", valueHtml: escapeHtml(severityLabel) },
          ...(observedOn === null
            ? []
            : [{ label: "Observed on", valueHtml: escapeHtml(observedOn) }]),
          ...(deployCorrelation === null
            ? []
            : [{ label: "Deploy", valueHtml: escapeHtml(deployCorrelation) }]),
          { label: "Incident ID", valueHtml: escapeHtml(input.incidentId) },
          { label: "Detected at", valueHtml: escapeHtml(detectedAt) },
          ...(cliCommand === null
            ? []
            : [{ label: "CLI", valueHtml: `<code>${escapeHtml(cliCommand)}</code>` }])
        ],
        { fixedLayout: true }
      ),
      ...(input.incidentUrl === undefined || input.incidentUrl === null
        ? []
        : [
            renderEmailButton({
              label: "Open incident in DebugBundle",
              url: input.incidentUrl
            })
          ]),
      ...(input.bundleUrl === undefined || input.bundleUrl === null
        ? [renderEmailParagraph("Use the incident ID above to inspect the bundle in DebugBundle.")]
        : [
            renderEmailParagraph(
              renderEmailTextLink({ label: "View bundle JSON", url: input.bundleUrl })
            )
          ])
    ].join("")
  });

  return { subject, text, html };
}

export function renderAlertDigestEmail(input: {
  alerts: AlertDigestEmailEntryInput[];
  brandMarkUrl?: string | undefined;
  totalIncidentCount?: number;
  allIncidentsUrl?: string;
  noiseManagementHint?: IncidentEmailNoiseManagementHint | null | undefined;
}): { subject: string; text: string; html: string } {
  const groupedAlerts = new Map<
    string,
    AlertDigestEmailEntryInput & {
      conditionLabels: string[];
    }
  >();

  for (const alert of input.alerts.slice(0, 25)) {
    const existing = groupedAlerts.get(alert.incidentId);
    const conditionLabels = [
      ...new Set((alert.conditionTypes ?? [alert.conditionType]).map(formatAlertConditionLabel))
    ];
    const entryObservedOn = cleanObservedOn(alert.observedOn);

    if (existing === undefined) {
      groupedAlerts.set(alert.incidentId, {
        ...alert,
        observedOn: entryObservedOn,
        conditionLabels
      });
      continue;
    }

    // Omit occurrence-specific context if merged digest items disagree across occurrences.
    if (existing.observedOn !== entryObservedOn) {
      existing.observedOn = null;
    }

    for (const conditionLabel of conditionLabels) {
      if (!existing.conditionLabels.includes(conditionLabel))
        existing.conditionLabels.push(conditionLabel);
    }
  }

  const alerts = Array.from(groupedAlerts.values());
  const incidentCount = Math.max(alerts.length, input.totalIncidentCount ?? alerts.length);
  const omittedCount = incidentCount - alerts.length;
  const omittedText =
    omittedCount > 0 ? `${omittedCount} more incidents are available in DebugBundle.` : null;
  const subject =
    incidentCount === 1
      ? "[DebugBundle Alerts] 1 incident matched your alerts"
      : `[DebugBundle Alerts] ${incidentCount} incidents matched your alerts`;
  const footerHtml = renderNoiseManagementFooterHtml(input.noiseManagementHint);

  const text = [
    incidentCount === 1
      ? "DebugBundle batched 1 incident into this alert digest."
      : `DebugBundle batched ${incidentCount} incidents into this alert digest.`,
    ...(omittedText === null
      ? []
      : [
          omittedText,
          ...(input.allIncidentsUrl === undefined
            ? []
            : [`Review all incidents: ${input.allIncidentsUrl}`])
        ]),
    "",
    ...alerts.flatMap((alert, index) => [
      `${index + 1}. ${alert.summary ?? "Alert triggered"}`,
      `   Incident ID: ${alert.incidentId}`,
      ...(alert.projectName === undefined || alert.projectName === null
        ? []
        : [`   Project: ${alert.projectName}`]),
      `   Alerts: ${alert.conditionLabels.join(", ")}`,
      `   Service: ${alert.serviceName}`,
      `   Environment: ${alert.environment}`,
      `   Severity: ${titleCase(alert.severity)}`,
      ...(alert.observedOn === undefined || alert.observedOn === null
        ? []
        : [`   Observed on: ${alert.observedOn}`]),
      `   Detected at: ${formatEmailDate(alert.occurredAt)}`,
      ...(alert.incidentUrl === undefined || alert.incidentUrl === null
        ? []
        : [`   Open incident: ${alert.incidentUrl}`]),
      ...(alert.bundleUrl === undefined || alert.bundleUrl === null
        ? []
        : [`   View bundle: ${alert.bundleUrl}`]),
      ""
    ]),
    ...renderNoiseManagementFooterText(input.noiseManagementHint)
  ]
    .join("\n")
    .trimEnd();

  const html = renderEmailLayout({
    brandMarkUrl:
      input.brandMarkUrl ?? buildEmailBrandMarkUrl(alerts[0]?.incidentUrl ?? alerts[0]?.bundleUrl),
    eyebrow: "Alert digest",
    title: "DebugBundle alert digest",
    intro:
      incidentCount === 1
        ? "DebugBundle batched 1 incident into this alert digest."
        : `DebugBundle batched ${incidentCount} incidents into this alert digest.`,
    preheader: formatAlertDigestPreheader(alerts, incidentCount),
    ...(footerHtml === undefined ? {} : { footerHtml }),
    bodyHtml: [
      ...(omittedText === null
        ? []
        : [
            renderEmailParagraph(
              input.allIncidentsUrl === undefined
                ? omittedText
                : `${escapeHtml(omittedText)} ${renderEmailTextLink({ label: "Review all incidents", url: input.allIncidentsUrl })}`
            )
          ]),
      ...alerts.map((alert, index) =>
        renderEmailPanel(
          [
            `<p class="db-email-alert-summary" style="margin:0 0 14px;color:#1c1917;font-size:16px;line-height:24px;font-weight:600;word-wrap:break-word;word-break:break-word;overflow-wrap:anywhere;">${index + 1}. ${escapeHtml(alert.summary ?? "Alert triggered")}</p>`,
            renderEmailKeyValueList(
              [
                { label: "Incident ID", valueHtml: escapeHtml(alert.incidentId) },
                ...(alert.projectName === undefined || alert.projectName === null
                  ? []
                  : [{ label: "Project", valueHtml: escapeHtml(alert.projectName) }]),
                { label: "Alerts", valueHtml: escapeHtml(alert.conditionLabels.join(", ")) },
                { label: "Service", valueHtml: escapeHtml(alert.serviceName) },
                { label: "Environment", valueHtml: escapeHtml(alert.environment) },
                { label: "Severity", valueHtml: escapeHtml(titleCase(alert.severity)) },
                ...(alert.observedOn === undefined || alert.observedOn === null
                  ? []
                  : [{ label: "Observed on", valueHtml: escapeHtml(alert.observedOn) }]),
                { label: "Detected at", valueHtml: escapeHtml(formatEmailDate(alert.occurredAt)) }
              ],
              { fixedLayout: true }
            ),
            ...(alert.incidentUrl === undefined || alert.incidentUrl === null
              ? []
              : [
                  renderEmailButton({
                    label: "Open incident in DebugBundle",
                    url: alert.incidentUrl
                  })
                ]),
            ...(alert.bundleUrl === undefined || alert.bundleUrl === null
              ? []
              : [
                  renderEmailParagraph(
                    renderEmailTextLink({ label: "View bundle JSON", url: alert.bundleUrl })
                  )
                ])
          ].join("")
        )
      )
    ].join("")
  });

  return { subject, text, html };
}

/** Keep daily delivery and the local review catalog on the same email rendering path. */
export function renderDailyIncidentDigestEmail(
  input: Parameters<typeof renderAlertDigestEmail>[0] & { totalIncidentCount: number }
): ReturnType<typeof renderAlertDigestEmail> {
  return {
    ...renderAlertDigestEmail({
      ...input,
      ...(input.noiseManagementHint === undefined || input.noiseManagementHint === null
        ? {}
        : {
            noiseManagementHint: {
              ...input.noiseManagementHint,
              mode: input.noiseManagementHint.mode ?? "daily_digest"
            }
          })
    }),
    subject: `[DebugBundle Daily] ${input.totalIncidentCount} new unresolved incident${input.totalIncidentCount === 1 ? "" : "s"}`
  };
}
