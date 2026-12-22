import { SignupOfferControl } from "../components/system/signup-offer-control.js";
import React, { useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { LoaderCircleIcon } from "lucide-react";
import { AuthBrandPanel, type AuthBrandVariant } from "../components/system/auth-brand-panel.js";
import { AuthLayout } from "../components/system/auth-layout.js";
import { CalloutCard } from "../components/system/callout-card.js";
import { GitHubMark } from "../components/system/github-mark.js";
import { Button } from "../components/ui/button.js";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "../components/ui/field.js";
import { Input } from "../components/ui/input.js";
import { OtpInput } from "../components/ui/input-otp.js";
import { Notice } from "../components/ui/notice.js";
import { Separator } from "../components/ui/separator.js";
import { buildApiUrl, requestEmailCode, verifyEmailCode } from "../lib/api.js";
import { trackWebDogfoodingConversion } from "../lib/dogfooding.js";
import { ApiRequestError } from "../lib/api-client.js";
import { showSuccessToast } from "../lib/notify.js";
import { pendingGithubFinding, setGithubFindingReturn } from "../lib/security-finding-link.js";
import { useSession } from "../lib/session.js";
import { resolveTurnstileSiteKey, TurnstileWidget } from "../components/system/turnstile-widget.js";
const GITHUB_START_HREF = buildApiUrl("/v1/auth/github/start");
const SIGNUP_TRIAL_STORAGE_KEY = "debugbundle.auth.signup_trial";
type AuthStep = "request" | "verify";
type RequestedTrialPlan = "solo" | "team" | "business";

interface AuthFieldErrors {
  email?: string;
  code?: string;
}

interface AuthRequestError {
  title: string;
  description: string;
}

function parseRequestedTrialPlan(value: string | null): RequestedTrialPlan | null {
  return value === "solo" || value === "team" || value === "business" ? value : null;
}

function readStoredSignupTrialPlan(): RequestedTrialPlan | null {
  if (typeof window === "undefined") {
    return null;
  }

  return parseRequestedTrialPlan(window.sessionStorage.getItem(SIGNUP_TRIAL_STORAGE_KEY));
}

function writeStoredSignupTrialPlan(plan: RequestedTrialPlan | null): void {
  if (typeof window === "undefined") {
    return;
  }

  if (plan === null) {
    window.sessionStorage.removeItem(SIGNUP_TRIAL_STORAGE_KEY);
    return;
  }

  window.sessionStorage.setItem(SIGNUP_TRIAL_STORAGE_KEY, plan);
}

function formatRequestedTrialPlanName(plan: RequestedTrialPlan): string {
  return plan === "solo" ? "Solo" : plan === "team" ? "Team" : "Business";
}

function validateEmailAddress(value: string): string | undefined {
  if (value.length === 0) {
    return "Enter your email address to receive a sign-in code.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Enter a valid email address so we can send your code.";
  }

  return undefined;
}

function validateVerificationCode(value: string): string | undefined {
  if (value.length === 0) {
    return "Enter the six-digit code from your email.";
  }

  if (!/^\d{6}$/.test(value)) {
    return "Enter all six digits from the code we sent you.";
  }

  return undefined;
}

function getAuthFieldErrors(step: AuthStep, email: string, code: string): AuthFieldErrors {
  const emailError = validateEmailAddress(email);
  const codeError = step === "verify" ? validateVerificationCode(code) : undefined;

  return {
    ...(emailError === undefined ? {} : { email: emailError }),
    ...(codeError === undefined ? {} : { code: codeError })
  };
}

function omitAuthFieldError(
  errors: AuthFieldErrors,
  field: keyof AuthFieldErrors
): AuthFieldErrors {
  const remaining = { ...errors };
  delete remaining[field];
  return remaining;
}

function GithubLink({
  returnPath,
  trialPlan,
  disabled = false
}: {
  returnPath?: string;
  trialPlan?: RequestedTrialPlan | null;
  disabled?: boolean;
} = {}): JSX.Element {
  const href =
    trialPlan === undefined || trialPlan === null
      ? GITHUB_START_HREF
      : `${GITHUB_START_HREF}?trial=${trialPlan}`;

  return (
    <Button asChild variant="outline" size="lg" className="w-full justify-center">
      <a
        href={href}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : undefined}
        onClick={(event) => {
          if (disabled) event.preventDefault();
          else setGithubFindingReturn(returnPath ?? null);
        }}
      >
        <GitHubMark data-icon="inline-start" />
        Continue with GitHub
      </a>
    </Button>
  );
}

