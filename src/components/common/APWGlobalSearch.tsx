import React, { startTransition, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  ListPlus,
  Map as MapIcon,
  MapPin,
  Medal,
  Pin,
  Plus,
  TrendingUp,
  Trophy,
  Users,
  Waypoints,
  X,
} from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore } from "../../store/useAppStore";
import { useSessionQueueStore } from "../../store/useSessionQueueStore";
import {
  hasActiveModalHistorySlot,
  useModalBehavior,
} from "../../hooks/useModalBehavior";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import {
  cn,
  formatCoachCredentials,
  formatEntityFlags,
  getAthleteDefaultSection,
  getAthleteFoundationsClips,
  getCoachCertSummary,
  getCollidingSpotNameKeys,
  getEarnedCoachCertCount,
  getEarnedPlayerLevels,
  getNextLevelTarget,
  getSearchShortcutLabel,
  hasAthleteClearedSpot,
  matchesSingleCharAthletePrefix,
  normalizeForSearch,
  rankSearchMatch,
  resolveCountryFlag,
} from "../../lib/apw-utils";
import {
  classifyCoordsToWorldRegion,
  formatDistance,
  getSoftProximityAnchor,
  haversineKm,
  resolveRegionalWorldView,
} from "../views/map/map-utils";
import { APWSearchInput } from "./APWSearchInput";
import { LevelMark, FoundationsMark } from "./LevelMark";
import type { Athlete, ProfileSection } from "../../types";

interface APWGlobalSearchProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onCompareAthlete?: (athlete: Athlete, preferredSection?: ProfileSection) => void;
}

interface SearchItem {
  key: string;
  group:
    | "Pinned"
    | "Recent"
    | "Players"
    | "Setters"
    | "Coaches"
    | "Locations"
    | "Spots"
    | "Courses & Spots"
    | "Quick Jump";
  athlete?: Athlete;
  section?: ProfileSection;
  matchedCourse?: string;
  matchedSetCourse?: string;
  actionLabel?: string;
  actionMeta?: string;
  actionFlag?: string;
  actionRun?: () => void;
  actionIcon?: React.ComponentType<{ className?: string }>;
}

const LEVEL_TIER_SHORTCUTS: ReadonlyArray<{
  keyword: string;
  label: string;
  minLevel: number;
  range: string;
}> = [
  { keyword: "ether", label: "Ether", minLevel: 100, range: "LVL 100+" },
  { keyword: "onyx", label: "Onyx", minLevel: 90, range: "LVL 90+" },
  { keyword: "black", label: "Black", minLevel: 80, range: "LVL 80+" },
  { keyword: "brown", label: "Brown", minLevel: 70, range: "LVL 70+" },
  { keyword: "purple", label: "Purple", minLevel: 60, range: "LVL 60+" },
  { keyword: "blue", label: "Blue", minLevel: 50, range: "LVL 50+" },
  { keyword: "green", label: "Green", minLevel: 40, range: "LVL 40+" },
  { keyword: "red", label: "Red", minLevel: 30, range: "LVL 30+" },
  { keyword: "orange", label: "Orange", minLevel: 20, range: "LVL 20+" },
  { keyword: "yellow", label: "Yellow", minLevel: 10, range: "LVL 10+" },
  { keyword: "white", label: "White", minLevel: 1, range: "LVL 1+" },
];

