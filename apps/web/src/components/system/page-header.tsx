import type { HTMLAttributes } from "react";
import { createPortal } from "react-dom";

import { cn } from "../../lib/utils.js";
import { useOptionalSiteHeader, useRegisterPageHelpDescription } from "./site-header-context.js";

export interface PageHeaderProps extends HTMLAttributes<HTMLDivElement> {
  description?: string;
  actions?: React.ReactNode;
}

export function PageHeader({
  className,
  description,
  actions,
  ...props
}: PageHeaderProps): JSX.Element | null {
  const siteHeader = useOptionalSiteHeader();
  useRegisterPageHelpDescription(description);

  // Inside the authenticated app shell, page descriptions live in the top-right
  // Info/Help drawer and page-level actions portal into the top-right SiteHeader.
  if (siteHeader !== null) {
    if (actions === undefined || actions === null || actions === false) {
      return null;
    }

    if (siteHeader.actionsTarget !== null) {
      return createPortal(actions, siteHeader.actionsTarget);
    }

    return null;
  }

  // Standalone fallback for isolated component tests rendered outside ProtectedShell.
  const hasDescription = typeof description === "string" && description.trim().length > 0;
  if (!hasDescription && actions === undefined) {
    return null;
  }

  return (
    <div
      data-slot="page-header"
      className={cn(
        "flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between",
        className
      )}
      {...props}
    >
      {!hasDescription ? null : (
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
      )}
      {actions === undefined ? null : (
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:ml-auto lg:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}
