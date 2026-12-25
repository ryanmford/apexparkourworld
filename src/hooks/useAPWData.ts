import { useCallback, useEffect, useRef } from "react";
import { idbCache } from "../lib/idb-cache";
import {
  CONFIG,
  createFoldedSlug,
  isAthleteDetailsHydrated,
  serializeDirectorySnapshot,
  serializeSnapshot,
} from "../lib/apw-utils";
import { resolveAthleteLookup } from "../lib/apw-meta";
import { useDataStore } from "../store/useDataStore";
import type { RawAPWPayloads } from "../lib/apw-compute";
import type { Athlete, ComputedAPWState, SerializedAPWSnapshot } from "../types";

const IS_STATIC_DEPLOY = import.meta.env.VITE_STATIC_DEPLOY === "true";
const STATIC_POLL_INTERVAL_MS = 10 * 60 * 1000;
const STATIC_VISIBILITY_THROTTLE_MS = 5 * 60 * 1000;
const SERVER_VISIBILITY_THROTTLE_MS = 60 * 1000;
const STATIC_SNAPSHOT_FRESH_MS = 70 * 60 * 1000;
export const ETAG_HINT_STORAGE_KEY = "apw_etag_hint_v1";
const PREFETCH_HOVER_DEBOUNCE_MS = 130;
const MAX_CONCURRENT_PREFETCH = 2;
const ATHLETE_LRU_KEY = "apw_athlete_detail_lru_v3";
const MAX_CACHED_ATHLETES = 40;
const MAX_IN_MEMORY_DETAILS = 80;
const WORKER_IDLE_TTL_MS = 30_000;

const inflightDetails = new Map<string, Promise<Athlete | null>>();
const inflightPrefetches = new Map<string, Promise<Athlete | null>>();
const inMemoryAthleteDetails = new Map<string, Athlete>();
const prefetchTimers = new Map<string, number>();
let primedInitialSnapshotPromise: Promise<Response> | null = null;
let primedSentEtagHint = false;

/**
 * Purges the localStorage ETag hint used by `primeInitialSnapshotFetch` so an empty or evicted
 * IndexedDB snapshot never receives a 304 Not Modified without a local payload to hydrate.
 */
