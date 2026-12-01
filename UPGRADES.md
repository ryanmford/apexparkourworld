# APEX PARKOUR WORLD — Transferable Upgrades Ledger

Tracks **transferable** UI, UX, performance, accessibility, and infrastructure upgrades built in **APEX PARKOUR WORLD** (`APW-###`) so sister Apex repos (`apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`) can inspect, port, and improve upon them.

Keep entries concise (4–6 lines). Do **not** log APW-only level-up or coach scoring math here.

---

## Shipped Here (Available for Sister Apps)

### [APW-016] 2026-11-30 — Full-Card Stretched Click Target & 1-Tap Unpin on Home & Map
* **Files:** `src/components/views/home/HomePinnedCard.tsx`, `src/components/views/HomeView.tsx`, `src/components/views/map/MapTopBar.tsx`, `src/components/views/MapView.tsx`
* **Change:** Replaced the dead outer-padding zone on `HomePinnedCard` with an accessible CSS stretched hit-target (`after:absolute after:inset-0` on the primary Passport button, `relative z-10` on secondary action buttons) so clicking anywhere inside the card opens the Passport without nested buttons; added a 1-tap `X` unpin control (`min-w-[44px] min-h-[44px]`) on `HomePinnedCard` (top-right on mobile, trailing action bar on desktop) and surfaced the pinned athlete's name + 1-tap `X` unpin button directly inside `MapTopBar`'s Cleared/Uncleared progress pill; cleaned up wrapped-line middot separators into two clean stat/momentum rows.
* **Applies To:** `apexskillrun`, `apexspeedrun`

