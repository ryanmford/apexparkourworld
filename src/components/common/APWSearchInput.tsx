import React from "react";
import { Search, X } from "lucide-react";
import { cn } from "../../lib/cn";

export interface APWSearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: string;
  onValueChange: (value: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  clearOnEscape?: boolean;
  containerClassName?: string;
}

/**
 * Unified APEX PARKOUR WORLD search input.
 * - Uses `.apw-input-text` (unconditional 16px / 1rem across touch, iPadOS + Magic Keyboard, and desktop to prevent WebKit focus zoom).
 * - Attaches a clean rounded `focus-within` ring to the full container (icon + input + clear button).
 * - Guarantees >=44px touch target height and clear button hit area.
 * - Clears non-empty input on Escape (preventing parent modals from closing unexpectedly).
 */
export const APWSearchInput = React.forwardRef<HTMLInputElement, APWSearchInputProps>(
  (
    {
      value,
      onValueChange,
      onClear,
      clearLabel = "Clear search",
      clearOnEscape = true,
      containerClassName,
      className,
      onKeyDown,
      ...inputProps
    },
    ref,
  ) => {
    const handleClear = () => {
      if (onClear) {
        onClear();
      } else {
        onValueChange("");
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      if (clearOnEscape && e.key === "Escape" && value.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleClear();
      }
    };

    return (
      <div
        className={cn(
          "flex items-center w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 transition-colors focus-within:border-zinc-400 dark:focus-within:border-white/25 focus-within:ring-2 focus-within:ring-zinc-950/15 dark:focus-within:ring-white/20",
          containerClassName,
        )}
      >
        <Search
          className="w-4 h-4 text-zinc-500 dark:text-zinc-400 ml-3.5 shrink-0 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={ref}
          type="text"
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className={cn(
            "w-full min-w-0 min-h-[44px] bg-transparent pl-2.5 py-2 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 outline-none focus-visible:outline-none",
            value ? "pr-1" : "pr-3.5",
            className,
          )}
          {...inputProps}
        />
        {value && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={clearLabel}
            className="min-w-[44px] min-h-[44px] rounded-r-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  },
);

APWSearchInput.displayName = "APWSearchInput";
