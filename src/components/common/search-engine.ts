import {
  formatEntityFlags,
  getAthleteDefaultSection,
  getCollidingSpotNameKeys,
  getEarnedCoachCertCount,
  getNextLevelTarget,
  hasAthleteClearedSpot,
  matchesSingleCharAthletePrefix,
  normalizeForSearch,
  rankSearchMatch,
  resolveCountryFlag,
  type AuditPostTemplateInput,
} from "../../lib/apw-utils";
import {
  classifyCoordsToWorldRegion,
  formatDistance,
  getSoftProximityAnchor,
  haversineKm,
  resolveRegionalWorldView,
  type UserLocationState,
} from "../views/map/map-utils";
import type { RecentSearchItem } from "../../store/useAppStore";
import type { Athlete, ProfileSection, SetterCourseMeta, SpotRecord } from "../../types";

export type SearchActionIconKey =
  | "arrow-left-right"
  | "check-circle"
  | "globe"
  | "list-plus"
  | "map"
  | "map-pin"
  | "medal"
  | "plus"
  | "trending-up"
  | "trophy"
  | "users"
  | "waypoints";

export interface SearchItem {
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
  actionIconKey?: SearchActionIconKey;
  spotId?: string;
  spotName?: string;
  secondaryMapAction?: () => void;
}

export interface IndexedSpotEntry {
  spot: SpotRecord;
  normName: string;
  normCity: string;
  hay: string;
}

export interface IndexedLocationEntry {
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
}

export interface IndexedUnmappedCourseEntry {
  course: SetterCourseMeta;
  normName: string;
  normCity: string;
  hay: string;
}

export interface SearchActionHandlers {
  navigateFromSearch: (to: string) => void;
  selectAthlete: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  onCompareAthlete?: (athlete: Athlete, preferredSection?: ProfileSection) => void;
  addRecentSearch: (entry: RecentSearchItem) => void;
  openSubmitModal: (prefill: AuditPostTemplateInput | null) => void;
  openFoundationsModal: () => void;
  closeSearch: () => void;
}

export interface ComputeGlobalSearchInput {
  query: string;
  allAthletes: Athlete[];
  bySlug: Record<string, Athlete>;
  spots: SpotRecord[];
  spotBySlug: Map<string, SpotRecord>;
  indexedSpots: IndexedSpotEntry[];
  indexedLocations: IndexedLocationEntry[];
  indexedUnmappedCourses: IndexedUnmappedCourseEntry[];
  courseIndex: string[];
  courseLabels: string[];
  pinnedAthleteSlug: string | null;
  recentSearches: RecentSearchItem[];
  userLocation: UserLocationState | null;
  queuedSpotCount: number;
  handlers: SearchActionHandlers;
}

