import React, { lazy } from "react";
import { getLazyRetryEpoch } from "./pwa-reload-guard";

const DEFAULT_RETRY_DELAYS_MS =
  typeof import.meta !== "undefined" && import.meta.env?.MODE === "test"
    ? ([5, 10, 15] as const)
    : ([300, 800, 1600] as const);

export async function retryDynamicImport<T>(
  factory: () => Promise<T>,
  delaysMs: readonly number[] = DEFAULT_RETRY_DELAYS_MS,
): Promise<T> {
  let firstError: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return await factory();
    } catch (err) {
      if (attempt === 0) {
        firstError = err;
      }
      // Fail immediately when offline so offline modal/view boundaries render without lag
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw firstError;
      }
      if (attempt >= delaysMs.length) {
        break;
      }
      const waitMs = delaysMs[attempt] ?? 300;
      await new Promise((resolve) => globalThis.setTimeout(resolve, waitMs));
    }
  }
  throw firstError;
}

/**
 * Wraps dynamic module imports with exponential backoff retries (`300ms -> 800ms -> 1600ms`)
 * and re-creates the underlying `React.lazy` boundary whenever `bumpLazyRetryEpoch()` increments,
 * ensuring transient cellular drops never permanently cache a rejected import promise.
 */
export function createResettableLazy<T>(
  factory: () => Promise<{ default: T }>,
  delaysMs?: readonly number[],
): T {
  const typedFactory = factory as unknown as () => Promise<{
    default: React.ComponentType<Record<string, unknown>>;
  }>;
  let cachedEpoch = -1;
  let LazyComp = lazy(() => retryDynamicImport(typedFactory, delaysMs));
  const ResettableLazy = (props: Record<string, unknown>) => {
    const epoch = getLazyRetryEpoch();
    if (epoch !== cachedEpoch) {
      cachedEpoch = epoch;
      LazyComp = lazy(() => retryDynamicImport(typedFactory, delaysMs));
    }
    return React.createElement(LazyComp, props);
  };
  return ResettableLazy as unknown as T;
}
