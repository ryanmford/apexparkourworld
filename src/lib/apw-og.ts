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

const CANDIDATE_FONT_FILES = [
  path.resolve(process.cwd(), "assets/fonts/SpaceGrotesk-Bold.ttf"),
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
const DISPLAY_FONT_FAMILY = HAS_SPACE_GROTESK
  ? "Space Grotesk, DejaVu Sans, sans-serif"
  : "DejaVu Sans, Liberation Sans, sans-serif";

interface BeltHexStyle {
  border: string;
  bg: string;
  text: string;
  label: string;
}

function getBeltHexStyle(level: number): BeltHexStyle {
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

export function buildAthleteOgSvg(
  athlete: Athlete,
  preferredType: "player" | "setter" | "coach" = "player",
  siteHost = "apexparkourworld.com",
): string {
  const cleanName = truncateText(stripEmojiForSvg(athlete.name) || athlete.name, 30);
  const nameFontSize = cleanName.length > 22 ? 52 : cleanName.length > 16 ? 60 : 68;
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
    subParts.push(`${totalClips} TOTAL ${totalClips === 1 ? "CLIP" : "CLIPS"}`);
  }
  if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
    subParts.push(
      `${athlete.setterStats.totalSets} ${athlete.setterStats.totalSets === 1 ? "SET" : "SETS"}`,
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
      `${countryCount} ${countryCount === 1 ? "COUNTRY" : "COUNTRIES"}`,
    );
  }
  if (cityCount > 0) {
    subParts.push(`${cityCount} ${cityCount === 1 ? "CITY" : "CITIES"}`);
  }
  if (totalClips > 0 && isSetterFocus) {
    subParts.push(`${totalClips} ${totalClips === 1 ? "CLIP" : "CLIPS"}`);
  }
  if (athlete.coaching) {
    subParts.push(formatCoachCredentials(athlete.coaching, { compact: true }).toUpperCase());
  }
  const showFoundationsPill =
    Boolean(athlete.foundations?.earned) && !isCoachFocus && !isSetterFocus;
  if (athlete.foundations?.earned && !showFoundationsPill) {
    subParts.push("FOUNDATIONS 26/26");
  }
  const subtitle = truncateText(subParts.join("  ·  ") || "PUBLIC PROGRESSION RECORD", 72);

  const badgeLabel = isCoachFocus
    ? "COACH RECORD"
    : isSetterFocus
      ? "SETTER RECORD"
      : showFoundationsPill
        ? "FOUNDATIONS 26/26"
        : "PLAYER PASSPORT";
  const badgeColor = showFoundationsPill ? "#4ade80" : "#a1a1aa";
  const badgeBorder = showFoundationsPill ? "#166534" : "#27272a";

  let boxesSvg: string;

  if (isCoachFocus && athlete.coaching) {
    const tracks = [
      { label: "LVL 1", value: athlete.coaching.l1 },
      { label: "STRENGTH", value: athlete.coaching.strength },
      { label: "SPEED", value: athlete.coaching.speed },
      { label: "LVL 2", value: athlete.coaching.l2 },
    ];
    const boxW = 248;
    const gap = 22;
    const startX = 72;
    const y = 314;

    boxesSvg = tracks
      .map((t, idx) => {
        const x = startX + idx * (boxW + gap);
        const style = getBeltHexStyle(t.value);
        const isCertified = t.value >= 100;
        const isNotStarted = t.value <= 0;
        const mainText = isNotStarted ? "—" : `${t.value}%`;
        const subText = isCertified ? "CERTIFIED" : isNotStarted ? "NOT STARTED" : style.label;
        const subFill = isCertified ? style.text : "#71717a";
        return `
          <g transform="translate(${x}, ${y})">
            <rect width="${boxW}" height="184" rx="18" fill="${style.bg}" stroke="${style.border}" stroke-width="2.5" />
            <text x="26" y="44" fill="#a1a1aa" font-family="${DISPLAY_FONT_FAMILY}" font-size="16" font-weight="700" letter-spacing="2.2">${escapeXml(t.label)}</text>
            <text x="26" y="128" fill="${style.text}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="68" font-weight="700">${escapeXml(mainText)}</text>
            <text x="26" y="160" fill="${subFill}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.8">${escapeXml(subText)}</text>
          </g>
        `;
      })
      .join("");
  } else if (isSetterFocus && athlete.setterStats) {
    const stats = athlete.setterStats;
    const cards = [
      {
        label: "TOTAL SETS",
        value: String(stats.totalSets),
        sub: `${stats.leadSets} LEAD · ${stats.assistSets} ASSIST`,
        border: "#f4f4f5",
        bg: "#111114",
      },
      {
        label: "SPEED SETS",
        value: String(stats.speedSets),
        sub: "APEX SPEED RUN",
        border: "#3b82f6",
        bg: "#0d1829",
      },
      {
        label: "SKILL SETS",
        value: String(stats.skillSets),
        sub: "APEX SKILL RUN",
        border: "#a855f7",
        bg: "#1a1026",
      },
    ];
    const boxW = 336;
    const gap = 24;
    const startX = 72;
    const y = 314;

    boxesSvg = cards
      .map((c, idx) => {
        const x = startX + idx * (boxW + gap);
        return `
          <g transform="translate(${x}, ${y})">
            <rect width="${boxW}" height="184" rx="18" fill="${c.bg}" stroke="${c.border}" stroke-width="2.5" />
            <text x="28" y="44" fill="#a1a1aa" font-family="${DISPLAY_FONT_FAMILY}" font-size="16" font-weight="700" letter-spacing="2.4">${escapeXml(c.label)}</text>
            <text x="28" y="130" fill="#ffffff" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="76" font-weight="700">${escapeXml(c.value)}</text>
            <text x="28" y="162" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="700" letter-spacing="1.8">${escapeXml(c.sub)}</text>
          </g>
        `;
      })
      .join("");
  } else {
    const tracks = [
      { label: "SPEED", level: athlete.speedLevel },
      { label: "SKILL", level: athlete.skillLevel },
      { label: "STYLE", level: athlete.styleLevel },
    ];
    const boxW = 336;
    const gap = 24;
    const startX = 72;
    const y = 314;

    boxesSvg = tracks
      .map((t, idx) => {
        const x = startX + idx * (boxW + gap);
        const style = getBeltHexStyle(t.level);
        return `
          <g transform="translate(${x}, ${y})">
            <rect width="${boxW}" height="184" rx="18" fill="${style.bg}" stroke="${style.border}" stroke-width="2.5" />
            <text x="28" y="44" fill="#a1a1aa" font-family="${DISPLAY_FONT_FAMILY}" font-size="16" font-weight="700" letter-spacing="2.4">${escapeXml(t.label)}</text>
            <text x="28" y="130" fill="${style.text}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="76" font-weight="700">${t.level}</text>
            <text x="28" y="162" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="700" letter-spacing="2">${escapeXml(style.label)} BELT</text>
          </g>
        `;
      })
      .join("");
  }

  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const sectionPath = isCoachFocus ? "coaches" : isSetterFocus ? "setters" : "players";
  const routePath = `${cleanHost}/${sectionPath}/${athlete.slug}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#030303" />
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="#09090b" stroke="#27272a" stroke-width="2" />
  <rect x="72" y="28" width="1056" height="4" rx="2" fill="${isCoachFocus ? "#38bdf8" : "#f4f4f5"}" />

  <!-- Brand Header -->
  <text x="72" y="96" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="20" font-weight="700" letter-spacing="3.2">APEX PARKOUR WORLD</text>
  <rect x="888" y="66" width="240" height="40" rx="20" fill="#030303" stroke="${badgeBorder}" stroke-width="1.5" />
  <text x="1008" y="92" text-anchor="middle" fill="${badgeColor}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.6">${escapeXml(badgeLabel)}</text>

  <line x1="72" y1="126" x2="1128" y2="126" stroke="#27272a" stroke-width="1.5" />

  <!-- Athlete Identity -->
  <text x="72" y="216" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="${nameFontSize}" font-weight="700">${escapeXml(cleanName)}</text>
  <text x="72" y="264" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="18" font-weight="600" letter-spacing="1.2">${escapeXml(subtitle)}</text>

  <!-- Primary Progression Readout -->
  ${boxesSvg}

  <!-- Footer -->
  <line x1="72" y1="534" x2="1128" y2="534" stroke="#27272a" stroke-width="1.5" />
  <text x="72" y="572" fill="#71717a" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="16" font-weight="600">${escapeXml(routePath)}</text>
  <text x="1128" y="572" text-anchor="end" fill="#71717a" font-family="${DISPLAY_FONT_FAMILY}" font-size="15" font-weight="600" letter-spacing="1.4">PUBLIC PROGRESSION LEDGER</text>
</svg>`;
}

