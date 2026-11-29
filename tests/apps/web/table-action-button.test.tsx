// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { forwardRef, type SVGProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { TableActionButton } from "../../../apps/web/src/components/system/table-action-button.js";
import {
  TableActionsHead,
  TableRowActions
} from "../../../apps/web/src/components/system/table-row-actions.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../../../apps/web/src/components/ui/table.js";
import { TooltipProvider } from "../../../apps/web/src/components/ui/tooltip.js";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger
} from "../../../apps/web/src/components/ui/alert-dialog.js";

const TestIcon = forwardRef<SVGSVGElement, SVGProps<SVGSVGElement>>(function TestIcon(props, ref) {
  return <svg {...props} ref={ref} />;
});

describe("icon table actions", () => {
  it("pins a clipped actions column until it scrolls into view and responds to resizing", async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    const selectRow = vi.fn();
    let notifyResize: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe() {}
        unobserve() {}
        disconnect = disconnect;
      }
    );
    try {
      const { unmount } = render(
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Target</TableHead>
              <TableActionsHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow onClick={selectRow}>
              <TableCell>Health check</TableCell>
              <TableRowActions
                label="Actions for Health check"
                actions={[{ label: "Edit", icon: TestIcon, onSelect: edit }]}
              />
            </TableRow>
          </TableBody>
        </Table>
      );
      const table = screen.getByRole("table");
      const container = table.parentElement!;
      let viewportWidth = 840;
      Object.defineProperties(container, {
        scrollWidth: { get: () => 840 },
        clientWidth: { get: () => viewportWidth }
      });
      notifyResize();
      expect(table).not.toHaveAttribute("data-actions-pinned");
      viewportWidth = 400;
      notifyResize();
      expect(table).toHaveAttribute("data-actions-pinned");
      const button = screen.getByRole("button", { name: "Actions for Health check" });
      await user.tab();
      expect(button).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeVisible();
      await user.keyboard("{Enter}");
      expect(edit).toHaveBeenCalledOnce();
      expect(selectRow).not.toHaveBeenCalled();
      expect(button).toHaveFocus();
      // Approach the pinned menu from outside the row with only two pixels left to scroll.
      fireEvent.scroll(container, { target: { scrollLeft: 438 } });
      await user.click(document.body);
      expect(table).toHaveAttribute("data-actions-pinned");
      await user.click(button);
      expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeVisible();
      expect(container.scrollLeft).toBe(438);
      expect(selectRow).not.toHaveBeenCalled();
      await user.keyboard("{Escape}");
      fireEvent.scroll(container, { target: { scrollLeft: 440 } });
      expect(table).not.toHaveAttribute("data-actions-pinned");
      fireEvent.scroll(container, { target: { scrollLeft: 200 } });
      expect(table).toHaveAttribute("data-actions-pinned");
      unmount();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses the shared icon button with an accessible name and a keyboard tooltip", async () => {
    const user = userEvent.setup();
    const click = vi.fn();
    render(
      <TooltipProvider>
        <TableActionButton label="Edit" icon={TestIcon} onClick={click} />
      </TooltipProvider>
    );
    const button = screen.getByRole("button", { name: "Edit" });
    // Radix's asChild tooltip trigger owns data-slot; size and variant come from Button.
    expect(button).toHaveAttribute("data-variant", "ghost");
    expect(button).toHaveAttribute("data-size", "icon-sm");
    expect(button.textContent).toBe("");
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    await user.tab();
    expect(button).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Edit");
    await user.keyboard("{Enter}");
    expect(click).toHaveBeenCalledOnce();
  });

  it("preserves confirmation dialogs when used as their trigger", async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <TableActionButton label="Delete" icon={TestIcon} />
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogTitle>Delete rule</AlertDialogTitle>
            <AlertDialogDescription>Confirm deletion.</AlertDialogDescription>
          </AlertDialogContent>
        </AlertDialog>
      </TooltipProvider>
    );
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Delete rule");
  });

  it("preserves disabled states and specific accessible labels", async () => {
    const user = userEvent.setup();
    const click = vi.fn();
    render(
      <TooltipProvider>
        <TableActionButton
          label="Deleting…"
          aria-label="Delete rule Production alerts"
          icon={TestIcon}
          disabled
          onClick={click}
        />
      </TooltipProvider>
    );
    await user.click(screen.getByRole("button", { name: "Delete rule Production alerts" }));
    expect(click).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete rule Production alerts" })).toBeDisabled();
  });
});
