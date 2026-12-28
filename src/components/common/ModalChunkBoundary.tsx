import React, { useRef } from "react";
import { RotateCcw, WifiOff, X } from "lucide-react";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { bumpLazyRetryEpoch } from "../../lib/pwa-reload-guard";

interface ModalChunkErrorBoundaryProps {
  modalKey: string;
  isOpen: boolean;
  /** Keeps healthy loaded children mounted when closed without trapping an error overlay open. */
  keepMountedWhenClosed?: boolean;
  onDismiss: () => void;
  children: React.ReactNode;
}

interface ModalChunkErrorBoundaryState {
  hasError: boolean;
  retryCount: number;
}

interface ModalChunkErrorDialogProps {
  isOffline: boolean;
  onDismiss: () => void;
  onRetry: () => void;
}

const ModalChunkErrorDialog: React.FC<ModalChunkErrorDialogProps> = ({
  isOffline,
  onDismiss,
  onRetry,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalBehavior(true, onDismiss, panelRef);

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-apw-no-page-zoom="true"
      aria-label={isOffline ? "Offline — panel not cached yet" : "Connection interrupted"}
      onClick={onDismiss}
      className="apw-backdrop-in touch-none fixed inset-0 z-[270] flex items-center justify-center p-4 bg-black/45 dark:bg-black/75 sm:backdrop-blur-xs"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="apw-dialog-in w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 p-5 shadow-2xl space-y-3 outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff
              className={
                isOffline
                  ? "w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400"
                  : "w-4 h-4 shrink-0 text-zinc-500 dark:text-zinc-400"
              }
              aria-hidden="true"
            />
            <h3 className="font-display text-sm font-bold tracking-tight truncate">
              {isOffline ? "Offline — Not Cached Yet" : "Connection Interrupted"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center shrink-0 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          {isOffline
            ? "Connect once to load this panel. After one online load, it stays cached for offline sessions."
            : "Signal dropped before this panel finished loading. Tap Retry to load it now."}
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200/80 dark:hover:bg-zinc-800 font-display text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Isolates lazy-loaded modal/drawer chunk failures (e.g., cold offline tap on an uncached
 * modal chunk or dropped cellular connection) so they never bubble up to the root ErrorBoundary
 * and wipe the active leaderboard, map, or passport view.
 */
export class ModalChunkErrorBoundary extends React.Component<
  ModalChunkErrorBoundaryProps,
  ModalChunkErrorBoundaryState
> {
  state: ModalChunkErrorBoundaryState = {
    hasError: false,
    retryCount: 0,
  };

  static getDerivedStateFromError(): Partial<ModalChunkErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ModalChunkErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      ((!prevProps.isOpen && this.props.isOpen) || prevProps.modalKey !== this.props.modalKey)
    ) {
      bumpLazyRetryEpoch();
      this.setState((prev) => ({
        hasError: false,
        retryCount: prev.retryCount + 1,
      }));
    }
  }

  private handleRetry = (): void => {
    bumpLazyRetryEpoch();
    this.setState((prev) => ({
      hasError: false,
      retryCount: prev.retryCount + 1,
    }));
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (!this.props.isOpen) {
        return null;
      }
      const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      return (
        <ModalChunkErrorDialog
          isOffline={isOffline}
          onDismiss={this.props.onDismiss}
          onRetry={this.handleRetry}
        />
      );
    }

    if (!this.props.isOpen && !this.props.keepMountedWhenClosed) {
      return null;
    }

    return (
      <React.Fragment key={`${this.props.modalKey}-${this.state.retryCount}`}>
        {this.props.children}
      </React.Fragment>
    );
  }
}
