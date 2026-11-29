import { PencilIcon, Trash2Icon } from "lucide-react";
import type { AlertRecord } from "../../lib/api.js";
import type { SlackDestinationRecord } from "../../lib/slack-api.js";
import {
  formatAlertChannelWithDestination,
  canManageAlertRule,
  formatAlertCondition,
  formatSeverityLifecycleScopeForAlert,
  formatSeverity,
  formatAlertCooldown
} from "../../lib/alert-form.js";
import { Badge } from "../ui/badge.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { TableActionsHead, TableRowActions } from "./table-row-actions.js";
import { AlertScopeSummary } from "./alert-scope-summary.js";

export function AlertRulesTable({
  alerts,
  slackDestinations,
  userId,
  effectiveRole,
  onEdit,
  onDelete
}: {
  alerts: AlertRecord[];
  slackDestinations: SlackDestinationRecord[];
  userId: string | undefined;
  effectiveRole: Parameters<typeof canManageAlertRule>[2];
  onEdit: (alert: AlertRecord) => void;
  onDelete: (alertId: string) => Promise<void>;
}): JSX.Element {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Channel</TableHead>
          <TableHead>Condition</TableHead>
          <TableHead>Scope</TableHead>
          <TableHead>Notify on</TableHead>
          <TableHead>Minimum severity</TableHead>
          <TableHead>Cooldown</TableHead>
          <TableHead>Status</TableHead>
          <TableActionsHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {alerts.map((alert) => (
          <TableRow key={alert.alert_id}>
            <TableCell className="font-medium">
              {formatAlertChannelWithDestination(alert, slackDestinations)}
            </TableCell>
            <TableCell>{formatAlertCondition(alert.condition_type)}</TableCell>
            <TableCell className="max-w-xs whitespace-normal break-words">
              <AlertScopeSummary alert={alert} />
              {alert.environments?.length ? (
                <div className="text-muted-foreground">
                  Environments: {alert.environments.join(", ")}
                </div>
              ) : null}
            </TableCell>
            <TableCell>{formatSeverityLifecycleScopeForAlert(alert)}</TableCell>
            <TableCell>
              {alert.severity_min === null ? "Any" : formatSeverity(alert.severity_min)}
            </TableCell>
            <TableCell>{formatAlertCooldown(alert.cooldown_seconds)}</TableCell>
            <TableCell>
              <Badge variant={alert.is_enabled ? "success" : "secondary"}>
                {alert.is_enabled ? "enabled" : "disabled"}
              </Badge>
            </TableCell>
            <TableRowActions
              label={`Actions for alert ${formatAlertChannelWithDestination(alert, slackDestinations)}`}
              actions={
                canManageAlertRule(alert, userId, effectiveRole)
                  ? [
                      { label: "Edit", icon: PencilIcon, onSelect: () => onEdit(alert) },
                      {
                        label: "Delete",
                        icon: Trash2Icon,
                        destructive: true,
                        confirm: {
                          title: "Delete alert rule",
                          description:
                            "This will permanently remove this alert rule. Incident lifecycle events will no longer be delivered through this channel.",
                          label: "Delete alert"
                        },
                        onSelect: () => void onDelete(alert.alert_id)
                      }
                    ]
                  : []
              }
            />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
