import { RotateCcwIcon, ShieldCheckIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  getProjectCapturePolicy,
  updateProjectCapturePolicy,
  type NoiseShieldKey,
  type NoiseShieldSettings,
  type NoiseShieldStatsSummary
} from "../../lib/api.js";
import { showErrorToast, showSuccessToast } from "../../lib/notify.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { CollapsibleCard } from "../ui/collapsible-card.js";
import { Switch } from "../ui/switch.js";
import { PendingButton } from "./pending-button.js";

interface ProjectNoiseShieldCardProps {
  projectId: string;
  initialOpen?: boolean;
  canEdit: boolean;
}

const DEFAULT_SHIELD_SETTINGS: NoiseShieldSettings = {
  filter_bots_and_crawlers: true,
  filter_browser_extensions: true,
  filter_opaque_script_errors: true,
  filter_browser_quirks_and_legacy: true,
  smart_resource_filtering: true,
  demote_rate_limit_429: true,
  threshold_transient_network_and_chunks: true
};

const SHIELD_ITEMS: Array<{
  key: NoiseShieldKey;
  label: string;
  actionLabel: string;
  description: string;
}> = [
  {
    key: "filter_bots_and_crawlers",
    label: "Bots, crawlers, and headless traffic",
    actionLabel: "Drops browser bot noise",
    description:
      "Filters search crawlers, AI scrapers, and automated browsers from opening browser or 4xx noise. Backend exceptions, 5xx errors, and Security burst tracking remain active."
  },
  {
    key: "filter_browser_extensions",
    label: "Browser extensions and injected WebViews",
    actionLabel: "Drops injected errors",
    description:
      "Drops extension frames, in-app WebView globals, wallet injector collisions without app stack frames, and browser translation assets."
  },
  {
    key: "filter_opaque_script_errors",
    label: "Opaque cross-origin Script errors",
    actionLabel: "Drops stackless Script error",
    description:
      'Filters stackless cross-origin "Script error." and "Window error" events that provide no actionable source location.'
  },
  {
    key: "filter_browser_quirks_and_legacy",
    label: "Legacy browsers and benign runtime quirks",
    actionLabel: "Drops legacy · demotes quirks",
    description:
      "Drops confirmed ancient browsers (IE, Chrome < 80, Safari < 13, Firefox < 78) and retains ResizeObserver loop and navigation AbortError events as context."
  },
  {
    key: "smart_resource_filtering",
    label: "Smart browser resource filtering",
    actionLabel: "Session-thresholded assets",
    description:
      "Drops hidden/unloaded tab interruptions, keeps third-party scripts and preloads/fonts as context, and requires repeated distinct-session failures before opening first-party image or script incidents."
  },
  {
    key: "demote_rate_limit_429",
    label: "Demote HTTP 429 rate limits to context",
    actionLabel: "Retains for Security",
    description:
      "Stops expected rate-limit throttling from opening operational incidents while still feeding Project Security rate-limit burst detection."
  },
  {
    key: "threshold_transient_network_and_chunks",
    label: "Transient browser network and stale-chunk dampening",
    actionLabel: "Session-thresholded errors",
    description:
      "Requires 3 distinct sessions within 15 minutes before opening incidents for generic Failed to fetch, Load failed, or stale deploy ChunkLoadError spikes. Confirmed first-party HTTP 5xx failures still alert immediately."
  }
];

function shieldsEqual(left: NoiseShieldSettings, right: NoiseShieldSettings): boolean {
  return SHIELD_ITEMS.every(({ key }) => left[key] === right[key]);
}

function isAllDefaults(settings: NoiseShieldSettings): boolean {
  return shieldsEqual(settings, DEFAULT_SHIELD_SETTINGS);
}

