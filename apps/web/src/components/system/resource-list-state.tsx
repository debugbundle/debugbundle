import { useRef, type ReactNode } from "react";

import { cn } from "../../lib/utils.js";
import { PendingContent } from "./pending-content.js";

interface ResourceListStateProps<TItem> {
  items: TItem[] | null;
  loading: ReactNode;
  empty: ReactNode;
  /** Keep visible rows mounted with a soft dim while switching filters or pages. */
  isRefreshing?: boolean;
  /** Minimum height reserved during the initial loading window to prevent layout collapse. */
  loadingClassName?: string;
  /** Optional override for placeholder reveal delay (0 shows dedicated placeholders immediately). */
  loadingDelayMs?: number | undefined;
  children: (items: TItem[]) => ReactNode;
}

export function ResourceListState<TItem>({
  items,
  loading,
  empty,
  isRefreshing = false,
  loadingClassName = "min-h-[320px]",
  loadingDelayMs,
  children
}: ResourceListStateProps<TItem>): JSX.Element {
  const startedPendingRef = useRef(items === null);

  if (items === null) {
    return (
      <PendingContent className={loadingClassName} delayMs={loadingDelayMs}>
        {loading}
      </PendingContent>
    );
  }

  const revealClassName = startedPendingRef.current
    ? "animate-in fade-in-0 duration-150 motion-reduce:animate-none"
    : undefined;

  if (items.length === 0) {
    return (
      <div
        aria-busy={isRefreshing || undefined}
        className={cn(
          revealClassName,
          "transition-opacity duration-150 motion-reduce:transition-none",
          isRefreshing && "pointer-events-none opacity-60"
        )}
      >
        {empty}
      </div>
    );
  }

  return (
    <div
      aria-busy={isRefreshing || undefined}
      className={cn(
        revealClassName,
        "transition-opacity duration-150 motion-reduce:transition-none",
        isRefreshing && "pointer-events-none opacity-60"
      )}
    >
      {children(items)}
    </div>
  );
}
