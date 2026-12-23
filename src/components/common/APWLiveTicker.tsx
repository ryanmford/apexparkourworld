import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Play } from "lucide-react";
import { useDataStore } from "../../store/useDataStore";
import { useAppStore, type VideoPlaylistItem } from "../../store/useAppStore";
import { cancelPrefetchAthleteDetail, prefetchAthleteDetail } from "../../hooks/useAPWData";
import { useHasOpenModal } from "../../hooks/useModalBehavior";
import { matchesMediaQuery, useReducedMotion } from "../../hooks/useMediaQuery";
import {
  cn,
  formatEntityFlags,
  getEventMilestoneLevel,
  getLevelConfig,
  getTrackLevelBadge,
  isSafeHttpUrl,
} from "../../lib/apw-utils";
import { LevelMark, FoundationsMark } from "./LevelMark";
import type { ProfileSection, TickerEvent } from "../../types";

interface APWLiveTickerProps {
  onSelectSlug: (slug: string, preferredSection?: ProfileSection) => void;
  onSelectSpot?: (spotId: string, options?: { setterSlug?: string; isMultiSpot?: boolean }) => void;
}

const MIN_ITEMS = 12;
export const SCROLL_SPEED_PX_PER_SEC = 56;
export const DRAG_THRESHOLD_PX = 7;

const FLICK_SAMPLE_WINDOW_MS = 180;
const FLICK_STALE_GAP_MS = 220;
const FLICK_PEAK_RECENCY_MS = 90;
const FLICK_RECOIL_HYSTERESIS_PX = 8;
const FLICK_MIN_VELOCITY_PX_PER_MS = 0.08;
const FLICK_MAX_VELOCITY_PX_PER_MS = 4.5;
const FLICK_RELEASE_BOOST = 1.25;
const FLICK_STOP_VELOCITY_PX_PER_MS = 0.016;
export const FLICK_DECAY_TAU_MS = 520;

const TOUCH_FLICK_SAMPLE_WINDOW_MS = 105;
const TOUCH_FLICK_STALE_GAP_MS = 90;
export const TOUCH_FLICK_MAX_VELOCITY_PX_PER_MS = 1.65;
export const TOUCH_FLICK_DECAY_TAU_MS = 400;

const POST_FLICK_SETTLE_MS = 240;
const TOUCH_POST_DRAG_HOLD_MS = 380;
const WHEEL_POST_SCRUB_HOLD_MS = 320;
const CRUISE_RAMP_DURATION_MS = 360;

export interface PointerVelocitySample {
  x: number;
  t: number;
}

interface DragSession {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  lastX: number;
  mode: "pending" | "horizontal" | "vertical";
  samples: PointerVelocitySample[];
}

export function wrapMarqueeOffsetPx(offsetPx: number, singleSetWidthPx: number): number {
  if (!Number.isFinite(singleSetWidthPx) || singleSetWidthPx <= 0) return 0;
  if (!Number.isFinite(offsetPx)) return 0;
  return ((offsetPx % singleSetWidthPx) + singleSetWidthPx) % singleSetWidthPx;
}

export function scrubMarqueeOffsetPx(
  currentOffsetPx: number,
  pixelDeltaX: number,
  singleSetWidthPx: number,
): number {
  if (!Number.isFinite(singleSetWidthPx) || singleSetWidthPx <= 0) return 0;
  const base = wrapMarqueeOffsetPx(currentOffsetPx, singleSetWidthPx);
  if (!Number.isFinite(pixelDeltaX) || pixelDeltaX === 0) return base;
  return wrapMarqueeOffsetPx(base - pixelDeltaX, singleSetWidthPx);
}

export function classifyTickerDragStep(
  totalDx: number,
  totalDy: number,
  thresholdPx: number = DRAG_THRESHOLD_PX,
): "pending" | "horizontal" | "vertical" {
  const absX = Math.abs(totalDx);
  const absY = Math.abs(totalDy);
  if (absY >= thresholdPx && absY > absX) return "vertical";
  if (absX >= thresholdPx && absX >= absY) return "horizontal";
  return "pending";
}

function recordVelocitySample(
  samples: PointerVelocitySample[],
  x: number,
  t: number,
  windowMs: number,
): void {
  const prev = samples[samples.length - 1];
  const safeT = prev ? Math.max(prev.t, t) : t;
  // Coalesce sub-frame batched events (< 6ms apart on 120Hz iOS touch flush) so dx/dt never explodes
  if (prev && safeT - prev.t < 6) {
    prev.x = x;
    prev.t = safeT;
  } else {
    samples.push({ x, t: safeT });
  }
  while (samples.length > 16 && safeT - samples[0].t > windowMs) {
    samples.shift();
  }
}

