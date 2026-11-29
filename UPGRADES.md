# APEX PARKOUR WORLD — Transferable Upgrades Ledger

Tracks **transferable** UI, UX, performance, accessibility, and infrastructure upgrades built in **APEX PARKOUR WORLD** (`APW-###`) so sister Apex repos (`apexskillrun`, `apexspeedrun`, `APEX-MOVEMENT-CO`) can inspect, port, and improve upon them.

Keep entries concise (4–6 lines). Do **not** log APW-only belt or coach scoring math here.

---

## Shipped Here (Available for Sister Apps)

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

- [x] `SKILL-004` (2026-11-28) — Cross-app sync protocol installed
- [x] `SKILL-005` (2026-11-28) — Equivalent `PWAInstallButton`, `OfflineIndicator`, `APWModalShell`, and hooks already present