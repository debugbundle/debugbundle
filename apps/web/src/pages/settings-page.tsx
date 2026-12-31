import { PendingButton } from "../components/system/pending-button.js";
import { NotificationSettings } from "../components/system/notification-settings.js";
import { DownloadIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { UserAvatar } from "../components/system/user-avatar.js";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "../components/ui/alert-dialog.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "../components/ui/card.js";
import { Field, FieldDescription, FieldLabel } from "../components/ui/field.js";
import { Input } from "../components/ui/input.js";
import { OtpInput } from "../components/ui/input-otp.js";
import { Notice } from "../components/ui/notice.js";
import { Separator } from "../components/ui/separator.js";
import {
  deleteAccount,
  exportAccountData,
  importAccountAvatarFromGravatar,
  requestAccountDeletionOtp
} from "../lib/api.js";
import { showErrorToast, showSuccessToast } from "../lib/notify.js";
import { useSession } from "../lib/session.js";
import { referralApi, formatReferralAmount } from "../lib/referral-api.js";

const DELETE_ACCOUNT_CONFIRMATION_TEXT = "Delete my account";

export function SettingsPage(): JSX.Element {
  const { session, setSession } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const [deleteOtp, setDeleteOtp] = useState("");
  const [hasRequestedDeleteOtp, setHasRequestedDeleteOtp] = useState(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImportingAvatar, setIsImportingAvatar] = useState(false);
  const [isRequestingDeleteOtp, setIsRequestingDeleteOtp] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [unpaidReferralMinor, setUnpaidReferralMinor] = useState<number | null>(null);

  useEffect(() => {
    if (!isDeleteDialogOpen) return;
    let cancelled = false;
    void referralApi
      .earnings()
      .then((res) => {
        if (cancelled || !res.balance) return;
        const unpaid =
          Math.max(0, res.balance.available_minor) +
          Math.max(0, res.balance.pending_minor) +
          Math.max(0, res.balance.claimed_minor);
        setUnpaidReferralMinor(unpaid > 0 ? unpaid : null);
      })
      .catch(() => {
        if (!cancelled) setUnpaidReferralMinor(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isDeleteDialogOpen]);

  useEffect(() => {
    if (!isDeleteDialogOpen) {
      setDeleteConfirmationText("");
      setDeleteOtp("");
      setHasRequestedDeleteOtp(false);
      setDeleteErrorMessage(null);
    }
  }, [isDeleteDialogOpen]);

  if (session === null) {
    return <Navigate replace to="/login" />;
  }

  const canManageOrganizationAccount = session.role === "owner";
  const hasEmailCredential = session.auth_methods.email;
  const hasGithubCredential = session.auth_methods.github;
  const deletionConfirmationMatched =
    deleteConfirmationText.trim() === DELETE_ACCOUNT_CONFIRMATION_TEXT;
  const deletionOtpValid = /^\d{6}$/.test(deleteOtp.trim());

  async function handleExportAccountData(): Promise<void> {
    if (!canManageOrganizationAccount) {
      return;
    }

    setIsExporting(true);

    try {
      const { blob, filename } = await exportAccountData();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
      showSuccessToast("Account export downloaded successfully.");
    } catch {
      showErrorToast("Could not download account export.");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleRequestDeleteOtp(): Promise<void> {
    if (!deletionConfirmationMatched) {
      setDeleteErrorMessage(`Type ${DELETE_ACCOUNT_CONFIRMATION_TEXT} exactly to continue.`);
      return;
    }

    setIsRequestingDeleteOtp(true);
    setDeleteErrorMessage(null);

    try {
      await requestAccountDeletionOtp({
        confirmation_text: deleteConfirmationText.trim()
      });
      setHasRequestedDeleteOtp(true);
      setDeleteOtp("");
      showSuccessToast("Verification code sent to your email.");
    } catch (error) {
      if (error instanceof Error && error.message === "account_deletion_verification_unavailable") {
        setDeleteErrorMessage("Email verification is unavailable right now. Try again later.");
      } else if (error instanceof Error && error.message === "rate_limited") {
        setDeleteErrorMessage("Too many attempts. Wait a moment and try again.");
      } else {
        setDeleteErrorMessage("Could not send the verification code.");
      }
      showErrorToast("Could not send the verification code.");
    } finally {
      setIsRequestingDeleteOtp(false);
    }
  }

  async function handleDeleteAccount(): Promise<void> {
    if (!deletionConfirmationMatched) {
      setDeleteErrorMessage(`Type ${DELETE_ACCOUNT_CONFIRMATION_TEXT} exactly to continue.`);
      return;
    }

    if (!deletionOtpValid) {
      setDeleteErrorMessage("Enter the six-digit verification code from your email.");
      return;
    }

    setIsDeleting(true);
    setDeleteErrorMessage(null);

    try {
      if (session === null) {
        return;
      }

      await deleteAccount({
        confirmation_text: deleteConfirmationText.trim(),
        otp: deleteOtp.trim()
      });
      setSession(null);
      setIsDeleteDialogOpen(false);
      showSuccessToast("Account deleted successfully.");
      void navigate("/login", { replace: true });
    } catch (error) {
      if (error instanceof Error && error.message === "other_owned_organizations_exist") {
        setDeleteErrorMessage(
          "Transfer or delete the other workspaces you own before deleting this account."
        );
      } else if (error instanceof Error && error.message === "other_owned_projects_exist") {
        setDeleteErrorMessage(
          "Delete any projects you still own in other workspaces before deleting this account."
        );
      } else if (error instanceof Error && error.message === "invalid_otp") {
        setDeleteErrorMessage(
          "That verification code is invalid or expired. Request a new code and try again."
        );
      } else if (error instanceof Error && error.message === "rate_limited") {
        setDeleteErrorMessage("Too many attempts. Wait a moment and try again.");
      } else {
        setDeleteErrorMessage("Could not delete this account.");
      }
      showErrorToast("Could not delete this account.");
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleImportGravatarAvatar(): Promise<void> {
    if (session === null) {
      return;
    }

    setIsImportingAvatar(true);

    try {
      const avatar = await importAccountAvatarFromGravatar();
      setSession({
        ...session,
        avatar_url: avatar.avatar_url
      });
      showSuccessToast("Avatar imported successfully.");
    } catch (error) {
      if (error instanceof Error && error.message === "gravatar_not_found") {
        showErrorToast("No Gravatar image was found for this email.");
      } else {
        showErrorToast("Could not import avatar.");
      }
    } finally {
      setIsImportingAvatar(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <NotificationSettings
            key={session.session_id}
            collapsible
            initialOpen={location.hash === "#notifications"}
          />

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <CardTitle>Account data export</CardTitle>
                <CardDescription>
                  Download a JSON archive of members, projects, tokens, incidents, and debugging
                  artifacts.
                </CardDescription>
              </div>
              <PendingButton
                icon={<DownloadIcon data-icon="inline-start" />}
                pending={isExporting}
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 self-start"
                onClick={() => void handleExportAccountData()}
                disabled={!canManageOrganizationAccount || isExporting}
              >
                {isExporting ? "Preparing export..." : "Download export"}
              </PendingButton>
            </CardHeader>
            {!canManageOrganizationAccount ? (
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Only owners can export or delete this account.
                </p>
              </CardContent>
            ) : null}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardAction>
                <Badge variant={session.email_verified_at === null ? "warning" : "success"}>
                  {session.email_verified_at === null ? "Unverified" : "Verified"}
                </Badge>
              </CardAction>
              <CardTitle>Profile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex items-center gap-3">
                <UserAvatar email={session.email} avatarUrl={session.avatar_url} size="lg" />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium break-all text-foreground">{session.email}</p>
                  <p className="capitalize text-muted-foreground">{session.role}</p>
                </div>
              </div>
              {session.email_verified_at === null ? (
                <Notice tone="warning" title="Verification required">
                  Verify your email before creating your first access token.
                </Notice>
              ) : null}
              <Separator />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  {session.avatar_url === null
                    ? "Initials fallback active"
                    : "Cached profile avatar active"}
                </p>
                <PendingButton
                  pending={isImportingAvatar}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleImportGravatarAvatar()}
                  disabled={isImportingAvatar}
                >
                  {isImportingAvatar ? "Importing..." : "Import from Gravatar"}
                </PendingButton>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sign-in methods</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Email code</span>
                <Badge variant={hasEmailCredential ? "secondary" : "outline"}>
                  {hasEmailCredential ? "Enabled" : "Unavailable"}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">GitHub OAuth</span>
                <Badge variant={hasGithubCredential ? "secondary" : "outline"}>
                  {hasGithubCredential ? "Enabled" : "Not connected"}
                </Badge>
              </div>
              {hasEmailCredential ? null : (
                <p className="pt-1 text-xs leading-5 text-muted-foreground">
                  This account currently relies on GitHub only. Request an email code from the login
                  screen if email access should be enabled.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="bg-destructive/5 ring-destructive/20">
            <CardHeader>
              <CardTitle>Delete account</CardTitle>
              <CardDescription>
                Permanently removes this account, its members, projects, incidents, tokens, and
                retained debugging artifacts. This cannot be undone.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {!canManageOrganizationAccount ? (
                <p className="text-sm text-muted-foreground">
                  Only owners can delete this account.
                </p>
              ) : null}
              <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
                <div className="flex justify-end">
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={!canManageOrganizationAccount || isDeleting}
                    >
                      <Trash2Icon data-icon="inline-start" />
                      Delete account
                    </Button>
                  </AlertDialogTrigger>
                </div>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete account</AlertDialogTitle>
                    <AlertDialogDescription>
                      Type{" "}
                      <span className="font-medium text-foreground">
                        {DELETE_ACCOUNT_CONFIRMATION_TEXT}
                      </span>
                      , then confirm the one-time email code before permanent deletion.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <div className="space-y-3">
                    {unpaidReferralMinor !== null ? (
                      <Notice tone="warning" title="Unpaid referral earnings on this account">
                        You have {formatReferralAmount(unpaidReferralMinor)} USD in unpaid or
                        in-progress referral earnings. Deleting your account unlinks your email from
                        payout notifications and receipt downloads—settle or export your referral
                        records first.
                      </Notice>
                    ) : null}
                    <Field>
                      <FieldLabel htmlFor="delete-account-confirmation-text">
                        Type the confirmation phrase
                      </FieldLabel>
                      <Input
                        id="delete-account-confirmation-text"
                        value={deleteConfirmationText}
                        onChange={(event) => setDeleteConfirmationText(event.currentTarget.value)}
                        placeholder={DELETE_ACCOUNT_CONFIRMATION_TEXT}
                        autoComplete="off"
                        autoCapitalize="sentences"
                        autoCorrect="off"
                        spellCheck={false}
                        disabled={isRequestingDeleteOtp || isDeleting}
                      />
                      <FieldDescription>
                        This extra phrase gate reduces accidental deletions before we email the
                        verification code.
                      </FieldDescription>
                    </Field>
                    {!hasRequestedDeleteOtp ? null : (
                      <Field>
                        <FieldLabel htmlFor="delete-account-otp">
                          Email verification code
                        </FieldLabel>
                        <OtpInput
                          id="delete-account-otp"
                          value={deleteOtp}
                          onChange={setDeleteOtp}
                          disabled={isRequestingDeleteOtp || isDeleting}
                        />
                        <FieldDescription>
                          Enter the six-digit code sent to {session.email}.
                        </FieldDescription>
                      </Field>
                    )}
                    {deleteErrorMessage === null ? null : (
                      <p className="text-sm text-destructive">{deleteErrorMessage}</p>
                    )}
                  </div>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={isRequestingDeleteOtp || isDeleting}>
                      Cancel
                    </AlertDialogCancel>
                    {hasRequestedDeleteOtp ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleRequestDeleteOtp()}
                          disabled={
                            isRequestingDeleteOtp || isDeleting || !deletionConfirmationMatched
                          }
                        >
                          {isRequestingDeleteOtp ? "Resending..." : "Resend code"}
                        </Button>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => void handleDeleteAccount()}
                          disabled={
                            isRequestingDeleteOtp ||
                            isDeleting ||
                            !deletionConfirmationMatched ||
                            !deletionOtpValid
                          }
                        >
                          {isDeleting ? "Deleting..." : "Delete account"}
                        </AlertDialogAction>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleRequestDeleteOtp()}
                        disabled={
                          isRequestingDeleteOtp || isDeleting || !deletionConfirmationMatched
                        }
                      >
                        {isRequestingDeleteOtp ? "Sending..." : "Send email code"}
                      </Button>
                    )}
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
