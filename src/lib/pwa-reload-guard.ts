/**
 * Coordinates Service Worker `autoUpdate` reloads and lazy-chunk recovery reloads
 * so background hourly prerender deploys (`sw.js` updates) or offline chunk misses
 * never nuke an unsaved spot draft, active verification modal, video session, or offline session.
 */

export const CHUNK_RELOAD_STORAGE_KEY = "apw_chunk_reload_ts";
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

let submitSessionLocked = false;
let pendingSwReload = false;
let pendingSwReloadFn: (() => void) | null = null;
const busyPredicates = new Set<() => boolean>();

function isBrowserOffline(): boolean {
  try {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  } catch {
    return false;
  }
}

export function setSubmitSessionReloadLock(locked: boolean): void {
  const next = Boolean(locked);
  if (submitSessionLocked === next) return;
  submitSessionLocked = next;
  if (!next) {
    flushPendingSwUpdateReload();
  }
}

export function isSubmitSessionReloadLocked(): boolean {
  return submitSessionLocked;
}

export function registerAutoReloadBusyCheck(predicate: () => boolean): () => void {
  busyPredicates.add(predicate);
  return () => {
    busyPredicates.delete(predicate);
  };
}

export function isAutoReloadBlocked(): boolean {
  if (submitSessionLocked) return true;
  for (const check of busyPredicates) {
    try {
      if (check()) return true;
    } catch {
      // ignore predicate errors
    }
  }
  return false;
}

export function hasPendingSwUpdateReload(): boolean {
  return pendingSwReload;
}

export function requestSafeSwUpdateReload(
  reloadFn: () => void = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  },
): boolean {
  if (isBrowserOffline() || isAutoReloadBlocked()) {
    pendingSwReload = true;
    pendingSwReloadFn = reloadFn;
    return false;
  }
  pendingSwReload = false;
  pendingSwReloadFn = null;
  reloadFn();
  return true;
}

export function flushPendingSwUpdateReload(): boolean {
  if (!pendingSwReload) return false;
  if (isBrowserOffline() || isAutoReloadBlocked()) return false;
  const fn =
    pendingSwReloadFn ??
    (() => {
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    });
  pendingSwReload = false;
  pendingSwReloadFn = null;
  fn();
  return true;
}

/**
 * Guards `vite:preloadError` reload fallbacks against:
 * 1. Offline sessions (`navigator.onLine === false`) — reloading offline replaces the working SPA with a browser error page.
 * 2. Unsaved Set-a-Spot drafts (`submitSessionLocked`) or open interactive modals (`isAutoReloadBlocked()`).
 * 3. Rapid reload loops (`15s` `sessionStorage` cooldown).
 */
export function canAttemptChunkErrorReload(now: number = Date.now()): boolean {
  if (isBrowserOffline()) return false;
  if (isAutoReloadBlocked()) return false;
  if (typeof window === "undefined") return false;
  try {
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || "0");
    if (lastReload && now - lastReload <= CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

let lazyRetryEpoch = 0;

export function getLazyRetryEpoch(): number {
  return lazyRetryEpoch;
}

export function bumpLazyRetryEpoch(): number {
  lazyRetryEpoch += 1;
  return lazyRetryEpoch;
}

export function isChunkLoadError(error: unknown): boolean {
  const msg =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? `${error.name}: ${error.message}`
        : String((error as { message?: unknown })?.message ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading (?:CSS )?chunk [\w-]+ failed|ChunkLoadError|Unable to preload CSS|\bchunk\b.*\b(?:offline|failed|error)\b/i.test(
    msg,
  );
}

/** Test-only reset helper */
export function __resetPwaReloadGuardForTests(): void {
  submitSessionLocked = false;
  pendingSwReload = false;
  pendingSwReloadFn = null;
  lazyRetryEpoch = 0;
  busyPredicates.clear();
}
