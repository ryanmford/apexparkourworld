import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, CornerUpLeft, CornerUpRight, Share2, X } from "lucide-react";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { copyTextWithFallback } from "../../lib/apw-utils";

interface APWBaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  canBack?: boolean;
  canForward?: boolean;
  onBack?: () => void;
  onForward?: () => void;
  historyKey?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export const APWBaseModal: React.FC<APWBaseModalProps> = ({
  isOpen,
  onClose,
  title,
  canBack = false,
  canForward = false,
  onBack,
  onForward,
  historyKey,
  headerActions,
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
  const [isScrolled, setIsScrolled] = useState(false);

  // Mobile swipe-to-dismiss gesture refs (zero React re-renders during drag)
  const dragYRef = useRef(0);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    active: boolean;
    fromBody: boolean;
  } | null>(null);

  useModalBehavior(isOpen, onClose, dialogRef, { allowGlobalSearch: true });

  useEffect(() => {
    if (shareState === "idle") return;
    const t = window.setTimeout(() => setShareState("idle"), 2000);
    return () => window.clearTimeout(t);
  }, [shareState]);

  useLayoutEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setIsScrolled(false);
      dragYRef.current = 0;
      dragStartRef.current = null;
      if (dialogRef.current) {
        dialogRef.current.style.transform = "";
        dialogRef.current.style.transition = "";
      }
      if (backdropRef.current) {
        backdropRef.current.style.opacity = "";
        backdropRef.current.style.transition = "";
      }
    }
  }, [isOpen, historyKey]);

  // Non-passive body touchmove listener so iOS Safari does not rubber-band while dragging sheet down
  useEffect(() => {
    const el = scrollRef.current;
    if (!isOpen || !el) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      const start = dragStartRef.current;
      if (!start || !start.fromBody || !dialogRef.current) return;
      const touch = e.touches[0];
      if (!touch) return;
      const deltaY = touch.clientY - start.y;
      const deltaX = touch.clientX - start.x;
      if (!start.active) {
        if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 6) {
          dragStartRef.current = null;
          return;
        }
        if (deltaY < 0 || el.scrollTop > 0) {
          dragStartRef.current = null;
          return;
        }
        if (deltaY < 8) return;
        start.active = true;
        dialogRef.current.style.transition = "none";
        if (backdropRef.current) backdropRef.current.style.transition = "none";
      }
      if (e.cancelable) e.preventDefault();
      const clamped = deltaY > 0 ? Math.min(deltaY, 360) : 0;
      dragYRef.current = clamped;
      dialogRef.current.style.transform = `translate3d(0, ${clamped}px, 0)`;
      if (backdropRef.current) {
        backdropRef.current.style.opacity = String(Math.max(0.15, 1 - clamped / 360));
      }
    };
    el.addEventListener("touchmove", onNativeTouchMove, { passive: false });
    return () => el.removeEventListener("touchmove", onNativeTouchMove);
  }, [isOpen, historyKey]);

  if (!isOpen) return null;

  const handleShare = async () => {
    const url = window.location.href;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: `${title} | APEX PARKOUR WORLD`, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    const copied = await copyTextWithFallback(url);
    setShareState(copied ? "copied" : "failed");
  };

  const beginTouch = (e: React.TouchEvent<HTMLDivElement>, fromBody: boolean) => {
    if (window.innerWidth >= 640) return;
    if (fromBody && scrollRef.current && scrollRef.current.scrollTop > 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea")) return;
    const touch = e.touches[0];
    if (!touch) return;
    dragYRef.current = 0;
    dragStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: performance.now(),
      active: false,
      fromBody,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.fromBody || !dialogRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    const deltaY = touch.clientY - start.y;
    const deltaX = touch.clientX - start.x;
    if (!start.active) {
      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 6) {
        dragStartRef.current = null;
        return;
      }
      if (deltaY < 8) return;
      start.active = true;
      dialogRef.current.style.transition = "none";
      if (backdropRef.current) backdropRef.current.style.transition = "none";
    }
    const clamped = deltaY > 0 ? Math.min(deltaY, 360) : 0;
    dragYRef.current = clamped;
    dialogRef.current.style.transform = `translate3d(0, ${clamped}px, 0)`;
    if (backdropRef.current) {
      backdropRef.current.style.opacity = String(Math.max(0.15, 1 - clamped / 360));
    }
  };

  const handleTouchEnd = () => {
    const start = dragStartRef.current;
    if (!start) return;
    const finalDragY = dragYRef.current;
    const elapsed = Math.max(1, performance.now() - start.time);
    const velocity = finalDragY / elapsed;
    const shouldDismiss = start.active && (finalDragY > 90 || (finalDragY > 36 && velocity > 0.45));
    dragStartRef.current = null;
    dragYRef.current = 0;

    if (shouldDismiss) {
      if (dialogRef.current) {
        dialogRef.current.style.transform = "";
        dialogRef.current.style.transition = "";
      }
      if (backdropRef.current) {
        backdropRef.current.style.opacity = "";
        backdropRef.current.style.transition = "";
      }
      onClose();
    } else if (start.active && dialogRef.current) {
      dialogRef.current.style.transition = "transform 200ms cubic-bezier(0.16, 1, 0.3, 1)";
      dialogRef.current.style.transform = "translate3d(0, 0, 0)";
      if (backdropRef.current) {
        backdropRef.current.style.transition = "opacity 200ms ease-out";
        backdropRef.current.style.opacity = "1";
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        ref={backdropRef}
        className="apw-backdrop-in absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="apw-sheet-in relative w-full sm:max-w-3xl max-h-[92dvh] sm:max-h-[88dvh] rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden outline-none"
      >
        {/* Mobile Bottom Sheet Swipe-to-Dismiss Handle + Header */}
        <div
          onTouchStart={(e) => beginTouch(e, false)}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="shrink-0 touch-none"
        >
          <div className="sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <div className="w-10 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div
            className={`flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 sm:py-3 border-b bg-white/95 dark:bg-zinc-950/95 transition-colors duration-150 ${
              isScrolled ? "border-zinc-200 dark:border-white/10" : "border-transparent"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {(canBack || canForward) && (
                <div className="flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    disabled={!canBack}
                    onClick={onBack}
                    aria-label="Previous profile"
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <CornerUpLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!canForward}
                    onClick={onForward}
                    aria-label="Next profile"
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <CornerUpRight className="w-4 h-4" />
                  </button>
                </div>
              )}
              <span
                className={`font-display text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate transition-opacity duration-150 ${
                  isScrolled ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                {title}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {headerActions}
              <button
                type="button"
                onClick={handleShare}
                title="Share public profile link"
                aria-label="Share public profile link"
                className="min-h-[44px] min-w-[44px] sm:min-w-0 px-3 sm:px-3.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {shareState === "copied" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : shareState === "failed" ? (
                  <span className="text-amber-600 dark:text-amber-400">Copy URL from bar</span>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Share</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          ref={scrollRef}
          onTouchStart={(e) => beginTouch(e, true)}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onScroll={(e) => {
            const next = e.currentTarget.scrollTop > 44;
            if (next !== isScrolled) setIsScrolled(next);
          }}
          className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 pt-1 pb-[calc(2.5rem+var(--safe-bottom))]"
        >
          {children}
        </div>
      </div>
    </div>
  );
};