export function clearSyncEtagHint(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(ETAG_HINT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function setInMemoryAthleteDetail(slug: string, athlete: Athlete): void {
  inMemoryAthleteDetails.delete(slug);
  inMemoryAthleteDetails.set(slug, athlete);
  if (inMemoryAthleteDetails.size > MAX_IN_MEMORY_DETAILS) {
    const oldest = inMemoryAthleteDetails.keys().next().value;
    if (oldest) inMemoryAthleteDetails.delete(oldest);
  }
}

function hasHydratedFoundationsAssignments(athlete?: Athlete | null): boolean {
  return Boolean(
    athlete?.foundations &&
      Array.isArray(athlete.foundations.assignments) &&
      athlete.foundations.assignments.length > 0,
  );
}

function canMergeFoundationsOntoLiveRecord(
  incoming: Athlete,
  existingSummary?: Athlete,
): boolean {
  return Boolean(
    existingSummary &&
      (existingSummary.totalRuns === 0 || existingSummary.runs.length > 0) &&
      !hasHydratedFoundationsAssignments(existingSummary) &&
      hasHydratedFoundationsAssignments(incoming),
  );
}

function isIncomingDetailDegraded(incoming: Athlete, existingSummary?: Athlete): boolean {
  if (!existingSummary) return false;
  return (
    (existingSummary.speedRuns > 0 && (incoming.speedRuns || 0) === 0) ||
    (existingSummary.skillRuns > 0 && (incoming.skillRuns || 0) === 0) ||
    (existingSummary.freeRuns > 0 && (incoming.freeRuns || 0) === 0) ||
    ((existingSummary.setterStats?.totalSets || 0) > 0 &&
      (!(incoming.setterStats?.totalSets) ||
        !Array.isArray(incoming.setterCourses) ||
        incoming.setterCourses.length === 0))
  );
}

function matchesDirectoryScalars(warm: Athlete, summary?: Athlete): boolean {
  if (!summary) return true;
  return (
    warm.totalRuns === summary.totalRuns &&
    warm.speedRuns === summary.speedRuns &&
    warm.skillRuns === summary.skillRuns &&
    warm.freeRuns === summary.freeRuns &&
    (warm.videoProofCount || 0) === (summary.videoProofCount || 0) &&
    warm.latestActivityDate === summary.latestActivityDate &&
    (warm.coaching?.total || 0) === (summary.coaching?.total || 0) &&
    (warm.setterStats?.totalSets || 0) === (summary.setterStats?.totalSets || 0) &&
    (warm.foundations?.completedCount || 0) === (summary.foundations?.completedCount || 0) &&
    Boolean(warm.foundations?.earned) === Boolean(summary.foundations?.earned)
  );
}

/**
 * Resets module-level detail prefetch caches between unit tests.
 */
export function clearInMemoryAthleteDetailsForTests(): void {
  cancelPrefetchAthleteDetail();
  inMemoryAthleteDetails.clear();
  inflightPrefetches.clear();
  inflightDetails.clear();
  primedInitialSnapshotPromise = null;
  primedSentEtagHint = false;
}

/**
 * Starts the initial directory snapshot request in `main.tsx` before React mounts
 * so network RTT overlaps JS execution and IndexedDB hydration.
 */
export function primeInitialSnapshotFetch(): void {
  if (typeof window === "undefined" || primedInitialSnapshotPromise) return;
  try {
    primedSentEtagHint = false;
    if (IS_STATIC_DEPLOY) {
      primedInitialSnapshotPromise = fetch(`${import.meta.env.BASE_URL}snapshot-directory.json`, {
        cache: "no-cache",
      });
    } else {
      const headers: Record<string, string> = {};
      try {
        const etagHint = localStorage.getItem(ETAG_HINT_STORAGE_KEY);
        if (etagHint) {
          headers["If-None-Match"] = etagHint;
          primedSentEtagHint = true;
        }
      } catch {
        // ignore storage errors
      }
      primedInitialSnapshotPromise = fetch("/api/snapshot", {
        headers,
        cache: "no-cache",
      });
    }
    primedInitialSnapshotPromise.catch(() => {});
  } catch {
    primedInitialSnapshotPromise = null;
    primedSentEtagHint = false;
  }
}

/**
 * Fires the single-athlete detail JSON request in `main.tsx` on cold `/players/:slug`,
 * `/setters/:slug`, and `/coaches/:slug` deep links so directory snapshot, passport chunk,
 * and detail shard resolve concurrently.
 */
export function primeInitialAthleteDetailFetch(rawSlug?: string | null): void {
  if (typeof window === "undefined" || !rawSlug) return;
  const trimmed = rawSlug.trim();
  if (!trimmed || trimmed.length > 160) return;
  const normalized = (
    /^[a-z0-9-]{1,80}$/i.test(trimmed) ? trimmed.toLowerCase() : createFoldedSlug(trimmed)
  )
    .trim()
    .toLowerCase();
  if (!normalized || !/^[a-z0-9-]{1,80}$/.test(normalized)) return;
  if (inflightPrefetches.has(normalized) || inflightDetails.has(normalized)) return;
  void warmAthleteDetailSilently(normalized);
}

function getAthleteCacheKey(slug: string): string {
  return `apw_athlete_detail_v3_${slug}`;
}

async function saveCachedAthleteDetail(slug: string, athlete: Athlete): Promise<void> {
  try {
    await idbCache.setItem(getAthleteCacheKey(slug), athlete);
    const existingLru = (await idbCache.getItem<string[]>(ATHLETE_LRU_KEY)) || [];
    const nextLru = [slug, ...existingLru.filter((item) => item !== slug)];
    if (nextLru.length > MAX_CACHED_ATHLETES) {
      const evicted = nextLru.slice(MAX_CACHED_ATHLETES);
      await Promise.all(
        evicted.map((oldSlug) => idbCache.removeItem(getAthleteCacheKey(oldSlug)).catch(() => {})),
      );
      nextLru.length = MAX_CACHED_ATHLETES;
    }
    await idbCache.setItem(ATHLETE_LRU_KEY, nextLru);
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Warms an athlete's detail record into memory + IndexedDB without mutating Zustand state,
 * ensuring row pointer sweeps cause zero React re-renders.
 */
function warmAthleteDetailSilently(normalized: string): Promise<Athlete | null> {
  const existingPrefetch = inflightPrefetches.get(normalized);
  if (existingPrefetch) return existingPrefetch;

  const task = (async (): Promise<Athlete | null> => {
    try {
      const endpoint = IS_STATIC_DEPLOY
        ? `${import.meta.env.BASE_URL}athletes/${encodeURIComponent(normalized)}.json`
        : `/api/athletes/${encodeURIComponent(normalized)}`;
      const res = await fetch(endpoint, { cache: "no-cache" });
      if (!res.ok) return null;
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) return null;
      const payload = (await res.json()) as { athlete?: Athlete };
      if (!payload?.athlete?.slug) return null;
      const existingSummary = useDataStore.getState().bySlug[normalized];
      if (
        isIncomingDetailDegraded(payload.athlete, existingSummary) &&
        !canMergeFoundationsOntoLiveRecord(payload.athlete, existingSummary)
      ) {
        return null;
      }
      setInMemoryAthleteDetail(normalized, payload.athlete);
      void saveCachedAthleteDetail(normalized, payload.athlete);
      return payload.athlete;
    } catch {
      return null;
    }
  })();

  inflightPrefetches.set(normalized, task);
  void task.finally(() => {
    if (inflightPrefetches.get(normalized) === task) {
      inflightPrefetches.delete(normalized);
    }
  });
  return task;
}

/**
 * Fetches full per-athlete runs, audits, and Foundations assignments from `/api/athletes/:slug`
 * (or `${BASE_URL}athletes/:slug.json` on static GitHub Pages builds).
 * Deduplicates concurrent requests, promotes warm hover-prefetched records synchronously,
 * falls back to IndexedDB if offline, and records errors cleanly.
 */
export async function fetchAthleteDetail(
  slug: string,
  force = false,
): Promise<Athlete | null> {
  const rawTrimmed = (slug || "").trim();
  if (!rawTrimmed || rawTrimmed.length > 160) return null;

  const store = useDataStore.getState();
  const resolvedExisting = resolveAthleteLookup(rawTrimmed, store.allAthletes, store.bySlug);
  const normalized = (
    resolvedExisting?.slug ||
    (/^[a-z0-9-]{1,80}$/i.test(rawTrimmed) ? rawTrimmed.toLowerCase() : createFoldedSlug(rawTrimmed))
  )
    .trim()
    .toLowerCase();
  if (!normalized || !/^[a-z0-9-]{1,80}$/.test(normalized)) return null;

  const existing = resolvedExisting || store.bySlug[normalized];
  if (!force && isAthleteDetailsHydrated(existing)) {
    return existing!;
  }

  if (!force) {
    const warm = inMemoryAthleteDetails.get(normalized);
    if (warm && isAthleteDetailsHydrated({ ...warm, detailsLoaded: true })) {
      if (!isIncomingDetailDegraded(warm, existing) && matchesDirectoryScalars(warm, existing)) {
        useDataStore.getState().hydrateAthleteDetail(warm);
        return useDataStore.getState().bySlug[normalized] || warm;
      }
      if (canMergeFoundationsOntoLiveRecord(warm, existing)) {
        const merged: Athlete = {
          ...existing!,
          foundations: warm.foundations,
          detailsLoaded: true,
        };
        useDataStore.getState().hydrateAthleteDetail(merged);
        return useDataStore.getState().bySlug[normalized] || merged;
      }
    }
  }

  const inflight = inflightDetails.get(normalized);
  if (inflight) return inflight;

  const task = (async (): Promise<Athlete | null> => {
    if (!force) {
      const pendingPrefetch = inflightPrefetches.get(normalized);
      if (pendingPrefetch) {
        const prefetched = await pendingPrefetch;
        const latestSummary = useDataStore.getState().bySlug[normalized];
        if (prefetched && isAthleteDetailsHydrated({ ...prefetched, detailsLoaded: true })) {
          if (
            !isIncomingDetailDegraded(prefetched, latestSummary) &&
            matchesDirectoryScalars(prefetched, latestSummary)
          ) {
            useDataStore.getState().hydrateAthleteDetail(prefetched);
            return useDataStore.getState().bySlug[normalized] || prefetched;
          }
          if (canMergeFoundationsOntoLiveRecord(prefetched, latestSummary)) {
            const merged: Athlete = {
              ...latestSummary!,
              foundations: prefetched.foundations,
              detailsLoaded: true,
            };
            useDataStore.getState().hydrateAthleteDetail(merged);
            return useDataStore.getState().bySlug[normalized] || merged;
          }
        }
      }
    }

    useDataStore.getState().setDetailLoading(normalized, true);
    let lastError = "Unable to load full record details.";
    try {
      const endpoint = IS_STATIC_DEPLOY
        ? `${import.meta.env.BASE_URL}athletes/${encodeURIComponent(normalized)}.json`
        : `/api/athletes/${encodeURIComponent(normalized)}${force ? "?refresh=1" : ""}`;
      const res = await fetch(endpoint, {
        cache: force ? "no-store" : "no-cache",
      });
      if (res.ok) {
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const payload = (await res.json()) as { athlete?: Athlete };
          if (payload?.athlete && payload.athlete.slug) {
            const existingSummary = useDataStore.getState().bySlug[normalized];
            if (!isIncomingDetailDegraded(payload.athlete, existingSummary)) {
              setInMemoryAthleteDetail(normalized, payload.athlete);
              useDataStore.getState().hydrateAthleteDetail(payload.athlete);
              void saveCachedAthleteDetail(normalized, payload.athlete);
              return useDataStore.getState().bySlug[normalized] || payload.athlete;
            }
            if (canMergeFoundationsOntoLiveRecord(payload.athlete, existingSummary)) {
              const merged: Athlete = {
                ...existingSummary!,
                foundations: payload.athlete.foundations,
                detailsLoaded: true,
              };
              setInMemoryAthleteDetail(normalized, merged);
              useDataStore.getState().hydrateAthleteDetail(merged);
              void saveCachedAthleteDetail(normalized, merged);
              return useDataStore.getState().bySlug[normalized] || merged;
            }
          }
        }
      } else if (res.status === 404) {
        lastError = "Detailed record not found on the server.";
      } else {
        lastError = `Server returned status ${res.status}.`;
      }
    } catch {
      lastError = "Connection unavailable. Could not load full run history.";
    }

    // Fall back to cached IndexedDB detail if available
    try {
      const cached = await idbCache.getItem<Athlete>(getAthleteCacheKey(normalized));
      const existingSummary = useDataStore.getState().bySlug[normalized];
      if (cached && cached.slug) {
        if (!isIncomingDetailDegraded(cached, existingSummary)) {
          setInMemoryAthleteDetail(normalized, cached);
          useDataStore.getState().hydrateAthleteDetail(cached);
          useDataStore.getState().setDetailLoading(normalized, false);
          return useDataStore.getState().bySlug[normalized] || cached;
        }
        if (canMergeFoundationsOntoLiveRecord(cached, existingSummary)) {
          const merged: Athlete = {
            ...existingSummary!,
            foundations: cached.foundations,
            detailsLoaded: true,
          };
          setInMemoryAthleteDetail(normalized, merged);
          useDataStore.getState().hydrateAthleteDetail(merged);
          useDataStore.getState().setDetailLoading(normalized, false);
          return useDataStore.getState().bySlug[normalized] || merged;
        }
      }
    } catch {
      // ignore storage errors
    }

    useDataStore.getState().setDetailError(normalized, lastError);
    useDataStore.getState().setDetailLoading(normalized, false);
    return useDataStore.getState().bySlug[normalized] || null;
  })();

  inflightDetails.set(normalized, task);
  void task.finally(() => {
    if (inflightDetails.get(normalized) === task) {
      inflightDetails.delete(normalized);
    }
  });
  return task;
}

/**
 * Speculatively prefetches an athlete's full detail record into memory + IndexedDB on hover/focus
 * with a short hover-intent debounce and concurrency cap so fast pointer sweeps never flood endpoints
 * or trigger Zustand store updates.
 */
export function prefetchAthleteDetail(slug: string): void {
  if (!slug) return;
  const store = useDataStore.getState();
  const resolved = resolveAthleteLookup(slug, store.allAthletes, store.bySlug);
  const normalized = (resolved?.slug || createFoldedSlug(slug)).trim().toLowerCase();
  if (!normalized || !/^[a-z0-9-]{1,80}$/.test(normalized)) return;
  const existing = resolved || store.bySlug[normalized];
  if (isAthleteDetailsHydrated(existing)) return;
  const warm = inMemoryAthleteDetails.get(normalized);
  if (warm && isAthleteDetailsHydrated({ ...warm, detailsLoaded: true }) && matchesDirectoryScalars(warm, existing)) {
    return;
  }
  if (
    inflightDetails.has(normalized) ||
    inflightPrefetches.has(normalized) ||
    prefetchTimers.has(normalized)
  ) {
    return;
  }

  if (typeof window === "undefined") {
    if (inflightDetails.size + inflightPrefetches.size < MAX_CONCURRENT_PREFETCH) {
      void warmAthleteDetailSilently(normalized);
    }
    return;
  }

  const timerId = window.setTimeout(() => {
    prefetchTimers.delete(normalized);
    if (inflightDetails.size + inflightPrefetches.size >= MAX_CONCURRENT_PREFETCH) return;
    const current = useDataStore.getState().bySlug[normalized];
    if (
      isAthleteDetailsHydrated(current) ||
      inflightDetails.has(normalized) ||
      inflightPrefetches.has(normalized)
    ) {
      return;
    }
    const currentWarm = inMemoryAthleteDetails.get(normalized);
    if (
      currentWarm &&
      isAthleteDetailsHydrated({ ...currentWarm, detailsLoaded: true }) &&
      matchesDirectoryScalars(currentWarm, current)
    ) {
      return;
    }
    void warmAthleteDetailSilently(normalized);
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

interface PendingWorkerJob {
  resolve: (state: ComputedAPWState) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let sharedComputeWorker: Worker | null = null;
let workerIdleTimer: ReturnType<typeof setTimeout> | null = null;
const pendingWorkerJobs = new Map<string, PendingWorkerJob>();

function scheduleWorkerIdleTermination(): void {
  if (workerIdleTimer) {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = null;
  }
  if (pendingWorkerJobs.size > 0 || !sharedComputeWorker) return;
  workerIdleTimer = setTimeout(() => {
    workerIdleTimer = null;
    if (pendingWorkerJobs.size === 0 && sharedComputeWorker) {
      sharedComputeWorker.terminate();
      sharedComputeWorker = null;
    }
  }, WORKER_IDLE_TTL_MS);
}

function disposeSharedWorkerWithError(err: Error): void {
  if (workerIdleTimer) {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = null;
  }
  if (sharedComputeWorker) {
    sharedComputeWorker.terminate();
    sharedComputeWorker = null;
  }
  const jobs = Array.from(pendingWorkerJobs.values());
  pendingWorkerJobs.clear();
  for (const job of jobs) {
    clearTimeout(job.timer);
    job.reject(err);
  }
}

function getSharedComputeWorker(): Worker {
  if (workerIdleTimer) {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = null;
  }
  if (sharedComputeWorker) return sharedComputeWorker;

  const worker = new Worker(new URL("../workers/dataWorker.ts", import.meta.url), {
    type: "module",
  });

  worker.addEventListener("message", (event: MessageEvent) => {
    const msg = event.data;
    if (!msg || typeof msg.requestId !== "string") return;
    const job = pendingWorkerJobs.get(msg.requestId);
    if (!job) return;
    pendingWorkerJobs.delete(msg.requestId);
    clearTimeout(job.timer);
    scheduleWorkerIdleTermination();
    if (msg.type === "COMPUTE_SUCCESS") {
      job.resolve(msg.result as ComputedAPWState);
    } else {
      job.reject(new Error(msg.error || "Worker compute error"));
    }
  });

  worker.addEventListener("error", (err) => {
    disposeSharedWorkerWithError(new Error(err.message || "Worker runtime error"));
  });

  sharedComputeWorker = worker;
  return worker;
}

function runComputeInWorker(
  payload: RawAPWPayloads,
  previousAthletes?: Athlete[],
  timeoutMs = 15000,
): Promise<ComputedAPWState> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = getSharedComputeWorker();
    } catch (err) {
      reject(err instanceof Error ? err : new Error("Worker unavailable"));
      return;
    }

    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timer = setTimeout(() => {
      if (!pendingWorkerJobs.has(requestId)) return;
      disposeSharedWorkerWithError(new Error("Worker computation timed out"));
    }, timeoutMs);

    pendingWorkerJobs.set(requestId, { resolve, reject, timer });
    worker.postMessage({ type: "COMPUTE_APW_STATE", requestId, payload, previousAthletes });
  });
}

async function computeStateWithFallback(
  rawPayloads: RawAPWPayloads,
  previousAthletes?: Athlete[],
): Promise<ComputedAPWState> {
  try {
    return await runComputeInWorker(rawPayloads, previousAthletes);
  } catch {
    const { computeAPWState } = await import("../lib/apw-compute");
    const previousBySlug =
      previousAthletes && previousAthletes.length > 0
        ? new Map(previousAthletes.map((a) => [a.slug, a]))
        : undefined;
    return computeAPWState(rawPayloads, previousBySlug);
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
          CONFIG.LEGACY_CACHE_KEYS.map((key) => idbCache.removeItem(key).catch(() => {})),
        ).catch(() => {});

        // On cold profile deep links, fetch single-athlete detail in parallel with directory snapshot
        if (initialSlugRef.current) {
          void fetchAthleteDetail(initialSlugRef.current, false);
        }

        try {
          const cached = await idbCache.getItem<ComputedAPWState | SerializedAPWSnapshot>(
            CONFIG.SNAPSHOT_KEY,
          );
          const cachedKpi = cached?.kpiStats;
          const cachedMissingSpeed =
            Boolean(cachedKpi) &&
            (cachedKpi?.totalSpeedRuns || 0) === 0 &&
            (cachedKpi?.totalSkillRuns || 0) > 0;
          if (
            cached &&
            Array.isArray(cached.allAthletes) &&
            cached.allAthletes.length > 0 &&
            !cachedMissingSpeed
          ) {
            hydrateState(cached);
            restoredFromCache = true;
          }
        } catch {
          // ignore IndexedDB errors
        }
        if (!restoredFromCache) {
          clearSyncEtagHint();
          void idbCache.removeItem(CONFIG.ETAG_KEY).catch(() => {});
        }
      }

      setFetchStatus({
        isLoading: !restoredFromCache && !useDataStore.getState().hasDirectoryHydrated,
        isSyncing: true,
        hasError: false,
      });

      try {
        let snapshotDone = false;
        const primed = isInitial && !forceRefresh ? primedInitialSnapshotPromise : null;
        const primedUsedConditionalHint = primedSentEtagHint;
        primedInitialSnapshotPromise = null;
        primedSentEtagHint = false;

        if (!IS_STATIC_DEPLOY) {
          // Fast path: server-aggregated lean directory snapshot with ETag + compression
          try {
            const savedEtag =
              !forceRefresh && (restoredFromCache || !isInitial)
                ? await idbCache.getItem<string>(CONFIG.ETAG_KEY)
                : null;
            let res: Response;
            if (primed && (restoredFromCache || (!savedEtag && !primedUsedConditionalHint))) {
              res = await primed;
            } else {
              const headers: Record<string, string> = {};
              if (savedEtag) {
                headers["If-None-Match"] = savedEtag;
              }
              const endpoint = forceRefresh ? "/api/snapshot?refresh=1" : "/api/snapshot";
              res = await fetch(endpoint, {
                headers,
                cache: forceRefresh || !restoredFromCache ? "no-store" : "no-cache",
              });
            }
            if (res.status === 304 && restoredFromCache) {
              setFetchStatus({ isLoading: false, isSyncing: false, hasError: false });
              snapshotDone = true;
            } else if (res.status === 304 && !restoredFromCache) {
              // Stale ETag hint after IndexedDB eviction: clear hint and re-fetch full directory cleanly
              clearSyncEtagHint();
              const retryRes = await fetch("/api/snapshot", { cache: "no-store" });
              if (retryRes.ok && (retryRes.headers.get("content-type") || "").includes("application/json")) {
                const payload = (await retryRes.json()) as ComputedAPWState | SerializedAPWSnapshot;
                if (payload && Array.isArray(payload.allAthletes)) {
                  hydrateState(payload);
                  const etag = retryRes.headers.get("etag");
                  const toStore =
                    "version" in payload && (payload.version === 3 || payload.version === 4)
                      ? payload
                      : serializeSnapshot(payload as ComputedAPWState);
                  await idbCache.setItem(CONFIG.SNAPSHOT_KEY, toStore).catch(() => {});
                  if (etag) {
                    await idbCache.setItem(CONFIG.ETAG_KEY, etag).catch(() => {});
                    try {
                      localStorage.setItem(ETAG_HINT_STORAGE_KEY, etag);
                    } catch {
                      // ignore storage errors
                    }
                  }
                  snapshotDone = true;
                }
              }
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
                  await idbCache.setItem(CONFIG.SNAPSHOT_KEY, toStore).catch(() => {});
                  if (etag) {
                    await idbCache.setItem(CONFIG.ETAG_KEY, etag).catch(() => {});
                    try {
                      localStorage.setItem(ETAG_HINT_STORAGE_KEY, etag);
                    } catch {
                      // ignore storage errors
                    }
                  }
                  snapshotDone = true;
                }
              }
            }
          } catch {
            // Fall through to direct Google Sheets worker path
          }
        } else {
          // Static deploy fast path: prefer lean snapshot-directory.json (with per-athlete lazy JSON),
          // falling back to full snapshot.json if directory artifact is unavailable.
          try {
            const fetchMode: RequestCache = forceRefresh ? "no-store" : "no-cache";
            let staticRes = primed
              ? await primed
              : await fetch(`${import.meta.env.BASE_URL}snapshot-directory.json`, {
                  cache: fetchMode,
                });
            if (!staticRes.ok) {
              staticRes = await fetch(`${import.meta.env.BASE_URL}snapshot.json`, {
                cache: fetchMode,
              });
            }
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
                    !forceRefresh &&
                    prebuiltTs > 0 &&
                    Date.now() - prebuiltTs < STATIC_SNAPSHOT_FRESH_MS;
                  if (!restoredFromCache || prebuiltTs >= currentUpdated) {
                    hydrateState(prebuilt);
                    await idbCache
                      .setItem(CONFIG.SNAPSHOT_KEY, prebuilt)
                      .catch(() => {});
                  } else if (
                    useDataStore.getState().foundationsCatalog.length === 0 &&
                    Array.isArray(prebuilt.foundationsCatalog) &&
                    prebuilt.foundationsCatalog.length > 0
                  ) {
                    useDataStore.setState({
                      foundationsCatalog: prebuilt.foundationsCatalog,
                    });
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

        // Live sync via direct Google Sheets CSV -> Web Worker (fallback when server/prebuilt snapshot is stale or unreachable)
        if (!snapshotDone) {
          const { fetchAPWPayloads } = await import("../lib/apw-sheets");
          const rawPayloads = await fetchAPWPayloads({
            timeoutMs: 12000,
            memberTimeoutMs: 8000,
            retries: 1,
            batchSize: 6,
            skipMemberTabs: true,
          });
          const failedCore = (rawPayloads.failedFeeds || []).filter(
            (f) =>
              f === "speedLiveFeed" ||
              f === "skillLiveFeed" ||
              f === "freeLiveFeed" ||
              f === "styleLiveFeed" ||
              f === "speedCourses" ||
              f === "skillCourses" ||
              f === "coaches",
          );
          const prevStore = useDataStore.getState();
          const previousAthletes = Object.values(prevStore.bySlug);
          const computed = await computeStateWithFallback(rawPayloads, previousAthletes);
          const prevSpeed = prevStore.kpiStats?.totalSpeedRuns || 0;
          const prevSkill = prevStore.kpiStats?.totalSkillRuns || 0;
          const prevFree = prevStore.kpiStats?.totalFreeRuns || 0;
          const prevSpots = prevStore.spots.length;
          const prevSetters = prevStore.setters.length;
          const isDegradedFallback =
            failedCore.length > 0 ||
            (computed.kpiStats.totalSpeedRuns === 0 && computed.kpiStats.totalSkillRuns > 0) ||
            (prevSpeed >= 20 && computed.kpiStats.totalSpeedRuns < Math.floor(prevSpeed * 0.5)) ||
            (prevSkill >= 10 && computed.kpiStats.totalSkillRuns < Math.floor(prevSkill * 0.5)) ||
            (prevFree >= 10 && computed.kpiStats.totalFreeRuns < Math.floor(prevFree * 0.5)) ||
            (prevSpots >= 20 && computed.spots.length < Math.floor(prevSpots * 0.5)) ||
            (prevSetters >= 10 && computed.setters.length < Math.floor(prevSetters * 0.5));
          if (
            !isDegradedFallback &&
            (computed.allAthletes.length > 0 || !prevStore.hasDirectoryHydrated)
          ) {
            hydrateState(computed);
            try {
              localStorage.removeItem(ETAG_HINT_STORAGE_KEY);
            } catch {
              // ignore storage errors
            }
            const latestCatalog = useDataStore.getState().foundationsCatalog;
            const snapshotToPersist = serializeDirectorySnapshot(
              computed.foundationsCatalog && computed.foundationsCatalog.length > 0
                ? computed
                : latestCatalog.length > 0
                  ? { ...computed, foundationsCatalog: latestCatalog }
                  : computed,
            );
            await Promise.all([
              idbCache
                .setItem(CONFIG.SNAPSHOT_KEY, snapshotToPersist)
                .catch(() => {}),
              idbCache.removeItem(CONFIG.ETAG_KEY).catch(() => {}),
            ]);
          } else {
            setFetchStatus({ isLoading: false, isSyncing: false, hasError: false });
          }
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to sync data";
        const hasCachedData = useDataStore.getState().hasDirectoryHydrated;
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
