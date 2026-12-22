import { escapeHtml } from "./email-layout.js";

export type EmailSemanticTone = "neutral" | "positive" | "warning" | "destructive" | "info";

const TONE_PALETTE: Record<
  EmailSemanticTone,
  { bg: string; border: string; ink: string; accent: string }
> = {
  neutral: { bg: "#f5f5f4", border: "#e7e5e4", ink: "#44403c", accent: "#a8a29e" },
  positive: { bg: "#ecfdf5", border: "#a7f3d0", ink: "#065f46", accent: "#059669" },
  warning: { bg: "#fffbeb", border: "#fde68a", ink: "#92400e", accent: "#d97706" },
  destructive: { bg: "#fef2f2", border: "#fecaca", ink: "#991b1b", accent: "#dc2626" },
  info: { bg: "#eff6ff", border: "#bfdbfe", ink: "#1e40af", accent: "#2563eb" }
};

export interface EmailKpiTile {
  label: string;
  value: string;
  detail: string;
  tone: EmailSemanticTone;
  badge?: string | undefined;
  badgeTone?: EmailSemanticTone | undefined;
}

export function renderEmailPill(label: string, tone: EmailSemanticTone = "neutral"): string {
  const colors = TONE_PALETTE[tone];
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background-color:${colors.bg};border:1px solid ${colors.border};color:${colors.ink};font-size:11px;line-height:16px;font-weight:600;vertical-align:middle;">${escapeHtml(label)}</span>`;
}

export function renderEmailSectionHeading(title: string, subtitle?: string): string {
  const sub =
    subtitle === undefined
      ? ""
      : `<p style="margin:4px 0 0;color:#78716c;font-size:13px;line-height:19px;">${escapeHtml(subtitle)}</p>`;
  return `<div style="margin:22px 0 12px;padding-bottom:8px;border-bottom:1px solid #e7e5e4;"><h2 style="margin:0;color:#18181b;font-size:16px;line-height:22px;font-weight:700;">${escapeHtml(title)}</h2>${sub}</div>`;
}

export function renderEmailCallout(input: {
  title?: string | undefined;
  metaHtml?: string | undefined;
  bodyHtml: string;
  tone?: EmailSemanticTone | undefined;
}): string {
  const colors = TONE_PALETTE[input.tone ?? "neutral"];
  const meta =
    input.metaHtml === undefined ? "" : `<div style="margin:0 0 6px;">${input.metaHtml}</div>`;
  const title =
    input.title === undefined
      ? ""
      : `<p style="margin:0 0 4px;color:#18181b;font-size:15px;line-height:21px;font-weight:700;">${escapeHtml(input.title)}</p>`;
  return [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 12px;border-collapse:separate;border-spacing:0;background-color:${colors.bg};border:1px solid ${colors.border};border-left:3px solid ${colors.accent};border-radius:10px;">`,
    "<tr>",
    `<td style="padding:12px 14px;color:#292524;font-size:14px;line-height:21px;">${meta}${title}${input.bodyHtml}</td>`,
    "</tr>",
    "</table>"
  ].join("");
}

/** 2-column table KPI grid that renders cleanly across Gmail, Outlook, and mobile mail clients. */
export function renderEmailKpiGrid(tiles: EmailKpiTile[]): string {
  if (tiles.length === 0) return "";
  const rows: string[] = [];
  for (let index = 0; index < tiles.length; index += 2) {
    const pair = [tiles[index], tiles[index + 1]];
    const cells = pair
      .map((tile, col) => {
        const pad = col === 0 ? "padding:0 5px 10px 0;" : "padding:0 0 10px 5px;";
        if (!tile) {
          return `<td width="50%" style="width:50%;${pad}"></td>`;
        }
        const colors = TONE_PALETTE[tile.tone];
        const badgeHtml = tile.badge
          ? ` <span style="margin-left:4px;vertical-align:middle;">${renderEmailPill(tile.badge, tile.badgeTone ?? tile.tone)}</span>`
          : "";
        return [
          `<td width="50%" valign="top" style="width:50%;${pad}vertical-align:top;">`,
          `<table role="presentation" width="100%" height="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;height:100%;border-collapse:separate;border-spacing:0;background-color:#fafaf9;border:1px solid #e7e5e4;border-top:3px solid ${colors.accent};border-radius:10px;">`,
          "<tr>",
          `<td class="db-email-kpi-pad" valign="top" style="padding:11px 12px;vertical-align:top;">`,
          `<div style="color:#78716c;font-size:11px;line-height:15px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(tile.label)}</div>`,
          `<div style="margin-top:5px;color:#18181b;font-size:21px;line-height:26px;font-weight:700;"><span style="vertical-align:middle;">${escapeHtml(tile.value)}</span>${badgeHtml}</div>`,
          `<div style="margin-top:4px;color:#78716c;font-size:12px;line-height:17px;">${escapeHtml(tile.detail)}</div>`,
          "</td>",
          "</tr>",
          "</table>",
          "</td>"
        ].join("");
      })
      .join("");
    rows.push(`<tr>${cells}</tr>`);
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:4px 0 8px;border-collapse:collapse;">${rows.join("")}</table>`;
}

export function renderEmailCompactTable(input: {
  headers: Array<{ label: string; align?: "left" | "right" }>;
  rows: Array<Array<{ html: string; align?: "left" | "right"; bold?: boolean; muted?: boolean }>>;
}): string {
  const headerCells = input.headers
    .map(
      (header) =>
        `<th align="${header.align ?? "left"}" style="padding:7px 8px;background-color:#f5f5f4;border-bottom:1px solid #e7e5e4;color:#78716c;font-size:11px;line-height:15px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;text-align:${header.align ?? "left"};">${escapeHtml(header.label)}</th>`
    )
    .join("");
  const bodyRows = input.rows
    .map((cells, rowIdx) => {
      const border = rowIdx === input.rows.length - 1 ? "none" : "1px solid #e7e5e4";
      const tds = cells
        .map(
          (cell) =>
            `<td align="${cell.align ?? "left"}" style="padding:8px;border-bottom:${border};color:${cell.muted ? "#78716c" : "#18181b"};font-size:13px;line-height:19px;font-weight:${cell.bold ? "600" : "400"};text-align:${cell.align ?? "left"};vertical-align:top;word-break:break-word;">${cell.html}</td>`
        )
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");
  return [
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 12px;border-collapse:collapse;border:1px solid #e7e5e4;border-radius:10px;">',
    `<thead><tr>${headerCells}</tr></thead>`,
    `<tbody>${bodyRows}</tbody>`,
    "</table>"
  ].join("");
}