export function computePointerFlickVelocity(
  samples: ReadonlyArray<PointerVelocitySample>,
  releaseTimeMs: number,
  pointerType: string = "mouse",
): number {
  if (samples.length < 2 || !Number.isFinite(releaseTimeMs)) return 0;
  const isTouch = pointerType === "touch";
  const staleGapMs = isTouch ? TOUCH_FLICK_STALE_GAP_MS : FLICK_STALE_GAP_MS;
  const windowMs = isTouch ? TOUCH_FLICK_SAMPLE_WINDOW_MS : FLICK_SAMPLE_WINDOW_MS;
  const valid = samples.filter((s) => releaseTimeMs >= s.t);
  if (valid.length < 2) return 0;
  const last = valid[valid.length - 1];
  if (releaseTimeMs - last.t > staleGapMs) return 0;
  const recent = valid.filter((s) => last.t - s.t <= windowMs);
  if (recent.length < 2) return 0;

  // Hysteresis turning-point filter: strips 1-7px physical mouse-switch micro-recoil while respecting >= 8px reversals
  let segmentStartIdx = 0;
  let extremumIdx = 0;
  let dir: -1 | 0 | 1 = 0;
  for (let i = 1; i < recent.length; i++) {
    const x = recent[i].x;
    if (dir === 0) {
      const dx0 = x - recent[segmentStartIdx].x;
      if (Math.abs(dx0) >= 2) {
        dir = dx0 > 0 ? 1 : -1;
        extremumIdx = i;
      }
    } else if (dir === 1) {
      if (x >= recent[extremumIdx].x) {
        extremumIdx = i;
      } else if (recent[extremumIdx].x - x >= FLICK_RECOIL_HYSTERESIS_PX) {
        segmentStartIdx = extremumIdx;
        extremumIdx = i;
        dir = -1;
      }
    } else {
      if (x <= recent[extremumIdx].x) {
        extremumIdx = i;
      } else if (x - recent[extremumIdx].x >= FLICK_RECOIL_HYSTERESIS_PX) {
        segmentStartIdx = extremumIdx;
        extremumIdx = i;
        dir = 1;
      }
    }
  }
  if (dir === 0 || extremumIdx <= segmentStartIdx) return 0;

  const active = recent.slice(segmentStartIdx, extremumIdx + 1);
  const firstActive = active[0];
  const lastActive = active[active.length - 1];
  if (releaseTimeMs - lastActive.t > staleGapMs) return 0;
  const activeDt = lastActive.t - firstActive.t;

  if (isTouch) {
    if (activeDt < 12) return 0;
    let tailAnchor = firstActive;
    for (let i = active.length - 2; i >= 0; i--) {
      const dt = lastActive.t - active[i].t;
      if (dt >= 28) {
        tailAnchor = active[i];
        if (dt <= 55) break;
      }
    }
    const tailDt = Math.max(16, lastActive.t - tailAnchor.t);
    const tailVx = (lastActive.x - tailAnchor.x) / tailDt;
    if (Math.sign(tailVx) !== dir) return 0;
    if (activeDt > 50 && Math.abs(tailVx) < 0.08) return 0;
    const clampedTouch = Math.max(
      -TOUCH_FLICK_MAX_VELOCITY_PX_PER_MS,
      Math.min(TOUCH_FLICK_MAX_VELOCITY_PX_PER_MS, tailVx),
    );
    return Math.abs(clampedTouch) >= FLICK_MIN_VELOCITY_PX_PER_MS ? clampedTouch : 0;
  }

  if (activeDt < 4) return 0;
  const overallVx = (lastActive.x - firstActive.x) / activeDt;
  let bestAbsVx = Math.abs(overallVx);
  for (let i = 0; i < active.length - 1; i++) {
    for (let j = i + 1; j < active.length; j++) {
      if (lastActive.t - active[j].t > FLICK_PEAK_RECENCY_MS) continue;
      const subDt = active[j].t - active[i].t;
      if (subDt < 12) continue;
      const subVx = (active[j].x - active[i].x) / subDt;
      if (Math.sign(subVx) === dir) {
        bestAbsVx = Math.max(bestAbsVx, Math.abs(subVx) * 0.88);
      }
    }
  }

  const candidateTail = active.find(
    (s, idx) => idx < active.length - 1 && lastActive.t - s.t <= 100 && lastActive.t - s.t >= 85,
  );
  const tailWindowStart =
    candidateTail ??
    active.find((s, idx) => idx < active.length - 1 && lastActive.t - s.t <= 85) ??
    active[active.length - 2];
  const tailDt = lastActive.t - tailWindowStart.t;
  if (activeDt > 95 && tailDt >= 85 && Math.abs((lastActive.x - tailWindowStart.x) / tailDt) < 0.04) {
    return 0;
  }

  const boosted = dir * bestAbsVx * FLICK_RELEASE_BOOST;
  const clamped = Math.max(
    -FLICK_MAX_VELOCITY_PX_PER_MS,
    Math.min(FLICK_MAX_VELOCITY_PX_PER_MS, boosted),
  );
  return Math.abs(clamped) >= FLICK_MIN_VELOCITY_PX_PER_MS ? clamped : 0;
}

function supportsFineHover(): boolean {
  if (typeof window === "undefined") return true;
  return matchesMediaQuery("(hover: hover) and (pointer: fine)");
}

function regionHasKeyboardFocusVisible(el: HTMLElement | null): boolean {
  if (!el) return false;
  try {
    return el.querySelector(":focus-visible") !== null;
  } catch {
    return false;
  }
}

function formatTickerPlaylistBadge(ev: TickerEvent): string | undefined {
  if (ev.type === "foundations") return "Foundations";
  if (ev.track === "speed") return "Speed";
  if (ev.track === "skill") return "Skill";
  if (ev.track === "free") return "Free";
  return undefined;
}

