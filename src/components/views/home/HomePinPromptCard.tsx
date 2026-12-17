import React, { useDeferredValue, useMemo, useState } from "react";
import { ArrowUpRight, Pin, Plus, X } from "lucide-react";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../../hooks/useAPWData";
import {
  formatCoachCredentials,
  formatEntityFlags,
  getAthleteDefaultSection,
  getEarnedCoachCertCount,
  getEarnedPlayerLevels,
  normalizeForSearch,
  rankSearchMatch,
} from "../../../lib/apw-utils";
import { useAppStore } from "../../../store/useAppStore";
import { APWSearchInput } from "../../common/APWSearchInput";
import { FoundationsMark, LevelMark } from "../../common/LevelMark";
import type { Athlete, ProfileSection } from "../../../types";

interface HomePinPromptCardProps {
  allAthletes: Athlete[];
  isLoading?: boolean;
  totalPlayers?: number;
  onPinAthlete: (slug: string) => void;
  onSelectAthlete: (athlete: Athlete, section?: ProfileSection) => void;
  onDismiss?: () => void;
}

export const HomePinPromptCard: React.FC<HomePinPromptCardProps> = ({
  allAthletes,
  isLoading = false,
  totalPlayers,
  onPinAthlete,
  onSelectAthlete,
  onDismiss,
}) => {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);

  const matches = useMemo(() => {
    const norm = normalizeForSearch(deferredQuery);
    if (!norm) return [];
    const isSingleChar = norm.length === 1;
    const terms = norm.split(/\s+/).filter(Boolean);
    const candidates: Array<{ athlete: Athlete; rank: number; weight: number }> = [];

    for (const athlete of allAthletes) {
      if (isSingleChar) {
        const nameWords = normalizeForSearch(athlete.name).split(/\s+/);
        if (!nameWords.some((w) => w.startsWith(norm))) continue;
      } else if (!terms.every((t) => athlete.searchKey.includes(t))) {
        continue;
      }
      const rank = rankSearchMatch(athlete.name, norm);
      const weight =
        athlete.totalRuns +
        (athlete.setterStats?.totalSets || 0) * 5 +
        getEarnedCoachCertCount(athlete.coaching) * 100 +
        (athlete.coaching?.total || 0);
      candidates.push({ athlete, rank, weight });
    }

    candidates.sort(
      (a, b) =>
        a.rank - b.rank ||
        b.weight - a.weight ||
        a.athlete.name.localeCompare(b.athlete.name),
    );
    return candidates.slice(0, 5).map((c) => c.athlete);
  }, [allAthletes, deferredQuery]);

  const trimmedQuery = query.trim();
  const hasQuery = normalizeForSearch(deferredQuery).length > 0;

  return (
    <section aria-label="Pin your profile">
      <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-display font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <Pin className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>PIN YOUR PROFILE</span>
            </div>
            <h2 className="text-sm sm:text-base font-display font-bold text-zinc-950 dark:text-white leading-snug">
              On the public record? Track your level-ups here.
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              Keep your level-ups, uncleared map spots, and side-by-side comparisons one tap away.
            </p>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Collapse pin profile prompt"
              title="Collapse"
              className="-mr-2 min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <APWSearchInput
          value={query}
          onValueChange={setQuery}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches.length > 0) {
              e.preventDefault();
              onPinAthlete(matches[0].slug);
            }
          }}
          placeholder={
            totalPlayers && totalPlayers > 0
              ? `search ${totalPlayers.toLocaleString()} players to pin...`
              : "search your name to pin..."
          }
          aria-label="Search your name to pin"
          containerClassName="max-w-md"
        />

        {hasQuery && (!isLoading || matches.length > 0) && (
          <div className="pt-0.5">
            {matches.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-900/40 px-3.5 py-2.5">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  No public record matches &ldquo;{trimmedQuery}&rdquo; yet.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    openSubmitModal({
                      athleteName: trimmedQuery.length >= 2 ? trimmedQuery : undefined,
                    })
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Submit your first clip</span>
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-white/[0.06] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-900/40 overflow-hidden">
                {matches.map((athlete) => {
                  const earnedLevels = getEarnedPlayerLevels(athlete);
                  const defaultSection = getAthleteDefaultSection(athlete);
                  const metaParts: string[] = [];
                  if (athlete.totalRuns > 0) {
                    metaParts.push(
                      `${athlete.totalRuns} ${athlete.totalRuns === 1 ? "run" : "runs"}`,
                    );
                  }
                  if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
                    metaParts.push(
                      `${athlete.setterStats.totalSets} ${athlete.setterStats.totalSets === 1 ? "set" : "sets"}`,
                    );
                  }
                  if (athlete.coaching) {
                    metaParts.push(formatCoachCredentials(athlete.coaching, { compact: true }));
                  }
                  if (athlete.countries.length > 0) {
                    metaParts.push(athlete.countries.slice(0, 2).join(", "));
                  }

                  return (
                    <li
                      key={athlete.slug}
                      className="flex items-center justify-between gap-1.5 px-3 py-1.5 hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <button
                        type="button"
                        onMouseEnter={() => prefetchAthleteDetail(athlete.slug)}
                        onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
                        onFocus={() => prefetchAthleteDetail(athlete.slug)}
                        onClick={() => onPinAthlete(athlete.slug)}
                        aria-label={`Pin ${athlete.name} as my profile`}
                        className="flex-1 min-w-0 min-h-[44px] text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {athlete.flag && (
                            <span className="emoji-font text-base leading-none shrink-0">
                              {formatEntityFlags(athlete.flag)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                                {athlete.name}
                              </span>
                              {earnedLevels.map((b) => (
                                <LevelMark key={b.trackLabel} level={b.level} size="xs" />
                              ))}
                              {athlete.foundations?.earned && (
                                <FoundationsMark size="xs" decorative={false} />
                              )}
                            </div>
                            {metaParts.length > 0 && (
                              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                                {metaParts.join(" · ")}
                              </div>
                            )}
                          </div>
                        </div>

                        <span className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold shrink-0 whitespace-nowrap">
                          <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Pin</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectAthlete(athlete, defaultSection)}
                        title={`View ${athlete.name}'s passport`}
                        aria-label={`View ${athlete.name}'s passport`}
                        className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                      >
                        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
