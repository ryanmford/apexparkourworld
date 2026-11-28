import { create } from "zustand";
import { derivePlayerAndCoachLists, hydrateSnapshot } from "../lib/apw-utils";
import type {
  Athlete,
  ComputedAPWState,
  KpiStats,
  SerializedAPWSnapshot,
  SpotRecord,
  TickerEvent,
} from "../types";

export interface APWDataStoreState {
  players: Athlete[];
  setters: Athlete[];
  coaches: Athlete[];
  allAthletes: Athlete[];
  spots: SpotRecord[];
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

export const useDataStore = create<APWDataStoreState>((set) => ({
  players: [],
  setters: [],
  coaches: [],
  allAthletes: [],
  spots: [],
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
      const mergedAll: Athlete[] = computed.allAthletes.map((incoming) => {
        if (incoming.detailsLoaded) return incoming;
        const existing = prev.bySlug[incoming.slug];
        if (
          existing &&
          existing.detailsLoaded &&
          existing.totalRuns === incoming.totalRuns &&
          existing.speedRuns === incoming.speedRuns &&
          existing.skillRuns === incoming.skillRuns &&
          existing.styleRuns === incoming.styleRuns &&
          (existing.videoProofCount || 0) === (incoming.videoProofCount || 0) &&
          existing.latestActivityDate === incoming.latestActivityDate &&
          (existing.foundations?.completedCount || 0) === (incoming.foundations?.completedCount || 0) &&
          (existing.foundations?.videoProofCount || 0) === (incoming.foundations?.videoProofCount || 0) &&
          (existing.coaching?.total || 0) === (incoming.coaching?.total || 0) &&
          (existing.setterStats?.totalSets || 0) === (incoming.setterStats?.totalSets || 0) &&
          (existing.setterStats?.leadSets || 0) === (incoming.setterStats?.leadSets || 0) &&
          (existing.setterStats?.speedSets || 0) === (incoming.setterStats?.speedSets || 0) &&
          (existing.setterStats?.skillSets || 0) === (incoming.setterStats?.skillSets || 0) &&
          (existing.setterStats?.uniqueCities || 0) === (incoming.setterStats?.uniqueCities || 0) &&
          (existing.setterStats?.uniqueCountries || 0) === (incoming.setterStats?.uniqueCountries || 0) &&
          existing.setterStats?.latestSetDate === incoming.setterStats?.latestSetDate &&
          prev.spots.length === computed.spots.length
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

      return {
        players,
        setters,
        coaches,
        allAthletes: mergedAll,
        spots: computed.spots.length > 0 ? computed.spots : prev.spots,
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
      const enriched: Athlete = {
        ...incoming,
        runs: Array.isArray(incoming.runs) ? incoming.runs : [],
        audits: Array.isArray(incoming.audits) ? incoming.audits : [],
        setterCourses: Array.isArray(incoming.setterCourses) ? incoming.setterCourses : [],
        detailsLoaded: true,
      };
      const existsInDirectory = Boolean(prev.bySlug[enriched.slug]);
      const bySlug = { ...prev.bySlug, [enriched.slug]: enriched };

      const nextLoading = { ...prev.detailLoadingSlugs };
      delete nextLoading[enriched.slug];
      const nextErrors = { ...prev.detailErrors };
      delete nextErrors[enriched.slug];

      // Keep players/setters/coaches/allAthletes array references stable when hydrating detail
      // for an athlete already in the directory so virtualized tables never re-memoize.
      if (existsInDirectory) {
        return {
          bySlug,
          detailLoadingSlugs: nextLoading,
          detailErrors: nextErrors,
        };
      }

      return {
        bySlug,
        allAthletes: [...prev.allAthletes, enriched],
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
