import { formatDate } from "../../lib/project-presentation.js";
import { TableCell } from "../ui/table.js";

export const tableTimestampHeadClassName = "w-px pr-3 text-right";

export function TableTimestampCell({ value }: { value: string }): JSX.Element {
  return (
    <TableCell className="pr-3 text-right text-muted-foreground tabular-nums">
      <time dateTime={value}>{formatDate(value)}</time>
    </TableCell>
  );
}
