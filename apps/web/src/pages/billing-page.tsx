import type { WorkspaceOfferState } from "../lib/use-workspace-offer.js";
import { LoadErrorCallout } from "../components/system/load-error-callout.js";
import { CustomerOfferControl } from "../components/system/customer-offer-control.js";
import { useBillingCheckoutSync } from "./use-billing-checkout-sync.js";
import { BillingSubscriptionControl } from "../components/system/billing-subscription-control.js";
import { LocalBillingPreview } from "../components/system/local-billing-preview.js";
import { resolvePricingUrl } from "../lib/external-links.js";
import {
  isPaidTier,
  type PaidTierName,
  type BillingSubscriptionOffer,
  type BillingInterval
} from "../../../../packages/shared-types/src/index.js";
import { CreditCardIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalloutCard } from "../components/system/callout-card.js";
import { PageHeader } from "../components/system/page-header.js";
import { PlanBadge } from "../components/system/plan-badge.js";
import { UsageMeter } from "../components/system/usage-meter.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Skeleton } from "../components/ui/skeleton.js";
import {
  getBillingSummary,
  openBillingPortal,
  startBillingTrial,
  switchBillingTrialPlan,
  type BillingSummaryRecord
} from "../lib/api.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { useSession } from "../lib/session.js";
import { useDelayedVisibility } from "../lib/use-delayed-visibility.js";
import { RawIngestedEventsBreakdownDialog } from "./billing-usage-breakdown-dialog.js";
import {
  CapacityDialog,
  CheckoutReturnDialog,
  type CheckoutReturnDialogState
} from "./billing-page-dialogs.js";
import {
  billingReflectsCheckout,
  clearPendingBillingCheckout,
  readPendingBillingCheckout,
  formatActiveProjectCount,
  formatAllowanceUnitCount,
  formatBillingWindowDescription,
  formatDate,
  formatPlanName,
  formatTrialDaysRemaining,
  getBillingWindowRefreshDelay,
  resolveRequestedTrialPlan,
  writePendingBillingCheckout
} from "./billing-page-helpers.js";

const BILLING_BACKGROUND_REFRESH_MIN_INTERVAL_MS = 1_000;

