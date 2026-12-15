import React, { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn, normalizeForSearch } from "../../../lib/apw-utils";
import {
  filterPersonSuggestions,
  type PersonSuggestion,
} from "../../../lib/submit-geo";

interface PersonAutocompleteInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelectPerson?: (person: PersonSuggestion) => void;
  people: ReadonlyArray<PersonSuggestion>;
  placeholder: string;
  ariaLabel: string;
  multi?: boolean;
  className?: string;
  showClear?: boolean;
}

export const PersonAutocompleteInput: React.FC<PersonAutocompleteInputProps> = ({
  id,
  value,
  onChange,
  onSelectPerson,
  people,
  placeholder,
  ariaLabel,
  multi = false,
  className,
  showClear = true,
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  const activeToken = useMemo(() => {
    if (!multi) return value.trim();
    const segments = value.split(",");
    return (segments[segments.length - 1] || "").trim();
  }, [multi, value]);

  const matches = useMemo<PersonSuggestion[]>(() => {
    if (!multi) {
      const exactKey = normalizeForSearch(activeToken);
      if (people.some((p) => p.key === exactKey && p.name === activeToken)) {
        return [];
      }
      return filterPersonSuggestions(people, activeToken);
    }
    const previousTokens = value
      .split(",")
      .slice(0, -1)
      .map((s) => s.trim())
      .filter(Boolean);
    return filterPersonSuggestions(people, activeToken, previousTokens);
  }, [activeToken, multi, people, value]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [matches.length, activeToken]);

  const handleSelect = (person: PersonSuggestion) => {
    if (multi) {
      const parts = value
        .split(",")
        .slice(0, -1)
        .map((s) => s.trim())
        .filter(Boolean);
      parts.push(person.name);
      onChange(parts.join(", "));
    } else {
      onChange(person.name);
    }
    onSelectPerson?.(person);
    setOpen(false);
    setActiveIndex(-1);
  };

  const hasClear = showClear && value.trim().length > 0;
  const showDropdown = open && matches.length > 0;
  const listboxId = `${id}-listbox`;

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && activeIndex >= 0 ? `${id}-opt-${activeIndex}` : undefined
          }
          aria-autocomplete="list"
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            if (blurTimerRef.current !== null) {
              window.clearTimeout(blurTimerRef.current);
            }
            blurTimerRef.current = window.setTimeout(() => setOpen(false), 160);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!showDropdown) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % matches.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? matches.length - 1 : prev - 1));
            } else if (e.key === "Enter" && activeIndex >= 0 && matches[activeIndex]) {
              e.preventDefault();
              handleSelect(matches[activeIndex]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              setActiveIndex(-1);
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoComplete="off"
          className={cn(
            "w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white",
            hasClear && "pr-11",
          )}
        />
        {hasClear && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(true);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            aria-label={`Clear ${ariaLabel}`}
            className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 divide-y divide-zinc-200/70 dark:divide-white/[0.06] overflow-hidden shadow-xl"
        >
          {matches.map((person, idx) => (
            <button
              key={person.key}
              id={`${id}-opt-${idx}`}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => handleSelect(person)}
              className={cn(
                "w-full min-h-[44px] px-3 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors",
                idx === activeIndex
                  ? "bg-zinc-100 dark:bg-white/10 text-zinc-950 dark:text-white"
                  : "text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
              )}
            >
              <span className="font-medium text-xs sm:text-sm truncate inline-flex items-center gap-1.5 min-w-0">
                {person.flag && (
                  <span className="emoji-font shrink-0" aria-hidden="true">
                    {person.flag}
                  </span>
                )}
                <span className="truncate">{person.name}</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                {person.subtitle}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
