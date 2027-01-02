import { create } from "zustand";
import type { UserLocationState } from "../components/views/map/map-utils";
import { CONFIG } from "../lib/config";
import { isSafeHttpUrl } from "../lib/text-normalize";
import type { AuditPostTemplateInput } from "../lib/apw-utils";
import type { ProfileSection, ThemeMode } from "../types";

const PINNED_ATHLETE_KEY = "apw_pinned_athlete_v1";
const PIN_PROMPT_DISMISSED_KEY = "apw_pin_prompt_dismissed_v1";
const RECENT_SEARCHES_KEY = "apw_recent_searches_v1";
const LAST_RANKINGS_MODE_KEY = "apw_last_rankings_mode_v1";
const MAP_VIEWPORT_KEY = "apw_map_viewport_v1";
const MAX_RECENT_SEARCHES = 6;

export type RecentSearchItem =
  | { kind: "athlete"; slug: string }
  | { kind: "spot"; slug: string };

export interface MapViewportState {
  center: [number, number];
  zoom: number;
}

export interface VideoPlaylistItem {
  url: string;
  title: string;
  subtitle?: string;
  badge?: string;
}

export interface OpenVideoOptions {
  playlist?: VideoPlaylistItem[];
  initialIndex?: number;
}

let themeCutoverRaf = 0;
let themeCutoverTimer: ReturnType<typeof setTimeout> | null = null;
let latchedForceDarkThemeColor = false;
let latchedForceDarkChrome = false;

export function syncThemeDom(
  theme: ThemeMode,
  options?: {
    forceDarkThemeColor?: boolean;
    forceDarkChrome?: boolean;
    atomicCutover?: boolean;
  },
) {
  if (typeof options?.forceDarkThemeColor === "boolean") {
    latchedForceDarkThemeColor = options.forceDarkThemeColor;
    if (!options.forceDarkThemeColor && options.forceDarkChrome !== true) {
      latchedForceDarkChrome = false;
    }
  }
  if (typeof options?.forceDarkChrome === "boolean") {
    latchedForceDarkChrome = options.forceDarkChrome;
  }
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const isDark = theme === "dark";
  const wasDark = root.classList.contains("dark");
  const shouldCutover = options?.atomicCutover !== false && wasDark !== isDark;

  if (shouldCutover) {
    root.dataset.themeSwitching = "true";
  }

  const forceDarkChrome = options?.forceDarkChrome ?? latchedForceDarkChrome;
  const forceDark =
    (options?.forceDarkThemeColor ?? latchedForceDarkThemeColor) || forceDarkChrome;

  root.classList.toggle("dark", isDark);
  if (forceDarkChrome) {
    document.documentElement.style.colorScheme = "dark";
  } else {
    document.documentElement.style.colorScheme = theme;
  }
  root.style.backgroundColor = forceDarkChrome || isDark ? "#030303" : "#fafafa";
  root.style.color = isDark ? "#f4f4f5" : "#18181b";
  if (document.body) {
    document.body.style.backgroundColor = forceDarkChrome || isDark ? "#030303" : "";
  }

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = forceDark || isDark ? "#030303" : "#fafafa";
  }

  if (shouldCutover && typeof window !== "undefined") {
    if (themeCutoverRaf && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(themeCutoverRaf);
    }
    if (themeCutoverTimer !== null) {
      clearTimeout(themeCutoverTimer);
      themeCutoverTimer = null;
    }
    const clearCutover = () => {
      delete root.dataset.themeSwitching;
      themeCutoverRaf = 0;
      themeCutoverTimer = null;
    };
    if (typeof window.requestAnimationFrame === "function") {
      themeCutoverRaf = window.requestAnimationFrame(() => {
        themeCutoverRaf = window.requestAnimationFrame(clearCutover);
      });
    } else {
      themeCutoverTimer = setTimeout(clearCutover, 32);
    }
  }
}

export function resolveInitialThemeMode(options: {
  urlSearch?: string;
  datasetTheme?: string | null;
  storedTheme?: string | null;
  prefersLight?: boolean | null;
  domHasDarkClass?: boolean | null;
}): ThemeMode {
  if (options.urlSearch) {
    try {
      const param = new URLSearchParams(options.urlSearch).get("theme");
      if (param === "light" || param === "dark") return param;
    } catch {
      // ignore URL parse errors
    }
  }
  if (options.datasetTheme === "light" || options.datasetTheme === "dark") {
    return options.datasetTheme;
  }
  if (options.storedTheme === "light" || options.storedTheme === "dark") {
    return options.storedTheme;
  }
  if (typeof options.prefersLight === "boolean") {
    return options.prefersLight ? "light" : "dark";
  }
  if (typeof options.domHasDarkClass === "boolean") {
    return options.domHasDarkClass ? "dark" : "light";
  }
  return "dark";
}

