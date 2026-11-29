# APEX PARKOUR WORLD — Transferable Upgrades Ledger

Tracks **transferable** UI, UX, performance, accessibility, and infrastructure upgrades built in **APEX PARKOUR WORLD** (`APW-###`) so sister Apex repos (`apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`) can inspect, port, and improve upon them.

Keep entries concise (4–6 lines). Do **not** log APW-only belt or coach scoring math here.

---

## Shipped Here (Available for Sister Apps)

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