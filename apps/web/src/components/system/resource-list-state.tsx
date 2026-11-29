import type { ReactNode } from "react";

import { PendingContent } from "./pending-content.js";

interface ResourceListStateProps<TItem> {
  items: TItem[] | null;
  loading: ReactNode;
  empty: ReactNode;
  children: (items: TItem[]) => ReactNode;
}

export function ResourceListState<TItem>({
  items,
  loading,
  empty,
  children
}: ResourceListStateProps<TItem>): JSX.Element {
  if (items === null) {
    return <PendingContent className="min-h-28">{loading}</PendingContent>;
  }

  if (items.length === 0) {
    return <>{empty}</>;
  }

  return <>{children(items)}</>;
}
