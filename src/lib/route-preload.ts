export type PreloadableRouteKey = "home" | "map" | "rankings" | "hof" | "submit" | "onboarding";

const preloaded = new Set<PreloadableRouteKey>();

/**
 * Idempotently warms lazy route/modal chunks on pointer hover, touchstart, or keyboard focus
 * so tab switches glide without suspense stalls or main-thread parse drops.
 */
export function preloadRouteChunk(key: PreloadableRouteKey): void {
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
