import { create } from "zustand";
import {
  cleanFoundationsAssignmentTitle,
  derivePlayerAndCoachLists,
  hydrateSnapshot,
  isAthleteDetailsHydrated,
  normalizeLegacyAthlete,
} from "../lib/apw-utils";
import type {
  Athlete,
  ComputedAPWState,
  FoundationsCatalogItem,
  KpiStats,
  SerializedAPWSnapshot,
  SetterCourseMeta,
  SpotRecord,
  TickerEvent,
} from "../types";

export interface APWDataStoreState {
  players: Athlete[];
  setters: Athlete[];
  coaches: Athlete[];
  allAthletes: Athlete[];
  spots: SpotRecord[];
  unmappedCourses?: SetterCourseMeta[];
  foundationsCatalog: FoundationsCatalogItem[];
  bySlug: Record<string, Athlete>;
  courseIndex: string[];
  courseLabels: string[];
  detailLoadingSlugs: Record<string, boolean>;
  detailErrors: Record<string, string>;
  recentEvents: TickerEvent[];
  kpiStats: KpiStats | null;
  hasDirectoryHydrated: boolean;
  isLoading: boolean;
  isSyncing: boolean;
  hasError: boolean;
  errorMessage: string | null;
  lastUpdated: number | null;
  refreshTrigger: number;
  hydrateState: (state: ComputedAPWState | SerializedAPWSnapshot) => void;
  hydrateAthleteDetail: (athlete: Athlete) => void;
  setDetailLoading: (slug: string, loading: boolean) => void;
  setDetailError: (slug: string, error: string | null) => void;
  clearDetailError: (slug: string) => void;
  setFetchStatus: (status: {
    isLoading?: boolean;
    isSyncing?: boolean;
    hasError?: boolean;
    errorMessage?: string | null;
  }) => void;
  triggerRefresh: () => void;
}

export const computeSpotsFingerprint = (
  spots: SpotRecord[],
  unmappedCourses?: SetterCourseMeta[],
): string => {
  const unmappedCount = unmappedCourses?.length || 0;
  let hash = (spots.length * 2654435761 + unmappedCount * 40503) >>> 0;
  const mix = (token: string) => {
    for (let j = 0; j < token.length; j++) {
      hash = Math.imul(hash ^ token.charCodeAt(j), 16777619) >>> 0;
    }
  };
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    mix(
      `${s.id}|${s.name}|${s.city}|${s.state || ""}|${s.country}|${s.dateSet || ""}|${s.rulesUrl || ""}|${s.googleMapsUrl || ""}|${s.lengthMeters ?? ""}|${s.courseType || ""}|${s.points ?? ""}|${s.description || ""}|${s.clearerCount ?? ""}|${s.firstClear?.athleteSlug || ""}|${(s.leadSlugs || []).join(",")}|${(s.assistSlugs || []).join(",")}|${s.lat.toFixed(4)},${s.lng.toFixed(4)}`,
    );
  }
  if (unmappedCourses) {
    for (let i = 0; i < unmappedCourses.length; i++) {
      const u = unmappedCourses[i];
      mix(
        `u:${u.id}|${u.track}|${u.name}|${u.city}|${u.country}|${(u.leadSlugs || []).join(",")}|${(u.assistSlugs || []).join(",")}`,
      );
    }
  }
  return `${spots.length}:${unmappedCount}:${hash.toString(36)}`;
};