### [APW-015] 2026-11-30 — Canonical `/` Root, Unified Pointer Swipe Sheets, Sister Spot/Setter Deep-Links, Contextual Verify Prefill, Map Target Halos & Twemoji OG Cards
* **Files:** `src/App.tsx`, `src/main.tsx`, `src/hooks/useSwipeSheet.ts`, `src/store/useAppStore.ts`, `src/lib/apw-utils.ts`, `src/lib/apw-meta.ts`, `src/lib/apw-og.ts`, `src/components/common/APWHeader.tsx`, `src/components/common/APWBaseModal.tsx`, `src/components/common/APWSubmitModal.tsx`, `src/components/common/APWGlobalSearch.tsx`, `src/components/common/APWLiveTicker.tsx`, `src/components/common/PWAInstallButton.tsx`, `src/components/views/NotFoundView.tsx`, `src/components/views/HomeView.tsx`, `src/components/views/home/HomeHero.tsx`, `src/components/views/home/HomePinnedCard.tsx`, `src/components/views/MapView.tsx`, `src/components/views/map/MapCanvas.tsx`, `src/components/views/map/SpotInspectorDrawer.tsx`, `src/components/views/map/StackedSpotPicker.tsx`, `src/components/views/map/map-utils.ts`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/inspector/PlayerPassport.tsx`, `src/components/inspector/passport/PassportHeader.tsx`, `src/components/inspector/passport/PassportFoundationsTab.tsx`, `src/components/inspector/passport/PassportCoachingTab.tsx`, `src/index.css`, `server.ts`, `scripts/prerender.ts`, `src/lib/__tests__/map-and-setters.test.ts`
* **Change:** Canonicalized Home on `/` (redirecting `/home` → `/` with `noindex, nofollow` on 404s and `/` in `sitemap.xml`); added dev-mode stale Service Worker cleanup in `main.tsx`; created unified Pointer-Events `useSwipeSheet` hook and wired it across `APWBaseModal`, `SpotInspectorDrawer`, and `StackedSpotPicker`; memoized `APWHeader` with primitive context props, `min-h-[44px]` targets, visible mobile `PWAInstallButton`, and exact Speed/Skill spot & setter deep-links (`buildSisterSpotUrl`, `buildSisterAthleteUrl`); locked `APWLiveTicker` to `h-11` (`44px`); added geographic Cities/Countries map jump results in `APWGlobalSearch`, `Find spots` on `HomePinnedCard`, and live geographic readout in `HomeHero`; wired contextual `openSubmitModal(prefill)` across `SpotInspectorDrawer`, `APWCompareDrawer` (`onlyB`), `PassportFoundationsTab`, and `PassportCoachingTab`; added on-canvas Mapbox next-tier target rings (`TARGET_RING_LAYER_ID`) and clearer/level-up hover intelligence; purged remaining `points`/`PTS` leaks from `describeSpot`, `StackedSpotPicker`, and `buildSpotOgSvg`; added Twemoji SVG flag embedding + verified clearer counts in `apw-og.ts`, pre-compressed `.br`/`.gz` snapshot sidecars in `prerender.ts`, and richer `/api/health` diagnostics in `server.ts`.
* **Applies To:** `apexskillrun`, `apexspeedrun` (v2 back-ports: unified `useSwipeSheet` with nested scroll guard, contextual `openSubmitModal(prefill)`, geographic `Cmd+K` map jumps, on-canvas target halo ring, Twemoji OG flag disk-cache helper, enriched `/api/health`)

### [APW-014] 2026-11-30 — Home-Only Lower-Third Live Ticker Seam & Icon-Only ASR-Parity Mobile Nav Dock
* **Files:** `src/App.tsx`, `src/components/views/HomeView.tsx`, `src/components/list/APWLeaderboardTable.tsx`, `src/components/common/APWNavDock.tsx`, `src/index.css`
* **Change:** Removed global `APWLiveTicker` from Rankings and Hall of Fame (dropping `hasTicker` scrollMargin coupling in `APWLeaderboardTable`) and mounted it exclusively on Home as a flush broadcast lower-third seam directly below `HomeHero`; converted `APWNavDock` to pure icon-only ASR proportions (`h-12` slots, `21px`/`24px` icons, same-tab tap-at-top refresh) with decoupled outer show/hide vs inner `.apw-nav-dock-shell` scroll-compact scaling (`transform-origin: center bottom`), nav-anchored pill math (`calc((100% - 8px) / 5)`), and ASR's snappier `340ms linear(0, 0.24, 0.62, 0.91, 1.03, 1.02, 1, 1)` spring pill settle.
* **Applies To:** Already synced with `apexspeedrun` & `apexskillrun` (`N/A` for `APEX-MOVEMENT-CO`)

### [APW-013] 2026-11-30 — Effort-First Progression Reframe, Rolling Activity & Monthly Consistency Streaks, Map Most-Cleared Sort & Actionable Compare → Map Links
* **Files:** `src/types.ts`, `src/lib/apw-utils.ts`, `src/lib/apw-compute.ts`, `src/components/views/HOFView.tsx`, `src/components/views/home/HomeHero.tsx`, `src/components/views/home/HomePinnedCard.tsx`, `src/components/common/APWOnboarding.tsx`, `src/components/inspector/APWActivityChart.tsx`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/inspector/PlayerPassport.tsx`, `src/components/views/MapView.tsx`, `src/components/views/map/MapListView.tsx`, `src/components/views/map/SpotInspectorDrawer.tsx`, `src/components/views/map/map-utils.ts`, `src/components/list/APWLeaderboardTable.tsx`, `src/components/list/leaderboard/LeaderboardToolbar.tsx`, `src/components/list/leaderboard/LeaderboardRow.tsx`, `src/App.tsx`, `src/lib/__tests__/map-and-setters.test.ts`
* **Change:** Added `computeActivityStreaks` (`clips30d`, `clipsYear`, `activeMonths`, `currentMonthStreak` with 1-month grace window, `bestMonthStreak`) to the compute/snapshot pipeline, surfaced personal streaks in `APWActivityChart` and `HomePinnedCard`, and added Hall of Fame **Most Active** (`30d` / current-year toggle) and **Most Consistent** boards while making **Ether Tier (100+)** an unranked milestone club; emitted Foundations momentum milestones (`5/26`, `13/26`, `20/26`) in the live feed; replaced combat Compare icons/copy (`Swords` → `ArrowLeftRight`, "Side-by-Side Compare") and wired clickable Map deep-links on mapped courses inside the Compare overlap matrix; replaced Map `points` sort/readouts with `Most cleared` athlete counts; removed biological `All/Men/Women` division split from rep-based Players rankings.
* **Applies To:** `apexskillrun`, `apexspeedrun` (monthly consistency streak utility + `APWActivityChart` strip + clickable Compare → Map course links; `N/A` for performance-based division splits/points)

