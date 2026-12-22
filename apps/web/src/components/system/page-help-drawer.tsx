import { BookOpenIcon, CheckIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

import { resolvePageHelp, resolvePageHelpDocHref } from "../../lib/page-help.js";
import { Button } from "../ui/button.js";
import { Separator } from "../ui/separator.js";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "../ui/sheet.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip.js";

export function PageHelpDrawer({
  pageDescription
}: {
  pageDescription?: string | null;
}): JSX.Element {
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const help = resolvePageHelp(location.pathname, pageDescription);
  const docsLinks = help.docsLinks ?? [];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`About ${help.title}`}
              data-slot="page-help-trigger"
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <InfoIcon className="size-4" aria-hidden="true" />
            </Button>
          </SheetTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end">
          About this view
        </TooltipContent>
      </Tooltip>

      <SheetContent
        side="right"
        className="w-[88vw] max-w-md gap-0 p-0 sm:max-w-md"
        data-slot="page-help-drawer"
      >
        <SheetHeader className="gap-1.5 border-b border-border/80 px-5 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">{help.title}</SheetTitle>
          <SheetDescription className="text-sm leading-6">{help.summary}</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {help.highlights.length > 0 ? (
            <section className="space-y-3" aria-label="Key capabilities">
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                What you can do here
              </h3>
              <ul className="space-y-2.5">
                {help.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm leading-6">
                    <span
                      aria-hidden="true"
                      className="mt-1 flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                    >
                      <CheckIcon className="size-2.5 stroke-[2.5]" />
                    </span>
                    <span className="text-foreground/90">{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {docsLinks.length > 0 ? (
            <>
              <Separator />
              <section className="space-y-2.5" aria-label="Documentation">
                <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Documentation
                </h3>
                <div className="flex flex-col gap-2">
                  {docsLinks.map((link) => (
                    <a
                      key={link.path || link.label}
                      href={resolvePageHelpDocHref(link.path)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center gap-2.5 rounded-lg border border-border/80 bg-card/60 px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <BookOpenIcon
                        className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{link.label}</span>
                      <ExternalLinkIcon
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                </div>
              </section>
            </>
          ) : null}
        </div>

        <SheetFooter className="border-t border-border/80 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setOpen(false)}
          >
            Done
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
