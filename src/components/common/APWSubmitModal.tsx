import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import {
  CONFIG,
  buildAuditPostTemplate,
  cn,
  copyTextWithFallback,
  type AuditSubmissionCategory,
} from "../../lib/apw-utils";
import { APWModalShell } from "./APWModalShell";

const SUBMISSION_CATEGORIES: Array<{
  id: AuditSubmissionCategory;
  label: string;
}> = [
  { id: "speed", label: "Speed" },
  { id: "skill", label: "Skill" },
  { id: "style", label: "Style" },
  { id: "foundations", label: "Foundations" },
  { id: "coaching", label: "Coaching" },
];

export const APWSubmitModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isSubmitModalOpen);
  const setIsOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const submitPrefill = useAppStore((s) => s.submitPrefill);
  const pinnedAthleteSlug = useAppStore((s) => s.pinnedAthleteSlug);
  const bySlug = useDataStore((s) => s.bySlug);

  const [category, setCategory] = useState<AuditSubmissionCategory>("speed");
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const handleClose = useCallback(() => setIsOpen(false), [setIsOpen]);

  useEffect(() => {
    if (isOpen) {
      if (submitPrefill?.category) {
        setCategory(submitPrefill.category);
      }
      setCopiedTemplate(false);
    } else {
      setCopiedTemplate(false);
    }
  }, [isOpen, submitPrefill]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const pinnedAthlete = pinnedAthleteSlug ? bySlug[pinnedAthleteSlug] : undefined;
  const prefillAppliesToCategory = Boolean(
    submitPrefill && (!submitPrefill.category || submitPrefill.category === category),
  );
  const activeTargetName = prefillAppliesToCategory ? submitPrefill?.targetName?.trim() : undefined;
  const activeLocation = prefillAppliesToCategory
    ? submitPrefill?.location?.trim() || pinnedAthlete?.hometown || pinnedAthlete?.homeCountry
    : pinnedAthlete?.hometown || pinnedAthlete?.homeCountry;

  const auditTemplate = useMemo(
    () =>
      buildAuditPostTemplate({
        category,
        athleteName: submitPrefill?.athleteName?.trim() || pinnedAthlete?.name,
        targetName: activeTargetName,
        location: activeLocation,
      }),
    [activeLocation, activeTargetName, category, pinnedAthlete?.name, submitPrefill?.athleteName],
  );

  const handleCopyTemplate = async () => {
    const ok = await copyTextWithFallback(auditTemplate);
    if (ok) {
      setCopiedTemplate(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedTemplate(false), 2000);
    }
  };

  return (
    <APWModalShell
      isOpen={isOpen}
      onClose={handleClose}
      ariaLabel="Verify your progress"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/10">
        <h2 className="font-display text-lg font-bold tracking-tight">
          Verify Your Progress
        </h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close verification dialog"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Every level-up, Foundations assignment, and coaching milestone on APEX PARKOUR WORLD is self-officiated and community-audited.
        </p>

        <div className="space-y-4">
          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              01
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Film clear, uncut proof
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Show clean start/stop touches for Speed runs, full execution for Skill challenges and Style lines, or complete movement reps for Foundations assignments.
              </p>
            </div>
          </div>

          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              02
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Host your video publicly
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Upload raw clips to YouTube, Instagram, or the{" "}
                <a
                  href={CONFIG.LINKS.GOOGLE_DRIVE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-950 dark:text-white font-medium underline underline-offset-2 decoration-zinc-400 dark:decoration-zinc-500 hover:decoration-current transition-colors"
                >
                  public APW Google Drive
                </a>
                .
              </p>
            </div>
          </div>

          <div className="flex gap-3.5">
            <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-950 dark:text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
              03
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                Copy audit template &amp; post on Skool
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Copy the template below and paste it with your proof link in{" "}
                <a
                  href={CONFIG.LINKS.SKOOL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-950 dark:text-white font-medium underline underline-offset-2 decoration-zinc-400 dark:decoration-zinc-500 hover:decoration-current transition-colors"
                >
                  Apex Parkour Skool
                </a>{" "}
                so your record syncs cleanly.
              </p>
            </div>
          </div>
        </div>

        {/* 1-Tap Skool Audit Post Template */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-white/10">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Skool audit template
            </span>
            <div
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 overflow-x-auto max-w-full no-scrollbar"
              role="group"
              aria-label="Choose audit submission category"
            >
              {SUBMISSION_CATEGORIES.map((item) => {
                const active = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCategory(item.id);
                      setCopiedTemplate(false);
                    }}
                    aria-pressed={active}
                    className={cn(
                      "min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0",
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {activeTargetName && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">Pre-filled for:</span>
              <span className="truncate">{activeTargetName}</span>
            </div>
          )}

          <pre className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/70 p-3 text-xs font-mono text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed select-all">
            {auditTemplate}
          </pre>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCopyTemplate}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-white/10 text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedTemplate ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="text-emerald-600 dark:text-emerald-400">Template copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Copy template</span>
                </>
              )}
            </button>

            <a
              href={CONFIG.LINKS.SKOOL_VERIFY}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <span>Open Apex Skool</span>
              <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </APWModalShell>
  );
};
