import { create } from "zustand";

export const SESSION_QUEUE_STORAGE_KEY = "apw_session_queue_v1";
export const MAX_SESSION_QUEUE_SPOTS = 25;

function readInitialSpotIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SESSION_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      unique.push(trimmed);
      if (unique.length >= MAX_SESSION_QUEUE_SPOTS) break;
    }
    return unique;
  } catch {
    return [];
  }
}

function persistSpotIds(spotIds: string[]): void {
  if (typeof window === "undefined") return;
  try {
    if (spotIds.length === 0) {
      window.localStorage.removeItem(SESSION_QUEUE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_QUEUE_STORAGE_KEY, JSON.stringify(spotIds));
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export interface SessionQueueState {
  spotIds: string[];
  isOpen: boolean;
  lastCapRejectedAt: number;
  setIsOpen: (open: boolean) => void;
  dismissCapWarning: () => void;
  toggleSpot: (spotId: string) => boolean;
  addSpot: (spotId: string) => void;
  removeSpot: (spotId: string) => void;
  moveSpot: (spotId: string, direction: -1 | 1) => void;
  setSpotIds: (spotIds: string[]) => void;
  clearQueue: () => void;
}

export const useSessionQueueStore = create<SessionQueueState>((set, get) => ({
  spotIds: readInitialSpotIds(),
  isOpen: false,
  lastCapRejectedAt: 0,
  setIsOpen: (open) => set({ isOpen: open }),
  dismissCapWarning: () => set({ lastCapRejectedAt: 0 }),
  toggleSpot: (spotId) => {
    const id = (spotId || "").trim();
    if (!id) return false;
    const current = get().spotIds;
    if (current.includes(id)) {
      const next = current.filter((item) => item !== id);
      persistSpotIds(next);
      set({
        spotIds: next,
        lastCapRejectedAt: 0,
        ...(next.length === 0 ? { isOpen: false } : {}),
      });
      return false;
    }
    if (current.length >= MAX_SESSION_QUEUE_SPOTS) {
      set({ lastCapRejectedAt: Date.now() });
      return false;
    }
    const next = [...current, id];
    persistSpotIds(next);
    set({ spotIds: next });
    return true;
  },
  addSpot: (spotId) => {
    const id = (spotId || "").trim();
    if (!id) return;
    const current = get().spotIds;
    if (current.includes(id)) return;
    if (current.length >= MAX_SESSION_QUEUE_SPOTS) {
      set({ lastCapRejectedAt: Date.now() });
      return;
    }
    const next = [...current, id];
    persistSpotIds(next);
    set({ spotIds: next });
  },
  removeSpot: (spotId) => {
    const current = get().spotIds;
    const next = current.filter((item) => item !== spotId);
    if (next.length === current.length) return;
    persistSpotIds(next);
    set({
      spotIds: next,
      lastCapRejectedAt: 0,
      ...(next.length === 0 ? { isOpen: false } : {}),
    });
  },
  moveSpot: (spotId, direction) => {
    const current = get().spotIds;
    const idx = current.indexOf(spotId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    persistSpotIds(next);
    set({ spotIds: next });
  },
  setSpotIds: (incoming) => {
    const seen = new Set<string>();
    const next: string[] = [];
    for (const raw of incoming) {
      const id = (raw || "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      next.push(id);
      if (next.length >= MAX_SESSION_QUEUE_SPOTS) break;
    }
    persistSpotIds(next);
    set({
      spotIds: next,
      ...(next.length < MAX_SESSION_QUEUE_SPOTS ? { lastCapRejectedAt: 0 } : {}),
      ...(next.length === 0 ? { isOpen: false } : {}),
    });
  },
  clearQueue: () => {
    persistSpotIds([]);
    set({ spotIds: [], isOpen: false, lastCapRejectedAt: 0 });
  },
}));
