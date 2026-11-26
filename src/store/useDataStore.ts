import { create } from "zustand";
import type { Athlete, ComputedAPWState, KpiStats, TickerEvent } from "../types";

export interface APWDataStoreState {
  players: Athlete[];
  coaches: Athlete[];
  allAthletes: Athlete[];
  bySlug: Record<string, Athlete>;
  recentEvents: TickerEvent[];
  kpiStats: KpiStats | null;
  isLoading: boolean;
  isSyncing: boolean;
  hasError: boolean;
  errorMessage: string | null;
  lastUpdated: number | null;
  refreshTrigger: number;
  hydrateState: (state: ComputedAPWState) => void;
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
  recentEvents: [],
  kpiStats: null,
  isLoading: true,
  isSyncing: false,
  hasError: false,
  errorMessage: null,
  lastUpdated: null,
  refreshTrigger: 0,
  hydrateState: (computed) => {
    const bySlug: Record<string, Athlete> = {};
    for (const athlete of computed.allAthletes) {
      bySlug[athlete.slug] = athlete;
    }
    set({
      players: computed.players,
      coaches: computed.coaches,
      allAthletes: computed.allAthletes,
      bySlug,
      recentEvents: computed.recentEvents,
      kpiStats: computed.kpiStats,
      lastUpdated: computed.generatedAt || Date.now(),
      isLoading: false,
      isSyncing: false,
      hasError: false,
      errorMessage: null,
    });
  },
  setFetchStatus: (status) => set((state) => ({ ...state, ...status })),
  triggerRefresh: () => set((state) => ({ refreshTrigger: state.refreshTrigger + 1 })),
}));