### [APW-012] 2026-11-30 — Production CSP Font Fix, Unified 404/`noindex` Routing, Strict Raster OG Validation, React Hooks Lint & Overlap Compare / Skool Template
* **Files:** `index.html`, `server.ts`, `scripts/prerender.ts`, `src/lib/apw-meta.ts`, `src/lib/apw-og.ts`, `src/lib/apw-utils.ts`, `src/components/views/NotFoundView.tsx`, `src/App.tsx`, `src/components/views/HOFView.tsx`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/common/APWSubmitModal.tsx`, `src/components/common/APWLiveTicker.tsx`, `eslint.config.js`, `.github/workflows/deploy.yml`, `src/lib/__tests__/map-and-setters.test.ts`
* **Change:** Fixed Google Fonts blocked by strict Express production CSP (`media="print" onload=...` replaced with CSP-safe `<link rel="stylesheet">`); unified `404` + `<meta name="robots" content="noindex" />` across Express unknown routes (`isKnownAppRoute`), static `dist/404.html`, and SPA `NotFoundView`; hardened `apw-og.ts` to strictly require PNG/JPEG/WebP magic bytes (rejecting header fallbacks like `image/svg+xml`) plus `path.resolve` cache-dir confinement; enabled `eslint-plugin-react-hooks`, bumped GitHub Actions to Node 24 majors (`v7`/`v6`/`v5`), deduplicated CI `tsc`, pruned `dist/assets/aistudio` inside `prerender.ts`, and removed stale `bun.lock`; added `scrollIntoViewSmooth` in `HOFView`, directory-mode overlap-aware Compare suggestions (`courseIds`/`setterCourseIds`), 1-tap Skool audit post template copy in `APWSubmitModal`, and `ResizeObserver` pixel-velocity speed in `APWLiveTicker`.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO` (CSP font fix, Express unknown-route 404/`noindex`, strict raster OG magic-byte check)

### [APW-011] 2026-11-29 — Persistent Mapbox Spot OG Disk Cache, In-Flight Dedupe & Conditional GitHub Actions Cache
* **Files:** `src/lib/apw-og.ts`, `scripts/prerender.ts`, `.github/workflows/deploy.yml`, `.gitignore`, `src/lib/__tests__/map-and-setters.test.ts`
* **Change:** Added a magic-byte-validated binary disk cache (`.cache/og-backdrops`), in-flight Promise deduplication for co-located spots, orphan file pruning, and a 10-minute `401`/`403` auth circuit-breaker to `fetchMapboxSpotBackdropWithMeta`; wired `actions/cache/restore@v4` + conditional `actions/cache/save@v4` (only when `.cache/og-backdrops.dirty` exists) in `deploy.yml` so hourly Pages builds fetch each spot coordinate from Mapbox once (~0 Static Images API calls/run afterward instead of ~200k+/mo).
* **Applies To:** `apexspeedrun`, `apexskillrun` (high priority for `apexspeedrun` hourly Mapbox OG prerender)

### [APW-010] 2026-11-29 — CI Lockfile Sync & `npm ci || npm install` Pages Workflow Resilience
* **Files:** `package-lock.json`, `.github/workflows/deploy.yml`
* **Change:** Resynced `package-lock.json` after Bun-managed package additions (`@eslint/js`, `eslint`, `typescript-eslint`) and added `npm ci --no-audit --no-fund || npm install --no-audit --no-fund` fallback in `.github/workflows/deploy.yml` (matching `apexspeedrun`) so future `bun.lock`-only installs cannot break scheduled or push-triggered GitHub Pages deployments.
* **Applies To:** `apexskillrun`, `APEX-MOVEMENT-CO` (already present in `apexspeedrun`)

