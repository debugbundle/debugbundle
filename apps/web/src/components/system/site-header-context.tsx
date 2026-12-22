import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface SiteHeaderContextValue {
  actionsTarget: HTMLDivElement | null;
  pageDescription: string | null;
  setPageDescription: (description: string | null) => void;
  breadcrumbTitle: string | null;
  setBreadcrumbTitle: (title: string | null) => void;
}

const SiteHeaderContext = createContext<SiteHeaderContextValue | null>(null);

export function SiteHeaderProvider({
  actionsTarget,
  children
}: {
  actionsTarget: HTMLDivElement | null;
  children: ReactNode;
}): JSX.Element {
  const [pageDescription, setPageDescription] = useState<string | null>(null);
  const [breadcrumbTitle, setBreadcrumbTitle] = useState<string | null>(null);

  const value = useMemo<SiteHeaderContextValue>(
    () => ({
      actionsTarget,
      pageDescription,
      setPageDescription,
      breadcrumbTitle,
      setBreadcrumbTitle
    }),
    [actionsTarget, pageDescription, breadcrumbTitle]
  );

  return <SiteHeaderContext.Provider value={value}>{children}</SiteHeaderContext.Provider>;
}

export function useOptionalSiteHeader(): SiteHeaderContextValue | null {
  return useContext(SiteHeaderContext);
}

export function useSiteHeaderActionsTarget(): HTMLDivElement | null {
  return useContext(SiteHeaderContext)?.actionsTarget ?? null;
}

export function useRegisterPageHelpDescription(description: string | undefined): void {
  const ctx = useContext(SiteHeaderContext);
  const setPageDescription = ctx?.setPageDescription;
  const trimmed = typeof description === "string" ? description.trim() : "";

  useEffect(() => {
    if (!setPageDescription) return;
    if (trimmed.length === 0) return;

    setPageDescription(trimmed);
    return () => {
      setPageDescription(null);
    };
  }, [setPageDescription, trimmed]);
}

export function useRegisterBreadcrumbTitle(title: string | null | undefined): void {
  const ctx = useContext(SiteHeaderContext);
  const setBreadcrumbTitle = ctx?.setBreadcrumbTitle;
  const trimmed = typeof title === "string" ? title.trim() : "";

  useEffect(() => {
    if (!setBreadcrumbTitle) return;
    if (trimmed.length === 0) {
      setBreadcrumbTitle(null);
      return;
    }

    setBreadcrumbTitle(trimmed);
    return () => {
      setBreadcrumbTitle(null);
    };
  }, [setBreadcrumbTitle, trimmed]);
}
