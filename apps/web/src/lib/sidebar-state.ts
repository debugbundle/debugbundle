export const SIDEBAR_STATE_STORAGE_KEY = "debugbundle-sidebar-state";
export type StoredSidebarState = "expanded" | "collapsed";

function getBrowserWindow(): Window | null {
  return typeof window === "undefined" ? null : window;
}

/**
 * Reads the persisted desktop sidebar open state from `localStorage`.
 * Returns `null` when unset, invalid, or storage access is unavailable.
 */
export function readStoredSidebarOpen(
  windowLike: Pick<Window, "localStorage"> | null = getBrowserWindow()
): boolean | null {
  if (windowLike === null) {
    return null;
  }

  try {
    const raw = windowLike.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY);
    if (raw === "collapsed") {
      return false;
    }
    if (raw === "expanded") {
      return true;
    }
  } catch {
    // Ignore storage access restrictions.
  }

  return null;
}

/**
 * Persists the desktop sidebar open state in `localStorage` so collapse state
 * survives page refreshes and workspace remounts.
 */
export function writeStoredSidebarOpen(
  open: boolean,
  windowLike: Pick<Window, "localStorage"> | null = getBrowserWindow()
): void {
  if (windowLike === null) {
    return;
  }

  try {
    const serialized: StoredSidebarState = open ? "expanded" : "collapsed";
    windowLike.localStorage.setItem(SIDEBAR_STATE_STORAGE_KEY, serialized);
  } catch {
    // Optional layout preferences never block workspace rendering.
  }
}
