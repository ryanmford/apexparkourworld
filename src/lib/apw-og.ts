import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Resvg } from "@resvg/resvg-js";
import type { Athlete, ComputedAPWState, SpotRecord } from "../types.ts";
import {
  formatCoachCredentials,
  getAthleteTotalClips,
  getGlobalTotalClips,
  getLevelConfig,
} from "./apw-utils.ts";
import { OG_IMAGE_CACHE_BUST } from "./apw-meta.ts";

export { OG_IMAGE_CACHE_BUST };

const CANDIDATE_FONT_FILES = [
  path.resolve(process.cwd(), "assets/fonts/SpaceGrotesk-Bold.ttf"),
  path.resolve(process.cwd(), "assets/fonts/Inter-Bold.ttf"),
  path.resolve(process.cwd(), "assets/fonts/Inter-Medium.ttf"),
  path.resolve(process.cwd(), "assets/fonts/JetBrainsMono-Bold.ttf"),
  path.resolve(process.cwd(), "assets/fonts/JetBrainsMono-SemiBold.ttf"),
  "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-SemiBold.ttf",
  "/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
];

const RESOLVED_FONT_FILES = CANDIDATE_FONT_FILES.filter((filePath) => {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
});

export const HAS_SPACE_GROTESK = RESOLVED_FONT_FILES.some((f) => /SpaceGrotesk/i.test(f));
export const HAS_INTER = RESOLVED_FONT_FILES.some((f) => /Inter-/i.test(f));
export const OG_SAFE_TOP_Y = 44;
export const OG_SAFE_BOTTOM_Y = 474;

const DISPLAY_FONT_FAMILY = HAS_SPACE_GROTESK
  ? "Space Grotesk, Inter, DejaVu Sans, sans-serif"
  : HAS_INTER
    ? "Inter, DejaVu Sans, Liberation Sans, sans-serif"
    : "DejaVu Sans, Liberation Sans, sans-serif";

const BODY_FONT_FAMILY = HAS_INTER
  ? "Inter, Space Grotesk, DejaVu Sans, sans-serif"
  : DISPLAY_FONT_FAMILY;

interface LevelHexStyle {
  border: string;
  bg: string;
  text: string;
  label: string;
}

