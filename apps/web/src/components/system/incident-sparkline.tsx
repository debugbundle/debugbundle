import type { IncidentTrends } from "../../../../../packages/shared-types/src/incident-trends.js";
import { cn } from "../../lib/utils.js";

export function IncidentSparkline({
  days,
  period,
  className
}: {
  days: IncidentTrends["days"];
  period: "week" | "month";
  className?: string;
}): JSX.Element | null {
  const known = days.flatMap((day) => (day.count === null ? [] : [day.count]));
  if (known.length < 2) return null;
  const peak = Math.max(1, ...known);
  let connected = false;
  const path = days
    .map(({ count }, index) => {
      if (count === null) {
        connected = false;
        return "";
      }
      const command = connected ? "L" : "M";
      connected = true;
      return `${command}${2 + (index * 68) / (days.length - 1)},${23 - (count * 20) / peak}`;
    })
    .join(" ");
  const label =
    `Daily incidents opened or regressed over the ${period === "month" ? "last month" : "last 7 days"} (today so far): ` +
    days.map((d) => `${d.day}, ${d.count ?? "unavailable"}`).join("; ");
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 72 26"
      className={cn(
        "ml-auto h-5 w-11 shrink-0 text-chart-1 animate-in fade-in-0 duration-150 motion-reduce:animate-none sm:h-6 sm:w-16 xl:w-20",
        className
      )}
    >
      <title>{label}</title>
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
