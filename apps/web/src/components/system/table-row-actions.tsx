import { EllipsisIcon, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from "../ui/alert-dialog.js";
import { Button } from "../ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "../ui/dropdown-menu.js";
import { TableCell, TableHead } from "../ui/table.js";

export interface TableRowAction {
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  destructive?: boolean;
  to?: string;
  onSelect?: () => void;
  confirm?: { title: string; description: string; label?: string; cancelLabel?: string };
}

export function TableActionsHead(): JSX.Element {
  const head = useRef<HTMLTableCellElement>(null);
  useLayoutEffect(() => {
    const table = head.current?.closest("table");
    const viewport = table?.closest<HTMLElement>('[data-slot="table-container"]');
    if (!table || !viewport) return;

    // Actions is the trailing column. Measure once per table, including when
    // async results widen it or a sidebar resize changes the available space.
    const update = (): void => {
      const remaining = viewport.scrollWidth - viewport.clientWidth - viewport.scrollLeft;
      table.toggleAttribute("data-actions-pinned", remaining > 1);
    };
    update();
    viewport.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    observer?.observe(viewport);
    observer?.observe(table);
    return () => {
      viewport.removeEventListener("scroll", update);
      observer?.disconnect();
      table.removeAttribute("data-actions-pinned");
    };
  }, []);

  return (
    <TableHead ref={head} className="w-px pr-3 text-right">
      Actions
    </TableHead>
  );
}

export function TableRowActions({
  label,
  actions
}: {
  label: string;
  actions: TableRowAction[];
}): JSX.Element {
  const [confirmation, setConfirmation] = useState<TableRowAction | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <TableCell
      className="w-px pr-3 text-right"
      data-row-menu={actions.length > 0 ? "" : undefined}
      data-row-interactive="true"
      onClick={(event) => {
        if (actions.length > 0) event.stopPropagation();
      }}
    >
      {actions.length === 0 ? (
        <span className="text-muted-foreground" aria-label="No actions available">
          —
        </span>
      ) : (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button ref={trigger} type="button" variant="ghost" size="icon-sm" aria-label={label}>
              <EllipsisIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-max max-w-72">
            <DropdownMenuGroup>
              {actions.map((action) => {
                const Icon = action.icon;
                const content = (
                  <>
                    <Icon aria-hidden="true" />
                    {action.label}
                  </>
                );
                return (
                  <DropdownMenuItem
                    key={action.label}
                    variant={action.destructive ? "destructive" : "default"}
                    disabled={action.disabled === true}
                    asChild={action.to !== undefined}
                    onSelect={() => {
                      if (action.confirm) setConfirmation(action);
                      else action.onSelect?.();
                    }}
                  >
                    {action.to === undefined ? content : <Link to={action.to}>{content}</Link>}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {confirmation?.confirm && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmation(null);
          }}
        >
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus({ preventScroll: true });
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmation.confirm.title}</AlertDialogTitle>
              <AlertDialogDescription>{confirmation.confirm.description}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{confirmation.confirm.cancelLabel ?? "Cancel"}</AlertDialogCancel>
              <AlertDialogAction
                variant={confirmation.destructive ? "destructive" : "default"}
                onClick={() => confirmation.onSelect?.()}
              >
                {confirmation.confirm.label ?? confirmation.label}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </TableCell>
  );
}
