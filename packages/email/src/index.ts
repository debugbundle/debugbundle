import {
  buildEmailBrandMarkUrl,
  escapeHtml,
  formatEmailDate,
  renderEmailButton,
  renderEmailKeyValueList,
  renderEmailLayout,
  renderEmailOrderedList,
  renderEmailPanel,
  renderEmailParagraph,
  renderEmailSubheading,
  renderEmailTextLink
} from "./email-layout.js";
import {
  formatAlertDigestPreheader,
  formatAlertPreheader,
  formatCount,
  formatPlural,
  formatWeeklyReportPreheader,
  titleCase
} from "./email-preheaders.js";

export {
  renderTrialStartedEmail,
  renderTrialEndingSoonEmail,
  renderTrialExpiredEmail,
  renderTrialConvertedEmail,
  renderPurchaseConfirmationEmail,
  renderRenewalSuccessEmail,
  renderPaymentFailureEmail,
  renderPaymentFailureReminderEmail,
  renderEntitlementDowngradeWarningEmail,
  renderEntitlementDowngradeConfirmationEmail,
  renderPlanChangeConfirmationEmail,
  renderCapacityQuantityChangeEmail
} from "./billing-emails.js";
export type {
  BillingEmailRendered,
  TrialStartedEmailInput,
  TrialEndingSoonEmailInput,
  TrialExpiredEmailInput,
  TrialConvertedEmailInput,
  PurchaseConfirmationInput,
  RenewalSuccessInput,
  PaymentFailureInput,
  PaymentFailureReminderInput,
  EntitlementDowngradeWarningInput,
  EntitlementDowngradeConfirmationInput,
  PlanChangeConfirmationInput,
  CapacityQuantityChangeInput
} from "./billing-emails.js";
export {
  renderAllowanceLimitReachedEmail,
  renderAllowanceWarning80Email,
  renderRetentionRotationNoticeEmail,
  renderWebhookAutoDisabledEmail
} from "./operational-emails.js";
export type {
  AllowanceThresholdEmailInput,
  OperationalEmailRendered,
  RetentionRotationNoticeEmailInput,
  WebhookAutoDisabledEmailInput
} from "./operational-emails.js";

export { EmailDeliveryError, type EmailMessage, type EmailTransport } from "./email-types.js";
export {
  createSesEmailTransport,
  createSesReportEmailTransport,
  ReportEmailTransportError,
  type ReportEmailTransport
} from "./ses-transport.js";

export interface WeeklyReportProjectInput {
  projectId: string;
  projectName: string;
  bundleCounts: {
    failure: number;
    improvement: number;
  };
  newIncidents: number;
  resolvedIncidents: number;
  openedIncidentsResolved: number;
  regressions: number;
  topSpikingIncidents: Array<{
    incident_id: string;
    title: string;
    occurrence_count: number;
    spike_detected_at: string;
  }>;
}

export interface WeeklyReportEmailInput {
  organizationName?: string;
  brandMarkUrl?: string | undefined;
  windowStart: string;
  windowEnd: string;
  projects: WeeklyReportProjectInput[];
}

export interface LegacyWeeklyReportEmailInput {
  projectId: string;
  projectName?: string;
  brandMarkUrl?: string | undefined;
  windowStart: string;
  windowEnd: string;
  bundleCounts: {
    failure: number;
    improvement: number;
  };
  newIncidents: number;
  resolvedIncidents?: number;
  openedIncidentsResolved?: number;
  regressions: number;
  topSpikingIncidents: Array<{
    incident_id: string;
    title: string;
    occurrence_count: number;
    spike_detected_at: string;
  }>;
}

export interface AlertEmailInput {
  conditionType: string;
  incidentId: string;
  summary?: string | null;
  projectName?: string | null;
  occurredAt: string;
  serviceName: string;
  environment: string;
  severity: "low" | "medium" | "high" | "critical";
  incidentUrl?: string | null;
  bundleUrl?: string | null;
  groupUrl?: string | null;
  brandMarkUrl?: string | undefined;
}