function getLevelHexStyle(level: number): LevelHexStyle {
  const cfg = getLevelConfig(level);
  if (level <= 0) {
    return { border: "#27272a", bg: "#09090b", text: "#52525b", label: "ZERO" };
  }
  const base = Math.floor(level / 10) * 10;
  if (base >= 100) {
    return { border: "#38bdf8", bg: "#082f49", text: "#ffffff", label: "ETHER" };
  }
  switch (base) {
    case 90:
      return { border: "#71717a", bg: "#18181b", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 80:
      return { border: "#52525b", bg: "#09090b", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 70:
      return { border: "#946648", bg: "#2e1c12", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 60:
      return { border: "#a855f7", bg: "#1a1026", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 50:
      return { border: "#3b82f6", bg: "#0d1829", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 40:
      return { border: "#22c55e", bg: "#0a2113", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 30:
      return { border: "#ef4444", bg: "#240e10", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 20:
      return { border: "#f97316", bg: "#331708", text: "#ffffff", label: cfg.label.toUpperCase() };
    case 10:
      return { border: "#facc15", bg: "#211d08", text: "#ffffff", label: cfg.label.toUpperCase() };
    default:
      return { border: "#a1a1aa", bg: "#18181b", text: "#ffffff", label: cfg.label.toUpperCase() };
  }
}

export function getCoachCertHexStyle(pct: number): LevelHexStyle {
  if (pct <= 0) {
    return { border: "#27272a", bg: "#09090b", text: "#52525b", label: "NOT STARTED" };
  }
  if (pct >= 100) {
    return { border: "#10b981", bg: "#052e16", text: "#34d399", label: "CERTIFIED" };
  }
  return { border: "#38bdf8", bg: "#082f49", text: "#ffffff", label: "IN PROGRESS" };
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function stripEmojiForSvg(str: string): string {
  return String(str || "")
    .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateText(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, Math.max(0, maxLen - 1)).trimEnd()}...`;
}

export interface TwemojiFlagFetchResult {
  dataUri: string | null;
  source: "memory" | "disk" | "network" | "none";
  cacheFilename: string | null;
}

const MAX_FLAG_CACHE = 300;
const twemojiFlagCache = new Map<string, string | null>();
const inflightFlagFetches = new Map<string, Promise<TwemojiFlagFetchResult>>();

export function resetTwemojiFlagCacheForTests(): void {
  twemojiFlagCache.clear();
  inflightFlagFetches.clear();
}

export function emojiToTwemojiCodepoint(emoji?: string | null): string | null {
  if (!emoji) return null;
  const token = emoji.trim().split(/\s+/)[0];
  if (!token) return null;

  const cps: number[] = [];
  for (const ch of token) {
    const cp = ch.codePointAt(0);
    if (cp === undefined || cp === 0xfe0f) continue;
    cps.push(cp);
  }
  if (cps.length === 0) return null;

  const isRegionalPair =
    cps.length === 2 &&
    cps[0] >= 0x1f1e6 &&
    cps[0] <= 0x1f1ff &&
    cps[1] >= 0x1f1e6 &&
    cps[1] <= 0x1f1ff;

  const isSubdivisionFlag =
    cps.length >= 4 &&
    cps[0] === 0x1f3f4 &&
    cps[cps.length - 1] === 0xe007f &&
    cps.slice(1, -1).every((cp) => cp >= 0xe0020 && cp <= 0xe007e);

  if (!isRegionalPair && !isSubdivisionFlag) {
    return null;
  }

  return cps.map((cp) => cp.toString(16)).join("-");
}

function isSafeFlagSvgDataUri(uri?: string | null): uri is string {
  return typeof uri === "string" && /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/.test(uri);
}

function isSafeRasterBackdropDataUri(uri?: string | null): uri is string {
  return (
    typeof uri === "string" &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(uri)
  );
}

function isValidTwemojiSvgPayload(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 32 || trimmed.length > 32_768) return false;
  if (!trimmed.startsWith("<svg") || !trimmed.endsWith("</svg>")) return false;
  if (/<script\b|javascript:|on[a-z]+\s*=/i.test(trimmed)) return false;
  return true;
}

export async function fetchTwemojiFlagWithMeta(
  flagEmoji?: string | null,
  options?: { cacheDir?: string; timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<TwemojiFlagFetchResult> {
  const codepoint = emojiToTwemojiCodepoint(flagEmoji);
  if (!codepoint) return { dataUri: null, source: "none", cacheFilename: null };

  const filename = `${codepoint}.svg`;
  const cacheKey = `${options?.cacheDir || ""}:${codepoint}`;
  if (twemojiFlagCache.has(cacheKey)) {
    const cached = twemojiFlagCache.get(cacheKey) ?? null;
    twemojiFlagCache.delete(cacheKey);
    twemojiFlagCache.set(cacheKey, cached);
    return {
      dataUri: cached,
      source: cached ? "memory" : "none",
      cacheFilename: filename,
    };
  }

  const inflight = inflightFlagFetches.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<TwemojiFlagFetchResult> => {
    if (options?.cacheDir) {
      const diskPath = resolveSafeCachePath(options.cacheDir, filename);
      if (diskPath) {
        try {
          const svgText = await fs.promises.readFile(diskPath, "utf-8");
          if (isValidTwemojiSvgPayload(svgText)) {
            const dataUri = `data:image/svg+xml;base64,${Buffer.from(svgText, "utf-8").toString("base64")}`;
            if (twemojiFlagCache.size >= MAX_FLAG_CACHE) {
              const oldest = twemojiFlagCache.keys().next().value;
              if (oldest !== undefined) twemojiFlagCache.delete(oldest);
            }
            twemojiFlagCache.set(cacheKey, dataUri);
            return { dataUri, source: "disk", cacheFilename: filename };
          }
        } catch {
          // Cache miss — fall through to CDN fetch
        }
      }
    }

    const fetchFn = options?.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 2500);
    try {
      const url = `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${codepoint}.svg`;
      const res = await fetchFn(url, { signal: controller.signal });
      if (!res.ok) return { dataUri: null, source: "none", cacheFilename: filename };
      const svgText = await res.text();
      if (!isValidTwemojiSvgPayload(svgText)) {
        return { dataUri: null, source: "none", cacheFilename: filename };
      }

      const dataUri = `data:image/svg+xml;base64,${Buffer.from(svgText, "utf-8").toString("base64")}`;
      if (twemojiFlagCache.size >= MAX_FLAG_CACHE) {
        const oldest = twemojiFlagCache.keys().next().value;
        if (oldest !== undefined) twemojiFlagCache.delete(oldest);
      }
      twemojiFlagCache.set(cacheKey, dataUri);

      if (options?.cacheDir) {
        const diskPath = resolveSafeCachePath(options.cacheDir, filename);
        if (diskPath) {
          try {
            await fs.promises.mkdir(path.dirname(diskPath), { recursive: true });
            const tmpPath = `${diskPath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
            await fs.promises.writeFile(tmpPath, svgText, "utf-8");
            await fs.promises.rename(tmpPath, diskPath);
          } catch {
            // Non-fatal disk cache write failure
          }
        }
      }
      return { dataUri, source: "network", cacheFilename: filename };
    } catch {
      return { dataUri: null, source: "none", cacheFilename: filename };
    } finally {
      clearTimeout(timer);
    }
  })();

  inflightFlagFetches.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightFlagFetches.delete(cacheKey);
  }
}

export async function fetchTwemojiFlagDataUri(
  flagEmoji?: string | null,
  options?: { cacheDir?: string; timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<string | null> {
  const res = await fetchTwemojiFlagWithMeta(flagEmoji, options);
  return res.dataUri;
}

export async function pruneUnusedFlagCacheFiles(
  cacheDir: string,
  keepFilenames: ReadonlySet<string>,
): Promise<number> {
  try {
    const entries = await fs.promises.readdir(cacheDir);
    let pruned = 0;
    for (const entry of entries) {
      if (!entry.endsWith(".svg") && !entry.endsWith(".tmp")) continue;
      if (keepFilenames.has(entry)) continue;
      const safePath = resolveSafeCachePath(cacheDir, entry);
      if (!safePath) continue;
      try {
        await fs.promises.unlink(safePath);
        pruned += 1;
      } catch {
        // Ignore individual deletion failures
      }
    }
    return pruned;
  } catch {
    return 0;
  }
}

export type GlobalOgView = "home" | "players" | "setters" | "coaches" | "map" | "hof" | "submit";

export interface EntityBackdropLookup {
  byPlayerSlug: Map<string, SpotRecord>;
  bySetterSlug: Map<string, SpotRecord>;
}

/**
 * Builds an O(spots + athletes) lookup pairing Setters and Players with a representative mapped
 * SpotRecord so athlete/setter OG cards can reuse already-cached Spot Mapbox satellite backdrops
 * with zero additional Mapbox Static API calls.
 */
export function buildEntityBackdropLookup(
  state: Pick<ComputedAPWState, "allAthletes" | "spots">,
): EntityBackdropLookup {
  const byPlayerSlug = new Map<string, SpotRecord>();
  const bySetterSlug = new Map<string, SpotRecord>();

  const validSpots = (state.spots || []).filter(
    (s) =>
      Number.isFinite(s.lat) &&
      Number.isFinite(s.lng) &&
      s.lat >= -90 &&
      s.lat <= 90 &&
      s.lng >= -180 &&
      s.lng <= 180,
  );
  if (validSpots.length === 0) {
    return { byPlayerSlug, bySetterSlug };
  }

  const spotByCourseId = new Map<number, SpotRecord>();
  const spotByTrackAndName = new Map<string, SpotRecord>();
  const leadBest = new Map<string, SpotRecord>();
  const assistBest = new Map<string, SpotRecord>();

  const isBetterSpot = (candidate: SpotRecord, incumbent: SpotRecord | undefined): boolean => {
    if (!incumbent) return true;
    const candClears = candidate.clearerCount ?? 0;
    const incClears = incumbent.clearerCount ?? 0;
    if (candClears !== incClears) return candClears > incClears;
    const candDate = candidate.dateSet || "";
    const incDate = incumbent.dateSet || "";
    if (candDate !== incDate) return candDate > incDate;
    return candidate.id < incumbent.id;
  };

  for (const spot of validSpots) {
    if (typeof spot.courseId === "number") {
      spotByCourseId.set(spot.courseId, spot);
    }
    spotByTrackAndName.set(`${spot.track}:${spot.name.trim().toLowerCase()}`, spot);
    for (const slug of spot.leadSlugs || []) {
      if (slug && isBetterSpot(spot, leadBest.get(slug))) {
        leadBest.set(slug, spot);
      }
    }
    for (const slug of spot.assistSlugs || []) {
      if (slug && isBetterSpot(spot, assistBest.get(slug))) {
        assistBest.set(slug, spot);
      }
    }
  }

  for (const [slug, spot] of leadBest) {
    bySetterSlug.set(slug, spot);
  }
  for (const [slug, spot] of assistBest) {
    if (!bySetterSlug.has(slug)) {
      bySetterSlug.set(slug, spot);
    }
  }

  for (const athlete of state.allAthletes || []) {
    let chosen: SpotRecord | undefined;
    if (
      athlete.featuredClip &&
      typeof athlete.featuredClip.course === "string" &&
      (athlete.featuredClip.track === "speed" || athlete.featuredClip.track === "skill")
    ) {
      chosen = spotByTrackAndName.get(
        `${athlete.featuredClip.track}:${athlete.featuredClip.course.trim().toLowerCase()}`,
      );
    }
    if (!chosen && Array.isArray(athlete.runs) && athlete.runs.length > 0) {
      for (const run of athlete.runs) {
        if (
          typeof run.course === "string" &&
          (run.track === "speed" || run.track === "skill")
        ) {
          const hit = spotByTrackAndName.get(`${run.track}:${run.course.trim().toLowerCase()}`);
          if (hit) {
            chosen = hit;
            break;
          }
        }
      }
    }
    if (!chosen && Array.isArray(athlete.courseIds) && athlete.courseIds.length > 0) {
      for (const cid of athlete.courseIds) {
        const hit = spotByCourseId.get(cid);
        if (hit && isBetterSpot(hit, chosen)) {
          chosen = hit;
        }
      }
    }
    if (!chosen) {
      chosen = bySetterSlug.get(athlete.slug);
    }
    if (chosen) {
      byPlayerSlug.set(athlete.slug, chosen);
    }
  }

  return { byPlayerSlug, bySetterSlug };
}

export function buildAthleteOgSvg(
  athlete: Athlete,
  preferredType: "player" | "setter" | "coach" = "player",
  siteHost = "apexparkourworld.com",
  options?: { flagDataUri?: string | null; backdropDataUri?: string | null },
): string {
  const safeFlagUri = isSafeFlagSvgDataUri(options?.flagDataUri) ? options.flagDataUri : null;
  const safeBackdropUri = isSafeRasterBackdropDataUri(options?.backdropDataUri)
    ? options.backdropDataUri
    : null;
  const hasBackdrop = Boolean(safeBackdropUri);
  const cleanName = truncateText(
    stripEmojiForSvg(athlete.name) || athlete.name,
    safeFlagUri ? 26 : 30,
  );
  const nameFontSize = cleanName.length > 22 ? 48 : cleanName.length > 16 ? 56 : 64;
  const hasCoaching = Boolean(athlete.coaching);
  const hasSetterSets = Boolean(athlete.setterStats && athlete.setterStats.totalSets > 0);
  const isCoachFocus =
    hasCoaching &&
    (preferredType === "coach" || (athlete.totalRuns === 0 && !hasSetterSets));
  const isSetterFocus =
    !isCoachFocus &&
    hasSetterSets &&
    (preferredType === "setter" || athlete.totalRuns === 0);

  const subParts: string[] = [];
  const totalClips = getAthleteTotalClips(athlete);
  if (totalClips > 0 && !isSetterFocus) {
    subParts.push(`${totalClips.toLocaleString("en-US")} TOTAL ${totalClips === 1 ? "CLIP" : "CLIPS"}`);
  }
  if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
    subParts.push(
      `${athlete.setterStats.totalSets.toLocaleString("en-US")} ${athlete.setterStats.totalSets === 1 ? "SET" : "SETS"}`,
    );
  }
  const countryCount = isSetterFocus
    ? athlete.setterStats?.uniqueCountries ?? 0
    : athlete.uniqueCountries;
  const cityCount = isSetterFocus
    ? athlete.setterStats?.uniqueCities ?? 0
    : athlete.uniqueCities;
  if (countryCount > 0) {
    subParts.push(
      `${countryCount.toLocaleString("en-US")} ${countryCount === 1 ? "COUNTRY" : "COUNTRIES"}`,
    );
  }
  if (cityCount > 0) {
    subParts.push(`${cityCount.toLocaleString("en-US")} ${cityCount === 1 ? "CITY" : "CITIES"}`);
  }
  if (totalClips > 0 && isSetterFocus) {
    subParts.push(`${totalClips.toLocaleString("en-US")} ${totalClips === 1 ? "CLIP" : "CLIPS"}`);
  }
  if (athlete.coaching) {
    subParts.push(formatCoachCredentials(athlete.coaching, { compact: true }).toUpperCase());
  }
  const showFoundationsPill =
    Boolean(athlete.foundations?.earned) && !isCoachFocus && !isSetterFocus;
  const foundationsLabel = athlete.foundations?.earned
    ? `FOUNDATIONS ${athlete.foundations.completedCount}/${athlete.foundations.totalCount}`
    : "";
  if (athlete.foundations?.earned && !showFoundationsPill) {
    subParts.push(foundationsLabel);
  }
  const subtitle = truncateText(subParts.join("  ·  ") || "PUBLIC PROGRESSION RECORD", 72);

  const badgeLabel = isCoachFocus
    ? "COACH RECORD"
    : isSetterFocus
      ? "SETTER RECORD"
      : showFoundationsPill
        ? foundationsLabel
        : "PLAYER PASSPORT";
  const badgeColor = showFoundationsPill ? "#4ade80" : "#e4e4e7";
  const badgeBorder = showFoundationsPill ? "#166534" : hasBackdrop ? "#3f3f46" : "#27272a";
  const cardFillOpacity = hasBackdrop ? "0.88" : "1";

  const stripX = 72;
  const stripY = 256;
  const stripW = 1056;
  const stripH = 168;
  const stripStroke = hasBackdrop ? "#3f3f46" : "#27272a";
  const stripFill = "#09090b";
  let boxesSvg: string;

  if (isCoachFocus && athlete.coaching) {
    const tracks = [
      { label: "LVL 1", value: athlete.coaching.l1 },
      { label: "STRENGTH", value: athlete.coaching.strength },
      { label: "SPEED", value: athlete.coaching.speed },
      { label: "LVL 2", value: athlete.coaching.l2 },
    ];
    const colW = stripW / 4; // 264

    const segments = tracks
      .map((t, idx) => {
        const x = stripX + idx * colW;
        const style = getCoachCertHexStyle(t.value);
        const isCertified = t.value >= 100;
        const isNotStarted = t.value <= 0;
        const mainText = isNotStarted ? "—" : `${t.value}%`;
        const subText = style.label;
        const subFill = isCertified ? "#34d399" : isNotStarted ? "#a1a1aa" : "#38bdf8";
        const divider =
          idx > 0
            ? `<line x1="${x}" y1="${stripY + 18}" x2="${x}" y2="${stripY + stripH - 18}" stroke="${stripStroke}" stroke-width="1.5" />`
            : "";
        return `
          ${divider}
          <g transform="translate(${x}, ${stripY})">
            <rect x="24" y="0" width="${colW - 48}" height="4" rx="2" fill="${style.border}" />
            <text x="26" y="42" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="16" font-weight="700" letter-spacing="2.2">${escapeXml(t.label)}</text>
            <text x="26" y="114" fill="${style.text}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="60" font-weight="700">${escapeXml(mainText)}</text>
            <text x="26" y="148" fill="${subFill}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.8">${escapeXml(subText)}</text>
          </g>
        `;
      })
      .join("");

    boxesSvg = `
      <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" rx="18" fill="${stripFill}" fill-opacity="${cardFillOpacity}" stroke="${stripStroke}" stroke-width="2" />
      ${segments}
    `;
  } else if (isSetterFocus && athlete.setterStats) {
    const stats = athlete.setterStats;
    const cards = [
      {
        label: "TOTAL SETS",
        value: stats.totalSets.toLocaleString("en-US"),
        sub: `${stats.leadSets.toLocaleString("en-US")} LEAD · ${stats.assistSets.toLocaleString("en-US")} ASSIST`,
        accent: "#f4f4f5",
        subFill: "#e4e4e7",
      },
      {
        label: "SPEED SETS",
        value: stats.speedSets.toLocaleString("en-US"),
        sub: "APEX SPEED RUN",
        accent: "#f4792f",
        subFill: "#fb923c",
      },
      {
        label: "SKILL SETS",
        value: stats.skillSets.toLocaleString("en-US"),
        sub: "APEX SKILL RUN",
        accent: "#3b82f6",
        subFill: "#60a5fa",
      },
    ];
    const colW = stripW / 3; // 352

    const segments = cards
      .map((c, idx) => {
        const x = stripX + idx * colW;
        const divider =
          idx > 0
            ? `<line x1="${x}" y1="${stripY + 18}" x2="${x}" y2="${stripY + stripH - 18}" stroke="${stripStroke}" stroke-width="1.5" />`
            : "";
        return `
          ${divider}
          <g transform="translate(${x}, ${stripY})">
            <rect x="28" y="0" width="${colW - 56}" height="4" rx="2" fill="${c.accent}" />
            <text x="28" y="42" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="16" font-weight="700" letter-spacing="2.4">${escapeXml(c.label)}</text>
            <text x="28" y="116" fill="#ffffff" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="66" font-weight="700">${escapeXml(c.value)}</text>
            <text x="28" y="148" fill="${c.subFill}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.8">${escapeXml(c.sub)}</text>
          </g>
        `;
      })
      .join("");

    boxesSvg = `
      <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" rx="18" fill="${stripFill}" fill-opacity="${cardFillOpacity}" stroke="${stripStroke}" stroke-width="2" />
      ${segments}
    `;
  } else {
    const tracks = [
      { label: "SPEED", level: athlete.speedLevel },
      { label: "SKILL", level: athlete.skillLevel },
      { label: "FREE", level: athlete.freeLevel },
    ];
    const colW = stripW / 3; // 352

    const segments = tracks
      .map((t, idx) => {
        const x = stripX + idx * colW;
        const style = getLevelHexStyle(t.level);
        const divider =
          idx > 0
            ? `<line x1="${x}" y1="${stripY + 18}" x2="${x}" y2="${stripY + stripH - 18}" stroke="${stripStroke}" stroke-width="1.5" />`
            : "";
        return `
          ${divider}
          <g transform="translate(${x}, ${stripY})">
            <rect x="28" y="0" width="${colW - 56}" height="4" rx="2" fill="${style.border}" />
            <text x="28" y="42" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="16" font-weight="700" letter-spacing="2.4">${escapeXml(t.label)}</text>
            <text x="28" y="116" fill="${style.text}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="66" font-weight="700">${t.level.toLocaleString("en-US")}</text>
            <text x="28" y="148" fill="${t.level > 0 ? "#e4e4e7" : "#a1a1aa"}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="2">${escapeXml(style.label)} TIER</text>
          </g>
        `;
      })
      .join("");

    boxesSvg = `
      <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" rx="18" fill="${stripFill}" fill-opacity="${cardFillOpacity}" stroke="${stripStroke}" stroke-width="2" />
      ${segments}
    `;
  }

  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const sectionPath = isCoachFocus ? "coaches" : isSetterFocus ? "setters" : "players";
  const routePath = `${cleanHost}/${sectionPath}/${athlete.slug}`;
  const dividerStroke = hasBackdrop ? "#3f3f46" : "#27272a";

  const frameSvg = safeBackdropUri
    ? `
  <defs>
    <clipPath id="ath-card-clip">
      <rect x="28" y="28" width="1144" height="574" rx="28" />
    </clipPath>
    <linearGradient id="ath-scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#030303" stop-opacity="0.88" />
      <stop offset="50%" stop-color="#030303" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#030303" stop-opacity="0.94" />
    </linearGradient>
  </defs>
  <g clip-path="url(#ath-card-clip)">
    <image href="${safeBackdropUri}" x="28" y="28" width="1144" height="574" preserveAspectRatio="xMidYMid slice" />
    <rect x="28" y="28" width="1144" height="574" fill="url(#ath-scrim)" />
  </g>
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="none" stroke="#3f3f46" stroke-width="2" />`
    : `
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="#09090b" stroke="#27272a" stroke-width="2" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#030303" />
  ${frameSvg}
  <rect x="72" y="28" width="1056" height="4" rx="2" fill="${isCoachFocus ? "#38bdf8" : "#f4f4f5"}" />

  <!-- Brand Header (Safe Zone y >= 44) -->
  <text x="72" y="82" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="19" font-weight="700" letter-spacing="3.2">APEX PARKOUR WORLD</text>
  <rect x="868" y="54" width="260" height="38" rx="19" fill="#030303" fill-opacity="${hasBackdrop ? "0.88" : "1"}" stroke="${badgeBorder}" stroke-width="1.5" />
  <text x="998" y="79" text-anchor="middle" fill="${badgeColor}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="13" font-weight="700" letter-spacing="1.6">${escapeXml(badgeLabel)}</text>

  <line x1="72" y1="108" x2="1128" y2="108" stroke="${dividerStroke}" stroke-width="1.5" />

  <!-- Athlete Identity -->
  ${safeFlagUri ? `<image href="${safeFlagUri}" x="72" y="138" width="54" height="54" />` : ""}
  <text x="${safeFlagUri ? 148 : 72}" y="186" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="${nameFontSize}" font-weight="700">${escapeXml(cleanName)}</text>
  <text x="72" y="228" fill="#ffffff" fill-opacity="0.88" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="17" font-weight="600" letter-spacing="1.2">${escapeXml(subtitle)}</text>

  <!-- Primary Progression Readout (y = 256..424) -->
  ${boxesSvg}

  <!-- Safe-Zone Footer (y <= 474 so iMessage/IG bottom bars never occlude text) -->
  <line x1="72" y1="444" x2="1128" y2="444" stroke="${dividerStroke}" stroke-width="1.5" />
  <text x="72" y="470" fill="#e4e4e7" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="600">${escapeXml(truncateText(routePath, 62))}</text>
  <text x="1128" y="470" text-anchor="end" fill="#e4e4e7" font-family="${DISPLAY_FONT_FAMILY}" font-size="14" font-weight="700" letter-spacing="1.4">PUBLIC PROGRESSION LEDGER</text>
</svg>`;
}

const MAX_SPOT_BACKDROP_CACHE = 400;
const MAPBOX_AUTH_BLOCK_MS = 10 * 60 * 1000;
const spotBackdropCache = new Map<string, string | null>();
const inflightBackdropFetches = new Map<string, Promise<MapboxBackdropFetchResult>>();
let mapboxAuthBlockedUntil = 0;
let loggedAuthFailureWarning = false;

export interface MapboxBackdropFetchOptions {
  timeoutMs?: number;
  cacheDir?: string;
  token?: string;
  style?: string;
  zoom?: number;
  width?: number;
  height?: number;
  fetchImpl?: typeof fetch;
}

export interface MapboxBackdropFetchResult {
  dataUri: string | null;
  source: "memory" | "disk" | "network" | "none" | "auth-blocked";
  cacheFilename?: string;
}

export function resetMapboxBackdropCacheForTests(): void {
  spotBackdropCache.clear();
  inflightBackdropFetches.clear();
  mapboxAuthBlockedUntil = 0;
  loggedAuthFailureWarning = false;
}

export function getMapboxOgToken(): string {
  const token = (
    process.env.MAPBOX_SERVER_TOKEN ||
    process.env.VITE_MAPBOX_ACCESS_TOKEN ||
    process.env.VITE_MAPBOX_TOKEN ||
    process.env.MAPBOX_ACCESS_TOKEN ||
    ""
  ).trim();
  return token;
}

export function resolveSafeMapboxOgStyle(style?: string): string {
  const rawStyle = (
    style ||
    process.env.MAPBOX_OG_STYLE ||
    "mapbox/satellite-streets-v12"
  )
    .trim()
    .replace(/^mapbox:\/\/styles\//i, "")
    .replace(/^\/+|\/+$/g, "");
  return /^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(rawStyle)
    ? rawStyle
    : "mapbox/satellite-streets-v12";
}

export function getMapboxBackdropCacheFilename(
  lat: number,
  lng: number,
  options?: { style?: string; zoom?: number; width?: number; height?: number },
): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const safeStyle = resolveSafeMapboxOgStyle(options?.style).replace(/\//g, "__");
  const zoom = options?.zoom ?? 14;
  const width = options?.width ?? 1200;
  const height = options?.height ?? 630;
  return `v1__${safeStyle}__z${zoom}__${width}x${height}__${lat.toFixed(4)}_${lng.toFixed(4)}.img`;
}

function detectImageMimeType(buf: Buffer): string | null {
  if (buf.length < 512) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function storeMemoryBackdrop(cacheKey: string, dataUri: string): void {
  if (spotBackdropCache.size >= MAX_SPOT_BACKDROP_CACHE) {
    const oldest = spotBackdropCache.keys().next().value;
    if (oldest !== undefined) spotBackdropCache.delete(oldest);
  }
  spotBackdropCache.set(cacheKey, dataUri);
}

export function getMapboxStaticSpotUrl(
  lat: number,
  lng: number,
  options?: { token?: string; style?: string; zoom?: number; width?: number; height?: number },
): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const token = (options?.token ?? getMapboxOgToken()).trim();
  if (!token) return null;
  const safeStyle = resolveSafeMapboxOgStyle(options?.style);
  const zoom = options?.zoom ?? 14;
  const width = options?.width ?? 1200;
  const height = options?.height ?? 630;
  return `https://api.mapbox.com/styles/v1/${safeStyle}/static/${lng.toFixed(5)},${lat.toFixed(5)},${zoom},0/${width}x${height}?attribution=false&logo=false&access_token=${encodeURIComponent(token)}`;
}

function resolveSafeCachePath(cacheDir: string, filename: string): string | null {
  if (!cacheDir || !filename || filename.includes("/") || filename.includes("\\") || filename.includes("..")) {
    return null;
  }
  const baseDir = path.resolve(cacheDir);
  const candidate = path.resolve(baseDir, filename);
  if (!candidate.startsWith(`${baseDir}${path.sep}`)) {
    return null;
  }
  return candidate;
}

export async function fetchMapboxSpotBackdropWithMeta(
  spot: Pick<SpotRecord, "lat" | "lng">,
  options?: MapboxBackdropFetchOptions,
): Promise<MapboxBackdropFetchResult> {
  if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) {
    return { dataUri: null, source: "none" };
  }
  const cacheFilename = getMapboxBackdropCacheFilename(spot.lat, spot.lng, options);
  if (!cacheFilename) {
    return { dataUri: null, source: "none" };
  }

  const cacheKey = `${options?.cacheDir || ""}:${cacheFilename}`;
  if (spotBackdropCache.has(cacheKey)) {
    const cached = spotBackdropCache.get(cacheKey) ?? null;
    spotBackdropCache.delete(cacheKey);
    spotBackdropCache.set(cacheKey, cached);
    return { dataUri: cached, source: cached ? "memory" : "none", cacheFilename };
  }

  const existingInflight = inflightBackdropFetches.get(cacheKey);
  if (existingInflight) {
    const res = await existingInflight;
    return res.dataUri
      ? { dataUri: res.dataUri, source: "memory", cacheFilename }
      : { dataUri: null, source: res.source, cacheFilename };
  }

  const task = (async (): Promise<MapboxBackdropFetchResult> => {
    // 1) Try persistent disk cache first (zero Mapbox API calls on repeat CI runs)
    if (options?.cacheDir) {
      const diskPath = resolveSafeCachePath(options.cacheDir, cacheFilename);
      if (diskPath) {
        try {
          const diskBuf = await fs.promises.readFile(diskPath);
          const mime = detectImageMimeType(diskBuf);
          if (mime) {
            const dataUri = `data:${mime};base64,${diskBuf.toString("base64")}`;
            storeMemoryBackdrop(cacheKey, dataUri);
            return { dataUri, source: "disk", cacheFilename };
          }
        } catch {
          // Cache miss or unreadable file — fall through to network fetch
        }
      }
    }

    const token = (options?.token ?? getMapboxOgToken()).trim();
    if (!token) {
      return { dataUri: null, source: "none", cacheFilename };
    }

    if (Date.now() < mapboxAuthBlockedUntil) {
      return { dataUri: null, source: "auth-blocked", cacheFilename };
    }

    const url = getMapboxStaticSpotUrl(spot.lat, spot.lng, { ...options, token });
    if (!url) {
      return { dataUri: null, source: "none", cacheFilename };
    }

    const fetchFn = options?.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 4500);
    try {
      const res = await fetchFn(url, { signal: controller.signal });
      if (res.status === 401 || res.status === 403) {
        mapboxAuthBlockedUntil = Date.now() + MAPBOX_AUTH_BLOCK_MS;
        if (!loggedAuthFailureWarning) {
          loggedAuthFailureWarning = true;
          console.warn(
            `Mapbox Static API returned ${res.status} — skipping remaining backdrops for this build (check token URL restrictions or set MAPBOX_SERVER_TOKEN).`,
          );
        }
        return { dataUri: null, source: "auth-blocked", cacheFilename };
      }
      if (!res.ok) {
        return { dataUri: null, source: "none", cacheFilename };
      }
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.startsWith("image/")) {
        return { dataUri: null, source: "none", cacheFilename };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      // Strictly validate raster image magic bytes (PNG/JPEG/WebP) — never trust raw headers like image/svg+xml
      const verifiedMime = detectImageMimeType(buf);
      if (!verifiedMime) {
        return { dataUri: null, source: "none", cacheFilename };
      }

      const dataUri = `data:${verifiedMime};base64,${buf.toString("base64")}`;
      storeMemoryBackdrop(cacheKey, dataUri);

      if (options?.cacheDir) {
        const diskPath = resolveSafeCachePath(options.cacheDir, cacheFilename);
        if (diskPath) {
          try {
            await fs.promises.mkdir(path.dirname(diskPath), { recursive: true });
            const tmpPath = `${diskPath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
            await fs.promises.writeFile(tmpPath, buf);
            await fs.promises.rename(tmpPath, diskPath);
          } catch {
            // Non-fatal: in-memory result is still valid
          }
        }
      }

      return { dataUri, source: "network", cacheFilename };
    } catch {
      return { dataUri: null, source: "none", cacheFilename };
    } finally {
      clearTimeout(timer);
    }
  })();

  inflightBackdropFetches.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightBackdropFetches.delete(cacheKey);
  }
}

export async function fetchMapboxSpotBackdropDataUri(
  spot: Pick<SpotRecord, "lat" | "lng">,
  options?: MapboxBackdropFetchOptions,
): Promise<string | null> {
  const result = await fetchMapboxSpotBackdropWithMeta(spot, options);
  return result.dataUri;
}

export async function pruneUnusedBackdropCacheFiles(
  cacheDir: string,
  activeFilenames: Set<string>,
): Promise<number> {
  if (!cacheDir || activeFilenames.size === 0) return 0;
  let removed = 0;
  try {
    const entries = await fs.promises.readdir(cacheDir);
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.endsWith(".img") && !entry.endsWith(".tmp")) return;
        if (entry.endsWith(".img") && activeFilenames.has(entry)) return;
        const safeTarget = resolveSafeCachePath(cacheDir, entry);
        if (!safeTarget) return;
        try {
          await fs.promises.unlink(safeTarget);
          if (entry.endsWith(".img")) removed++;
        } catch {
          // Ignore concurrent unlink races
        }
      }),
    );
  } catch {
    return 0;
  }
  return removed;
}

export function buildSpotOgSvg(
  spot: SpotRecord,
  siteHost = "apexparkourworld.com",
  options?: { backdropDataUri?: string | null; flagDataUri?: string | null; clearerCount?: number },
): string {
  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const isSpeed = spot.track === "speed";
  const accentHex = isSpeed ? "#f4792f" : "#3b82f6";
  const badgeBg = isSpeed ? "#2b1206" : "#0d1829";
  const badgeLabel = isSpeed ? "SPEED COURSE" : "SKILL CHALLENGE";
  const hasBackdrop = Boolean(options?.backdropDataUri);
  const safeFlagUri = isSafeFlagSvgDataUri(options?.flagDataUri) ? options.flagDataUri : null;
  const clearerCount =
    typeof options?.clearerCount === "number" && Number.isFinite(options.clearerCount) && options.clearerCount > 0
      ? Math.floor(options.clearerCount)
      : 0;

  const cleanName = truncateText(stripEmojiForSvg(spot.name) || spot.name, 28);
  const nameFontSize = cleanName.length > 22 ? 48 : cleanName.length > 16 ? 56 : 64;
  const locationText = truncateText(
    [spot.city, spot.state, spot.country].filter(Boolean).join(", ").toUpperCase() || "GLOBAL SPOT MAP",
    safeFlagUri ? 58 : 64,
  );
  const leadNames = spot.leadNames ?? [];
  const assistNames = spot.assistNames ?? [];
  const hasLead = leadNames.length > 0;
  const hasAssist = assistNames.length > 0;
  const setterCardLabel = hasLead ? "LEAD SETTER" : hasAssist ? "ASSISTANT SETTER" : "SETTER";
  const setterSummary = hasLead
    ? truncateText(leadNames.join(", "), 24)
    : hasAssist
      ? truncateText(assistNames.join(", "), 24)
      : "Community Set";
  const setterCardSub =
    hasLead && hasAssist
      ? truncateText(`+ ${assistNames.join(", ")}`, 28).toUpperCase()
      : hasLead || hasAssist
        ? "VERIFIED SETTER"
        : "VERIFIED SPOT";
  const clearerSub = `${clearerCount.toLocaleString("en-US")} VERIFIED ${clearerCount === 1 ? "CLEARER" : "CLEARERS"}`;
  const secondaryMetric = isSpeed
    ? spot.lengthMeters
      ? {
          label: "COURSE LENGTH",
          value: `${spot.lengthMeters.toLocaleString("en-US")}m`,
          sub: clearerCount > 0 ? clearerSub : (spot.courseType || "APEX SPEED RUN").toUpperCase(),
        }
      : clearerCount > 0
        ? {
            label: "VERIFIED CLEARERS",
            value: clearerCount.toLocaleString("en-US"),
            sub: (spot.courseType || "APEX SPEED RUN").toUpperCase(),
          }
        : {
            label: "DISCIPLINE",
            value: "SPEED",
            sub: (spot.courseType || "APEX SPEED RUN").toUpperCase(),
          }
    : clearerCount > 0
      ? {
          label: "VERIFIED CLEARERS",
          value: clearerCount.toLocaleString("en-US"),
          sub: (spot.courseType || "APEX SKILL RUN").toUpperCase(),
        }
      : {
          label: "DISCIPLINE",
          value: "SKILL",
          sub: (spot.courseType || "APEX SKILL RUN").toUpperCase(),
        };
  const secondaryValue = truncateText(secondaryMetric.value, 14);
  const dateValue = truncateText(spot.dateSet || "VERIFIED", 12);

  const cards = [
    {
      label: setterCardLabel,
      value: setterSummary,
      sub: setterCardSub,
      fontSize: setterSummary.length > 16 ? 28 : 36,
      accent: accentHex,
    },
    {
      label: secondaryMetric.label,
      value: secondaryValue,
      sub: truncateText(secondaryMetric.sub, 26),
      fontSize: secondaryValue.length > 10 ? 34 : secondaryValue.length > 7 ? 42 : 48,
      accent: "#f4f4f5",
    },
    {
      label: "DATE SET",
      value: dateValue,
      sub: `${spot.lat.toFixed(4)}, ${spot.lng.toFixed(4)}`,
      fontSize: dateValue.length > 10 ? 32 : 38,
      accent: "#71717a",
    },
  ];

  const stripX = 72;
  const stripY = 256;
  const stripW = 1056;
  const stripH = 168;
  const colW = stripW / 3; // 352
  const stripStroke = hasBackdrop ? "#3f3f46" : "#27272a";

  const segmentsSvg = cards
    .map((c, idx) => {
      const x = stripX + idx * colW;
      const divider =
        idx > 0
          ? `<line x1="${x}" y1="${stripY + 18}" x2="${x}" y2="${stripY + stripH - 18}" stroke="${stripStroke}" stroke-width="1.5" />`
          : "";
      return `
        ${divider}
        <g transform="translate(${x}, ${stripY})">
          <rect x="28" y="0" width="${colW - 56}" height="4" rx="2" fill="${c.accent}" />
          <text x="28" y="42" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="15" font-weight="700" letter-spacing="2.2">${escapeXml(c.label)}</text>
          <text x="28" y="108" fill="#ffffff" font-family="${idx === 0 ? DISPLAY_FONT_FAMILY : "JetBrains Mono, DejaVu Sans Mono, monospace"}" font-size="${c.fontSize}" font-weight="700">${escapeXml(c.value)}</text>
          <text x="28" y="148" fill="#e4e4e7" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="13" font-weight="700" letter-spacing="1.4">${escapeXml(c.sub)}</text>
        </g>
      `;
    })
    .join("");

  const boxesSvg = `
    <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" rx="18" fill="#09090b" fill-opacity="${hasBackdrop ? "0.88" : "1"}" stroke="${stripStroke}" stroke-width="2" />
    ${segmentsSvg}
  `;

  const routePath = `${cleanHost}/map/${spot.slug}`;
  const footerRight = hasBackdrop ? "MAPBOX · OPENSTREETMAP" : "GLOBAL SPOT MAP";

  const backdropSvg =
    hasBackdrop && options?.backdropDataUri
      ? `
  <defs>
    <clipPath id="spot-card-clip">
      <rect x="28" y="28" width="1144" height="574" rx="28" />
    </clipPath>
    <linearGradient id="spot-scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#030303" stop-opacity="0.86" />
      <stop offset="45%" stop-color="#030303" stop-opacity="0.62" />
      <stop offset="100%" stop-color="#030303" stop-opacity="0.92" />
    </linearGradient>
  </defs>
  <g clip-path="url(#spot-card-clip)">
    <image href="${options.backdropDataUri}" x="28" y="28" width="1144" height="574" preserveAspectRatio="xMidYMid slice" />
    <rect x="28" y="28" width="1144" height="574" fill="url(#spot-scrim)" />
    <circle cx="998" cy="178" r="18" fill="${accentHex}" fill-opacity="0.22" />
    <circle cx="998" cy="178" r="7" fill="${accentHex}" stroke="#ffffff" stroke-width="2.5" />
  </g>
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="none" stroke="#3f3f46" stroke-width="2" />`
      : `
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="#09090b" stroke="#27272a" stroke-width="2" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#030303" />
  ${backdropSvg}
  <rect x="72" y="28" width="1056" height="4" rx="2" fill="${accentHex}" />

  <text x="72" y="82" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="19" font-weight="700" letter-spacing="3.2">APEX PARKOUR WORLD</text>
  <rect x="868" y="54" width="260" height="38" rx="19" fill="${badgeBg}" fill-opacity="${hasBackdrop ? "0.9" : "1"}" stroke="${accentHex}" stroke-width="1.5" />
  <text x="998" y="79" text-anchor="middle" fill="${accentHex}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="13" font-weight="700" letter-spacing="1.6">${escapeXml(badgeLabel)}</text>

  <line x1="72" y1="108" x2="1128" y2="108" stroke="${hasBackdrop ? "#3f3f46" : "#27272a"}" stroke-width="1.5" />

  <text x="72" y="186" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="${nameFontSize}" font-weight="700">${escapeXml(cleanName)}</text>
  ${safeFlagUri ? `<image href="${safeFlagUri}" x="72" y="208" width="22" height="22" />` : ""}
  <text x="${safeFlagUri ? 104 : 72}" y="228" fill="#ffffff" fill-opacity="0.88" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="17" font-weight="600" letter-spacing="1.2">${escapeXml(locationText)}</text>

  ${boxesSvg}

  <line x1="72" y1="444" x2="1128" y2="444" stroke="${hasBackdrop ? "#3f3f46" : "#27272a"}" stroke-width="1.5" />
  <text x="72" y="470" fill="#e4e4e7" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="600">${escapeXml(truncateText(routePath, 58))}</text>
  <text x="1128" y="470" text-anchor="end" fill="#e4e4e7" font-family="${DISPLAY_FONT_FAMILY}" font-size="14" font-weight="700" letter-spacing="1.4">${escapeXml(footerRight)}</text>
</svg>`;
}

export function buildGlobalOgSvg(
  state: ComputedAPWState | null,
  view: GlobalOgView = "home",
  siteHost = "apexparkourworld.com",
): string {
  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const kpi = state?.kpiStats;
  const heading =
    view === "coaches"
      ? "COACHES LEADERBOARD"
      : view === "setters"
        ? "SETTERS LEADERBOARD"
        : view === "map"
          ? "GLOBAL SPOT MAP"
          : view === "hof"
            ? "HALL OF FAME"
            : view === "players"
              ? "PLAYERS LEADERBOARD"
              : view === "submit"
                ? "VERIFY YOUR PROGRESS"
                : "APEX PARKOUR WORLD";

  const subheading =
    view === "coaches"
      ? "LVL 1, Strength, Speed, and LVL 2 Coaching Certifications on the public record."
      : view === "setters"
        ? "Verified Speed and Skill course builders across the grassroots network."
        : view === "map"
          ? "Explore every verified Speed course and Skill challenge worldwide."
          : view === "hof"
            ? "All-time Speed, Skill, Free, Setter, Coaching, and Foundations milestones worldwide."
            : view === "submit"
              ? "Submit public video proof for Speed, Skill, Free, Foundations, Coaching, or Spot Sets."
              : "Unified level-up progressions, Foundations video proofs, and coaching records.";

  const mappedSpotsCount = kpi ? (kpi.mappedSpots ?? state?.spots?.length ?? kpi.totalSpots) : null;
  const metrics =
    view === "map"
      ? [
          { label: "MAPPED SPOTS", value: mappedSpotsCount !== null ? mappedSpotsCount.toLocaleString("en-US") : "—" },
          { label: "SETTERS", value: kpi ? (kpi.totalSetters ?? 0).toLocaleString("en-US") : "—" },
          { label: "COUNTRIES", value: kpi ? kpi.totalCountries.toLocaleString("en-US") : "—" },
          { label: "CLIPS LOGGED", value: kpi ? getGlobalTotalClips(kpi).toLocaleString("en-US") : "—" },
        ]
      : view === "setters"
        ? [
            { label: "SPOTS", value: kpi ? kpi.totalSpots.toLocaleString("en-US") : "—" },
            { label: "SETTERS", value: kpi ? (kpi.totalSetters ?? 0).toLocaleString("en-US") : "—" },
            { label: "COUNTRIES", value: kpi ? kpi.totalCountries.toLocaleString("en-US") : "—" },
            { label: "CLIPS LOGGED", value: kpi ? getGlobalTotalClips(kpi).toLocaleString("en-US") : "—" },
          ]
        : view === "submit"
          ? [
              { label: "PLAYERS", value: kpi ? kpi.totalPlayers.toLocaleString("en-US") : "—" },
              { label: "CLIPS LOGGED", value: kpi ? getGlobalTotalClips(kpi).toLocaleString("en-US") : "—" },
              { label: "SPOTS", value: kpi ? kpi.totalSpots.toLocaleString("en-US") : "—" },
              { label: "COUNTRIES", value: kpi ? kpi.totalCountries.toLocaleString("en-US") : "—" },
            ]
          : [
              { label: "PLAYERS", value: kpi ? kpi.totalPlayers.toLocaleString("en-US") : "—" },
              { label: "CLIPS LOGGED", value: kpi ? getGlobalTotalClips(kpi).toLocaleString("en-US") : "—" },
              { label: "COUNTRIES", value: kpi ? kpi.totalCountries.toLocaleString("en-US") : "—" },
              { label: "COACHES", value: kpi ? kpi.totalCoaches.toLocaleString("en-US") : "—" },
            ];

  const stripX = 72;
  const stripY = 256;
  const stripW = 1056;
  const stripH = 168;
  const colW = stripW / 4; // 264

  const segmentsSvg = metrics
    .map((m, idx) => {
      const x = stripX + idx * colW;
      const divider =
        idx > 0
          ? `<line x1="${x}" y1="${stripY + 18}" x2="${x}" y2="${stripY + stripH - 18}" stroke="#27272a" stroke-width="1.5" />`
          : "";
      return `
        ${divider}
        <g transform="translate(${x}, ${stripY})">
          <text x="26" y="48" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="15" font-weight="700" letter-spacing="2.2">${escapeXml(m.label)}</text>
          <text x="26" y="124" fill="#ffffff" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="52" font-weight="700">${escapeXml(m.value)}</text>
        </g>
      `;
    })
    .join("");

  const boxesSvg = `
    <rect x="${stripX}" y="${stripY}" width="${stripW}" height="${stripH}" rx="18" fill="#030303" stroke="#27272a" stroke-width="2" />
    ${segmentsSvg}
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#030303" />
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="#09090b" stroke="#27272a" stroke-width="2" />
  <rect x="72" y="28" width="1056" height="4" rx="2" fill="${view === "coaches" ? "#38bdf8" : "#f4f4f5"}" />

  <text x="72" y="82" fill="#ffffff" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="16" font-weight="700" letter-spacing="3">APEX PARKOUR WORLD</text>
  <line x1="72" y1="108" x2="1128" y2="108" stroke="#27272a" stroke-width="1.5" />

  <text x="72" y="186" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="58" font-weight="700">${escapeXml(heading)}</text>
  <text x="72" y="228" fill="#ffffff" fill-opacity="0.86" font-family="${BODY_FONT_FAMILY}" font-size="21" font-weight="500">${escapeXml(subheading)}</text>

  ${boxesSvg}

  <line x1="72" y1="444" x2="1128" y2="444" stroke="#27272a" stroke-width="1.5" />
  <text x="72" y="470" fill="#e4e4e7" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="600">100 COUNTRIES  ·  1,000 PLAYERS  ·  1,000 SPOTS  ·  10,000 CLIPS</text>
  <text x="1128" y="470" text-anchor="end" fill="#e4e4e7" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="600">${escapeXml(cleanHost)}</text>
</svg>`;
}

export function renderSvgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      fontFiles: RESOLVED_FONT_FILES,
      loadSystemFonts: RESOLVED_FONT_FILES.length === 0,
      defaultFontFamily: HAS_INTER ? "Inter" : HAS_SPACE_GROTESK ? "Space Grotesk" : "DejaVu Sans",
      monospaceFamily: "JetBrains Mono",
      sansSerifFamily: HAS_INTER ? "Inter" : HAS_SPACE_GROTESK ? "Space Grotesk" : "DejaVu Sans",
    },
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}

export interface RenderedOgCacheResult {
  png: Buffer;
  source: "disk" | "rendered";
  cacheFilename: string;
}

export async function renderSvgToPngCached(
  svg: string,
  options?: { cacheDir?: string },
): Promise<RenderedOgCacheResult> {
  const fontSalt = `${HAS_SPACE_GROTESK ? "sg1" : "sg0"}_${HAS_INTER ? "in1" : "in0"}`;
  const digest = crypto.createHash("sha256").update(fontSalt).update("\0").update(svg).digest("hex");
  const cacheFilename = `${OG_IMAGE_CACHE_BUST}_${digest}.png`;

  if (options?.cacheDir) {
    const diskPath = resolveSafeCachePath(options.cacheDir, cacheFilename);
    if (diskPath) {
      try {
        const cachedBuf = await fs.promises.readFile(diskPath);
        if (detectImageMimeType(cachedBuf) === "image/png") {
          return { png: cachedBuf, source: "disk", cacheFilename };
        }
      } catch {
        // Cache miss — fall through to Resvg rasterization
      }
    }
  }

  const png = renderSvgToPng(svg);

  if (options?.cacheDir) {
    const diskPath = resolveSafeCachePath(options.cacheDir, cacheFilename);
    if (diskPath) {
      try {
        await fs.promises.mkdir(path.dirname(diskPath), { recursive: true });
        const tmpPath = `${diskPath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
        await fs.promises.writeFile(tmpPath, png);
        await fs.promises.rename(tmpPath, diskPath);
      } catch {
        // Non-fatal disk cache write failure
      }
    }
  }

  return { png, source: "rendered", cacheFilename };
}

export async function pruneUnusedRenderedOgCacheFiles(
  cacheDir: string,
  keepFilenames: ReadonlySet<string>,
): Promise<number> {
  try {
    const entries = await fs.promises.readdir(cacheDir);
    let pruned = 0;
    for (const entry of entries) {
      if (!entry.endsWith(".png") && !entry.endsWith(".tmp")) continue;
      if (keepFilenames.has(entry)) continue;
      const safePath = resolveSafeCachePath(cacheDir, entry);
      if (!safePath) continue;
      try {
        await fs.promises.unlink(safePath);
        pruned += 1;
      } catch {
        // Ignore individual deletion failures
      }
    }
    return pruned;
  } catch {
    return 0;
  }
}
