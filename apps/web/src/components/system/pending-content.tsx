import type { ReactNode } from "react";
import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";

export function PendingContent({
  children,
  className,
  label
}: {
  children: ReactNode;
  className: string;
  label?: string;
}): JSX.Element {
  const showLoading = useDelayedVisibility(true);
  return (
    <div aria-busy="true" aria-label={label} className={className}>
      {showLoading ? children : null}
    </div>
  );
}