const getTickerExtraLabel = (subtitle: string): { badge: string | null; isMultiSpot: boolean } => {
  const moreMatch = subtitle.match(/\(\+(\d+) more (spots?|runs?)\)/i);
  const coLeadMatch = subtitle.match(/\+(\d+) co-lead/i);
  const isMultiSpot = Boolean(moreMatch && /^spots?$/i.test(moreMatch[2]));
  if (moreMatch) {
    return { badge: `+${moreMatch[1]} more`, isMultiSpot };
  }
  if (coLeadMatch) {
    return { badge: `+${coLeadMatch[1]} co-lead`, isMultiSpot: false };
  }
  return { badge: null, isMultiSpot: false };
};

export const APWLiveTicker: React.FC<APWLiveTickerProps> = ({
  onSelectSlug,
  onSelectSpot,
}) => {
  const recentEvents = useDataStore((s) => s.recentEvents);
  const bySlug = useDataStore((s) => s.bySlug);
  const isLoading = useDataStore((s) => s.isLoading);

  const openVideo = useAppStore((s) => s.openVideo);
  const isVideoModalOpen = useAppStore((s) => Boolean(s.playingVideoUrl));
  const isSearchOpen = useAppStore((s) => s.isSearchOpen);
  const isSubmitModalOpen = useAppStore((s) => s.isSubmitModalOpen);
  const isOnboardingOpen = useAppStore((s) => s.isOnboardingOpen);
  const isFoundationsModalOpen = useAppStore((s) => s.isFoundationsModalOpen);
  const isCompareOpen = useAppStore((s) => s.isCompareOpen);
  const hasRegisteredModalOpen = useHasOpenModal();
  const reducedMotion = useReducedMotion();

  const regionRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const reducedScrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const firstGroupRef = useRef<HTMLDivElement>(null);

  const singleSetWidthRef = useRef<number>(0);
  const offsetPxRef = useRef<number>(0);
  const dragSessionRef = useRef<DragSession | null>(null);
  const cruiseRafRef = useRef<number | null>(null);
  const inertiaRafRef = useRef<number | null>(null);
  const rampStartTsRef = useRef<number | null>(null);
  const postHoldTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const lastPointerDownTypeRef = useRef<string | null>(null);
  const suppressHoverUntilMoveRef = useRef<boolean>(false);
  const hoverResumeAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const resumeFromStopRef = useRef<boolean>(false);
  const windowDragCleanupRef = useRef<(() => void) | null>(null);

  const [isOffscreen, setIsOffscreen] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState<boolean>(
    () => typeof document !== "undefined" && document.visibilityState !== "visible",
  );
  const [isPointerHovering, setIsPointerHovering] = useState(false);
  const [hasKeyboardFocusVisible, setHasKeyboardFocusVisible] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isInertiaActive, setIsInertiaActive] = useState(false);
  const [isPostInteractHold, setIsPostInteractHold] = useState(false);

  const applyTrackTransform = useCallback((offsetPx: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transform = `translate3d(${-offsetPx.toFixed(2)}px, 0, 0)`;
  }, []);

  const cancelCruiseRamp = useCallback(() => {
    rampStartTsRef.current = null;
  }, []);

  const cancelInertia = useCallback(() => {
    if (inertiaRafRef.current !== null) {
      window.cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
    setIsInertiaActive(false);
  }, []);

  const clearPostHoldTimer = useCallback(() => {
    if (postHoldTimerRef.current !== null) {
      window.clearTimeout(postHoldTimerRef.current);
      postHoldTimerRef.current = null;
    }
    setIsPostInteractHold(false);
  }, []);

  const schedulePostInteractHold = useCallback((holdMs: number) => {
    if (postHoldTimerRef.current !== null) {
      window.clearTimeout(postHoldTimerRef.current);
    }
    resumeFromStopRef.current = true;
    setIsPostInteractHold(true);
    postHoldTimerRef.current = window.setTimeout(() => {
      postHoldTimerRef.current = null;
      setIsPostInteractHold(false);
    }, holdMs);
  }, []);

  const scrubTrackByPixels = useCallback(
    (pixelDeltaX: number) => {
      if (!Number.isFinite(pixelDeltaX) || pixelDeltaX === 0) return;
      if (reducedMotion) {
        if (reducedScrollRef.current) {
          reducedScrollRef.current.scrollLeft -= pixelDeltaX;
        }
        return;
      }
      const width = singleSetWidthRef.current || firstGroupRef.current?.offsetWidth || 0;
      if (width <= 0) return;
      if (singleSetWidthRef.current <= 0) {
        singleSetWidthRef.current = width;
      }
      const nextOffset = scrubMarqueeOffsetPx(offsetPxRef.current, pixelDeltaX, width);
      offsetPxRef.current = nextOffset;
      applyTrackTransform(nextOffset);
    },
    [applyTrackTransform, reducedMotion],
  );

  const startFlickInertia = useCallback(
    (initialVelocityPxPerMs: number, pointerType: string = "mouse") => {
      cancelInertia();
      cancelCruiseRamp();
      if (Math.abs(initialVelocityPxPerMs) < FLICK_MIN_VELOCITY_PX_PER_MS) {
        if (pointerType === "touch") {
          schedulePostInteractHold(TOUCH_POST_DRAG_HOLD_MS);
        }
        return;
      }
      const decayTauMs =
        pointerType === "touch" ? TOUCH_FLICK_DECAY_TAU_MS : FLICK_DECAY_TAU_MS;
      let vx = initialVelocityPxPerMs;
      let lastTs = performance.now();
      setIsInertiaActive(true);

      const step = (now: number) => {
        const dt = Math.min(48, Math.max(0, now - lastTs));
        lastTs = now;
        if (dt > 0) {
          if (reducedMotion && reducedScrollRef.current) {
            const scroller = reducedScrollRef.current;
            const prevScroll = scroller.scrollLeft;
            scroller.scrollLeft -= vx * dt;
            if (Math.abs(scroller.scrollLeft - prevScroll) < 0.25) {
              inertiaRafRef.current = null;
              setIsInertiaActive(false);
              return;
            }
          } else {
            scrubTrackByPixels(vx * dt);
          }
          vx *= Math.exp(-dt / decayTauMs);
        }
        if (Math.abs(vx) < FLICK_STOP_VELOCITY_PX_PER_MS) {
          inertiaRafRef.current = null;
          setIsInertiaActive(false);
          schedulePostInteractHold(
            pointerType === "touch" ? TOUCH_POST_DRAG_HOLD_MS : POST_FLICK_SETTLE_MS,
          );
          return;
        }
        inertiaRafRef.current = window.requestAnimationFrame(step);
      };
      inertiaRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelCruiseRamp, cancelInertia, reducedMotion, schedulePostInteractHold, scrubTrackByPixels],
  );

  useEffect(() => {
    return () => {
      windowDragCleanupRef.current?.();
      if (cruiseRafRef.current !== null) window.cancelAnimationFrame(cruiseRafRef.current);
      if (inertiaRafRef.current !== null) window.cancelAnimationFrame(inertiaRafRef.current);
      if (postHoldTimerRef.current !== null) window.clearTimeout(postHoldTimerRef.current);
      if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
    };
  }, []);

  const { items, uniqueItems, uniqueCount, entriesSignature } = useMemo<{
    items: TickerEvent[];
    uniqueItems: TickerEvent[];
    uniqueCount: number;
    entriesSignature: string;
  }>(() => {
    if (!recentEvents.length) {
      return { items: [], uniqueItems: [], uniqueCount: 0, entriesSignature: "" };
    }
    const base = recentEvents.slice(0, 20);
    let extended = [...base];
    while (extended.length > 0 && extended.length < MIN_ITEMS) {
      extended = [...extended, ...base];
    }
    const sig = base
      .map((e) => `${e.id}:${e.title}:${e.subtitle || ""}:${Boolean(e.videoUrl)}`)
      .join("|");
    return { items: extended, uniqueItems: base, uniqueCount: base.length, entriesSignature: sig };
  }, [recentEvents]);

  // Deduplicated video proof playlist across unique ticker highlights
  const tickerPlaylist = useMemo<VideoPlaylistItem[]>(() => {
    const seen = new Set<string>();
    const list: VideoPlaylistItem[] = [];
    for (const ev of uniqueItems) {
      if (!ev.videoUrl || !isSafeHttpUrl(ev.videoUrl) || seen.has(ev.videoUrl)) continue;
      seen.add(ev.videoUrl);
      list.push({
        url: ev.videoUrl,
        title: `${ev.athleteName} · ${ev.title}`,
        subtitle: ev.date,
        badge: formatTickerPlaylistBadge(ev),
      });
    }
    return list;
  }, [uniqueItems]);

  const handleOpenTickerVideo = useCallback(
    (ev: TickerEvent) => {
      if (!ev.videoUrl || !isSafeHttpUrl(ev.videoUrl)) return;
      const idx = tickerPlaylist.findIndex((p) => p.url === ev.videoUrl);
      openVideo(ev.videoUrl, `${ev.athleteName} · ${ev.title}`, {
        playlist: tickerPlaylist.length > 1 ? tickerPlaylist : undefined,
        initialIndex: idx >= 0 ? idx : 0,
      });
    },
    [openVideo, tickerPlaylist],
  );

  const isOverlayOpen =
    isVideoModalOpen ||
    isSearchOpen ||
    isSubmitModalOpen ||
    isOnboardingOpen ||
    isFoundationsModalOpen ||
    isCompareOpen ||
    hasRegisteredModalOpen;

  useEffect(() => {
    if (!isOverlayOpen && !isPageHidden) return;
    dragSessionRef.current = null;
    setIsDragging(false);
    setIsPointerHovering(false);
    setHasKeyboardFocusVisible(false);
    cancelInertia();
    clearPostHoldTimer();
  }, [cancelInertia, clearPostHoldTimer, isOverlayOpen, isPageHidden]);

  useEffect(() => {
    const handleVisibility = () => {
      setIsPageHidden(document.visibilityState !== "visible");
    };
    const handleWindowBlur = () => {
      const activeSession = dragSessionRef.current;
      dragSessionRef.current = null;
      setIsDragging(false);
      setIsPointerHovering(false);
      if (activeSession && activeSession.mode === "horizontal") {
        const now = performance.now();
        const vx = computePointerFlickVelocity(
          activeSession.samples,
          now,
          activeSession.pointerType,
        );
        if (Math.abs(vx) >= FLICK_MIN_VELOCITY_PX_PER_MS) {
          startFlickInertia(vx, activeSession.pointerType);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handleVisibility);
    window.addEventListener("blur", handleWindowBlur);

    let io: IntersectionObserver | null = null;
    const regionEl = regionRef.current;
    if (regionEl && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsOffscreen(!entry.isIntersecting);
          }
        },
        { threshold: 0 },
      );
      io.observe(regionEl);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pageshow", handleVisibility);
      window.removeEventListener("blur", handleWindowBlur);
      io?.disconnect();
    };
  }, [startFlickInertia]);

  useEffect(() => {
    singleSetWidthRef.current = 0;
    offsetPxRef.current = 0;
    applyTrackTransform(0);
  }, [applyTrackTransform, entriesSignature]);

  // Measure single-set pixel width with proportional phase preservation (sub-4px jitter ignored)
  useEffect(() => {
    if (reducedMotion || !entriesSignature) return;
    const el = firstGroupRef.current;
    if (!el) return;

    const measure = () => {
      const width = Math.round(el.getBoundingClientRect().width);
      if (width <= 0) return;
      const prevWidth = singleSetWidthRef.current;
      if (prevWidth > 0 && Math.abs(width - prevWidth) < 4) {
        return;
      }
      const progress =
        prevWidth > 0 ? wrapMarqueeOffsetPx(offsetPxRef.current, prevWidth) / prevWidth : 0;
      singleSetWidthRef.current = width;
      offsetPxRef.current = wrapMarqueeOffsetPx(progress * width, width);
      applyTrackTransform(offsetPxRef.current);
    };

    measure();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }
    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [applyTrackTransform, entriesSignature, reducedMotion]);

  const isMarqueePaused =
    reducedMotion ||
    isPageHidden ||
    isOffscreen ||
    isOverlayOpen ||
    isPointerHovering ||
    hasKeyboardFocusVisible ||
    isDragging ||
    isInertiaActive ||
    isPostInteractHold;

  const shouldAutoPlay = !reducedMotion && items.length > 0 && !isMarqueePaused;

  // Authoritative 1:1 pixel-accurate GPU translate3d cruise loop (0% CPU when paused or offscreen)
  useEffect(() => {
    if (!shouldAutoPlay || !entriesSignature) {
      if (cruiseRafRef.current !== null) {
        window.cancelAnimationFrame(cruiseRafRef.current);
        cruiseRafRef.current = null;
      }
      rampStartTsRef.current = null;
      return;
    }

    const startWithRamp = resumeFromStopRef.current;
    resumeFromStopRef.current = false;
    rampStartTsRef.current = startWithRamp ? performance.now() : null;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const width = singleSetWidthRef.current || firstGroupRef.current?.offsetWidth || 0;
      if (width > 0) {
        if (singleSetWidthRef.current <= 0) {
          singleSetWidthRef.current = width;
        }
        let speedFactor = 1;
        if (rampStartTsRef.current !== null) {
          const p = Math.min(
            1,
            Math.max(0, (now - rampStartTsRef.current) / CRUISE_RAMP_DURATION_MS),
          );
          speedFactor = 0.08 + 0.92 * (1 - (1 - p) * (1 - p));
          if (p >= 1) {
            rampStartTsRef.current = null;
          }
        }
        offsetPxRef.current = wrapMarqueeOffsetPx(
          offsetPxRef.current + SCROLL_SPEED_PX_PER_SEC * speedFactor * dtSec,
          width,
        );
        applyTrackTransform(offsetPxRef.current);
      }
      cruiseRafRef.current = window.requestAnimationFrame(tick);
    };
    cruiseRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (cruiseRafRef.current !== null) {
        window.cancelAnimationFrame(cruiseRafRef.current);
        cruiseRafRef.current = null;
      }
      rampStartTsRef.current = null;
    };
  }, [applyTrackTransform, entriesSignature, shouldAutoPlay]);

  // Horizontal trackpad/Shift+Wheel scrubbing + iOS PWA horizontal touch-drag scroll lock
  useEffect(() => {
    if (reducedMotion || !entriesSignature) return;
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 320 : 1;
      const dx = e.deltaX * modeScale;
      const dy = e.deltaY * modeScale;
      const effectiveDx =
        Math.abs(dx) >= 0.2 ? dx : e.shiftKey && Math.abs(dy) >= 0.2 ? dy : 0;
      const compareDy = Math.abs(dx) >= 0.2 ? Math.abs(dy) : 0;
      if (Math.abs(effectiveDx) < 0.2 || Math.abs(effectiveDx) <= compareDy * 1.1) {
        return;
      }
      const width = singleSetWidthRef.current || firstGroupRef.current?.offsetWidth || 0;
      if (width <= 0) return;
      e.preventDefault();
      cancelInertia();
      cancelCruiseRamp();
      suppressHoverUntilMoveRef.current = true;
      hoverResumeAnchorRef.current = { x: e.clientX, y: e.clientY };
      setIsPointerHovering(false);
      scrubTrackByPixels(-effectiveDx);
      schedulePostInteractHold(WHEEL_POST_SCRUB_HOLD_MS);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (dragSessionRef.current?.mode === "horizontal" && e.cancelable) {
        e.preventDefault();
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("touchmove", handleTouchMove);
    };
  }, [
    cancelCruiseRamp,
    cancelInertia,
    entriesSignature,
    reducedMotion,
    schedulePostInteractHold,
    scrubTrackByPixels,
  ]);

  const processDragMove = useCallback(
    (
      pointerId: number,
      pointerType: string,
      buttons: number,
      clientX: number,
      clientY: number,
      captureTarget: HTMLElement | null,
    ) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== pointerId) return;

      if (pointerType === "mouse" && (buttons & 1) === 0) {
        dragSessionRef.current = null;
        if (session.mode === "horizontal") {
          setIsDragging(false);
          const now = performance.now();
          const vx = computePointerFlickVelocity(session.samples, now, session.pointerType);
          startFlickInertia(vx, session.pointerType);
        }
        return;
      }

      const totalDx = clientX - session.startX;
      const totalDy = clientY - session.startY;

      if (session.mode === "pending") {
        const decision =
          pointerType === "touch"
            ? classifyTickerDragStep(totalDx, totalDy)
            : Math.abs(totalDx) >= DRAG_THRESHOLD_PX
              ? "horizontal"
              : "pending";
        if (decision === "vertical") {
          dragSessionRef.current = null;
          return;
        }
        if (decision === "pending") {
          return;
        }
        session.mode = "horizontal";
        session.lastX = clientX;
        suppressClickRef.current = true;
        if (suppressClickTimerRef.current !== null) {
          window.clearTimeout(suppressClickTimerRef.current);
          suppressClickTimerRef.current = null;
        }
        clearPostHoldTimer();
        setIsDragging(true);
        if (pointerType !== "touch") {
          try {
            captureTarget?.setPointerCapture?.(pointerId);
          } catch {
            // Ignore synthetic events without active pointerId
          }
        }
        scrubTrackByPixels(totalDx);
        const now = performance.now();
        const anchorStart = session.samples[0];
        const clampedStartT = anchorStart ? Math.max(anchorStart.t, now - 40) : now - 16;
        session.samples = [{ x: session.startX, t: clampedStartT }];
        recordVelocitySample(
          session.samples,
          clientX,
          now,
          pointerType === "touch" ? TOUCH_FLICK_SAMPLE_WINDOW_MS : FLICK_SAMPLE_WINDOW_MS,
        );
        return;
      }

      if (session.mode === "horizontal") {
        const stepDx = clientX - session.lastX;
        session.lastX = clientX;
        if (stepDx !== 0) {
          scrubTrackByPixels(stepDx);
          const now = performance.now();
          recordVelocitySample(
            session.samples,
            clientX,
            now,
            pointerType === "touch" ? TOUCH_FLICK_SAMPLE_WINDOW_MS : FLICK_SAMPLE_WINDOW_MS,
          );
        }
      }
    },
    [clearPostHoldTimer, scrubTrackByPixels, startFlickInertia],
  );

  const finalizeDragSession = useCallback(
    (
      pointerId: number,
      pointerType: string,
      clientX: number,
      clientY: number,
      allowFlick: boolean,
      captureTarget: HTMLElement | null,
    ) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== pointerId) return;
      dragSessionRef.current = null;

      if (session.mode === "horizontal") {
        if (pointerType !== "touch") {
          try {
            if (captureTarget?.hasPointerCapture?.(pointerId)) {
              captureTarget.releasePointerCapture(pointerId);
            }
          } catch {
            // Ignore if pointer capture already released
          }
        }
        setIsDragging(false);
        const now = performance.now();
        const vx = allowFlick
          ? computePointerFlickVelocity(session.samples, now, session.pointerType)
          : 0;
        const isThrow = Math.abs(vx) >= FLICK_MIN_VELOCITY_PX_PER_MS;

        if (pointerType === "mouse" && regionRef.current) {
          const rect = regionRef.current.getBoundingClientRect();
          const inside =
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom;
          if (isThrow) {
            suppressHoverUntilMoveRef.current = true;
            hoverResumeAnchorRef.current = { x: clientX, y: clientY };
            setIsPointerHovering(false);
          } else {
            suppressHoverUntilMoveRef.current = false;
            hoverResumeAnchorRef.current = null;
            setIsPointerHovering(inside && supportsFineHover());
          }
        }

        suppressClickRef.current = true;
        if (suppressClickTimerRef.current !== null) {
          window.clearTimeout(suppressClickTimerRef.current);
        }
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressClickRef.current = false;
          suppressClickTimerRef.current = null;
        }, 80);

        if (allowFlick) {
          startFlickInertia(vx, session.pointerType);
        } else if (session.pointerType === "touch") {
          schedulePostInteractHold(TOUCH_POST_DRAG_HOLD_MS);
        }
      }
    },
    [schedulePostInteractHold, startFlickInertia],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!e.isPrimary) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (reducedMotion && e.pointerType === "touch") return;
      if (
        e.pointerType === "touch" &&
        dragSessionRef.current &&
        dragSessionRef.current.pointerType === "touch"
      ) {
        return;
      }

      lastPointerDownTypeRef.current = e.pointerType;
      suppressHoverUntilMoveRef.current = false;
      hoverResumeAnchorRef.current = null;

      if (inertiaRafRef.current !== null) {
        cancelInertia();
      }
      cancelCruiseRamp();
      windowDragCleanupRef.current?.();

      const captureEl = e.currentTarget;
      const trackedPointerId = e.pointerId;
      const now = performance.now();
      dragSessionRef.current = {
        pointerId: trackedPointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        mode: "pending",
        samples: [{ x: e.clientX, t: now }],
      };

      if (typeof window !== "undefined" && e.pointerType !== "touch") {
        const cleanup = () => {
          window.removeEventListener("pointermove", onWinMove);
          window.removeEventListener("pointerup", onWinUp);
          window.removeEventListener("pointercancel", onWinCancel);
          if (windowDragCleanupRef.current === cleanup) {
            windowDragCleanupRef.current = null;
          }
        };
        const onWinMove = (ev: PointerEvent) => {
          if (ev.pointerId !== trackedPointerId) return;
          if (!dragSessionRef.current) {
            cleanup();
            return;
          }
          processDragMove(
            ev.pointerId,
            ev.pointerType,
            ev.buttons,
            ev.clientX,
            ev.clientY,
            captureEl,
          );
        };
        const onWinUp = (ev: PointerEvent) => {
          if (ev.pointerId !== trackedPointerId) return;
          cleanup();
          finalizeDragSession(
            ev.pointerId,
            ev.pointerType,
            ev.clientX,
            ev.clientY,
            true,
            captureEl,
          );
        };
        const onWinCancel = (ev: PointerEvent) => {
          if (ev.pointerId !== trackedPointerId) return;
          cleanup();
          finalizeDragSession(
            ev.pointerId,
            ev.pointerType,
            ev.clientX,
            ev.clientY,
            false,
            captureEl,
          );
        };
        window.addEventListener("pointermove", onWinMove);
        window.addEventListener("pointerup", onWinUp);
        window.addEventListener("pointercancel", onWinCancel);
        windowDragCleanupRef.current = cleanup;
      }
    },
    [cancelCruiseRamp, cancelInertia, finalizeDragSession, processDragMove, reducedMotion],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse" && !dragSessionRef.current && suppressHoverUntilMoveRef.current) {
        const anchor = hoverResumeAnchorRef.current;
        const movedEnough =
          !anchor || Math.hypot(e.clientX - anchor.x, e.clientY - anchor.y) >= 8;
        if (
          movedEnough &&
          inertiaRafRef.current === null &&
          postHoldTimerRef.current === null &&
          rampStartTsRef.current === null
        ) {
          suppressHoverUntilMoveRef.current = false;
          hoverResumeAnchorRef.current = null;
          if (supportsFineHover()) {
            setIsPointerHovering(true);
          }
        }
      }
      if (!dragSessionRef.current || dragSessionRef.current.pointerId !== e.pointerId) return;
      processDragMove(
        e.pointerId,
        e.pointerType,
        e.buttons,
        e.clientX,
        e.clientY,
        e.currentTarget,
      );
    },
    [processDragMove],
  );

  const finishPointerGesture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, allowFlick: boolean) => {
      windowDragCleanupRef.current?.();
      finalizeDragSession(
        e.pointerId,
        e.pointerType,
        e.clientX,
        e.clientY,
        allowFlick,
        e.currentTarget,
      );
    },
    [finalizeDragSession],
  );

  const handleRegionClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = null;
    }
    e.preventDefault();
    e.stopPropagation();
  }, []);

  if (!items.length) {
    if (!isLoading) return null;
    return (
      <div
        ref={regionRef}
        aria-hidden="true"
        className="w-full h-11 border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90"
      />
    );
  }

  const renderEventItem = (ev: TickerEvent, suffix: string, idx: number, isFillerDuplicate: boolean) => {
    const athlete = bySlug[ev.athleteSlug];
    const trackBadge = athlete ? getTrackLevelBadge(athlete, ev.track) : null;
    const milestoneLevel = getEventMilestoneLevel(ev);
    const milestoneCfg = milestoneLevel ? getLevelConfig(milestoneLevel) : null;
    const isSpotEvent = ev.type === "spot";
    const { badge: extraBadge, isMultiSpot } = getTickerExtraLabel(ev.subtitle || "");
    const hasVideo = Boolean(ev.videoUrl && isSafeHttpUrl(ev.videoUrl));

    return (
      <div
        key={`${ev.id}-${suffix}-${idx}`}
        aria-hidden={isFillerDuplicate || undefined}
        className="inline-flex items-center h-11 shrink-0 text-xs leading-none whitespace-nowrap"
      >
        <button
          type="button"
          tabIndex={isFillerDuplicate ? -1 : 0}
          onMouseEnter={() => {
            if (!isSpotEvent || !ev.spotId) prefetchAthleteDetail(ev.athleteSlug);
          }}
          onMouseLeave={() => {
            if (!isSpotEvent || !ev.spotId) cancelPrefetchAthleteDetail(ev.athleteSlug);
          }}
          onFocus={() => {
            if (!isSpotEvent || !ev.spotId) prefetchAthleteDetail(ev.athleteSlug);
          }}
          onBlur={() => {
            if (!isSpotEvent || !ev.spotId) cancelPrefetchAthleteDetail(ev.athleteSlug);
          }}
          onClick={() => {
            if (lastPointerDownTypeRef.current && typeof document !== "undefined") {
              (document.activeElement as HTMLElement | null)?.blur?.();
            }
            if (isSpotEvent && ev.spotId && onSelectSpot) {
              onSelectSpot(ev.spotId, { setterSlug: ev.athleteSlug, isMultiSpot });
            } else {
              onSelectSlug(ev.athleteSlug, isSpotEvent ? "setters" : undefined);
            }
          }}
          className={cn(
            "inline-flex items-center gap-2 min-h-[44px] h-11 pl-4 text-xs leading-none whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer",
            hasVideo ? "pr-1.5" : "pr-3",
          )}
        >
          <span className="font-mono text-xs leading-none tabular-nums text-zinc-500 dark:text-zinc-400">
            {ev.date}
          </span>
          <span className="font-medium leading-none text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-[0.35em]">
            {ev.athleteFlag && (
              <span className="emoji-font text-xs leading-none">
                {formatEntityFlags(ev.athleteFlag)}
              </span>
            )}
            <span>{ev.athleteName}</span>
            {!isSpotEvent && !milestoneCfg && trackBadge && (
              <span
                className="inline-flex items-center"
                title={`${trackBadge.trackLabel}: ${trackBadge.config.label} (LVL ${trackBadge.level})`}
              >
                <LevelMark level={trackBadge.level} size="xs" />
              </span>
            )}
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600 leading-none">
            ·
          </span>
          {milestoneCfg && milestoneLevel ? (
            <span
              className={cn(
                "font-semibold leading-none inline-flex items-center gap-1.5",
                milestoneCfg.textColor,
              )}
            >
              <LevelMark level={milestoneLevel} size="xs" />
              <span>{ev.title}</span>
            </span>
          ) : ev.type === "foundations" ? (
            <span className="font-semibold leading-none text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
              <FoundationsMark size="xs" />
              <span>{ev.title}</span>
            </span>
          ) : isSpotEvent ? (
            <span
              className={cn(
                "font-semibold leading-none inline-flex items-center gap-1.5",
                ev.track === "skill"
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-orange-600 dark:text-orange-400",
              )}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{ev.title}</span>
            </span>
          ) : (
            <span className="leading-none">{ev.title}</span>
          )}
          {extraBadge && (
            <span className="text-xs leading-none tabular-nums text-zinc-500 dark:text-zinc-400">
              {extraBadge}
            </span>
          )}
        </button>

        {hasVideo && ev.videoUrl && (
          <button
            type="button"
            tabIndex={isFillerDuplicate ? -1 : 0}
            onClick={(e) => {
              e.stopPropagation();
              if (lastPointerDownTypeRef.current && typeof document !== "undefined") {
                (document.activeElement as HTMLElement | null)?.blur?.();
              }
              handleOpenTickerVideo(ev);
            }}
            aria-label={`Watch video proof for ${ev.athleteName} — ${ev.title}`}
            title="Watch video proof"
            className="inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] h-11 px-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
              ·
            </span>
            <Play className="w-3 h-3 fill-current shrink-0" aria-hidden="true" />
          </button>
        )}

        <span aria-hidden="true" className="pr-1 text-zinc-200 dark:text-zinc-700 leading-none select-none">
          /
        </span>
      </div>
    );
  };

  const renderGroup = (suffix: string, duplicate: boolean) => (
    <div
      ref={duplicate ? undefined : firstGroupRef}
      aria-hidden={duplicate || undefined}
      className="flex items-center h-11 shrink-0"
    >
      {items.map((ev, idx) => renderEventItem(ev, suffix, idx, duplicate || idx >= uniqueCount))}
    </div>
  );

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="Recent public progression activity"
      data-paused={isMarqueePaused ? "true" : "false"}
      data-dragging={isDragging ? "true" : "false"}
      onClickCapture={handleRegionClickCapture}
      onKeyDownCapture={() => {
        lastPointerDownTypeRef.current = null;
      }}
      onDragStart={(e) => {
        e.preventDefault();
      }}
      onPointerEnter={(e) => {
        if (
          e.pointerType === "mouse" &&
          !suppressHoverUntilMoveRef.current &&
          inertiaRafRef.current === null &&
          postHoldTimerRef.current === null &&
          rampStartTsRef.current === null &&
          supportsFineHover()
        ) {
          setIsPointerHovering(true);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          if (
            inertiaRafRef.current === null &&
            postHoldTimerRef.current === null &&
            rampStartTsRef.current === null
          ) {
            suppressHoverUntilMoveRef.current = false;
            hoverResumeAnchorRef.current = null;
          }
          setIsPointerHovering(false);
        }
      }}
      onFocus={() => {
        setHasKeyboardFocusVisible(regionHasKeyboardFocusVisible(regionRef.current));
      }}
      onBlur={() => {
        queueMicrotask(() => {
          setHasKeyboardFocusVisible(regionHasKeyboardFocusVisible(regionRef.current));
        });
      }}
      className="apw-marquee-root w-full h-11 flex items-center border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-zinc-950/90 overflow-clip"
    >
      <div className="w-full h-11 overflow-clip ticker-edge-mask flex items-center">
        {reducedMotion ? (
          <div
            ref={reducedScrollRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishPointerGesture(e, true)}
            onPointerCancel={(e) => finishPointerGesture(e, false)}
            onLostPointerCapture={(e) => {
              if (e.pointerType === "mouse" && (e.buttons & 1) === 1) return;
              finishPointerGesture(e, e.pointerType !== "touch");
            }}
            className="apw-marquee-viewport w-full h-11 flex items-center overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar touch-pan-x px-2"
          >
            <div className="flex items-center h-11 w-max whitespace-nowrap">
              {uniqueItems.map((ev, idx) => renderEventItem(ev, "rm", idx, false))}
            </div>
          </div>
        ) : (
          <div
            ref={viewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishPointerGesture(e, true)}
            onPointerCancel={(e) => finishPointerGesture(e, false)}
            onLostPointerCapture={(e) => {
              if (e.pointerType === "mouse" && (e.buttons & 1) === 1) return;
              finishPointerGesture(e, e.pointerType !== "touch");
            }}
            className="apw-marquee-viewport w-full h-11 flex items-center overflow-clip touch-pan-y"
          >
            <div ref={trackRef} className="apw-marquee-track items-center h-11">
              {renderGroup("a", false)}
              {renderGroup("b", true)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