### [APW-009] 2026-11-29 — Hardware-Agnostic Level-Up System Terminology & Symbol Standardization
* **Files:** `src/components/common/LevelMark.tsx`, `src/components/views/home/HomeLevelKey.tsx`, `src/lib/apw-utils.ts`, `src/lib/apw-og.ts`, `src/components/list/APWLeaderboardTable.tsx`, `src/components/list/leaderboard/LeaderboardToolbar.tsx`, `src/components/inspector/passport/PassportGoalPlanner.tsx`, `src/components/views/MapView.tsx`, `index.html`, `metadata.json`, `vite.config.ts`, `server.ts`, `scripts/prerender.ts`, `AGENTS.md`
* **Change:** Standardized all progression copy, metadata, OpenGraph SVG cards (`TIER`), query parameters (`?level=`), storage keys (`apw_show_level_key_v1`), components (`LevelMark`, `HomeLevelKey`), and helper functions (`getEarnedPlayerLevels`, `getTrackLevelBadge`, `getNextLevelTarget`, `buildLevelUpGoalPlan`) around **Level-Up System** and **level-up tiers** rather than physical wearable terminology.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-008] 2026-11-29 — Unified GPU-Only Spring Bottom Nav, Swipe-to-Dismiss Cascade Fix & Micro-UX Polish
* **Files:** `src/components/common/APWNavDock.tsx`, `src/index.css`, `src/lib/route-preload.ts`, `src/App.tsx`, `src/components/common/APWHeader.tsx`, `src/components/common/APWGlobalSearch.tsx`, `src/hooks/useModalBehavior.ts`, `src/components/common/APWVideoModal.tsx`, `src/components/views/MapView.tsx`, `src/components/views/map/SpotInspectorDrawer.tsx`, `src/components/list/leaderboard/LeaderboardToolbar.tsx`, `src/components/list/APWLeaderboardTable.tsx`, `src/lib/apw-utils.ts`
* **Change:** Replaced bouncy cubic-bezier nav pill + double-overshoot icon pop with a zero-dependency compositor-only CSS `linear()` spring matching `stiffness: 500, damping: 35, mass: 0.8` ($\zeta = 0.875$, `cubic-bezier(0.22,1,0.36,1)` fallback), calm `-1px` active icon lift, optimistic active pill + `startTransition` navigation, `React.memo`, `150px` scroll-compact hysteresis with GPU `scale(0.94)`, and `onPointerEnter`/`onTouchStart`/`onFocus` chunk preloading; fixed modal entrance `fill-mode: both → backwards` so CSS Animations origin never blocks mobile swipe-to-dismiss `transform`/`opacity`; switched switcher outside-click to `pointerdown`; fixed `Cmd+K` close leaving stale search query & gated search `scrollIntoView` to keyboard nav; added `prefers-reduced-motion` `scrollToTopSmooth()`, Spot Inspector athlete prefetch, and ≥44px touch targets.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO` (header/modal/search fixes)

### [APW-007] 2026-11-29 — Current-App-First Switcher, Top-Anchored Non-Occluded Live Ticker & Mobile Touch/A11y Polish
* **Files:** `src/components/common/APWHeader.tsx`, `src/App.tsx`, `src/components/views/HomeView.tsx`, `src/components/views/home/HomeHero.tsx`, `src/components/common/APWBaseModal.tsx`, `src/components/views/MapView.tsx`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/inspector/passport/PassportGoalPlanner.tsx`, `src/components/views/home/HomePinnedCard.tsx`, `src/components/views/home/HomeKpiGrid.tsx`, `src/components/views/home/HomeSpotlights.tsx`, `src/index.css`
* **Change:** Ordered the active app (`APEX PARKOUR WORLD`) first in `APEX APPS` switcher with widened brand-chevron spacing, keyboard `ArrowDown` open-and-focus, and active desktop nav underline; anchored `APWLiveTicker` under `APWHeader` across all non-map routes so mobile `APWNavDock` never occludes it; added `prefers-reduced-motion` scrollable deduplicated marquee fallback; aligned mobile 44×44 modal Share/Pin/Compare buttons; raised Map Level-Up Radar above mobile dock/Mapbox attribution; and standardized ≥44px mobile touch targets across Map Radar, H2H matrix tabs, and Level-Up Planner chips.
* **Applies To:** `apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`

