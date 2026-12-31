import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowUpRight, Check, Copy, LocateFixed, MapPin, RotateCcw, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import {
  CONFIG,
  buildAuditPostTemplate,
  buildSisterAppUrl,
  buildSisterSpotUrl,
  buildSpotSetAuditTemplate,
  rankSearchMatch,
  withStoredUtmParams,
  type AuditSubmissionCategory,
  type SubmitModalMode,
} from "../../lib/apw-utils";
import { cn } from "../../lib/cn";
import { useShareAction } from "../../hooks/useShareAction";
import { resolveAthleteLookup } from "../../lib/apw-meta";
import { createResettableLazy } from "../../lib/lazy-with-retry";
import { setSubmitSessionReloadLock } from "../../lib/pwa-reload-guard";
import { isUnbundledViteDevRuntime } from "../../lib/route-preload";
import {
  buildAthletePersonSuggestions,
  parseAndFormatCoordinates,
  reverseGeocodeMapbox,
  type PlaceSearchResult,
} from "../../lib/submit-geo";
import type { GeoCoords } from "../views/map/map-utils";
import type { SpotRecord } from "../../types";
import { APWModalShell } from "./APWModalShell";
import { APWSearchInput } from "./APWSearchInput";
import { InlineChunkErrorBoundary } from "./ModalChunkBoundary";
import { PersonAutocompleteInput } from "./submit/PersonAutocompleteInput";

const loadSpotPinPicker = () =>
  import("./submit/SpotPinPicker").then((m) => ({ default: m.SpotPinPicker }));

const SpotPinPicker = createResettableLazy(loadSpotPinPicker);

