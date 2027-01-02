import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, Loader2, Share, X } from "lucide-react";
import { useModalBehavior, useModalHistoryEntry } from "../../../hooks/useModalBehavior";
import { MOBILE_MODAL_SHEET_MAX_PX, useSwipeSheet } from "../../../hooks/useSwipeSheet";
import { useShareAction } from "../../../hooks/useShareAction";
import {
  type SpotStoryCardStats,
  blobToDataUrl,
  canNativeShareStoryCard,
  exportCompareStoryCardBlob,
  exportSpotStoryCardBlob,
  exportStoryCardBlob,
  isEmbeddedSocialWebView,
  renderAthleteStoryCardBlob,
  renderCompareStoryCardBlob,
  renderSpotStoryCardBlob,
} from "../../../lib/apw-story-card";
import { cn } from "../../../lib/cn";
import type { Athlete, ProfileSection, SpotRecord } from "../../../types";

interface StoryCardPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  athlete?: Athlete | null;
  opponent?: Athlete | null;
  initialSection?: ProfileSection;
  spot?: SpotRecord | null;
  spotStats?: SpotStoryCardStats;
}

interface RoleOption {
  id: ProfileSection;
  label: string;
}

export const StoryCardPreviewModal: React.FC<StoryCardPreviewModalProps> = ({
  isOpen,
  onClose,
  athlete = null,
  opponent = null,
  initialSection = "players",
  spot = null,
  spotStats,
}) => {
  const titleId = useId();
  const modalHistoryId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const roleOptions = useMemo<RoleOption[]>(() => {
    if (spot || !athlete) return [];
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
  }, [athlete, opponent, spot]);

  const [activeSection, setActiveSection] = useState<ProfileSection>(initialSection);
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [exportStatus, setExportStatus] = useState<
    "idle" | "downloaded" | "shared" | "failed-download" | "failed-share"
  >("idle");
  const {
    status: copyLinkStatus,
    triggerCopy: triggerCopyCanonicalUrl,
    reset: resetCopyLink,
  } = useShareAction(1800);

  const canShareFiles = useMemo(() => (isOpen ? canNativeShareStoryCard() : false), [isOpen]);
  const inSocialWebView = useMemo(() => (isOpen ? isEmbeddedSocialWebView() : false), [isOpen]);

  useModalBehavior(isOpen, handleClose, dialogRef, { topChrome: "scrim" });
  useModalHistoryEntry(isOpen, modalHistoryId, onClose, { kind: "lightbox" });

  const swipeHandlers = useSwipeSheet({
    panelRef: dialogRef,
    scrollRef,
    backdropRef,
    enabled: isOpen,
    handleOnly: true,
    maxWidthPx: MOBILE_MODAL_SHEET_MAX_PX,
    dismissDistancePx: 90,
    dismissVelocityPxPerMs: 0.45,
    onDismiss: handleClose,
  });

  useEffect(() => {
    if (!isOpen) return;
    if (!spot) {
      const valid = roleOptions.some((r) => r.id === initialSection)
        ? initialSection
        : roleOptions[0]?.id || "players";
      setActiveSection(valid);
    }
    setExportStatus("idle");
    resetCopyLink();
  }, [initialSection, isOpen, resetCopyLink, roleOptions, athlete?.slug, opponent?.slug, spot]);

  useEffect(() => {
    if (!isOpen) return;
    if (!spot && !athlete) return;
    let cancelled = false;
    let activeObjectUrl: string | null = null;

    setIsRendering(true);
    const renderPromise = spot
      ? renderSpotStoryCardBlob(spot, spotStats)
      : opponent && athlete
        ? renderCompareStoryCardBlob(athlete, opponent, { section: activeSection })
        : athlete
          ? renderAthleteStoryCardBlob(athlete, { section: activeSection })
          : Promise.resolve(null);

    void renderPromise.then(async (blob) => {
      if (cancelled) return;
      setRenderedBlob(blob);
      if (blob) {
        if (inSocialWebView) {
          try {
            const dataUrl = await blobToDataUrl(blob);
            if (!cancelled) setPreviewUrl(dataUrl);
          } catch {
            if (!cancelled) {
              activeObjectUrl = URL.createObjectURL(blob);
              setPreviewUrl(activeObjectUrl);
            }
          }
        } else {
          activeObjectUrl = URL.createObjectURL(blob);
          setPreviewUrl(activeObjectUrl);
        }
      } else {
        setPreviewUrl(null);
      }
      if (!cancelled) setIsRendering(false);
    });

    return () => {
      cancelled = true;
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [activeSection, athlete, inSocialWebView, isOpen, opponent, spot, spotStats]);

  useEffect(() => {
    if (exportStatus === "idle") return;
    const t = window.setTimeout(() => setExportStatus("idle"), 2200);
    return () => window.clearTimeout(t);
  }, [exportStatus]);

  if (!isOpen || typeof document === "undefined" || (!spot && !athlete)) return null;

  const handleExport = async (mode: "download" | "share") => {
    const failedState = mode === "share" ? "failed-share" : "failed-download";
    try {
      if (spot) {
        const blob = renderedBlob || (await renderSpotStoryCardBlob(spot, spotStats));
        if (!blob) {
          setExportStatus(failedState);
          return;
        }
        const outcome = await exportSpotStoryCardBlob(blob, spot, mode);
        if (outcome === "downloaded") setExportStatus("downloaded");
        else if (outcome === "shared") setExportStatus("shared");
        else if (outcome === "failed") setExportStatus(failedState);
        return;
      }
      if (!athlete) return;
      const blob =
        renderedBlob ||
        (opponent
          ? await renderCompareStoryCardBlob(athlete, opponent, { section: activeSection })
          : await renderAthleteStoryCardBlob(athlete, { section: activeSection }));
      if (!blob) {
        setExportStatus(failedState);
        return;
      }
      const outcome = opponent
        ? await exportCompareStoryCardBlob(blob, athlete, opponent, mode)
        : await exportStoryCardBlob(blob, athlete, activeSection, mode);
      if (outcome === "downloaded") setExportStatus("downloaded");
      else if (outcome === "shared") setExportStatus("shared");
      else if (outcome === "failed") setExportStatus(failedState);
    } catch {
      setExportStatus(failedState);
    }
  };

  const canonicalDisplayUrl = spot
    ? `apexparkourworld.com/map/${spot.slug}`
    : opponent && athlete
      ? `apexparkourworld.com/${activeSection}/${athlete.slug}?compare=${opponent.slug}`
      : `apexparkourworld.com/${activeSection}/${athlete!.slug}`;

  const handleCopyCanonicalUrl = async () => {
    const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
    const url = spot
      ? `${window.location.origin}${base}/map/${spot.slug}`
      : opponent && athlete
        ? `${window.location.origin}${base}/${activeSection}/${athlete.slug}?compare=${encodeURIComponent(opponent.slug)}`
        : `${window.location.origin}${base}/${activeSection}/${athlete!.slug}`;
    await triggerCopyCanonicalUrl(url);
  };

  return createPortal(
    <div
      data-apw-no-page-zoom="true"
      className="fixed inset-0 z-[125] flex items-end sm:items-center justify-center pt-[max(0.75rem,calc(var(--safe-top)+0.5rem))] px-0 pb-0 sm:p-6 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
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
        className="apw-sheet-in relative w-full sm:max-w-[440px] max-h-[min(100%,94dvh)] rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden outline-none"
      >
        {/* Drag handle + Top Bar */}
        <div data-swipe-handle="true" className="shrink-0 touch-none">
          <div className="sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-white/10">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display text-sm font-bold tracking-tight text-zinc-950 dark:text-white truncate"
              >
                {spot ? "9:16 Spot Story Card" : opponent ? "9:16 VS Story Card" : "9:16 Story Card"}
              </h2>
              <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                1080 × 1920 PNG ·{" "}
                {spot
                  ? spot.name
                  : opponent && athlete
                    ? `${athlete.name} vs ${opponent.name}`
                    : athlete?.name}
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
                    spot
                      ? `${spot.name} 9:16 spot story card`
                      : opponent && athlete
                        ? `${athlete.name} vs ${opponent.name} 9:16 ${activeSection} matchup card`
                        : `${athlete?.name || "Athlete"} 9:16 ${activeSection} progression card`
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

          {inSocialWebView && (
            <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
              {canShareFiles
                ? "In-app browser: tap Share Story or long-press the card image to save."
                : "In-app browser: long-press the card image above to save to Photos."}
            </p>
          )}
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
              ) : exportStatus === "failed-download" ? (
                <span className="text-amber-400 dark:text-amber-600">Export failed</span>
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
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Shared</span>
                  </>
                ) : exportStatus === "failed-share" ? (
                  <span className="text-amber-600 dark:text-amber-400">Share failed</span>
                ) : (
                  <>
                    <Share className="w-3.5 h-3.5" aria-hidden="true" />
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
            {copyLinkStatus === "copied" ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {spot
                    ? "Copied spot URL"
                    : opponent
                      ? "Copied matchup URL"
                      : "Copied profile URL"}
                </span>
              </>
            ) : copyLinkStatus === "failed" ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">Copy failed</span>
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
