import { snoozeImprovement, type ImprovementRecord } from "../../lib/api.js";
import { SnoozeDialog } from "./snooze-dialog.js";

export function ImprovementSnoozeDialog({
  improvementId,
  disabled,
  onSnoozed,
  onPendingChange,
  errorMessage
}: {
  improvementId: string;
  disabled: boolean;
  onSnoozed: (record: ImprovementRecord) => void;
  onPendingChange: (pending: boolean) => void;
  errorMessage: (error: unknown) => string;
}): JSX.Element {
  return (
    <SnoozeDialog
      id="improvement-snooze-until"
      title="Snooze improvement"
      description="Choose when this improvement should become active again."
      submitLabel="Snooze improvement"
      successMessage="Improvement snoozed successfully."
      disabled={disabled}
      onPendingChange={onPendingChange}
      errorMessage={errorMessage}
      onSubmit={async (value) => {
        const result = await snoozeImprovement(improvementId, value);
        onSnoozed(result);
      }}
    />
  );
}
