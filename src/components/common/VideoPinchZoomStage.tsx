import React, { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { matchesMediaQuery } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/cn";

export const MIN_VIDEO_ZOOM = 1;
export const MAX_VIDEO_ZOOM = 4;

export function clampVideoZoomScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_VIDEO_ZOOM;
  return Math.min(MAX_VIDEO_ZOOM, Math.max(MIN_VIDEO_ZOOM, scale));
}

export function clampVideoZoomPan(
  panX: number,
  panY: number,
  scale: number,
  stageWidth: number,
  stageHeight: number,
): { panX: number; panY: number } {
  const clampedScale = clampVideoZoomScale(scale);
  if (clampedScale <= 1.001 || stageWidth <= 0 || stageHeight <= 0) {
    return { panX: 0, panY: 0 };
  }
  const maxX = ((clampedScale - 1) * stageWidth) / 2;
  const maxY = ((clampedScale - 1) * stageHeight) / 2;
  return {
    panX: Math.min(maxX, Math.max(-maxX, Number.isFinite(panX) ? panX : 0)),
    panY: Math.min(maxY, Math.max(-maxY, Number.isFinite(panY) ? panY : 0)),
  };
}

export interface FocalPinchTransformParams {
  prevScale: number;
  prevPanX: number;
  prevPanY: number;
  nextScale: number;
  /** Offset of the gesture focal point from the stage center `(clientX - (rect.left + rect.width / 2))`. */
  focalOffsetX: number;
  /** Offset of the gesture focal point from the stage center `(clientY - (rect.top + rect.height / 2))`. */
  focalOffsetY: number;
  /** Midpoint translation since previous frame (for simultaneous two-finger pinch + pan). */
  deltaMidX?: number;
  deltaMidY?: number;
  stageWidth: number;
  stageHeight: number;
}

export function computeFocalPinchTransform({
  prevScale,
  prevPanX,
  prevPanY,
  nextScale,
  focalOffsetX,
  focalOffsetY,
  deltaMidX = 0,
  deltaMidY = 0,
  stageWidth,
  stageHeight,
}: FocalPinchTransformParams): { scale: number; panX: number; panY: number } {
  const safePrevScale = clampVideoZoomScale(prevScale);
  const clampedNextScale = clampVideoZoomScale(nextScale);
  if (clampedNextScale <= 1.001) {
    return { scale: MIN_VIDEO_ZOOM, panX: 0, panY: 0 };
  }
  const ratio = clampedNextScale / safePrevScale;
  const rawPanX = focalOffsetX + deltaMidX - (focalOffsetX - prevPanX) * ratio;
  const rawPanY = focalOffsetY + deltaMidY - (focalOffsetY - prevPanY) * ratio;
  const clampedPan = clampVideoZoomPan(
    rawPanX,
    rawPanY,
    clampedNextScale,
    stageWidth,
    stageHeight,
  );
  return {
    scale: clampedNextScale,
    panX: clampedPan.panX,
    panY: clampedPan.panY,
  };
}

interface VideoPinchZoomStageProps {
  /** Key whose change resets zoom/pan back to 1x (e.g. `${embed.src}#${replayNonce}`). */
  resetKey: string;
  className?: string;
  /** Fires whenever active zoom transitions between 1x (`false`) and >1x (`true`). */
  onZoomChange?: (isZoomed: boolean) => void;
  /** Allows 1-finger horizontal playlist swipe at 1x while locking out swipes when zoomed >1x. */
  passthroughSingleFingerAt1x?: boolean;
  children: React.ReactNode;
}

interface TransformState {
  scale: number;
  panX: number;
  panY: number;
}

const IDENTITY_TRANSFORM: TransformState = {
  scale: MIN_VIDEO_ZOOM,
  panX: 0,
  panY: 0,
};

/**
 * Zero-dependency 1x–4x focal-point pinch-to-zoom & pan wrapper for direct HTML5 `<video>` proofs.
 * Keeps single-finger taps/drags at 1x completely unintercepted so native `<video controls>`
 * scrubbers, play/pause, and volume buttons remain 100% responsive.
 */
