import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, CornerUpLeft, CornerUpRight, Share, X } from "lucide-react";
import {
  cancelPrefetchAthleteDetail,
  prefetchAthleteDetail,
} from "../../hooks/useAPWData";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { MOBILE_MODAL_SHEET_MAX_PX, useSwipeSheet } from "../../hooks/useSwipeSheet";
import { useShareAction } from "../../hooks/useShareAction";
import { useVisualViewportMaxHeight } from "../../hooks/useVisualViewportMaxHeight";
import { useAppStore } from "../../store/useAppStore";

interface APWBaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  titlePrefix?: React.ReactNode;
  canBack?: boolean;
  canForward?: boolean;
  prevSlug?: string;
  nextSlug?: string;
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
  titlePrefix,
  canBack = false,
  canForward = false,
  prevSlug,
  nextSlug,
  onBack,
  onForward,
  historyKey,
  headerActions,
  children,
}) => {
  const titleId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const { status: shareState, triggerShare } = useShareAction();
  const [isScrolled, setIsScrolled] = useState(false);

  useModalBehavior(isOpen, onClose, dialogRef, {
    allowGlobalSearch: true,
    topChrome: "inspector",
  });
  useVisualViewportMaxHeight(isOpen, dialogRef, "--apw-base-vvh", {
    bottomGapPx: 16,
    minHeightPx: 240,
    edgeToEdge: true,
  });

  const swipeHandlers = useSwipeSheet({
    panelRef: dialogRef,
    scrollRef,
    backdropRef,
    enabled: isOpen,
    handleOnly: true,
    maxWidthPx: MOBILE_MODAL_SHEET_MAX_PX,
    dismissDistancePx: 95,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: onClose,
  });

  useLayoutEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setIsScrolled(false);
    }
  }, [isOpen, historyKey]);

  useEffect(() => {
    if (!isOpen || (!canBack && !canForward)) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      const appState = useAppStore.getState();
      if (
        appState.playingVideoUrl ||
        appState.isSearchOpen ||
        appState.isSubmitModalOpen ||
        appState.isOnboardingOpen ||
        appState.isFoundationsModalOpen
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && canBack && onBack) {
        e.preventDefault();
        onBack();
      } else if (e.key === "ArrowRight" && canForward && onForward) {
        e.preventDefault();
        onForward();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canBack, canForward, isOpen, onBack, onForward]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleShare = () => {
    void triggerShare({
      title: `${title} | APEX PARKOUR WORLD`,
      url: window.location.href,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center pt-[max(0.75rem,calc(var(--safe-top)+0.5rem))] px-0 pb-0 sm:p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={backdropRef}
        data-apw-no-page-zoom="true"
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/75 sm:bg-black/65 sm:backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...swipeHandlers}
        className="apw-sheet-in relative w-full sm:max-w-3xl mb-[var(--apw-base-vvh-bottom,0px)] sm:mb-0 max-h-[min(100%,92dvh,var(--apw-base-vvh,92dvh))] sm:max-h-[min(100%,88dvh,var(--apw-base-vvh,88dvh))] rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden outline-none"
      >
        {/* Mobile Bottom Sheet Swipe-to-Dismiss Handle + Header */}
        <div data-swipe-handle="true" data-apw-no-page-zoom="true" className="shrink-0 touch-none">
          <div className="sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div
            className={`flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 sm:py-3 border-b bg-white/95 dark:bg-zinc-950/95 transition-colors duration-150 ${
              isScrolled ? "border-zinc-200 dark:border-white/[0.08]" : "border-transparent"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {(canBack || canForward) && (
                <div className="flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    disabled={!canBack}
                    onClick={onBack}
                    onMouseEnter={() => {
                      if (prevSlug) prefetchAthleteDetail(prevSlug);
                    }}
                    onMouseLeave={() => {
                      if (prevSlug) cancelPrefetchAthleteDetail(prevSlug);
                    }}
                    onFocus={() => {
                      if (prevSlug) prefetchAthleteDetail(prevSlug);
                    }}
                    onBlur={() => {
                      if (prevSlug) cancelPrefetchAthleteDetail(prevSlug);
                    }}
                    title="Previous profile (Alt+←)"
                    aria-label="Previous profile"
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <CornerUpLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!canForward}
                    onClick={onForward}
                    onMouseEnter={() => {
                      if (nextSlug) prefetchAthleteDetail(nextSlug);
                    }}
                    onMouseLeave={() => {
                      if (nextSlug) cancelPrefetchAthleteDetail(nextSlug);
                    }}
                    onFocus={() => {
                      if (nextSlug) prefetchAthleteDetail(nextSlug);
                    }}
                    onBlur={() => {
                      if (nextSlug) cancelPrefetchAthleteDetail(nextSlug);
                    }}
                    title="Next profile (Alt+→)"
                    aria-label="Next profile"
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <CornerUpRight className="w-4 h-4" />
                  </button>
                </div>
              )}
              <div
                className={`flex items-center gap-1.5 min-w-0 transition-opacity duration-150 ${
                  isScrolled ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                {titlePrefix && (
                  <span
                    aria-hidden="true"
                    className="emoji-font text-base leading-none tracking-normal shrink-0"
                  >
                    {titlePrefix}
                  </span>
                )}
                <span
                  id={titleId}
                  className="font-display text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100 truncate"
                >
                  {title}
                </span>
              </div>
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
                {shareState === "copied" || shareState === "shared" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{shareState === "shared" ? "Shared" : "Copied"}</span>
                  </>
                ) : shareState === "failed" ? (
                  <span className="text-amber-600 dark:text-amber-400">Copy URL from bar</span>
                ) : (
                  <>
                    <Share className="w-3.5 h-3.5" />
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
          onScroll={(e) => {
            const next = e.currentTarget.scrollTop > 44;
            if (next !== isScrolled) setIsScrolled(next);
          }}
          className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 pt-1 pb-[calc(2.5rem+var(--safe-bottom))]"
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
};
