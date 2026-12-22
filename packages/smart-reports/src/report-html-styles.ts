/** Embedded, script-free editorial stylesheet for standalone HTML report exports
 * and browser printing. Uses zero external fonts, remote URLs, or scripts. */
export const REPORT_HTML_STYLES = `
:root {
  color-scheme: light;
  --bg: #f5f5f4;
  --surface: #ffffff;
  --surface-subtle: #fafaf9;
  --border: #e7e5e4;
  --border-strong: #d6d3d1;
  --ink: #18181b;
  --ink-secondary: #44403c;
  --ink-muted: #78716c;
  --pos-bg: #ecfdf5;
  --pos-border: #a7f3d0;
  --pos-ink: #065f46;
  --warn-bg: #fffbeb;
  --warn-border: #fde68a;
  --warn-ink: #92400e;
  --dest-bg: #fef2f2;
  --dest-border: #fecaca;
  --dest-ink: #991b1b;
  --info-bg: #eff6ff;
  --info-border: #bfdbfe;
  --info-ink: #1e40af;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 28px 16px 56px;
  background: var(--bg);
  color: var(--ink);
  font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--ink); text-underline-offset: 3px; }
a:hover { opacity: 0.8; }
.skip {
  position: absolute;
  left: -9999px;
}
.skip:focus {
  position: static;
  display: inline-block;
  margin-bottom: 12px;
  padding: 6px 10px;
  background: var(--ink);
  color: #ffffff;
  border-radius: 6px;
}
.shell {
  max-width: 920px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 24px;
}
.hero {
  border-top: 4px solid var(--ink);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.brand-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.brand-mark {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.brand-dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  background: var(--ink);
  display: inline-block;
}
.pill-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
h1 {
  margin: 0;
  font-size: 26px;
  line-height: 1.22;
  letter-spacing: -0.02em;
  overflow-wrap:anywhere;
}
h2 {
  margin: 0 0 4px;
  font-size: 17px;
  line-height: 1.3;
  letter-spacing: -0.01em;
}
h3 {
  margin: 0;
  font-size: 15px;
  line-height: 1.35;
  overflow-wrap:anywhere;
}
p { margin: 0; overflow-wrap:anywhere; }
.meta {
  color: var(--ink-muted);
  font-size: 13px;
  line-height: 1.5;
}
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.kpi-tile {
  background: var(--surface);
  border: 1px solid var(--border);
  border-top-width: 3px;
  border-radius: 12px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  break-inside:avoid;
}
.kpi-tile.tone-positive { border-top-color: var(--pos-ink); }
.kpi-tile.tone-warning { border-top-color: var(--warn-ink); }
.kpi-tile.tone-destructive { border-top-color: var(--dest-ink); }
.kpi-tile.tone-info { border-top-color: var(--info-ink); }
.kpi-tile.tone-neutral { border-top-color: var(--border-strong); }
.kpi-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-muted);
}
.kpi-value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}
.kpi-detail {
  font-size: 12px;
  color: var(--ink-muted);
  line-height: 1.4;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  border: 1px solid transparent;
  white-space: nowrap;
}
.tone-neutral { background: var(--surface-subtle); border-color: var(--border); color: var(--ink-secondary); }
.tone-positive { background: var(--pos-bg); border-color: var(--pos-border); color: var(--pos-ink); }
.tone-warning { background: var(--warn-bg); border-color: var(--warn-border); color: var(--warn-ink); }
.tone-destructive { background: var(--dest-bg); border-color: var(--dest-border); color: var(--dest-ink); }
.tone-info { background: var(--info-bg); border-color: var(--info-border); color: var(--info-ink); }
.callout {
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-left: 3px solid var(--ink);
  border-radius: 10px;
  padding: 14px 16px;
}
.callout.tone-warning {
  background: var(--warn-bg);
  border-color: var(--warn-border);
  border-left-color: var(--warn-ink);
}
.callout.tone-info {
  background: var(--info-bg);
  border-color: var(--info-border);
  border-left-color: var(--info-ink);
}
.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}
.two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.priority-card {
  border: 1px solid var(--border);
  border-left: 3px solid var(--ink);
  border-radius: 10px;
  padding: 14px 16px;
  background: var(--surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
  break-inside:avoid;
}
.priority-card.tone-destructive { border-left-color: var(--dest-ink); background: #fffafa; }
.priority-card.tone-warning { border-left-color: var(--warn-ink); background: #fffdf7; }
.priority-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--ink);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.item-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.item-row {
  padding: 11px 0;
  border-bottom: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 5px;
  break-inside:avoid;
}
.item-row:first-child { padding-top: 0; }
.item-row:last-child { padding-bottom: 0; border-bottom: none; }
.cites {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: 6px;
  vertical-align: baseline;
}
.cite {
  display: inline-block;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  color: var(--ink-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 17px;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
}
.cite:hover {
  border-color: var(--ink);
  color: var(--ink);
}
.project-card {
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--surface);
  break-inside:avoid;
}
.project-head {
  background: var(--surface-subtle);
  border-bottom: 1px solid var(--border);
  padding: 14px 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.project-body {
  padding: 14px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.table-wrap { overflow-x: auto; }
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
th, td {
  border-bottom: 1px solid var(--border);
  padding: 8px 10px;
  text-align: left;
  vertical-align: top;
  overflow-wrap:anywhere;
}
th {
  color: var(--ink-muted);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: var(--surface-subtle);
}
th.num, td.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
tr.group-row td {
  background: var(--surface-subtle);
  color: var(--ink-secondary);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 6px 10px;
}
tr:last-child td { border-bottom: none; }
.evidence-card {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  break-inside:avoid;
}
.evidence-context {
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 13px;
  color: var(--ink-secondary);
}
.quiet-card {
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 18px 20px;
  color: var(--ink-secondary);
  font-size: 13px;
}
.quiet-list {
  margin: 8px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ref-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  color: var(--ink-muted);
}
@media (max-width: 760px) {
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .two-col { grid-template-columns: 1fr; }
  .card { padding: 18px; }
}
@media print {
  body { background: #ffffff; padding: 0; font-size: 12px; }
  .shell { max-width: none; gap: 12px; }
  .card, .kpi-tile, .project-card, .evidence-card, .quiet-card {
    border-color: #d6d3d1;
    break-inside:avoid;
  }
  .project-card { break-inside: auto; }
  table, tr, td, th { break-inside:avoid; }
}
`;
