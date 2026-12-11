import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, Loader2, Share2, X } from "lucide-react";
import { useModalBehavior } from "../../../hooks/useModalBehavior";
import { useSwipeSheet } from "../../../hooks/useSwipeSheet";
import {
  canNativeShareStoryCard,
  exportCompareStoryCardBlob,
  exportStoryCardBlob,
  renderAthleteStoryCardBlob,
  renderCompareStoryCardBlob,
} from "../../../lib/apw-story-card";
import { cn, copyTextWithFallback } from "../../../lib/apw-utils";
import type { Athlete, ProfileSection } from "../../../types";

interface StoryCardPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  athlete: Athlete;
  opponent?: Athlete | null;
  initialSection: ProfileSection;
}

interface RoleOption {
  id: ProfileSection;
  label: string;
}

export const StoryCardPreviewModal: React.FC<StoryCardPreviewModalProps> = ({
  isOpen,
  onClose,
  athlete,
  opponent = null,
  initialSection,
}) => {
  const modalHistoryId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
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

  const roleOptions = useMemo<RoleOption[]>(() => {
    const opts: RoleOption[] = [];
    const hasPlayerRecord =
      athlete.totalRuns > 0 ||
      Boolean(athlete.foundations && athlete.foundations.completedCount > 0) ||
      Boolean(
        opponent &&
          (opponent.totalRuns > 0 ||
            (opponent.foundations && opponent.foundations.completedCount > 0)),
      );
    const hasSetterRecord = Boolean(
      (athlete.setterStats && athlete.setterStats.totalSets > 0) ||
        (opponent?.setterStats && opponent.setterStats.totalSets > 0),
    );
    const hasCoachRecord = Boolean(athlete.coaching || opponent?.coaching);

    if (hasPlayerRecord || (!hasSetterRecord && !hasCoachRecord)) {
      opts.push({ id: "players", label: "Player" });
    }
    if (hasSetterRecord) {
      opts.push({ id: "setters", label: "Setter" });
    }
    if (hasCoachRecord) {
      opts.push({ id: "coaches", label: "Coach" });
    }
    return opts;
  }, [athlete, opponent]);

  const [activeSection, setActiveSection] = useState<ProfileSection>(initialSection);
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [exportStatus, setExportStatus] = useState<"idle" | "downloaded" | "shared">("idle");
  const [copiedLink, setCopiedLink] = useState(false);

  const canShareFiles = useMemo(() => (isOpen ? canNativeShareStoryCard() : false), [isOpen]);

  useModalBehavior(isOpen, handleClose, dialogRef);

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

  useEffect(() => {
    if (!isOpen) return;
    const valid = roleOptions.some((r) => r.id === initialSection)
      ? initialSection
      : roleOptions[0]?.id || "players";
    setActiveSection(valid);
    setExportStatus("idle");
    setCopiedLink(false);
  }, [initialSection, isOpen, roleOptions, athlete.slug, opponent?.slug]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    let activeObjectUrl: string | null = null;

    setIsRendering(true);
    const renderPromise = opponent
      ? renderCompareStoryCardBlob(athlete, opponent, { section: activeSection })
      : renderAthleteStoryCardBlob(athlete, { section: activeSection });

    void renderPromise.then((blob) => {
      if (cancelled) return;
      setRenderedBlob(blob);
      if (blob) {
        activeObjectUrl = URL.createObjectURL(blob);
        setPreviewUrl(activeObjectUrl);
      } else {
        setPreviewUrl(null);
      }
      setIsRendering(false);
    });

    return () => {
      cancelled = true;
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [activeSection, athlete, isOpen, opponent]);

  useEffect(() => {
    if (exportStatus === "idle") return;
    const t = window.setTimeout(() => setExportStatus("idle"), 2200);
    return () => window.clearTimeout(t);
  }, [exportStatus]);

  useEffect(() => {
    if (!copiedLink) return;
    const t = window.setTimeout(() => setCopiedLink(false), 1800);
    return () => window.clearTimeout(t);
  }, [copiedLink]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleExport = async (mode: "download" | "share") => {
    const blob =
      renderedBlob ||
      (opponent
        ? await renderCompareStoryCardBlob(athlete, opponent, { section: activeSection })
        : await renderAthleteStoryCardBlob(athlete, { section: activeSection }));
    if (!blob) return;
    const outcome = opponent
      ? await exportCompareStoryCardBlob(blob, athlete, opponent, mode)
      : await exportStoryCardBlob(blob, athlete, activeSection, mode);
    if (outcome === "downloaded") setExportStatus("downloaded");
    else if (outcome === "shared") setExportStatus("shared");
  };

  const canonicalDisplayUrl = opponent
    ? `apexparkourworld.com/${activeSection}/${athlete.slug}?compare=${opponent.slug}`
    : `apexparkourworld.com/${activeSection}/${athlete.slug}`;

  const handleCopyCanonicalUrl = async () => {
    const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
    const url = opponent
      ? `${window.location.origin}${base}/${activeSection}/${athlete.slug}?compare=${encodeURIComponent(opponent.slug)}`
      : `${window.location.origin}${base}/${activeSection}/${athlete.slug}`;
    const ok = await copyTextWithFallback(url);
    if (ok) setCopiedLink(true);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[125] flex items-end sm:items-center justify-center sm:p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={
        opponent
          ? `${athlete.name} vs ${opponent.name} 9:16 story card`
          : `${athlete.name} 9:16 story progression card`
      }
    >
      <div
        ref={backdropRef}
        className="apw-backdrop-in absolute inset-0 touch-none bg-black/80 sm:bg-black/75 sm:backdrop-blur-sm"
        onClick={handleClose}
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...swipeHandlers}
        className="apw-sheet-in relative w-full sm:max-w-[440px] max-h-[94dvh] rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden outline-none"
      >
        {/* Drag handle + Top Bar */}
        <div data-swipe-handle="true" className="shrink-0 touch-none">
          <div className="sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-white/10">
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight text-zinc-950 dark:text-white truncate">
                {opponent ? "9:16 VS Story Card" : "9:16 Story Card"}
              </div>
              <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                1080 × 1920 PNG · {opponent ? `${athlete.name} vs ${opponent.name}` : athlete.name}
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close story card preview"
              className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-3.5 pb-[calc(1.25rem+var(--safe-bottom))] sm:pb-4 space-y-3.5"
        >
          {/* Role Focus Switcher (when athlete/matchup qualifies for 2+ roles) */}
          {roleOptions.length > 1 && (
            <div
              role="group"
              aria-label="Story card role focus"
              className="grid gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10"
              style={{
                gridTemplateColumns: `repeat(${roleOptions.length}, minmax(0, 1fr))`,
              }}
            >
              {roleOptions.map((opt) => {
                const active = activeSection === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveSection(opt.id)}
                    className={cn(
                      "min-h-[44px] sm:min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap",
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {opponent ? `${opt.label} VS` : `${opt.label} Card`}
                  </button>
                );
              })}
            </div>
          )}

          {/* 9:16 Preview Stage */}
          <div className="flex justify-center">
            <div className="relative w-full max-w-[270px] sm:max-w-[285px] aspect-[9/16] rounded-2xl overflow-hidden border border-zinc-200 dark:border-white/15 bg-[#030303] shadow-xl">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={
                    opponent
                      ? `${athlete.name} vs ${opponent.name} 9:16 ${activeSection} matchup card`
                      : `${athlete.name} 9:16 ${activeSection} progression card`
                  }
                  className={cn(
                    "w-full h-full object-contain transition-opacity duration-150",
                    isRendering ? "opacity-50" : "opacity-100",
                  )}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-zinc-400 animate-spin" aria-hidden="true" />
                </div>
              )}

              {isRendering && previewUrl && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                  <Loader2 className="w-5 h-5 text-white animate-spin" aria-hidden="true" />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Action Footer */}
        <div className="shrink-0 px-4 sm:px-5 pt-3 pb-[calc(1rem+var(--safe-bottom))] sm:pb-4 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 space-y-2">
          <div className={cn("grid gap-2", canShareFiles ? "grid-cols-2" : "grid-cols-1")}>
            <button
              type="button"
              disabled={isRendering || !renderedBlob}
              onClick={() => {
                void handleExport("download");
              }}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {exportStatus === "downloaded" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
                  <span>Saved PNG</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download PNG</span>
                </>
              )}
            </button>

            {canShareFiles && (
              <button
                type="button"
                disabled={isRendering || !renderedBlob}
                onClick={() => {
                  void handleExport("share");
                }}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-900 dark:text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {exportStatus === "shared" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    <span>Shared</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Share Story</span>
                  </>
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              void handleCopyCanonicalUrl();
            }}
            className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {opponent ? "Copied matchup URL" : "Copied profile URL"}
                </span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="font-mono text-[11px] truncate">{canonicalDisplayUrl}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
