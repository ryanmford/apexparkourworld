import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useModalHistoryEntry } from "../../../hooks/useModalBehavior";
import { MOBILE_DRAWER_SHEET_MAX_PX, useSwipeSheet } from "../../../hooks/useSwipeSheet";
import { cn } from "../../../lib/cn";

interface APWMapSheetProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  /** Optional desktop floating panel width class (defaults to `md:w-[384px]`). */
  desktopWidthClass?: string;
  /** Optional panel height/position classes (defaults to standard map drawer sheet geometry). */
  panelClassName?: string;
  /** When true, pushes a Back-button history slot for non-URL drawers (e.g. StackedSpotPicker). */
  syncHistory?: boolean;
  /** When this key changes while open (e.g. switching spots), resets scroll to top and re-focuses panel. */
  focusKey?: string;
  /** Optional header node rendered inside the `touch-none` swipe handle zone. */
  header?: React.ReactNode;
  /** Scrollable body content. */
  children: React.ReactNode;
  /** Optional pinned footer below the scrollable area. */
  footer?: React.ReactNode;
  /** Optional ref to attach to the scroll container. */
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  /** Optional className for the scrollable body wrapper. */
  bodyClassName?: string;
}

/**
 * Unified responsive map sheet primitive (mobile bottom sheet <768px with handle-only
 * swipe-to-dismiss, floating card panel on desktop md+), shared by all map inspector drawers.
 */
export const APWMapSheet: React.FC<APWMapSheetProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  desktopWidthClass = "md:w-[384px]",
  panelClassName,
  syncHistory = false,
  focusKey,
  header,
  children,
  footer,
  scrollContainerRef,
  bodyClassName,
}) => {
  const historyId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const internalScrollRef = useRef<HTMLDivElement>(null);
  const scrollRef = scrollContainerRef ?? internalScrollRef;
  const openerRef = useRef<HTMLElement | null>(null);

  useModalHistoryEntry(isOpen && syncHistory, historyId, onClose, { kind: "shell" });

  const swipeHandlers = useSwipeSheet({
    panelRef,
    scrollRef,
    enabled: isOpen,
    handleOnly: true,
    maxWidthPx: MOBILE_DRAWER_SHEET_MAX_PX,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: onClose,
  });

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (openerRef.current && openerRef.current.isConnected) {
        openerRef.current.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || focusKey === undefined) return;
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    panelRef.current?.focus({ preventScroll: true });
  }, [focusKey, isOpen, scrollRef]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={ariaLabel}
      {...swipeHandlers}
      className={cn(
        "apw-sheet-in fixed inset-x-0 bottom-0 md:inset-x-auto md:left-4 md:bottom-4 z-50",
        desktopWidthClass,
        "max-h-[72dvh] md:max-h-[calc(100dvh-12.5rem-var(--safe-top))]",
        "rounded-t-2xl md:rounded-2xl border-t md:border border-zinc-200 dark:border-white/12",
        "bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl shadow-black/25 dark:shadow-black/70",
        "flex flex-col overflow-hidden focus:outline-none",
        panelClassName,
      )}
    >
      <div
        data-swipe-handle="true"
        data-apw-no-page-zoom="true"
        className={cn("shrink-0 touch-none", !header && "md:hidden")}
      >
        <div className="md:hidden flex justify-center pt-2.5 pb-1.5" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>
        {header}
      </div>

      <div
        ref={scrollRef}
        data-apw-allow-page-zoom="true"
        className={cn(
          "flex-1 overflow-y-auto overscroll-contain",
          bodyClassName,
        )}
      >
        {children}
      </div>

      {footer}
    </aside>,
    document.body,
  );
};
