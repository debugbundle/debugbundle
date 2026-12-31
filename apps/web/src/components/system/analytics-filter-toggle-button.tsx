import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils.js";

/**
 * Reusable click-to-filter button inside analytics breakdown tables.
 * Preserves semantic keyboard focus, aria-pressed state, and non-color active indication.
 */
export function AnalyticsFilterToggleButton({
  active,
  filterLabel,
  displayValue,
  onToggle,
  icon,
  mono = false,
  className
}: {
  active: boolean;
  filterLabel: string;
  displayValue: string;
  onToggle: () => void;
  icon?: ReactNode;
  mono?: boolean;
  className?: string;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={
        active
          ? `Remove ${filterLabel} filter ${displayValue}`
          : `Filter by ${filterLabel} ${displayValue}`
      }
      title={displayValue}
      onClick={onToggle}
      className={cn(
        "group inline-flex max-w-full items-center gap-1.5 rounded-sm text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "font-medium text-foreground" : "text-foreground hover:underline",
        mono && "font-mono text-xs",
        className
      )}
    >
      {icon}
      <span className="truncate">{displayValue}</span>
      {active ? <CheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-primary" /> : null}
    </button>
  );
}
