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
  renderEmailCallout,
  renderEmailKpiGrid,
  renderEmailPill
} from "./email-report-primitives.js";
import {
  formatCount,
  formatPlural,
  formatWeeklyReportPreheader,
  titleCase
} from "./email-preheaders.js";
export {
  DEFAULT_MANAGE_NOISE_DOCS_URL,
  formatAlertConditionLabel,
  renderAlertDigestEmail,
  renderAlertEmail,
  renderAlertSlackMessage,
  renderDailyIncidentDigestEmail
} from "./alert-emails.js";
export type {
  AlertDigestEmailEntryInput,
  AlertEmailInput,
  IncidentEmailNoiseManagementHint
} from "./alert-emails.js";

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
  const totalNew = normalized.projects.reduce((sum, item) => sum + item.newIncidents, 0);
  const totalResolved = normalized.projects.reduce((sum, item) => sum + item.resolvedIncidents, 0);
  const totalRegressions = normalized.projects.reduce((sum, item) => sum + item.regressions, 0);
  const totalBundles = normalized.projects.reduce(
    (sum, item) => sum + item.bundleCounts.failure + item.bundleCounts.improvement,
    0
  );
  const summaryKpiHtml =
    projectCount > 0
      ? renderEmailKpiGrid([
          {
            label: formatPlural(totalNew, "New incident"),
            value: totalNew.toString(),
            detail:
              projectCount === 1 ? "Opened during this week" : `Across ${projectCount} projects`,
            tone: totalNew === 0 ? "positive" : "neutral"
          },
          {
            label: formatPlural(totalResolved, "Resolved incident"),
            value: totalResolved.toString(),
            detail: "Closed during this week",
            tone: totalResolved > 0 ? "positive" : "neutral"
          },
          {
            label: formatPlural(totalRegressions, "Regression"),
            value: totalRegressions.toString(),
            detail: totalRegressions > 0 ? "Reopened after resolution" : "No regressions recorded",
            tone: totalRegressions > 0 ? "destructive" : "positive"
          },
          {
            label: formatPlural(totalBundles, "Bundle captured", "Bundles captured"),
            value: totalBundles.toString(),
            detail: "Failure + improvement bundles",
            tone: "info"
          }
        ])
      : "";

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
      summaryKpiHtml,
      ...normalized.projects.map((project) =>
        renderEmailPanel(
          [
            `<div style="margin:0 0 6px;">${renderEmailPill("Project", "neutral")}${project.regressions > 0 ? ` ${renderEmailPill(`${project.regressions} ${formatPlural(project.regressions, "regression")}`, "destructive")}` : project.newIncidents === 0 ? ` ${renderEmailPill("Quiet week", "positive")}` : ""}</div>`,
            renderEmailSubheading(project.projectName),
            renderEmailCallout({
              bodyHtml: `<p style="margin:0;">${escapeHtml(formatIncidentOutcome(project))}</p>`,
              tone:
                project.newIncidents === 0 ||
                project.openedIncidentsResolved >= project.newIncidents
                  ? "positive"
                  : project.openedIncidentsResolved === 0
                    ? "warning"
                    : "info"
            }),
            renderEmailKeyValueList([
              {
                label: formatPlural(project.bundleCounts.failure, "Failure bundle"),
                valueHtml: `<strong>${project.bundleCounts.failure.toString()}</strong>`
              },
              {
                label: formatPlural(project.bundleCounts.improvement, "Improvement bundle"),
                valueHtml: `<strong>${project.bundleCounts.improvement.toString()}</strong>`
              },
              {
                label: formatPlural(project.newIncidents, "New incident"),
                valueHtml: `<strong>${project.newIncidents.toString()}</strong>`
              },
              {
                label: formatPlural(project.resolvedIncidents, "Resolved incident"),
                valueHtml: `<strong>${project.resolvedIncidents.toString()}</strong>`
              },
              {
                label: formatPlural(project.regressions, "Regression"),
                valueHtml:
                  project.regressions > 0
                    ? renderEmailPill(project.regressions.toString(), "destructive")
                    : `<strong>${project.regressions.toString()}</strong>`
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

export { buildEmailBrandMarkUrl } from "./email-layout.js";
export { renderOrganizationAccessEmail } from "./organization-emails.js";
export { renderSmartReportEmail } from "./smart-report-email.js";
