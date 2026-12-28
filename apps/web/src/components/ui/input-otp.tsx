import * as React from "react";
import { cn } from "../../lib/utils.js";

export interface OtpInputProps {
  id?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean | undefined;
  autoFocus?: boolean | undefined;
  "aria-invalid"?: boolean | "true" | "false" | undefined;
  "aria-describedby"?: string | undefined;
  inputRef?: React.Ref<HTMLInputElement> | undefined;
  className?: string | undefined;
}

/** Accessible 6-box numeric OTP input backed by a single native `one-time-code`
 * input so OS autofill, paste, keyboard navigation, and form labels work reliably. */
export function OtpInput({
  id,
  value,
  onChange,
  length = 6,
  disabled = false,
  autoFocus = false,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  inputRef,
  className
}: OtpInputProps): JSX.Element {
  const internalRef = React.useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = React.useState(false);
  const [selection, setSelection] = React.useState<{ start: number; end: number }>({
    start: 0,
    end: 0
  });

  const normalized = value.replace(/\D+/g, "").slice(0, length);
  const isInvalid = ariaInvalid === true || ariaInvalid === "true";

  const assignRef = React.useCallback(
    (node: HTMLInputElement | null) => {
      internalRef.current = node;
      if (typeof inputRef === "function") {
        inputRef(node);
      } else if (inputRef && "current" in inputRef) {
        (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = node;
      }
    },
    [inputRef]
  );

  const syncSelection = React.useCallback(() => {
    const input = internalRef.current;
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    setSelection({ start, end });
  }, []);

  const handleClick = (event: React.MouseEvent<HTMLInputElement>): void => {
    const input = internalRef.current;
    if (!input) return;
    const rect = input.getBoundingClientRect();
    if (rect.width > 0) {
      const ratio = Math.max(0, Math.min(0.9999, (event.clientX - rect.left) / rect.width));
      const clickedIndex = Math.floor(ratio * length);
      const target = Math.min(clickedIndex, normalized.length);
      try {
        input.setSelectionRange(target, target);
      } catch {
        // Ignore selection errors in non-standard environments.
      }
    }
    syncSelection();
  };

  const hasRangeSelection = focused && selection.end > selection.start;
  const activeIndex = focused ? Math.min(selection.start, length - 1) : -1;

  return (
    <div data-slot="otp-input" className={cn("relative w-full", className)}>
      <div aria-hidden="true" className="grid grid-cols-6 gap-2 sm:gap-2.5">
        {Array.from({ length }, (_, index) => {
          const char = normalized[index] ?? "";
          const isSelected = hasRangeSelection && index >= selection.start && index < selection.end;
          const isActive = focused && !hasRangeSelection && index === activeIndex;
          const showCaret = isActive && char === "";
          return (
            <div
              key={index}
              data-slot="otp-slot"
              data-active={isActive || isSelected ? "true" : undefined}
              data-filled={char !== "" ? "true" : undefined}
              className={cn(
                "relative flex h-12 w-full items-center justify-center rounded-lg border border-input bg-transparent font-mono text-lg font-semibold tabular-nums text-foreground shadow-xs transition-[color,box-shadow,border-color] dark:bg-input/30",
                char !== "" && !isInvalid && "border-foreground/30",
                (isActive || isSelected) &&
                  (isInvalid
                    ? "z-10 border-destructive ring-[3px] ring-destructive/20 dark:ring-destructive/40"
                    : "z-10 border-ring ring-[3px] ring-ring/50"),
                isSelected && "bg-accent/60",
                isInvalid && "border-destructive dark:border-destructive/80",
                disabled && "opacity-50"
              )}
            >
              {char}
              {showCaret ? (
                <span className="pointer-events-none h-5 w-0.5 rounded-full bg-foreground animate-pulse motion-reduce:animate-none" />
              ) : null}
            </div>
          );
        })}
      </div>

      <input
        ref={assignRef}
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        disabled={disabled}
        value={normalized}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        className="absolute inset-0 z-20 h-full w-full cursor-text text-base opacity-0 disabled:cursor-not-allowed"
        onFocus={() => {
          setFocused(true);
          syncSelection();
        }}
        onBlur={() => setFocused(false)}
        onSelect={syncSelection}
        onKeyUp={syncSelection}
        onClick={handleClick}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text");
          const digits = pasted.replace(/\D+/g, "").slice(0, length);
          if (digits.length === 0) return;
          event.preventDefault();
          onChange(digits);
          const pos = Math.min(digits.length, length);
          setSelection({ start: pos, end: pos });
        }}
        onChange={(event) => {
          const digits = event.currentTarget.value.replace(/\D+/g, "").slice(0, length);
          onChange(digits);
          const pos = Math.min(digits.length, length);
          setSelection({ start: pos, end: pos });
        }}
      />
    </div>
  );
}