function AuthMethodDivider(): JSX.Element {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <Separator className="flex-1" />
      <span>or</span>
      <Separator className="flex-1" />
    </div>
  );
}

function resolvePostAuthPath(nextPath: string | null): string {
  if (nextPath === null || nextPath.length === 0) {
    return "/dashboard";
  }

  if (!nextPath.startsWith("/") || nextPath.startsWith("//")) {
    return "/dashboard";
  }

  return nextPath;
}

function appendAuthPath(
  pathname: string,
  options: {
    nextPath: string;
    trialPlan?: RequestedTrialPlan | null;
  }
): string {
  const searchParams = new URLSearchParams();

  if (options.nextPath !== "/dashboard") {
    searchParams.set("next", options.nextPath);
  }
  if (
    options.trialPlan === "solo" ||
    options.trialPlan === "team" ||
    options.trialPlan === "business"
  ) {
    searchParams.set("trial", options.trialPlan);
  }

  const queryString = searchParams.toString();
  return queryString.length === 0 ? pathname : `${pathname}?${queryString}`;
}

function EmailAuthPage({
  title,
  description,
  alternateLinkHref,
  alternateLinkLabel,
  alternatePrompt,
  brandVariant,
  showTrialIntentPanel = false
}: {
  title: string;
  description: string;
  alternateLinkHref: string;
  alternateLinkLabel: string;
  alternatePrompt: string;
  brandVariant: AuthBrandVariant;
  showTrialIntentPanel?: boolean;
}): JSX.Element {
  const { session, setSession } = useSession();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const emailInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<AuthStep>("request");
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [requestError, setRequestError] = useState<AuthRequestError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [offerLoading, setOfferLoading] = useState(searchParams.has("offer"));
  const [postVerifyRedirectPath, setPostVerifyRedirectPath] = useState<string | null>(null);
  const turnstileSiteKey = resolveTurnstileSiteKey();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const postAuthPath = resolvePostAuthPath(searchParams.get("next"));
  const hasTrialQuery = searchParams.has("trial");
  const requestedTrialPlan =
    parseRequestedTrialPlan(searchParams.get("trial")) ??
    (hasTrialQuery ? null : readStoredSignupTrialPlan());
  const alternateHref = appendAuthPath(alternateLinkHref, {
    nextPath: postAuthPath,
    trialPlan: requestedTrialPlan
  });
  const offerParam = searchParams.get("offer");
  const alternateOfferHref = offerParam
    ? `${alternateHref}${alternateHref.includes("?") ? "&" : "?"}offer=${encodeURIComponent(offerParam)}`
    : alternateHref;
  const trialIntentRedirectPath =
    requestedTrialPlan === null
      ? postAuthPath
      : appendAuthPath("/billing", {
          nextPath: postAuthPath,
          trialPlan: requestedTrialPlan
        });
  const isVerifyStep = step === "verify";

  useEffect(() => {
    if (document.body.style.pointerEvents === "none") {
      document.body.style.pointerEvents = "";
    }

    document.body.removeAttribute("data-scroll-locked");
  }, []);

  useEffect(() => {
    if (isVerifyStep) {
      codeInputRef.current?.focus();
      return;
    }

    emailInputRef.current?.focus();
  }, [isVerifyStep]);

  useEffect(() => {
    writeStoredSignupTrialPlan(requestedTrialPlan);
  }, [requestedTrialPlan]);

  if (session !== null) {
    return <Navigate replace to={postVerifyRedirectPath ?? trialIntentRedirectPath} />;
  }

  function focusFirstInvalidField(errors: AuthFieldErrors): void {
    if (errors.email !== undefined) {
      emailInputRef.current?.focus();
      return;
    }

    if (errors.code !== undefined) {
      codeInputRef.current?.focus();
    }
  }

  function clearFieldError(field: keyof AuthFieldErrors): void {
    setFieldErrors((current) =>
      current[field] === undefined ? current : omitAuthFieldError(current, field)
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const normalizedEmail = email.trim();
    const normalizedCode = code.trim();
    const nextFieldErrors = getAuthFieldErrors(step, normalizedEmail, normalizedCode);

    setFieldErrors(nextFieldErrors);
    setRequestError(null);
    setEmail(normalizedEmail);
    setCode(normalizedCode);

    if (nextFieldErrors.email !== undefined || nextFieldErrors.code !== undefined) {
      focusFirstInvalidField(nextFieldErrors);
      return;
    }

    if (step === "request" && turnstileSiteKey !== null && turnstileToken === null) {
      setRequestError({
        title: "Verification required",
        description: "Complete the security verification check before requesting a sign-in code."
      });
      return;
    }

    setIsSubmitting(true);

    try {
      if (step === "request") {
        await requestEmailCode({
          email: normalizedEmail,
          accepted_terms: true,
          ...(requestedTrialPlan === null ? {} : { requested_trial_plan: requestedTrialPlan }),
          ...(turnstileToken === null ? {} : { turnstile_token: turnstileToken })
        });
        setStep("verify");
        setCode("");
        setTurnstileToken(null);
        showSuccessToast("Sign-in code sent successfully.");
      } else {
        const nextPath = trialIntentRedirectPath;
        const verified = await verifyEmailCode({
          email: normalizedEmail,
          code: normalizedCode,
          ...(requestedTrialPlan === null ? {} : { requested_trial_plan: requestedTrialPlan })
        });
        const { created_user: createdUser, ...nextSession } = verified;
        if (createdUser === true) {
          trackWebDogfoodingConversion("account_created");
        }
        setPostVerifyRedirectPath(nextPath);
        setSession(nextSession);
        writeStoredSignupTrialPlan(null);
        showSuccessToast("Signed in successfully.");
      }
    } catch (error) {
      if (step === "request" && turnstileSiteKey !== null) {
        setTurnstileToken(null);
        setTurnstileResetKey((value) => value + 1);
      }
      if (
        error instanceof ApiRequestError &&
        (error.code === "turnstile_token_required" ||
          error.code === "turnstile_verification_failed")
      ) {
        setRequestError({
          title: "Verification check failed",
          description: "Complete the security verification check and try again."
        });
      } else if (
        error instanceof ApiRequestError &&
        (error.status === 429 || error.code === "rate_limited")
      ) {
        setRequestError({
          title: "Too many requests",
          description: "Wait a moment before requesting another sign-in code."
        });
      } else {
        setRequestError(
          step === "request"
            ? {
                title: "Code could not be sent",
                description:
                  "We could not send a sign-in code right now. Check the address and try again."
              }
            : {
                title: "Code was not accepted",
                description: "That code is invalid or expired. Request a new code and try again."
              }
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendCode(): Promise<void> {
    const normalizedEmail = email.trim();
    const nextFieldErrors = getAuthFieldErrors("request", normalizedEmail, code);

    setFieldErrors(nextFieldErrors);
    setRequestError(null);
    setEmail(normalizedEmail);

    if (nextFieldErrors.email !== undefined) {
      focusFirstInvalidField(nextFieldErrors);
      return;
    }

    if (turnstileSiteKey !== null && turnstileToken === null) {
      setStep("request");
      setRequestError({
        title: "Verification required",
        description: "Complete the security verification check to request a new sign-in code."
      });
      return;
    }

    setIsSubmitting(true);

    try {
      await requestEmailCode({
        email: normalizedEmail,
        accepted_terms: true,
        ...(requestedTrialPlan === null ? {} : { requested_trial_plan: requestedTrialPlan }),
        ...(turnstileToken === null ? {} : { turnstile_token: turnstileToken })
      });
      setCode("");
      setTurnstileToken(null);
      showSuccessToast("New sign-in code sent successfully.");
    } catch {
      if (turnstileSiteKey !== null) {
        setTurnstileToken(null);
        setTurnstileResetKey((value) => value + 1);
      }
      setRequestError({
        title: "Code could not be resent",
        description: "We could not resend the sign-in code right now. Try again in a moment."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleUseDifferentEmail(): void {
    setStep("request");
    setCode("");
    setFieldErrors({});
    setRequestError(null);
    if (turnstileSiteKey !== null) {
      setTurnstileToken(null);
      setTurnstileResetKey((value) => value + 1);
    }
  }

  const emailErrorId = fieldErrors.email === undefined ? undefined : "email-auth-email-error";
  const codeErrorId = fieldErrors.code === undefined ? undefined : "email-auth-code-error";
  const requestErrorId = requestError === null ? undefined : "email-auth-request-error";

  const layoutTitle = isVerifyStep ? "Check your inbox" : title;
  const layoutDescription = isVerifyStep
    ? `Enter the six-digit code we sent to ${email}.`
    : description;

  return (
    <AuthLayout
      layout="split"
      aside={<AuthBrandPanel variant={brandVariant} />}
      title={layoutTitle}
      description={layoutDescription}
      className="px-4 sm:px-6"
    >
      {isVerifyStep ? null : (
        <SignupOfferControl
          autoLoad={showTrialIntentPanel || searchParams.has("offer")}
          presentedCode={searchParams.get("offer")}
          onLoading={setOfferLoading}
          onCodeCleared={() => {
            if (!searchParams.has("offer")) return;
            const next = new URLSearchParams(searchParams);
            next.delete("offer");
            // Consume the URL hint only after the cookie is cleared, so refresh and
            // alternate auth links cannot restore it. Preserve trial and return intent.
            void navigate(
              { pathname: location.pathname, search: next.toString(), hash: location.hash },
              {
                replace: true,
                state: location.state as unknown
              }
            );
          }}
        />
      )}
      <form className="flex flex-col gap-6" onSubmit={(event) => void handleSubmit(event)}>
        <FieldGroup>
          {!showTrialIntentPanel || requestedTrialPlan === null ? null : (
            <Notice
              title={`${formatRequestedTrialPlanName(requestedTrialPlan)} trial selected`}
              tone="info"
            >
              You&apos;re starting with a 14-day no-card trial.
            </Notice>
          )}
          {isVerifyStep ? (
            <Field data-invalid={fieldErrors.code !== undefined || undefined}>
              <FieldLabel htmlFor="email-auth-code">Six-digit code</FieldLabel>
              <OtpInput
                inputRef={codeInputRef}
                id="email-auth-code"
                value={code}
                disabled={isSubmitting}
                aria-invalid={fieldErrors.code !== undefined || undefined}
                aria-describedby={codeErrorId}
                onChange={(next) => {
                  setCode(next);
                  clearFieldError("code");
                  setRequestError(null);
                }}
              />
              <FieldDescription>
                Codes expire quickly. Request a new one if you switch emails or wait too long.
              </FieldDescription>
              {fieldErrors.code === undefined ? null : (
                <Notice id={codeErrorId} tone="destructive">
                  {fieldErrors.code}
                </Notice>
              )}
            </Field>
          ) : (
            <>
              <Field>
                <GithubLink
                  disabled={isSubmitting || offerLoading}
                  trialPlan={requestedTrialPlan}
                  returnPath={trialIntentRedirectPath}
                />
              </Field>
              <AuthMethodDivider />
              <div className="space-y-1">
                <p className="text-sm font-medium">Continue with email</p>
                <FieldDescription>
                  We&apos;ll send a six-digit code so you can sign in without a password.
                </FieldDescription>
              </div>
              <Field data-invalid={fieldErrors.email !== undefined || undefined}>
                <FieldLabel htmlFor="email-auth-email">
                  Email<span className="sr-only"> address</span>
                </FieldLabel>
                <Input
                  ref={emailInputRef}
                  id="email-auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  aria-invalid={fieldErrors.email !== undefined || undefined}
                  aria-describedby={emailErrorId}
                  onChange={(event) => {
                    setEmail(event.currentTarget.value);
                    clearFieldError("email");
                    setRequestError(null);
                  }}
                />
                {fieldErrors.email === undefined ? null : (
                  <Notice id={emailErrorId} tone="destructive">
                    {fieldErrors.email}
                  </Notice>
                )}
              </Field>
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                action="auth_request_code"
                resetKey={turnstileResetKey}
                onToken={(token) => {
                  setTurnstileToken(token);
                  if (token !== null) {
                    setRequestError(null);
                  }
                }}
              />
            </>
          )}
          {requestError === null ? null : (
            <Notice id={requestErrorId} tone="destructive" title={requestError.title}>
              {requestError.description}
            </Notice>
          )}
          <Field>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={isSubmitting || (!isVerifyStep && offerLoading)}
              aria-describedby={requestErrorId}
            >
              {isSubmitting ? <LoaderCircleIcon className="animate-spin" /> : null}
              <span>{isVerifyStep ? "Verify code" : "Send code"}</span>
            </Button>
            {isVerifyStep ? (
              <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  className="sm:flex-1"
                  disabled={isSubmitting}
                  onClick={() => void handleResendCode()}
                >
                  Resend code
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="sm:flex-1"
                  disabled={isSubmitting}
                  onClick={handleUseDifferentEmail}
                >
                  Use a different email
                </Button>
              </div>
            ) : (
              <FieldDescription className="text-center">
                {alternatePrompt}{" "}
                <Link
                  className="underline underline-offset-4 hover:text-foreground"
                  to={alternateOfferHref}
                >
                  {alternateLinkLabel}
                </Link>
              </FieldDescription>
            )}
          </Field>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}

export function LoginPage(): JSX.Element {
  return (
    <EmailAuthPage
      title="Continue to DebugBundle"
      description="Choose a login option below to access your account."
      alternatePrompt="Don't have an account?"
      alternateLinkHref="/signup"
      alternateLinkLabel="Sign up here"
      brandVariant="login"
    />
  );
}

export function SignupPage(): JSX.Element {
  return (
    <EmailAuthPage
      title="Create your account"
      description="Sign up with GitHub or email."
      alternatePrompt="Already have an account?"
      alternateLinkHref="/login"
      alternateLinkLabel="Login here"
      brandVariant="signup"
      showTrialIntentPanel
    />
  );
}

export function GithubAuthCallbackPage(): JSX.Element {
  const { session, refreshSession } = useSession();
  const [searchParams] = useSearchParams();
  const error = searchParams.get("error");
  const isNewSignup = searchParams.get("signup") === "1";
  const [isRefreshing, setIsRefreshing] = useState(error === null);
  const [finding] = useState(pendingGithubFinding);
  const recordedSignupRef = useRef(false);

  useEffect(() => {
    setGithubFindingReturn(null);
    if (error !== null) {
      setIsRefreshing(false);
      return;
    }

    void (async () => {
      try {
        const nextSession = await refreshSession();
        if (nextSession !== null && isNewSignup && !recordedSignupRef.current) {
          recordedSignupRef.current = true;
          trackWebDogfoodingConversion("account_created");
        }
      } finally {
        setIsRefreshing(false);
      }
    })();
  }, [error, isNewSignup, refreshSession]);

  useEffect(() => {
    if (session === null || !isNewSignup || error !== null || recordedSignupRef.current) {
      return;
    }
    recordedSignupRef.current = true;
    trackWebDogfoodingConversion("account_created");
  }, [error, isNewSignup, session]);

  if (session !== null) {
    return <Navigate replace to={error === null && finding ? finding : "/dashboard"} />;
  }

  const descriptionByError: Record<string, string> = {
    invalid_oauth_state:
      "The GitHub sign-in state expired or did not match this browser session. Start the sign-in flow again.",
    oauth_exchange_failed:
      "GitHub sign-in could not be completed. Check the local OAuth app configuration and try again."
  };

  return (
    <AuthLayout
      title="Continue with GitHub"
      description="Complete GitHub sign-in to start a browser session."
    >
      <div className="space-y-5">
        {isRefreshing ? (
          <CalloutCard
            eyebrow="GitHub sign-in"
            title="Completing sign-in"
            description="We are finalizing your GitHub session now."
          >
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <LoaderCircleIcon className="animate-spin" />
              Finalizing browser session
            </div>
          </CalloutCard>
        ) : (
          <CalloutCard
            eyebrow="GitHub sign-in"
            title="Sign-in was not completed"
            description={
              error === null
                ? "No active browser session was created. Start GitHub sign-in again."
                : (descriptionByError[error] ??
                  "GitHub sign-in could not be completed. Start the flow again.")
            }
            tone="warning"
          />
        )}

        {!isRefreshing ? (
          <div className="flex flex-col gap-3">
            <GithubLink />
            <Button asChild variant="ghost" className="w-full justify-center">
              <Link to="/login">Back to login</Link>
            </Button>
          </div>
        ) : null}
      </div>
    </AuthLayout>
  );
}