function preloadSpotPinPicker(): void {
  if (isUnbundledViteDevRuntime()) return;
  void loadSpotPinPicker().catch(() => {});
}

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
  const userLocation = useAppStore((s) => s.userLocation);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const spots = useDataStore((s) => s.spots);

  const [mode, setMode] = useState<SubmitModalMode>("verify");
  const [category, setCategory] = useState<AuditSubmissionCategory>("speed");
  const [pickedSpot, setPickedSpot] = useState<SpotRecord | null>(null);
  const [spotSearch, setSpotSearch] = useState("");
  const {
    status: copyStatus,
    triggerCopy: triggerCopyTemplate,
    reset: resetCopyTemplate,
  } = useShareAction(2000);
  const copiedTemplate = copyStatus === "copied";
  const setCopiedTemplate = useCallback(
    (next: boolean) => {
      if (!next) resetCopyTemplate();
    },
    [resetCopyTemplate],
  );

  // Set-a-Spot builder fields
  const [setTrack, setSetTrack] = useState<"speed" | "skill">("speed");
  const [newSpotName, setNewSpotName] = useState("");
  const [newSpotLocation, setNewSpotLocation] = useState("");
  const [newSpotCoords, setNewSpotCoords] = useState("");
  const [newSpotLead, setNewSpotLead] = useState("");
  const [newSpotAssists, setNewSpotAssists] = useState("");
  const [newSpotRulesUrl, setNewSpotRulesUrl] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [isLocatingCoords, setIsLocatingCoords] = useState(false);
  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false);
  const [coordsGeoError, setCoordsGeoError] = useState<string | null>(null);
  const [sessionAnchorCoords, setSessionAnchorCoords] = useState<GeoCoords | null>(null);

  const titleId = useId();
  const isMountedRef = useRef(true);
  const initialSpotNameRef = useRef("");
  const initialSpotLocationRef = useRef("");
  const initialSpotLeadRef = useRef("");
  const lastAutoFilledLocationRef = useRef("");
  const latestLocationRef = useRef("");
  latestLocationRef.current = newSpotLocation;
  const reverseGeocodeSeqRef = useRef(0);

  const userCoords = useMemo(
    () => (userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : null),
    [userLocation],
  );

  const personSuggestions = useMemo(
    () => (isOpen && mode === "set-spot" ? buildAthletePersonSuggestions(allAthletes) : []),
    [allAthletes, isOpen, mode],
  );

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
      lastAutoFilledLocationRef.current = initialLocation.trim();
      reverseGeocodeSeqRef.current += 1;

      setNewSpotName(initialName);
      setNewSpotLocation(initialLocation);
      setNewSpotCoords("");
      setNewSpotLead(initialLead);
      setNewSpotAssists("");
      setNewSpotRulesUrl("");
      setIsLocatingCoords(false);
      setIsReverseGeocoding(false);
      setCoordsGeoError(null);
      setSessionAnchorCoords(null);
    } else {
      setPickedSpot(null);
      setSpotSearch("");
      setCopiedTemplate(false);
      setConfirmDiscard(false);
      setIsLocatingCoords(false);
      setIsReverseGeocoding(false);
      setCoordsGeoError(null);
      setSessionAnchorCoords(null);
    }
  }, [
    isOpen,
    pinnedAthlete?.homeCountry,
    pinnedAthlete?.hometown,
    pinnedAthlete?.name,
    setCopiedTemplate,
    submitPrefill,
  ]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleApplyCoordsAndGeocode = useCallback(async (lat: number, lng: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const formatted = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    setNewSpotCoords(formatted);
    setCoordsGeoError(null);
    setCopiedTemplate(false);

    const curLoc = latestLocationRef.current.trim();
    const canAutoFillLocation = !curLoc || curLoc === lastAutoFilledLocationRef.current;
    if (!canAutoFillLocation) return;

    const reqSeq = ++reverseGeocodeSeqRef.current;
    setIsReverseGeocoding(true);
    const geo = await reverseGeocodeMapbox(lat, lng);
    if (!isMountedRef.current || reqSeq !== reverseGeocodeSeqRef.current) return;
    setIsReverseGeocoding(false);
    if (geo?.formatted) {
      const latestLoc = latestLocationRef.current.trim();
      if (!latestLoc || latestLoc === lastAutoFilledLocationRef.current) {
        lastAutoFilledLocationRef.current = geo.formatted;
        setNewSpotLocation(geo.formatted);
      }
    }
  }, [setCopiedTemplate]);

  const handleSelectGeocodedPlace = useCallback((place: PlaceSearchResult) => {
    reverseGeocodeSeqRef.current += 1;
    setIsReverseGeocoding(false);
    setNewSpotCoords(`${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`);
    setCoordsGeoError(null);
    setCopiedTemplate(false);
    if (place.formattedLocation) {
      lastAutoFilledLocationRef.current = place.formattedLocation;
      setNewSpotLocation(place.formattedLocation);
    }
    setNewSpotName((prev) => (prev.trim() ? prev : place.name.trim()));
  }, [setCopiedTemplate]);

  const handleUseCurrentGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setCoordsGeoError("GPS is unavailable in this browser.");
      return;
    }
    setIsLocatingCoords(true);
    setCoordsGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isMountedRef.current) return;
        setIsLocatingCoords(false);
        void handleApplyCoordsAndGeocode(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        if (!isMountedRef.current) return;
        setIsLocatingCoords(false);
        if (err.code === err.PERMISSION_DENIED) {
          setCoordsGeoError("Location permission denied. Enter coordinates manually.");
        } else if (err.code === err.TIMEOUT) {
          setCoordsGeoError("GPS fix timed out. Step outdoors or enter manually.");
        } else {
          setCoordsGeoError("Unable to read GPS location. Enter coordinates manually.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, [handleApplyCoordsAndGeocode]);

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
    setSubmitSessionReloadLock(Boolean(isOpen && isSetSpotDirty));
    return () => {
      setSubmitSessionReloadLock(false);
    };
  }, [isOpen, isSetSpotDirty]);

  useEffect(() => {
    if (!isSetSpotDirty && confirmDiscard) {
      setConfirmDiscard(false);
    }
  }, [confirmDiscard, isSetSpotDirty]);

  const handlePrepareAnotherSpotAtPlaza = useCallback(() => {
    const anchor = parseAndFormatCoordinates(newSpotCoords) ?? sessionAnchorCoords;
    if (anchor) {
      setSessionAnchorCoords({ lat: anchor.lat, lng: anchor.lng });
    }
    initialSpotNameRef.current = "";
    initialSpotLocationRef.current = newSpotLocation.trim();
    initialSpotLeadRef.current = newSpotLead.trim();
    lastAutoFilledLocationRef.current = newSpotLocation.trim();
    reverseGeocodeSeqRef.current += 1;

    setNewSpotName("");
    setNewSpotCoords("");
    setNewSpotRulesUrl("");
    setCoordsGeoError(null);
    setConfirmDiscard(false);
    setCopiedTemplate(false);
  }, [newSpotCoords, newSpotLead, newSpotLocation, sessionAnchorCoords, setCopiedTemplate]);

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
        labHref: null,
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
    const labHref =
      category === "speed"
        ? buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { path: "/lab", theme })
        : null;
    return {
      appName: category === "speed" ? "Apex Speed Run" : "Apex Skill Run",
      href,
      labHref,
      spotName: matchedSpot?.name ?? null,
      track: category,
    };
  }, [category, mode, pickedSpot, prefillTargetName, setTrack, spots, theme]);

  const handleCopyTemplate = async (syncFirst = false) => {
    await triggerCopyTemplate(activeTemplate, { syncFirst });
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
            onPointerEnter={preloadSpotPinPicker}
            onFocus={preloadSpotPinPicker}
            onTouchStart={preloadSpotPinPicker}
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
                    lastAutoFilledLocationRef.current = "";
                    setNewSpotLocation(e.target.value);
                    setCopiedTemplate(false);
                  }}
                  placeholder="e.g. Denver, United States"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                />
              </label>

              <InlineChunkErrorBoundary
                resetKey={mode}
                renderFallback={({ isOffline, isChunkError, onRetry }) => (
                  <div className="sm:col-span-2 space-y-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50/80 dark:bg-zinc-900/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        GPS coordinates (lat, lng)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleUseCurrentGps}
                          disabled={isLocatingCoords}
                          className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isLocatingCoords ? "Locating..." : "Use GPS"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={onRetry}
                          className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry map</span>
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={newSpotCoords}
                      onChange={(e) => {
                        setNewSpotCoords(e.target.value);
                        setCopiedTemplate(false);
                      }}
                      placeholder="e.g. 39.739200, -104.990300"
                      aria-label="GPS coordinates"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 apw-input-text font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white"
                    />
                    <p role="status" className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {coordsGeoError ||
                        (isChunkError && isOffline
                          ? "Map picker is not cached offline yet — enter coordinates or tap Use GPS."
                          : "Map picker unavailable — enter coordinates manually or tap Retry map.")}
                    </p>
                  </div>
                )}
              >
                <Suspense
                  fallback={
                    <div
                      aria-busy="true"
                      className="sm:col-span-2 min-h-[88px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/60 px-3.5 py-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      <span>Loading GPS &amp; map pin picker...</span>
                    </div>
                  }
                >
                  <SpotPinPicker
                    idPrefix={titleId}
                    track={setTrack}
                    theme={theme}
                    spots={spots}
                    coordsInput={newSpotCoords}
                    onCoordsChange={(val) => {
                      setNewSpotCoords(val);
                      setCopiedTemplate(false);
                    }}
                    onApplyCoordsAndGeocode={handleApplyCoordsAndGeocode}
                    onSelectGeocodedPlace={handleSelectGeocodedPlace}
                    userCoords={userCoords}
                    sessionAnchorCoords={sessionAnchorCoords}
                    onUseCurrentGps={handleUseCurrentGps}
                    isLocatingCoords={isLocatingCoords}
                    isReverseGeocoding={isReverseGeocoding}
                    coordsGeoError={coordsGeoError}
                    onCoordsGeoError={setCoordsGeoError}
                    gpsButtonLabel="Use GPS"
                  />
                </Suspense>
              </InlineChunkErrorBoundary>

              <div className="space-y-1">
                <label
                  htmlFor={`${titleId}-lead-setter`}
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block"
                >
                  Lead setter
                </label>
                <PersonAutocompleteInput
                  id={`${titleId}-lead-setter`}
                  value={newSpotLead}
                  onChange={(val) => {
                    setNewSpotLead(val);
                    setCopiedTemplate(false);
                  }}
                  people={personSuggestions}
                  placeholder="Your name"
                  ariaLabel="Lead setter"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${titleId}-assist-setters`}
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block"
                >
                  Assist setters (optional)
                </label>
                <PersonAutocompleteInput
                  id={`${titleId}-assist-setters`}
                  value={newSpotAssists}
                  onChange={(val) => {
                    setNewSpotAssists(val);
                    setCopiedTemplate(false);
                  }}
                  people={personSuggestions}
                  placeholder="Co-setter names"
                  ariaLabel="Assist setters"
                  multi
                />
              </div>

              <label className="space-y-1 block sm:col-span-2">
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
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                  YouTube (Public or Unlisted) gives the fastest inline playback and frame-by-frame audit tools.
                </span>
              </label>
            </div>
          </div>
        )}

        {/* Shared Sister App Bridge + Copyable Audit Template + Skool CTA */}
        <div className="space-y-2.5">
          {sisterAppBridge && (
            <div
              className={cn(
                "rounded-xl border p-3 flex flex-col gap-2.5",
                sisterAppBridge.track === "speed"
                  ? "border-orange-500/25 bg-orange-500/[0.06]"
                  : "border-blue-500/25 bg-blue-500/[0.06]",
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {sisterAppBridge.labHref && (
                    <a
                      href={sisterAppBridge.labHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-orange-500/35 bg-white/80 dark:bg-zinc-950/70 text-zinc-900 dark:text-zinc-100 text-xs font-semibold hover:bg-white dark:hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Apex Speed Run Video Lab</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  )}
                  <a
                    href={sisterAppBridge.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <span>Open {sisterAppBridge.appName}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          )}

          <pre className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 p-3 text-xs font-mono text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed select-all">
            {activeTemplate}
          </pre>

          {mode !== "set-spot" && (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Tip: YouTube (Public or Unlisted) gives the fastest inline playback and frame-by-frame audit tools.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                void handleCopyTemplate(false);
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedTemplate ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="text-emerald-600 dark:text-emerald-400">Template copied</span>
                </>
              ) : copyStatus === "failed" ? (
                <span className="text-amber-600 dark:text-amber-400">Copy failed</span>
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
              onClick={() => {
                void handleCopyTemplate(true);
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <span>Open Apex Skool</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </div>

          {mode === "set-spot" &&
            (copiedTemplate ||
              Boolean(
                newSpotName.trim() && (newSpotCoords.trim() || newSpotLocation.trim()),
              )) && (
              <button
                type="button"
                onClick={handlePrepareAnotherSpotAtPlaza}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-white/[0.06] text-xs font-semibold text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Set another spot at this location</span>
              </button>
            )}
        </div>
      </div>
    </APWModalShell>
  );
};
