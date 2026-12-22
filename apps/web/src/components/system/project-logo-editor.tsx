import {
  ALLOWED_PROJECT_ICON_UPLOAD_CONTENT_TYPES,
  MAX_PROJECT_ICON_UPLOAD_BYTES
} from "../../../../../packages/shared-types/src/index.js";
import { CameraIcon, GlobeIcon, Loader2Icon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState } from "react";

import {
  deleteProjectIcon,
  refreshProjectIcon,
  uploadProjectIcon,
  type ProjectRecord
} from "../../lib/api.js";
import { showErrorToast, showSuccessToast } from "../../lib/notify.js";
import { cn } from "../../lib/utils.js";
import { Button } from "../ui/button.js";
import { formatProjectWebsiteHost, ProjectAvatar } from "./project-avatar.js";

const ACCEPTED_ICON_TYPES = new Set<string>(ALLOWED_PROJECT_ICON_UPLOAD_CONTENT_TYPES);
const ICON_ACCEPT_ATTRIBUTE =
  "image/png,image/jpeg,image/webp,image/gif,image/x-icon,image/vnd.microsoft.icon,.ico";

function resolveUploadContentType(file: File): string | null {
  const normalized = file.type.trim().toLowerCase();
  if (ACCEPTED_ICON_TYPES.has(normalized)) {
    return normalized;
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".ico")) return "image/x-icon";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".gif")) return "image/gif";
  return null;
}

export function ProjectLogoEditor({
  project,
  canManage,
  disabled = false,
  onProjectUpdated
}: {
  project: ProjectRecord;
  canManage: boolean;
  disabled?: boolean;
  onProjectUpdated: (project: ProjectRecord) => void;
}): JSX.Element {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busyAction, setBusyAction] = useState<"upload" | "refresh" | "remove" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBusy = busyAction !== null;
  const controlsDisabled = disabled || !canManage || isBusy;
  const hasStoredIcon = Boolean(project.icon_source || project.icon_url);
  const websiteHost = formatProjectWebsiteHost(project.website_url);

  const statusText =
    project.icon_source === "custom"
      ? "Custom logo · PNG, JPEG, WebP, GIF, or ICO up to 2 MB."
      : project.icon_source === "favicon" && websiteHost
        ? `Fetched automatically from ${websiteHost}. Upload a logo to override.`
        : websiteHost
          ? `PNG, JPEG, WebP, GIF, or ICO up to 2 MB, or fetch from ${websiteHost}.`
          : "PNG, JPEG, WebP, GIF, or ICO up to 2 MB.";

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || controlsDisabled) return;

    setErrorMessage(null);

    if (file.size === 0) {
      setErrorMessage("Selected image file is empty.");
      return;
    }

    if (file.size > MAX_PROJECT_ICON_UPLOAD_BYTES) {
      setErrorMessage("Logo must be 2 MB or smaller.");
      return;
    }

    const contentType = resolveUploadContentType(file);
    if (contentType === null) {
      setErrorMessage("Use a PNG, JPEG, WebP, GIF, or ICO image.");
      return;
    }

    setBusyAction("upload");
    try {
      const uploadFile =
        file.type === contentType ? file : new File([file], file.name, { type: contentType });
      const updated = await uploadProjectIcon(project.project_id, uploadFile);
      onProjectUpdated(updated);
      showSuccessToast("Project logo updated.");
    } catch {
      setErrorMessage("Could not upload project logo. Try a PNG, JPEG, WebP, GIF, or ICO image.");
      showErrorToast("Could not upload project logo.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRefreshFromSite(): Promise<void> {
    if (controlsDisabled || !project.website_url) return;
    setErrorMessage(null);
    setBusyAction("refresh");
    try {
      const result = await refreshProjectIcon(project.project_id);
      onProjectUpdated(result.project);
      if (result.saved) {
        showSuccessToast("Project logo updated from website.");
      } else {
        setErrorMessage("No logo could be fetched from that website. You can upload one manually.");
      }
    } catch {
      setErrorMessage("Could not fetch logo from that website.");
      showErrorToast("Could not fetch project logo.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRemoveLogo(): Promise<void> {
    if (controlsDisabled || !hasStoredIcon) return;
    setErrorMessage(null);
    setBusyAction("remove");
    try {
      const updated = await deleteProjectIcon(project.project_id);
      onProjectUpdated(updated);
      showSuccessToast("Project logo removed.");
    } catch {
      setErrorMessage("Could not remove project logo.");
      showErrorToast("Could not remove project logo.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-2" data-slot="project-logo-editor">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={controlsDisabled}
          aria-label={hasStoredIcon ? "Change project logo" : "Upload project logo"}
          className={cn(
            "group relative shrink-0 rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
            controlsDisabled ? "cursor-default" : "cursor-pointer"
          )}
        >
          <ProjectAvatar project={project} size="xl" />
          {!controlsDisabled ? (
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              <CameraIcon className="size-4" />
            </span>
          ) : null}
        </button>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={controlsDisabled}
              onClick={() => fileInputRef.current?.click()}
            >
              {busyAction === "upload" ? (
                <Loader2Icon className="animate-spin" data-icon="inline-start" />
              ) : (
                <UploadIcon data-icon="inline-start" />
              )}
              {busyAction === "upload"
                ? "Uploading…"
                : hasStoredIcon
                  ? "Change logo"
                  : "Upload logo"}
            </Button>

            {project.website_url ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={controlsDisabled}
                onClick={() => void handleRefreshFromSite()}
              >
                {busyAction === "refresh" ? (
                  <Loader2Icon className="animate-spin" data-icon="inline-start" />
                ) : (
                  <GlobeIcon data-icon="inline-start" />
                )}
                {busyAction === "refresh" ? "Fetching…" : "Fetch from site"}
              </Button>
            ) : null}

            {hasStoredIcon ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={controlsDisabled}
                onClick={() => void handleRemoveLogo()}
              >
                {busyAction === "remove" ? (
                  <Loader2Icon className="animate-spin" data-icon="inline-start" />
                ) : (
                  <Trash2Icon data-icon="inline-start" />
                )}
                {busyAction === "remove" ? "Removing…" : "Remove"}
              </Button>
            ) : null}
          </div>

          <p className="text-xs text-muted-foreground">{statusText}</p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept={ICON_ACCEPT_ATTRIBUTE}
          className="sr-only"
          aria-label="Project logo file"
          disabled={controlsDisabled}
          onChange={(event) => void handleFileSelected(event)}
        />
      </div>

      {errorMessage === null ? null : (
        <p className="text-sm text-destructive" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
