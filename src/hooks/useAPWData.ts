import { useCallback, useEffect, useRef } from "react";
import localforage from "localforage";
import { CONFIG, serializeSnapshot } from "../lib/apw-utils";
import { useDataStore } from "../store/useDataStore";
import type { RawAPWPayloads } from "../lib/apw-compute";
import type { Athlete, ComputedAPWState, SerializedAPWSnapshot } from "../types";

const IS_STATIC_DEPLOY = import.meta.env.VITE_STATIC_DEPLOY === "true";
const STATIC_POLL_INTERVAL_MS = 10 * 60 * 1000;
const STATIC_VISIBILITY_THROTTLE_MS = 5 * 60 * 1000;
const SERVER_VISIBILITY_THROTTLE_MS = 60 * 1000;
const STATIC_SNAPSHOT_FRESH_MS = 45 * 60 * 1000;
const PREFETCH_HOVER_DEBOUNCE_MS = 130;
const MAX_CONCURRENT_PREFETCH = 2;

const inflightDetails = new Map<string, Promise<Athlete | null>>();
const prefetchTimers = new Map<string, number>();

function getAthleteCacheKey(slug: string): string {
  return `apw_athlete_detail_v1_${slug}`;
}

/**
 * Fetches full per-athlete runs, audits, and Foundations assignments from `/api/athletes/:slug`.
 * Deduplicates concurrent requests and falls back to IndexedDB if offline.
 * No-op on static GitHub Pages builds (where the full snapshot is already local).
 */
export async function fetchAthleteDetail(
  slug: string,
  force = false,
): Promise<Athlete | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized || !/^[a-z0-9-]{1,80}$/.test(normalized)) return null;

  const store = useDataStore.getState();
  const existing = store.bySlug[normalized];
  if (IS_STATIC_DEPLOY) {
    return existing || null;
  }
  if (!force && existing?.detailsLoaded) {
    return existing;
  }

  const inflight = inflightDetails.get(normalized);
  if (inflight) return inflight;

  const task = (async (): Promise<Athlete | null> => {
    useDataStore.getState().setDetailLoading(normalized, true);
    try {
      const res = await fetch(`/api/athletes/${encodeURIComponent(normalized)}`, {
        cache: force ? "no-store" : "default",
      });
      if (res.ok) {
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const payload = (await res.json()) as { athlete?: Athlete };
          if (payload?.athlete && payload.athlete.slug) {
            useDataStore.getState().hydrateAthleteDetail(payload.athlete);
            localforage
              .setItem(getAthleteCacheKey(normalized), payload.athlete)
              .catch(() => {});
            return payload.athlete;
          }
        }
      }
    } catch {
      // Offline or server unavailable — try localforage cached detail
      try {
        const cached = await localforage.getItem<Athlete>(getAthleteCacheKey(normalized));
        if (cached && cached.slug) {
          useDataStore.getState().hydrateAthleteDetail(cached);
          return cached;
        }
      } catch {
        // ignore storage errors
      }
    } finally {
      useDataStore.getState().setDetailLoading(normalized, false);
      inflightDetails.delete(normalized);
    }
    return useDataStore.getState().bySlug[normalized] || null;
  })();

  inflightDetails.set(normalized, task);
  return task;
}

/**
 * Speculatively prefetches an athlete's full detail record on hover/focus with
 * a short hover-intent debounce and concurrency cap so fast pointer sweeps
 * never flood `/api/athletes/:slug`.
 */
export function prefetchAthleteDetail(slug: string): void {
  if (IS_STATIC_DEPLOY || !slug) return;
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return;
  const existing = useDataStore.getState().bySlug[normalized];
  if (existing?.detailsLoaded) return;
  if (inflightDetails.has(normalized) || prefetchTimers.has(normalized)) return;

  if (typeof window === "undefined") {
    if (inflightDetails.size < MAX_CONCURRENT_PREFETCH) {
      void fetchAthleteDetail(normalized, false);
    }
    return;
  }

  const timerId = window.setTimeout(() => {
    prefetchTimers.delete(normalized);
    if (inflightDetails.size >= MAX_CONCURRENT_PREFETCH) return;
    const current = useDataStore.getState().bySlug[normalized];
    if (current?.detailsLoaded || inflightDetails.has(normalized)) return;
    void fetchAthleteDetail(normalized, false);
  }, PREFETCH_HOVER_DEBOUNCE_MS);

  prefetchTimers.set(normalized, timerId);
}