export const VideoPinchZoomStage: React.FC<VideoPinchZoomStageProps> = ({
  resetKey,
  className,
  onZoomChange,
  passthroughSingleFingerAt1x = false,
  children,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<TransformState>(IDENTITY_TRANSFORM);
  const [displayScale, setDisplayScale] = useState<number>(MIN_VIDEO_ZOOM);
  const [isAnimatingReset, setIsAnimatingReset] = useState(false);
  const resetAnimTimerRef = useRef<number | null>(null);

  const gestureRef = useRef<{
    mode: "idle" | "pinch" | "pan";
    prevDistance: number;
    prevMidX: number;
    prevMidY: number;
    prevSingleX: number;
    prevSingleY: number;
  }>({
    mode: "idle",
    prevDistance: 0,
    prevMidX: 0,
    prevMidY: 0,
    prevSingleX: 0,
    prevSingleY: 0,
  });

  const applyTransformToDom = useCallback((next: TransformState, animate = false) => {
    transformRef.current = next;
    const content = contentRef.current;
    if (content) {
      const reduced = matchesMediaQuery("(prefers-reduced-motion: reduce)");
      if (animate && !reduced) {
        content.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
      } else {
        content.style.transition = "none";
      }
      if (next.scale <= 1.001 && next.panX === 0 && next.panY === 0) {
        content.style.transform = "";
        content.style.willChange = "";
      } else {
        content.style.willChange = "transform";
        content.style.transform = `translate3d(${next.panX.toFixed(2)}px, ${next.panY.toFixed(2)}px, 0) scale(${next.scale.toFixed(4)})`;
      }
    }
    setDisplayScale(next.scale <= 1.01 ? MIN_VIDEO_ZOOM : Number(next.scale.toFixed(2)));
  }, []);

  const resetZoom = useCallback(
    (animate = true) => {
      if (resetAnimTimerRef.current !== null) {
        window.clearTimeout(resetAnimTimerRef.current);
        resetAnimTimerRef.current = null;
      }
      gestureRef.current.mode = "idle";
      const reduced = matchesMediaQuery("(prefers-reduced-motion: reduce)");
      if (animate && !reduced && transformRef.current.scale > 1.01) {
        setIsAnimatingReset(true);
        applyTransformToDom(IDENTITY_TRANSFORM, true);
        resetAnimTimerRef.current = window.setTimeout(() => {
          resetAnimTimerRef.current = null;
          setIsAnimatingReset(false);
          if (contentRef.current && transformRef.current.scale <= 1.001) {
            contentRef.current.style.transition = "";
          }
        }, 190);
      } else {
        setIsAnimatingReset(false);
        applyTransformToDom(IDENTITY_TRANSFORM, false);
      }
    },
    [applyTransformToDom],
  );

  useEffect(() => {
    resetZoom(false);
  }, [resetKey, resetZoom]);

  useEffect(() => {
    return () => {
      if (resetAnimTimerRef.current !== null) {
        window.clearTimeout(resetAnimTimerRef.current);
      }
    };
  }, []);

  // Touch pinch-zoom (2 fingers) + zoomed pan (1 finger when scale > 1x) + seamless 2->1 handoff
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const getTouchPairMetrics = (t0: Touch, t1: Touch) => {
      const dx = t1.clientX - t0.clientX;
      const dy = t1.clientY - t0.clientY;
      return {
        distance: Math.hypot(dx, dy),
        midX: (t0.clientX + t1.clientX) / 2,
        midY: (t0.clientY + t1.clientY) / 2,
      };
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        const metrics = getTouchPairMetrics(e.touches[0], e.touches[1]);
        gestureRef.current = {
          mode: "pinch",
          prevDistance: Math.max(1, metrics.distance),
          prevMidX: metrics.midX,
          prevMidY: metrics.midY,
          prevSingleX: 0,
          prevSingleY: 0,
        };
      } else if (e.touches.length === 1 && transformRef.current.scale > 1.001) {
        gestureRef.current = {
          ...gestureRef.current,
          mode: "pan",
          prevSingleX: e.touches[0].clientX,
          prevSingleY: e.touches[0].clientY,
        };
      } else {
        gestureRef.current.mode = "idle";
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      if (e.touches.length >= 2) {
        e.preventDefault();
        const metrics = getTouchPairMetrics(e.touches[0], e.touches[1]);
        if (gestureRef.current.mode !== "pinch") {
          gestureRef.current = {
            mode: "pinch",
            prevDistance: Math.max(1, metrics.distance),
            prevMidX: metrics.midX,
            prevMidY: metrics.midY,
            prevSingleX: 0,
            prevSingleY: 0,
          };
          return;
        }
        const safePrevDist = Math.max(1, gestureRef.current.prevDistance);
        const distanceRatio = metrics.distance / safePrevDist;
        const current = transformRef.current;
        const next = computeFocalPinchTransform({
          prevScale: current.scale,
          prevPanX: current.panX,
          prevPanY: current.panY,
          nextScale: current.scale * distanceRatio,
          focalOffsetX: gestureRef.current.prevMidX - centerX,
          focalOffsetY: gestureRef.current.prevMidY - centerY,
          deltaMidX: metrics.midX - gestureRef.current.prevMidX,
          deltaMidY: metrics.midY - gestureRef.current.prevMidY,
          stageWidth: rect.width,
          stageHeight: rect.height,
        });
        gestureRef.current.prevDistance = Math.max(1, metrics.distance);
        gestureRef.current.prevMidX = metrics.midX;
        gestureRef.current.prevMidY = metrics.midY;
        applyTransformToDom(next, false);
        return;
      }

      if (
        e.touches.length === 1 &&
        gestureRef.current.mode === "pan" &&
        transformRef.current.scale > 1.001
      ) {
        e.preventDefault();
        const touch = e.touches[0];
        const dx = touch.clientX - gestureRef.current.prevSingleX;
        const dy = touch.clientY - gestureRef.current.prevSingleY;
        gestureRef.current.prevSingleX = touch.clientX;
        gestureRef.current.prevSingleY = touch.clientY;
        const current = transformRef.current;
        const clamped = clampVideoZoomPan(
          current.panX + dx,
          current.panY + dy,
          current.scale,
          rect.width,
          rect.height,
        );
        applyTransformToDom(
          {
            scale: current.scale,
            panX: clamped.panX,
            panY: clamped.panY,
          },
          false,
        );
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        const metrics = getTouchPairMetrics(e.touches[0], e.touches[1]);
        gestureRef.current.mode = "pinch";
        gestureRef.current.prevDistance = Math.max(1, metrics.distance);
        gestureRef.current.prevMidX = metrics.midX;
        gestureRef.current.prevMidY = metrics.midY;
        return;
      }
      // Seamless 2 -> 1 finger handoff while zoomed so lifting one finger never jumps position
      if (e.touches.length === 1 && transformRef.current.scale > 1.001) {
        gestureRef.current.mode = "pan";
        gestureRef.current.prevSingleX = e.touches[0].clientX;
        gestureRef.current.prevSingleY = e.touches[0].clientY;
        return;
      }
      gestureRef.current.mode = "idle";
      if (transformRef.current.scale <= 1.02 && transformRef.current.scale > 1) {
        resetZoom(true);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      // Trackpad pinch (`e.ctrlKey`) or Ctrl+wheel zooms around pointer focal point
      if (e.ctrlKey) {
        e.preventDefault();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const zoomFactor = Math.exp(-e.deltaY * 0.01);
        const current = transformRef.current;
        const next = computeFocalPinchTransform({
          prevScale: current.scale,
          prevPanX: current.panX,
          prevPanY: current.panY,
          nextScale: current.scale * zoomFactor,
          focalOffsetX: e.clientX - centerX,
          focalOffsetY: e.clientY - centerY,
          stageWidth: rect.width,
          stageHeight: rect.height,
        });
        applyTransformToDom(next, false);
        return;
      }

      // Two-finger trackpad scroll pans while zoomed in
      if (transformRef.current.scale > 1.001) {
        e.preventDefault();
        const current = transformRef.current;
        const clamped = clampVideoZoomPan(
          current.panX - e.deltaX,
          current.panY - e.deltaY,
          current.scale,
          rect.width,
          rect.height,
        );
        applyTransformToDom(
          {
            scale: current.scale,
            panX: clamped.panX,
            panY: clamped.panY,
          },
          false,
        );
      }
    };

    stage.addEventListener("touchstart", handleTouchStart, { passive: true });
    stage.addEventListener("touchmove", handleTouchMove, { passive: false });
    stage.addEventListener("touchend", handleTouchEnd, { passive: true });
    stage.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    stage.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      stage.removeEventListener("touchstart", handleTouchStart);
      stage.removeEventListener("touchmove", handleTouchMove);
      stage.removeEventListener("touchend", handleTouchEnd);
      stage.removeEventListener("touchcancel", handleTouchEnd);
      stage.removeEventListener("wheel", handleWheel);
    };
  }, [applyTransformToDom, resetZoom]);

  // `0` keyboard shortcut resets active video zoom
  useEffect(() => {
    if (displayScale <= 1.02) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "0" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      resetZoom(true);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [displayScale, resetZoom]);

  const isZoomed = displayScale > 1.02;

  useEffect(() => {
    onZoomChange?.(isZoomed);
  }, [isZoomed, onZoomChange]);

  return (
    <div
      ref={stageRef}
      data-apw-no-page-zoom="true"
      data-no-swipe={isZoomed ? "true" : undefined}
      className={cn(
        "relative select-none overflow-hidden",
        isZoomed
          ? "touch-none cursor-grab active:cursor-grabbing"
          : passthroughSingleFingerAt1x && "touch-pan-y",
        className,
      )}
    >
      <div
        ref={contentRef}
        data-video-zoom-content="true"
        data-animating-reset={isAnimatingReset ? "true" : undefined}
        className="w-full h-full flex items-center justify-center origin-center"
      >
        {children}
      </div>

      {isZoomed && (
        <button
          type="button"
          onClick={() => resetZoom(true)}
          aria-label={`Reset ${displayScale.toFixed(1)}x video zoom`}
          title="Reset zoom (0)"
          className="absolute top-2.5 left-2.5 z-20 min-w-[44px] min-h-[44px] px-3 rounded-xl bg-black/85 hover:bg-white text-white hover:text-zinc-950 border border-white/25 shadow-lg inline-flex items-center justify-center gap-1.5 font-mono text-xs font-bold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span>{displayScale.toFixed(1)}×</span>
          <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
