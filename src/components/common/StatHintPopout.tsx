import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { STAT_DEFINITIONS, type StatDefinitionKey } from "../../lib/stat-definitions";
import { cn } from "../../lib/apw-utils";

interface StatHintPopoutProps {
  statKey: StatDefinitionKey;
  className?: string;
}

const POPOUT_MAX_WIDTH = 276;
const VIEWPORT_MARGIN = 12;

export const StatHintPopout: React.FC<StatHintPopoutProps> = ({ statKey, className }) => {
  const definition = STAT_DEFINITIONS[statKey];
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: "top" | "bottom" } | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoutRef = useRef<HTMLDivElement | null>(null);
  const popoutId = useId();

  const isOpen = pinned || hovered;

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (
      (rect.width === 0 && rect.height === 0) ||
      rect.bottom < 0 ||
      rect.top > vh ||
      rect.right < 0 ||
      rect.left > vw
    ) {
      setPinned(false);
      setHovered(false);
      setCoords(null);
      return;
    }
    const width = Math.min(POPOUT_MAX_WIDTH, vw - VIEWPORT_MARGIN * 2);
    const centeredLeft = rect.left + rect.width / 2 - width / 2;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(centeredLeft, vw - width - VIEWPORT_MARGIN),
    );

    const estimatedHeight = popoutRef.current?.offsetHeight || 116;
    const preferTop = rect.bottom + estimatedHeight + 16 > vh && rect.top > estimatedHeight + 16;
    const top = preferTop ? Math.max(VIEWPORT_MARGIN, rect.top - estimatedHeight - 8) : rect.bottom + 8;

    setCoords({
      top,
      left: clampedLeft,
      placement: preferTop ? "top" : "bottom",
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoutRef.current?.contains(target)) {
        return;
      }
      setPinned(false);
      setHovered(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPinned(false);
        setHovered(false);
        triggerRef.current?.focus();
      }
    };

    const handleViewportChange = () => {
      updatePosition();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isOpen, updatePosition]);

  const supportsHover = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`About ${definition.title}`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoutId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((prev) => !prev);
        }}
        onMouseEnter={() => {
          if (supportsHover()) setHovered(true);
        }}
        onMouseLeave={() => {
          if (supportsHover()) setHovered(false);
        }}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        className={cn(
          "relative inline-flex items-center justify-center w-4 h-4 rounded-full text-zinc-400 dark:text-zinc-500 hover:text-zinc-900 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white transition-colors cursor-pointer shrink-0 align-middle after:content-[''] after:absolute after:-inset-3.5",
          isOpen && "text-zinc-950 dark:text-white",
          className,
        )}
      >
        <Info className="w-3 h-3" aria-hidden="true" />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoutRef}
            id={popoutId}
            role="tooltip"
            style={{
              position: "fixed",
              top: coords ? `${coords.top}px` : "-9999px",
              left: coords ? `${coords.left}px` : "-9999px",
              width: `min(${POPOUT_MAX_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
            }}
            className="z-[270] rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-950 p-3 shadow-xl text-left pointer-events-auto"
          >
            <div className="font-display text-xs font-bold text-zinc-950 dark:text-white">
              {definition.title}
            </div>
            <p className="mt-1 text-xs leading-relaxed font-normal normal-case tracking-normal text-zinc-600 dark:text-zinc-300">
              {definition.body}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
};
