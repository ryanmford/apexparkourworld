import React, { useRef } from "react";
import { cn } from "../../lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  count?: number;
  title?: string;
  disabled?: boolean;
  activeClassName?: string;
  showCountOnMobile?: boolean;
  onPrefetch?: () => void;
}

export interface APWSegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  equalWidth?: boolean;
  size?: "md" | "sm" | "xs";
  fullWidthOnMobile?: boolean;
  className?: string;
  buttonClassName?: string;
  countClassName?: string;
}

/**
 * Equal-width WAI-ARIA segmented control (`inline-grid grid-flow-col auto-cols-fr`)
 * with locked 44px mobile touch targets, roving keyboard tabIndex, and dual-theme chrome.
 */
export function APWSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  equalWidth = true,
  size = "md",
  fullWidthOnMobile = false,
  className,
  buttonClassName,
  countClassName,
}: APWSegmentedControlProps<T>): React.ReactElement {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const enabledIndices = options
      .map((opt, i) => (opt.disabled ? -1 : i))
      .filter((i) => i >= 0);
    if (enabledIndices.length <= 1) return;
    const pos = enabledIndices.indexOf(idx);
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = enabledIndices[(pos + 1) % enabledIndices.length];
    else if (e.key === "ArrowLeft")
      nextIdx = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
    else if (e.key === "Home") nextIdx = enabledIndices[0];
    else if (e.key === "End") nextIdx = enabledIndices[enabledIndices.length - 1];
    if (nextIdx === null) return;
    e.preventDefault();
    const target = options[nextIdx];
    buttonRefs.current[nextIdx]?.focus();
    if (target && !target.disabled && target.value !== value) {
      onChange(target.value);
    }
  };

  const heightClass =
    size === "xs"
      ? "min-h-[44px] sm:min-h-[34px] h-[44px] sm:h-[34px] px-2.5 text-xs"
      : size === "sm"
        ? "min-h-[44px] sm:min-h-[30px] h-[44px] sm:h-[30px] px-2.5 text-[11px]"
        : "min-h-[44px] sm:min-h-[36px] h-[44px] sm:h-[36px] px-2.5 sm:px-3.5 text-xs";

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        equalWidth
          ? "inline-grid grid-flow-col auto-cols-fr"
          : fullWidthOnMobile
            ? "grid grid-flow-col auto-cols-fr sm:inline-flex sm:items-center"
            : "inline-flex items-center",
        fullWidthOnMobile && "w-full sm:w-auto",
        "bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 rounded-xl p-1 gap-0.5 shrink-0",
        className,
      )}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        const isDisabled = Boolean(opt.disabled);
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            disabled={isDisabled}
            aria-selected={active}
            aria-label={opt.ariaLabel}
            title={opt.title}
            tabIndex={active && !isDisabled ? 0 : -1}
            onPointerEnter={isDisabled ? undefined : opt.onPrefetch}
            onFocus={isDisabled ? undefined : opt.onPrefetch}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onClick={() => {
              if (!isDisabled && !active) onChange(opt.value);
            }}
            className={cn(
              heightClass,
              "min-w-[44px] sm:min-w-[36px] font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 sm:gap-1.5",
              isDisabled
                ? "opacity-40 cursor-not-allowed text-zinc-500 dark:text-zinc-500"
                : active
                  ? cn(
                      "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm cursor-pointer",
                      opt.activeClassName,
                    )
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer",
              buttonClassName,
            )}
          >
            <span className="inline-flex items-center gap-1 sm:gap-1.5">{opt.label}</span>
            {typeof opt.count === "number" && (opt.showCountOnMobile || opt.count > 0) && (
              <span
                className={cn(
                  opt.showCountOnMobile ? "inline" : "hidden sm:inline",
                  "font-mono text-[11px] font-medium tabular-nums",
                  active
                    ? "text-zinc-500 dark:text-zinc-300"
                    : "text-zinc-400 dark:text-zinc-500",
                  countClassName,
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
