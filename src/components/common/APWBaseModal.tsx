import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, CornerUpLeft, CornerUpRight, Share2, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface APWBaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  canBack?: boolean;
  canForward?: boolean;
  onBack?: () => void;
  onForward?: () => void;
  historyKey?: string;
  children: React.ReactNode;
}

export const APWBaseModal: React.FC<APWBaseModalProps> = ({
  isOpen,
  onClose,
  title,
  canBack = false,
  canForward = false,
  onBack,
  onForward,
  historyKey,
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, onClose]);

  useLayoutEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: "instant" });
      setIsScrolled(false);
    }
  }, [isOpen, historyKey]);

  const handleShare = async () => {
    const url = window.location.href;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: `${title} | APEX PARKOUR WORLD`, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        // Share unsupported or failed; fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-3xl max-h-[92dvh] sm:max-h-[88dvh] rounded-t-3xl sm:rounded-3xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Mobile Bottom Sheet Handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>

            {/* Sticky Modal Header */}
            <div
              className={`flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 sm:py-3 border-b bg-white/95 dark:bg-zinc-950/95 shrink-0 transition-colors duration-150 ${
                isScrolled
                  ? "border-zinc-200 dark:border-white/10"
                  : "border-transparent"
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {(canBack || canForward) && (
                  <div className="flex items-center gap-1 mr-1">
                    <button
                      type="button"
                      disabled={!canBack}
                      onClick={onBack}
                      aria-label="Previous profile"
                      className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <CornerUpLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={!canForward}
                      onClick={onForward}
                      aria-label="Next profile"
                      className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <CornerUpRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <span
                  className={`font-display text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 truncate transition-opacity duration-150 ${
                    isScrolled ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                >
                  {title}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share public profile link"
                  className="min-h-[40px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Share</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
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
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
