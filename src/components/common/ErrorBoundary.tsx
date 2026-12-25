import React from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { bumpLazyRetryEpoch, canAttemptChunkErrorReload } from "../../lib/pwa-reload-guard";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  attemptedInPlaceChunkRetry: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: "",
    attemptedInPlaceChunkRetry: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, message: error?.message || "Unexpected rendering error" };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      bumpLazyRetryEpoch();
      this.setState({ hasError: false, message: "", attemptedInPlaceChunkRetry: false });
    }
  }

  private isChunkLoadError(): boolean {
    return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(
      this.state.message,
    );
  }

  render() {
    if (this.state.hasError) {
      const isChunkError = this.isChunkLoadError();
      const shouldHardReload = isChunkError && this.state.attemptedInPlaceChunkRetry;
      const homeHref = import.meta.env.BASE_URL || "/";
      return (
        <div className="flex flex-col items-center justify-center text-center py-16 px-6">
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center mb-4">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-white">
            View failed to render
          </h2>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 max-w-md">
            {this.state.message}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                bumpLazyRetryEpoch();
                if (
                  shouldHardReload &&
                  typeof window !== "undefined" &&
                  canAttemptChunkErrorReload()
                ) {
                  window.location.reload();
                  return;
                }
                this.setState({
                  hasError: false,
                  message: "",
                  attemptedInPlaceChunkRetry: isChunkError,
                });
              }}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-semibold bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>{shouldHardReload ? "Reload" : "Retry"}</span>
            </button>
            <a
              href={homeHref}
              onClick={() => {
                this.setState({ hasError: false, message: "" });
              }}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Return Home</span>
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
