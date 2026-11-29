# APEX PARKOUR WORLD — Transferable Upgrades Ledger

Tracks **transferable** UI, UX, performance, accessibility, and infrastructure upgrades built in **APEX PARKOUR WORLD** (`APW-###`) so sister Apex repos (`apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`) can inspect, port, and improve upon them.

Keep entries concise (4–6 lines). Do **not** log APW-only belt or coach scoring math here.

---

## Shipped Here (Available for Sister Apps)

### [APW-008] 2026-11-29 — Unified GPU-Only Spring Bottom Nav, Swipe-to-Dismiss Cascade Fix & Micro-UX Polish
* **Files:** `src/components/common/APWNavDock.tsx`, `src/index.css`, `src/lib/route-preload.ts`, `src/App.tsx`, `src/components/common/APWHeader.tsx`, `src/components/common/APWGlobalSearch.tsx`, `src/hooks/useModalBehavior.ts`, `src/components/common/APWVideoModal.tsx`, `src/components/views/MapView.tsx`, `src/components/views/map/SpotInspectorDrawer.tsx`, `src/components/list/leaderboard/LeaderboardToolbar.tsx`, `src/components/list/APWLeaderboardTable.tsx`, `src/lib/apw-utils.ts`
* **Change:** Replaced bouncy cubic-bezier nav pill + double-overshoot icon pop with a zero-dependency compositor-only CSS `linear()` spring matching `stiffness: 500, damping: 35, mass: 0.8` ($\zeta = 0.875$, `cubic-bezier(0.22,1,0.36,1)` fallback), calm `-1px` active icon lift, optimistic active pill + `startTransition` navigation, `React.memo`, `150px` scroll-compact hysteresis with GPU `scale(0.94)`, and `onPointerEnter`/`onTouchStart`/`onFocus` chunk preloading; fixed modal entrance `fill-mode: both → backwards` so CSS Animations origin never blocks mobile swipe-to-dismiss `transform`/`opacity`; switched switcher outside-click to `pointerdown`; fixed `Cmd+K` close leaving stale search query & gated search `scrollIntoView` to keyboard nav; added `prefers-reduced-motion` `scrollToTopSmooth()`, Spot Inspector athlete prefetch, and ≥44px touch targets.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO` (header/modal/search fixes)

### [APW-007] 2026-11-29 — Current-App-First Switcher, Top-Anchored Non-Occluded Live Ticker & Mobile Touch/A11y Polish
* **Files:** `src/components/common/APWHeader.tsx`, `src/App.tsx`, `src/components/views/HomeView.tsx`, `src/components/views/home/HomeHero.tsx`, `src/components/common/APWBaseModal.tsx`, `src/components/views/MapView.tsx`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/inspector/passport/PassportGoalPlanner.tsx`, `src/components/views/home/HomePinnedCard.tsx`, `src/components/views/home/HomeKpiGrid.tsx`, `src/components/views/home/HomeSpotlights.tsx`, `src/index.css`
* **Change:** Ordered the active app (`APEX PARKOUR WORLD`) first in `APEX APPS` switcher with widened brand-chevron spacing, keyboard `ArrowDown` open-and-focus, and active desktop nav underline; anchored `APWLiveTicker` under `APWHeader` across all non-map routes so mobile `APWNavDock` never occludes it; added `prefers-reduced-motion` scrollable deduplicated marquee fallback; aligned mobile 44×44 modal Share/Pin/Compare buttons; raised Map Belt Radar above mobile dock/Mapbox attribution; and standardized ≥44px mobile touch targets across Map Radar, H2H matrix tabs, and Belt Planner chips.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-006] 2026-11-29 — Workbox Mapbox/Snapshot Caching, Strict ESLint v10, Static Satellite Spot OG, H2H Matrix & Map Recovery
* **Files:** `vite.config.ts`, `index.html`, `eslint.config.js`, `package.json`, `.github/workflows/deploy.yml`, `src/lib/apw-og.ts`, `server.ts`, `scripts/prerender.ts`, `src/components/common/APWHeader.tsx`, `src/components/views/home/HomeHero.tsx`, `src/components/views/HomeView.tsx`, `src/App.tsx`, `src/components/views/MapView.tsx`, `src/components/views/map/MapCanvas.tsx`, `src/components/views/map/map-utils.ts`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/inspector/passport/PassportGoalPlanner.tsx`
* **Change:** Added Workbox `CacheFirst` Mapbox tile + `StaleWhileRevalidate` snapshot runtime caching & `resolve.dedupe`, non-blocking Google Fonts preload + `api.mapbox.com` preconnect, strict ESLint v10 (`no-explicit-any: "error"`) CI gate, Mapbox Static API satellite backdrops on Spot OG cards, architectural hairline `HomeHero` + flush `APWLiveTicker`, compact single-line `APEX APPS` switcher, sticky modal header Compare + filled Pin controls, Map empty-viewport recovery (`"Zoom to N matches"`) + pinned-athlete Belt Radar, 3-tab H2H overlap matrix + To Tie/Pass strip, and interactive Belt & Cert Planner.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-005] 2026-11-28 — 4-App Apex Ecosystem Alignment, SEO Sitemap/Robots, PWA & CI Hygiene
* **Files:** `src/components/common/APWHeader.tsx`, `src/components/common/APWFooter.tsx`, `src/components/views/home/HomeHero.tsx`, `src/lib/apw-meta.ts`, `scripts/prerender.ts`, `server.ts`, `src/main.tsx`, `src/index.css`, `src/store/useAppStore.ts`, `src/components/inspector/PlayerPassport.tsx`, `src/components/list/APWLeaderboardTable.tsx`, `vite.config.ts`, `.github/workflows/deploy.yml`, `.gitignore`
* **Change:** Aligned 4-app Apex Ecosystem switcher/footer/hero (adding `Apex Movement` + `?theme=` handoff), unified light canvas to `#fafafa` with cross-tab theme sync, added `sitemap.xml` + `robots.txt` (prerender + Express), purged `public/assets/aistudio/` with `.gitignore`/Workbox/CI/Vitest guards, added `npm run lint` + `npm test` CI gates, added iOS standalone PWA `--pwa-top-clear` + `vite:preloadError` recovery, and applied non-blocking `startTransition` + `preventScrollReset` tab/filter updates.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-004] 2026-11-28 — Cross-App Sync Ledger & SHA-Pinned Raw Fetch Protocol
* **Files:** `AGENTS.md`, `UPGRADES.md`
* **Change:** Established per-repo `UPGRADES.md` ledger and SHA-pinned raw GitHub sync protocol.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-003] 2026-11-28 — Server-Injected Per-Entity OpenGraph & Meta Pipeline
* **Files:** `server.ts`, `src/lib/apw-og.ts`, `src/lib/apw-meta.ts`, `scripts/prerender.ts`
* **Change:** Dynamic per-entity social share card / OpenGraph metadata injection for deep-linked public profiles.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-002] 2026-11-28 — Virtualized Modular Leaderboard Table (`@tanstack/react-virtual`)
* **Files:** `src/components/list/APWLeaderboardTable.tsx`, `src/components/list/leaderboard/LeaderboardRow.tsx`, `src/components/list/leaderboard/LeaderboardShared.tsx`, `src/components/list/leaderboard/LeaderboardToolbar.tsx`
* **Change:** Split high-density leaderboard into modular row/toolbar primitives backed by `@tanstack/react-virtual` for smooth mobile scrolling.
* **Applies To:** `apexskillrun`, `apexspeedrun` (`N/A` for `APEX-MOVEMENT-CO`)

