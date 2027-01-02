import React, { useCallback, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useModalBehavior, useModalHistoryEntry } from "../../hooks/useModalBehavior";
import { MOBILE_MODAL_SHEET_MAX_PX, useSwipeSheet } from "../../hooks/useSwipeSheet";
import { useVisualViewportMaxHeight } from "../../hooks/useVisualViewportMaxHeight";
import { cn } from "../../lib/cn";

interface APWModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  ariaLabelledBy?: string;
  preventDismiss?: boolean;
  onPreventedDismiss?: () => void;
  zLayer?: "dialog" | "overlay";
  maxWidthClass?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

export const APWModalShell: React.FC<APWModalShellProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  preventDismiss = false,
  onPreventedDismiss,
  zLayer = "dialog",
  maxWidthClass = "max-w-md",
  panelClassName,
  children,
}) => {
  const modalHistoryId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  const requestDismiss = useCallback(() => {
    if (preventDismiss) {
      onPreventedDismiss?.();
      return;
    }
    onClose();
  }, [onClose, onPreventedDismiss, preventDismiss]);

  useModalBehavior(isOpen, onClose, dialogRef, {
    preventDismiss,
    onPreventedDismiss,
    topChrome: "scrim",
  });

  useModalHistoryEntry(isOpen, modalHistoryId, onClose, {
    kind: "shell",
    preventDismiss,
    onPreventedDismiss,
  });

  useVisualViewportMaxHeight(isOpen, dialogRef, "--apw-modal-vvh", {
    bottomGapPx: 16,
    minHeightPx: 240,
    edgeToEdge: true,
  });

  const swipeHandlers = useSwipeSheet({
    panelRef: dialogRef,
    scrollRef,
    backdropRef,
    enabled: isOpen,
    preventDismiss,
    handleOnly: true,
    maxWidthPx: MOBILE_MODAL_SHEET_MAX_PX,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: requestDismiss,
  });

  if (!isOpen) return null;

  const modalNode = (
    <div
      className={cn(
        "fixed inset-0 flex items-end sm:items-center justify-center pt-[max(0.75rem,calc(var(--safe-top)+0.5rem))] px-0 pb-0 sm:p-4 overflow-hidden",
        zLayer === "overlay" ? "z-[150]" : "z-[140]",
      )}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabelledBy ? undefined : ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      <div
        ref={backdropRef}
        data-apw-no-page-zoom="true"
        onClick={requestDismiss}
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/75 sm:bg-black/65 sm:backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...swipeHandlers}
        className={cn(
          "apw-sheet-in relative w-full mb-[var(--apw-modal-vvh-bottom,0px)] sm:mb-0 max-h-[min(100%,92dvh,var(--apw-modal-vvh,92dvh))] sm:max-h-[min(100%,calc(100dvh-2rem),var(--apw-modal-vvh,calc(100dvh-2rem)))] flex flex-col rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden outline-none",
          maxWidthClass,
          panelClassName,
        )}
      >
        <div
          data-swipe-handle="true"
          data-apw-no-page-zoom="true"
          className="sm:hidden flex justify-center pt-3 pb-2 shrink-0 touch-none"
          aria-hidden="true"
        >
          <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain pb-[var(--safe-bottom)] sm:pb-0"
        >
          {children}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" && document.body
    ? createPortal(modalNode, document.body)
    : modalNode;
};