export function ProjectNoiseShieldCard({
  projectId,
  initialOpen = false,
  canEdit
}: ProjectNoiseShieldCardProps): JSX.Element {
  const baseId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(initialOpen);
  const [draft, setDraft] = useState<NoiseShieldSettings>(DEFAULT_SHIELD_SETTINGS);
  const [baseline, setBaseline] = useState<NoiseShieldSettings>(DEFAULT_SHIELD_SETTINGS);
  const [stats, setStats] = useState<NoiseShieldStatsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (initialOpen) {
      setOpen(true);
      if (typeof containerRef.current?.scrollIntoView === "function") {
        containerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, [initialOpen]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setErrorMessage(null);

    void getProjectCapturePolicy(projectId)
      .then((response) => {
        if (cancelled) return;
        const resolved = {
          ...DEFAULT_SHIELD_SETTINGS,
          ...(response.policy.noise_shield ?? {})
        };
        setDraft(resolved);
        setBaseline(resolved);
        setStats(response.noise_shield_stats ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMessage("Could not load Noise Shield settings.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, reloadNonce]);

  const activeCount = SHIELD_ITEMS.filter(({ key }) => draft[key]).length;
  const isDirty = !shieldsEqual(draft, baseline);

  async function handleSave(nextSettings: NoiseShieldSettings, resetAll = false): Promise<void> {
    if (!canEdit || isSaving) return;
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const updated = await updateProjectCapturePolicy(projectId, {
        noise_shield: resetAll ? null : nextSettings
      });
      const resolved = {
        ...DEFAULT_SHIELD_SETTINGS,
        ...(updated.policy.noise_shield ?? {})
      };
      setDraft(resolved);
      setBaseline(resolved);
      if (updated.noise_shield_stats !== undefined) {
        setStats(updated.noise_shield_stats);
      }
      showSuccessToast(
        resetAll ? "Noise Shield reset to recommended defaults." : "Noise Shield settings saved."
      );
    } catch {
      setErrorMessage(
        "Could not save Noise Shield settings. Your changes are still here; try again."
      );
      showErrorToast("Could not save Noise Shield settings.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div id="noise-shield" ref={containerRef}>
      <CollapsibleCard
        title="Noise Shield"
        description="Built-in false-positive protection enabled by default. Explicit capture rules always take precedence."
        open={open}
        onOpenChange={setOpen}
      >
        <div className="space-y-4">
          {isLoading ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading Noise Shield settings…
            </p>
          ) : errorMessage !== null && stats === null && isAllDefaults(baseline) && !isDirty ? (
            <div className="space-y-3">
              <p role="alert" className="text-sm text-destructive">
                {errorMessage}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReloadNonce((value) => value + 1)}
              >
                Retry
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <ShieldCheckIcon aria-hidden="true" className="size-4 shrink-0 text-primary" />
                  <span className="font-medium text-foreground">
                    {activeCount} of {SHIELD_ITEMS.length} protections active
                  </span>
                  <span aria-hidden="true" className="text-muted-foreground">
                    ·
                  </span>
                  {stats !== null && stats.total_filtered > 0 ? (
                    <span className="text-muted-foreground">
                      Filtered {stats.total_filtered.toLocaleString()} noisy{" "}
                      {stats.total_filtered === 1 ? "event" : "events"} in the last{" "}
                      {stats.window_days} days
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      No noisy events filtered in the last 7 days
                    </span>
                  )}
                </div>
                {stats !== null && stats.total_filtered > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {stats.dropped_count > 0 ? (
                      <Badge variant="secondary">
                        {stats.dropped_count.toLocaleString()} dropped
                      </Badge>
                    ) : null}
                    {stats.demoted_count > 0 ? (
                      <Badge variant="secondary">
                        {stats.demoted_count.toLocaleString()} context
                      </Badge>
                    ) : null}
                    {stats.thresholded_count > 0 ? (
                      <Badge variant="secondary">
                        {stats.thresholded_count.toLocaleString()} thresholded
                      </Badge>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {!canEdit ? (
                <p className="text-sm text-muted-foreground">
                  Only project owners and admins can change Noise Shield settings.
                </p>
              ) : null}

              {errorMessage !== null ? (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage}
                </p>
              ) : null}

              <div className="divide-y divide-border rounded-lg border border-border">
                {SHIELD_ITEMS.map((item) => {
                  const switchId = `${baseId}-${item.key}`;
                  const descId = `${baseId}-${item.key}-desc`;
                  const matchingStats = stats?.by_shield.filter(
                    (entry) => entry.shield_key === item.key
                  );
                  const shieldTotal =
                    matchingStats?.reduce((sum, entry) => sum + entry.event_count, 0) ?? 0;
                  const latestSample = matchingStats?.[0]?.last_sample_title ?? null;

                  return (
                    <div
                      key={item.key}
                      className="flex items-start justify-between gap-4 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor={switchId}
                            className="cursor-pointer text-sm font-medium text-foreground"
                          >
                            {item.label}
                          </label>
                          <Badge variant="outline" className="text-xs font-normal">
                            {item.actionLabel}
                          </Badge>
                          {shieldTotal > 0 ? (
                            <Badge variant="secondary" className="text-xs">
                              {shieldTotal.toLocaleString()} filtered (7d)
                            </Badge>
                          ) : null}
                        </div>
                        <p id={descId} className="text-xs leading-5 text-muted-foreground">
                          {item.description}
                        </p>
                        {latestSample !== null ? (
                          <p className="truncate text-xs text-muted-foreground">
                            Latest filtered: {latestSample}
                          </p>
                        ) : null}
                      </div>
                      <Switch
                        id={switchId}
                        aria-label={item.label}
                        aria-describedby={descId}
                        checked={draft[item.key]}
                        disabled={!canEdit || isSaving}
                        onCheckedChange={(checked) =>
                          setDraft((previous) => ({ ...previous, [item.key]: checked }))
                        }
                      />
                    </div>
                  );
                })}
              </div>

              {canEdit ? (
                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  {!isAllDefaults(draft) || !isAllDefaults(baseline) ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => void handleSave(DEFAULT_SHIELD_SETTINGS, true)}
                    >
                      <RotateCcwIcon data-icon="inline-start" />
                      Reset to defaults
                    </Button>
                  ) : null}
                  <PendingButton
                    type="button"
                    pending={isSaving}
                    pendingLabel="Saving..."
                    disabled={!isDirty || isSaving}
                    onClick={() => void handleSave(draft, false)}
                  >
                    Save Noise Shield
                  </PendingButton>
                </div>
              ) : null}
            </>
          )}
        </div>
      </CollapsibleCard>
    </div>
  );
}
