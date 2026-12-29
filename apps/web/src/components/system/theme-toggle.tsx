import { useRef, type KeyboardEvent } from "react";
import { MonitorIcon, MoonIcon, SunIcon, SunMoonIcon } from "lucide-react";

import { type ThemeMode, useTheme } from "../../lib/theme.js";
import { cn } from "../../lib/utils.js";
import { Button } from "../ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from "../ui/dropdown-menu.js";

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeMode;
  label: string;
  icon: typeof SunIcon;
}> = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon }
];

/**
 * Standalone theme switcher button (Light / Dark / System).
 */
export function ThemeToggle(): JSX.Element {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          title="Switch color theme"
        >
          <SunIcon className="size-4 dark:hidden" aria-hidden="true" />
          <MoonIcon className="hidden size-4 dark:block" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme}
            onValueChange={(value) => {
              if (value === "light" || value === "dark" || value === "system") {
                setTheme(value);
              }
            }}
          >
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              return (
                <DropdownMenuRadioItem key={option.value} value={option.value}>
                  <Icon className="size-3.5" aria-hidden="true" />
                  {option.label}
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Compact inline theme switcher row ("Theme" + icon-only Light / Dark / System pill)
 * embedded inside the workspace user dropdown menu.
 */
export function ThemeMenuSection(): JSX.Element {
  const { theme, setTheme } = useTheme();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % THEME_OPTIONS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = THEME_OPTIONS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      event.stopPropagation();
      const nextOption = THEME_OPTIONS[nextIndex];
      if (nextOption) {
        setTheme(nextOption.value);
        optionRefs.current[nextIndex]?.focus();
      }
    }
  }

  return (
    <div className="flex h-8 items-center justify-between gap-2 px-1.5 text-sm select-none">
      <span className="flex items-center gap-1.5 text-popover-foreground">
        <SunMoonIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>Theme</span>
      </span>
      <div
        role="radiogroup"
        aria-label="Theme"
        className="inline-flex items-center gap-0.5 rounded-md bg-muted p-0.5"
      >
        {THEME_OPTIONS.map((option, index) => {
          const Icon = option.icon;
          const active = theme === option.value;
          return (
            <button
              key={option.value}
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={option.label}
              title={option.label}
              tabIndex={active ? 0 : -1}
              onClick={() => setTheme(option.value)}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
              className={cn(
                "flex size-6 cursor-pointer items-center justify-center rounded-[5px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-border/60 bg-background text-foreground shadow-xs"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
