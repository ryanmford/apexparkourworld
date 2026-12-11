# APEX PARKOUR WORLD — AI Assistant Guidelines

This file (`AGENTS.md`) serves as permanent memory for APEX PARKOUR WORLD (APW) conventions, scoring rules, and architecture.

## Core Directive
* **Guide, Don't Override:** Follow these rules for new development and copy. Preserve existing working architecture unless explicitly instructed otherwise.
* **Shared Ecosystem, Distinct Gameplay:** APW shares visual DNA with live sister apps **Apex Movement CO** (`apexmovement.co`), **Apex Speed Run** (`apexspeedrun.com`), and **Apex Skill Run** (`apexskillrun.com`) (with **Apex Free Run** planned for the future — do not link out to `apexfreerun.com` in nav/switchers/footers until launched) while owning its own lane: the unified career progression ledger for Players, Setters, and Coaches across all three open-world parkour formats (Speed Run, Skill Run, Free Run).

## Brand Voice & Copywriting
* **Brand Name:** Always spell as **APEX PARKOUR WORLD**, Apex Parkour World, or APW.
* **Tone & Perspective:** Direct. Declarative. Minimalist. Treat the user as smart. Use "you" heavily. Avoid "I" or "we".
* **Structure:** Short sentences (1–3 sentences max). Clear contrasts. Zero marketing fluff or jargon.
* **Search Placeholders Exception:** Always keep search input placeholders strictly lowercase (e.g., `"search players..."`, `"search coaches..."`, `"search runs..."`, `"search Apex Parkour World..."`, `"search an athlete or coach to compare..."`). Never capitalize search placeholder text.
* **Level-Up System Terminology:** Always refer to progression as the **Level-Up System** (level-ups, levels, level-up tiers). Never name the progression system after physical tokens, gear, or apparel.
* **Mission:** Grow the grassroots network to 100 countries, 1,000 players, 1,000 spots, and 10,000 clips. Always read live totals from `kpiStats` in `useDataStore`.

## Game Logic & Progression Rules
All data aggregation and math live in `src/lib/apw-compute.ts` and `src/lib/apw-utils.ts`. Never invent ad-hoc calculations in UI components.

* **Player Level-Up Progression (`0` to `100+`):** Players level up independently in **Speed**, **Skill**, and **Free** based on verified completed runs/challenges (`1 run = +1 level`). Spell out short discipline and track labels (`Speed`, `Skill`, `Free`, `Strength`, `Foundations`) in UI surfaces; where 3-letter audit track codes are required (`AuditMilestone["track"]`), use `SPE`, `SKI`, and `FRE`. Exact duplicate rows (same track, course, date, and video proof) are deduplicated; repeat PRs on a Speed/Skill course are preserved and badged (`PR #2`, etc.) in the Run Log.
  * `0`: Zero | `1–9`: White | `10–19`: Yellow | `20–29`: Orange | `30–39`: Red | `40–49`: Green | `50–59`: Blue | `60–69`: Purple | `70–79`: Brown | `80–89`: Black | `90–99`: Onyx | `100+`: Ether.
* **Default Player Ranking:** Players default to sorting by `totalRuns` descending (`speed + skill + free`), with `speedRuns`, `skillRuns`, and `freeRuns` as discipline sorts.
* **Foundations Badge:** Earned by completing all 24 beginner curriculum training assignments with verified video proof links (`completed === checked && Boolean(videoUrl)`).
* **Coaching Certifications (`0–400 pts`):** Coaches level up across four independent certification tracks (`L1`, `Strength`, `Speed`, `L2`), each scored `0–100%` (summed to `total` out of 400). Track certification counts reflect fully certified (`>= 100%`) coaches.
* **Milestone Audits:** Automatically generated on run `#1` and every `10th` run per track (`1, 10, 20, 30...`), ordered chronologically. Never hardcode specific athlete names as verified; reflect real recorded dates and video proof status.

## Design, Dual-Theme & Mobile Ergonomics
* **Dual-Theme Discipline (`"dark" | "light"`):** Support both Dark (`#030303` canvas, `#09090b` surfaces, white text, `border-white/10`) and Light (`#fafafa` canvas, `#ffffff` elevated surfaces, zinc-900 text, `border-black/10`) via `useAppStore` and Tailwind v4 `@custom-variant dark`.
* **Tri-App Accent System:** Keep APW primary chrome monochrome Obsidian/Platinum (`bg-zinc-950 text-white dark:bg-white dark:text-zinc-950`) so discipline and level-up tier colors own the palette. Reserve calibrated Fire Orange (`#f4792f`) for **Speed** / Apex Speed Run, Electric Blue (`#3b82f6`) for **Skill** / Apex Skill Run, Electric Violet (`#a855f7`) for **Free**, Emerald for **Foundations**, and Sky for **Coaching**.
* **Typography:** `Space Grotesk` (`font-display`) for headings/labels, `Inter` (`font-sans`) for body copy, `JetBrains Mono` (`font-mono tabular-nums`) for all numbers, levels, dates, and percentages.
* **iOS Safari Zoom Prevention:** Never use font sizes smaller than `16px` (`text-base`) on `<input>`, `<textarea>`, or `<select>` elements.
* **Mobile-First Navigation:** Permanent icon-only thumb-reachable bottom dock (`APWNavDock`: `Home`, `Map`, `Verify progress (+)`, `Rankings`, `Search`), stackable modal (`APWBaseModal`), and ≥44px touch targets.
* **UI Performance:** Avoid heavy `backdrop-blur` on mobile overlays/docks (`sm:backdrop-blur-*` desktop-only) or inside virtualized list rows (`APWLeaderboardTable`). Always use `Skeletons` while loading and `APWEmptyState` for empty results.
* **Profile Promo & Commercialization Policy (Cross-App Standard):** Governed centrally in `src/lib/promo-policy.ts` and rendered via `CompactPromoFooter`. Personal profiles (`scope="player"` in `PlayerPassport`) are strictly **free-only** (`verify-progress`, `parkour-skool`, and `setter-cert` only for non-setters) — never place paid offers or sponsorships on an individual's personal record. Commercialized surfaces (`scope="spot"` on `SpotInspectorDrawer` and `scope="page"` on `HomeView`, `RankingsView`, `HOFView`) rotate a single-slot hairline promo card across free + paid Apex ecosystem offers (geo-targeting `Apex Denver` to US / `3×` Colorado & Denver GPS, weighting `Apex Method Mentorship` `3×` on the Coaches leaderboard, and tagging outbound URLs with `utm_source=apexparkourworld`).

