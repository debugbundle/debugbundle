import { useDelayedVisibility } from "../lib/use-delayed-visibility.js";
import { useEffect, useId, useState } from "react";
import type {
  AvailabilityMaintenanceAction,
  AvailabilityMaintenanceWindow
} from "../../../../packages/shared-types/src/availability-maintenance.js";
import {
  endMaintenanceWindow,
  issueMaintenanceAccess,
  listMaintenanceWindows,
  revokeMaintenanceAccess,
  startMaintenanceWindow
} from "../lib/availability-maintenance-api.js";
import { ApiRequestError } from "../lib/api-client.js";
import { usePendingAction } from "../lib/use-pending-action.js";
import { PendingButton } from "../components/system/pending-button.js";
import { PageHeader } from "../components/system/page-header.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Checkbox } from "../components/ui/checkbox.js";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field.js";
import { Input } from "../components/ui/input.js";
import { Textarea } from "../components/ui/textarea.js";
import { Notice } from "../components/ui/notice.js";
import { Skeleton } from "../components/ui/skeleton.js";

function windowStatus(
  window: AvailabilityMaintenanceWindow,
  at: number
): "Scheduled" | "Active" | "Ended" {
  if (at < Date.parse(window.starts_at)) return "Scheduled";
  return at < Date.parse(window.ended_at ?? window.expires_at) ? "Active" : "Ended";
}
function formatDate(value: string): string {
  return new Date(value).toLocaleString();
}
function failure(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.code === "window_overlap") return "The interval overlaps an existing window.";
    if (error.code === "invalid_window") return "Choose an upcoming interval of up to two hours.";
    if (error.code === "window_not_active") return "This window has already ended.";
  }
  return "The maintenance request could not be completed.";
}

