import { useLocation } from "react-router-dom";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getAdminAnalyticsAccessStatus } from "./api.js";
import { ApiRequestError } from "./api-client.js";
import { getMaintenanceAccess } from "./availability-maintenance-api.js";
import { getOfferOperatorAccess } from "./offer-operator-api.js";
import { useSession } from "./session.js";

export const internalSections = [
  {
    key: "analytics",
    label: "Internal Analytics",
    read: async () => (await getAdminAnalyticsAccessStatus()).status
  },
  {
    key: "programmes",
    label: "Programmes & offers",
    read: async () => (await getOfferOperatorAccess()).status
  },
  { key: "maintenance", label: "Maintenance", read: getMaintenanceAccess }
] as const;

type Section = (typeof internalSections)[number]["key"];
type Access = "ready" | "email_auth_required" | "unavailable" | "error";

interface InternalAccess {
  statuses: Partial<Record<Section, Access>>;
  reload: () => void;
}

const InternalAccessContext = createContext<InternalAccess>({ statuses: {}, reload: () => {} });

export function InternalAccessProvider({ children }: { children: ReactNode }): JSX.Element {
  const { session, refreshSession } = useSession();
  const { pathname } = useLocation();
  const liveAccess = session?.internal_access;
  const probing =
    liveAccess === undefined && (pathname === "/internal" || pathname.startsWith("/internal/"));
  const identity =
    session &&
    JSON.stringify([
      session.session_id,
      session.user_id,
      session.organization_id,
      session.email,
      session.email_verified_at,
      session.auth_methods
    ]);
  const [result, setResult] = useState<{
    identity: string;
    statuses: InternalAccess["statuses"];
  }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (identity === null || !probing) return;
    let current = true;
    for (const section of internalSections) {
      void section
        .read()
        .catch(
          (error: unknown): Access =>
            error instanceof ApiRequestError && error.status === 404 ? "unavailable" : "error"
        )
        .then((status) => {
          if (current) {
            setResult((previous) => ({
              identity,
              statuses: {
                ...(previous?.identity === identity ? previous.statuses : {}),
                [section.key]: status
              }
            }));
          }
        });
    }
    return () => {
      current = false;
    };
  }, [identity, attempt, probing]);

  return (
    <InternalAccessContext.Provider
      value={{
        statuses:
          liveAccess === undefined
            ? result?.identity === identity
              ? result.statuses
              : {}
            : {
                analytics: liveAccess.analytics ?? "unavailable",
                programmes: liveAccess.programmes ?? "unavailable",
                maintenance: liveAccess.maintenance ?? "unavailable"
              },
        reload: () => {
          if (liveAccess !== undefined) {
            void refreshSession().catch(() => undefined);
            return;
          }
          setResult(undefined);
          setAttempt((value) => value + 1);
        }
      }}
    >
      {children}
    </InternalAccessContext.Provider>
  );
}

export function useInternalAccess(): InternalAccess {
  return useContext(InternalAccessContext);
}

export function canEnterInternal(status: Access | undefined): boolean {
  return status === "ready" || status === "email_auth_required";
}
