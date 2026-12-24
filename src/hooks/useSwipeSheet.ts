import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { matchesMediaQuery } from "./useMediaQuery";

/** Breakpoint matching Tailwind `sm:` where centered dialogs switch from mobile bottom sheets. */
export const MOBILE_MODAL_SHEET_MAX_PX = 640;
/** Breakpoint matching Tailwind `md:` where floating map drawers switch from mobile bottom sheets. */
export const MOBILE_DRAWER_SHEET_MAX_PX = 768;

interface UseSwipeSheetOptions {
  /** Ref to the sheet panel element that receives direct GPU translate3d transforms. */
  panelRef: RefObject<HTMLElement | null>;
  /** Optional ref to the nested scrollable body inside the sheet (must be at scrollTop === 0 to drag). */
  scrollRef?: RefObject<HTMLElement | null>;
  /** Optional ref to a backdrop element whose opacity tracks drag progress. */
  backdropRef?: RefObject<HTMLElement | null>;
  /** Whether the sheet is currently open/active. */
  enabled: boolean;
  /** Viewport width ceiling above which swipe-to-dismiss is disabled (default: 768px / md). */
  maxWidthPx?: number;
  /** Minimum downward distance in px to commit dismiss (default: 100px). */
  dismissDistancePx?: number;
  /** Minimum downward velocity in px/ms to commit flick dismiss (default: 0.55). */
  dismissVelocityPxPerMs?: number;
  /** Callback fired once the sheet commits dismissal (or requests guarded dismissal when preventDismiss is true). */
  onDismiss: () => void;
  /** When true, crossing the dismiss threshold snaps the sheet back to rest instead of sliding off-screen, then invokes `onDismiss` so dirty-form confirmation UI can fire. */
  preventDismiss?: boolean;
  /** When true, swipe-to-dismiss only engages when starting on `[data-swipe-handle]`. */
  handleOnly?: boolean;
}

interface SwipeHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
}

const SLOP_PX = 6;
const INTERACTIVE_SELECTOR =
  "a, button, input, select, textarea, summary, pre, video, iframe, canvas, .mapboxgl-map, .mapboxgl-canvas, .mapboxgl-marker, .apw-mapbox-map, [data-no-swipe], [role='button'], [role='link'], [contenteditable='true']";

