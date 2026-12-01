import { create } from "zustand";
import { CONFIG, type AuditPostTemplateInput } from "../lib/apw-utils";
import type { ProfileSection, ThemeMode } from "../types";

const PINNED_ATHLETE_KEY = "apw_pinned_athlete_v1";
const RECENT_SEARCHES_KEY = "apw_recent_searches_v1";
const LAST_RANKINGS_MODE_KEY = "apw_last_rankings_mode_v1";
const MAX_RECENT_SEARCHES = 6;

export function syncThemeDom(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = theme === "dark" ? "#030303" : "#fafafa";
  }
}

interface AppStoreState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  playingVideoUrl: string | null;
  playingVideoTitle: string | null;
  openVideo: (url: string, title?: string) => void;
  closeVideo: () => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  isSubmitModalOpen: boolean;
  submitPrefill: Partial<AuditPostTemplateInput> | null;
  setIsSubmitModalOpen: (open: boolean) => void;
  openSubmitModal: (prefill?: Partial<AuditPostTemplateInput> | null) => void;
  isOnboardingOpen: boolean;
  setIsOnboardingOpen: (open: boolean) => void;
  isCompareOpen: boolean;
  setIsCompareOpen: (open: boolean) => void;
  compareOpponentSlug: string | null;
  setCompareOpponentSlug: (slug: string | null) => void;
  pinnedAthleteSlug: string | null;
  setPinnedAthleteSlug: (slug: string | null) => void;
  recentSearchSlugs: string[];
  addRecentSearchSlug: (slug: string) => void;
  clearRecentSearches: () => void;
  lastRankingsMode: ProfileSection;
  setLastRankingsMode: (mode: ProfileSection) => void;
  isMapInspectorOpen: boolean;
  setIsMapInspectorOpen: (open: boolean) => void;
}

const getInitialTheme = (): ThemeMode => {
  try {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("theme");
      if (param === "light" || param === "dark") {
        localStorage.setItem(CONFIG.THEME_KEY, param);
        return param;
      }
    }
    const saved = localStorage.getItem(CONFIG.THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return "dark";
};

const getInitialPinnedSlug = (): string | null => {
  try {
    const saved = localStorage.getItem(PINNED_ATHLETE_KEY);
    return saved && /^[a-z0-9-]+$/i.test(saved) ? saved : null;
  } catch {
    return null;
  }
};

const getInitialRecentSearches = (): string[] => {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
};

const getInitialLastRankingsMode = (): ProfileSection => {
  try {
    const saved = localStorage.getItem(LAST_RANKINGS_MODE_KEY);
    if (saved === "players" || saved === "setters" || saved === "coaches") return saved;
  } catch {
    // ignore storage errors
  }
  return "players";
};

const initialTheme = getInitialTheme();
syncThemeDom(initialTheme);

export const useAppStore = create<AppStoreState>((set) => ({
  theme: initialTheme,
  setTheme: (theme) => {
    try {
      localStorage.setItem(CONFIG.THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
    syncThemeDom(theme);
    set({ theme });
  },
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(CONFIG.THEME_KEY, next);
      } catch {
        // ignore storage errors
      }
      syncThemeDom(next);
      return { theme: next };
    }),
  playingVideoUrl: null,
  playingVideoTitle: null,
  openVideo: (url, title) =>
    set({ playingVideoUrl: url, playingVideoTitle: title || "Video Proof" }),
  closeVideo: () => set({ playingVideoUrl: null, playingVideoTitle: null }),
  isSearchOpen: false,
  setIsSearchOpen: (isSearchOpen) => set({ isSearchOpen }),
  isSubmitModalOpen: false,
  submitPrefill: null,
  setIsSubmitModalOpen: (isSubmitModalOpen) =>
    set((state) => ({
      isSubmitModalOpen,
      submitPrefill: isSubmitModalOpen ? state.submitPrefill : null,
    })),
  openSubmitModal: (prefill = null) =>
    set({
      isSubmitModalOpen: true,
      submitPrefill: prefill,
    }),
  isOnboardingOpen: false,
  setIsOnboardingOpen: (isOnboardingOpen) => set({ isOnboardingOpen }),
  isCompareOpen: false,
  setIsCompareOpen: (isCompareOpen) => set({ isCompareOpen }),
  compareOpponentSlug: null,
  setCompareOpponentSlug: (compareOpponentSlug) => set({ compareOpponentSlug }),
  pinnedAthleteSlug: getInitialPinnedSlug(),
  setPinnedAthleteSlug: (slug) => {
    try {
      if (slug) {
        localStorage.setItem(PINNED_ATHLETE_KEY, slug);
      } else {
        localStorage.removeItem(PINNED_ATHLETE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    set({ pinnedAthleteSlug: slug });
  },
  recentSearchSlugs: getInitialRecentSearches(),
  addRecentSearchSlug: (slug) =>
    set((state) => {
      const next = [slug, ...state.recentSearchSlugs.filter((s) => s !== slug)].slice(
        0,
        MAX_RECENT_SEARCHES,
      );
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return { recentSearchSlugs: next };
    }),
  clearRecentSearches: () => {
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore storage errors
    }
    set({ recentSearchSlugs: [] });
  },
  lastRankingsMode: getInitialLastRankingsMode(),
  setLastRankingsMode: (mode) => {
    try {
      localStorage.setItem(LAST_RANKINGS_MODE_KEY, mode);
    } catch {
      // ignore storage errors
    }
    set({ lastRankingsMode: mode });
  },
  isMapInspectorOpen: false,
  setIsMapInspectorOpen: (isMapInspectorOpen) => set({ isMapInspectorOpen }),
}));

// Keep dark/light mode synchronized across multiple open APW tabs
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== CONFIG.THEME_KEY) return;
    if (event.newValue === "dark" || event.newValue === "light") {
      syncThemeDom(event.newValue);
      useAppStore.setState({ theme: event.newValue });
    }
  });
}