/**
 * Cancels a pending debounced prefetch when the pointer leaves a row before intent threshold.
 */
export function cancelPrefetchAthleteDetail(slug?: string): void {
  if (typeof window === "undefined") return;
  if (!slug) {
    prefetchTimers.forEach((id) => window.clearTimeout(id));
    prefetchTimers.clear();
    return;
  }
  const normalized = slug.trim().toLowerCase();
  const timerId = prefetchTimers.get(normalized);
  if (timerId !== undefined) {
    window.clearTimeout(timerId);
    prefetchTimers.delete(normalized);
  }
}

function runComputeInWorker(
  payload: RawAPWPayloads,
  timeoutMs = 15000,
): Promise<ComputedAPWState> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../workers/dataWorker.ts", import.meta.url), {
      type: "module",
    });
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;

    const cleanup = () => {
      worker.terminate();
      clearTimeout(timer);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Worker computation timed out"));
    }, timeoutMs);

    worker.addEventListener("message", (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || msg.requestId !== requestId || settled) return;
      settled = true;
      cleanup();
      if (msg.type === "COMPUTE_SUCCESS") {
        resolve(msg.result as ComputedAPWState);
      } else {
        reject(new Error(msg.error || "Worker compute error"));
      }
    });

    worker.addEventListener("error", (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(err.message || "Worker runtime error"));
    });

    worker.postMessage({ type: "COMPUTE_APW_STATE", requestId, payload });
  });
}

async function computeStateWithFallback(
  rawPayloads: RawAPWPayloads,
): Promise<ComputedAPWState> {
  try {
    return await runComputeInWorker(rawPayloads);
  } catch {
    const { computeAPWState } = await import("../lib/apw-compute");
    return computeAPWState(rawPayloads);
  }
}

