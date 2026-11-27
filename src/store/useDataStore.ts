import { create } from "zustand";
import { derivePlayerAndCoachLists, hydrateSnapshot } from "../lib/apw-utils";
import type {
  Athlete,
  ComputedAPWState,
  KpiStats,
  SerializedAPWSnapshot,
  TickerEvent,
} from "../types";

export interface APWDataStoreState {
  players: Athlete[];
  coaches: Athlete[];
  allAthletes: Athlete[];
  bySlug: Record<string, Athlete>;
  courseIndex: string[];
  courseLabels: string[];
  detailLoadingSlugs: Record<string, boolean>;
  detailErrors: Record<string, string>;
  recentEvents: TickerEvent[];
  kpiStats: KpiStats | null;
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
  coaches: [],
  allAthletes: [],
  bySlug: {},
  courseIndex: [],
  courseLabels: [],
  detailLoadingSlugs: {},
  detailErrors: {},
  recentEvents: [],
  kpiStats: null,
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
          existing.latestActivityDate === incoming.latestActivityDate &&
          (existing.foundations?.completedCount || 0) === (incoming.foundations?.completedCount || 0) &&
          (existing.coaching?.total || 0) === (incoming.coaching?.total || 0)
        ) {
          return {
            ...incoming,
            runs: existing.runs,
            audits: existing.audits,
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

      const { players, coaches } = derivePlayerAndCoachLists(mergedAll);

      return {
        players,
        coaches,
        allAthletes: mergedAll,
        bySlug,
        courseIndex: computed.courseIndex ?? prev.courseIndex,
        courseLabels: computed.courseLabels ?? prev.courseLabels,
        recentEvents: computed.recentEvents,
        kpiStats: computed.kpiStats,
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
        detailsLoaded: true,
      };
      const existsInDirectory = Boolean(prev.bySlug[enriched.slug]);
      const bySlug = { ...prev.bySlug, [enriched.slug]: enriched };

      const nextLoading = { ...prev.detailLoadingSlugs };
      delete nextLoading[enriched.slug];
      const nextErrors = { ...prev.detailErrors };
      delete nextErrors[enriched.slug];

      // Keep players/coaches/allAthletes array references stable when hydrating detail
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
  setFetchStatus: (status) => set((state) => ({ ...state, ...status })),
  triggerRefresh: () => set((state) => ({ refreshTrigger: state.refreshTrigger + 1 })),
}));
