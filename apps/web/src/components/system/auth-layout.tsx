import type { ReactNode } from "react";

import {
  resolvePublicHomeUrl,
  resolvePublicPrivacyUrl,
  resolvePublicTermsUrl
} from "../../lib/external-links.js";
import { cn } from "../../lib/utils.js";
import { Card, CardContent, CardDescription, CardHeader } from "../ui/card.js";
import { FieldDescription } from "../ui/field.js";
import { BrandLockup } from "./brand-lockup.js";

function LegalNotice({ className }: { className?: string }): JSX.Element {
  const termsUrl = resolvePublicTermsUrl();
  const privacyUrl = resolvePublicPrivacyUrl();

  return (
    <FieldDescription className={cn("text-balance", className)}>
      By continuing, you agree to our{" "}
      <a
        href={termsUrl}
        className="underline underline-offset-4 hover:text-foreground"
        target="_blank"
        rel="noreferrer"
      >
        Terms of Service
      </a>{" "}
      and{" "}
      <a
        href={privacyUrl}
        className="underline underline-offset-4 hover:text-foreground"
        target="_blank"
        rel="noreferrer"
      >
        Privacy Policy
      </a>
      .
    </FieldDescription>
  );
}

export function AuthLayout({
  className,
  title,
  heading = title,
  description,
  children,
  contentClassName,
  layout = "centered",
  aside
}: {
  className?: string;
  title: string;
  heading?: string;
  description: string;
  children: ReactNode;
  contentClassName?: string;
  layout?: "centered" | "split";
  aside?: ReactNode;
}): JSX.Element {
  const homeUrl = resolvePublicHomeUrl();

  if (layout === "split") {
    return (
      <div className="grid min-h-screen bg-background text-foreground lg:grid-cols-[43%_57%]">
        {aside ?? null}

        <div
          className={cn(
            "flex min-h-screen flex-col items-center justify-center px-4 py-8 sm:px-6 md:px-10",
            className
          )}
        >
          <div className={cn("flex w-full max-w-[400px] flex-col gap-6", contentClassName)}>
            <div className="flex justify-center lg:hidden">
              <BrandLockup href={homeUrl} />
            </div>

            <div className="space-y-1.5 text-center lg:text-left">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">{heading}</h1>
              <p className="text-sm text-muted-foreground">{description}</p>
            </div>

            <div data-slot="auth-content" className="flex flex-col gap-5">
              {children}
            </div>

            <LegalNotice className="pt-2 text-center" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-screen flex-col items-center justify-center gap-6 bg-muted px-6 py-6 text-foreground md:p-10",
        className
      )}
    >
      <div className={cn("flex w-full max-w-md flex-col gap-6", contentClassName)}>
        <div className="flex justify-center">
          <BrandLockup href={homeUrl} />
        </div>

        <Card>
          <CardHeader className="text-center">
            <h1 className="text-xl font-semibold">{heading}</h1>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent data-slot="auth-content" className="flex flex-col gap-4">
            {children}
          </CardContent>
        </Card>

        <LegalNotice className="px-6 text-center" />
      </div>
    </div>
  );
}
