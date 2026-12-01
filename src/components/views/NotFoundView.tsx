import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Globe, Home, Trophy, Users } from "lucide-react";

export const NotFoundView: React.FC = () => {
  const location = useLocation();

  useEffect(() => {
    const existing = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (existing) {
      const prevContent = existing.getAttribute("content");
      existing.setAttribute("content", "noindex, nofollow");
      return () => {
        if (prevContent === null) {
          existing.removeAttribute("content");
        } else {
          existing.setAttribute("content", prevContent);
        }
      };
    }

    const meta = document.createElement("meta");
    meta.setAttribute("name", "robots");
    meta.setAttribute("content", "noindex, nofollow");
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
      <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.09] bg-white dark:bg-[#09090b] p-6 sm:p-10 space-y-6">
        <div className="space-y-2.5">
          <div className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400 tabular-nums">
            404 · Record Not Found
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-white text-balance">
            This page is not on the public record.
          </h1>
          <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
            No view or profile matches{" "}
            <code className="font-mono text-xs sm:text-sm text-zinc-900 dark:text-zinc-200 break-all">
              {location.pathname}
            </code>
            . Jump back into the live ledger below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link
            to="/"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Link>

          <Link
            to="/players"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Leaderboards</span>
          </Link>

          <Link
            to="/map"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Spot Map</span>
          </Link>

          <Link
            to="/hof"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Hall of Fame</span>
          </Link>
        </div>
      </div>
    </section>
  );
};
