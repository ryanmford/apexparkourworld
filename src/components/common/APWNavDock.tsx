import React, { useEffect, useState } from "react";
import { Home, MapPin, Plus, Trophy, Users } from "lucide-react";
import { cn } from "../../lib/apw-utils";
import { preloadRouteChunk } from "../../lib/route-preload";
import { useAppStore } from "../../store/useAppStore";

export type APWNavKey = "home" | "map" | "submit" | "rankings" | "hof";

interface APWNavDockProps {
  activeKey: APWNavKey;
  onSelect: (key: APWNavKey) => void;
}

const NAV_ITEMS: Array<{
  id: APWNavKey;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
}> = [
  { id: "home", label: "Home", shortLabel: "Home", icon: Home },
  { id: "map", label: "Map", shortLabel: "Map", icon: MapPin },
  { id: "submit", label: "Verify progress", icon: Plus },
  { id: "rankings", label: "Rankings", shortLabel: "Ranks", icon: Users },
  { id: "hof", label: "Hall of Fame", shortLabel: "HOF", icon: Trophy },
];

export const APWNavDock = React.memo<APWNavDockProps>(({ activeKey, onSelect }) => {
  const [isCompact, setIsCompact] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [optimisticKey, setOptimisticKey] = useState<APWNavKey | null>(null);
  const isMapInspectorOpen = useAppStore((s) => s.isMapInspectorOpen);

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
  const showSlidingIndicator = activeIndex >= 0 && displayKey !== "submit";
  const hideDock = isKeyboardOpen || isMapInspectorOpen;

  return (
    <div
      aria-hidden={hideDock}
      className={cn(
        "apw-nav-dock-shell md:hidden fixed left-1/2 -translate-x-1/2 z-[75] px-4 w-full max-w-[392px] pointer-events-none flex justify-center items-center transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform",
        hideDock
          ? "translate-y-24 opacity-0"
          : isCompact
            ? "translate-y-1.5 scale-[0.94] opacity-95"
            : "translate-y-0 scale-100 opacity-100",
      )}
      style={{
        bottom: "max(12px, var(--safe-bottom))",
      }}
    >
      <div className={cn("relative w-full", hideDock ? "pointer-events-none" : "pointer-events-auto")}>
        <nav
          aria-label="Mobile Navigation"
          className="relative w-full rounded-full border backdrop-blur-2xl p-1 bg-white/80 border-black/[0.07] shadow-[0_20px_40px_rgba(0,0,0,0.12)] dark:bg-zinc-900/75 dark:border-white/10 dark:shadow-[0_20px_40px_rgba(0,0,0,0.55)]"
        >
          <div className="relative w-full grid grid-cols-5 items-center">
            {/* Compositor-only spring-matched sliding active pill */}
            <span
              aria-hidden="true"
              className={cn(
                "apw-nav-pill pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-full will-change-transform bg-black/[0.06] shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)] dark:bg-white/[0.10] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.07),0_0_12px_rgba(255,255,255,0.04)]",
                showSlidingIndicator ? "opacity-100" : "opacity-0",
              )}
              style={{
                transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
              }}
            />

            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isSubmit = item.id === "submit";
              const active = displayKey === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onPointerEnter={() => preloadRouteChunk(item.id)}
                  onTouchStart={() => preloadRouteChunk(item.id)}
                  onFocus={() => preloadRouteChunk(item.id)}
                  onClick={() => {
                    if (!isSubmit && item.id !== activeKey) {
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
                    "group relative flex flex-col items-center justify-center gap-0.5 w-full min-w-[44px] h-[52px] rounded-full outline-none cursor-pointer transition-transform duration-150 ease-out active:scale-[0.92]",
                    active ? "z-20" : "z-10",
                  )}
                >
                  {isSubmit ? (
                    <span className="w-9 h-9 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 inline-flex items-center justify-center shadow-sm transition-transform duration-150 ease-out group-active:scale-95">
                      <Icon size={20} strokeWidth={2.5} />
                    </span>
                  ) : (
                    <>
                      <span
                        className={cn(
                          "apw-nav-icon inline-flex items-center justify-center pointer-events-none transition-[transform,color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]",
                          active
                            ? "-translate-y-[1px] text-zinc-950 dark:text-white"
                            : "translate-y-0 text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200",
                        )}
                      >
                        <Icon size={19} strokeWidth={active ? 2.4 : 1.9} />
                      </span>
                      {item.shortLabel && (
                        <span
                          className={cn(
                            "text-[10px] font-medium leading-none transition-colors duration-200",
                            active
                              ? "text-zinc-950 dark:text-white"
                              : "text-zinc-500 dark:text-zinc-400",
                          )}
                        >
                          {item.shortLabel}
                        </span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
});

APWNavDock.displayName = "APWNavDock";