### [APW-006] 2026-11-29 — Workbox Mapbox/Snapshot Caching, Strict ESLint v10, Static Satellite Spot OG, H2H Matrix & Map Recovery
* **Files:** `vite.config.ts`, `index.html`, `eslint.config.js`, `package.json`, `.github/workflows/deploy.yml`, `src/lib/apw-og.ts`, `server.ts`, `scripts/prerender.ts`, `src/components/common/APWHeader.tsx`, `src/components/views/home/HomeHero.tsx`, `src/components/views/HomeView.tsx`, `src/App.tsx`, `src/components/views/MapView.tsx`, `src/components/views/map/MapCanvas.tsx`, `src/components/views/map/map-utils.ts`, `src/components/inspector/APWCompareDrawer.tsx`, `src/components/inspector/passport/PassportGoalPlanner.tsx`
* **Change:** Added Workbox `CacheFirst` Mapbox tile + `StaleWhileRevalidate` snapshot runtime caching & `resolve.dedupe`, non-blocking Google Fonts preload + `api.mapbox.com` preconnect, strict ESLint v10 (`no-explicit-any: "error"`) CI gate, Mapbox Static API satellite backdrops on Spot OG cards, architectural hairline `HomeHero` + flush `APWLiveTicker`, compact single-line `APEX APPS` switcher, sticky modal header Compare + filled Pin controls, Map empty-viewport recovery (`"Zoom to N matches"`) + pinned-athlete Level-Up Radar, 3-tab H2H overlap matrix + To Tie/Pass strip, and interactive Level-Up & Cert Planner.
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
- [x] `SKILL-008` (2026-11-29) — Head-to-Head overlap matrix (`Shared / Only A / Only B`) + Level-Up & Cert Planner ported to APW progression model
- [x] `SPEED-003` (2026-11-29) — Mapbox Static API satellite backdrops + attribution added to Spot OG cards (`apw-og.ts`, `server.ts`, `prerender.ts`)
- [x] `SPEED-004` (2026-11-29) — Workbox `runtimeCaching` for Mapbox tiles & snapshots + `resolve.dedupe` + `api.mapbox.com` preconnect ported
- [x] `SPEED-005` (2026-11-29) — Map empty-viewport recovery (`"0 spots in view · Zoom to N matches"`) + APW-native Level-Up Radar added
- [N/A] `SPEED-006` (2026-11-29) — Local hero `.mp4` video and `motion` library intentionally skipped to keep APW zero-bloat and fast on mobile
- [N/A] `SPEED-007` (2026-11-29) — Speed Run LQ / Shunt league math is domain-specific to `apexspeedrun`
- [x] `HQ-006` (2026-11-30) — Node 24 GitHub Actions majors (`v7`/`v6`/`v5`) applied to `deploy.yml` + `dist/assets/aistudio` pruned directly in `scripts/prerender.ts`
- [x] `HQ-007` (2026-11-30) — Dedicated `NotFoundView` (`noindex`) route, `noindex` static `dist/404.html`, and Express unknown-route HTTP 404/`noindex` ported & elevated (HQ WebP/pulse `[N/A]`)
- [x] `SKILL-009` (2026-11-30) — Overlap-aware Compare suggestions ported using canonical `courseIds` (Country Medal Table intentionally skipped `[N/A]` since APW is an effort/progression ledger rather than a performance-podium app; static `.br`/`.gz` sidecars skipped since Pages compresses at edge and `server.ts` caches Brotli/Gzip in memory)
- [N/A] `SKILL-010` (2026-11-30) — CI hero `.mp4` video hydration skipped to preserve APW’s zero-weight architectural `HomeHero`
- [x] `SKILL-011` (2026-11-30) — `eslint-plugin-react-hooks`, 1-tap Skool audit post template copy, `ResizeObserver` pixel-velocity ticker, and `scrollIntoViewSmooth` reduced-motion fix ported (directory-mode pinned-athlete `courseIds` matching already native)
- [x] `SPEED-008`–`SPEED-011` (2026-11-30) — Reconciled against renumbered Speed Run ledger (Compare Drawer, Cmd+K, Header-above-Ticker, 4-app switcher, two-phase directory hydration, and server hardening already shipped across `APW-006`–`APW-011`)
- [x] `SPEED-012` (2026-11-30) — CSP-safe Google Fonts `<link rel="stylesheet">`, `eslint-plugin-react-hooks`, Node 24 GitHub Actions majors, OG cache-path confinement, `noindex` `404.html`, and reduced-motion scroll helpers ported
- [N/A] `SPEED-013` (2026-11-30) — 4-metric mission targets (`100 / 1K / 1K / 10K`) originated natively in APW
- [N/A] `SPEED-014` (2026-11-30) — Rules Video Studio v2 (`mediabunny` 4K MP4 export) is domain-specific to `apexspeedrun`
- [x] `SPEED-015` (2026-11-30) — Mobile `useSwipeSheet` Pointer-Events drawer dismiss (elevated across `APWBaseModal`, `SpotInspectorDrawer`, and `StackedSpotPicker`), `PWAInstallButton` mobile visibility, and `APWHeader` `React.memo` + primitive context deep-links ported (`navigator.vibrate(2)` on `touchstart` intentionally skipped as unsupported on iOS Safari)
- [x] `SPEED-016` (2026-11-30) — Canonical `/` root alignment (with `/home` redirect), `noindex, nofollow` 404 headers, and dev-mode stale Service Worker unregistration ported (hero `.mp4` and dual-aspect video assets `[N/A]`)
- [x] `SPEED-017` (2026-11-30) — Enriched `/api/health` diagnostics (`uptimeSec`, `degradedFallbacks`, `ogCache`, `athleteCache`) and static `.br`/`.gz` snapshot sidecars in `scripts/prerender.ts` ported
- [x] `SPEED-018` (2026-11-30) — Locked `h-11` (`44px`) `APWLiveTicker` seam, `HomeHero` live geographic readout + primary CTA icon, and Twemoji SVG flags in Resvg OG share cards ported
- [x] `SPEED-019` (2026-11-30) — Exact sister spot (`/courses/:slug`, `/challenges/:slug`) and setter/player deep-links (`buildSisterSpotUrl`, `buildSisterAthleteUrl`) wired across `APWHeader`, `PassportHeader`, and `SpotInspectorDrawer`
- [x] `SKILL-012` (2026-11-30) — Home-only lower-third ticker seam and icon-only mobile dock already shipped in `APW-014`; `h-11` ticker lock and `HomeHero` geographic readout completed in `APW-015`
- [x] `SKILL-013` (2026-11-30) — Geographic city/country map jump results added to `APWGlobalSearch` (`Cmd+K`) alongside contextual `Verify` actions
- [x] `SKILL-014` (2026-11-30) — Remaining `points`/`PTS` leaks purged from `describeSpot`, `StackedSpotPicker`, and `buildSpotOgSvg` (replaced with verified clearer counts)
- [x] `SKILL-015` (2026-11-30) — Twemoji SVG flags embedded in athlete and spot OG cards with `.cache/og-flags` disk caching and safe SVG validation