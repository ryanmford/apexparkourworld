import { useSyncExternalStore } from "react";

interface MediaQueryRegistryEntry {
  mql: MediaQueryList;
  listeners: Set<() => void>;
  onChange: () => void;
}

const registry = new Map<string, MediaQueryRegistryEntry>();

function getRegistryEntry(query: string): MediaQueryRegistryEntry | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  const existing = registry.get(query);
  if (existing) return existing;

  const mql = window.matchMedia(query);
  const listeners = new Set<() => void>();
  const onChange = () => {
    listeners.forEach((cb) => cb());
  };
  if (typeof mql.addEventListener === "function") {
    mql.addEventListener("change", onChange);
  } else if (typeof mql.addListener === "function") {
    mql.addListener(onChange);
  }
  const entry: MediaQueryRegistryEntry = { mql, listeners, onChange };
  registry.set(query, entry);
  return entry;
}

/**
 * Shared `useSyncExternalStore`-backed media query hook.
 * Deduplicates `window.matchMedia` listeners per query string across the entire tree.
 */
export function useMediaQuery(query: string, serverSnapshot = false): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      const entry = getRegistryEntry(query);
      if (!entry) return () => {};
      entry.listeners.add(onStoreChange);
      return () => {
        entry.listeners.delete(onStoreChange);
      };
    },
    () => {
      const entry = getRegistryEntry(query);
      return entry ? entry.mql.matches : serverSnapshot;
    },
    () => serverSnapshot,
  );
}

/**
 * Shared reactive `prefers-reduced-motion: reduce` hook.
 */
export function useReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)", false);
}

/**
 * Imperative snapshot helper for non-React callers (animations, scroll utilities).
 */
export function matchesMediaQuery(query: string): boolean {
  const entry = getRegistryEntry(query);
  return entry ? entry.mql.matches : false;
}