export function BillingPage(): JSX.Element {
  const { session, refreshSession } = useSession();
  const [workspaceOffer, setWorkspaceOffer] = useState<WorkspaceOfferState | null>(null);
  const [offerRefreshKey, setOfferRefreshKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const [billing, setBilling] = useState<BillingSummaryRecord | null>(null);
  const [subscription, setSubscription] = useState<BillingSubscriptionOffer | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);
  const [checkoutRequest, setCheckoutRequest] = useState<{
    plan: PaidTierName;
    interval?: BillingInterval;
    sequence: number;
  } | null>(null);
  const [activeTrialStartPlan, setActiveTrialStartPlan] = useState<
    "solo" | "team" | "business" | null
  >(null);
  const [activeTrialSwitchPlan, setActiveTrialSwitchPlan] = useState<
    "solo" | "team" | "business" | null
  >(null);
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const [isCapacityDialogOpen, setIsCapacityDialogOpen] = useState(false);
  const [isRawIngestBreakdownOpen, setIsRawIngestBreakdownOpen] = useState(false);
  const [checkoutReturnDialog, setCheckoutReturnDialog] =
    useState<CheckoutReturnDialogState | null>(null);
  // Older billing reads must not overwrite a later checkout, trial, or capacity response.
  const billingStateRevisionRef = useRef(0);
  const commitBilling = useCallback((nextBilling: BillingSummaryRecord): void => {
    billingStateRevisionRef.current += 1;
    setBilling(nextBilling);
    setSubscription(null);
  }, []);
  const checkoutStatus = searchParams.get("checkout");
  const checkoutSessionId = searchParams.get("session_id");
  const requestedTrialPlan = resolveRequestedTrialPlan(searchParams.get("trial"));
  const requestedPaidPlan = searchParams.get("plan");
  const requestedInterval = searchParams.get("interval");
  useEffect(() => {
    if (!isPaidTier(requestedPaidPlan)) return;
    setCheckoutRequest((previous) => ({
      plan: requestedPaidPlan,
      ...(requestedInterval === "month" || requestedInterval === "year"
        ? { interval: requestedInterval }
        : {}),
      sequence: (previous?.sequence ?? 0) + 1
    }));
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("plan");
        next.delete("interval");
        return next;
      },
      { replace: true }
    );
  }, [requestedPaidPlan, requestedInterval, setSearchParams]);
  const { loadError, isRetrying, retry } = useBillingCheckoutSync({
    checkoutSessionId,
    checkoutStatus,
    billingStateRevisionRef,
    commitBilling,
    refreshSession,
    setCheckoutReturnDialog,
    setIsForbidden,
    setSearchParams
  });
  const showBillingLoading = useDelayedVisibility(billing === null && !isForbidden && !loadError);

  useEffect(() => {
    const usageWindowEndsAt = billing?.usage_window.ends_at;
    if (usageWindowEndsAt === undefined) {
      return;
    }

    let disposed = false;
    let timeoutId: number | null = null;
    let refreshInFlight: Promise<void> | null = null;
    let lastRefreshStartedAt = Number.NEGATIVE_INFINITY;

    const clearScheduledRefresh = (): void => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const scheduleBoundaryRefresh = (): void => {
      clearScheduledRefresh();
      if (disposed || document.visibilityState !== "visible") {
        return;
      }

      const delay = getBillingWindowRefreshDelay(usageWindowEndsAt);
      if (delay === null) {
        return;
      }

      timeoutId = window.setTimeout(() => {
        void refreshBillingSummary();
      }, delay);
    };

    const refreshBillingSummary = (): Promise<void> => {
      clearScheduledRefresh();
      const now = Date.now();
      if (
        disposed ||
        refreshInFlight !== null ||
        now - lastRefreshStartedAt < BILLING_BACKGROUND_REFRESH_MIN_INTERVAL_MS
      ) {
        scheduleBoundaryRefresh();
        return refreshInFlight ?? Promise.resolve();
      }

      lastRefreshStartedAt = now;
      const revisionAtStart = billingStateRevisionRef.current;
      const request = getBillingSummary()
        .then((nextBilling) => {
          if (!disposed && revisionAtStart === billingStateRevisionRef.current) {
            commitBilling(nextBilling);
            setIsForbidden(false);
          }
        })
        .catch(() => {
          // Background refresh failures keep the last trustworthy summary visible.
        })
        .finally(() => {
          if (refreshInFlight === request) {
            refreshInFlight = null;
          }
          scheduleBoundaryRefresh();
        });
      refreshInFlight = request;
      return request;
    };

    const handleVisibilityChange = (): void => {
      if (document.visibilityState === "visible") {
        void refreshBillingSummary();
        return;
      }

      clearScheduledRefresh();
    };
    const handleFocus = (): void => {
      void refreshBillingSummary();
    };

    scheduleBoundaryRefresh();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      disposed = true;
      clearScheduledRefresh();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [billing?.usage_window.ends_at, commitBilling]);

  function handleCheckout(targetPlan: PaidTierName): void {
    setCheckoutRequest((previous) => ({
      plan: targetPlan,
      sequence: (previous?.sequence ?? 0) + 1
    }));
  }

  async function handlePortal(): Promise<void> {
    setIsOpeningPortal(true);

    try {
      const url = await openBillingPortal();
      window.location.assign(url);
    } catch {
      showErrorToast("Subscription management is unavailable right now.");
    } finally {
      setIsOpeningPortal(false);
    }
  }

  async function handleStartTrial(targetPlan: "solo" | "team" | "business"): Promise<void> {
    setActiveTrialStartPlan(targetPlan);

    try {
      const nextBilling = await startBillingTrial(targetPlan);
      commitBilling(nextBilling);
      showSuccessToast(`${formatPlanName(targetPlan)} trial started successfully.`);
      setSearchParams(
        (currentParams) => {
          const nextParams = new URLSearchParams(currentParams);
          nextParams.set("trial", targetPlan);
          return nextParams;
        },
        { replace: true }
      );
    } catch (error) {
      if (error instanceof Error && error.message === "trial_unavailable") {
        showErrorToast("This account can no longer start a free trial.");
      } else if (error instanceof Error && error.message === "billing_not_found") {
        showErrorToast("Billing details could not be loaded for this organization.");
      } else {
        showErrorToast("Trial start is unavailable right now.");
      }
    } finally {
      setActiveTrialStartPlan(null);
    }
  }

  async function handleSwitchTrialPlan(targetPlan: "solo" | "team" | "business"): Promise<void> {
    setActiveTrialSwitchPlan(targetPlan);

    try {
      const nextBilling = await switchBillingTrialPlan(targetPlan);
      commitBilling(nextBilling);
      showSuccessToast(`Switched active trial to ${formatPlanName(targetPlan)}.`);
    } catch (error) {
      if (error instanceof Error && error.message === "trial_not_active") {
        showErrorToast("Trial tier switching is only available during an active trial.");
      } else if (error instanceof Error && error.message === "trial_unavailable") {
        showErrorToast(`${formatPlanName(targetPlan)} trial is currently unavailable.`);
      } else {
        showErrorToast("Could not switch trial tier right now.");
      }
    } finally {
      setActiveTrialSwitchPlan(null);
    }
  }

  const canChangeBilling = billing !== null;
  const isEmailVerified = session === null || session.email_verified_at !== null;
  const isTrialActive = billing?.trial.active === true;
  const canShowCustomerReferral = billing !== null && (billing.plan === "free" || isTrialActive);
  const activeTrialPlan = billing?.trial.plan;
  const trialDaysRemaining = formatTrialDaysRemaining(billing?.trial.days_remaining ?? null);
  const preferredTrialPlan = requestedTrialPlan ?? "solo";
  const alternateTrialPlans = (["solo", "team", "business"] as const).filter(
    (plan) => plan !== preferredTrialPlan
  );
  const switchableTrialPlans = (["solo", "team", "business"] as const).filter(
    (plan) => plan !== activeTrialPlan
  );
  const isBillingManagedInternally =
    billing !== null &&
    billing.plan !== "free" &&
    billing.stripe_customer_id === null &&
    !isTrialActive;
  const canManageStripeBilling = canChangeBilling && !isBillingManagedInternally;
  const canManageCapacity = billing !== null && billing.plan !== "free" && !isTrialActive;
  const pendingReduction = billing?.capacity_units.pending_reduction ?? null;
  const primaryTrialCheckoutPlan = activeTrialPlan ?? (billing?.plan === "team" ? "team" : "solo");
  const trialCallout =
    billing === null ? null : isTrialActive ? (
      <CalloutCard
        eyebrow="14-day trial active"
        title={`${trialDaysRemaining ?? "Active"} in your ${formatPlanName(activeTrialPlan ?? billing.plan)} trial`}
        description={`Trial access stays active through ${formatDate(billing.trial.ends_at ?? billing.usage_window.ends_at)}. You can switch between Solo, Team, and Business during your trial without resetting the end date, or convert to any paid plan right away. Extra capacity unlocks after paid conversion.`}
        tone="neutral"
      >
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!isEmailVerified}
            onClick={() => void handleCheckout(primaryTrialCheckoutPlan)}
          >
            <CreditCardIcon data-icon="inline-start" />
            {`Convert to ${formatPlanName(primaryTrialCheckoutPlan)} paid`}
          </Button>
          {switchableTrialPlans.map((trialPlan) => (
            <Button
              key={trialPlan}
              type="button"
              variant="outline"
              disabled={activeTrialSwitchPlan !== null}
              onClick={() => void handleSwitchTrialPlan(trialPlan)}
            >
              {activeTrialSwitchPlan === trialPlan
                ? "Switching trial..."
                : `Try ${formatPlanName(trialPlan)}`}
            </Button>
          ))}
        </div>
      </CalloutCard>
    ) : billing.plan === "free" && billing.trial.available ? (
      <CalloutCard
        eyebrow="14-day no-card trial"
        title={
          requestedTrialPlan === null
            ? "Start a paid-plan trial before you subscribe"
            : `${formatPlanName(preferredTrialPlan)} trial ready to start`
        }
        description="Start one 14-day no-card trial and switch freely between Solo, Team, and Business during your trial window. You can also subscribe to any paid plan immediately once your email is verified."
        tone="neutral"
      >
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={activeTrialStartPlan !== null}
            onClick={() => void handleStartTrial(preferredTrialPlan)}
          >
            {activeTrialStartPlan === preferredTrialPlan
              ? "Starting trial..."
              : `Start ${formatPlanName(preferredTrialPlan)} trial`}
          </Button>
          {alternateTrialPlans.map((trialPlan) => (
            <Button
              key={trialPlan}
              type="button"
              variant="outline"
              disabled={activeTrialStartPlan !== null}
              onClick={() => void handleStartTrial(trialPlan)}
            >
              {activeTrialStartPlan === trialPlan
                ? "Starting trial..."
                : `Start ${formatPlanName(trialPlan)} trial`}
            </Button>
          ))}
        </div>
      </CalloutCard>
    ) : billing.plan === "free" && requestedTrialPlan !== null ? (
      <CalloutCard
        eyebrow="Trial unavailable"
        title="This account has already used its free trial"
        description={
          billing.trial.plan === null
            ? `A new ${formatPlanName(requestedTrialPlan)} trial cannot be started here. Paid checkout is still available.`
            : `This account already used its 14-day trial. Paid checkout is still available${billing.trial.expired_at === null ? "." : ` after it ended on ${formatDate(billing.trial.expired_at)}.`}`
        }
        tone="neutral"
      >
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!isEmailVerified}
            onClick={() => void handleCheckout(requestedTrialPlan)}
          >
            <CreditCardIcon data-icon="inline-start" />
            {`Upgrade to ${formatPlanName(requestedTrialPlan)}`}
          </Button>
        </div>
      </CalloutCard>
    ) : null;

  return (
    <div className="space-y-8">
      <CheckoutReturnDialog
        state={checkoutReturnDialog}
        onOpenChange={(open) => {
          if (!open) {
            setCheckoutReturnDialog(null);
          }
        }}
      />

      <PageHeader description="" />
      <LocalBillingPreview />
      {session?.role === "owner" && canShowCustomerReferral ? (
        <CustomerOfferControl
          key={session.organization_id}
          organizationId={session.organization_id}
          refreshKey={offerRefreshKey}
          onState={setWorkspaceOffer}
        />
      ) : null}
      {loadError ? (
        <LoadErrorCallout
          title="Billing details could not be loaded"
          pending={isRetrying}
          onRetry={retry}
        />
      ) : null}

      {isForbidden ? (
        <CalloutCard
          eyebrow="Owner scope"
          title="Owner permissions are required to manage billing"
          description="Members can keep using incidents, projects, and tokens, but billing stays owner-only."
          tone="warning"
        />
      ) : billing === null ? (
        showBillingLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : null
      ) : (
        <>
          {trialCallout}
          {!isEmailVerified ? (
            <CalloutCard
              eyebrow="Email verification required"
              title="Verify your email address before subscribing"
              description="Paid checkout requires a verified email address on your owner account. Sign in with an email verification code to verify your address, then return to Billing."
              tone="warning"
            />
          ) : null}

          <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
            <Card>
              <CardHeader>
                <CardTitle>Current plan</CardTitle>
                <CardDescription>
                  Current plan and allowance capacity for this account.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-2">
                    {/* <p className="text-sm text-muted-foreground">Current plan</p> */}
                    <div className="flex items-center gap-3">
                      <PlanBadge plan={billing.plan} />
                      <span className="text-sm text-muted-foreground">
                        {[
                          trialDaysRemaining,
                          formatActiveProjectCount(billing.active_projects),
                          formatAllowanceUnitCount(billing.capacity_units.total)
                        ]
                          .filter((value) => value !== null)
                          .join(" • ")}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {billing.plan === "free" ? (
                      <>
                        <Button
                          type="button"
                          disabled={!canChangeBilling || !isEmailVerified}
                          onClick={() => void handleCheckout("solo")}
                        >
                          <CreditCardIcon data-icon="inline-start" />
                          Upgrade to Solo
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={!canChangeBilling || !isEmailVerified}
                          onClick={() => void handleCheckout("team")}
                        >
                          Upgrade to Team
                        </Button>
                      </>
                    ) : isTrialActive ? null : isBillingManagedInternally ? null : billing.plan ===
                      "solo" ? (
                      <>
                        <Button
                          type="button"
                          disabled={!canManageStripeBilling || isOpeningPortal}
                          onClick={() => void handlePortal()}
                        >
                          <CreditCardIcon data-icon="inline-start" />
                          {isOpeningPortal ? "Opening portal..." : "Manage subscription"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={!canManageStripeBilling}
                          onClick={() => void handleCheckout("team")}
                        >
                          Upgrade to Team
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        disabled={!canManageStripeBilling || isOpeningPortal}
                        onClick={() => void handlePortal()}
                      >
                        <CreditCardIcon data-icon="inline-start" />
                        {isOpeningPortal ? "Opening portal..." : "Manage subscription"}
                      </Button>
                    )}
                  </div>
                </div>

                {!isBillingManagedInternally ? (
                  <BillingSubscriptionControl
                    discoverIntroOffers={workspaceOffer?.status === "ready"}
                    offerReady={
                      workspaceOffer?.status === "ready" || workspaceOffer?.status === "disabled"
                    }
                    offerClaim={workspaceOffer?.claim ?? null}
                    legacyDiscountEligible={workspaceOffer?.legacy_discount_eligible === true}
                    emailVerified={isEmailVerified}
                    billing={billing}
                    requestedPlan={checkoutRequest}
                    onSubscriptionChange={setSubscription}
                    onBeforeCheckout={(targetPlan) =>
                      writePendingBillingCheckout({ previousPlan: billing.plan, targetPlan })
                    }
                    onNavigate={(url) => window.location.assign(url)}
                    onRefresh={() => {
                      setOfferRefreshKey((value) => value + 1);
                      return retry();
                    }}
                  />
                ) : null}

                <div className="grid gap-4 md:grid-cols-2">
                  <CalloutCard
                    eyebrow="Allowance units"
                    title="Allowance capacity"
                    description={`Projects stay unlimited. This account currently has ${formatActiveProjectCount(billing.active_projects)}. Included and purchased units expand the shared monthly allowance.`}
                    tone="neutral"
                  />
                  <CalloutCard
                    eyebrow="Usage window"
                    title="Allowance window"
                    description={formatBillingWindowDescription(billing.usage_window)}
                    tone="neutral"
                    aria-live="polite"
                  />
                </div>

                {pendingReduction === null ? null : (
                  <CalloutCard
                    eyebrow="Scheduled reduction"
                    title={`Dropping to ${pendingReduction.total} total units on ${formatDate(pendingReduction.effective_at)}`}
                    description={`Projects stay unlimited. After renewal, you will keep ${pendingReduction.additional_purchased} purchased units and the shared allowance will shrink.`}
                    tone="neutral"
                  />
                )}
                {isBillingManagedInternally ? (
                  <CalloutCard
                    eyebrow="Internal plan"
                    title="Billing is managed internally"
                    description="This account has an internal plan override, so Stripe checkout and subscription management are not used. Allowance capacity is still managed here."
                    tone="neutral"
                  >
                    <Button asChild variant="outline" className="self-start">
                      <a href={resolvePricingUrl()} target="_blank" rel="noopener noreferrer">
                        View plans<span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </Button>
                  </CalloutCard>
                ) : isTrialActive ? (
                  <CalloutCard
                    eyebrow="Capacity locked during trial"
                    title="Convert to paid to add extra capacity"
                    description={`The ${formatPlanName(activeTrialPlan ?? billing.plan)} trial includes only its built-in allowance. Extra purchased units stay unavailable until you convert${trialDaysRemaining === null ? "." : `, with ${trialDaysRemaining} remaining.`}`}
                    tone="neutral"
                  />
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <CardTitle>Allowance capacity</CardTitle>
                  <CardDescription>
                    {isTrialActive
                      ? "Trial capacity is active now. Extra purchased units unlock after paid conversion."
                      : "Included and purchased units set the size of the hosted allowance."}
                  </CardDescription>
                </div>
                {billing.plan === "free" ? null : (
                  <CapacityDialog
                    billing={billing}
                    subscription={subscription}
                    canChangeBilling={canManageCapacity}
                    managementMode={isBillingManagedInternally ? "internal" : "stripe"}
                    open={isCapacityDialogOpen}
                    onOpenChange={setIsCapacityDialogOpen}
                    onBillingChange={commitBilling}
                  />
                )}
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="grid gap-3 sm:grid-cols-2">
                  <AllowanceMetricCard
                    label="Included units"
                    value={billing.capacity_units.included}
                  />
                  <AllowanceMetricCard
                    label="Additional purchased units"
                    value={billing.capacity_units.additional_purchased}
                  />
                  <AllowanceMetricCard label="Active projects" value={billing.active_projects} />
                  <AllowanceMetricCard
                    label="Total allowance units"
                    value={billing.capacity_units.total}
                  />
                </div>
                {pendingReduction === null ? null : (
                  <div className="rounded-lg border border-border bg-muted/40 p-4">
                    <p className="text-muted-foreground">Scheduled allowance</p>
                    <p className="mt-1 font-medium text-foreground">
                      {pendingReduction.total} total units on{" "}
                      {formatDate(pendingReduction.effective_at)}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Allowance usage</CardTitle>
              <CardDescription>Monthly usage across the full account.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 lg:grid-cols-2">
              <UsageMeter
                label="Bundle requests"
                used={billing.allowances.monthly_bundle_requests.used}
                limit={billing.allowances.monthly_bundle_requests.limit}
                description="Generated bundle requests in the current billing window."
              />
              <UsageMeter
                label="Raw ingested events"
                used={billing.allowances.monthly_raw_ingested_events.used}
                limit={billing.allowances.monthly_raw_ingested_events.limit}
                description="Accepted event volume counting against the shared allowance."
                actionLabel="Details"
                actionAriaLabel="View raw ingested events breakdown"
                onAction={() => setIsRawIngestBreakdownOpen(true)}
              />
              <UsageMeter
                label="Retained bundles"
                used={billing.allowances.retained_bundle_cap.used}
                limit={billing.allowances.retained_bundle_cap.limit}
                description="Current retained bundle inventory for the account."
              />
              <UsageMeter
                label="Remote activations"
                used={billing.allowances.monthly_remote_activations.used}
                limit={billing.allowances.monthly_remote_activations.limit}
                description="Remote probe activations issued this month."
              />
              <UsageMeter
                label="Alert deliveries"
                used={billing.allowances.monthly_alert_deliveries.used}
                limit={billing.allowances.monthly_alert_deliveries.limit}
                description="Alert deliveries sent this month."
              />
              <UsageMeter
                label="Webhook deliveries"
                used={billing.allowances.monthly_webhook_deliveries.used}
                limit={billing.allowances.monthly_webhook_deliveries.limit}
                description="Lifecycle webhook deliveries created this month."
              />
            </CardContent>
          </Card>

          <RawIngestedEventsBreakdownDialog
            billing={billing}
            open={isRawIngestBreakdownOpen}
            onOpenChange={setIsRawIngestBreakdownOpen}
          />
        </>
      )}
    </div>
  );
}

function AllowanceMetricCard({ label, value }: { label: string; value: number }): JSX.Element {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-border bg-muted/40 p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-medium tabular-nums tracking-tight text-foreground">{value}</p>
    </div>
  );
}

export {
  billingReflectsCheckout,
  clearPendingBillingCheckout,
  readPendingBillingCheckout,
  CapacityDialog,
  CheckoutReturnDialog,
  formatActiveProjectCount,
  formatAllowanceUnitCount,
  formatBillingWindowDescription,
  formatDate,
  formatPlanName,
  getBillingWindowRefreshDelay,
  writePendingBillingCheckout
};