### [APW-001] 2026-11-28 — ETag `/api/snapshot` Server Cache + `localforage` Instant Hydration
* **Files:** `server.ts`, `src/hooks/useAPWData.ts`, `src/lib/apw-sheets.ts`
* **Change:** Server-aggregated snapshot endpoint with ETag revalidation paired with `localforage` local hydration and Web Worker fallback.
* **Applies To:** `apexskillrun`, `apexspeedrun` (`N/A` for `APEX-MOVEMENT-CO`)

---

## Synced / Skipped From Sister Apps

Track foreign IDs (`SKILL-###`, `SPEED-###`, `HQ-###`) here once ported (`[x]`) or intentionally skipped (`[N/A]`).

- [x] `HQ-001` (2026-11-28) — Typography CSS tokens & centralized `CONFIG` aligned (`CONFIG.LINKS.HQ` added)
- [x] `HQ-002` (2026-11-28) — Shared ecosystem constitution (`APEX_ECOSYSTEM.md`) anchor referenced
- [x] `HQ-003` (2026-11-28) — Symmetric 4-app Apex Ecosystem switcher, footer, hero links & `?theme=` handoff ported
- [x] `HQ-004` (2026-11-28) — CI `npm run lint` + `npm test` quality gates added to `deploy.yml`; `name="twitter:*"` tags already standard
- [x] `HQ-005` (2026-11-28) — `public/assets/aistudio/` purged + `.gitignore`/Vitest/Workbox/CI guards, `sitemap.xml` + `robots.txt` added, cross-tab `storage` theme sync + `scroll-padding-top` + `text-wrap` added (focus trap & skip link already present)
- [x] `SKILL-001` (2026-11-28) — Dual-theme `#030303`/`#fafafa` canvas unified + iOS standalone PWA `--pwa-top-clear` ported from Speed Run
- [x] `SKILL-002` (2026-11-28) — Build-time `sitemap.xml` + `robots.txt` added to `scripts/prerender.ts` & Vitest coverage expanded
- [x] `SKILL-003` (2026-11-28) — Non-blocking `startTransition` + `preventScrollReset: true` applied in `PlayerPassport` and `APWLeaderboardTable`
- [x] `SKILL-004` (2026-11-28) — Cross-app sync protocol installed
- [x] `SKILL-005` (2026-11-28) — Equivalent `PWAInstallButton`, `OfflineIndicator`, `APWModalShell`, and hooks already present
- [N/A] `SPEED-001` (2026-11-28) — Video annotator utilities only apply to Speed/Skill Run league judging tools
- [x] `SPEED-002` (2026-11-28) — Cross-app sync protocol already installed
- [x] `SKILL-006` (2026-11-29) — Compact single-line `APEX APPS` switcher + sticky modal header Compare/Pin controls ported & adapted
- [x] `SKILL-007` (2026-11-29) — Strict ESLint v10 (`no-explicit-any: "error"`) + non-blocking font preload + `typecheck`/`lint` CI gate ported & tightened
- [x] `SKILL-008` (2026-11-29) — Head-to-Head overlap matrix (`Shared / Only A / Only B`) + Belt & Cert Planner ported to APW progression model
- [x] `SPEED-003` (2026-11-29) — Mapbox Static API satellite backdrops + attribution added to Spot OG cards (`apw-og.ts`, `server.ts`, `prerender.ts`)
- [x] `SPEED-004` (2026-11-29) — Workbox `runtimeCaching` for Mapbox tiles & snapshots + `resolve.dedupe` + `api.mapbox.com` preconnect ported
- [x] `SPEED-005` (2026-11-29) — Map empty-viewport recovery (`"0 spots in view · Zoom to N matches"`) + APW-native Belt Radar added
- [N/A] `SPEED-006` (2026-11-29) — Local hero `.mp4` video and `motion` library intentionally skipped to keep APW zero-bloat and fast on mobile
- [N/A] `SPEED-007` (2026-11-29) — Speed Run LQ / Shunt league math is domain-specific to `apexspeedrun`