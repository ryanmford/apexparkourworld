export type PreloadableRouteKey = "home" | "map" | "rankings" | "hof" | "submit" | "onboarding";

const preloaded = new Set<PreloadableRouteKey>();
let mapboxPreconnected = false;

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
export function preloadRouteChunk(key: PreloadableRouteKey): void {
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
    case "submit":
      promise = import("../components/common/APWSubmitModal");
      break;
    case "onboarding":
      promise = import("../components/common/APWOnboarding");
      break;
  }

  promise.catch(() => {
    // Allow retry if a transient offline/network error interrupted preload
    preloaded.delete(key);
  });
}

/**
 * Resolves the active lazy route chunk key from `window.location.pathname` so `main.tsx`
 * can fire the dynamic chunk import in parallel with React tree mount rather than waterfalling.
 */
export function resolveInitialRouteKey(pathname: string, basename = "/"): PreloadableRouteKey {
  const cleanBase = basename.replace(/\/+$/, "");
  let rel = pathname || "/";
  if (cleanBase && cleanBase !== "/" && rel.startsWith(cleanBase)) {
    rel = rel.slice(cleanBase.length) || "/";
  }
  const normalized = rel.toLowerCase();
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