export const useDataStore = create<APWDataStoreState>((set) => ({
  players: [],
  setters: [],
  coaches: [],
  allAthletes: [],
  spots: [],
  unmappedCourses: undefined,
  foundationsCatalog: [],
  bySlug: {},
  courseIndex: [],
  courseLabels: [],
  detailLoadingSlugs: {},
  detailErrors: {},
  recentEvents: [],
  kpiStats: null,
  hasDirectoryHydrated: false,
  isLoading: true,
  isSyncing: false,
  hasError: false,
  errorMessage: null,
  lastUpdated: null,
  refreshTrigger: 0,
  hydrateState: (raw) => {
    set((prev) => {
      const computed = hydrateSnapshot(raw);
      const nextSpots = computed.spots.length > 0 ? computed.spots : prev.spots;
      const nextUnmapped =
        computed.unmappedCourses !== undefined
          ? computed.unmappedCourses
          : prev.unmappedCourses;
      const spotsUnchanged =
        computeSpotsFingerprint(prev.spots, prev.unmappedCourses) ===
        computeSpotsFingerprint(nextSpots, nextUnmapped);

      const mergedAll: Athlete[] = computed.allAthletes.map((incoming) => {
        if (isAthleteDetailsHydrated(incoming)) return incoming;
        const existing = prev.bySlug[incoming.slug];
        if (!existing) return incoming;

        const existingHasFoundationsRows = Boolean(
          existing.foundations &&
            Array.isArray(existing.foundations.assignments) &&
            existing.foundations.assignments.length > 0,
        );
        const incomingHasFoundationsRows = Boolean(
          incoming.foundations &&
            Array.isArray(incoming.foundations.assignments) &&
            incoming.foundations.assignments.length > 0,
        );
        const foundationsScalarsMatch =
          (existing.foundations?.completedCount || 0) ===
            (incoming.foundations?.completedCount || 0) &&
          (existing.foundations?.totalCount || 0) === (incoming.foundations?.totalCount || 0) &&
          (existing.foundations?.videoProofCount || 0) ===
            (incoming.foundations?.videoProofCount || 0) &&
          Boolean(existing.foundations?.earned) === Boolean(incoming.foundations?.earned);

        // Live skipMemberTabs worker sync: incoming has freshly computed runs/audits/setterCourses,
        // while existing already hydrated Foundations assignment rows from /athletes/:slug.json.
        const incomingHasLiveRuns = incoming.totalRuns === 0 || incoming.runs.length > 0;
        if (
          incomingHasLiveRuns &&
          existingHasFoundationsRows &&
          !incomingHasFoundationsRows &&
          foundationsScalarsMatch
        ) {
          const mergedFoundations = existing.foundations;
          return {
            ...incoming,
            foundations: mergedFoundations,
            detailsLoaded: isAthleteDetailsHydrated({
              detailsLoaded: true,
              totalRuns: incoming.totalRuns,
              runs: incoming.runs,
              foundations: mergedFoundations,
            }),
          };
        }

        const hasSets = Boolean(
          (existing.setterStats?.totalSets || 0) > 0 ||
            (incoming.setterStats?.totalSets || 0) > 0,
        );
        const canPreservePrehydratedSetters = !prev.hasDirectoryHydrated || spotsUnchanged;
        if (
          isAthleteDetailsHydrated(existing) &&
          existing.totalRuns === incoming.totalRuns &&
          existing.speedRuns === incoming.speedRuns &&
          existing.skillRuns === incoming.skillRuns &&
          existing.freeRuns === incoming.freeRuns &&
          (existing.videoProofCount || 0) === (incoming.videoProofCount || 0) &&
          existing.latestActivityDate === incoming.latestActivityDate &&
          foundationsScalarsMatch &&
          (existing.coaching?.total || 0) === (incoming.coaching?.total || 0) &&
          (existing.setterStats?.totalSets || 0) === (incoming.setterStats?.totalSets || 0) &&
          (existing.setterStats?.leadSets || 0) === (incoming.setterStats?.leadSets || 0) &&
          (existing.setterStats?.speedSets || 0) === (incoming.setterStats?.speedSets || 0) &&
          (existing.setterStats?.skillSets || 0) === (incoming.setterStats?.skillSets || 0) &&
          (existing.setterStats?.uniqueCities || 0) === (incoming.setterStats?.uniqueCities || 0) &&
          (existing.setterStats?.uniqueCountries || 0) === (incoming.setterStats?.uniqueCountries || 0) &&
          existing.setterStats?.latestSetDate === incoming.setterStats?.latestSetDate &&
          (!hasSets || canPreservePrehydratedSetters)
        ) {
          return {
            ...incoming,
            runs: existing.runs,
            audits: existing.audits,
            setterCourses: existing.setterCourses,
            foundations: existing.foundations ?? incoming.foundations,
            detailsLoaded: true,
          };
        }
        return incoming;
      });

      const bySlug: Record<string, Athlete> = {};
      for (const athlete of mergedAll) {
        bySlug[athlete.slug] = athlete;
      }

      const { players, setters, coaches } = derivePlayerAndCoachLists(mergedAll);

      const nextFoundationsCatalog =
        computed.foundationsCatalog && computed.foundationsCatalog.length > 0
          ? computed.foundationsCatalog
          : prev.foundationsCatalog;

      return {
        players,
        setters,
        coaches,
        allAthletes: mergedAll,
        spots: nextSpots,
        unmappedCourses: nextUnmapped,
        foundationsCatalog: nextFoundationsCatalog,
        bySlug,
        courseIndex: computed.courseIndex ?? prev.courseIndex,
        courseLabels: computed.courseLabels ?? prev.courseLabels,
        recentEvents: computed.recentEvents,
        kpiStats: computed.kpiStats,
        hasDirectoryHydrated: true,
        detailErrors: {},
        lastUpdated: computed.generatedAt || Date.now(),
        isLoading: false,
        isSyncing: false,
        hasError: false,
        errorMessage: null,
      };
    });
  },
  hydrateAthleteDetail: (incoming) => {
    set((prev) => {
      const normalized = normalizeLegacyAthlete(incoming);
      const prevExisting = prev.bySlug[normalized.slug];
      const prevHasFresherLiveRuns = Boolean(
        prevExisting &&
          prevExisting.totalRuns > normalized.totalRuns &&
          prevExisting.runs.length >= prevExisting.totalRuns,
      );
      const baseAthlete: Athlete = prevHasFresherLiveRuns
        ? {
            ...prevExisting!,
            foundations:
              normalized.foundations?.assignments && normalized.foundations.assignments.length > 0
                ? normalized.foundations
                : prevExisting!.foundations,
          }
        : {
            ...normalized,
            setterCourses: Array.isArray(normalized.setterCourses) ? normalized.setterCourses : [],
          };
      const enriched: Athlete = {
        ...baseAthlete,
        detailsLoaded: isAthleteDetailsHydrated({
          detailsLoaded: true,
          totalRuns: baseAthlete.totalRuns,
          runs: baseAthlete.runs,
          foundations: baseAthlete.foundations,
        }),
      };
      const bySlug = { ...prev.bySlug, [enriched.slug]: enriched };

      const nextLoading = { ...prev.detailLoadingSlugs };
      delete nextLoading[enriched.slug];
      const nextErrors = { ...prev.detailErrors };
      delete nextErrors[enriched.slug];

      // Fast path: keep players/setters/coaches/allAthletes array references untouched when scalar
      // ranking fields match the directory summary so virtualized tables never re-memoize.
      const scalarsUnchanged =
        Boolean(prevExisting) &&
        prevExisting.totalRuns === enriched.totalRuns &&
        prevExisting.speedRuns === enriched.speedRuns &&
        prevExisting.skillRuns === enriched.skillRuns &&
        prevExisting.freeRuns === enriched.freeRuns &&
        (prevExisting.coaching?.total || 0) === (enriched.coaching?.total || 0) &&
        (prevExisting.setterStats?.totalSets || 0) === (enriched.setterStats?.totalSets || 0) &&
        (prevExisting.foundations?.completedCount || 0) ===
          (enriched.foundations?.completedCount || 0) &&
        Boolean(prevExisting.foundations?.earned) === Boolean(enriched.foundations?.earned);

      let nextCatalog = prev.foundationsCatalog;
      if (
        nextCatalog.length === 0 &&
        enriched.foundations?.assignments &&
        enriched.foundations.assignments.length > 0
      ) {
        nextCatalog = enriched.foundations.assignments.map((a) => ({
          number: a.number,
          title: cleanFoundationsAssignmentTitle(a.title, a.number),
          completedCount: a.completed ? 1 : 0,
          proofCount: a.videoUrl ? 1 : 0,
          ...(a.completed && a.videoUrl
            ? {
                sampleVideoUrl: a.videoUrl,
                sampleAthleteSlug: enriched.slug,
                sampleAthleteName: enriched.name,
                sampleAthleteFlag: enriched.flag,
              }
            : {}),
        }));
      }

      if (scalarsUnchanged) {
        return {
          bySlug,
          foundationsCatalog: nextCatalog,
          detailLoadingSlugs: nextLoading,
          detailErrors: nextErrors,
        };
      }

      const nextAll = prevExisting
        ? prev.allAthletes.map((a) => (a.slug === enriched.slug ? enriched : a))
        : [...prev.allAthletes, enriched];
      const { players, setters, coaches } = derivePlayerAndCoachLists(nextAll);

      return {
        players,
        setters,
        coaches,
        bySlug,
        foundationsCatalog: nextCatalog,
        allAthletes: nextAll,
        detailLoadingSlugs: nextLoading,
        detailErrors: nextErrors,
      };
    });
  },
  setDetailLoading: (slug, loading) =>
    set((prev) => {
      const next = { ...prev.detailLoadingSlugs };
      const nextErrors = loading ? { ...prev.detailErrors } : prev.detailErrors;
      if (loading) {
        next[slug] = true;
        delete nextErrors[slug];
      } else {
        delete next[slug];
      }
      return { detailLoadingSlugs: next, detailErrors: nextErrors };
    }),
  setDetailError: (slug, error) =>
    set((prev) => {
      const next = { ...prev.detailErrors };
      if (error) {
        next[slug] = error;
      } else {
        delete next[slug];
      }
      return { detailErrors: next };
    }),
  clearDetailError: (slug) =>
    set((prev) => {
      if (!prev.detailErrors[slug]) return prev;
      const next = { ...prev.detailErrors };
      delete next[slug];
      return { detailErrors: next };
    }),
  setFetchStatus: (status) => set((state) => ({ ...state, ...status })),
  triggerRefresh: () => set((state) => ({ refreshTrigger: state.refreshTrigger + 1 })),
}));