export function AvailabilityMaintenancePage(): JSX.Element {
  const [view, setView] = useState<"loading" | "ready" | "error">("loading");
  const [windows, setWindows] = useState<AvailabilityMaintenanceWindow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [version, setVersion] = useState(0);
  const [start, setStart] = useState("");
  const [expiry, setExpiry] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const { pending, run } = usePendingAction();
  const formId = useId();
  const showLoading = useDelayedVisibility(view === "loading");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = await listMaintenanceWindows();
        if (cancelled) return;
        setWindows(saved);
        setView("ready");
      } catch {
        if (!cancelled) setView("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [version]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  async function mutate(action: () => Promise<void>, success: string): Promise<boolean> {
    setError(null);
    setFeedback(null);
    try {
      await action();
      setFeedback(success);
      setNow(Date.now());
      setVersion((prior) => prior + 1);
      return true;
    } catch (error) {
      setError(failure(error));
      setVersion((prior) => prior + 1);
      return false;
    }
  }

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">Availability maintenance</h1>
      {view === "loading" && (
        <div className="min-h-44" aria-busy="true">
          {showLoading && <Skeleton className="h-44 w-full" />}
        </div>
      )}
      {view === "error" ? (
        <Notice tone="warning" title="Maintenance unavailable">
          <Button type="button" variant="outline" onClick={() => setVersion((prior) => prior + 1)}>
            Retry
          </Button>
        </Notice>
      ) : null}
      {view === "ready" ? (
        <>
          <PageHeader description="Checks continue running during platform maintenance. Their outcomes are excluded from verified uptime and cannot open or resolve an availability incident." />
          {error ? <Notice tone="warning" title={error} /> : null}
          {feedback ? (
            <p role="status" className="text-sm text-muted-foreground">
              {feedback}
            </p>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Maintenance windows</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {windows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No maintenance windows.</p>
              ) : null}
              {windows.map((window) => {
                const status = windowStatus(window, now);
                return (
                  <div
                    key={window.id}
                    className="flex flex-col gap-3 border-b border-border py-3 last:border-none sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-medium">{window.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(window.starts_at)} –{" "}
                        {formatDate(window.ended_at ?? window.expires_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={status === "Active" ? "warning" : "secondary"}>
                        {status}
                      </Badge>
                      {status === "Active" ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={pending}
                          onClick={() => {
                            void run(async () => {
                              await mutate(
                                () => endMaintenanceWindow(window.id),
                                "Maintenance ended."
                              );
                            });
                          }}
                        >
                          End maintenance
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Start or schedule maintenance</CardTitle>
              <CardDescription>
                Use your local time zone. Windows can last up to two hours.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    try {
                      const successful = await mutate(
                        () =>
                          startMaintenanceWindow({
                            reason: reason.trim(),
                            expires_at: new Date(expiry).toISOString(),
                            ...(start ? { starts_at: new Date(start).toISOString() } : {})
                          }),
                        "Maintenance window saved."
                      );
                      if (successful) {
                        setStart("");
                        setExpiry("");
                        setReason("");
                      }
                    } catch {
                      setError("Choose a valid start and end time.");
                    }
                  });
                }}
              >
                <FieldGroup>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor={`${formId}-start`}>Start time (optional)</FieldLabel>
                      <Input
                        id={`${formId}-start`}
                        type="datetime-local"
                        value={start}
                        onChange={(event) => setStart(event.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`${formId}-end`}>Expiry time</FieldLabel>
                      <Input
                        id={`${formId}-end`}
                        type="datetime-local"
                        value={expiry}
                        required
                        onChange={(event) => setExpiry(event.target.value)}
                      />
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel htmlFor={`${formId}-reason`}>Reason</FieldLabel>
                    <Textarea
                      id={`${formId}-reason`}
                      value={reason}
                      minLength={3}
                      maxLength={500}
                      required
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </Field>
                  <div>
                    <PendingButton type="submit" pending={pending} pendingLabel="Saving…">
                      {start ? "Schedule maintenance" : "Start maintenance now"}
                    </PendingButton>
                  </div>
                </FieldGroup>
              </form>
            </CardContent>
          </Card>
          <MaintenanceDelegation />
        </>
      ) : null}
    </section>
  );
}

function MaintenanceDelegation(): JSX.Element {
  const [memberTokenId, setMemberTokenId] = useState("");
  const [actions, setActions] = useState<AvailabilityMaintenanceAction[]>(["read"]);
  const [grant, setGrant] = useState<{ proof: string; expires_at: string } | null>(null);
  const [error, setError] = useState(false);
  const { pending, run } = usePendingAction();
  const id = useId();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Temporary CLI or MCP access</CardTitle>
        <CardDescription>
          Delegate maintenance actions to an unrestricted member token for 15 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              setError(false);
              try {
                setGrant(await issueMaintenanceAccess(memberTokenId.trim(), actions));
              } catch {
                setError(true);
              }
            });
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-member`}>Member token ID</FieldLabel>
              <Input
                id={`${id}-member`}
                required
                disabled={grant !== null}
                value={memberTokenId}
                onChange={(event) => setMemberTokenId(event.target.value)}
              />
            </Field>
            {(["read", "manage"] as const).map((action) => (
              <Field key={action} orientation="horizontal">
                <Checkbox
                  id={`${id}-${action}`}
                  checked={actions.includes(action)}
                  disabled={grant !== null}
                  onCheckedChange={(checked) =>
                    setActions((current) =>
                      checked === true
                        ? [...current, action]
                        : current.filter((item) => item !== action)
                    )
                  }
                />
                <FieldLabel htmlFor={`${id}-${action}`}>
                  {action === "read" ? "Read maintenance windows" : "Start or end maintenance"}
                </FieldLabel>
              </Field>
            ))}
            {error ? <Notice tone="warning" title="The requested access change failed." /> : null}
            {grant ? (
              <>
                <Field>
                  <FieldLabel htmlFor={`${id}-proof`}>Temporary proof</FieldLabel>
                  <Input
                    id={`${id}-proof`}
                    className="font-mono"
                    value={grant.proof}
                    readOnly
                    onFocus={(event) => event.target.select()}
                  />
                  <p className="text-xs text-muted-foreground">
                    Expires {formatDate(grant.expires_at)}. For CLI access, copy the proof to a
                    private (0600) file.
                  </p>
                </Field>
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      void run(async () => {
                        try {
                          await revokeMaintenanceAccess(grant.proof);
                          setGrant(null);
                          setError(false);
                        } catch {
                          setError(true);
                        }
                      });
                    }}
                  >
                    Revoke access
                  </Button>
                </div>
              </>
            ) : (
              <div>
                <PendingButton
                  type="submit"
                  pending={pending}
                  disabled={actions.length === 0}
                  pendingLabel="Issuing…"
                >
                  Issue temporary access
                </PendingButton>
              </div>
            )}
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
