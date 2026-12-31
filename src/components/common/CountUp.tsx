import React, { useEffect, useRef } from "react";
import { matchesMediaQuery } from "../../hooks/useMediaQuery";

interface CountUpProps {
  value: number;
  duration?: number;
  decimals?: number;
  className?: string;
  cacheKey?: string;
}

const animatedKeys = new Set<string>();
const lastValuesByKey = new Map<string, number>();

const prefersReducedMotion = () => matchesMediaQuery("(prefers-reduced-motion: reduce)");

function formatCountValue(num: number, decimals: number): string {
  return decimals > 0 ? num.toFixed(decimals) : Math.round(num).toLocaleString();
}

/** Test-only reset helper */
export function __resetCountUpCacheForTests(): void {
  animatedKeys.clear();
  lastValuesByKey.clear();
}

export const CountUp: React.FC<CountUpProps> = ({
  value,
  duration = 520,
  decimals = 0,
  className,
  cacheKey,
}) => {
  const numRef = useRef<HTMLSpanElement>(null);
  const prevRef = useRef<number | null>(
    cacheKey && lastValuesByKey.has(cacheKey) ? (lastValuesByKey.get(cacheKey) ?? null) : null,
  );
  const finalFormatted = formatCountValue(value, decimals);

  useEffect(() => {
    const node = numRef.current;
    if (!node) return;

    const alreadyAnimatedKey = Boolean(cacheKey && animatedKeys.has(cacheKey));
    const priorVal = prevRef.current;

    if (prefersReducedMotion() || duration <= 0 || value === 0) {
      node.textContent = formatCountValue(value, decimals);
      prevRef.current = value;
      if (cacheKey && value > 0) {
        animatedKeys.add(cacheKey);
        lastValuesByKey.set(cacheKey, value);
      }
      return;
    }

    let startVal: number;
    if (!alreadyAnimatedKey && priorVal === null) {
      startVal = 0;
    } else if (priorVal !== null && priorVal !== value) {
      startVal = priorVal;
    } else {
      node.textContent = formatCountValue(value, decimals);
      prevRef.current = value;
      if (cacheKey) {
        animatedKeys.add(cacheKey);
        lastValuesByKey.set(cacheKey, value);
      }
      return;
    }

    if (cacheKey) {
      animatedKeys.add(cacheKey);
      lastValuesByKey.set(cacheKey, value);
    }

    const diff = value - startVal;
    if (diff === 0) {
      node.textContent = formatCountValue(value, decimals);
      prevRef.current = value;
      return;
    }

    node.textContent = formatCountValue(startVal, decimals);
    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.max(0, now - startTime);
      const progress = Math.min(1, elapsed / duration);
      // Quartic ease-out: crisp arrival with zero React component re-renders
      const eased = 1 - Math.pow(1 - progress, 4);
      const next = startVal + diff * eased;
      node.textContent = formatCountValue(
        progress < 1 ? next : value,
        decimals,
      );
      prevRef.current = progress < 1 ? next : value;
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      prevRef.current = value;
      node.textContent = formatCountValue(value, decimals);
    };
  }, [value, duration, decimals, cacheKey]);

  return (
    <span className={className} aria-label={finalFormatted}>
      <span ref={numRef} aria-hidden="true">
        {finalFormatted}
      </span>
    </span>
  );
};
