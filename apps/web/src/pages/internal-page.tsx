import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { OperatorEmailGate } from "../components/system/operator-email-gate.js";
import { LoadErrorCallout } from "../components/system/load-error-callout.js";
import { Skeleton } from "../components/ui/skeleton.js";
import { Tabs, TabsContent, TabsList, TabsScrollArea, TabsTrigger } from "../components/ui/tabs.js";
import { canEnterInternal, internalSections, useInternalAccess } from "../lib/internal-access.js";
import { useDelayedVisibility } from "../lib/use-delayed-visibility.js";
import { useSession } from "../lib/session.js";
import { AdminAnalyticsPage } from "./admin-analytics-page.js";
import { AvailabilityMaintenancePage } from "./availability-maintenance-page.js";
import { OfferProgrammesPage } from "./offer-programmes-page.js";

const content = {
  analytics: AdminAnalyticsPage,
  programmes: OfferProgrammesPage,
  maintenance: AvailabilityMaintenancePage
};

export function InternalPage(): JSX.Element {
  const { section } = useParams<{ section: string }>();
  const navigate = useNavigate();
  const { session, setSession } = useSession();
  const { statuses, reload } = useInternalAccess();
  const visible = internalSections.filter(({ key }) => canEnterInternal(statuses[key]));
  const selected = internalSections.find(({ key }) => key === section);
  const status = selected && statuses[selected.key];
  const checkingSections = internalSections.some(({ key }) => statuses[key] === undefined);
  const pending = !selected || status === "unavailable" ? checkingSections : status === undefined;
  const showLoading = useDelayedVisibility(pending);

  if (
    status === "error" ||
    (!selected &&
      visible.length === 0 &&
      !pending &&
      Object.values(statuses).some((value) => value === "error"))
  ) {
    return (
      <LoadErrorCallout
        title="Internal access could not be checked"
        onRetry={reload}
        pending={false}
      />
    );
  }
  if (!selected || status === "unavailable") {
    const first = visible[0];
    if (first) return <Navigate to={`/internal/${first.key}`} replace />;
    if (!pending) return <Navigate to="/dashboard" replace />;
  }
  if (!selected || pending || status === "unavailable")
    return (
      <div className="min-h-44" aria-busy="true">
        {showLoading && <Skeleton className="h-44 w-full" />}
      </div>
    );

  const Panel = content[selected.key];
  return (
    <Tabs
      value={selected.key}
      activationMode="manual"
      onValueChange={(value) => void navigate(`/internal/${value}`)}
    >
      <TabsScrollArea>
        <TabsList aria-label="Internal tools">
          {visible.map(({ key, label }) => (
            <TabsTrigger key={key} value={key} className="px-3">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </TabsScrollArea>
      <TabsContent value={selected.key} className="mt-2">
        {status === "email_auth_required" && session ? (
          <OperatorEmailGate
            resourceLabel="Internal tools"
            email={session.email}
            onVerified={(next) => {
              setSession(next);
              if (next.internal_access === undefined) reload();
            }}
          />
        ) : (
          <Panel />
        )}
      </TabsContent>
    </Tabs>
  );
}

export function LegacyInternalRoute({ to }: { to: string }): JSX.Element {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: `/internal/${to}`, search, hash }} replace />;
}