export const LEVEL_TIER_SHORTCUTS: ReadonlyArray<{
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

export function buildIndexedSpots(spots: SpotRecord[]): IndexedSpotEntry[] {
  return spots.map((spot) => ({
    spot,
    normName: normalizeForSearch(spot.name),
    normCity: normalizeForSearch(spot.city),
    hay: normalizeForSearch(
      `${spot.name} ${spot.city} ${spot.state || ""} ${spot.country} ${spot.track} ${spot.leadNames.join(" ")} ${spot.assistNames.join(" ")}`,
    ),
  }));
}

export function buildIndexedLocations(
  spots: SpotRecord[],
  allAthletes: Athlete[],
): IndexedLocationEntry[] {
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
      let matchedEntry:
        | { city: string; country: string; flag: string; spotCount: number; playerCount: number }
        | undefined;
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

  const entries: IndexedLocationEntry[] = [];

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
}

export function buildIndexedUnmappedCourses(
  unmappedCourses: SetterCourseMeta[] | undefined,
  bySlug: Record<string, Athlete>,
): IndexedUnmappedCourseEntry[] {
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
}

export function computeGlobalSearchItems(input: ComputeGlobalSearchInput): SearchItem[] {
  const {
    query,
    allAthletes,
    bySlug,
    spots,
    spotBySlug,
    indexedSpots,
    indexedLocations,
    indexedUnmappedCourses,
    courseIndex,
    courseLabels,
    pinnedAthleteSlug,
    recentSearches,
    userLocation,
    queuedSpotCount,
    handlers,
  } = input;

  const {
    navigateFromSearch,
    selectAthlete,
    onCompareAthlete,
    addRecentSearch,
    openSubmitModal,
    openFoundationsModal,
    closeSearch,
  } = handlers;

  const buildAthleteSecondaryMapAction = (athlete: Athlete): (() => void) | undefined => {
    if ((athlete.setterStats?.totalSets || 0) > 0) {
      return () => {
        addRecentSearch({ kind: "athlete", slug: athlete.slug });
        navigateFromSearch(`/map?setter=${encodeURIComponent(athlete.slug)}`);
      };
    }
    const primaryCountry = athlete.countries?.[0]?.trim();
    if (primaryCountry) {
      return () => {
        addRecentSearch({ kind: "athlete", slug: athlete.slug });
        navigateFromSearch(`/map?country=${encodeURIComponent(primaryCountry)}`);
      };
    }
    return undefined;
  };

  const norm = normalizeForSearch(query);

  if (!norm) {
    const list: SearchItem[] = [];
    if (pinnedAthleteSlug && bySlug[pinnedAthleteSlug]) {
      const pinned = bySlug[pinnedAthleteSlug];
      list.push({
        key: `pinned-${pinned.slug}`,
        group: "Pinned",
        athlete: pinned,
        section: getAthleteDefaultSection(pinned),
        secondaryMapAction: buildAthleteSecondaryMapAction(pinned),
      });
      list.push({
        key: `pinned-map-uncleared-${pinned.slug}`,
        group: "Pinned",
        actionLabel: "My uncleared spots on map",
        actionMeta: `Filter map to spots ${pinned.name} hasn't logged yet`,
        actionIconKey: "map-pin",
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
          actionIconKey: "arrow-left-right",
          actionRun: () => {
            closeSearch();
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
          secondaryMapAction: buildAthleteSecondaryMapAction(recent),
        });
      } else {
        const spot = spotBySlug.get(recentEntry.slug);
        if (!spot) continue;
        const loc = [spot.city, spot.country].filter(Boolean).join(", ");
        const trackLabel = spot.track === "speed" ? "Speed" : "Skill";
        list.push({
          key: `recent-spot-${spot.slug}`,
          group: "Recent",
          spotId: spot.id,
          spotName: spot.name,
          actionLabel: spot.name,
          actionMeta: `${trackLabel}${loc ? ` · ${loc}` : ""}`,
          actionIconKey: "map-pin",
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
          spotId: spot.id,
          spotName: spot.name,
          actionLabel: spot.name,
          actionMeta: `${trackLabel}${loc ? ` · ${loc}` : ""}${distTag}`,
          actionIconKey: "map-pin",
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
              actionIconKey: "list-plus" as const,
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
        actionIconKey: "map",
        actionRun: () => {
          navigateFromSearch("/map");
        },
      },
      {
        key: "jump-players",
        group: "Quick Jump",
        actionLabel: "Players leaderboard",
        actionMeta: "Speed, Skill & Free level-ups",
        actionIconKey: "users",
        actionRun: () => {
          navigateFromSearch("/players");
        },
      },
      {
        key: "jump-foundations",
        group: "Quick Jump",
        actionLabel: "Foundations curriculum (24 clips)",
        actionMeta: "Browse all 24 beginner assignments & community video proofs",
        actionIconKey: "check-circle",
        actionRun: () => {
          closeSearch();
          openFoundationsModal();
        },
      },
      {
        key: "jump-setters",
        group: "Quick Jump",
        actionLabel: "Setters leaderboard",
        actionMeta: "Course designers & spot leads",
        actionIconKey: "waypoints",
        actionRun: () => {
          navigateFromSearch("/setters");
        },
      },
      {
        key: "jump-coaches",
        group: "Quick Jump",
        actionLabel: "Coaches leaderboard",
        actionMeta: "LVL 1, Strength, Speed & LVL 2",
        actionIconKey: "medal",
        actionRun: () => {
          navigateFromSearch("/coaches");
        },
      },
      {
        key: "jump-hof",
        group: "Quick Jump",
        actionLabel: "Hall of Fame",
        actionMeta: "All-time global records",
        actionIconKey: "trophy",
        actionRun: () => {
          navigateFromSearch("/hof");
        },
      },
      {
        key: "jump-verify",
        group: "Quick Jump",
        actionLabel: "Verify progress",
        actionMeta: "Submit a clip or coaching proof",
        actionIconKey: "plus",
        actionRun: () => {
          closeSearch();
          openSubmitModal(null);
        },
      },
      {
        key: "jump-set-spot",
        group: "Quick Jump",
        actionLabel: "Set a spot",
        actionMeta: "Format & submit a new Speed course or Skill challenge",
        actionIconKey: "map-pin",
        actionRun: () => {
          closeSearch();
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
        actionIconKey: "check-circle",
        actionRun: () => {
          closeSearch();
          openFoundationsModal();
        },
      });
      commandMatches.push({
        key: "cmd-foundations-earners",
        group: "Quick Jump",
        actionLabel: "Foundations badge earners",
        actionMeta: "Filter Players leaderboard to verified 24/24 earners",
        actionIconKey: "users",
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
        actionIconKey: "plus",
        actionRun: () => {
          closeSearch();
          openSubmitModal(null);
        },
      });
    }

    if (
      terms.some(
        (t) =>
          "setter".startsWith(t) ||
          "set".startsWith(t) ||
          ("spot".startsWith(t) &&
            terms.some((w) => "set".startsWith(w) || "create".startsWith(w) || "new".startsWith(w))),
      )
    ) {
      commandMatches.push({
        key: "cmd-set-spot",
        group: "Quick Jump",
        actionLabel: "Set a spot",
        actionMeta: "Format & submit a new Speed course or Skill challenge",
        actionIconKey: "map-pin",
        actionRun: () => {
          closeSearch();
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
        actionIconKey: "list-plus",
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
        actionIconKey: "map-pin",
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
            actionIconKey: "trending-up",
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
          secondaryMapAction: buildAthleteSecondaryMapAction(athlete),
        });
      } else if (defaultSection === "setters") {
        seenSetterSlugs.add(athlete.slug);
        setterMatches.push({
          key: `setter-${athlete.slug}`,
          group: "Setters",
          athlete,
          section: "setters",
          secondaryMapAction: buildAthleteSecondaryMapAction(athlete),
        });
      } else {
        playerMatches.push({
          key: `player-${athlete.slug}`,
          group: "Players",
          athlete,
          section: "players",
          secondaryMapAction: buildAthleteSecondaryMapAction(athlete),
        });
      }
    }

    if (
      coachMatch &&
      !seenCoachSlugs.has(athlete.slug) &&
      (!seenPrimarySlugs.has(athlete.slug) || wantsCoachIntent)
    ) {
      seenCoachSlugs.add(athlete.slug);
      coachMatches.push({
        key: `coach-${athlete.slug}`,
        group: "Coaches",
        athlete,
        section: "coaches",
        secondaryMapAction: buildAthleteSecondaryMapAction(athlete),
      });
    }

    if (
      setterMatch &&
      !seenSetterSlugs.has(athlete.slug) &&
      (!seenPrimarySlugs.has(athlete.slug) || wantsSetterIntent)
    ) {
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
        secondaryMapAction: buildAthleteSecondaryMapAction(athlete),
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
        matchedCourseName = query.trim();
      }

      if (matchedCourseName) {
        courseMatches.push({
          key: `course-${athlete.slug}`,
          group: "Courses & Spots",
          athlete,
          section: "players",
          matchedCourse: matchedCourseName,
          secondaryMapAction: buildAthleteSecondaryMapAction(athlete),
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
            spotId: spot.id,
            spotName: spot.name,
            actionLabel: spot.name,
            actionMeta: `${trackLabel}${loc ? ` · ${loc}` : ""}`,
            actionIconKey: "map-pin",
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
              actionIconKey: "map-pin",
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
    const trimmedQuery = query.trim();
    spotMatches.push({
      key: "spots-view-all-map",
      group: "Spots",
      actionLabel: `View all ${mappedSpotMatchCount} matching spots on map`,
      actionMeta: `Open Global Spot Map filtered for "${trimmedQuery}"`,
      actionIconKey: "map",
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
          actionIconKey: "globe",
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
}
