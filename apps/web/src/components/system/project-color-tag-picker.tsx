import { CheckIcon, XIcon } from "lucide-react";
import type { ProjectColorTag } from "../../../../../packages/shared-types/src/index.js";
import { PROJECT_COLOR_TAG_OPTIONS } from "../../lib/project-color-tags.js";
import { cn } from "../../lib/utils.js";
import { Button } from "../ui/button.js";

const DARK_CHECKMARK_TAGS = new Set<ProjectColorTag>(["amber", "yellow", "lime"]);

export function ProjectColorTagPicker({
  value,
  onChange,
  disabled = false
}: {
  value: ProjectColorTag | null;
  onChange: (value: ProjectColorTag | null) => void;
  disabled?: boolean;
}): JSX.Element {
  function renderColorButton(option: (typeof PROJECT_COLOR_TAG_OPTIONS)[number]): JSX.Element {
    const isSelected = value === option.value;
    const useDarkCheckmark = DARK_CHECKMARK_TAGS.has(option.value);

    return (
      <Button
        key={option.value}
        type="button"
        variant="outline"
        size="icon-sm"
        aria-pressed={isSelected}
        aria-label={`Set color tag to ${option.label}`}
        className={cn(
          "rounded-full border-border/70 bg-background p-0 hover:bg-muted",
          isSelected && "border-foreground/70 ring-2 ring-foreground/20"
        )}
        disabled={disabled}
        onClick={() => onChange(option.value)}
      >
        <span
          aria-hidden="true"
          className="flex size-5 items-center justify-center rounded-full"
          style={{ backgroundColor: option.hex }}
        >
          {isSelected ? (
            <CheckIcon
              className={cn("size-3 stroke-[3]", useDarkCheckmark ? "text-zinc-950" : "text-white")}
            />
          ) : null}
        </span>
      </Button>
    );
  }

  function renderClearButton(): JSX.Element {
    return (
      <Button
        key="clear"
        type="button"
        variant="outline"
        size="icon-sm"
        aria-pressed={value === null}
        aria-label="Clear color tag"
        className={cn(
          "rounded-full border-border/70 bg-background text-muted-foreground hover:bg-muted",
          value === null && "border-foreground/70 text-foreground ring-2 ring-foreground/20"
        )}
        disabled={disabled}
        onClick={() => onChange(null)}
      >
        <XIcon className="size-3.5" />
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap gap-x-2 gap-y-1.5" data-project-color-tag-picker="true">
      {PROJECT_COLOR_TAG_OPTIONS.map((option, index) => (
        <div key={option.value} className="contents">
          {renderColorButton(option)}
          {index === 9 ? <span aria-hidden="true" className="hidden basis-full sm:block" /> : null}
        </div>
      ))}
      {renderClearButton()}
    </div>
  );
}
