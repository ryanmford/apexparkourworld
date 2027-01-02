import React, { useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, RotateCcw, WifiOff, X } from "lucide-react";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { bumpLazyRetryEpoch, isChunkLoadError } from "../../lib/pwa-reload-guard";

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
  error: unknown;
  retryCount: number;
}

interface ModalChunkErrorDialogProps {
  isOffline: boolean;
  isChunkError: boolean;
  onDismiss: () => void;
  onRetry: () => void;
}

const ModalChunkErrorDialog: React.FC<ModalChunkErrorDialogProps> = ({
  isOffline,
  isChunkError,
  onDismiss,
  onRetry,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalBehavior(true, onDismiss, panelRef, { topChrome: "scrim" });

  const showOffline = isChunkError && isOffline;
  const ariaLabel = showOffline
    ? "Offline — panel not cached yet"
    : isChunkError
      ? "Connection interrupted"
      : "Panel error";
  const heading = showOffline
    ? "Offline — Not Cached Yet"
    : isChunkError
      ? "Connection Interrupted"
      : "Panel Error";
  const description = showOffline
    ? "Connect once to load this panel. After one online load, it stays cached for offline sessions."
    : isChunkError
      ? "Signal dropped before this panel finished loading. Tap Retry to load it now."
      : "Something went wrong while opening this panel. Tap Retry to reload it.";

  const dialog = (
    <div
      role="dialog"
      aria-modal="true"
      data-apw-no-page-zoom="true"
      aria-label={ariaLabel}
      onClick={onDismiss}
      className="apw-backdrop-in touch-none fixed inset-0 z-[270] flex items-center justify-center px-4 pt-[max(1rem,calc(var(--safe-top)+0.5rem))] pb-[max(1rem,calc(var(--safe-bottom)+0.5rem))] bg-black/45 dark:bg-black/75 sm:backdrop-blur-xs"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="apw-dialog-in w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 p-5 shadow-2xl space-y-3 outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {isChunkError ? (
              <WifiOff
                className={
                  showOffline
                    ? "w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400"
                    : "w-4 h-4 shrink-0 text-zinc-500 dark:text-zinc-400"
                }
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
            )}
            <h3 className="font-display text-sm font-bold tracking-tight truncate">{heading}</h3>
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

        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{description}</p>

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

  if (typeof document === "undefined") {
    return dialog;
  }
  return createPortal(dialog, document.body);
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
    error: null,
    retryCount: 0,
  };

  static getDerivedStateFromError(error: unknown): Partial<ModalChunkErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps: ModalChunkErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      ((!prevProps.isOpen && this.props.isOpen) || prevProps.modalKey !== this.props.modalKey)
    ) {
      bumpLazyRetryEpoch();
      this.setState((prev) => ({
        hasError: false,
        error: null,
        retryCount: prev.retryCount + 1,
      }));
    }
  }

  private handleRetry = (): void => {
    bumpLazyRetryEpoch();
    this.setState((prev) => ({
      hasError: false,
      error: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (!this.props.isOpen) {
        return null;
      }
      const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      const isChunkError = isChunkLoadError(this.state.error);
      return (
        <ModalChunkErrorDialog
          isOffline={isOffline}
          isChunkError={isChunkError}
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

interface InlineChunkErrorBoundaryProps {
  resetKey?: string;
  renderFallback?: (ctx: {
    isOffline: boolean;
    isChunkError: boolean;
    onRetry: () => void;
  }) => React.ReactNode;
  children: React.ReactNode;
}

interface InlineChunkErrorBoundaryState {
  hasError: boolean;
  error: unknown;
  retryCount: number;
}

/**
 * Isolates optional lazy sub-panels inside an already-open modal (such as `SpotPinPicker`
 * inside `APWSubmitModal`) so a sub-chunk network miss never tears down the parent form
 * or discards user-typed inputs.
 */
export class InlineChunkErrorBoundary extends React.Component<
  InlineChunkErrorBoundaryProps,
  InlineChunkErrorBoundaryState
> {
  state: InlineChunkErrorBoundaryState = {
    hasError: false,
    error: null,
    retryCount: 0,
  };

  static getDerivedStateFromError(error: unknown): Partial<InlineChunkErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps: InlineChunkErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      bumpLazyRetryEpoch();
      this.setState((prev) => ({
        hasError: false,
        error: null,
        retryCount: prev.retryCount + 1,
      }));
    }
  }

  private handleRetry = (): void => {
    bumpLazyRetryEpoch();
    this.setState((prev) => ({
      hasError: false,
      error: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      const isChunkError = isChunkLoadError(this.state.error);
      if (this.props.renderFallback) {
        return this.props.renderFallback({
          isOffline,
          isChunkError,
          onRetry: this.handleRetry,
        });
      }
      return (
        <div
          role="status"
          className="rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900/70 p-3.5 flex items-center justify-between gap-3 text-xs"
        >
          <span className="text-zinc-600 dark:text-zinc-400">
            {isChunkError && isOffline
              ? "Interactive map picker is not cached offline yet."
              : isChunkError
                ? "Map picker failed to load."
                : "Map picker encountered an error."}
          </span>
          <button
            type="button"
            onClick={this.handleRetry}
            className="min-h-[44px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      );
    }

    return (
      <React.Fragment key={`${this.props.resetKey || "inline"}-${this.state.retryCount}`}>
        {this.props.children}
      </React.Fragment>
    );
  }
}
