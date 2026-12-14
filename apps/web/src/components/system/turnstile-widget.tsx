import { useEffect, useRef, useState } from "react";

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileEnv {
  VITE_TURNSTILE_SITE_KEY?: string;
}

interface CloudflareTurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: "light" | "dark" | "auto";
      appearance?: "always" | "execute" | "interaction-only";
      action?: string;
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      "before-interactive-callback"?: () => void;
      "after-interactive-callback"?: () => void;
    }
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: CloudflareTurnstileApi;
  }
}

let turnstileScriptPromise: Promise<CloudflareTurnstileApi> | null = null;

export function resolveTurnstileSiteKey(
  env: TurnstileEnv = import.meta.env
): string | null {
  const key = env.VITE_TURNSTILE_SITE_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function loadTurnstileScript(): Promise<CloudflareTurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("turnstile_unavailable"));
  }
  if (window.turnstile !== undefined) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise !== null) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<CloudflareTurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`
    );
    const finish = (): void => {
      if (window.turnstile !== undefined) {
        resolve(window.turnstile);
      } else {
        turnstileScriptPromise = null;
        reject(new Error("turnstile_script_failed"));
      }
    };
    const fail = (): void => {
      turnstileScriptPromise = null;
      (existing ?? script)?.remove();
      reject(new Error("turnstile_script_failed"));
    };

    let script: HTMLScriptElement | null = null;
    if (existing) {
      existing.addEventListener("load", finish, { once: true });
      existing.addEventListener("error", fail, { once: true });
      return;
    }

    script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", fail, { once: true });
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export function TurnstileWidget({
  siteKey = resolveTurnstileSiteKey(),
  action,
  resetKey = 0,
  onToken
}: {
  siteKey?: string | null;
  action?: string;
  resetKey?: number;
  onToken: (token: string | null) => void;
}): JSX.Element | null {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const [loadFailed, setLoadFailed] = useState(false);
  const [interactive, setInteractive] = useState(false);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey) return;
    let disposed = false;
    setLoadFailed(false);
    setInteractive(false);

    void loadTurnstileScript()
      .then((api) => {
        if (disposed || containerRef.current === null) return;
        const widgetId = api.render(containerRef.current, {
          sitekey: siteKey,
          theme: "auto",
          appearance: "interaction-only",
          ...(action ? { action } : {}),
          callback: (token) => {
            if (!disposed) {
              setLoadFailed(false);
              setInteractive(false);
              onTokenRef.current(token);
            }
          },
          "expired-callback": () => {
            if (!disposed) {
              setInteractive(false);
              onTokenRef.current(null);
            }
          },
          "error-callback": () => {
            if (!disposed) {
              setLoadFailed(true);
              setInteractive(false);
              onTokenRef.current(null);
            }
          },
          "before-interactive-callback": () => {
            if (!disposed) {
              setInteractive(true);
            }
          },
          "after-interactive-callback": () => {
            if (!disposed) {
              setInteractive(false);
            }
          }
        });
        widgetIdRef.current = widgetId;
      })
      .catch(() => {
        if (!disposed) {
          setLoadFailed(true);
          setInteractive(false);
          onTokenRef.current(null);
        }
      });

    return () => {
      disposed = true;
      setInteractive(false);
      onTokenRef.current(null);
      if (widgetIdRef.current !== null && window.turnstile !== undefined) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* Ignore widget teardown errors when container already unmounted. */
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (resetKey === 0 || widgetIdRef.current === null || window.turnstile === undefined) {
      return;
    }
    try {
      setInteractive(false);
      onTokenRef.current(null);
      window.turnstile.reset(widgetIdRef.current);
    } catch {
      /* Ignore reset errors if widget is reloading. */
    }
  }, [resetKey]);

  if (!siteKey) {
    return null;
  }

  const visible = interactive || loadFailed;

  return (
    <div
      className={
        visible
          ? "space-y-2"
          : "pointer-events-none fixed top-0 left-0 h-0 w-0 overflow-hidden opacity-0"
      }
      aria-hidden={visible ? undefined : true}
      data-testid="turnstile-widget"
    >
      <div ref={containerRef} />
      {loadFailed ? (
        <p role="alert" className="text-xs text-destructive">
          Security verification could not load. Reload the page or disable content blockers for
          Cloudflare Turnstile and try again.
        </p>
      ) : null}
    </div>
  );
}
