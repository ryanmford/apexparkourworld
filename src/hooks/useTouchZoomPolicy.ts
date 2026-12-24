import { useEffect } from "react";

export const NO_PAGE_ZOOM_SELECTOR = '[data-apw-no-page-zoom="true"]';
export const ALLOW_PAGE_ZOOM_SELECTOR = '[data-apw-allow-page-zoom="true"]';

/**
 * Determines whether iOS/macOS Safari native `GestureEvent` page zoom should be suppressed
 * for a given event target under APW's 4-zone touch & viewport-zoom policy:
 *  - Zone 1 (`<meta name="viewport">`): Kept unlocked for WCAG 1.4.4 AA & Lighthouse 100.
 *  - Zone 2 (`touch-action: manipulation`): Eliminates double-tap-to-zoom on interactive controls.
 *  - Zone 3 (`useTouchZoomPolicy`): Blocks page-level pinch-zoom on fixed chrome, swipe handles,
 *    lightboxes, video proof modals, and the active full-bleed Mapbox globe (unless pinching inside
 *    an open reading modal or an explicit `[data-apw-allow-page-zoom="true"]` list/drawer body).
 *  - Zone 4 (`<VideoPinchZoomStage>`): Dedicated 1x–4x focal pinch-zoom on direct `<video>` proofs.
 */
export function shouldPreventNativePageZoom(
  target: EventTarget | null,
  doc: Document | null = typeof document !== "undefined" ? document : null,
): boolean {
  const el =
    target && typeof (target as Element).closest === "function"
      ? (target as Element)
      : null;

  if (el?.closest(NO_PAGE_ZOOM_SELECTOR)) {
    return true;
  }

  if (el?.closest(ALLOW_PAGE_ZOOM_SELECTOR)) {
    return false;
  }

  const root = doc?.documentElement;
  if (
    root?.getAttribute("data-apw-map-active") === "true" &&
    root.getAttribute("data-apw-modal-lock") !== "true"
  ) {
    return true;
  }

  return false;
}

/**
 * Installs Safari `gesturestart` / `gesturechange` guards (`{ passive: false }`) so two-finger
 * pinches over fixed chrome, map canvases, or video proof lightboxes never tear the layout viewport,
 * while reading views (Home, Rankings, Hall of Fame, Player Passports, Spot Drawers) remain zoomable.
 */
export function useTouchZoomPolicy(): void {
  useEffect(() => {
    if (typeof document === "undefined") return;

    const handleGesture = (event: Event) => {
      if (shouldPreventNativePageZoom(event.target, document)) {
        event.preventDefault();
      }
    };

    const listenerOptions: AddEventListenerOptions = { passive: false };
    document.addEventListener("gesturestart", handleGesture, listenerOptions);
    document.addEventListener("gesturechange", handleGesture, listenerOptions);

    return () => {
      document.removeEventListener("gesturestart", handleGesture);
      document.removeEventListener("gesturechange", handleGesture);
    };
  }, []);
}
