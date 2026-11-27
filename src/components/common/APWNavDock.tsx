import React, { useEffect, useState } from "react";
import { Home, Medal, Plus, Trophy, Users } from "lucide-react";
import { cn } from "../../lib/apw-utils";

export type APWNavKey = "home" | "players" | "submit" | "coaches" | "hof";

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
  { id: "players", label: "Players", icon: Users },
  { id: "submit", label: "Verify progress", icon: Plus },
  { id: "coaches", label: "Coaches", icon: Medal },
  { id: "hof", label: "Hall of Fame", icon: Trophy },
];

export const APWNavDock: React.FC<APWNavDockProps> = ({ activeKey, onSelect }) => {
  const [isCompact, setIsCompact] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Expand dock gracefully whenever switching top-level views
  useEffect(() => {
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

  // Instagram / ASR-style scroll-driven compact resize & reposition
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
        if (y > lastY + 4 && y > 80) {
          setIsCompact(true);
        } else if (y < lastY - 8 || y < 60) {
          setIsCompact(false);
        }
        lastY = y;
        ticking = false;
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const activeIndex = NAV_ITEMS.findIndex((item) => item.id === activeKey);
  const showSlidingIndicator = activeIndex >= 0 && activeKey !== "submit";

  return (
    <div
      className={cn(
        "md:hidden fixed left-1/2 -translate-x-1/2 z-[75] px-4 w-full pointer-events-none flex justify-center items-center transition-[max-width,translate,transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
        isCompact ? "max-w-[332px]" : "max-w-[392px]",
        isKeyboardOpen
          ? "translate-y-24 opacity-0"
          : isCompact
            ? "translate-y-1.5 opacity-100"
            : "translate-y-0 opacity-100",
      )}
      style={{
        bottom: "max(16px, calc(var(--safe-bottom) - 11px))",
        height: "58px",
      }}
    >
      <div className="relative pointer-events-auto w-full">
        <nav
          aria-label="Mobile Navigation"
          className="relative w-full rounded-full border backdrop-blur-2xl p-1 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] bg-white/75 border-black/[0.06] shadow-[0_20px_40px_rgba(0,0,0,0.12)] dark:bg-zinc-900/65 dark:border-white/10 dark:shadow-[0_20px_40px_rgba(0,0,0,0.55)]"
        >
          <div className="relative w-full grid grid-cols-5 items-center">
            {/* Spring-curved sliding glass active pill */}
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-full transition-[transform,opacity] duration-350 ease-[cubic-bezier(0.32,1.18,0.45,1)] will-change-transform bg-black/[0.05] shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)] dark:bg-white/[0.10] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.07),0_0_12px_rgba(255,255,255,0.04)]",
                showSlidingIndicator ? "opacity-100" : "opacity-0",
              )}
              style={{
                transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
              }}
            />

            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isSubmit = item.id === "submit";
              const active = activeKey === item.id;

              const iconTransform = isSubmit
                ? isCompact
                  ? "scale(0.846)"
                  : "scale(1)"
                : active
                  ? isCompact
                    ? "translate3d(0, -1px, 0) scale(0.84)"
                    : "translate3d(0, -1.5px, 0) scale(1.04)"
                  : isCompact
                    ? "scale(0.818)"
                    : "scale(1)";

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-label={item.label}
                  title={item.label}
                  aria-current={active ? "page" : undefined}
                  style={{ WebkitTapHighlightColor: "transparent" }}
                  className={cn(
                    "group relative flex items-center justify-center w-full min-w-[44px] rounded-full outline-none cursor-pointer transition-[height,scale,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.82]",
                    isCompact ? "h-10" : "h-12",
                    active ? "z-20" : "z-10",
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex items-center justify-center pointer-events-none transition-[transform,color,filter] duration-400 ease-[cubic-bezier(0.32,1.18,0.45,1)] will-change-transform",
                      isSubmit
                        ? "text-zinc-900 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white"
                        : active
                          ? "text-zinc-950 dark:text-white dark:drop-shadow-[0_0_8px_rgba(255,255,255,0.45)]"
                          : "text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200",
                    )}
                    style={{ transform: iconTransform }}
                  >
                    <Icon
                      size={isSubmit ? 26 : 22}
                      strokeWidth={isSubmit || active ? 2.5 : 2}
                      className={cn(
                        isSubmit &&
                          "transition-[rotate,transform] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:rotate-90",
                        !isSubmit && active && "apw-nav-icon-active",
                      )}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
};
