import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/common/ErrorBoundary.tsx";
import { primeInitialSnapshotFetch } from "./hooks/useAPWData.ts";
import { preloadRouteChunk, resolveInitialRouteKey } from "./lib/route-preload.ts";
import "./index.css";

const routerBasename = import.meta.env.BASE_URL.replace(/\/+$/, "") || "/";

// In dev mode, unregister any stale production Service Worker so local assets stay fresh
if (typeof window !== "undefined" && !import.meta.env.PROD && "serviceWorker" in navigator) {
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

// Recover cleanly from stale dynamic-chunk preload failures after a deploy
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      const key = "apw_chunk_reload_ts";
      const last = Number(sessionStorage.getItem(key) || "0");
      const now = Date.now();
      if (!last || now - last > 15000) {
        event.preventDefault();
        sessionStorage.setItem(key, String(now));
        window.location.reload();
      }
    } catch {
      // ignore storage errors
    }
  });

  // Un-waterfall initial route chunk import + snapshot network fetch before React mounts
  preloadRouteChunk(resolveInitialRouteKey(window.location.pathname, routerBasename));
  primeInitialSnapshotFetch();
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
