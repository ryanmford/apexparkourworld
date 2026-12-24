import React, { useEffect, useState } from "react";
import { Home, MapPin, Plus, Search, Trophy } from "lucide-react";
import { cn } from "../../lib/cn";
import { preloadRouteChunk } from "../../lib/route-preload";
import { useAppStore } from "../../store/useAppStore";

export type APWNavKey = "home" | "map" | "submit" | "rankings" | "search";

interface APWNavDockProps {
  activeKey: APWNavKey;
  onSelect: (key: APWNavKey) => void;
}

const NAV_ITEMS: Array<{
  id: APWNavKey;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
}> = [
  { id: "home", label: "Home", icon: Home },
  { id: "map", label: "Map", icon: MapPin },
  { id: "submit", label: "Verify progress", icon: Plus },
  { id: "rankings", label: "Rankings", icon: Trophy },
  { id: "search", label: "Search", icon: Search },
];

export const APWNavDock = React.memo<APWNavDockProps>(({ activeKey, onSelect }) => {
  const [isCompact, setIsCompact] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [optimisticKey, setOptimisticKey] = useState<APWNavKey | null>(null);
  const isMapInspectorOpen = useAppStore((s) => s.isMapInspectorOpen);
  const lastRankingsMode = useAppStore((s) => s.lastRankingsMode);

  // Sync optimistic tab state & expand dock gracefully whenever switching top-level views
  useEffect(() => {
    setOptimisticKey(null);
    setIsCompact(false);
  }, [activeKey]);

  // Hide dock smoothly when virtual keyboard opens on mobile text inputs
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;

    const isTextInputFocused = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
    };

    const evaluateKeyboard = () => {
      if (vv) {
        const heightDelta = window.innerHeight - vv.height;
        setIsKeyboardOpen(heightDelta > 150 && isTextInputFocused());
      } else {
        setIsKeyboardOpen(isTextInputFocused());
      }
    };

    if (vv) {
      vv.addEventListener("resize", evaluateKeyboard);
    }
    window.addEventListener("focusin", evaluateKeyboard);
    window.addEventListener("focusout", evaluateKeyboard);

    return () => {
      if (vv) {
        vv.removeEventListener("resize", evaluateKeyboard);
      }
      window.removeEventListener("focusin", evaluateKeyboard);
      window.removeEventListener("focusout", evaluateKeyboard);
    };
  }, []);

  // Scroll-driven compact transform (compositor-only, calm 150px hysteresis matching Speed/Skill Run)
  useEffect(() => {
    const getScrollTop = () =>
      Math.max(
        window.scrollY || 0,
        document.documentElement?.scrollTop || 0,
        document.body?.scrollTop || 0,
      );

    let lastY = getScrollTop();
    let ticking = false;

    const handleScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = getScrollTop();
        if (y > lastY + 6 && y > 150) {
          setIsCompact(true);
        } else if (y < lastY - 10 || y < 150) {
          setIsCompact(false);
        }
        lastY = y;
        ticking = false;
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const displayKey = optimisticKey ?? activeKey;
  const activeIndex = NAV_ITEMS.findIndex((item) => item.id === displayKey);
  const showSlidingIndicator =
    activeIndex >= 0 && displayKey !== "submit" && displayKey !== "search";
  const hideDock = isKeyboardOpen || isMapInspectorOpen;

  const warmNavTarget = (id: APWNavKey) => {
    if (id === "rankings" && lastRankingsMode === "hof") {
      preloadRouteChunk("hof");
      return;
    }
    if (id === "search") {
      preloadRouteChunk("passport");
      return;
    }
    preloadRouteChunk(id);
  };

  return (
    <div
      data-apw-no-page-zoom="true"
      aria-hidden={hideDock}
      className={cn(
        "md:hidden fixed left-1/2 -translate-x-1/2 z-[75] px-4 w-full max-w-[392px] pointer-events-none flex justify-center items-center transition-[transform,opacity] duration-200 ease-out",
        hideDock ? "translate-y-24 opacity-0" : "translate-y-0 opacity-100",
      )}
      style={{
        bottom: "max(16px, calc(var(--safe-bottom) - 6px))",
        height: "58px",
      }}
    >
      <div
        data-compact={isCompact ? "true" : "false"}
        className={cn(
          "apw-nav-dock-shell relative w-full",
          hideDock ? "pointer-events-none" : "pointer-events-auto",
        )}
      >
        <nav
          aria-label="Mobile Navigation"
          className="relative grid grid-cols-5 items-center w-full rounded-full border p-1 bg-white/95 border-black/[0.08] shadow-[0_20px_40px_rgba(0,0,0,0.12)] dark:bg-zinc-950/95 dark:border-white/10 dark:shadow-[0_20px_40px_rgba(0,0,0,0.55)]"
        >
          {/* Single GPU-composited linear() spring pill anchored to nav padding */}
          <span
            aria-hidden="true"
            className={cn(
              "apw-nav-pill pointer-events-none absolute top-1 bottom-1 left-1 rounded-full bg-black/[0.07] dark:bg-white/[0.12]",
              showSlidingIndicator ? "opacity-100" : "opacity-0",
            )}
            style={{
              width: "calc((100% - 8px) / 5)",
              transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
            }}
          />

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSubmit = item.id === "submit";
            const isSearch = item.id === "search";
            const isModalTrigger = isSubmit || isSearch;
            const active = displayKey === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onPointerEnter={() => warmNavTarget(item.id)}
                onTouchStart={() => warmNavTarget(item.id)}
                onFocus={() => warmNavTarget(item.id)}
                onClick={() => {
                  if (!isModalTrigger && item.id !== activeKey) {
                    setOptimisticKey(item.id);
                  }
                  onSelect(item.id);
                }}
                tabIndex={hideDock ? -1 : undefined}
                aria-label={item.label}
                title={item.label}
                aria-current={active ? "page" : undefined}
                style={{ WebkitTapHighlightColor: "transparent" }}
                className={cn(
                  "group relative flex items-center justify-center w-full min-w-[44px] h-12 rounded-full outline-none cursor-pointer transition-transform duration-150 ease-out active:scale-[0.88]",
                  active ? "z-20" : "z-10",
                )}
              >
                <span
                  className={cn(
                    "apw-nav-icon inline-flex items-center justify-center pointer-events-none transition-[transform,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    isSubmit
                      ? "text-zinc-900 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white"
                      : active
                        ? "-translate-y-[1px] text-zinc-950 dark:text-white"
                        : "translate-y-0 text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200",
                  )}
                >
                  <Icon
                    size={isSubmit ? 24 : 21}
                    strokeWidth={isSubmit || active ? 2.5 : 2}
                    className={cn(
                      "transition-shadow duration-200",
                      active && !isModalTrigger
                        ? "dark:drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]"
                        : "",
                    )}
                  />
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
});

APWNavDock.displayName = "APWNavDock";