## Technical Architecture
* **Component Taxonomy:**
  * `/src/components/common`: Header, ecosystem switcher, global search, nav dock, ticker, modals, skeletons, empty states, footer.
  * `/src/components/inspector`: `PlayerPassport` (+ `/passport/*` subcomponents), `APWActivityChart`, `APWCompareDrawer`.
  * `/src/components/list`: `APWLeaderboardTable` (`@tanstack/react-virtual`, + `/leaderboard/*` subcomponents).
  * `/src/components/views`: `HomeView`, `RankingsView`, `HOFView`, `MapView` (+ `/map/*` subcomponents).
* **Data Pipeline:** Server-aggregated cached snapshot (`server.ts` `/api/snapshot` with ETag) -> `localforage` instant hydration -> `useDataStore` (Zustand), with Web Worker (`src/workers/dataWorker.ts`) fallback for direct/proxied sheet parsing.
* **Deep-Linkable Public Record:** Every player (`/players/:slug`), setter (`/setters/:slug`), coach (`/coaches/:slug`), spot (`/map/:spotSlug`), and verification flow (`/submit`) has a permanent, shareable URL with server-injected OpenGraph metadata and sitemap coverage.

## Apex Ecosystem & Cross-App Sync Protocol
**APEX PARKOUR WORLD** is one of four live sister apps in the Apex Ecosystem (with **Apex Free Run** planned for a future repo — omit outbound `apexfreerun.com` links until launched). Keep brand feel, UI ergonomics, performance standards, and bug fixes converging upward across all four repos while strictly preserving each app's domain boundaries.

* **The 4 Public Sister Repositories & Ledger ID Prefixes:**
  * `SKILL` — **Apex Skill Run** (`https://github.com/ryanmford/apexskillrun`)
  * `SPEED` — **Apex Speed Run** (`https://github.com/ryanmford/apexspeedrun`)
  * `APW` — **Apex Parkour World** (`https://github.com/ryanmford/apexparkourworld`) — *This repo*
  * `HQ` — **Apex Movement CO** (`https://github.com/ryanmford/APEX-MOVEMENT-CO`)
* **Shared Ecosystem Constitution (Single Anchor):**
  * `https://raw.githubusercontent.com/ryanmford/APEX-MOVEMENT-CO/main/APEX_ECOSYSTEM.md`
* **How to Read Sister Repos (Fast, Zero Rate-Limit, Zero Stale Cache):**
  * Resolve live `main` commit SHAs via `git ls-remote --heads https://github.com/ryanmford/<repo>.git`, then fetch exact files from `https://raw.githubusercontent.com/ryanmford/<repo>/<SHA>/<path>`.
  * For deep commit-history audits (catching unlogged fixes), use a shallow `git clone --depth 15` into `/tmp`.
  * **Never** rely on `search_web` for code parity and avoid heavy `api.github.com` loops (60 req/hr unauthenticated cap).
* **Trigger 1 — On-Demand Audit (`"apex sync check"` / `"cross-reference apex"`) or Before Major Shared-Primitive Refactors:**
  * Fetch `UPGRADES.md` from the 3 sister repos (and `APEX_ECOSYSTEM.md` from `APEX-MOVEMENT-CO` if needed).
  * Compare sister upgrade IDs (`SKILL-###`, `SPEED-###`, `HQ-###`) against local `/UPGRADES.md` (`## Synced / Skipped From Sister Apps`).
  * Report unported items prioritized by impact (bugs/perf > UX ergonomics > visual polish). Fetch only the exact source files listed for approved items.
* **Trigger 2 — Port-and-Elevate (Never Blindly Overwrite):**
  * Diff incoming sister code against local files so local fixes and domain rules are never regressed.
  * Never leak another app's domain terminology, scoring math, or accents into this repo.
  * If you improve a ported pattern further here, log a new `APW-###` entry noting it is a v2 back-port for sister apps.
  * Mark intentionally non-applicable sister items as `[N/A]` with a brief reason in local `/UPGRADES.md` so they are never re-suggested.
* **Trigger 3 — Auto-Log Transferable Wins on Ship:**
  * Whenever you complete a transferable bug fix, performance win, UX upgrade, or shared-component improvement in this repo, append a concise entry (`APW-###`) to `/UPGRADES.md` before finishing the turn so hitting Publish immediately exposes it to all sister apps.