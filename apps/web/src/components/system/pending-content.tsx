import type { ReactNode } from "react";

import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";
import { cn } from "../../lib/utils.js";

export function PendingContent({
  children,
  className,
  label,
  delayMs
}: {
  children: ReactNode;
  className?: string;
  label?: string;
  delayMs?: number | undefined;
}): JSX.Element {
  const showLoading = useDelayedVisibility(true, delayMs);
  return (
    <div data-slot="pending-content" aria-busy="true" aria-label={label} className={cn(className)}>
      {showLoading ? (
        <div
          className={cn(
            delayMs !== 0 && "animate-in fade-in-0 duration-150 motion-reduce:animate-none"
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
