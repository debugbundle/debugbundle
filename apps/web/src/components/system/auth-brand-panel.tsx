import { LockIcon, ShieldAlertIcon, TerminalIcon } from "lucide-react";

import { resolvePublicHomeUrl } from "../../lib/external-links.js";
import { BrandLockup } from "./brand-lockup.js";

export type AuthBrandVariant = "login" | "signup";

const COPY_BY_VARIANT: Record<AuthBrandVariant, { headline: string; summary: string }> = {
  signup: {
    headline: "Turn production errors into agent-ready debug bundles.",
    summary:
      "Capture structured failure context once, inspect or redact before sharing, and let your coding agent trace the root cause."
  },
  login: {
    headline: "Pick up right where your investigation left off.",
    summary:
      "Review active incidents, application security findings, and structured debug bundles across every connected project."
  }
};

const VALUE_ANCHORS = [
  {
    icon: TerminalIcon,
    title: "Built for coding agents",
    detail: "Connect via CLI or MCP without granting raw logins to your logging stack."
  },
  {
    icon: ShieldAlertIcon,
    title: "Application security included",
    detail: "Automatic 401, 403, and 429 burst monitoring routed through your existing alerts."
  },
  {
    icon: LockIcon,
    title: "Redacted before sharing",
    detail: "Known tokens and credentials are scrubbed before evidence leaves your app."
  }
] as const;

// Faint perspective curves tucked along the right & bottom perimeter so the
// brand motif mirrors the public hero without crossing behind the copy.
const PERIMETER_CURVES = [
  {
    id: "auth-rail-1",
    d: "M 496 28 L 496 636 C 496 716 462 752 368 794 L 154 900",
    strokeWidth: 1.15,
    opacity: 0.78,
    dot: { r: 2.3, dur: "40s", begin: "-8s", staticX: 496, staticY: 248 }
  },
  {
    id: "auth-rail-2",
    d: "M 468 130 L 468 662 C 468 732 436 766 346 808 L 210 900",
    strokeWidth: 1.0,
    opacity: 0.62,
    dot: { r: 2.0, dur: "46s", begin: "-24s", staticX: 468, staticY: 462 }
  },
  {
    id: "auth-rail-3",
    d: "M 440 310 L 440 688 C 440 750 410 782 326 826 L 266 900",
    strokeWidth: 0.9,
    opacity: 0.46,
    dot: { r: 1.9, dur: "42s", begin: "-33s", staticX: 440, staticY: 640 }
  },
  {
    id: "auth-rail-4",
    d: "M 412 580 L 412 712 C 412 768 386 798 318 844 L 314 900",
    strokeWidth: 0.8,
    opacity: 0.34,
    dot: null
  }
] as const;

function AuthPerimeterSignal(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 520 900"
      preserveAspectRatio="xMaxYMid slice"
      className="auth-brand-signal pointer-events-none absolute inset-0 h-full w-full"
      fill="none"
      focusable="false"
    >
      <defs>
        <linearGradient id="auth-rail-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
          <stop offset="16%" stopColor="currentColor" stopOpacity="0.85" />
          <stop offset="80%" stopColor="currentColor" stopOpacity="0.95" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>

      <g stroke="url(#auth-rail-grad)" strokeLinecap="round">
        {PERIMETER_CURVES.map((curve) => (
          <path
            key={curve.id}
            id={curve.id}
            d={curve.d}
            strokeWidth={curve.strokeWidth}
            opacity={curve.opacity}
          />
        ))}
      </g>

      <g className="auth-brand-signal__dots-animated" fill="currentColor">
        {PERIMETER_CURVES.map((curve) =>
          curve.dot ? (
            <g key={`${curve.id}-dot`}>
              <animateMotion
                dur={curve.dot.dur}
                begin={curve.dot.begin}
                repeatCount="indefinite"
                calcMode="linear"
              >
                <mpath href={`#${curve.id}`} />
              </animateMotion>
              <animate
                attributeName="opacity"
                values="0;0.9;0.9;0"
                keyTimes="0;0.08;0.88;1"
                dur={curve.dot.dur}
                begin={curve.dot.begin}
                repeatCount="indefinite"
              />
              <circle r={curve.dot.r} />
            </g>
          ) : null
        )}
      </g>

      <g className="auth-brand-signal__dots-static" fill="currentColor">
        {PERIMETER_CURVES.map((curve) =>
          curve.dot ? (
            <circle
              key={`${curve.id}-static`}
              cx={curve.dot.staticX}
              cy={curve.dot.staticY}
              r={curve.dot.r}
              opacity={0.75}
            />
          ) : null
        )}
      </g>
    </svg>
  );
}

export function AuthBrandPanel({ variant }: { variant: AuthBrandVariant }): JSX.Element {
  const copy = COPY_BY_VARIANT[variant];
  const homeUrl = resolvePublicHomeUrl();

  return (
    <aside
      aria-label="DebugBundle overview"
      className="relative hidden min-h-screen flex-col justify-between overflow-hidden border-r border-border bg-muted/40 p-10 text-foreground dark:bg-card lg:flex xl:p-12"
    >
      <div aria-hidden="true" className="auth-brand-glow pointer-events-none absolute inset-0" />
      <AuthPerimeterSignal />

      <div className="relative z-10">
        <BrandLockup href={homeUrl} />
      </div>

      <div className="relative z-10 my-auto flex max-w-md flex-col gap-8 py-12">
        <div className="space-y-3">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Production debugging for AI coding agents
          </p>
          <h2 className="text-2xl font-semibold leading-snug tracking-tight text-foreground xl:text-[1.75rem]">
            {copy.headline}
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">{copy.summary}</p>
        </div>

        <ul className="space-y-5 border-t border-border/80 pt-7">
          {VALUE_ANCHORS.map((item) => (
            <li key={item.title} className="flex items-start gap-3.5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background/70 text-foreground/85"
              >
                <item.icon className="size-4" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-foreground">{item.title}</p>
                <p className="text-xs leading-5 text-muted-foreground">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative z-10 text-xs text-muted-foreground">
        <a href={homeUrl} className="transition-colors hover:text-foreground">
          debugbundle.com
        </a>
      </div>
    </aside>
  );
}
