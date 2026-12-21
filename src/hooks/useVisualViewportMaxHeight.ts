import { useEffect, type RefObject } from "react";

/**
 * Computes live `visualViewport` max-height and bottom keyboard occlusion inset.
 * On Android Chrome 108+ (`resizes-visual`), `window.innerHeight` (`100dvh`) stays full-screen
 * when Gboard opens while `visualViewport.height` shrinks — exposing `keyboardInsetPx` lets
 * bottom-anchored sheets lift cleanly above the virtual keyboard.
 */
export function computeVisualViewportMetrics(params: {
  innerHeight: number;
  vvHeight?: number;
  vvOffsetTop?: number;
  rectTop?: number;
  bottomGapPx: number;
  minHeightPx: number;
  edgeToEdge: boolean;
}): { availablePx: number; keyboardInsetPx: number } {
  const {
    innerHeight,
    vvHeight,
    vvOffsetTop = 0,
    rectTop = 0,
    bottomGapPx,
    minHeightPx,
    edgeToEdge,
  } = params;
  const hasVv = typeof vvHeight === "number" && vvHeight > 0;
  const visibleHeight = hasVv ? vvHeight : innerHeight;
  const visibleBottom = hasVv ? vvOffsetTop + vvHeight : innerHeight;
  const rawBottomInset = hasVv ? Math.max(0, Math.round(innerHeight - visibleBottom)) : 0;
  const keyboardInsetPx = rawBottomInset > 80 ? rawBottomInset : 0;

  if (edgeToEdge) {
    const availablePx = Math.max(minHeightPx, Math.floor(visibleHeight - bottomGapPx));
    return { availablePx, keyboardInsetPx };
  }

  const availablePx = Math.max(minHeightPx, Math.floor(visibleBottom - rectTop - bottomGapPx));
  return { availablePx, keyboardInsetPx };
}

/**
 * Keeps mobile modals and search palettes cleanly above iOS Safari / Android virtual keyboards
 * by writing the live visualViewport available height (`cssVarName`) and bottom keyboard
 * offset (`${cssVarName}-bottom`) into CSS custom properties on the panel.
 */
export function useVisualViewportMaxHeight(
  isOpen: boolean,
  panelRef: RefObject<HTMLElement | null>,
  cssVarName = "--apw-vvh-max",
  options?: { bottomGapPx?: number; minHeightPx?: number; edgeToEdge?: boolean },
): void {
  const bottomGapPx = options?.bottomGapPx ?? 12;
  const minHeightPx = options?.minHeightPx ?? 180;
  const edgeToEdge = Boolean(options?.edgeToEdge);
  const bottomVarName = `${cssVarName}-bottom`;

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const panelEl = panelRef.current;
    const vv = window.visualViewport;

    const syncViewportHeight = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const rectTop = edgeToEdge ? 0 : panel.getBoundingClientRect().top;
      const { availablePx, keyboardInsetPx } = computeVisualViewportMetrics({
        innerHeight: window.innerHeight,
        vvHeight: vv?.height,
        vvOffsetTop: vv?.offsetTop,
        rectTop,
        bottomGapPx,
        minHeightPx,
        edgeToEdge,
      });
      panel.style.setProperty(cssVarName, `${availablePx}px`);
      panel.style.setProperty(bottomVarName, `${keyboardInsetPx}px`);
    };

    syncViewportHeight();
    vv?.addEventListener("resize", syncViewportHeight);
    vv?.addEventListener("scroll", syncViewportHeight);
    window.addEventListener("resize", syncViewportHeight);

    return () => {
      vv?.removeEventListener("resize", syncViewportHeight);
      vv?.removeEventListener("scroll", syncViewportHeight);
      window.removeEventListener("resize", syncViewportHeight);
      panelEl?.style.removeProperty(cssVarName);
      panelEl?.style.removeProperty(bottomVarName);
    };
  }, [bottomGapPx, bottomVarName, cssVarName, edgeToEdge, isOpen, minHeightPx, panelRef]);
}
