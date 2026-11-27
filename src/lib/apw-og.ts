import fs from "fs";
import path from "path";
import { Resvg } from "@resvg/resvg-js";
import type { Athlete, ComputedAPWState } from "../types.ts";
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

const HAS_SPACE_GROTESK = RESOLVED_FONT_FILES.some((f) => /SpaceGrotesk/i.test(f));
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
  preferredType: "player" | "coach" = "player",
  siteHost = "apexparkourworld.com",
): string {
  const cleanName = truncateText(stripEmojiForSvg(athlete.name) || athlete.name, 30);
  const nameFontSize = cleanName.length > 22 ? 52 : cleanName.length > 16 ? 60 : 68;
  const isCoachFocus = preferredType === "coach" || (athlete.totalRuns === 0 && Boolean(athlete.coaching));

  const subParts: string[] = [];
  const totalClips = getAthleteTotalClips(athlete);
  if (totalClips > 0) {
    subParts.push(`${totalClips} TOTAL ${totalClips === 1 ? "CLIP" : "CLIPS"}`);
  }
  if (athlete.uniqueCountries > 0) {
    subParts.push(
      `${athlete.uniqueCountries} ${athlete.uniqueCountries === 1 ? "COUNTRY" : "COUNTRIES"}`,
    );
  }
  if (athlete.uniqueCities > 0) {
    subParts.push(`${athlete.uniqueCities} ${athlete.uniqueCities === 1 ? "CITY" : "CITIES"}`);
  }
  if (athlete.coaching) {
    subParts.push(formatCoachCredentials(athlete.coaching, { compact: true }).toUpperCase());
  }
  if (athlete.foundations?.earned) {
    subParts.push("FOUNDATIONS 26/26");
  }
  const subtitle = truncateText(subParts.join("  ·  ") || "PUBLIC PROGRESSION RECORD", 72);

  const badgeLabel = athlete.foundations?.earned
    ? "FOUNDATIONS 26/26"
    : isCoachFocus
      ? "COACH RECORD"
      : "PLAYER PASSPORT";
  const badgeColor = athlete.foundations?.earned ? "#4ade80" : "#a1a1aa";
  const badgeBorder = athlete.foundations?.earned ? "#166534" : "#27272a";

  let boxesSvg = "";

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
            <text x="26" y="44" fill="#a1a1aa" font-family="DejaVu Sans, sans-serif" font-size="16" font-weight="700" letter-spacing="2.2">${escapeXml(t.label)}</text>
            <text x="26" y="128" fill="${style.text}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="68" font-weight="700">${escapeXml(mainText)}</text>
            <text x="26" y="160" fill="${subFill}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="14" font-weight="700" letter-spacing="1.8">${escapeXml(subText)}</text>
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
            <text x="28" y="44" fill="#a1a1aa" font-family="DejaVu Sans, sans-serif" font-size="16" font-weight="700" letter-spacing="2.4">${escapeXml(t.label)}</text>
            <text x="28" y="130" fill="${style.text}" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="76" font-weight="700">${t.level}</text>
            <text x="28" y="162" fill="#a1a1aa" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="15" font-weight="700" letter-spacing="2">${escapeXml(style.label)} BELT</text>
          </g>
        `;
      })
      .join("");
  }

  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const routePath = `${cleanHost}/${isCoachFocus ? "coaches" : "players"}/${athlete.slug}`;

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

export function buildGlobalOgSvg(
  state: ComputedAPWState | null,
  view: "home" | "players" | "coaches" | "hof" = "home",
  siteHost = "apexparkourworld.com",
): string {
  const cleanHost = siteHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "apexparkourworld.com";
  const kpi = state?.kpiStats;
  const heading =
    view === "coaches"
      ? "COACHES LEADERBOARD"
      : view === "hof"
        ? "HALL OF FAME"
        : view === "players"
          ? "PLAYERS LEADERBOARD"
          : "APEX PARKOUR WORLD";

  const subheading =
    view === "coaches"
      ? "LVL 1, Strength, Speed, and LVL 2 Coaching Certifications on the public record."
      : view === "hof"
        ? "All-time Speed, Skill, Style, Coaching, and Foundations milestones worldwide."
        : "Unified belt progressions, Foundations video proofs, and coaching records.";

  const metrics = [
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
          <text x="26" y="48" fill="#71717a" font-family="DejaVu Sans, sans-serif" font-size="15" font-weight="700" letter-spacing="2.2">${escapeXml(m.label)}</text>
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
  <text x="72" y="572" fill="#71717a" font-family="JetBrains Mono, DejaVu Sans Mono, monospace" font-size="16" font-weight="600">100 COUNTRIES  ·  1,000 SPOTS  ·  10,000 PLAYERS</text>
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
