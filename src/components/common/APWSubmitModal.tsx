import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Copy, ExternalLink, MapPin, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import {
  CONFIG,
  buildAuditPostTemplate,
  buildSisterAppUrl,
  buildSisterSpotUrl,
  buildSpotSetAuditTemplate,
  cn,
  copyTextWithFallback,
  rankSearchMatch,
  withStoredUtmParams,
  type AuditSubmissionCategory,
  type SubmitModalMode,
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

  const [mode, setMode] = useState<SubmitModalMode>("verify");
  const [category, setCategory] = useState<AuditSubmissionCategory>("speed");
  const [pickedSpot, setPickedSpot] = useState<SpotRecord | null>(null);
  const [spotSearch, setSpotSearch] = useState("");
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  // Set-a-Spot builder fields
  const [setTrack, setSetTrack] = useState<"speed" | "skill">("speed");
  const [newSpotName, setNewSpotName] = useState("");
  const [newSpotLocation, setNewSpotLocation] = useState("");
  const [newSpotCoords, setNewSpotCoords] = useState("");
  const [newSpotLead, setNewSpotLead] = useState("");
  const [newSpotAssists, setNewSpotAssists] = useState("");
  const [newSpotRulesUrl, setNewSpotRulesUrl] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const titleId = useId();
  const copyTimerRef = useRef<number | null>(null);
  const initialSpotNameRef = useRef("");
  const initialSpotLocationRef = useRef("");
  const initialSpotLeadRef = useRef("");

  const pinnedAthlete = pinnedAthleteSlug
    ? resolveAthleteLookup(pinnedAthleteSlug, allAthletes, bySlug) ?? undefined
    : undefined;

  const handleClose = useCallback(() => {
    setConfirmDiscard(false);
    setIsOpen(false);
  }, [setIsOpen]);

  useEffect(() => {
    if (isOpen) {
      const nextMode: SubmitModalMode = submitPrefill?.mode ?? "verify";
      setMode(nextMode);
      if (submitPrefill?.category) {
        setCategory(submitPrefill.category);
        if (submitPrefill.category === "speed" || submitPrefill.category === "skill") {
          setSetTrack(submitPrefill.category);
        }
      }
      setPickedSpot(null);
      setSpotSearch("");
      setCopiedTemplate(false);
      setConfirmDiscard(false);

      const initialName = nextMode === "set-spot" ? submitPrefill?.targetName?.trim() || "" : "";
      const initialLocation =
        submitPrefill?.location?.trim() ||
        pinnedAthlete?.hometown ||
        pinnedAthlete?.homeCountry ||
        "";
      const initialLead = submitPrefill?.athleteName?.trim() || pinnedAthlete?.name || "";

      initialSpotNameRef.current = initialName.trim();
      initialSpotLocationRef.current = initialLocation.trim();
      initialSpotLeadRef.current = initialLead.trim();

      setNewSpotName(initialName);
      setNewSpotLocation(initialLocation);
      setNewSpotCoords("");
      setNewSpotLead(initialLead);
      setNewSpotAssists("");
      setNewSpotRulesUrl("");
    } else {
      setPickedSpot(null);
      setSpotSearch("");
      setCopiedTemplate(false);
      setConfirmDiscard(false);
    }
  }, [
    isOpen,
    pinnedAthlete?.homeCountry,
    pinnedAthlete?.hometown,
    pinnedAthlete?.name,
    submitPrefill,
  ]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const prefillAppliesToCategory = Boolean(
    mode === "verify" &&
      submitPrefill &&
      submitPrefill.mode !== "set-spot" &&
      (!submitPrefill.category || submitPrefill.category === category),
  );
  const prefillTargetName = prefillAppliesToCategory ? submitPrefill?.targetName?.trim() : undefined;
  const isSpotCategory = category === "speed" || category === "skill";
  const showSpotPicker =
    mode === "verify" && isSpotCategory && !prefillTargetName && spots.length > 0;

  const pickedSpotLocation = pickedSpot
    ? [pickedSpot.city, pickedSpot.country].filter(Boolean).join(", ")
    : undefined;

  const activeTargetName = prefillTargetName || (isSpotCategory ? pickedSpot?.name : undefined);
  const activeLocation =
    (prefillAppliesToCategory ? submitPrefill?.location?.trim() : undefined) ||
    (isSpotCategory ? pickedSpotLocation : undefined) ||
    pinnedAthlete?.hometown ||
    pinnedAthlete?.homeCountry;

  const isSetSpotDirty =
    mode === "set-spot" &&
    Boolean(
      newSpotName.trim() !== initialSpotNameRef.current ||
        newSpotLocation.trim() !== initialSpotLocationRef.current ||
        newSpotLead.trim() !== initialSpotLeadRef.current ||
        newSpotCoords.trim() ||
        newSpotAssists.trim() ||
        newSpotRulesUrl.trim(),
    );

  useEffect(() => {
    if (!isSetSpotDirty && confirmDiscard) {
      setConfirmDiscard(false);
    }
  }, [confirmDiscard, isSetSpotDirty]);

  const handleRequestClose = useCallback(() => {
    if (isSetSpotDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    handleClose();
  }, [confirmDiscard, handleClose, isSetSpotDirty]);

  const { speedSpotCount, skillSpotCount } = useMemo(() => {
    let speed = 0;
    let skill = 0;
    for (const s of spots) {
      if (s.track === "speed") speed += 1;
      else if (s.track === "skill") skill += 1;
    }
    return { speedSpotCount: speed, skillSpotCount: skill };
  }, [spots]);

  const trackSpotCount = category === "speed" ? speedSpotCount : skillSpotCount;
  const spotPickerPlaceholder =
    category === "speed"
      ? trackSpotCount > 0
        ? `search ${trackSpotCount.toLocaleString()} speed courses...`
        : "search speed courses..."
      : trackSpotCount > 0
        ? `search ${trackSpotCount.toLocaleString()} skill challenges...`
        : "search skill challenges...";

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

  const verifyTemplate = useMemo(
    () =>
      buildAuditPostTemplate({
        category,
        athleteName: submitPrefill?.athleteName?.trim() || pinnedAthlete?.name,
        targetName: activeTargetName,
        location: activeLocation,
      }),
    [activeLocation, activeTargetName, category, pinnedAthlete?.name, submitPrefill?.athleteName],
  );

  const spotSetTemplate = useMemo(
    () =>
      buildSpotSetAuditTemplate({
        track: setTrack,
        spotName: newSpotName,
        location: newSpotLocation,
        coordinates: newSpotCoords,
        leadSetter: newSpotLead,
        assistSetters: newSpotAssists,
        rulesVideoUrl: newSpotRulesUrl,
      }),
    [
      newSpotAssists,
      newSpotCoords,
      newSpotLead,
      newSpotLocation,
      newSpotName,
      newSpotRulesUrl,
      setTrack,
    ],
  );

  const activeTemplate = mode === "set-spot" ? spotSetTemplate : verifyTemplate;

  const sisterAppBridge = useMemo(() => {
    if (mode === "set-spot") {
      return {
        appName: setTrack === "speed" ? "Apex Speed Run" : "Apex Skill Run",
        href: buildSisterAppUrl(
          setTrack === "speed" ? CONFIG.LINKS.SPEED_RUN : CONFIG.LINKS.SKILL_RUN,
          { theme },
        ),
        spotName: null,
        track: setTrack,
      };
    }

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
      track: category,
    };
  }, [category, mode, pickedSpot, prefillTargetName, setTrack, spots, theme]);

  const handleCopyTemplate = async () => {
    const ok = await copyTextWithFallback(activeTemplate);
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
      ariaLabel={mode === "set-spot" ? "Set a verified spot" : "Verify your progress"}
      ariaLabelledBy={titleId}
      preventDismiss={isSetSpotDirty && !confirmDiscard}
      onPreventedDismiss={() => setConfirmDiscard(true)}
      zLayer="overlay"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950">
        <h2 id={titleId} className="font-display text-lg font-bold tracking-tight">
          {mode === "set-spot" ? "Set a Verified Spot" : "Verify Your Progress"}
        </h2>
        <button
          type="button"
          onClick={handleRequestClose}
          aria-label="Close submission dialog"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {confirmDiscard && isSetSpotDirty && (
        <div
          role="alert"
          className="mx-5 sm:mx-6 mt-4 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
        >
          <div className="inline-flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Discard unsaved spot details?</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 font-semibold hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] sm:min-h-[36px] px-3 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      <div className="p-5 sm:p-6 space-y-5">
        {/* Top Mode Switch: Verify Progress | Set a Spot */}
        <div
          className="grid grid-cols-2 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10"
          role="group"
          aria-label="Submission workflow mode"
        >
          <button
            type="button"
            aria-pressed={mode === "verify"}
            onClick={() => {
              setMode("verify");
              setCopiedTemplate(false);
            }}
            className={cn(
              "min-h-[44px] sm:min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
              mode === "verify"
                ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
            )}
          >
            Verify Progress
          </button>
          <button
            type="button"
            aria-pressed={mode === "set-spot"}
            onClick={() => {
              setMode("set-spot");
              setCopiedTemplate(false);
            }}
            className={cn(
              "min-h-[44px] sm:min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
              mode === "set-spot"
                ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
            )}
          >
            Set a Spot
          </button>
        </div>

        {mode === "verify" ? (
          <>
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
                      href={withStoredUtmParams(CONFIG.LINKS.SKOOL)}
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
                  className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 overflow-x-auto overflow-y-hidden overscroll-x-contain max-w-full no-scrollbar"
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
                              ? "text-orange-600 dark:text-orange-400"
                              : "text-blue-600 dark:text-blue-400",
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
                        placeholder={spotPickerPlaceholder}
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
            </div>
          </>
        ) : (
          /* Set a Spot Builder */
          <div className="space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Expand the global map by setting a permanent outdoor Speed Course or Skill Challenge with exact GPS coordinates and a public walkthrough video.
            </p>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Spot format
              </span>
              <div
                className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10"
                role="group"
                aria-label="Choose spot discipline"
              >
                {(
                  [
                    { id: "speed", label: "Speed Course" },
                    { id: "skill", label: "Skill Challenge" },
                  ] as const
                ).map((item) => {
                  const active = setTrack === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSetTrack(item.id);
                        setCopiedTemplate(false);
                      }}
                      className={cn(
                        "min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap",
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {setTrack === "speed" ? "Course name" : "Challenge name"}
                </span>
                <input
                  type="text"
                  value={newSpotName}
                  onChange={(e) => {
                    setNewSpotName(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder={
                    setTrack === "speed"
                      ? "e.g. Civic Center Sprint"
                      : "e.g. Library Rail Precision"
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  City &amp; country
                </span>
                <input
                  type="text"
                  value={newSpotLocation}
                  onChange={(e) => {
                    setNewSpotLocation(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder="e.g. Denver, United States"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  GPS coordinates
                </span>
                <input
                  type="text"
                  value={newSpotCoords}
                  onChange={(e) => {
                    setNewSpotCoords(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder="e.g. 39.7392, -104.9903"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Lead setter
                </span>
                <input
                  type="text"
                  value={newSpotLead}
                  onChange={(e) => {
                    setNewSpotLead(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder="Your name"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Assist setters (optional)
                </span>
                <input
                  type="text"
                  value={newSpotAssists}
                  onChange={(e) => {
                    setNewSpotAssists(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder="Co-setter names"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Walkthrough / rules video URL
                </span>
                <input
                  type="url"
                  value={newSpotRulesUrl}
                  onChange={(e) => {
                    setNewSpotRulesUrl(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder="https://..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>
            </div>
          </div>
        )}

        {/* Shared Sister App Bridge + Copyable Audit Template + Skool CTA */}
        <div className="space-y-2.5">
          {sisterAppBridge && (
            <div
              className={cn(
                "rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5",
                sisterAppBridge.track === "speed"
                  ? "border-orange-500/25 bg-orange-500/[0.06]"
                  : "border-blue-500/25 bg-blue-500/[0.06]",
              )}
            >
              <div className="min-w-0 space-y-0.5">
                <div
                  className={cn(
                    "text-xs font-semibold",
                    sisterAppBridge.track === "speed"
                      ? "text-orange-700 dark:text-orange-300"
                      : "text-blue-700 dark:text-blue-300",
                  )}
                >
                  {mode === "set-spot"
                    ? `Direct ${sisterAppBridge.track === "speed" ? "Speed Course" : "Skill Challenge"} setter submission`
                    : `Direct ${sisterAppBridge.track === "speed" ? "Speed" : "Skill"} submission available`}
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-snug">
                  {mode === "set-spot"
                    ? `Submit your new ${sisterAppBridge.track === "speed" ? "course" : "challenge"} on ${sisterAppBridge.appName} or post the template below on Skool — verified spots sync automatically to the APW map.`
                    : `Submit${sisterAppBridge.spotName ? ` ${sisterAppBridge.spotName}` : ""} directly on ${sisterAppBridge.appName} — verified clears sync automatically to your APW record.`}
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
            {activeTemplate}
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
              href={withStoredUtmParams(CONFIG.LINKS.SKOOL_VERIFY)}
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