interface AppStoreState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  playingVideoUrl: string | null;
  playingVideoTitle: string | null;
  playingVideoPlaylist: VideoPlaylistItem[];
  playingVideoIndex: number;
  openVideo: (url: string, title?: string, options?: OpenVideoOptions) => void;
  selectVideoIndex: (index: number) => void;
  closeVideo: () => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  isSubmitModalOpen: boolean;
  submitPrefill: Partial<AuditPostTemplateInput> | null;
  setIsSubmitModalOpen: (open: boolean) => void;
  openSubmitModal: (prefill?: Partial<AuditPostTemplateInput> | null) => void;
  isOnboardingOpen: boolean;
  setIsOnboardingOpen: (open: boolean) => void;
  isFoundationsModalOpen: boolean;
  setIsFoundationsModalOpen: (open: boolean) => void;
  isCompareOpen: boolean;
  setIsCompareOpen: (open: boolean) => void;
  compareOpponentSlug: string | null;
  setCompareOpponentSlug: (slug: string | null) => void;
  pinnedAthleteSlug: string | null;
  setPinnedAthleteSlug: (slug: string | null) => void;
  pinPromptDismissed: boolean;
  dismissPinPrompt: () => void;
  restorePinPrompt: () => void;
  recentSearches: RecentSearchItem[];
  recentSearchSlugs: string[];
  addRecentSearch: (item: RecentSearchItem) => void;
  addRecentSearchSlug: (slug: string) => void;
  clearRecentSearches: () => void;
  lastRankingsMode: ProfileSection | "hof";
  setLastRankingsMode: (mode: ProfileSection | "hof") => void;
  isMapInspectorOpen: boolean;
  setIsMapInspectorOpen: (open: boolean) => void;
  mapViewport: MapViewportState | null;
  setMapViewport: (viewport: MapViewportState | null) => void;
  mapResetTrigger: number;
  triggerMapReset: () => void;
  userLocation: UserLocationState | null;
  setUserLocation: (
    next:
      | UserLocationState
      | null
      | ((prev: UserLocationState | null) => UserLocationState | null),
  ) => void;
}

const getInitialTheme = (): ThemeMode => {
  let urlSearch: string | undefined;
  let storedTheme: string | null = null;
  let prefersLight: boolean | null = null;

  if (typeof window !== "undefined") {
    urlSearch = window.location.search;
    try {
      const param = new URLSearchParams(urlSearch).get("theme");
      if (param === "light" || param === "dark") {
        try {
          localStorage.setItem(CONFIG.THEME_KEY, param);
        } catch {
          // ignore storage errors
        }
        return param;
      }
    } catch {
      // ignore URL parse errors
    }
    try {
      storedTheme = localStorage.getItem(CONFIG.THEME_KEY);
    } catch {
      // ignore storage errors
    }
    try {
      if (typeof window.matchMedia === "function") {
        prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
      }
    } catch {
      // ignore matchMedia errors
    }
  }

  const datasetTheme =
    typeof document !== "undefined" ? document.documentElement.dataset.apwTheme : null;
  const domHasDarkClass =
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : null;

  return resolveInitialThemeMode({
    urlSearch,
    datasetTheme,
    storedTheme,
    prefersLight,
    domHasDarkClass,
  });
};

const getInitialPinnedSlug = (): string | null => {
  try {
    const saved = localStorage.getItem(PINNED_ATHLETE_KEY);
    return saved && /^[a-z0-9-]+$/i.test(saved) ? saved : null;
  } catch {
    return null;
  }
};