export const useAPWData = (initialProfileSlug?: string | null) => {
  const hydrateState = useDataStore((s) => s.hydrateState);
  const setFetchStatus = useDataStore((s) => s.setFetchStatus);
  const refreshTrigger = useDataStore((s) => s.refreshTrigger);
  const inFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const initialSlugRef = useRef(initialProfileSlug);

  const syncData = useCallback(
    async (isInitial: boolean, forceRefresh = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      let restoredFromCache = false;

      if (isInitial) {
        // Evict legacy v2 cache entries in the background to reclaim IndexedDB quota
        Promise.all(
          CONFIG.LEGACY_CACHE_KEYS.map((key) => localforage.removeItem(key).catch(() => {})),
        ).catch(() => {});

        // On cold profile deep links, fetch single-athlete detail in parallel with directory snapshot
        if (!IS_STATIC_DEPLOY && initialSlugRef.current) {
          void fetchAthleteDetail(initialSlugRef.current, false);
        }

        try {
          const cached = await localforage.getItem<ComputedAPWState | SerializedAPWSnapshot>(
            CONFIG.SNAPSHOT_KEY,
          );
          if (cached && Array.isArray(cached.allAthletes) && cached.allAthletes.length > 0) {
            hydrateState(cached);
            restoredFromCache = true;
          }
        } catch {
          // ignore IndexedDB errors
        }
      }

      setFetchStatus({
        isLoading: !restoredFromCache && useDataStore.getState().allAthletes.length === 0,
        isSyncing: true,
        hasError: false,
      });

      try {
        let snapshotDone = false;

        if (!IS_STATIC_DEPLOY) {
          // Fast path: server-aggregated lean directory snapshot with ETag + compression
          try {
            const savedEtag =
              !forceRefresh && (restoredFromCache || !isInitial)
                ? await localforage.getItem<string>(CONFIG.ETAG_KEY)
                : null;
            const headers: Record<string, string> = {};
            if (savedEtag) {
              headers["If-None-Match"] = savedEtag;
            }
            const endpoint = forceRefresh ? "/api/snapshot?refresh=1" : "/api/snapshot";
            const res = await fetch(endpoint, {
              headers,
              cache: forceRefresh ? "no-store" : "no-cache",
            });
            if (res.status === 304) {
              setFetchStatus({ isLoading: false, isSyncing: false, hasError: false });
              snapshotDone = true;
            } else if (res.ok) {
              const contentType = res.headers.get("content-type") || "";
              if (contentType.includes("application/json")) {
                const payload = (await res.json()) as
                  | ComputedAPWState
                  | SerializedAPWSnapshot;
                if (payload && Array.isArray(payload.allAthletes)) {
                  hydrateState(payload);
                  const etag = res.headers.get("etag");
                  const toStore =
                    "version" in payload && (payload.version === 3 || payload.version === 4)
                      ? payload
                      : serializeSnapshot(payload as ComputedAPWState);
                  await localforage.setItem(CONFIG.SNAPSHOT_KEY, toStore).catch(() => {});
                  if (etag) {
                    await localforage.setItem(CONFIG.ETAG_KEY, etag).catch(() => {});
                  }
                  snapshotDone = true;
                }
              }
            }
          } catch {
            // Fall through to direct Google Sheets worker path
          }
        } else if (!forceRefresh) {
          // Static deploy fast path: check prebuilt snapshot.json (even when IndexedDB had older data)
          // and skip the 23-request direct Google Sheets scrape if the build snapshot is still fresh.
          try {
            const staticRes = await fetch(`${import.meta.env.BASE_URL}snapshot.json`, {
              cache: "no-cache",
            });
            if (staticRes.ok) {
              const contentType = staticRes.headers.get("content-type") || "";
              if (contentType.includes("application/json")) {
                const prebuilt = (await staticRes.json()) as
                  | ComputedAPWState
                  | SerializedAPWSnapshot;
                if (
                  prebuilt &&
                  Array.isArray(prebuilt.allAthletes) &&
                  prebuilt.allAthletes.length > 0
                ) {
                  const currentUpdated = useDataStore.getState().lastUpdated || 0;
                  const prebuiltTs = prebuilt.generatedAt || 0;
                  const isFresh =
                    prebuiltTs > 0 && Date.now() - prebuiltTs < STATIC_SNAPSHOT_FRESH_MS;
                  if (!restoredFromCache || prebuiltTs > currentUpdated) {
                    hydrateState(prebuilt);
                    await localforage
                      .setItem(CONFIG.SNAPSHOT_KEY, prebuilt)
                      .catch(() => {});
                  }
                  if (isFresh) {
                    setFetchStatus({ isLoading: false, isSyncing: false, hasError: false });
                    snapshotDone = true;
                  } else {
                    setFetchStatus({ isLoading: false, isSyncing: true, hasError: false });
                  }
                }
              }
            }
          } catch {
            // Ignore missing static snapshot and proceed to live Google Sheets fetch
          }
        }

        // Live sync via direct Google Sheets CSV -> Web Worker (primary on static deploys, fallback on server)
        if (!snapshotDone) {
          const { fetchAPWPayloads } = await import("../lib/apw-sheets");
          const rawPayloads = await fetchAPWPayloads({
            timeoutMs: 12000,
            memberTimeoutMs: 8000,
            retries: 0,
            batchSize: 6,
          });
          const computed = await computeStateWithFallback(rawPayloads);
          if (computed.allAthletes.length > 0 || useDataStore.getState().allAthletes.length === 0) {
            hydrateState(computed);
            await localforage
              .setItem(CONFIG.SNAPSHOT_KEY, serializeSnapshot(computed))
              .catch(() => {});
          } else {
            setFetchStatus({ isLoading: false, isSyncing: false, hasError: false });
          }
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to sync data";
        const hasCachedData = useDataStore.getState().allAthletes.length > 0;
        setFetchStatus({
          isLoading: false,
          isSyncing: false,
          hasError: !hasCachedData,
          errorMessage: hasCachedData ? null : message,
        });
      } finally {
        lastSyncAtRef.current = Date.now();
        inFlightRef.current = false;
      }
    },
    [hydrateState, setFetchStatus],
  );

  useEffect(() => {
    syncData(true, false);
    const pollInterval = IS_STATIC_DEPLOY
      ? STATIC_POLL_INTERVAL_MS
      : CONFIG.REFRESH_INTERVAL_MS;
    const visibilityThrottle = IS_STATIC_DEPLOY
      ? STATIC_VISIBILITY_THROTTLE_MS
      : SERVER_VISIBILITY_THROTTLE_MS;

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        syncData(false, false);
      }
    }, pollInterval);

    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastSyncAtRef.current >= visibilityThrottle
      ) {
        syncData(false, false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [syncData]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      syncData(false, true);
    }
  }, [refreshTrigger, syncData]);
};