export interface AlertDigestEmailEntryInput extends AlertEmailInput {
  summary: string | null;
  conditionTypes?: string[];
}

const MAX_SLACK_INCIDENT_TITLE_LENGTH = 180;

function escapeSlackMrkdwn(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function formatTopSpikesText(input: WeeklyReportProjectInput["topSpikingIncidents"]): string {
  if (input.length === 0) {
    return "None";
  }

  return input
    .map(
      (incident, index) =>
        `${index + 1}. ${incident.title} (${formatCount(incident.occurrence_count, "occurrence")}, spike at ${formatEmailDate(incident.spike_detected_at)})`
    )
    .join("\n");
}

function normalizeWeeklyReportInput(
  input: WeeklyReportEmailInput | LegacyWeeklyReportEmailInput
): WeeklyReportEmailInput {
  if ("projects" in input) {
    return input;
  }

  return {
    brandMarkUrl: input.brandMarkUrl,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    projects: [
      {
        projectId: input.projectId,
        projectName: input.projectName ?? input.projectId,
        bundleCounts: input.bundleCounts,
        newIncidents: input.newIncidents,
        resolvedIncidents: input.resolvedIncidents ?? 0,
        openedIncidentsResolved: input.openedIncidentsResolved ?? 0,
        regressions: input.regressions,
        topSpikingIncidents: input.topSpikingIncidents
      }
    ]
  };
}

function formatOpenedIncidentOutcome(opened: number, resolved: number): string {
  if (opened === 1) {
    return resolved >= opened
      ? "you resolved the only incident opened this week."
      : "the only incident opened this week is still open.";
  }

  return resolved >= opened
    ? `you resolved all ${formatCount(opened, "incident")} opened this week.`
    : `you closed ${resolved} of the ${formatCount(opened, "incident")} opened this week.`;
}

function formatIncidentOutcome(project: WeeklyReportProjectInput): string {
  if (project.newIncidents === 0) {
    if (project.resolvedIncidents === 0) {
      return "No new incidents opened this week.";
    }

    return `You resolved ${formatCount(project.resolvedIncidents, "existing incident")} this week.`;
  }

  return titleCase(
    formatOpenedIncidentOutcome(project.newIncidents, project.openedIncidentsResolved)
  );
}

function formatWeeklyReportLead(projects: WeeklyReportProjectInput[]): string {
  if (projects.length === 0) {
    return "No project activity was reported this week.";
  }

  if (projects.length === 1) {
    return formatIncidentOutcome(projects[0]!);
  }

  const opened = projects.reduce((total, project) => total + project.newIncidents, 0);
  const openedResolved = projects.reduce(
    (total, project) => total + project.openedIncidentsResolved,
    0
  );
  const resolved = projects.reduce((total, project) => total + project.resolvedIncidents, 0);

  if (opened === 0) {
    return resolved === 0
      ? `${projects.length} projects had reportable activity and no new incidents opened this week.`
      : `Across ${projects.length} projects, you resolved ${formatCount(resolved, "existing incident")} this week.`;
  }

  return `Across ${projects.length} projects, ${formatOpenedIncidentOutcome(opened, openedResolved)}`;
}

function formatAlertConditionLabel(conditionType: string): string {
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

export function formatProductFromEmail(fromEmail: string, displayName = "DebugBundle"): string {
  const normalizedEmail = fromEmail.trim();
  const normalizedDisplayName = displayName.trim();

  if (normalizedDisplayName.length === 0 || normalizedEmail.includes("<")) {
    return normalizedEmail;
  }

  return `${normalizedDisplayName} <${normalizedEmail}>`;
}

export function renderEmailAuthCodeEmail(input: {
  code: string;
  appUrl?: string;
  expiresInMinutes: number;
  brandMarkUrl?: string | undefined;
}): { subject: string; text: string; html: string } {
  return {
    subject: "Your DebugBundle sign-in code",
    text: [
      "Use this code to continue with DebugBundle:",
      "",
      input.code,
      "",
      `This code expires in ${input.expiresInMinutes} minutes.`,
      "",
      ...(input.appUrl === undefined ? [] : [`Return to ${input.appUrl} to enter the code.`])
    ].join("\n"),
    html: renderEmailLayout({
      brandMarkUrl: input.brandMarkUrl ?? buildEmailBrandMarkUrl(input.appUrl),
      eyebrow: "Sign-in",
      title: "Your DebugBundle sign-in code",
      intro: "Use this code to continue with DebugBundle.",
      preheader: `Your sign-in code expires in ${input.expiresInMinutes} minutes.`,
      bodyHtml: [
        renderEmailPanel(
          [
            '<p style="margin:0;color:#78716c;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;text-align:center;">Verification code</p>',
            `<p style="margin:12px 0 0;color:#1c1917;font-size:32px;line-height:36px;font-weight:700;letter-spacing:0.18em;text-align:center;">${escapeHtml(input.code)}</p>`
          ].join("")
        ),
        renderEmailParagraph(`This code expires in ${input.expiresInMinutes} minutes.`),
        ...(input.appUrl === undefined
          ? []
          : [
              renderEmailButton({
                label: "Return to DebugBundle",
                url: input.appUrl
              })
            ])
      ].join("")
    })
  };
}

export function renderAccountDeletionOtpEmail(input: {
  code: string;
  settingsUrl?: string;
  expiresInMinutes: number;
  brandMarkUrl?: string | undefined;
}): { subject: string; text: string; html: string } {
  return {
    subject: "Your DebugBundle account deletion code",
    text: [
      "Use this code to confirm permanent deletion of your DebugBundle account:",
      "",
      input.code,
      "",
      `This code expires in ${input.expiresInMinutes} minutes.`,
      "",
      "If you did not request account deletion, do not share this code.",
      "",
      ...(input.settingsUrl === undefined
        ? []
        : [`Return to ${input.settingsUrl} to enter the code.`])
    ].join("\n"),
    html: renderEmailLayout({
      brandMarkUrl: input.brandMarkUrl ?? buildEmailBrandMarkUrl(input.settingsUrl),
      eyebrow: "Account deletion",
      title: "Your DebugBundle account deletion code",
      intro: "Use this code to confirm permanent deletion of your DebugBundle account.",
      preheader: `Your account deletion code expires in ${input.expiresInMinutes} minutes.`,
      bodyHtml: [
        renderEmailPanel(
          [
            '<p style="margin:0;color:#78716c;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;text-align:center;">Deletion code</p>',
            `<p style="margin:12px 0 0;color:#1c1917;font-size:32px;line-height:36px;font-weight:700;letter-spacing:0.18em;text-align:center;">${escapeHtml(input.code)}</p>`
          ].join("")
        ),
        renderEmailParagraph(`This code expires in ${input.expiresInMinutes} minutes.`),
        renderEmailParagraph("If you did not request account deletion, do not share this code."),
        ...(input.settingsUrl === undefined
          ? []
          : [
              renderEmailButton({
                label: "Return to account settings",
                url: input.settingsUrl
              })
            ])
      ].join("")
    })
  };
}

export function renderProjectInviteEmail(input: {
  acceptUrl: string;
  inviterName: string;
  projectName: string;
  brandMarkUrl?: string | undefined;
}): { subject: string; text: string; html: string } {
  return {
    subject: "A DebugBundle project was shared with you",
    text: [
      `${input.inviterName} shared "${input.projectName}" with you in DebugBundle.`,
      "",
      input.acceptUrl
    ].join("\n"),
    html: renderEmailLayout({
      brandMarkUrl: input.brandMarkUrl ?? buildEmailBrandMarkUrl(input.acceptUrl),
      eyebrow: "Project invite",
      title: `${input.projectName} was shared with you`,
      intro: `${escapeHtml(input.inviterName)} shared ${escapeHtml(input.projectName)} with you in DebugBundle. Open the invite link to accept access to the shared project.`,
      preheader: `${input.inviterName} invited you to ${input.projectName}.`,
      bodyHtml: [
        renderEmailButton({
          label: "Open invite",
          url: input.acceptUrl
        }),
        renderEmailParagraph(renderEmailTextLink({ label: input.acceptUrl, url: input.acceptUrl }))
      ].join("")
    })
  };
}

export function renderWeeklyReportEmail(
  input: WeeklyReportEmailInput | LegacyWeeklyReportEmailInput
): { subject: string; text: string; html: string } {
  const normalized = normalizeWeeklyReportInput(input);
  const projectCount = normalized.projects.length;
  const primaryProject = normalized.projects[0];
  const subject =
    projectCount === 1 && primaryProject !== undefined
      ? `DebugBundle weekly project digest for ${primaryProject.projectName}`
      : `DebugBundle weekly project digest for ${projectCount} projects`;
  const formattedWindow = `${formatEmailDate(normalized.windowStart)} to ${formatEmailDate(normalized.windowEnd)}`;
  const lead = formatWeeklyReportLead(normalized.projects);
  const preheader = formatWeeklyReportPreheader(normalized.projects, formattedWindow);
  const text = [
    lead,
    `Window: ${formattedWindow}`,
    "",
    ...normalized.projects.flatMap((project) => [
      `Project: ${project.projectName}`,
      `${formatPlural(project.bundleCounts.failure, "Failure bundle")}: ${project.bundleCounts.failure}`,
      `${formatPlural(project.bundleCounts.improvement, "Improvement bundle")}: ${project.bundleCounts.improvement}`,
      `${formatPlural(project.newIncidents, "New incident")}: ${project.newIncidents}`,
      `${formatPlural(project.resolvedIncidents, "Resolved incident")}: ${project.resolvedIncidents}`,
      `${formatPlural(project.openedIncidentsResolved, "Opened incident resolved", "Opened incidents resolved")}: ${project.openedIncidentsResolved}`,
      `${formatPlural(project.regressions, "Regression")}: ${project.regressions}`,
      `${formatPlural(project.topSpikingIncidents.length, "Top spiking incident")}:`,
      formatTopSpikesText(project.topSpikingIncidents),
      ""
    ])
  ]
    .join("\n")
    .trimEnd();
  const html = renderEmailLayout({
    brandMarkUrl: normalized.brandMarkUrl,
    eyebrow: "Weekly project digest",
    title: "DebugBundle weekly project digest",
    intro: `${escapeHtml(lead)} ${escapeHtml(formattedWindow)}.`,
    preheader,
    bodyHtml: [
      renderEmailKeyValueList([
        { label: "Window", valueHtml: escapeHtml(formattedWindow) },
        { label: formatPlural(projectCount, "Project"), valueHtml: projectCount.toString() }
      ]),
      ...normalized.projects.map((project) =>
        renderEmailPanel(
          [
            renderEmailSubheading(project.projectName),
            renderEmailParagraph(escapeHtml(formatIncidentOutcome(project))),
            renderEmailKeyValueList([
              { label: "Project", valueHtml: escapeHtml(project.projectName) },
              {
                label: formatPlural(project.bundleCounts.failure, "Failure bundle"),
                valueHtml: project.bundleCounts.failure.toString()
              },
              {
                label: formatPlural(project.bundleCounts.improvement, "Improvement bundle"),
                valueHtml: project.bundleCounts.improvement.toString()
              },
              {
                label: formatPlural(project.newIncidents, "New incident"),
                valueHtml: project.newIncidents.toString()
              },
              {
                label: formatPlural(project.resolvedIncidents, "Resolved incident"),
                valueHtml: project.resolvedIncidents.toString()
              },
              {
                label: formatPlural(project.regressions, "Regression"),
                valueHtml: project.regressions.toString()
              }
            ]),
            renderEmailSubheading(
              formatPlural(project.topSpikingIncidents.length, "Top spiking incident")
            ),
            project.topSpikingIncidents.length === 0
              ? renderEmailParagraph("None")
              : renderEmailOrderedList(
                  project.topSpikingIncidents.map(
                    (incident) =>
                      `<strong>${escapeHtml(incident.title)}</strong> (${formatCount(incident.occurrence_count, "occurrence")}, spike at ${escapeHtml(formatEmailDate(incident.spike_detected_at))})`
                  )
                )
          ].join("")
        )
      )
    ].join("")
  });

  return { subject, text, html };
}

export function renderAlertSlackMessage(input: AlertEmailInput): {
  text: string;
  blocks: Array<Record<string, unknown>>;
} {
  const headline = formatAlertHeadline(input.conditionType);
  const intro = formatAlertIntro(input.conditionType);
  const conditionLabel = formatAlertConditionLabel(input.conditionType);
  const severityLabel = titleCase(input.severity);
  const titleCharacters = Array.from(input.summary?.replace(/\s+/g, " ").trim() ?? "");
  const incidentTitle =
    titleCharacters.length > MAX_SLACK_INCIDENT_TITLE_LENGTH
      ? `${titleCharacters
          .slice(0, MAX_SLACK_INCIDENT_TITLE_LENGTH - 1)
          .join("")
          .trimEnd()}…`
      : titleCharacters.join("");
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
    `Incident ID: ${input.incidentId}`,
    `Detected at: ${input.occurredAt}`,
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
  const text = [
    formatAlertIntro(input.conditionType),
    "",
    `Alert: ${conditionLabel}`,
    ...(input.projectName === undefined || input.projectName === null
      ? []
      : [`Project: ${input.projectName}`]),
    `Service: ${input.serviceName}`,
    `Environment: ${input.environment}`,
    `Severity: ${severityLabel}`,
    `Incident ID: ${input.incidentId}`,
    `Detected at: ${detectedAt}`,
    ...(input.incidentUrl === undefined || input.incidentUrl === null
      ? []
      : ["", `Open incident: ${input.incidentUrl}`]),
    ...(input.bundleUrl === undefined || input.bundleUrl === null
      ? [``, "Use the incident ID above to inspect the bundle in DebugBundle."]
      : ["", `View bundle: ${input.bundleUrl}`])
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
      severity: input.severity
    }),
    bodyHtml: [
      renderEmailKeyValueList(
        [
          { label: "Alert", valueHtml: escapeHtml(conditionLabel) },
          ...(input.projectName === undefined || input.projectName === null
            ? []
            : [{ label: "Project", valueHtml: escapeHtml(input.projectName) }]),
          { label: "Service", valueHtml: escapeHtml(input.serviceName) },
          { label: "Environment", valueHtml: escapeHtml(input.environment) },
          { label: "Severity", valueHtml: escapeHtml(severityLabel) },
          { label: "Incident ID", valueHtml: escapeHtml(input.incidentId) },
          { label: "Detected at", valueHtml: escapeHtml(detectedAt) }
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

    if (existing === undefined) {
      groupedAlerts.set(alert.incidentId, {
        ...alert,
        conditionLabels
      });
      continue;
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
      `   Detected at: ${formatEmailDate(alert.occurredAt)}`,
      ...(alert.incidentUrl === undefined || alert.incidentUrl === null
        ? []
        : [`   Open incident: ${alert.incidentUrl}`]),
      ...(alert.bundleUrl === undefined || alert.bundleUrl === null
        ? []
        : [`   View bundle: ${alert.bundleUrl}`]),
      ""
    ])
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
    ...renderAlertDigestEmail(input),
    subject: `[DebugBundle Daily] ${input.totalIncidentCount} new unresolved incident${input.totalIncidentCount === 1 ? "" : "s"}`
  };
}

export { buildEmailBrandMarkUrl } from "./email-layout.js";
export { renderOrganizationAccessEmail } from "./organization-emails.js";
export { renderSmartReportEmail } from "./smart-report-email.js";