const getInitialPinPromptDismissed = (): boolean => {
  try {
    return localStorage.getItem(PIN_PROMPT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
};

const getInitialRecentSearches = (): RecentSearchItem[] => {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: RecentSearchItem[] = [];
    const seen = new Set<string>();
    for (const entry of parsed) {
      let item: RecentSearchItem | null = null;
      if (typeof entry === "string" && entry.length > 0) {
        item = { kind: "athlete", slug: entry };
      } else if (
        entry &&
        typeof entry === "object" &&
        (entry.kind === "athlete" || entry.kind === "spot") &&
        typeof entry.slug === "string" &&
        entry.slug.length > 0
      ) {
        item = { kind: entry.kind, slug: entry.slug };
      }
      if (!item) continue;
      const key = `${item.kind}:${item.slug}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
      if (items.length >= MAX_RECENT_SEARCHES) break;
    }
    return items;
  } catch {
    return [];
  }
};

const getInitialLastRankingsMode = (): ProfileSection | "hof" => {
  try {
    const saved = localStorage.getItem(LAST_RANKINGS_MODE_KEY);
    if (saved === "players" || saved === "setters" || saved === "coaches" || saved === "hof") {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "players";
};

const getInitialMapViewport = (): MapViewportState | null => {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(MAP_VIEWPORT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.center) &&
      parsed.center.length === 2 &&
      typeof parsed.center[0] === "number" &&
      typeof parsed.center[1] === "number" &&
      Number.isFinite(parsed.center[0]) &&
      Number.isFinite(parsed.center[1]) &&
      typeof parsed.zoom === "number" &&
      Number.isFinite(parsed.zoom)
    ) {
      return {
        center: [parsed.center[0], parsed.center[1]],
        zoom: parsed.zoom,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
};

const initialTheme = getInitialTheme();
syncThemeDom(initialTheme);
const initialRecentSearches = getInitialRecentSearches();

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
  playingVideoPlaylist: [],
  playingVideoIndex: 0,
  openVideo: (url, title, options) => {
    const trimmedTarget = (url || "").trim();
    const rawHintIndex =
      typeof options?.initialIndex === "number" && Number.isFinite(options.initialIndex)
        ? Math.floor(options.initialIndex)
        : -1;
    const hintedRawUrl =
      rawHintIndex >= 0 && options?.playlist && rawHintIndex < options.playlist.length
        ? (options.playlist[rawHintIndex]?.url || "").trim()
        : "";
    const targetHintUrl = isSafeHttpUrl(hintedRawUrl)
      ? hintedRawUrl
      : isSafeHttpUrl(trimmedTarget)
        ? trimmedTarget
        : "";

    const seenUrls = new Set<string>();
    const validPlaylist: VideoPlaylistItem[] = [];
    if (options?.playlist) {
      for (const item of options.playlist) {
        const itemUrl = (item?.url || "").trim();
        if (!itemUrl || !isSafeHttpUrl(itemUrl) || seenUrls.has(itemUrl)) continue;
        seenUrls.add(itemUrl);
        validPlaylist.push({ ...item, url: itemUrl });
      }
    }

    if (validPlaylist.length > 0) {
      let idx = targetHintUrl
        ? validPlaylist.findIndex((item) => item.url === targetHintUrl)
        : -1;
      if (idx < 0 && isSafeHttpUrl(trimmedTarget)) {
        idx = validPlaylist.findIndex((item) => item.url === trimmedTarget);
      }
      if (idx < 0 && rawHintIndex >= 0) {
        idx = Math.max(0, Math.min(validPlaylist.length - 1, rawHintIndex));
      }
      if (idx < 0) idx = 0;
      const active = validPlaylist[idx];
      const multiClipPlaylist = validPlaylist.length > 1 ? validPlaylist : [];
      set({
        playingVideoUrl: active.url,
        playingVideoTitle: active.title || title || "Video Proof",
        playingVideoPlaylist: multiClipPlaylist,
        playingVideoIndex: multiClipPlaylist.length > 1 ? idx : 0,
      });
      return;
    }

    if (!trimmedTarget || !isSafeHttpUrl(trimmedTarget)) return;
    set({
      playingVideoUrl: trimmedTarget,
      playingVideoTitle: title || "Video Proof",
      playingVideoPlaylist: [],
      playingVideoIndex: 0,
    });
  },
  selectVideoIndex: (index) =>
    set((state) => {
      if (state.playingVideoPlaylist.length === 0) return state;
      const clamped = Math.max(
        0,
        Math.min(state.playingVideoPlaylist.length - 1, Math.floor(index)),
      );
      const next = state.playingVideoPlaylist[clamped];
      if (!next) return state;
      return {
        playingVideoIndex: clamped,
        playingVideoUrl: next.url,
        playingVideoTitle: next.title || "Video Proof",
      };
    }),
  closeVideo: () =>
    set({
      playingVideoUrl: null,
      playingVideoTitle: null,
      playingVideoPlaylist: [],
      playingVideoIndex: 0,
    }),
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
  isFoundationsModalOpen: false,
  setIsFoundationsModalOpen: (isFoundationsModalOpen) => set({ isFoundationsModalOpen }),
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
  pinPromptDismissed: getInitialPinPromptDismissed(),
  dismissPinPrompt: () => {
    try {
      localStorage.setItem(PIN_PROMPT_DISMISSED_KEY, "1");
    } catch {
      // ignore storage errors
    }
    set({ pinPromptDismissed: true });
  },
  restorePinPrompt: () => {
    try {
      localStorage.removeItem(PIN_PROMPT_DISMISSED_KEY);
    } catch {
      // ignore storage errors
    }
    set({ pinPromptDismissed: false });
  },
  recentSearches: initialRecentSearches,
  recentSearchSlugs: initialRecentSearches
    .filter((i) => i.kind === "athlete")
    .map((i) => i.slug),
  addRecentSearch: (item) =>
    set((state) => {
      const next = [
        item,
        ...state.recentSearches.filter((r) => !(r.kind === item.kind && r.slug === item.slug)),
      ].slice(0, MAX_RECENT_SEARCHES);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return {
        recentSearches: next,
        recentSearchSlugs: next.filter((i) => i.kind === "athlete").map((i) => i.slug),
      };
    }),
  addRecentSearchSlug: (slug) =>
    set((state) => {
      const item: RecentSearchItem = { kind: "athlete", slug };
      const next = [
        item,
        ...state.recentSearches.filter((r) => !(r.kind === "athlete" && r.slug === slug)),
      ].slice(0, MAX_RECENT_SEARCHES);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return {
        recentSearches: next,
        recentSearchSlugs: next.filter((i) => i.kind === "athlete").map((i) => i.slug),
      };
    }),
  clearRecentSearches: () => {
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore storage errors
    }
    set({ recentSearches: [], recentSearchSlugs: [] });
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
  mapViewport: getInitialMapViewport(),
  setMapViewport: (mapViewport) => {
    try {
      if (typeof sessionStorage !== "undefined") {
        if (mapViewport) {
          sessionStorage.setItem(MAP_VIEWPORT_KEY, JSON.stringify(mapViewport));
        } else {
          sessionStorage.removeItem(MAP_VIEWPORT_KEY);
        }
      }
    } catch {
      // ignore storage errors
    }
    set({ mapViewport });
  },
  mapResetTrigger: 0,
  triggerMapReset: () => set((state) => ({ mapResetTrigger: state.mapResetTrigger + 1 })),
  userLocation: null,
  setUserLocation: (next) =>
    set((state) => ({
      userLocation: typeof next === "function" ? next(state.userLocation) : next,
    })),
}));

// Keep user preferences and pinned state synchronized across open APW tabs and live OS color-scheme changes
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === CONFIG.THEME_KEY) {
      if (event.newValue === "dark" || event.newValue === "light") {
        syncThemeDom(event.newValue);
        useAppStore.setState({ theme: event.newValue });
      }
      return;
    }
    if (event.key === PINNED_ATHLETE_KEY) {
      useAppStore.setState({ pinnedAthleteSlug: getInitialPinnedSlug() });
      return;
    }
    if (event.key === PIN_PROMPT_DISMISSED_KEY) {
      useAppStore.setState({ pinPromptDismissed: getInitialPinPromptDismissed() });
      return;
    }
    if (event.key === RECENT_SEARCHES_KEY) {
      const next = getInitialRecentSearches();
      useAppStore.setState({
        recentSearches: next,
        recentSearchSlugs: next.filter((i) => i.kind === "athlete").map((i) => i.slug),
      });
      return;
    }
    if (event.key === LAST_RANKINGS_MODE_KEY) {
      useAppStore.setState({ lastRankingsMode: getInitialLastRankingsMode() });
    }
  });

  try {
    if (typeof window.matchMedia === "function") {
      const lightQuery = window.matchMedia("(prefers-color-scheme: light)");
      const handleSystemThemeChange = (e: MediaQueryListEvent) => {
        try {
          const explicit = localStorage.getItem(CONFIG.THEME_KEY);
          if (explicit === "dark" || explicit === "light") return;
        } catch {
          // ignore storage errors
        }
        const nextTheme: ThemeMode = e.matches ? "light" : "dark";
        syncThemeDom(nextTheme);
        useAppStore.setState({ theme: nextTheme });
      };
      if (typeof lightQuery.addEventListener === "function") {
        lightQuery.addEventListener("change", handleSystemThemeChange);
      }
    }
  } catch {
    // ignore matchMedia subscription errors
  }
}
