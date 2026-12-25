export type PreloadableRouteKey =
  | "home"
  | "map"
  | "rankings"
  | "hof"
  | "passport"
  | "submit"
  | "search"
  | "onboarding"
  | "foundations"
  | "video"
  | "compare";

const preloaded = new Set<PreloadableRouteKey>();
let mapboxPreconnected = false;
let idleWarmupScheduled = false;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Respects user `Save-Data` preferences and `slow-2g` / `2g` cellular links so hover/focus
 * speculative chunk preloads never waste constrained bandwidth.
 */
export function isSlowOrSaveDataConnection(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
}

/**
 * Lazily injects `<link rel="preconnect" href="https://api.mapbox.com" crossorigin>` only when
 * the user lands on or hovers/focuses the Map route, avoiding wasted TLS handshakes on Home/Rankings/HOF.
 */
export function ensureMapboxPreconnect(): void {
  if (mapboxPreconnected || typeof document === "undefined") return;
  mapboxPreconnected = true;
  if (document.head?.querySelector('link[rel="preconnect"][href="https://api.mapbox.com"]')) {
    return;
  }
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = "https://api.mapbox.com";
  link.crossOrigin = "";
  document.head?.appendChild(link);
}

/**
 * Idempotently warms lazy route/modal chunks on pointer hover, touchstart, or keyboard focus
 * so tab switches glide without suspense stalls or main-thread parse drops.
 */
export function preloadRouteChunk(
  key: PreloadableRouteKey,
  options?: { essential?: boolean },
): void {
  if (!options?.essential && isSlowOrSaveDataConnection()) {
    return;
  }
  if (key === "map") {
    ensureMapboxPreconnect();
  }
  if (preloaded.has(key)) return;
  preloaded.add(key);

  let promise: Promise<unknown>;
  switch (key) {
    case "home":
      promise = import("../components/views/HomeView");
      break;
    case "map":
      promise = import("../components/views/MapView");
      break;
    case "rankings":
      promise = import("../components/views/RankingsView");
      break;
    case "hof":
      promise = import("../components/views/HOFView");
      break;
    case "passport":
      promise = import("../components/inspector/PlayerPassport");
      break;
    case "submit":
      promise = import("../components/common/APWSubmitModal");
      break;
    case "search":
      promise = import("../components/common/APWGlobalSearch");
      break;
    case "onboarding":
      promise = import("../components/common/APWOnboarding");
      break;
    case "foundations":
      promise = import("../components/common/APWFoundationsModal");
      break;
    case "video":
      promise = import("../components/common/APWVideoModal");
      break;
    case "compare":
      promise = import("../components/inspector/APWCompareDrawer");
      break;
  }

  promise.catch(() => {
    // Allow retry if a transient offline/network error interrupted preload
    preloaded.delete(key);
  });
}

/**
 * Low-priority background warmup for core interactive modals (`passport`, `search`, `submit`, `video`)
 * after initial hydration settles so Workbox's `apw-lazy-assets-cache` stores them before an athlete
 * walks into an offline park or subway tunnel. Skips offline and `Save-Data` / `2g` sessions.
 */
export function scheduleIdleCoreChunkWarmup(): () => void {
  if (idleWarmupScheduled || typeof window === "undefined") {
    return () => {};
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return () => {};
  }
  if (isSlowOrSaveDataConnection()) {
    return () => {};
  }
  idleWarmupScheduled = true;

  let cancelled = false;
  let stepTimer: number | null = null;
  let idleHandle: number | null = null;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  const queueKeys: PreloadableRouteKey[] = ["passport", "search", "submit", "video"];
  const runNext = (idx: number) => {
    if (cancelled || idx >= queueKeys.length) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (isSlowOrSaveDataConnection()) return;
    preloadRouteChunk(queueKeys[idx]);
    stepTimer = window.setTimeout(() => runNext(idx + 1), 450);
  };

  const startTimer = window.setTimeout(() => {
    if (cancelled) return;
    if (typeof win.requestIdleCallback === "function") {
      idleHandle = win.requestIdleCallback(() => runNext(0), { timeout: 3000 });
    } else {
      runNext(0);
    }
  }, 2800);

  return () => {
    cancelled = true;
    window.clearTimeout(startTimer);
    if (stepTimer !== null) window.clearTimeout(stepTimer);
    if (idleHandle !== null && typeof win.cancelIdleCallback === "function") {
      win.cancelIdleCallback(idleHandle);
    }
  };
}

function stripBasename(pathname: string, basename = "/"): string {
  const cleanBase = basename.replace(/\/+$/, "");
  let rel = pathname || "/";
  if (cleanBase && cleanBase !== "/" && rel.startsWith(cleanBase)) {
    rel = rel.slice(cleanBase.length) || "/";
  }
  return rel;
}

/**
 * Resolves the active lazy route chunk key from `window.location.pathname` so `main.tsx`
 * can fire the dynamic chunk import in parallel with React tree mount rather than waterfalling.
 */
export function resolveInitialRouteKey(pathname: string, basename = "/"): PreloadableRouteKey {
  const normalized = stripBasename(pathname, basename).toLowerCase();
  if (normalized === "/submit" || normalized.startsWith("/submit/")) return "submit";
  if (normalized === "/map" || normalized.startsWith("/map/")) return "map";
  if (
    normalized === "/players" ||
    normalized.startsWith("/players/") ||
    normalized === "/setters" ||
    normalized.startsWith("/setters/") ||
    normalized === "/coaches" ||
    normalized.startsWith("/coaches/")
  ) {
    return "rankings";
  }
  if (normalized === "/hof" || normalized.startsWith("/hof/")) return "hof";
  return "home";
}

/**
 * Extracts the athlete/setter/coach slug from a cold profile deep link (`/players/:slug`,
 * `/setters/:slug`, or `/coaches/:slug`) so `main.tsx` can warm `PlayerPassport` and
 * the athlete's detail JSON before React mounts.
 */
export function resolveInitialProfileSlug(pathname: string, basename = "/"): string | null {
  const rel = stripBasename(pathname, basename);
  const match = rel.match(/^\/(?:players|setters|coaches)\/([^/?#]+)/i);
  if (!match || !match[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded && decoded.length <= 160 ? decoded : null;
  } catch {
    const raw = match[1].trim();
    return raw && raw.length <= 160 ? raw : null;
  }
}

/**
 * Preloads the initial route chunk (plus `PlayerPassport` on profile deep links) and
 * returns any detected profile slug for parallel detail priming.
 */
export function preloadInitialRouteAssets(pathname: string, basename = "/"): string | null {
  const initialKey = resolveInitialRouteKey(pathname, basename);
  preloadRouteChunk(initialKey, { essential: true });
  if (initialKey === "submit") {
    preloadRouteChunk("home", { essential: true });
  }
  const profileSlug = resolveInitialProfileSlug(pathname, basename);
  if (profileSlug) {
    preloadRouteChunk("passport", { essential: true });
  }
  return profileSlug;
}


