import React, { useCallback, useEffect, useId, useRef } from "react";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { useSwipeSheet } from "../../hooks/useSwipeSheet";
import { cn } from "../../lib/apw-utils";

interface APWModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  zLayer?: "dialog" | "overlay";
  maxWidthClass?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

export const APWModalShell: React.FC<APWModalShellProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  zLayer = "dialog",
  maxWidthClass = "max-w-md",
  panelClassName,
  children,
}) => {
  const modalHistoryId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const pushedHistoryRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleClose = useCallback(() => {
    const isTopModalEntry =
      typeof window !== "undefined" &&
      window.history.state?.apwModalShell === modalHistoryId &&
      window.history.state?.apwVideoModal !== true;
    if (pushedHistoryRef.current && isTopModalEntry) {
      pushedHistoryRef.current = false;
      onCloseRef.current();
      window.history.back();
      return;
    }
    pushedHistoryRef.current = false;
    onCloseRef.current();
  }, [modalHistoryId]);

  useModalBehavior(isOpen, handleClose, dialogRef);

  // Intercept hardware/browser Back button so Back dismisses only the topmost modal in a stack
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const prevState =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};
    const prevStack: string[] = Array.isArray(prevState.apwModalStack)
      ? (prevState.apwModalStack as unknown[]).filter((id): id is string => typeof id === "string")
      : [];
    const nextStack = [...prevStack.filter((id) => id !== modalHistoryId), modalHistoryId];
    window.history.pushState(
      { ...prevState, apwModalShell: modalHistoryId, apwModalStack: nextStack },
      "",
    );
    pushedHistoryRef.current = true;

    const handlePopState = () => {
      if (!pushedHistoryRef.current) return;
      const activeStack = Array.isArray(window.history.state?.apwModalStack)
        ? window.history.state.apwModalStack
        : [];
      if (activeStack.includes(modalHistoryId)) return;
      pushedHistoryRef.current = false;
      onCloseRef.current();
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (
        pushedHistoryRef.current &&
        window.history.state?.apwModalShell === modalHistoryId &&
        window.history.state?.apwVideoModal !== true
      ) {
        pushedHistoryRef.current = false;
        window.history.back();
      } else {
        pushedHistoryRef.current = false;
      }
    };
  }, [isOpen, modalHistoryId]);

  const swipeHandlers = useSwipeSheet({
    panelRef: dialogRef,
    scrollRef,
    backdropRef,
    enabled: isOpen,
    maxWidthPx: 768,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: handleClose,
  });

  if (!isOpen) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden",
        zLayer === "overlay" ? "z-[150]" : "z-[140]",
      )}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        ref={backdropRef}
        onClick={handleClose}
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/75 sm:bg-black/65 sm:backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...swipeHandlers}
        className={cn(
          "apw-sheet-in relative w-full max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)] flex flex-col rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden outline-none",
          maxWidthClass,
          panelClassName,
        )}
      >
        <div
          data-swipe-handle="true"
          className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0 touch-none"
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
};
