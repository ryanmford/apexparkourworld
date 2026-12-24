import { create } from "zustand";

export const SESSION_QUEUE_STORAGE_KEY = "apw_session_queue_v1";
export const SESSION_CIRCUIT_TITLE_STORAGE_KEY = "apw_session_circuit_title_v1";
export const SESSION_COMPLETED_STORAGE_KEY = "apw_session_completed_v1";
export const SESSION_FIELD_MODE_STORAGE_KEY = "apw_session_field_mode_v1";
export const MAX_SESSION_QUEUE_SPOTS = 25;
export const MAX_CIRCUIT_TITLE_LENGTH = 48;

function stripAsciiControls(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? " " : raw[i];
  }
  return out;
}

export function cleanCircuitTitle(raw?: string | null): string {
  if (!raw) return "";
  return stripAsciiControls(raw)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CIRCUIT_TITLE_LENGTH);
}

function sanitizeDraftCircuitTitle(raw?: string | null): string {
  if (!raw) return "";
  const withoutControls = stripAsciiControls(raw)
    .replace(/\s+/g, " ")
    .replace(/^\s+/, "");
  return withoutControls.slice(0, MAX_CIRCUIT_TITLE_LENGTH);
}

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

function readInitialCircuitTitle(): string {
  if (typeof window === "undefined") return "";
  try {
    return cleanCircuitTitle(window.localStorage.getItem(SESSION_CIRCUIT_TITLE_STORAGE_KEY));
  } catch {
    return "";
  }
}

function pruneCompletedIds(completedIds: ReadonlyArray<string>, validSpotIds: ReadonlyArray<string>): string[] {
  if (validSpotIds.length === 0 || completedIds.length === 0) return [];
  const validSet = new Set(validSpotIds);
  const seen = new Set<string>();
  const pruned: string[] = [];
  for (const raw of completedIds) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || !validSet.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    pruned.push(trimmed);
  }
  return pruned;
}