const MAX_SPOT_BACKDROP_CACHE = 400;
const spotBackdropCache = new Map<string, string | null>();
let loggedMissingMapboxOgToken = false;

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

export function getMapboxStaticSpotUrl(
  lat: number,
  lng: number,
  options?: { token?: string; style?: string; zoom?: number; width?: number; height?: number },
): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const token = (options?.token ?? getMapboxOgToken()).trim();
  if (!token) return null;
  const rawStyle = (
    options?.style ||
    process.env.MAPBOX_OG_STYLE ||
    "mapbox/satellite-streets-v12"
  )
    .trim()
    .replace(/^mapbox:\/\/styles\//i, "")
    .replace(/^\/+|\/+$/g, "");
  const safeStyle = /^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(rawStyle)
    ? rawStyle
    : "mapbox/satellite-streets-v12";
  const zoom = options?.zoom ?? 14;
  const width = options?.width ?? 1200;
  const height = options?.height ?? 630;
  return `https://api.mapbox.com/styles/v1/${safeStyle}/static/${lng.toFixed(5)},${lat.toFixed(5)},${zoom},0/${width}x${height}?attribution=false&logo=false&access_token=${encodeURIComponent(token)}`;
}

export async function fetchMapboxSpotBackdropDataUri(
  spot: Pick<SpotRecord, "lat" | "lng">,
  options?: { timeoutMs?: number },
): Promise<string | null> {
  if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) return null;
  const token = getMapboxOgToken();
  if (!token) {
    if (!loggedMissingMapboxOgToken) {
      loggedMissingMapboxOgToken = true;
    }
    return null;
  }

  const cacheKey = `${spot.lat.toFixed(4)},${spot.lng.toFixed(4)}`;
  if (spotBackdropCache.has(cacheKey)) {
    const cached = spotBackdropCache.get(cacheKey) ?? null;
    spotBackdropCache.delete(cacheKey);
    spotBackdropCache.set(cacheKey, cached);
    return cached;
  }

  const url = getMapboxStaticSpotUrl(spot.lat, spot.lng, { token });
  if (!url) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 4500);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      return null;
    }
    const contentType = res.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 512) return null;
    const dataUri = `data:${contentType.split(";")[0]};base64,${buf.toString("base64")}`;
    if (spotBackdropCache.size >= MAX_SPOT_BACKDROP_CACHE) {
      const oldest = spotBackdropCache.keys().next().value;
      if (oldest !== undefined) spotBackdropCache.delete(oldest);
    }
    spotBackdropCache.set(cacheKey, dataUri);
    return dataUri;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function buildSpotOgSvg(
  spot: SpotRecord,
  siteHost = "apexparkourworld.com",
  options?: { backdropDataUri?: string | null },
): string {
  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const isSpeed = spot.track === "speed";
  const accentHex = isSpeed ? "#3b82f6" : "#a855f7";
  const badgeBg = isSpeed ? "#0d1829" : "#1a1026";
  const badgeLabel = isSpeed ? "SPEED COURSE" : "SKILL CHALLENGE";
  const hasBackdrop = Boolean(options?.backdropDataUri);

  const cleanName = truncateText(stripEmojiForSvg(spot.name) || spot.name, 28);
  const nameFontSize = cleanName.length > 22 ? 52 : cleanName.length > 16 ? 60 : 68;
  const locationText = truncateText(
    [spot.city, spot.state, spot.country].filter(Boolean).join(", ").toUpperCase() || "GLOBAL SPOT MAP",
    64,
  );
  const hasLead = spot.leadNames.length > 0;
  const hasAssist = spot.assistNames.length > 0;
  const setterCardLabel = hasLead ? "LEAD SETTER" : hasAssist ? "ASSISTANT SETTER" : "SETTER";
  const setterSummary = hasLead
    ? truncateText(spot.leadNames.join(", "), 24)
    : hasAssist
      ? truncateText(spot.assistNames.join(", "), 24)
      : "Community Set";
  const setterCardSub =
    hasLead && hasAssist
      ? truncateText(`+ ${spot.assistNames.join(", ")}`, 28).toUpperCase()
      : hasLead || hasAssist
        ? "VERIFIED SETTER"
        : "VERIFIED SPOT";
  const secondaryMetric = isSpeed
    ? spot.lengthMeters
      ? { label: "COURSE LENGTH", value: `${spot.lengthMeters}m`, sub: (spot.courseType || "APEX SPEED RUN").toUpperCase() }
      : { label: "DISCIPLINE", value: "SPEED", sub: (spot.courseType || "APEX SPEED RUN").toUpperCase() }
    : {
        label: "CHALLENGE VALUE",
        value: spot.points ? `${spot.points} PTS` : "SKILL",
        sub: (spot.courseType || "APEX SKILL RUN").toUpperCase(),
      };
  const secondaryValue = truncateText(secondaryMetric.value, 14);
  const dateValue = truncateText(spot.dateSet || "VERIFIED", 12);

  const cards = [
    {
      label: setterCardLabel,
      value: setterSummary,
      sub: setterCardSub,
      fontSize: setterSummary.length > 16 ? 30 : 38,
      border: accentHex,
      bg: badgeBg,
      fillOpacity: hasBackdrop ? "0.86" : "1",
    },
    {
      label: secondaryMetric.label,
      value: secondaryValue,
      sub: truncateText(secondaryMetric.sub, 26),
      fontSize: secondaryValue.length > 10 ? 36 : secondaryValue.length > 7 ? 44 : 52,
      border: hasBackdrop ? "#3f3f46" : "#27272a",
      bg: "#09090b",
      fillOpacity: hasBackdrop ? "0.84" : "1",
    },
    {
      label: "DATE SET",
      value: dateValue,
      sub: `${spot.lat.toFixed(4)}, ${spot.lng.toFixed(4)}`,
      fontSize: dateValue.length > 10 ? 34 : 40,
      border: hasBackdrop ? "#3f3f46" : "#27272a",
      bg: "#09090b",
      fillOpacity: hasBackdrop ? "0.84" : "1",
    },
  ];

  const boxW = 336;
  const gap = 24;
  const startX = 72;
  const y = 314;

  const boxesSvg = cards
    .map((c, idx) => {
      const x = startX + idx * (boxW + gap);
      return `
        <g transform="translate(${x}, ${y})">
          <rect width="${boxW}" height="184" rx="18" fill="${c.bg}" fill-opacity="${c.fillOpacity}" stroke="${c.border}" stroke-width="2.5" />
          <text x="28" y="44" fill="#a1a1aa" font-family="${DISPLAY_FONT_FAMILY}" font-size="15" font-weight="700" letter-spacing="2.2">${escapeXml(c.label)}</text>
          <text x="28" y="118" fill="#ffffff" font-family="${idx === 0 ? DISPLAY_FONT_FAMILY : "JetBrains Mono, DejaVu Sans Mono, monospace"}" font-size="${c.fontSize}" font-weight="700">${escapeXml(c.value)}</text>
          <text x="28" y="160" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.4">${escapeXml(c.sub)}</text>
        </g>
      `;
    })
    .join("");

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
    <circle cx="998" cy="210" r="18" fill="${accentHex}" fill-opacity="0.22" />
    <circle cx="998" cy="210" r="7" fill="${accentHex}" stroke="#ffffff" stroke-width="2.5" />
  </g>
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="none" stroke="#3f3f46" stroke-width="2" />`
      : `
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="#09090b" stroke="#27272a" stroke-width="2" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#030303" />
  ${backdropSvg}
  <rect x="72" y="28" width="1056" height="4" rx="2" fill="${accentHex}" />

  <text x="72" y="96" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="20" font-weight="700" letter-spacing="3.2">APEX PARKOUR WORLD</text>
  <rect x="868" y="66" width="260" height="40" rx="20" fill="${badgeBg}" fill-opacity="${hasBackdrop ? "0.9" : "1"}" stroke="${accentHex}" stroke-width="1.5" />
  <text x="998" y="92" text-anchor="middle" fill="${accentHex}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.6">${escapeXml(badgeLabel)}</text>

  <line x1="72" y1="126" x2="1128" y2="126" stroke="${hasBackdrop ? "#3f3f46" : "#27272a"}" stroke-width="1.5" />

  <text x="72" y="216" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="${nameFontSize}" font-weight="700">${escapeXml(cleanName)}</text>
  <text x="72" y="264" fill="#d4d4d8" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="18" font-weight="600" letter-spacing="1.2">${escapeXml(locationText)}</text>

  ${boxesSvg}

  <line x1="72" y1="534" x2="1128" y2="534" stroke="${hasBackdrop ? "#3f3f46" : "#27272a"}" stroke-width="1.5" />
  <text x="72" y="572" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="600">${escapeXml(truncateText(routePath, 58))}</text>
  <text x="1128" y="572" text-anchor="end" fill="#a1a1aa" font-family="${DISPLAY_FONT_FAMILY}" font-size="14" font-weight="600" letter-spacing="1.4">${escapeXml(footerRight)}</text>
</svg>`;
}

export function buildGlobalOgSvg(
  state: ComputedAPWState | null,
  view: "home" | "players" | "setters" | "coaches" | "map" | "hof" = "home",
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
              : "APEX PARKOUR WORLD";

  const subheading =
    view === "coaches"
      ? "LVL 1, Strength, Speed, and LVL 2 Coaching Certifications on the public record."
      : view === "setters"
        ? "Verified Speed and Skill course builders across the grassroots network."
        : view === "map"
          ? "Explore every verified Speed course and Skill challenge worldwide."
          : view === "hof"
            ? "All-time Speed, Skill, Style, Setter, Coaching, and Foundations milestones worldwide."
            : "Unified belt progressions, Foundations video proofs, and coaching records.";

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
        : [
            { label: "PLAYERS", value: kpi ? kpi.totalPlayers.toLocaleString("en-US") : "—" },
            { label: "CLIPS LOGGED", value: kpi ? getGlobalTotalClips(kpi).toLocaleString("en-US") : "—" },
            { label: "COUNTRIES", value: kpi ? kpi.totalCountries.toLocaleString("en-US") : "—" },
            { label: "COACHES", value: kpi ? kpi.totalCoaches.toLocaleString("en-US") : "—" },
          ];

  const boxW = 248;
  const gap = 22;
  const startX = 72;
  const y = 328;

  const boxesSvg = metrics
    .map((m, idx) => {
      const x = startX + idx * (boxW + gap);
      return `
        <g transform="translate(${x}, ${y})">
          <rect width="${boxW}" height="168" rx="18" fill="#030303" stroke="#27272a" stroke-width="2" />
          <text x="26" y="48" fill="#71717a" font-family="${DISPLAY_FONT_FAMILY}" font-size="15" font-weight="700" letter-spacing="2.2">${escapeXml(m.label)}</text>
          <text x="26" y="128" fill="#ffffff" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="56" font-weight="700">${escapeXml(m.value)}</text>
        </g>
      `;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#030303" />
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="#09090b" stroke="#27272a" stroke-width="2" />
  <rect x="72" y="28" width="1056" height="4" rx="2" fill="${view === "coaches" ? "#38bdf8" : "#f4f4f5"}" />

  <text x="72" y="96" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="16" font-weight="700" letter-spacing="3">APEX PARKOUR WORLD</text>
  <line x1="72" y1="126" x2="1128" y2="126" stroke="#27272a" stroke-width="1.5" />

  <text x="72" y="220" fill="#ffffff" font-family="${DISPLAY_FONT_FAMILY}" font-size="64" font-weight="700">${escapeXml(heading)}</text>
  <text x="72" y="272" fill="#a1a1aa" font-family="${DISPLAY_FONT_FAMILY}" font-size="22" font-weight="500">${escapeXml(subheading)}</text>

  ${boxesSvg}

  <line x1="72" y1="534" x2="1128" y2="534" stroke="#27272a" stroke-width="1.5" />
  <text x="72" y="572" fill="#71717a" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="16" font-weight="600">100 COUNTRIES  ·  1,000 PLAYERS  ·  1,000 SPOTS  ·  10,000 CLIPS</text>
  <text x="1128" y="572" text-anchor="end" fill="#71717a" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="16" font-weight="600">${escapeXml(cleanHost)}</text>
</svg>`;
}

export function renderSvgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      fontFiles: RESOLVED_FONT_FILES,
      loadSystemFonts: RESOLVED_FONT_FILES.length === 0,
      defaultFontFamily: HAS_SPACE_GROTESK ? "Space Grotesk" : "DejaVu Sans",
      monospaceFamily: "JetBrains Mono",
      sansSerifFamily: HAS_SPACE_GROTESK ? "Space Grotesk" : "DejaVu Sans",
    },
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}
