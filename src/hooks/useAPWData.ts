import { useCallback, useEffect, useRef } from "react";
import localforage from "localforage";
import { CONFIG } from "../lib/apw-utils";
import { computeAPWState, extractCoachNamesFromCsv, type RawAPWPayloads } from "../lib/apw-compute";
import { useDataStore } from "../store/useDataStore";
import type { ComputedAPWState } from "../types";

function runComputeInWorker(payload: RawAPWPayloads, timeoutMs = 15000): Promise<ComputedAPWState> {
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

async function fetchTextSafe(url: string): Promise<string> {
  try {
    const res = await fetch(url);
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  }
}

async function fetchDirectGoogleSheetsFallback(): Promise<RawAPWPayloads> {
  const cb = Date.now();
  const exportUrl = (sheetId: string, gid: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}&cb=${cb}`;
  const namedUrl = (sheetId: string, sheetName: string) =>
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}&cb=${cb}`;

  const [
    speedCoursesCsv,
    speedRankingsMCsv,
    speedRankingsFCsv,
    speedLiveFeedCsv,
    skillCoursesCsv,
    skillRankingsMCsv,
    skillRankingsFCsv,
    skillLiveFeedCsv,
    styleLiveFeedCsv,
    coachesCsv,
  ] = await Promise.all([
    fetchTextSafe(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.COURSE_STATS)),
    fetchTextSafe(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_M)),
    fetchTextSafe(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.RANKINGS_F)),
    fetchTextSafe(exportUrl(CONFIG.SPEED_SHEET_ID, CONFIG.GIDS.LIVE_FEED)),
    fetchTextSafe(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.COURSE_STATS)),
    fetchTextSafe(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_M)),
    fetchTextSafe(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.RANKINGS_F)),
    fetchTextSafe(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.LIVE_FEED)),
    fetchTextSafe(exportUrl(CONFIG.SKILL_SHEET_ID, CONFIG.GIDS.STYLE_LIVE_FEED)),
    fetchTextSafe(exportUrl(CONFIG.COACHES_SHEET_ID, CONFIG.GIDS.COACHES_OVERALL)),
  ]);

  const coachNames = extractCoachNamesFromCsv(coachesCsv);
  const memberTabs: Array<{ name: string; csv: string }> = [];

  // Fetch coach Foundations tabs in small parallel batches to stay responsive
  const BATCH_SIZE = 6;
  for (let i = 0; i < coachNames.length; i += BATCH_SIZE) {
    const batch = coachNames.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (name) => ({
        name,
        csv: await fetchTextSafe(namedUrl(CONFIG.COACHES_SHEET_ID, name)),
      })),
    );
    memberTabs.push(...results);
  }

  return {
    speedCoursesCsv,
    speedRankingsMCsv,
    speedRankingsFCsv,
    speedLiveFeedCsv,
    skillCoursesCsv,
    skillRankingsMCsv,
    skillRankingsFCsv,
    skillLiveFeedCsv,
    styleLiveFeedCsv,
    coachesCsv,
    memberTabs,
  };
}

const IS_STATIC_DEPLOY = import.meta.env.VITE_STATIC_DEPLOY === "true";

async function computeStateWithFallback(rawPayloads: RawAPWPayloads): Promise<ComputedAPWState> {
  try {
    return await runComputeInWorker(rawPayloads);
  } catch {
    return computeAPWState(rawPayloads);
  }
}

export const useAPWData = () => {
  const hydrateState = useDataStore((s) => s.hydrateState);
  const setFetchStatus = useDataStore((s) => s.setFetchStatus);
  const refreshTrigger = useDataStore((s) => s.refreshTrigger);
  const inFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);

  const syncData = useCallback(
    async (isInitial: boolean, forceRefresh = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      let restoredFromCache = false;

      if (isInitial) {
        try {
          const cached = await localforage.getItem<ComputedAPWState>(CONFIG.SNAPSHOT_KEY);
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
          // Fast path: server-aggregated snapshot with ETag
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
                const payload = (await res.json()) as ComputedAPWState;
                if (payload && Array.isArray(payload.allAthletes)) {
                  hydrateState(payload);
                  const etag = res.headers.get("etag");
                  await localforage.setItem(CONFIG.SNAPSHOT_KEY, payload).catch(() => {});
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
        } else if (!restoredFromCache && useDataStore.getState().allAthletes.length === 0) {
          // Static deploy fast first paint: hydrate build-time snapshot.json while live Sheets sync
          try {
            const staticRes = await fetch(`${import.meta.env.BASE_URL}snapshot.json`);
            if (staticRes.ok) {
              const contentType = staticRes.headers.get("content-type") || "";
              if (contentType.includes("application/json")) {
                const prebuilt = (await staticRes.json()) as ComputedAPWState;
                if (prebuilt && Array.isArray(prebuilt.allAthletes) && prebuilt.allAthletes.length > 0) {
                  hydrateState(prebuilt);
                  setFetchStatus({ isLoading: false, isSyncing: true, hasError: false });
                }
              }
            }
          } catch {
            // Ignore missing static snapshot and proceed to live Google Sheets fetch
          }
        }

        // Live sync via direct Google Sheets CSV -> Web Worker (primary on static deploys, fallback on server)
        if (!snapshotDone) {
          const rawPayloads = await fetchDirectGoogleSheetsFallback();
          const computed = await computeStateWithFallback(rawPayloads);
          if (computed.allAthletes.length > 0 || useDataStore.getState().allAthletes.length === 0) {
            hydrateState(computed);
            await localforage.setItem(CONFIG.SNAPSHOT_KEY, computed).catch(() => {});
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
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        syncData(false, false);
      }
    }, CONFIG.REFRESH_INTERVAL_MS);

    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastSyncAtRef.current >= 60_000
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
