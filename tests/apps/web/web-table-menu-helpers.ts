import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function openRowMenu(
  user: UserEvent,
  target: string | RegExp | HTMLElement
): Promise<HTMLElement> {
  const trigger =
    typeof target === "string" || target instanceof RegExp
      ? await screen.findByRole("button", { name: target })
      : within(target).getByRole("button", { name: /^Actions for / });
  await user.click(trigger);
  return screen.findByRole("menu");
}

export async function selectRowAction(
  user: UserEvent,
  target: string | RegExp | HTMLElement,
  action: string | RegExp
): Promise<void> {
  await user.click(within(await openRowMenu(user, target)).getByRole("menuitem", { name: action }));
}