function isInsideNestedActiveScroller(
  target: HTMLElement | null,
  scrollEl: HTMLElement | null,
  panelEl: HTMLElement | null,
): boolean {
  if (typeof window === "undefined" || !target) return false;
  let node: HTMLElement | null = target;
  while (node && node !== scrollEl && node !== panelEl) {
    const hasXRoom = node.scrollWidth > node.clientWidth + 1;
    const hasScrolledY = node.scrollHeight > node.clientHeight + 1 && node.scrollTop > 2;
    if (hasXRoom || hasScrolledY) {
      const style = window.getComputedStyle(node);
      if (hasXRoom && (style.overflowX === "auto" || style.overflowX === "scroll")) {
        return true;
      }
      if (hasScrolledY && (style.overflowY === "auto" || style.overflowY === "scroll")) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

const prefersReducedMotion = (): boolean =>
  matchesMediaQuery("(prefers-reduced-motion: reduce)");

/**
 * Unified Pointer-Events swipe-to-dismiss gesture hook for mobile bottom sheets and drawers.
 * Writes directly to DOM `transform`/`opacity` during drags (zero React re-renders per frame),
 * respects nested scroll containers (`scrollTop === 0`), and supports flick-velocity dismissal.
 */
export function useSwipeSheet({
  panelRef,
  scrollRef,
  backdropRef,
  enabled,
  maxWidthPx = 768,
  dismissDistancePx = 100,
  dismissVelocityPxPerMs = 0.55,
  onDismiss,
  preventDismiss = false,
  handleOnly = false,
}: UseSwipeSheetOptions): SwipeHandlers {
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    engaged: boolean;
    cancelled: boolean;
    startedOnHandle: boolean;
  } | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
  }, []);

  const clearInlineStyles = useCallback(() => {
    const panel = panelRef.current;
    if (panel) {
      panel.style.transition = "";
      panel.style.transform = "";
      panel.style.willChange = "";
    }
    const backdrop = backdropRef?.current;
    if (backdrop) {
      backdrop.style.transition = "";
      backdrop.style.opacity = "";
    }
  }, [backdropRef, panelRef]);

  useEffect(() => {
    if (!enabled) {
      dragRef.current = null;
      clearTimers();
      clearInlineStyles();
      return;
    }
    const handleResize = () => {
      if (window.innerWidth >= maxWidthPx && dragRef.current) {
        dragRef.current = null;
        clearTimers();
        clearInlineStyles();
      }
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      clearTimers();
      clearInlineStyles();
    };
  }, [clearInlineStyles, clearTimers, enabled, maxWidthPx]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!enabled) return;
      if (typeof window === "undefined" || window.innerWidth >= maxWidthPx) return;
      // Only track primary touch/pen pointers on mobile sheets (never hijack desktop mouse selection or secondary buttons)
      if (e.pointerType === "mouse" || !e.isPrimary || e.button > 0) return;

      const target = e.target as HTMLElement | null;
      // Never hijack interactive controls (even when nested inside a [data-swipe-handle] header row)
      if (target?.closest(INTERACTIVE_SELECTOR)) return;

      const startedOnHandle = Boolean(target?.closest("[data-swipe-handle]"));
      if (handleOnly && !startedOnHandle) return;

      // If starting inside the scrollable body, only allow pull-to-dismiss from scrollTop === 0
      const scrollEl = scrollRef?.current ?? null;
      if (!startedOnHandle && scrollEl && scrollEl.scrollTop > 2) return;

      // Never hijack pointer capture from nested horizontal scroll rails or scrolled inner boxes
      if (!startedOnHandle && isInsideNestedActiveScroller(target, scrollEl, panelRef.current)) {
        return;
      }

      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }

      const now = performance.now();
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: now,
        lastY: e.clientY,
        lastTime: now,
        velocityY: 0,
        engaged: false,
        cancelled: false,
        startedOnHandle,
      };
    },
    [enabled, handleOnly, maxWidthPx, panelRef, scrollRef],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId || state.cancelled) return;

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;

      if (!state.engaged) {
        if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
        // Cancel if user is scrolling up or swiping horizontally
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 1.15) {
          state.cancelled = true;
          return;
        }
        // Re-check scrollTop right before engaging in case native scroll moved
        const scrollEl = scrollRef?.current;
        if (!state.startedOnHandle && scrollEl && scrollEl.scrollTop > 2) {
          state.cancelled = true;
          return;
        }
        state.engaged = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unsupported or already released
        }
        const panel = panelRef.current;
        if (panel) {
          panel.style.transition = "none";
          panel.style.willChange = "transform";
        }
        const backdrop = backdropRef?.current;
        if (backdrop) {
          backdrop.style.transition = "none";
        }
      }

      const now = performance.now();
      const dt = Math.max(1, now - state.lastTime);
      const instantVelocity = (e.clientY - state.lastY) / dt;
      state.velocityY = state.velocityY * 0.45 + instantVelocity * 0.55;
      state.lastY = e.clientY;
      state.lastTime = now;

      const offset = Math.max(0, dy);
      const panel = panelRef.current;
      if (panel) {
        panel.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
      }
      const backdrop = backdropRef?.current;
      if (backdrop) {
        const progress = Math.min(1, offset / 320);
        backdrop.style.opacity = String(Math.max(0.15, 1 - progress * 0.85));
      }
    },
    [backdropRef, panelRef, scrollRef],
  );

  const finishDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      const state = dragRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      dragRef.current = null;

      if (state.engaged) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors
        }
      }

      if (!state.engaged || state.cancelled) return;

      const dy = Math.max(0, e.clientY - state.startY);
      const shouldDismiss =
        !cancelled &&
        (dy >= dismissDistancePx || (dy >= 40 && state.velocityY >= dismissVelocityPxPerMs));

      const panel = panelRef.current;
      const backdrop = backdropRef?.current;
      const reduced = prefersReducedMotion();

      if (shouldDismiss && !preventDismiss) {
        if (!panel || reduced) {
          clearInlineStyles();
          onDismiss();
          return;
        }
        const travel = Math.max(panel.getBoundingClientRect().height || 360, 260);
        panel.style.transition = "transform 180ms cubic-bezier(0.32, 0.72, 0, 1)";
        panel.style.transform = `translate3d(0, ${Math.round(travel)}px, 0)`;
        if (backdrop) {
          backdrop.style.transition = "opacity 160ms ease-out";
          backdrop.style.opacity = "0";
        }
        dismissTimerRef.current = window.setTimeout(() => {
          dismissTimerRef.current = null;
          clearInlineStyles();
          onDismiss();
        }, 175);
        return;
      }

      // Snap cleanly back into place (including guarded `preventDismiss` drags)
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
      if (panel) {
        panel.style.transition = reduced
          ? "none"
          : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
        panel.style.transform = "translate3d(0, 0, 0)";
        if (!reduced) {
          snapTimerRef.current = window.setTimeout(() => {
            snapTimerRef.current = null;
            if (!dragRef.current && panelRef.current === panel) {
              panel.style.transition = "";
              panel.style.transform = "";
              panel.style.willChange = "";
            }
          }, 230);
        } else {
          panel.style.transition = "";
          panel.style.transform = "";
          panel.style.willChange = "";
        }
      }
      if (backdrop) {
        backdrop.style.transition = reduced ? "none" : "opacity 200ms ease";
        backdrop.style.opacity = "";
      }
      if (shouldDismiss && preventDismiss) {
        onDismiss();
      }
    },
    [
      backdropRef,
      clearInlineStyles,
      dismissDistancePx,
      dismissVelocityPxPerMs,
      onDismiss,
      panelRef,
      preventDismiss,
    ],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishDrag(e, false),
    [finishDrag],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishDrag(e, true),
    [finishDrag],
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  };
}
