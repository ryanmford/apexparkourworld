import React, { useEffect, useState } from "react";
import { Home, Medal, Plus, Trophy, Users } from "lucide-react";
import { cn } from "../../lib/apw-utils";

export type APWNavKey = "home" | "players" | "submit" | "coaches" | "hof";

interface APWNavDockProps {
  activeKey: APWNavKey;
  onSelect: (key: APWNavKey) => void;
}

export const APWNavDock: React.FC<APWNavDockProps> = ({ activeKey, onSelect }) => {
  const [isCompact, setIsCompact] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Detect virtual keyboard accurately via visualViewport height delta (avoids flicker on <select> or focus shifts)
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

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    const handleScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > lastY && y > 160) {
          setIsCompact(true);
        } else if (y < lastY - 10 || y < 140) {
          setIsCompact(false);
        }
        lastY = y;
        ticking = false;
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navItems: Array<{
    id: APWNavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "players", label: "Players", icon: Users },
    { id: "submit", label: "Verify", icon: Plus },
    { id: "coaches", label: "Coaches", icon: Medal },
    { id: "hof", label: "HOF", icon: Trophy },
  ];

  return (
    <div
      className={cn(
        "md:hidden fixed left-1/2 -translate-x-1/2 z-[75] px-3 w-full pointer-events-none transition-all duration-300 flex justify-center",
        isCompact ? "max-w-[324px]" : "max-w-[388px]",
        isKeyboardOpen ? "translate-y-24 opacity-0" : "translate-y-0 opacity-100",
      )}
      style={{ bottom: "max(10px, var(--safe-bottom))" }}
    >
      <nav
        aria-label="Mobile Navigation"
        className="pointer-events-auto w-full flex items-center justify-around rounded-full border backdrop-blur-xl p-1 transition-all duration-300 bg-white/95 border-zinc-200/90 shadow-[0_12px_30px_rgba(0,0,0,0.12)] dark:bg-zinc-900/90 dark:border-white/12 dark:shadow-[0_14px_34px_rgba(0,0,0,0.6)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isSubmit = item.id === "submit";
          const active = activeKey === item.id;

          if (isSubmit) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect("submit")}
                aria-label="Verify progress"
                className="min-w-[44px] min-h-[44px] rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 flex items-center justify-center shadow-sm active:scale-95 transition-all cursor-pointer"
              >
                <Icon className="w-5 h-5" />
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "min-w-[52px] min-h-[44px] px-2.5 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 cursor-pointer",
                active
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white",
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!isCompact && (
                <span className="font-display text-[10px] font-bold tracking-wide leading-none whitespace-nowrap">
                  {item.label}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