function readInitialCompletedSpotIds(validSpotIds: ReadonlyArray<string>): string[] {
  if (typeof window === "undefined" || validSpotIds.length === 0) return [];
  try {
    const raw = window.localStorage.getItem(SESSION_COMPLETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return pruneCompletedIds(parsed as string[], validSpotIds);
  } catch {
    return [];
  }
}

function readInitialFieldMode(validSpotIds: ReadonlyArray<string>): boolean {
  if (typeof window === "undefined" || validSpotIds.length === 0) return false;
  try {
    return window.localStorage.getItem(SESSION_FIELD_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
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

function persistCircuitTitle(title: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = cleanCircuitTitle(title);
    if (!cleaned) {
      window.localStorage.removeItem(SESSION_CIRCUIT_TITLE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_CIRCUIT_TITLE_STORAGE_KEY, cleaned);
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function persistCompletedSpotIds(completedIds: string[]): void {
  if (typeof window === "undefined") return;
  try {
    if (completedIds.length === 0) {
      window.localStorage.removeItem(SESSION_COMPLETED_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_COMPLETED_STORAGE_KEY, JSON.stringify(completedIds));
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function persistFieldMode(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (!enabled) {
      window.localStorage.removeItem(SESSION_FIELD_MODE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_FIELD_MODE_STORAGE_KEY, "1");
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export interface SessionQueueState {
  spotIds: string[];
  completedSpotIds: string[];
  circuitTitle: string;
  circuitOnly: boolean;
  fieldMode: boolean;
  activeFieldStopId: string | null;
  isOpen: boolean;
  lastCapRejectedAt: number;
  setIsOpen: (open: boolean) => void;
  setCircuitTitle: (title: string) => void;
  setCircuitOnly: (enabled: boolean) => void;
  setFieldMode: (enabled: boolean) => void;
  setActiveFieldStopId: (spotId: string | null) => void;
  toggleSpotCompleted: (spotId: string) => boolean;
  resetCompletedSpots: () => void;
  dismissCapWarning: () => void;
  toggleSpot: (spotId: string) => boolean;
  addSpot: (spotId: string) => void;
  removeSpot: (spotId: string) => void;
  moveSpot: (spotId: string, direction: -1 | 1) => void;
  setSpotIds: (spotIds: string[]) => void;
  clearQueue: () => void;
}

const initialSpotIds = readInitialSpotIds();

export const useSessionQueueStore = create<SessionQueueState>((set, get) => ({
  spotIds: initialSpotIds,
  completedSpotIds: readInitialCompletedSpotIds(initialSpotIds),
  circuitTitle: initialSpotIds.length > 0 ? readInitialCircuitTitle() : "",
  circuitOnly: false,
  fieldMode: readInitialFieldMode(initialSpotIds),
  activeFieldStopId: null,
  isOpen: false,
  lastCapRejectedAt: 0,
  setIsOpen: (open) => set({ isOpen: open }),
  setCircuitTitle: (title) => {
    const draft = sanitizeDraftCircuitTitle(title);
    persistCircuitTitle(draft);
    set({ circuitTitle: draft });
  },
  setCircuitOnly: (enabled) =>
    set((state) => ({
      circuitOnly: state.spotIds.length > 0 ? enabled : false,
    })),
  setFieldMode: (enabled) => {
    const next = get().spotIds.length > 0 ? enabled : false;
    persistFieldMode(next);
    set({ fieldMode: next, ...(next ? {} : { activeFieldStopId: null }) });
  },
  setActiveFieldStopId: (spotId) => {
    const id = (spotId || "").trim();
    if (!id || !get().spotIds.includes(id)) {
      set({ activeFieldStopId: null });
      return;
    }
    set({ activeFieldStopId: id });
  },
  toggleSpotCompleted: (spotId) => {
    const id = (spotId || "").trim();
    const { spotIds, completedSpotIds } = get();
    if (!id || !spotIds.includes(id)) return false;
    if (completedSpotIds.includes(id)) {
      const next = completedSpotIds.filter((item) => item !== id);
      persistCompletedSpotIds(next);
      set({ completedSpotIds: next });
      return false;
    }
    const next = [...completedSpotIds, id];
    persistCompletedSpotIds(next);
    set({ completedSpotIds: next });
    return true;
  },
  resetCompletedSpots: () => {
    persistCompletedSpotIds([]);
    set({ completedSpotIds: [], activeFieldStopId: null });
  },
  dismissCapWarning: () => set({ lastCapRejectedAt: 0 }),
  toggleSpot: (spotId) => {
    const id = (spotId || "").trim();
    if (!id) return false;
    const current = get().spotIds;
    if (current.includes(id)) {
      const next = current.filter((item) => item !== id);
      const nextCompleted = pruneCompletedIds(get().completedSpotIds, next);
      persistSpotIds(next);
      persistCompletedSpotIds(nextCompleted);
      if (next.length === 0) {
        persistCircuitTitle("");
        persistFieldMode(false);
      }
      set({
        spotIds: next,
        completedSpotIds: nextCompleted,
        activeFieldStopId:
          get().activeFieldStopId && next.includes(get().activeFieldStopId!)
            ? get().activeFieldStopId
            : null,
        lastCapRejectedAt: 0,
        ...(next.length === 0
          ? { isOpen: false, circuitOnly: false, fieldMode: false, circuitTitle: "" }
          : {}),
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
    const nextCompleted = pruneCompletedIds(get().completedSpotIds, next);
    persistSpotIds(next);
    persistCompletedSpotIds(nextCompleted);
    if (next.length === 0) {
      persistCircuitTitle("");
      persistFieldMode(false);
    }
    set({
      spotIds: next,
      completedSpotIds: nextCompleted,
      activeFieldStopId:
        get().activeFieldStopId && next.includes(get().activeFieldStopId!)
          ? get().activeFieldStopId
          : null,
      lastCapRejectedAt: 0,
      ...(next.length === 0
        ? { isOpen: false, circuitOnly: false, fieldMode: false, circuitTitle: "" }
        : {}),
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
    const nextCompleted = pruneCompletedIds(get().completedSpotIds, next);
    persistSpotIds(next);
    persistCompletedSpotIds(nextCompleted);
    if (next.length === 0) {
      persistCircuitTitle("");
      persistFieldMode(false);
    }
    set({
      spotIds: next,
      completedSpotIds: nextCompleted,
      activeFieldStopId:
        get().activeFieldStopId && next.includes(get().activeFieldStopId!)
          ? get().activeFieldStopId
          : null,
      ...(next.length < MAX_SESSION_QUEUE_SPOTS ? { lastCapRejectedAt: 0 } : {}),
      ...(next.length === 0
        ? { isOpen: false, circuitOnly: false, fieldMode: false, circuitTitle: "" }
        : {}),
    });
  },
  clearQueue: () => {
    persistSpotIds([]);
    persistCircuitTitle("");
    persistCompletedSpotIds([]);
    persistFieldMode(false);
    set({
      spotIds: [],
      completedSpotIds: [],
      circuitTitle: "",
      circuitOnly: false,
      fieldMode: false,
      activeFieldStopId: null,
      isOpen: false,
      lastCapRejectedAt: 0,
    });
  },
}));

// Keep session queue spots, Field Mode checklist, and circuit title synchronized across open tabs
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === SESSION_QUEUE_STORAGE_KEY) {
      const next = readInitialSpotIds();
      useSessionQueueStore.setState((state) => ({
        spotIds: next,
        completedSpotIds: pruneCompletedIds(state.completedSpotIds, next),
        lastCapRejectedAt: next.length < MAX_SESSION_QUEUE_SPOTS ? 0 : state.lastCapRejectedAt,
        ...(next.length === 0
          ? { isOpen: false, circuitOnly: false, fieldMode: false, circuitTitle: "" }
          : {}),
      }));
      return;
    }
    if (event.key === SESSION_CIRCUIT_TITLE_STORAGE_KEY) {
      const currentSpots = useSessionQueueStore.getState().spotIds;
      useSessionQueueStore.setState({
        circuitTitle: currentSpots.length > 0 ? readInitialCircuitTitle() : "",
      });
      return;
    }
    if (event.key === SESSION_COMPLETED_STORAGE_KEY) {
      const currentSpots = useSessionQueueStore.getState().spotIds;
      useSessionQueueStore.setState({
        completedSpotIds: readInitialCompletedSpotIds(currentSpots),
      });
      return;
    }
    if (event.key === SESSION_FIELD_MODE_STORAGE_KEY) {
      const currentSpots = useSessionQueueStore.getState().spotIds;
      useSessionQueueStore.setState({
        fieldMode: readInitialFieldMode(currentSpots),
      });
    }
  });
}
