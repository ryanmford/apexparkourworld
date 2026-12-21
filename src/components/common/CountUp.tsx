import React, { useEffect, useRef, useState } from "react";
import { matchesMediaQuery } from "../../hooks/useMediaQuery";

interface CountUpProps {
  value: number;
  duration?: number;
  decimals?: number;
  className?: string;
  cacheKey?: string;
}

const lastValuesByKey = new Map<string, number>();

const prefersReducedMotion = () => matchesMediaQuery("(prefers-reduced-motion: reduce)");

export const CountUp: React.FC<CountUpProps> = ({
  value,
  duration = 550,
  decimals = 0,
  className,
  cacheKey,
}) => {
  const cachedStart = cacheKey ? lastValuesByKey.get(cacheKey) : undefined;
  const initialStart =
    typeof window === "undefined" || prefersReducedMotion() || duration <= 0
      ? value
      : cachedStart !== undefined
        ? cachedStart
        : value;
  const [display, setDisplay] = useState(initialStart);
  const prevRef = useRef(initialStart);

  useEffect(() => {
    if (prefersReducedMotion() || duration <= 0) {
      setDisplay(value);
      prevRef.current = value;
      if (cacheKey) lastValuesByKey.set(cacheKey, value);
      return;
    }

    const startVal = prevRef.current;
    const diff = value - startVal;
    if (diff === 0) {
      setDisplay(value);
      if (cacheKey) lastValuesByKey.set(cacheKey, value);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + diff * eased;
      setDisplay(next);
      prevRef.current = next;
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
        prevRef.current = value;
        if (cacheKey) lastValuesByKey.set(cacheKey, value);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration, cacheKey]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString();

  return <span className={className}>{formatted}</span>;
};