export const APWGlobalSearch: React.FC<APWGlobalSearchProps> = ({
  onSelectAthlete,
  onCompareAthlete,
}) => {
  const isOpen = useAppStore((s) => s.isSearchOpen);
  const setIsOpen = useAppStore((s) => s.setIsSearchOpen);
  const openSubmitModal = useAppStore((s) => s.openSubmitModal);
  const setIsFoundationsModalOpen = useAppStore((s) => s.setIsFoundationsModalOpen);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const setPinnedAthleteSlug = useAppStore((s) => s.setPinnedAthleteSlug);
  const recentSearches = useAppStore((s) => s.recentSearches);
  const addRecentSearch = useAppStore((s) => s.addRecentSearch);
  const clearRecentSearches = useAppStore((s) => s.clearRecentSearches);
  const userLocation = useAppStore((s) => s.userLocation);
  const queuedSpotCount = useSessionQueueStore((s) => s.spotIds.length);

  const allAthletes = useDataStore((s) => s.allAthletes);
  const bySlug = useDataStore((s) => s.bySlug);
  const spots = useDataStore((s) => s.spots);
  const unmappedCourses = useDataStore((s) => s.unmappedCourses);
  const courseIndex = useDataStore((s) => s.courseIndex);
  const courseLabels = useDataStore((s) => s.courseLabels);
  const navigate = useNavigate();
  const shortcutLabel = useMemo(() => getSearchShortcutLabel(), []);

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [activeIndex, setActiveIndex] = useState(0);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const keyboardNavRef = useRef(false);
  const listboxId = useId();

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setQuery("");
  }, [setIsOpen]);

  const navigateFromSearch = useCallback(
    (to: string) => {
      const replace = hasActiveModalHistorySlot();
      handleClose();
      startTransition(() => {
        navigate(to, { replace });
      });
    },
    [handleClose, navigate],
  );

  useModalBehavior(isOpen, handleClose, dialogRef);

  // Keep results list above the iOS Safari / Android virtual keyboard via visualViewport
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const dialogEl = dialogRef.current;
    const vv = window.visualViewport;
    const syncViewportHeight = () => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const rectTop = dialog.getBoundingClientRect().top;
      const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const availablePx = Math.max(180, Math.floor(visibleBottom - rectTop - 12));
      dialog.style.setProperty("--apw-search-max-h", `${availablePx}px`);
    };
    syncViewportHeight();
    vv?.addEventListener("resize", syncViewportHeight);
    vv?.addEventListener("scroll", syncViewportHeight);
    window.addEventListener("resize", syncViewportHeight);
    return () => {
      vv?.removeEventListener("resize", syncViewportHeight);
      vv?.removeEventListener("scroll", syncViewportHeight);
      window.removeEventListener("resize", syncViewportHeight);
      dialogEl?.style.removeProperty("--apw-search-max-h");
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(timer);
    }
    setQuery("");
  }, [isOpen]);

  const selectAthlete = useCallback(
    (athlete: Athlete, preferredSection?: ProfileSection) => {
      addRecentSearch({ kind: "athlete", slug: athlete.slug });
      setIsOpen(false);
      setQuery("");
      onSelectAthlete(athlete, preferredSection || getAthleteDefaultSection(athlete));
    },
    [addRecentSearch, onSelectAthlete, setIsOpen],
  );

  const spotBySlug = useMemo(() => {
    const map = new Map<string, (typeof spots)[number]>();
    if (!isOpen) return map;
    for (const s of spots) map.set(s.slug, s);
    return map;
  }, [isOpen, spots]);

  const indexedSpots = useMemo(() => {
    if (!isOpen) return [];
    return spots.map((spot) => ({
      spot,
      normName: normalizeForSearch(spot.name),
      normCity: normalizeForSearch(spot.city),
      hay: normalizeForSearch(
        `${spot.name} ${spot.city} ${spot.state || ""} ${spot.country} ${spot.track} ${spot.leadNames.join(" ")} ${spot.assistNames.join(" ")}`,
      ),
    }));
  }, [isOpen, spots]);

  const indexedLocations = useMemo(() => {
    if (!isOpen) return [];
    const countryMap = new Map<
      string,
      { country: string; flag: string; spotCount: number; playerCount: number }
    >();
    const cityMap = new Map<
      string,
      { city: string; country: string; flag: string; spotCount: number; playerCount: number }
    >();

    for (const spot of spots) {
      const country = spot.country?.trim();
      const city = spot.city?.trim();
      const flag = resolveCountryFlag(country) || formatEntityFlags(spot.flag, 1) || "";

      if (country) {
        const cKey = normalizeForSearch(country);
        const existingCountry = countryMap.get(cKey);
        if (existingCountry) {
          existingCountry.spotCount += 1;
          if (!existingCountry.flag && flag) existingCountry.flag = flag;
        } else {
          countryMap.set(cKey, { country, flag, spotCount: 1, playerCount: 0 });
        }
      }

      if (city) {
        const cityKey = `${normalizeForSearch(city)}|${normalizeForSearch(country || "")}`;
        const existingCity = cityMap.get(cityKey);
        if (existingCity) {
          existingCity.spotCount += 1;
          if (!existingCity.flag && flag) existingCity.flag = flag;
        } else {
          cityMap.set(cityKey, { city, country: country || "", flag, spotCount: 1, playerCount: 0 });
        }
      }
    }

    for (const athlete of allAthletes) {
      const aFlag = formatEntityFlags(athlete.flag, 1) || "";
      for (const rawCountry of athlete.countries || []) {
        const country = rawCountry?.trim();
        if (!country) continue;
        const cKey = normalizeForSearch(country);
        if (!cKey) continue;
        const existing = countryMap.get(cKey);
        if (existing) {
          existing.playerCount += 1;
          if (!existing.flag && aFlag) existing.flag = resolveCountryFlag(country) || aFlag;
        } else {
          countryMap.set(cKey, {
            country,
            flag: resolveCountryFlag(country) || "",
            spotCount: 0,
            playerCount: 1,
          });
        }
      }

      const fallbackCountry = athlete.countries?.length === 1 ? athlete.countries[0].trim() : "";
      for (const rawCity of athlete.cities || []) {
        const city = rawCity?.trim();
        if (!city) continue;
        const normCity = normalizeForSearch(city);
        if (!normCity) continue;
        // Prefer matching an existing mapped city entry first
        let matchedEntry: { city: string; country: string; flag: string; spotCount: number; playerCount: number } | undefined;
        if (fallbackCountry) {
          matchedEntry = cityMap.get(`${normCity}|${normalizeForSearch(fallbackCountry)}`);
        }
        if (!matchedEntry) {
          for (const [k, v] of cityMap.entries()) {
            if (k.startsWith(`${normCity}|`)) {
              matchedEntry = v;
              break;
            }
          }
        }
        if (matchedEntry) {
          matchedEntry.playerCount += 1;
        } else if (fallbackCountry) {
          const cityKey = `${normCity}|${normalizeForSearch(fallbackCountry)}`;
          cityMap.set(cityKey, {
            city,
            country: fallbackCountry,
            flag: resolveCountryFlag(fallbackCountry) || "",
            spotCount: 0,
            playerCount: 1,
          });
        }
      }
    }

    const entries: Array<{
      key: string;
      kind: "country" | "city";
      label: string;
      country: string;
      city?: string;
      flag: string;
      spotCount: number;
      playerCount: number;
      count: number;
      normPrimary: string;
      hay: string;
    }> = [];

    for (const [, val] of countryMap) {
      const normPrimary = normalizeForSearch(val.country);
      entries.push({
        key: `loc-country-${normPrimary}`,
        kind: "country",
        label: val.country,
        country: val.country,
        flag: val.flag,
        spotCount: val.spotCount,
        playerCount: val.playerCount,
        count: val.spotCount * 2 + val.playerCount,
        normPrimary,
        hay: normPrimary,
      });
    }

    for (const [, val] of cityMap) {
      const normPrimary = normalizeForSearch(val.city);
      const label = val.country ? `${val.city}, ${val.country}` : val.city;
      entries.push({
        key: `loc-city-${normPrimary}-${normalizeForSearch(val.country)}`,
        kind: "city",
        label,
        country: val.country,
        city: val.city,
        flag: val.flag,
        spotCount: val.spotCount,
        playerCount: val.playerCount,
        count: val.spotCount * 2 + val.playerCount,
        normPrimary,
        hay: normalizeForSearch(`${val.city} ${val.country}`),
      });
    }

    return entries;
  }, [allAthletes, isOpen, spots]);

  const indexedUnmappedCourses = useMemo(() => {
    if (!isOpen) return [];
    return (unmappedCourses || []).map((course) => {
      const setterNames = [...course.leadSlugs, ...course.assistSlugs]
        .map((slug) => bySlug[slug]?.name || "")
        .filter(Boolean)
        .join(" ");
      return {
        course,
        normName: normalizeForSearch(course.name),
        normCity: normalizeForSearch(course.city),
        hay: normalizeForSearch(
          `${course.name} ${course.city} ${course.country} ${course.track} ${setterNames}`,
        ),
      };
    });
  }, [bySlug, isOpen, unmappedCourses]);

  const items = useMemo<SearchItem[]>(() => {
    if (!isOpen) return [];
    const norm = normalizeForSearch(deferredQuery);

    if (!norm) {
      const list: SearchItem[] = [];
      if (pinnedAthleteSlug && bySlug[pinnedAthleteSlug]) {
        const pinned = bySlug[pinnedAthleteSlug];
        list.push({
          key: `pinned-${pinned.slug}`,
          group: "Pinned",
          athlete: pinned,
          section: getAthleteDefaultSection(pinned),
        });
        list.push({
          key: `pinned-map-uncleared-${pinned.slug}`,
          group: "Pinned",
          actionLabel: "My uncleared spots on map",
          actionMeta: `Filter map to spots ${pinned.name} hasn't logged yet`,
          actionIcon: MapPin,
          actionRun: () => {
            navigateFromSearch("/map?cleared=uncleared");
          },
        });
        if (onCompareAthlete) {
          list.push({
            key: `pinned-compare-${pinned.slug}`,
            group: "Pinned",
            actionLabel: "Compare my stats",
            actionMeta: `Open ${pinned.name} in Side-by-Side Compare`,
            actionIcon: ArrowLeftRight,
            actionRun: () => {
              handleClose();
              onCompareAthlete(pinned, getAthleteDefaultSection(pinned));
            },
          });
        }
      }

      for (const recentEntry of recentSearches) {
        if (recentEntry.kind === "athlete") {
          if (recentEntry.slug === pinnedAthleteSlug) continue;
          const recent = bySlug[recentEntry.slug];
          if (!recent) continue;
          list.push({
            key: `recent-athlete-${recent.slug}`,
            group: "Recent",
            athlete: recent,
            section: getAthleteDefaultSection(recent),
          });
        } else {
          const spot = spotBySlug.get(recentEntry.slug);
          if (!spot) continue;
          const loc = [spot.city, spot.country].filter(Boolean).join(", ");
          const trackLabel = spot.track === "speed" ? "Speed" : "Skill";
          list.push({
            key: `recent-spot-${spot.slug}`,
            group: "Recent",
            actionLabel: spot.name,
            actionMeta: `${trackLabel}${loc ? ` · ${loc}` : ""}`,
            actionIcon: MapPin,
            actionRun: () => {
              addRecentSearch({ kind: "spot", slug: spot.slug });
              navigateFromSearch(`/map/${encodeURIComponent(spot.slug)}`);
            },
          });
        }
      }

      // Smart zero-query spot suggestions: Pinned uncleared nearby -> Local region -> Popular
      if (spots.length > 0) {
        const recentSpotSlugs = new Set(
          recentSearches.filter((r) => r.kind === "spot").map((r) => r.slug),
        );
        const pinned = pinnedAthleteSlug ? bySlug[pinnedAthleteSlug] : undefined;
        const collidingKeys = pinned ? getCollidingSpotNameKeys(spots) : null;
        const softAnchor = getSoftProximityAnchor(userLocation);
        const userRegion = resolveRegionalWorldView({ userLocation }).regionId;
        const hasPointAnchor = softAnchor.source === "gps" || softAnchor.source === "anchor";

        let preferredTrack: "speed" | "skill" | null = null;
        if (pinned && pinned.totalRuns > 0) {
          const speedTarget = getNextLevelTarget(pinned.speedLevel);
          const skillTarget = getNextLevelTarget(pinned.skillLevel);
          if (!speedTarget.isMax && !skillTarget.isMax) {
            preferredTrack = speedTarget.remaining <= skillTarget.remaining ? "speed" : "skill";
          } else if (!speedTarget.isMax) {
            preferredTrack = "speed";
          } else if (!skillTarget.isMax) {
            preferredTrack = "skill";
          }
        }

        const candidateSpots = spots.filter((s) => {
          if (recentSpotSlugs.has(s.slug)) return false;
          if (pinned && collidingKeys && hasAthleteClearedSpot(pinned, s, collidingKeys)) {
            return false;
          }
          return true;
        });

        const ranked = candidateSpots
          .map((spot) => {
            const distKm = haversineKm(softAnchor.coords, { lat: spot.lat, lng: spot.lng });
            const inRegion =
              classifyCoordsToWorldRegion({ lat: spot.lat, lng: spot.lng }) === userRegion;
            const trackBonus = preferredTrack && spot.track === preferredTrack ? 1 : 0;
            return { spot, distKm, inRegion, trackBonus };
          })
          .sort((a, b) => {
            if (hasPointAnchor) {
              const aNear = a.distKm <= 250 ? 1 : 0;
              const bNear = b.distKm <= 250 ? 1 : 0;
              if (aNear !== bNear) return bNear - aNear;
              if (aNear === 1) {
                return a.distKm - b.distKm || b.trackBonus - a.trackBonus;
              }
            }
            if (a.inRegion !== b.inRegion) return a.inRegion ? -1 : 1;
            if (a.trackBonus !== b.trackBonus) return b.trackBonus - a.trackBonus;
            return (b.spot.clearerCount || 0) - (a.spot.clearerCount || 0) || a.distKm - b.distKm;
          })
          .slice(0, 3);

        for (const item of ranked) {
          const { spot, distKm } = item;
          const loc = [spot.city, spot.country].filter(Boolean).join(", ");
          const trackLabel = spot.track === "speed" ? "Speed" : "Skill";
          const distTag =
            hasPointAnchor && distKm <= 250
              ? ` · ${softAnchor.source === "anchor" ? "~" : ""}${formatDistance(distKm)}`
              : "";
          list.push({
            key: `suggested-spot-${spot.slug}`,
            group: "Spots",
            actionLabel: spot.name,
            actionMeta: `${trackLabel}${loc ? ` · ${loc}` : ""}${distTag}`,
            actionIcon: MapPin,
            actionRun: () => {
              addRecentSearch({ kind: "spot", slug: spot.slug });
              navigateFromSearch(`/map/${encodeURIComponent(spot.slug)}`);
            },
          });
        }
      }

      const quickJumps: SearchItem[] = [
        ...(queuedSpotCount > 0
          ? [
              {
                key: "jump-session-queue",
                group: "Quick Jump" as const,
                actionLabel: `Map session queue (${queuedSpotCount})`,
                actionMeta: "Open your planned walking session & level-up projection",
                actionIcon: ListPlus,
                actionRun: () => {
                  navigateFromSearch("/map?queue=open");
                },
              },
            ]
          : []),
        {
          key: "jump-map",
          group: "Quick Jump",
          actionLabel: "Global spot map",
          actionMeta: "Explore verified Speed & Skill spots",
          actionIcon: MapIcon,
          actionRun: () => {
            navigateFromSearch("/map");
          },
        },
        {
          key: "jump-players",
          group: "Quick Jump",
          actionLabel: "Players leaderboard",
          actionMeta: "Speed, Skill & Free level-ups",
          actionIcon: Users,
          actionRun: () => {
            navigateFromSearch("/players");
          },
        },
        {
          key: "jump-foundations",
          group: "Quick Jump",
          actionLabel: "Foundations curriculum (24 clips)",
          actionMeta: "Browse all 24 beginner assignments & community video proofs",
          actionIcon: CheckCircle2,
          actionRun: () => {
            handleClose();
            setIsFoundationsModalOpen(true);
          },
        },
        {
          key: "jump-setters",
          group: "Quick Jump",
          actionLabel: "Setters leaderboard",
          actionMeta: "Course designers & spot leads",
          actionIcon: Waypoints,
          actionRun: () => {
            navigateFromSearch("/setters");
          },
        },
        {
          key: "jump-coaches",
          group: "Quick Jump",
          actionLabel: "Coaches leaderboard",
          actionMeta: "LVL 1, Strength, Speed & LVL 2",
          actionIcon: Medal,
          actionRun: () => {
            navigateFromSearch("/coaches");
          },
        },
        {
          key: "jump-hof",
          group: "Quick Jump",
          actionLabel: "Hall of Fame",
          actionMeta: "All-time global records",
          actionIcon: Trophy,
          actionRun: () => {
            navigateFromSearch("/hof");
          },
        },
        {
          key: "jump-verify",
          group: "Quick Jump",
          actionLabel: "Verify progress",
          actionMeta: "Submit a clip or coaching proof",
          actionIcon: Plus,
          actionRun: () => {
            handleClose();
            openSubmitModal(null);
          },
        },
        {
          key: "jump-set-spot",
          group: "Quick Jump",
          actionLabel: "Set a spot",
          actionMeta: "Format & submit a new Speed course or Skill challenge",
          actionIcon: MapPin,
          actionRun: () => {
            handleClose();
            openSubmitModal({ mode: "set-spot", category: "speed" });
          },
        },
      ];
      return [...list, ...quickJumps];
    }

    const terms = norm.split(/\s+/).filter(Boolean);
    const commandMatches: SearchItem[] = [];
    if (norm.length >= 2) {
      if (
        terms.some(
          (t) =>
            "foundations".startsWith(t) ||
            "curriculum".startsWith(t) ||
            "beginner".startsWith(t) ||
            t === "24",
        )
      ) {
        commandMatches.push({
          key: "cmd-foundations-explorer",
          group: "Quick Jump",
          actionLabel: "Foundations curriculum (24 assignments)",
          actionMeta: "Inspect all 24 assignments & watch verified proof clips",
          actionIcon: CheckCircle2,
          actionRun: () => {
            handleClose();
            setIsFoundationsModalOpen(true);
          },
        });
        commandMatches.push({
          key: "cmd-foundations-earners",
          group: "Quick Jump",
          actionLabel: "Foundations badge earners",
          actionMeta: "Filter Players leaderboard to verified 24/24 earners",
          actionIcon: Users,
          actionRun: () => {
            navigateFromSearch("/players?level=foundations");
          },
        });
      }

      if (
        terms.some(
          (t) =>
            "verify".startsWith(t) ||
            "submit".startsWith(t) ||
            "audit".startsWith(t),
        )
      ) {
        commandMatches.push({
          key: "cmd-verify-progress",
          group: "Quick Jump",
          actionLabel: "Verify progress",
          actionMeta: "Format & submit a run, Foundations clip, or coaching proof",
          actionIcon: Plus,
          actionRun: () => {
            handleClose();
            openSubmitModal(null);
          },
        });
      }

      if (
        terms.some(
          (t) =>
            "setter".startsWith(t) ||
            "set".startsWith(t) ||
            ("spot".startsWith(t) && terms.some((w) => "set".startsWith(w) || "create".startsWith(w) || "new".startsWith(w))),
        )
      ) {
        commandMatches.push({
          key: "cmd-set-spot",
          group: "Quick Jump",
          actionLabel: "Set a spot",
          actionMeta: "Format & submit a new Speed course or Skill challenge",
          actionIcon: MapPin,
          actionRun: () => {
            handleClose();
            openSubmitModal({ mode: "set-spot", category: "speed" });
          },
        });
      }

      if (
        terms.some(
          (t) =>
            "session".startsWith(t) ||
            "queue".startsWith(t) ||
            "walking".startsWith(t),
        )
      ) {
        commandMatches.push({
          key: "cmd-session-queue",
          group: "Quick Jump",
          actionLabel:
            queuedSpotCount > 0
              ? `Open map session queue (${queuedSpotCount} queued)`
              : "Open map session queue",
          actionMeta: "Plan multi-spot walking routes & preview level-up gains",
          actionIcon: ListPlus,
          actionRun: () => {
            navigateFromSearch("/map?queue=open");
          },
        });
      }

      if (terms.some((t) => "uncleared".startsWith(t)) && pinnedAthleteSlug) {
        commandMatches.push({
          key: "cmd-map-uncleared",
          group: "Quick Jump",
          actionLabel: "Uncleared spots on map",
          actionMeta: "Filter Global Spot Map to courses you haven't cleared yet",
          actionIcon: MapPin,
          actionRun: () => {
            navigateFromSearch("/map?cleared=uncleared");
          },
        });
      }

      const requestedTrack = terms.includes("speed")
        ? "speed"
        : terms.includes("skill")
          ? "skill"
          : terms.includes("free")
            ? "free"
            : null;
      const nonTrackTerms = terms.filter(
        (t) => t !== "speed" && t !== "skill" && t !== "free" && t !== "level" && t !== "lvl" && t !== "tier",
      );
      if (nonTrackTerms.length === 1 && nonTrackTerms[0].length >= 3) {
        const tierToken = nonTrackTerms[0];
        for (const tier of LEVEL_TIER_SHORTCUTS) {
          if (tier.keyword.startsWith(tierToken)) {
            const trackTitle = requestedTrack
              ? ` · ${requestedTrack[0].toUpperCase()}${requestedTrack.slice(1)}`
              : "";
            const params = new URLSearchParams({ level: String(tier.minLevel) });
            if (requestedTrack) params.set("sort", requestedTrack);
            commandMatches.push({
              key: `cmd-tier-${tier.keyword}-${requestedTrack || "all"}`,
              group: "Quick Jump",
              actionLabel: `${tier.label} tier players (${tier.range}${trackTitle})`,
              actionMeta: `Filter Players leaderboard to ${tier.label} level-up tier`,
              actionIcon: TrendingUp,
              actionRun: () => {
                navigateFromSearch(`/players?${params.toString()}`);
              },
            });
            break;
          }
        }
      }
    }

    const wantsCoachIntent = terms.some((t) =>
      /^(?:coach|cert|certified|l1|l2|lvl|strength|progress)$/.test(t),
    );
    const wantsSetterIntent = terms.some((t) =>
      /^(?:setter|setters|lead|assist|assistant)$/.test(t),
    );

    const playerMatches: SearchItem[] = [];
    const setterMatches: SearchItem[] = [];
    const coachMatches: SearchItem[] = [];
    const scoredSpots: Array<{ score: number; item: SearchItem }> = [];
    const courseMatches: SearchItem[] = [];
    const seenPrimarySlugs = new Set<string>();
    const seenSetterSlugs = new Set<string>();
    const seenCoachSlugs = new Set<string>();
    const isSingleCharQuery = norm.length === 1;

    for (const athlete of allAthletes) {
      const singleCharPrefixHit = isSingleCharQuery
        ? matchesSingleCharAthletePrefix(athlete, norm)
        : false;
      const directMatch = isSingleCharQuery
        ? singleCharPrefixHit
        : terms.every((t) => athlete.searchKey.includes(t));
      const setterMatch = Boolean(
        athlete.setterStats &&
          athlete.setterStats.totalSets > 0 &&
          (isSingleCharQuery
            ? singleCharPrefixHit
            : athlete.setterSearchKey &&
              terms.every((t) => athlete.setterSearchKey!.includes(t))),
      );
      const coachMatch = Boolean(
        athlete.coaching &&
          (isSingleCharQuery
            ? singleCharPrefixHit
            : athlete.coachSearchKey &&
              terms.every((t) => athlete.coachSearchKey!.includes(t))),
      );

      if (directMatch) {
        const defaultSection =
          wantsCoachIntent && athlete.coaching
            ? "coaches"
            : wantsSetterIntent && (athlete.setterStats?.totalSets || 0) > 0
              ? "setters"
              : getAthleteDefaultSection(athlete);
        seenPrimarySlugs.add(athlete.slug);
        if (defaultSection === "coaches") {
          seenCoachSlugs.add(athlete.slug);
          coachMatches.push({
            key: `coach-${athlete.slug}`,
            group: "Coaches",
            athlete,
            section: "coaches",
          });
        } else if (defaultSection === "setters") {
          seenSetterSlugs.add(athlete.slug);
          setterMatches.push({
            key: `setter-${athlete.slug}`,
            group: "Setters",
            athlete,
            section: "setters",
          });
        } else {
          playerMatches.push({
            key: `player-${athlete.slug}`,
            group: "Players",
            athlete,
            section: "players",
          });
        }
      }

      // Only add secondary role entries when the athlete didn't already match directly OR
      // when the query explicitly asks for coach/setter terms (avoiding 3x duplicate person rows).
      if (coachMatch && !seenCoachSlugs.has(athlete.slug) && (!seenPrimarySlugs.has(athlete.slug) || wantsCoachIntent)) {
        seenCoachSlugs.add(athlete.slug);
        coachMatches.push({
          key: `coach-${athlete.slug}`,
          group: "Coaches",
          athlete,
          section: "coaches",
        });
      }

      if (setterMatch && !seenSetterSlugs.has(athlete.slug) && (!seenPrimarySlugs.has(athlete.slug) || wantsSetterIntent)) {
        seenSetterSlugs.add(athlete.slug);
        let matchedSetCourse: string | undefined;
        if (!directMatch && norm.length >= 2) {
          if (
            athlete.setterCourseIds &&
            athlete.setterCourseIds.length > 0 &&
            courseIndex.length > 0
          ) {
            const hitId = athlete.setterCourseIds.find((id) => {
              const cKey = courseIndex[id];
              return Boolean(cKey && terms.every((t) => cKey.includes(t)));
            });
            if (hitId !== undefined) {
              matchedSetCourse = courseLabels[hitId] || courseIndex[hitId];
            }
          } else if (athlete.setterCourses && athlete.setterCourses.length > 0) {
            const hitSet = athlete.setterCourses.find((sc) => {
              const cKey = normalizeForSearch(sc.name);
              return terms.every((t) => cKey.includes(t));
            });
            if (hitSet) matchedSetCourse = hitSet.name;
          }
        }
        setterMatches.push({
          key: `setter-${athlete.slug}`,
          group: "Setters",
          athlete,
          section: "setters",
          matchedSetCourse,
        });
      }

      if (directMatch || coachMatch || setterMatch) {
        continue;
      }

      if (norm.length >= 2) {
        let matchedCourseName: string | null = null;
        if (athlete.courseIds && athlete.courseIds.length > 0 && courseIndex.length > 0) {
          const hitId = athlete.courseIds.find((id) => {
            const cKey = courseIndex[id];
            return Boolean(cKey && terms.every((t) => cKey.includes(t)));
          });
          if (hitId !== undefined) {
            matchedCourseName = courseLabels[hitId] || courseIndex[hitId];
          }
        } else if (athlete.runs.length > 0) {
          const hitRun = athlete.runs.find((r) => {
            const cKey = normalizeForSearch(r.course);
            return terms.every((t) => cKey.includes(t));
          });
          if (hitRun) {
            matchedCourseName = hitRun.course;
          }
        } else if (
          athlete.courseSearchKey &&
          terms.every((t) => athlete.courseSearchKey!.includes(t))
        ) {
          matchedCourseName = deferredQuery.trim();
        }

        if (matchedCourseName) {
          courseMatches.push({
            key: `course-${athlete.slug}`,
            group: "Courses & Spots",
            athlete,
            section: "players",
            matchedCourse: matchedCourseName,
          });
        }
      }
    }

    const isSingleChar = norm.length === 1;
    let mappedSpotMatchCount = 0;
    if (norm.length >= 1 && (indexedSpots.length > 0 || indexedUnmappedCourses.length > 0)) {
      for (const entry of indexedSpots) {
        const matchesSpot = isSingleChar
          ? entry.normName.startsWith(norm)
          : terms.every((t) => entry.hay.includes(t));
        if (matchesSpot) {
          mappedSpotMatchCount += 1;
          let score = 10;
          if (entry.normName === norm) score = 100;
          else if (entry.normName.startsWith(norm)) score = 70;
          else if (terms.every((t) => entry.normName.includes(t))) score = 45;
          else if (entry.normCity.startsWith(norm)) score = 25;

          const { spot } = entry;
          const loc = [spot.city, spot.country].filter(Boolean).join(", ");
          const trackLabel = spot.track === "speed" ? "Speed" : "Skill";
          scoredSpots.push({
            score,
            item: {
              key: `spot-${spot.id}`,
              group: "Spots",
              actionLabel: spot.name,
              actionMeta: `${trackLabel}${loc ? ` · ${loc}` : ""}`,
              actionIcon: MapPin,
              actionRun: () => {
                addRecentSearch({ kind: "spot", slug: spot.slug });
                navigateFromSearch(`/map/${encodeURIComponent(spot.slug)}`);
              },
            },
          });
        }
      }

      if (!isSingleChar) {
        for (const entry of indexedUnmappedCourses) {
          if (terms.every((t) => entry.hay.includes(t))) {
            let score = 8;
            if (entry.normName === norm) score = 95;
            else if (entry.normName.startsWith(norm)) score = 65;
            else if (terms.every((t) => entry.normName.includes(t))) score = 40;
            else if (entry.normCity.startsWith(norm)) score = 20;

            const { course } = entry;
            const loc = [course.city, course.country].filter(Boolean).join(", ");
            const trackLabel = course.track === "speed" ? "Speed" : "Skill";
            const primarySlug = course.leadSlugs[0] || course.assistSlugs[0];
            const primarySetter = primarySlug ? bySlug[primarySlug] : undefined;
            scoredSpots.push({
              score,
              item: {
                key: `unmapped-${course.id}`,
                group: "Spots",
                actionLabel: course.name,
                actionMeta: `${trackLabel} · No GPS${loc ? ` · ${loc}` : ""}`,
                actionIcon: MapPin,
                actionRun: () => {
                  if (primarySetter) {
                    selectAthlete(primarySetter, "setters");
                  } else {
                    navigateFromSearch(`/setters?q=${encodeURIComponent(course.name)}`);
                  }
                },
              },
            });
          }
        }
      }
    }

    const spotMatches = scoredSpots
      .sort((a, b) => b.score - a.score || (a.item.actionLabel || "").localeCompare(b.item.actionLabel || ""))
      .slice(0, 5)
      .map((entry) => entry.item);

    if (mappedSpotMatchCount > 5) {
      const trimmedQuery = deferredQuery.trim();
      spotMatches.push({
        key: "spots-view-all-map",
        group: "Spots",
        actionLabel: `View all ${mappedSpotMatchCount} matching spots on map`,
        actionMeta: `Open Global Spot Map filtered for "${trimmedQuery}"`,
        actionIcon: MapIcon,
        actionRun: () => {
          navigateFromSearch(`/map?q=${encodeURIComponent(trimmedQuery)}`);
        },
      });
    }

    const rankSort = (a: SearchItem, b: SearchItem) => {
      const aa = a.athlete!;
      const bb = b.athlete!;
      const rankDiff = rankSearchMatch(aa.name, norm) - rankSearchMatch(bb.name, norm);
      if (rankDiff !== 0) return rankDiff;
      return (
        bb.totalRuns +
        (bb.setterStats?.totalSets || 0) * 5 +
        getEarnedCoachCertCount(bb.coaching) * 100 +
        (bb.coaching?.total || 0) -
        (aa.totalRuns +
          (aa.setterStats?.totalSets || 0) * 5 +
          getEarnedCoachCertCount(aa.coaching) * 100 +
          (aa.coaching?.total || 0))
      );
    };

    const setterRankSort = (a: SearchItem, b: SearchItem) => {
      const aa = a.athlete!;
      const bb = b.athlete!;
      const rankDiff = rankSearchMatch(aa.name, norm) - rankSearchMatch(bb.name, norm);
      if (rankDiff !== 0) return rankDiff;
      return (bb.setterStats?.totalSets || 0) - (aa.setterStats?.totalSets || 0) || rankSort(a, b);
    };

    const scoredLocations: Array<{ score: number; count: number; item: SearchItem }> = [];
    if (norm.length >= 1 && indexedLocations.length > 0) {
      for (const loc of indexedLocations) {
        const matchesLoc = isSingleChar
          ? loc.normPrimary.startsWith(norm)
          : terms.every((t) => loc.hay.includes(t));
        if (!matchesLoc) continue;
        let score = 15;
        if (loc.normPrimary === norm) score = 100;
        else if (loc.normPrimary.startsWith(norm)) score = 70;
        else if (terms.every((t) => loc.normPrimary.includes(t))) score = 45;
        if (loc.kind === "country") score += 4;
        if (loc.spotCount > 0) score += 2;

        const metaParts: string[] = [];
        if (loc.spotCount > 0) {
          metaParts.push(`${loc.spotCount} ${loc.spotCount === 1 ? "spot" : "spots"}`);
        }
        if (loc.playerCount > 0) {
          metaParts.push(`${loc.playerCount} ${loc.playerCount === 1 ? "player" : "players"}`);
        }

        scoredLocations.push({
          score,
          count: loc.count,
          item: {
            key: loc.key,
            group: "Locations",
            actionLabel: loc.label,
            actionMeta: metaParts.join(" · "),
            actionFlag: loc.flag || undefined,
            actionIcon: Globe,
            actionRun: () => {
              if (loc.spotCount > 0) {
                const params = new URLSearchParams();
                if (loc.country) params.set("country", loc.country);
                if (loc.city) params.set("city", loc.city);
                navigateFromSearch(`/map?${params.toString()}`);
              } else {
                const params = new URLSearchParams();
                if (loc.city) params.set("q", loc.city);
                else if (loc.country) params.set("country", loc.country);
                navigateFromSearch(`/players?${params.toString()}`);
              }
            },
          },
        });
      }
    }

    const locationMatches = scoredLocations
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.count - a.count ||
          (a.item.actionLabel || "").localeCompare(b.item.actionLabel || ""),
      )
      .slice(0, 4)
      .map((entry) => entry.item);

    return [
      ...commandMatches.slice(0, 3),
      ...playerMatches.sort(rankSort).slice(0, 6),
      ...setterMatches.sort(setterRankSort).slice(0, 4),
      ...coachMatches.sort(rankSort).slice(0, 4),
      ...locationMatches,
      ...spotMatches,
      ...courseMatches.sort(rankSort).slice(0, 4),
    ];
  }, [
    addRecentSearch,
    allAthletes,
    bySlug,
    courseIndex,
    courseLabels,
    deferredQuery,
    handleClose,
    indexedLocations,
    indexedSpots,
    indexedUnmappedCourses,
    isOpen,
    navigateFromSearch,
    onCompareAthlete,
    openSubmitModal,
    pinnedAthleteSlug,
    queuedSpotCount,
    recentSearches,
    selectAthlete,
    setIsFoundationsModalOpen,
    spotBySlug,
    spots,
    userLocation,
  ]);

  useEffect(() => {
    optionRefs.current.length = items.length;
    setActiveIndex(items.length > 0 ? 0 : -1);
  }, [deferredQuery, items.length, isOpen]);

  useEffect(() => {
    if (!keyboardNavRef.current) return;
    keyboardNavRef.current = false;
    if (activeIndex >= 0 && optionRefs.current[activeIndex]) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  // Debounced prefetch of the keyboard-highlighted athlete so pressing Enter feels instant
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    const activeSlug = items[activeIndex]?.athlete?.slug;
    if (!activeSlug) return;
    const timer = window.setTimeout(() => {
      prefetchAthleteDetail(activeSlug);
    }, 120);
    return () => {
      window.clearTimeout(timer);
      cancelPrefetchAthleteDetail(activeSlug);
    };
  }, [activeIndex, isOpen, items]);

  const executeItem = useCallback(
    (item: SearchItem) => {
      if (item.athlete) {
        selectAthlete(item.athlete, item.section);
      } else if (item.actionRun) {
        item.actionRun();
      }
    },
    [selectAthlete],
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && items[activeIndex]) {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  };

  if (!isOpen || typeof document === "undefined") return null;

  // Group items preserving flat indices for keyboard navigation
  const groupedSections: Array<{
    group: SearchItem["group"];
    entries: Array<{ item: SearchItem; flatIndex: number }>;
  }> = [];

  items.forEach((item, flatIndex) => {
    const last = groupedSections[groupedSections.length - 1];
    if (last && last.group === item.group) {
      last.entries.push({ item, flatIndex });
    } else {
      groupedSections.push({ group: item.group, entries: [{ item, flatIndex }] });
    }
  });

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-start justify-center pt-[max(12px,calc(var(--safe-top)+8px))] sm:pt-[12vh] px-3 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Search APEX PARKOUR WORLD"
    >
      <div
        onClick={handleClose}
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/75 sm:bg-black/65 sm:backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="apw-dialog-in relative w-full max-w-[560px] rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[min(78dvh,var(--apw-search-max-h,78dvh))] outline-none"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2 p-3 border-b border-zinc-200 dark:border-white/10">
          <APWSearchInput
            ref={inputRef}
            role="combobox"
            aria-expanded={items.length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
            }
            value={query}
            clearOnEscape={false}
            onKeyDown={handleInputKeyDown}
            onValueChange={setQuery}
            onClear={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            placeholder="search Apex Parkour World..."
            aria-label="Search Apex Parkour World"
            containerClassName="flex-1"
          />
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close search"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results / Quick Jumps */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Search results"
          className="overflow-y-auto overscroll-contain py-2"
        >
          {groupedSections.length > 0 ? (
            groupedSections.map(({ group, entries }) => (
              <div key={group} className="mb-2 last:mb-0">
                <div className="px-4 py-0.5 min-h-[32px] flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5">
                    {group === "Pinned" && <Pin className="w-3 h-3 text-zinc-900 dark:text-white" />}
                    {group === "Recent" && <Clock className="w-3 h-3" />}
                    {group}
                  </span>
                  {group === "Recent" && (
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="min-h-[44px] sm:min-h-[32px] px-2 inline-flex items-center text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <ul className="px-2 space-y-0.5">
                  {entries.map(({ item, flatIndex }) => {
                    const isHighlighted = flatIndex === activeIndex;

                    if (item.athlete) {
                      const athlete = item.athlete;
                      const foundationsCount = getAthleteFoundationsClips(athlete);
                      const isCoachOnly = athlete.totalRuns === 0 && Boolean(athlete.coaching);
                      const setterTotal = athlete.setterStats?.totalSets || 0;
                      const isSetterView =
                        item.section === "setters" ||
                        (athlete.totalRuns === 0 && !athlete.coaching && setterTotal > 0);
                      const earnedLevels = getEarnedPlayerLevels(athlete);
                      const coachSummary = getCoachCertSummary(athlete.coaching);
                      const coachCertCount = coachSummary?.earnedCount || 0;
                      const coachHighestActive = coachSummary?.inProgress.reduce(
                        (best, cur) => (cur.value > best.value ? cur : best),
                        coachSummary.inProgress[0],
                      );

                      const isPinnedRow = pinnedAthleteSlug === athlete.slug;
                      return (
                        <li
                          key={item.key}
                          role="presentation"
                          className={cn(
                            "rounded-xl flex items-center gap-1 pr-1 transition-colors",
                            isHighlighted
                              ? "bg-zinc-100 dark:bg-white/10"
                              : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
                          )}
                        >
                          <button
                            ref={(el) => {
                              optionRefs.current[flatIndex] = el;
                            }}
                            id={`${listboxId}-opt-${flatIndex}`}
                            role="option"
                            aria-selected={isHighlighted}
                            type="button"
                            onMouseEnter={() => {
                              setActiveIndex(flatIndex);
                              prefetchAthleteDetail(athlete.slug);
                            }}
                            onMouseLeave={() => cancelPrefetchAthleteDetail(athlete.slug)}
                            onFocus={() => prefetchAthleteDetail(athlete.slug)}
                            onClick={() => executeItem(item)}
                            className="flex-1 min-w-0 min-h-[52px] pl-3 pr-2 py-2.5 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0 text-sm">
                              {athlete.flag && (
                                <span className="emoji-font text-base leading-none shrink-0">
                                  {formatEntityFlags(athlete.flag)}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-zinc-900 dark:text-white truncate">
                                    {athlete.name}
                                  </span>
                                  {earnedLevels.length > 0 && (
                                    <span className="inline-flex items-center gap-1 shrink-0">
                                      {earnedLevels.map((b) => (
                                        <span
                                          key={b.trackLabel}
                                          className="inline-flex items-center"
                                          title={`${b.trackLabel}: ${b.config.label} (LVL ${b.level})`}
                                        >
                                          <LevelMark level={b.level} size="xs" />
                                        </span>
                                      ))}
                                    </span>
                                  )}
                                  {athlete.foundations?.earned && (
                                    <span
                                      className="inline-flex items-center shrink-0"
                                      title="Foundations earned"
                                    >
                                      <FoundationsMark size="xs" decorative={false} />
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate flex items-center gap-1.5">
                                  {item.matchedCourse ? (
                                    <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate">
                                      Course: {item.matchedCourse}
                                    </span>
                                  ) : item.matchedSetCourse ? (
                                    <span className="text-zinc-700 dark:text-zinc-300 font-medium truncate">
                                      Set: {item.matchedSetCourse}
                                    </span>
                                  ) : (
                                    <>
                                      {athlete.totalRuns > 0 && (
                                        <span>
                                          {athlete.totalRuns} {athlete.totalRuns === 1 ? "run" : "runs"}
                                          {foundationsCount > 0 ? ` · ${foundationsCount} foundations` : ""}
                                        </span>
                                      )}
                                      {setterTotal > 0 && (
                                        <span>
                                          {athlete.totalRuns > 0 ? "· " : ""}
                                          {setterTotal} {setterTotal === 1 ? "set" : "sets"}
                                        </span>
                                      )}
                                      {athlete.coaching && (
                                        <span
                                          className={cn(
                                            coachCertCount > 0 && "font-medium text-sky-600 dark:text-sky-400",
                                          )}
                                        >
                                          {athlete.totalRuns > 0 || setterTotal > 0 ? "· " : ""}
                                          {formatCoachCredentials(athlete.coaching, { compact: true })}
                                        </span>
                                      )}
                                      {(() => {
                                        const countryList = isSetterView
                                          ? athlete.setterStats?.countries?.length
                                            ? athlete.setterStats.countries
                                            : athlete.countries
                                          : athlete.countries;
                                        const displayCountry = countryList.slice(0, 2).join(", ");
                                        if (!displayCountry) return null;
                                        return (
                                          <span>
                                            {athlete.totalRuns > 0 || setterTotal > 0 || athlete.coaching
                                              ? "· "
                                              : ""}
                                            {displayCountry}
                                          </span>
                                        );
                                      })()}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-xs font-bold tabular-nums shrink-0 text-zinc-950 dark:text-white">
                              {isSetterView
                                ? `${setterTotal} ${setterTotal === 1 ? "set" : "sets"}`
                                : isCoachOnly
                                  ? coachCertCount > 0
                                    ? `${coachCertCount} ${coachCertCount === 1 ? "cert" : "certs"}`
                                    : coachHighestActive
                                      ? `${coachHighestActive.value}%`
                                      : "—"
                                  : `${athlete.totalRuns}`}
                            </span>
                          </button>

                          <div className="flex items-center shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPinnedAthleteSlug(isPinnedRow ? null : athlete.slug)
                              }
                              aria-pressed={isPinnedRow}
                              aria-label={
                                isPinnedRow
                                  ? `Unpin ${athlete.name}`
                                  : `Pin ${athlete.name} as my profile`
                              }
                              title={isPinnedRow ? "Pinned as your profile" : "Pin as your profile"}
                              className={cn(
                                "min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer",
                                isPinnedRow
                                  ? "text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/15"
                                  : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10",
                              )}
                            >
                              <Pin
                                className="w-3.5 h-3.5"
                                fill={isPinnedRow ? "currentColor" : "none"}
                                aria-hidden="true"
                              />
                            </button>

                            {onCompareAthlete && (
                              <button
                                type="button"
                                onClick={() => {
                                  addRecentSearch({ kind: "athlete", slug: athlete.slug });
                                  handleClose();
                                  onCompareAthlete(
                                    athlete,
                                    item.section || getAthleteDefaultSection(athlete),
                                  );
                                }}
                                aria-label={`Compare ${athlete.name}`}
                                title={`Compare ${athlete.name}`}
                                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg inline-flex items-center justify-center text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    }

                    const ActionIcon = item.actionIcon || ArrowRight;
                    return (
                      <li key={item.key} role="presentation">
                        <button
                          ref={(el) => {
                            optionRefs.current[flatIndex] = el;
                          }}
                          id={`${listboxId}-opt-${flatIndex}`}
                          role="option"
                          aria-selected={isHighlighted}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => executeItem(item)}
                          className={cn(
                            "w-full min-h-[48px] px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                            isHighlighted
                              ? "bg-zinc-100 dark:bg-white/10"
                              : "hover:bg-zinc-50 dark:hover:bg-white/[0.05]",
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0">
                              {item.actionFlag ? (
                                <span className="emoji-font text-base leading-none">
                                  {item.actionFlag}
                                </span>
                              ) : (
                                <ActionIcon className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                                {item.actionLabel}
                              </div>
                              {item.actionMeta && (
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                  {item.actionMeta}
                                </div>
                              )}
                            </div>
                          </div>
                          <ArrowRight className="w-4 h-4 text-zinc-400 shrink-0" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          ) : (
            <div className="px-4 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No players, setters, coaches, or spots match "{query.trim()}".
            </div>
          )}
        </div>

        {/* Keyboard Hint Footer */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] text-xs text-zinc-500 dark:text-zinc-400">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span className="font-mono text-[11px]">{shortcutLabel} or /</span>
        </div>
      </div>
    </div>,
    document.body,
  );
};
