import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/common/ErrorBoundary.tsx";
import {
  primeInitialAthleteDetailFetch,
  primeInitialSnapshotFetch,
} from "./hooks/useAPWData.ts";
import { preloadInitialRouteAssets } from "./lib/route-preload.ts";
import { seedColdDeepLinkParentHistory } from "./lib/apw-history.ts";
import {
  canAttemptChunkErrorReload,
  flushPendingSwUpdateReload,
  requestSafeSwUpdateReload,
} from "./lib/pwa-reload-guard.ts";
import "./index.css";

const routerBasename = import.meta.env.BASE_URL.replace(/\/+$/, "") || "/";

// Register Service Worker in production (deferring auto-reload while forms, video, or modals are active);
// in dev mode, unregister any stale production Service Worker so local assets stay fresh.
if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  try {
    if (import.meta.env.PROD) {
      registerSW({
        immediate: true,
        onNeedReload() {
          requestSafeSwUpdateReload();
        },
      });
    } else {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            void reg.unregister();
          }
        })
        .catch(() => {
          // ignore SW teardown errors in restricted contexts
        });
    }
  } catch {
    // ignore SW registration errors in restricted contexts
  }
}

// Recover cleanly from stale dynamic-chunk preload failures after a deploy without reloading offline or mid-modal
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    flushPendingSwUpdateReload();
  });

  window.addEventListener("vite:preloadError", (event) => {
    try {
      if (navigator.onLine === false) {
        event.preventDefault();
        return;
      }
      if (canAttemptChunkErrorReload()) {
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // ignore storage errors
    }
  });

  // Un-waterfall initial route chunk (+ passport modal chunk & detail JSON on profile deep links) before React mounts
  try {
    seedColdDeepLinkParentHistory(routerBasename);
    const initialProfileSlug = preloadInitialRouteAssets(window.location.pathname, routerBasename);
    primeInitialSnapshotFetch();
    if (initialProfileSlug) {
      primeInitialAthleteDetailFetch(initialProfileSlug);
    }
  } catch {
    // Never allow pre-mount asset or fetch priming errors to block React hydration
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter basename={routerBasename}>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

if (typeof window !== "undefined") {
  (window as unknown as { __apwMarkMounted?: () => void }).__apwMarkMounted?.();
}
