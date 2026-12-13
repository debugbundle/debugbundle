import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { showSuccessToast } from "../../lib/notify.js";
import { DialogFormContent } from "./dialog-form-content.js";
import { PendingButton } from "./pending-button.js";
import { Button } from "../ui/button.js";
import { Dialog, DialogTrigger } from "../ui/dialog.js";
import { Field, FieldDescription, FieldLabel } from "../ui/field.js";
import { Input } from "../ui/input.js";
import { Notice } from "../ui/notice.js";

export function SnoozeDialog({
  id = "snooze-until",
  title,
  description,
  submitLabel,
  pendingLabel = "Snoozing...",
  successMessage,
  triggerLabel = "Snooze until...",
  disabled,
  onSubmit,
  onPendingChange,
  errorMessage
}: {
  id?: string;
  title: string;
  description: string;
  submitLabel: string;
  pendingLabel?: string;
  successMessage: string;
  triggerLabel?: string;
  disabled: boolean;
  onSubmit: (snoozedUntil: string) => Promise<void>;
  onPendingChange?: (pending: boolean) => void;
  errorMessage: (error: unknown) => string;
}): JSX.Element {
  const active = useRef(true);
  const [open, setOpen] = useState(false);
  const [until, setUntil] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const value = until.trim();
  const valid = z.string().datetime().safeParse(value).success && Date.parse(value) > Date.now();

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!valid || pending || disabled) return;
    setPending(true);
    onPendingChange?.(true);
    setError(null);
    try {
      await onSubmit(value);
      if (!active.current) return;
      setOpen(false);
      showSuccessToast(successMessage);
    } catch (cause) {
      if (active.current) setError(errorMessage(cause));
    } finally {
      if (active.current) {
        setPending(false);
        onPendingChange?.(false);
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setUntil(new Date(Date.now() + 7 * 86_400_000).toISOString());
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled || pending}>
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogFormContent
        title={title}
        description={description}
        onSubmit={(event) => void save(event)}
        footer={
          <PendingButton pending={pending} type="submit" disabled={!valid || pending || disabled}>
            {pending ? pendingLabel : submitLabel}
          </PendingButton>
        }
      >
        <Field data-invalid={!valid || undefined}>
          <FieldLabel htmlFor={id}>Snooze until (UTC)</FieldLabel>
          <Input
            id={id}
            value={until}
            disabled={pending}
            aria-invalid={!valid}
            aria-describedby={`${id}-description`}
            onChange={(event) => setUntil(event.currentTarget.value)}
          />
          <FieldDescription id={`${id}-description`}>
            {valid ? "ISO 8601 UTC timestamp." : "Enter a valid future ISO 8601 UTC timestamp."}
          </FieldDescription>
        </Field>
        {error === null ? null : <Notice tone="warning">{error}</Notice>}
      </DialogFormContent>
    </Dialog>
  );
}
