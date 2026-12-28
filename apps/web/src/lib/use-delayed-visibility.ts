import { useEffect, useState } from "react";

const DEFAULT_DELAY_MS = 150;

export function useDelayedVisibility(isVisible: boolean, delayMs = DEFAULT_DELAY_MS): boolean {
  const [isDelayedVisible, setIsDelayedVisible] = useState(() => isVisible && delayMs <= 0);

  useEffect(() => {
    if (!isVisible) {
      setIsDelayedVisible(false);
      return;
    }

    if (delayMs <= 0) {
      setIsDelayedVisible(true);
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setIsDelayedVisible(true);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [delayMs, isVisible]);

  return isVisible && (delayMs <= 0 || isDelayedVisible);
}
