import { create } from "zustand";
import { CONFIG } from "../lib/apw-utils";
import type { ThemeMode } from "../theme-context";

interface AppStoreState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  playingVideoUrl: string | null;
  playingVideoTitle: string | null;
  openVideo: (url: string, title?: string) => void;
  closeVideo: () => void;
  isSubmitModalOpen: boolean;
  setIsSubmitModalOpen: (open: boolean) => void;
  isOnboardingOpen: boolean;
  setIsOnboardingOpen: (open: boolean) => void;
  isCompareOpen: boolean;
  setIsCompareOpen: (open: boolean) => void;
  compareOpponentSlug: string | null;
  setCompareOpponentSlug: (slug: string | null) => void;
}

const getInitialTheme = (): ThemeMode => {
  try {
    const saved = localStorage.getItem(CONFIG.THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return "dark";
};

export const useAppStore = create<AppStoreState>((set) => ({
  theme: getInitialTheme(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(CONFIG.THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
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
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", next === "dark");
      }
      return { theme: next };
    }),
  playingVideoUrl: null,
  playingVideoTitle: null,
  openVideo: (url, title) =>
    set({ playingVideoUrl: url, playingVideoTitle: title || "Video Proof" }),
  closeVideo: () => set({ playingVideoUrl: null, playingVideoTitle: null }),
  isSubmitModalOpen: false,
  setIsSubmitModalOpen: (isSubmitModalOpen) => set({ isSubmitModalOpen }),
  isOnboardingOpen: false,
  setIsOnboardingOpen: (isOnboardingOpen) => set({ isOnboardingOpen }),
  isCompareOpen: false,
  setIsCompareOpen: (isCompareOpen) => set({ isCompareOpen }),
  compareOpponentSlug: null,
  setCompareOpponentSlug: (compareOpponentSlug) => set({ compareOpponentSlug }),
}));
