import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, MapPin, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import {
  CONFIG,
  buildAuditPostTemplate,
  buildSisterAppUrl,
  buildSisterSpotUrl,
  cn,
  copyTextWithFallback,
  rankSearchMatch,
  type AuditSubmissionCategory,
} from "../../lib/apw-utils";
import { resolveAthleteLookup } from "../../lib/apw-meta";
import type { SpotRecord } from "../../types";
import { APWModalShell } from "./APWModalShell";
import { APWSearchInput } from "./APWSearchInput";

const SUBMISSION_CATEGORIES: Array<{
  id: AuditSubmissionCategory;
  label: string;
}> = [
  { id: "speed", label: "Speed" },
  { id: "skill", label: "Skill" },
  { id: "free", label: "Free" },
  { id: "foundations", label: "Foundations" },
  { id: "coaching", label: "Coaching" },
];

export const APWSubmitModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isSubmitModalOpen);
  const setIsOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const submitPrefill = useAppStore((s) => s.submitPrefill);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const theme = useAppStore((s) => s.theme);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const spots = useDataStore((s) => s.spots);

  const [category, setCategory] = useState<AuditSubmissionCategory>("speed");
  const [pickedSpot, setPickedSpot] = useState<SpotRecord | null>(null);
  const [spotSearch, setSpotSearch] = useState("");
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const handleClose = useCallback(() => setIsOpen(false), [setIsOpen]);

  useEffect(() => {
    if (isOpen) {
      if (submitPrefill?.category) {
        setCategory(submitPrefill.category);
      }
      setPickedSpot(null);
      setSpotSearch("");
      setCopiedTemplate(false);
    } else {
      setPickedSpot(null);
      setSpotSearch("");
      setCopiedTemplate(false);
    }
  }, [isOpen, submitPrefill]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const pinnedAthlete = pinnedAthleteSlug
    ? resolveAthleteLookup(pinnedAthleteSlug, allAthletes, bySlug) ?? undefined
    : undefined;
  const prefillAppliesToCategory = Boolean(
    submitPrefill && (!submitPrefill.category || submitPrefill.category === category),
  );
  const prefillTargetName = prefillAppliesToCategory ? submitPrefill?.targetName?.trim() : undefined;
  const isSpotCategory = category === "speed" || category === "skill";
  const showSpotPicker = isSpotCategory && !prefillTargetName && spots.length > 0;

  const pickedSpotLocation = pickedSpot
    ? [pickedSpot.city, pickedSpot.country].filter(Boolean).join(", ")
    : undefined;

  const activeTargetName = prefillTargetName || (isSpotCategory ? pickedSpot?.name : undefined);
  const activeLocation =
    (prefillAppliesToCategory ? submitPrefill?.location?.trim() : undefined) ||
    (isSpotCategory ? pickedSpotLocation : undefined) ||
    pinnedAthlete?.hometown ||
    pinnedAthlete?.homeCountry;

  const matchingSpots = useMemo(() => {
    if (!showSpotPicker) return [];
    const trackSpots = spots.filter((s) => s.track === category);
    const trimmed = spotSearch.trim();
    if (!trimmed) {
      return trackSpots.slice(0, 6);
    }
    const scored: Array<{ spot: SpotRecord; score: number }> = [];
    for (const spot of trackSpots) {
      const nameRank = rankSearchMatch(spot.name, trimmed);
      const locRank = rankSearchMatch(
        `${spot.city} ${spot.state || ""} ${spot.country}`,
        trimmed,
      );
      const score = nameRank < 4 ? nameRank : locRank < 4 ? locRank + 0.5 : 4;
      if (score < 4) {
        scored.push({ spot, score });
      }
    }
    scored.sort((a, b) => a.score - b.score || a.spot.name.localeCompare(b.spot.name));
    return scored.slice(0, 6).map((item) => item.spot);
  }, [category, showSpotPicker, spotSearch, spots]);

  const auditTemplate = useMemo(
    () =>
      buildAuditPostTemplate({
        category,
        athleteName: submitPrefill?.athleteName?.trim() || pinnedAthlete?.name,
        targetName: activeTargetName,
        location: activeLocation,
      }),
    [activeLocation, activeTargetName, category, pinnedAthlete?.name, submitPrefill?.athleteName],
  );

  const sisterAppBridge = useMemo(() => {
    if (category !== "speed" && category !== "skill") return null;
    const matchedSpot =
      pickedSpot ||
      (prefillTargetName
        ? spots.find(
            (s) =>
              s.track === category &&
              s.name.trim().toLowerCase() === prefillTargetName.toLowerCase(),
          ) ?? null
        : null);
    const href = matchedSpot
      ? buildSisterSpotUrl(matchedSpot, theme)
      : buildSisterAppUrl(
          category === "speed" ? CONFIG.LINKS.SPEED_RUN : CONFIG.LINKS.SKILL_RUN,
          { theme },
        );
    return {
      appName: category === "speed" ? "Apex Speed Run" : "Apex Skill Run",
      href,
      spotName: matchedSpot?.name ?? null,
    };
  }, [category, pickedSpot, prefillTargetName, spots, theme]);

  const handleCopyTemplate = async () => {
    const ok = await copyTextWithFallback(auditTemplate);
    if (ok) {
      setCopiedTemplate(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedTemplate(false), 2000);
    }
  };

  return (
    <APWModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Verify your progress"
      zLayer="overlay"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/10">
        <h2 className="font-display text-lg font-bold tracking-tight">
          Verify Your Progress
        </h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close verification dialog"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Every level-up, Foundations assignment, and coaching credential on APEX PARKOUR WORLD is backed by public video proof and community audit.
        </p>

        <div className="space-y-4">
          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              01
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Film clear, uncut proof
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Show clean start/stop touches for Speed runs, full execution for Skill runs and Free runs, or complete movement reps for Foundations assignments.
              </p>
            </div>
          </div>

          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              02
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Host your video publicly
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Upload raw clips to YouTube, Instagram, or the{" "}
                <a
                  href={CONFIG.LINKS.GOOGLE_DRIVE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-950 dark:text-white font-medium underline underline-offset-2 decoration-zinc-400 dark:decoration-zinc-500 hover:decoration-current transition-colors"
                >
                  public APW Google Drive
                </a>
                .
              </p>
            </div>
          </div>

          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              03
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Copy audit template &amp; post on Skool
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Copy the template below and paste it with your proof link in{" "}
                <a
                  href={CONFIG.LINKS.SKOOL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-950 dark:text-white font-medium underline underline-offset-2 decoration-zinc-400 dark:decoration-zinc-500 hover:decoration-current transition-colors"
                >
                  Apex Parkour Skool
                </a>{" "}
                (free) so your record syncs cleanly.
              </p>
            </div>
          </div>
        </div>

        {/* 1-Tap Skool Audit Post Template */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-white/10">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Skool audit template
            </span>
            <div
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 overflow-x-auto max-w-full no-scrollbar"
              role="group"
              aria-label="Choose audit submission category"
            >
              {SUBMISSION_CATEGORIES.map((item) => {
                const active = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCategory(item.id);
                      setPickedSpot(null);
                      setSpotSearch("");
                      setCopiedTemplate(false);
                    }}
                    aria-pressed={active}
                    className={cn(
                      "min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0",
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {showSpotPicker && (
            <div className="space-y-2">
              {pickedSpot ? (
                <div className="flex items-center justify-between gap-2 pl-3 pr-1 min-h-[44px] rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900/70 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin
                      className={cn(
                        "w-3.5 h-3.5 shrink-0",
                        category === "speed"
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-purple-600 dark:text-purple-400",
                      )}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-zinc-950 dark:text-white truncate">
                      {pickedSpot.name}
                    </span>
                    {pickedSpotLocation && (
                      <span className="text-zinc-500 dark:text-zinc-400 truncate hidden sm:inline">
                        · {pickedSpotLocation}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPickedSpot(null);
                      setCopiedTemplate(false);
                    }}
                    aria-label="Clear selected spot"
                    className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <APWSearchInput
                    value={spotSearch}
                    onValueChange={setSpotSearch}
                    placeholder={
                      category === "speed"
                        ? "search speed courses..."
                        : "search skill challenges..."
                    }
                    aria-label={
                      category === "speed"
                        ? "Search speed courses to prefill"
                        : "Search skill challenges to prefill"
                    }
                  />
                  {spotSearch.trim().length > 0 && (
                    <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-zinc-900/50 divide-y divide-zinc-200/70 dark:divide-white/[0.06] overflow-hidden">
                      {matchingSpots.length > 0 ? (
                        matchingSpots.map((spot) => {
                          const loc = [spot.city, spot.country].filter(Boolean).join(", ");
                          return (
                            <button
                              key={spot.id}
                              type="button"
                              onClick={() => {
                                setPickedSpot(spot);
                                setSpotSearch("");
                                setCopiedTemplate(false);
                              }}
                              className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left text-xs hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                            >
                              <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {spot.name}
                              </span>
                              {loc && (
                                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate shrink-0 max-w-[45%]">
                                  {loc}
                                </span>
                              )}
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-3 py-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                          No matching {category === "speed" ? "speed courses" : "skill challenges"} found.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {prefillTargetName && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">Pre-filled for:</span>
              <span className="truncate">{prefillTargetName}</span>
            </div>
          )}

          {sisterAppBridge && (
            <div
              className={cn(
                "rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5",
                category === "speed"
                  ? "border-blue-500/25 bg-blue-500/[0.06]"
                  : "border-purple-500/25 bg-purple-500/[0.06]",
              )}
            >
              <div className="min-w-0 space-y-0.5">
                <div
                  className={cn(
                    "text-xs font-semibold",
                    category === "speed"
                      ? "text-blue-700 dark:text-blue-300"
                      : "text-purple-700 dark:text-purple-300",
                  )}
                >
                  Direct {category === "speed" ? "Speed" : "Skill"} submission available
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-snug">
                  Submit{sisterAppBridge.spotName ? ` ${sisterAppBridge.spotName}` : ""} directly on{" "}
                  {sisterAppBridge.appName} — verified clears sync automatically to your APW record.
                </p>
              </div>
              <a
                href={sisterAppBridge.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <span>Open {sisterAppBridge.appName}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          )}

          <pre className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 p-3 text-xs font-mono text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed select-all">
            {auditTemplate}
          </pre>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCopyTemplate}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedTemplate ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="text-emerald-600 dark:text-emerald-400">Template copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Copy template</span>
                </>
              )}
            </button>

            <a
              href={CONFIG.LINKS.SKOOL_VERIFY}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <span>Open Apex Skool</span>
              <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </APWModalShell>
  );
};
