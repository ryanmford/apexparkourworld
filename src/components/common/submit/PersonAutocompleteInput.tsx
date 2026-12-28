import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Plus, User, X } from "lucide-react";
import {
  PERSON_LIST_DELIMITER_REGEX,
  cn,
  normalizeForSearch,
  splitPersonList,
} from "../../../lib/apw-utils";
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
  const [isSingleEditing, setIsSingleEditing] = useState(() => !value.trim());
  const [isMultiFocused, setIsMultiFocused] = useState(false);
  const [hasMultiDraft, setHasMultiDraft] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const restoreSingleOnCancelRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  // When an external value arrives while not focused (e.g. prefill), commit single row view
  useEffect(() => {
    if (!multi && !open) {
      setIsSingleEditing(!value.trim());
    }
  }, [multi, open, value]);

  const personLookup = useMemo(() => {
    const map = new Map<string, PersonSuggestion>();
    for (const p of people) {
      if (!map.has(p.key)) {
        map.set(p.key, p);
      }
    }
    return map;
  }, [people]);

  const resolvePersonMeta = (rawName: string): PersonSuggestion | null => {
    const key = normalizeForSearch(rawName);
    return key ? personLookup.get(key) ?? null : null;
  };

  const { committedMultiNames, multiDraftValue } = useMemo(() => {
    if (!multi) {
      return { committedMultiNames: [] as string[], multiDraftValue: "" };
    }
    if (isMultiFocused && hasMultiDraft && value) {
      const rawSegments = value.split(",");
      const committed = rawSegments
        .slice(0, -1)
        .flatMap((s) => splitPersonList(s));
      const draft = rawSegments[rawSegments.length - 1]?.replace(/^\s+/, "") ?? "";
      return { committedMultiNames: committed, multiDraftValue: draft };
    }
    return { committedMultiNames: splitPersonList(value), multiDraftValue: "" };
  }, [hasMultiDraft, isMultiFocused, multi, value]);

  const activeToken = multi ? multiDraftValue.trim() : value.trim();

  const matches = useMemo<PersonSuggestion[]>(() => {
    if (!multi) {
      return filterPersonSuggestions(people, activeToken);
    }
    return filterPersonSuggestions(people, activeToken, committedMultiNames);
  }, [activeToken, committedMultiNames, multi, people]);

  const canCommitCustomToken = useMemo(() => {
    if (!activeToken) return false;
    const norm = normalizeForSearch(activeToken);
    if (!norm) return false;
    if (multi && committedMultiNames.some((n) => normalizeForSearch(n) === norm)) {
      return false;
    }
    return !matches.some((m) => m.key === norm);
  }, [activeToken, committedMultiNames, matches, multi]);

  const totalOptionsCount = matches.length + (canCommitCustomToken ? 1 : 0);

  useEffect(() => {
    setActiveIndex(-1);
  }, [totalOptionsCount, activeToken]);

  const commitMultiToken = (rawName: string, matchedPerson?: PersonSuggestion) => {
    const tokens = matchedPerson ? [matchedPerson.name] : splitPersonList(rawName);
    if (tokens.length === 0) {
      setHasMultiDraft(false);
      onChange(committedMultiNames.join(", "));
      return;
    }
    const next = [...committedMultiNames];
    for (const token of tokens) {
      const norm = normalizeForSearch(token);
      if (!norm) continue;
      const existingIdx = next.findIndex((n) => normalizeForSearch(n) === norm);
      if (existingIdx !== -1) {
        next.splice(existingIdx, 1);
      }
      const canonical =
        (matchedPerson && tokens.length === 1 ? matchedPerson.name : undefined) ||
        resolvePersonMeta(token)?.name ||
        token;
      next.push(canonical);
    }
    setHasMultiDraft(false);
    onChange(next.join(", "));
    if (matchedPerson) {
      onSelectPerson?.(matchedPerson);
    }
    setOpen(false);
    setActiveIndex(-1);
  };

  const commitSingleToken = (rawName: string, matchedPerson?: PersonSuggestion) => {
    const clean = rawName.replace(/\s+/g, " ").trim();
    if (!clean) {
      restoreSingleOnCancelRef.current = null;
      onChange("");
      setIsSingleEditing(true);
      return;
    }
    const resolved = matchedPerson || resolvePersonMeta(clean) || undefined;
    const canonical = resolved?.name || clean;
    restoreSingleOnCancelRef.current = null;
    onChange(canonical);
    if (resolved) {
      onSelectPerson?.(resolved);
    }
    setIsSingleEditing(false);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleSelect = (person: PersonSuggestion) => {
    if (multi) {
      commitMultiToken(person.name, person);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      commitSingleToken(person.name, person);
    }
  };

  const handleRemoveMultiAt = (removeIndex: number) => {
    const nextCommitted = committedMultiNames.filter((_, idx) => idx !== removeIndex);
    const nextParts =
      hasMultiDraft && multiDraftValue.trim()
        ? [...nextCommitted, multiDraftValue.trim()]
        : nextCommitted;
    onChange(nextParts.join(", "));
  };

  const showCommittedSingle = !multi && !isSingleEditing && value.trim().length > 0;
  const singleResolved = showCommittedSingle ? resolvePersonMeta(value) : null;
  const showDropdown = open && totalOptionsCount > 0;
  const listboxId = `${id}-listbox`;

  if (showCommittedSingle) {
    return (
      <div className={cn("relative", className)}>
        <div className="w-full min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-between gap-2">
          <button
            id={id}
            type="button"
            onClick={() => {
              restoreSingleOnCancelRef.current = singleResolved?.name || value.trim();
              setIsSingleEditing(true);
              setOpen(true);
              window.requestAnimationFrame(() => {
                inputRef.current?.focus();
                inputRef.current?.select();
              });
            }}
            aria-label={`Edit ${ariaLabel}: ${singleResolved?.name || value.trim()}`}
            className="flex-1 min-w-0 min-h-[44px] py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0 text-sm font-medium text-zinc-950 dark:text-white">
              {singleResolved?.flag ? (
                <span className="emoji-font shrink-0" aria-hidden="true">
                  {singleResolved.flag}
                </span>
              ) : (
                <User className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{singleResolved?.name || value.trim()}</span>
            </span>
            <span className="inline-flex items-center gap-2 shrink-0">
              {singleResolved?.subtitle && (
                <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  {singleResolved.subtitle}
                </span>
              )}
              <Pencil className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
            </span>
          </button>

          {showClear && (
            <button
              type="button"
              onClick={() => {
                restoreSingleOnCancelRef.current = null;
                onChange("");
                setIsSingleEditing(true);
                setOpen(true);
                setActiveIndex(-1);
                window.requestAnimationFrame(() => inputRef.current?.focus());
              }}
              aria-label={`Clear ${ariaLabel}`}
              className="min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const inputValue = multi ? multiDraftValue : value;
  const hasClear = showClear && inputValue.trim().length > 0;

  return (
    <div className={cn("relative space-y-1.5", className)}>
      {multi && committedMultiNames.length > 0 && (
        <div className="space-y-1">
          {committedMultiNames.map((name, idx) => {
            const meta = resolvePersonMeta(name);
            return (
              <div
                key={`${normalizeForSearch(name) || name}-${idx}`}
                className="w-full min-h-[44px] pl-3 pr-1 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900/80 flex items-center justify-between gap-2"
              >
                <div className="flex-1 min-w-0 py-1.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 min-w-0 text-sm font-medium text-zinc-950 dark:text-white">
                    {meta?.flag ? (
                      <span className="emoji-font shrink-0" aria-hidden="true">
                        {meta.flag}
                      </span>
                    ) : (
                      <User className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{meta?.name || name}</span>
                  </span>
                  {meta?.subtitle && (
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                      {meta.subtitle}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveMultiAt(idx)}
                  aria-label={`Remove ${meta?.name || name} from ${ariaLabel}`}
                  className="min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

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
          value={inputValue}
          onFocus={() => {
            if (multi) setIsMultiFocused(true);
            setOpen(true);
          }}
          onBlur={() => {
            if (blurTimerRef.current !== null) {
              window.clearTimeout(blurTimerRef.current);
            }
            blurTimerRef.current = window.setTimeout(() => {
              setOpen(false);
              if (multi) {
                setIsMultiFocused(false);
                if (hasMultiDraft && multiDraftValue.trim()) {
                  commitMultiToken(multiDraftValue);
                } else {
                  setHasMultiDraft(false);
                }
              } else if (value.trim()) {
                commitSingleToken(value);
              } else if (restoreSingleOnCancelRef.current) {
                const prev = restoreSingleOnCancelRef.current;
                restoreSingleOnCancelRef.current = null;
                onChange(prev);
                setIsSingleEditing(false);
              }
            }, 160);
          }}
          onPaste={(e) => {
            if (!multi) return;
            const pasted = e.clipboardData?.getData("text") ?? "";
            if (!PERSON_LIST_DELIMITER_REGEX.test(pasted)) return;
            const tokens = splitPersonList(`${inputValue} ${pasted}`);
            if (tokens.length === 0) return;
            e.preventDefault();
            const merged = [...committedMultiNames];
            for (const tok of tokens) {
              const norm = normalizeForSearch(tok);
              if (!norm || merged.some((m) => normalizeForSearch(m) === norm)) continue;
              merged.push(resolvePersonMeta(tok)?.name || tok);
            }
            setHasMultiDraft(false);
            onChange(merged.join(", "));
            setOpen(false);
            setActiveIndex(-1);
          }}
          onChange={(e) => {
            const raw = e.target.value;
            if (multi) {
              if (PERSON_LIST_DELIMITER_REGEX.test(raw)) {
                const parts = raw.split(PERSON_LIST_DELIMITER_REGEX);
                const toCommit = parts
                  .slice(0, -1)
                  .map((s) => s.replace(/\s+/g, " ").trim())
                  .filter(Boolean);
                const remainder = parts[parts.length - 1]?.replace(/^\s+/, "") ?? "";
                const merged = [...committedMultiNames];
                for (const tok of toCommit) {
                  const norm = normalizeForSearch(tok);
                  if (!norm || merged.some((m) => normalizeForSearch(m) === norm)) continue;
                  merged.push(resolvePersonMeta(tok)?.name || tok);
                }
                if (remainder) {
                  setHasMultiDraft(true);
                  onChange([...merged, remainder].join(", "));
                } else {
                  setHasMultiDraft(false);
                  onChange(merged.join(", "));
                }
              } else {
                const cleanDraft = raw.replace(/^\s+/, "");
                if (cleanDraft.length > 0) {
                  setHasMultiDraft(true);
                  onChange(
                    committedMultiNames.length > 0
                      ? `${committedMultiNames.join(", ")}, ${cleanDraft}`
                      : cleanDraft,
                  );
                } else {
                  setHasMultiDraft(false);
                  onChange(committedMultiNames.join(", "));
                }
              }
            } else {
              onChange(raw);
            }
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && showDropdown) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % totalOptionsCount);
            } else if (e.key === "ArrowUp" && showDropdown) {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? totalOptionsCount - 1 : prev - 1));
            } else if (e.key === "Enter") {
              if (showDropdown && activeIndex >= 0) {
                e.preventDefault();
                if (activeIndex < matches.length && matches[activeIndex]) {
                  handleSelect(matches[activeIndex]);
                } else if (canCommitCustomToken) {
                  if (multi) {
                    commitMultiToken(activeToken);
                  } else {
                    commitSingleToken(activeToken);
                  }
                }
              } else if (activeToken) {
                e.preventDefault();
                if (multi) {
                  commitMultiToken(activeToken);
                } else {
                  commitSingleToken(activeToken);
                }
              }
            } else if (
              multi &&
              e.key === "Backspace" &&
              !inputValue &&
              committedMultiNames.length > 0
            ) {
              e.preventDefault();
              handleRemoveMultiAt(committedMultiNames.length - 1);
            } else if (
              e.key === "Escape" &&
              (open || (!multi && Boolean(restoreSingleOnCancelRef.current)))
            ) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              setActiveIndex(-1);
              if (!multi && restoreSingleOnCancelRef.current) {
                const prev = restoreSingleOnCancelRef.current;
                restoreSingleOnCancelRef.current = null;
                onChange(prev);
                setIsSingleEditing(false);
              }
            }
          }}
          placeholder={
            multi && committedMultiNames.length > 0 ? "Add another co-setter..." : placeholder
          }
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
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (multi) {
                setHasMultiDraft(false);
                onChange(committedMultiNames.join(", "));
              } else {
                if (!isSingleEditing) {
                  restoreSingleOnCancelRef.current = null;
                }
                onChange("");
              }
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
              <span className="font-medium text-xs sm:text-sm inline-flex items-center gap-1.5 min-w-0 overflow-hidden">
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

          {canCommitCustomToken && (
            <button
              id={`${id}-opt-${matches.length}`}
              type="button"
              role="option"
              aria-selected={activeIndex === matches.length}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActiveIndex(matches.length)}
              onClick={() => {
                if (multi) {
                  commitMultiToken(activeToken);
                  window.requestAnimationFrame(() => inputRef.current?.focus());
                } else {
                  commitSingleToken(activeToken);
                }
              }}
              className={cn(
                "w-full min-h-[44px] px-3 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors",
                activeIndex === matches.length
                  ? "bg-zinc-100 dark:bg-white/10 text-zinc-950 dark:text-white"
                  : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
              )}
            >
              <span className="font-medium text-xs sm:text-sm inline-flex items-center gap-1.5 min-w-0 overflow-hidden">
                <Plus className="w-3.5 h-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                <span className="truncate">Use &ldquo;{activeToken}&rdquo;</span>
              </span>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                New setter
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
