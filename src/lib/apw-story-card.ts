import {
  FOUNDATIONS_REQUIRED_CLIPS,
  formatEntityFlags,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getEarnedCoachCertCount,
  getLevelConfig,
  getNextLevelTarget,
} from "./apw-utils";
import type { Athlete, ProfileSection, SpotRecord } from "../types";
import { matchesMediaQuery } from "../hooks/useMediaQuery";

export type StoryCardOutcome = "shared" | "downloaded" | "cancelled" | "failed";

export interface SpotStoryCardStats {
  clearerCount?: number;
  firstClearName?: string;
  firstClearDate?: string;
}

interface CardPalette {
  border: string;
  bg: string;
  text: string;
  accent: string;
  label: string;
}

function getTierCardPalette(level: number): CardPalette {
  const cfg = getLevelConfig(level);
  if (level <= 0) {
    return {
      border: "#27272a",
      bg: "#0c0c0f",
      text: "#71717a",
      accent: "#52525b",
      label: "ZERO",
    };
  }
  const base = Math.floor(level / 10) * 10;
  if (base >= 100) {
    return {
      border: "#38bdf8",
      bg: "#082f49",
      text: "#ffffff",
      accent: "#38bdf8",
      label: "ETHER",
    };
  }
  switch (base) {
    case 90:
      return { border: "#71717a", bg: "#18181b", text: "#ffffff", accent: "#d4d4d8", label: cfg.label.toUpperCase() };
    case 80:
      return { border: "#52525b", bg: "#111114", text: "#ffffff", accent: "#a1a1aa", label: cfg.label.toUpperCase() };
    case 70:
      return { border: "#946648", bg: "#2e1c12", text: "#ffffff", accent: "#b07d5b", label: cfg.label.toUpperCase() };
    case 60:
      return { border: "#a855f7", bg: "#1a1026", text: "#ffffff", accent: "#c084fc", label: cfg.label.toUpperCase() };
    case 50:
      return { border: "#3b82f6", bg: "#0d1829", text: "#ffffff", accent: "#60a5fa", label: cfg.label.toUpperCase() };
    case 40:
      return { border: "#22c55e", bg: "#0a2113", text: "#ffffff", accent: "#4ade80", label: cfg.label.toUpperCase() };
    case 30:
      return { border: "#ef4444", bg: "#240e10", text: "#ffffff", accent: "#f87171", label: cfg.label.toUpperCase() };
    case 20:
      return { border: "#f97316", bg: "#331708", text: "#ffffff", accent: "#fb923c", label: cfg.label.toUpperCase() };
    case 10:
      return { border: "#facc15", bg: "#211d08", text: "#ffffff", accent: "#fde047", label: cfg.label.toUpperCase() };
    default:
      return { border: "#a1a1aa", bg: "#18181b", text: "#ffffff", accent: "#f4f4f5", label: cfg.label.toUpperCase() };
  }
}

function getCoachCardPalette(pct: number): CardPalette {
  if (pct <= 0) {
    return {
      border: "#27272a",
      bg: "#0c0c0f",
      text: "#52525b",
      accent: "#52525b",
      label: "NOT STARTED",
    };
  }
  if (pct >= 100) {
    return {
      border: "#10b981",
      bg: "#052e16",
      text: "#34d399",
      accent: "#34d399",
      label: "CERTIFIED",
    };
  }
  return {
    border: "#38bdf8",
    bg: "#082f49",
    text: "#ffffff",
    accent: "#38bdf8",
    label: "IN PROGRESS",
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillAndStrokeCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  bg: string,
  border: string,
  lineWidth = 2,
): void {
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = border;
  ctx.stroke();
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}…`;
}

async function waitForFontsReady(timeoutMs = 1500): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // ignore font readiness errors
  }
}

/**
 * Renders a crisp 1080×1920 (9:16) Story Progression Card PNG Blob on the client using
 * self-hosted Space Grotesk, Inter, and JetBrains Mono variable fonts.
 */
export async function renderAthleteStoryCardBlob(
  athlete: Athlete,
  options: { section?: ProfileSection } = {},
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  await waitForFontsReady();

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const section = options.section || getAthleteDefaultSection(athlete);
  const isCoachFocus = section === "coaches" && Boolean(athlete.coaching);
  const isSetterFocus =
    section === "setters" && Boolean(athlete.setterStats && athlete.setterStats.totalSets > 0);

  // 1. Obsidian canvas + subtle architectural hairline frame
  ctx.fillStyle = "#030303";
  ctx.fillRect(0, 0, W, H);

  // Subtle top radial glow
  const glow = ctx.createRadialGradient(W * 0.5, 160, 40, W * 0.5, 220, 720);
  glow.addColorStop(
    0,
    isCoachFocus
      ? "rgba(56, 189, 248, 0.14)"
      : isSetterFocus
        ? "rgba(244, 244, 245, 0.09)"
        : "rgba(254, 115, 44, 0.12)",
  );
  glow.addColorStop(1, "rgba(3, 3, 3, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 900);

  // Outer card shell
  const cardX = 56;
  const cardY = 88;
  const cardW = W - cardX * 2;
  const cardH = H - cardY * 2;
  fillAndStrokeCard(ctx, cardX, cardY, cardW, cardH, 40, "#09090b", "#27272a", 2);

  const padX = cardX + 64;
  const innerW = cardW - 128;

  // 2. Top Brand Header
  ctx.textBaseline = "alphabetic";
  ctx.font = '700 28px "Space Grotesk", system-ui, sans-serif';
  ctx.fillStyle = "#ffffff";
  ctx.fillText("APEX PARKOUR WORLD", padX, cardY + 86);

  ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#71717a";
  ctx.fillText("PUBLIC PROGRESSION RECORD", padX, cardY + 120);

  // Role / Foundations status tag (top-right)
  const roleLabel = isCoachFocus
    ? "COACH RECORD"
    : isSetterFocus
      ? "SETTER RECORD"
      : athlete.foundations?.earned
        ? `FOUNDATIONS ${athlete.foundations.completedCount}/${athlete.foundations.totalCount}`
        : "PLAYER PASSPORT";
  const roleTextColor = isCoachFocus
    ? "#38bdf8"
    : athlete.foundations?.earned && !isSetterFocus
      ? "#34d399"
      : "#d4d4d8";
  const roleBorderColor = isCoachFocus
    ? "#0369a1"
    : athlete.foundations?.earned && !isSetterFocus
      ? "#065f46"
      : "#27272a";
  const roleBgColor = isCoachFocus
    ? "#082f49"
    : athlete.foundations?.earned && !isSetterFocus
      ? "#052e16"
      : "#111114";

  ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
  const roleTextW = ctx.measureText(roleLabel).width;
  const roleBoxW = roleTextW + 44;
  const roleBoxX = cardX + cardW - 64 - roleBoxW;
  const roleBoxY = cardY + 58;
  fillAndStrokeCard(ctx, roleBoxX, roleBoxY, roleBoxW, 50, 14, roleBgColor, roleBorderColor, 2);
  ctx.fillStyle = roleTextColor;
  ctx.fillText(roleLabel, roleBoxX + 22, roleBoxY + 32);

  // Hairline divider
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, cardY + 158);
  ctx.lineTo(padX + innerW, cardY + 158);
  ctx.stroke();

  // 3. Athlete Identity Block
  const flagToken = formatEntityFlags(athlete.flag);
  const displayName = flagToken ? `${flagToken}  ${athlete.name}` : athlete.name;

  let nameFontSize = 68;
  ctx.font = `700 ${nameFontSize}px "Space Grotesk", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  while (nameFontSize > 42 && ctx.measureText(displayName).width > innerW) {
    nameFontSize -= 4;
    ctx.font = `700 ${nameFontSize}px "Space Grotesk", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(truncateCanvasText(ctx, displayName, innerW), padX, cardY + 254);

  const geoParts: string[] = [];
  if (athlete.hometown) geoParts.push(athlete.hometown);
  else if (athlete.homeCountry) geoParts.push(athlete.homeCountry);
  if (athlete.uniqueCountries > 0) {
    geoParts.push(
      `${athlete.uniqueCountries} ${athlete.uniqueCountries === 1 ? "country" : "countries"}`,
    );
  }
  if (athlete.uniqueCities > 0) {
    geoParts.push(`${athlete.uniqueCities} ${athlete.uniqueCities === 1 ? "city" : "cities"}`);
  }
  if ((athlete.currentMonthStreak || 0) > 0) {
    geoParts.push(`${athlete.currentMonthStreak} mo active streak`);
  }
  const subtitle = geoParts.join("  ·  ") || "Verified Level-Up Progression";
  ctx.font = '500 24px "Inter", system-ui, sans-serif';
  ctx.fillStyle = "#a1a1aa";
  ctx.fillText(truncateCanvasText(ctx, subtitle, innerW), padX, cardY + 304);

  // 4. Primary Progression Matrix
  const matrixTop = cardY + 356;

  if (isCoachFocus && athlete.coaching) {
    const tracks = [
      { label: "LVL 1 CERTIFICATION", value: athlete.coaching.l1 },
      { label: "STRENGTH CERTIFICATION", value: athlete.coaching.strength },
      { label: "SPEED CERTIFICATION", value: athlete.coaching.speed },
      { label: "LVL 2 CERTIFICATION", value: athlete.coaching.l2 },
    ];
    const rowH = 224;
    const rowGap = 24;

    tracks.forEach((track, idx) => {
      const y = matrixTop + idx * (rowH + rowGap);
      const pal = getCoachCardPalette(track.value);
      fillAndStrokeCard(ctx, padX, y, innerW, rowH, 26, pal.bg, pal.border, 2.5);

      ctx.font = '700 20px "Space Grotesk", system-ui, sans-serif';
      ctx.fillStyle = "#a1a1aa";
      ctx.fillText(track.label, padX + 36, y + 54);

      ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = pal.accent;
      const statusW = ctx.measureText(pal.label).width;
      ctx.fillText(pal.label, padX + innerW - 36 - statusW, y + 54);

      const valText = track.value <= 0 ? "—" : `${track.value}%`;
      ctx.font = '700 76px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = pal.text;
      ctx.fillText(valText, padX + 36, y + 148);

      // Progress track bar
      const barX = padX + 36;
      const barY = y + 178;
      const barW = innerW - 72;
      drawRoundedRect(ctx, barX, barY, barW, 12, 6);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();

      if (track.value > 0) {
        const fillW = Math.max(14, Math.round((Math.min(100, track.value) / 100) * barW));
        drawRoundedRect(ctx, barX, barY, fillW, 12, 6);
        ctx.fillStyle = pal.accent;
        ctx.fill();
      }
    });
  } else if (isSetterFocus && athlete.setterStats) {
    const s = athlete.setterStats;
    const tiles = [
      {
        label: "TOTAL COURSES SET",
        value: String(s.totalSets),
        sub: `${s.leadSets} LEAD · ${s.assistSets} ASSIST`,
        border: "#f4f4f5",
        bg: "#111114",
        accent: "#ffffff",
      },
      {
        label: "SPEED COURSES",
        value: String(s.speedSets),
        sub: `${s.speedLeadSets} LEAD · APEX SPEED RUN`,
        border: "#f4792f",
        bg: "#2b1206",
        accent: "#fb923c",
      },
      {
        label: "SKILL CHALLENGES",
        value: String(s.skillSets),
        sub: `${s.skillLeadSets} LEAD · APEX SKILL RUN`,
        border: "#3b82f6",
        bg: "#0d1829",
        accent: "#60a5fa",
      },
      {
        label: "GLOBAL FOOTPRINT",
        value: `${s.uniqueCities}`,
        sub: `${s.uniqueCities === 1 ? "CITY" : "CITIES"} · ${s.uniqueCountries} ${s.uniqueCountries === 1 ? "COUNTRY" : "COUNTRIES"}`,
        border: "#27272a",
        bg: "#0c0c0f",
        accent: "#a1a1aa",
      },
    ];
    const rowH = 224;
    const rowGap = 24;

    tiles.forEach((tile, idx) => {
      const y = matrixTop + idx * (rowH + rowGap);
      fillAndStrokeCard(ctx, padX, y, innerW, rowH, 26, tile.bg, tile.border, 2.5);

      ctx.font = '700 20px "Space Grotesk", system-ui, sans-serif';
      ctx.fillStyle = "#a1a1aa";
      ctx.fillText(tile.label, padX + 36, y + 54);

      ctx.font = '700 80px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tile.value, padX + 36, y + 150);

      ctx.font = '600 19px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = tile.accent;
      ctx.fillText(tile.sub, padX + 36, y + 190);
    });
  } else {
    const disciplines = [
      { label: "SPEED", dot: "#f4792f", level: athlete.speedLevel, runs: athlete.speedRuns },
      { label: "SKILL", dot: "#3b82f6", level: athlete.skillLevel, runs: athlete.skillRuns },
      { label: "FREE", dot: "#a855f7", level: athlete.freeLevel, runs: athlete.freeRuns },
    ];
    const rowH = 224;
    const rowGap = 24;

    disciplines.forEach((disc, idx) => {
      const y = matrixTop + idx * (rowH + rowGap);
      const pal = getTierCardPalette(disc.level);
      const nextTarget = getNextLevelTarget(disc.level);
      fillAndStrokeCard(ctx, padX, y, innerW, rowH, 26, pal.bg, pal.border, 2.5);

      // Discipline dot + label
      ctx.beginPath();
      ctx.arc(padX + 46, y + 46, 8, 0, Math.PI * 2);
      ctx.fillStyle = disc.dot;
      ctx.fill();

      ctx.font = '700 22px "Space Grotesk", system-ui, sans-serif';
      ctx.fillStyle = "#d4d4d8";
      ctx.fillText(disc.label, padX + 66, y + 54);

      // Tier name right-aligned
      const tierBadge = `${pal.label} TIER`;
      ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = pal.accent;
      const tierW = ctx.measureText(tierBadge).width;
      ctx.fillText(tierBadge, padX + innerW - 36 - tierW, y + 54);

      // Main LVL value
      ctx.font = '700 78px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = pal.text;
      ctx.fillText(`LVL ${disc.level}`, padX + 36, y + 148);

      // Next tier caption right-aligned
      const nextCaption = nextTarget.isMax
        ? "100+ ETHER"
        : `${nextTarget.remaining} TO ${nextTarget.nextTier.label.toUpperCase()}`;
      ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = "#a1a1aa";
      const nextW = ctx.measureText(nextCaption).width;
      ctx.fillText(nextCaption, padX + innerW - 36 - nextW, y + 146);

      // Tier progress bar
      const barX = padX + 36;
      const barY = y + 178;
      const barW = innerW - 72;
      drawRoundedRect(ctx, barX, barY, barW, 12, 6);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();

      if (disc.level > 0) {
        const tierPct =
          disc.level >= 100
            ? 1
            : disc.level < 10
              ? disc.level / 10
              : ((disc.level % 10) + 1) / 10;
        const fillW = Math.max(16, Math.round(tierPct * barW));
        drawRoundedRect(ctx, barX, barY, fillW, 12, 6);
        ctx.fillStyle = pal.accent;
        ctx.fill();
      }
    });

    // 4th card: Foundations or Career Summary
    const fourthY = matrixTop + 3 * (rowH + rowGap);
    if (athlete.foundations && (athlete.foundations.completedCount > 0 || athlete.foundations.earned)) {
      const fnd = athlete.foundations;
      const totalReq = fnd.totalCount || FOUNDATIONS_REQUIRED_CLIPS;
      const earned = fnd.earned;
      fillAndStrokeCard(
        ctx,
        padX,
        fourthY,
        innerW,
        rowH,
        26,
        earned ? "#052e16" : "#0c0c0f",
        earned ? "#10b981" : "#27272a",
        2.5,
      );

      ctx.font = '700 22px "Space Grotesk", system-ui, sans-serif';
      ctx.fillStyle = "#d4d4d8";
      ctx.fillText("FOUNDATIONS CURRICULUM", padX + 36, fourthY + 54);

      const statusTxt = earned ? "EARNED" : "IN PROGRESS";
      ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = earned ? "#34d399" : "#a1a1aa";
      const stW = ctx.measureText(statusTxt).width;
      ctx.fillText(statusTxt, padX + innerW - 36 - stW, fourthY + 54);

      ctx.font = '700 74px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = earned ? "#34d399" : "#ffffff";
      ctx.fillText(`${fnd.completedCount}/${totalReq}`, padX + 36, fourthY + 148);

      const barX = padX + 36;
      const barY = fourthY + 178;
      const barW = innerW - 72;
      drawRoundedRect(ctx, barX, barY, barW, 12, 6);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();
      const fndFill = Math.max(
        16,
        Math.round((Math.min(totalReq, fnd.completedCount) / Math.max(1, totalReq)) * barW),
      );
      drawRoundedRect(ctx, barX, barY, fndFill, 12, 6);
      ctx.fillStyle = earned ? "#34d399" : "#10b981";
      ctx.fill();
    } else {
      const totalClips = getAthleteTotalClips(athlete);
      fillAndStrokeCard(ctx, padX, fourthY, innerW, rowH, 26, "#111114", "#27272a", 2);

      ctx.font = '700 22px "Space Grotesk", system-ui, sans-serif';
      ctx.fillStyle = "#a1a1aa";
      ctx.fillText("COMBINED CAREER VOLUME", padX + 36, fourthY + 54);

      ctx.font = '700 76px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${totalClips}`, padX + 36, fourthY + 148);

      const detail = `${athlete.totalRuns} DISCIPLINE RUNS${athlete.setterStats?.totalSets ? ` · ${athlete.setterStats.totalSets} SETS` : ""}`;
      ctx.font = '600 19px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = "#a1a1aa";
      ctx.fillText(detail, padX + 36, fourthY + 190);
    }
  }

  // 5. Bottom Career Telemetry Strip
  const stripY = cardY + cardH - 252;
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, stripY);
  ctx.lineTo(padX + innerW, stripY);
  ctx.stroke();

  const totalClips = getAthleteTotalClips(athlete);
  const stats = [
    { label: "VERIFIED CLIPS", value: String(totalClips) },
    { label: "COUNTRIES", value: String(athlete.uniqueCountries || 0) },
    { label: "CITIES", value: String(athlete.uniqueCities || 0) },
    {
      label: "BEST STREAK",
      value: (athlete.bestMonthStreak || 0) > 0 ? `${athlete.bestMonthStreak} MO` : "—",
    },
  ];
  const colW = innerW / stats.length;
  stats.forEach((st, idx) => {
    const sx = padX + idx * colW;
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#71717a";
    ctx.fillText(st.label, sx, stripY + 46);

    ctx.font = '700 38px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#f4f4f5";
    ctx.fillText(st.value, sx, stripY + 100);
  });

  // 6. Canonical Public Record Footer
  const footerY = cardY + cardH - 56;
  const canonicalUrl = `apexparkourworld.com/${section}/${athlete.slug}`;
  ctx.font = '600 21px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#e4e4e7";
  ctx.fillText(truncateCanvasText(ctx, canonicalUrl, innerW), padX, footerY);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export function isEmbeddedSocialWebView(ua?: string): boolean {
  const agent =
    typeof ua === "string"
      ? ua
      : typeof navigator !== "undefined"
        ? navigator.userAgent || ""
        : "";
  if (!agent) return false;
  return /Instagram|FBAN|FBAV|FB_IAB|TikTok|BytedanceWebview|Line\/|Snapchat|MicroMessenger|; wv\)/i.test(
    agent,
  );
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to encode Story Card data URL"));
    };
    reader.onerror = () => reject(reader.error || new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}

async function tryNativeSharePngFile(
  blob: Blob,
  filename: string,
  title: string,
): Promise<"shared" | "cancelled" | "unsupported"> {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof File !== "function"
  ) {
    return "unsupported";
  }
  const file = new File([blob], filename, {
    type: "image/png",
    lastModified: Date.now(),
  });
  const canShareFiles =
    typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  if (!canShareFiles) return "unsupported";

  try {
    await navigator.share({
      title,
      files: [file],
    });
    return "shared";
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return "cancelled";
    }
    // Android Intent targets occasionally reject mixed { title, files } payloads; retry files-only
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (retryErr) {
      if (retryErr instanceof DOMException && retryErr.name === "AbortError") {
        return "cancelled";
      }
      return "unsupported";
    }
  }
}

/**
 * Returns true if the current browser supports sharing a PNG File via the native Web Share API.
 */
export function canNativeShareStoryCard(): boolean {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function" ||
    typeof File !== "function"
  ) {
    return false;
  }
  try {
    const probe = new File([new Uint8Array([137, 80, 78, 71])], "apw-story.png", {
      type: "image/png",
      lastModified: Date.now(),
    });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Exports an already-rendered 9:16 Story Progression Card PNG Blob via either native Web Share
 * ("share" mode) or direct PNG download ("download" mode).
 */
export async function exportStoryCardBlob(
  blob: Blob,
  athlete: Athlete,
  section: ProfileSection,
  mode: "share" | "download",
): Promise<StoryCardOutcome> {
  const filename = `apw-${athlete.slug}-${section}.png`;

  if (mode === "share") {
    const shareOutcome = await tryNativeSharePngFile(
      blob,
      filename,
      `${athlete.name} — APEX PARKOUR WORLD`,
    );
    if (shareOutcome === "shared" || shareOutcome === "cancelled") {
      return shareOutcome;
    }
  }

  try {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/**
 * Generates an athlete's 9:16 Story Progression Card PNG and shares it via native Web Share
 * on mobile/coarse-pointer devices or downloads the PNG directly on desktop.
 */
export async function shareOrDownloadStoryCard(
  athlete: Athlete,
  options: { section?: ProfileSection } = {},
): Promise<StoryCardOutcome> {
  const section = options.section || getAthleteDefaultSection(athlete);
  const blob = await renderAthleteStoryCardBlob(athlete, { section });
  if (!blob) return "failed";

  const isCoarsePointer = matchesMediaQuery("(pointer: coarse)");

  return exportStoryCardBlob(blob, athlete, section, isCoarsePointer ? "share" : "download");
}

function countSharedIds(idsA?: number[], idsB?: number[]): number {
  if (!idsA || !idsB || idsA.length === 0 || idsB.length === 0) return 0;
  const setA = new Set<number>(idsA);
  let shared = 0;
  for (let i = 0; i < idsB.length; i++) {
    if (setA.has(idsB[i])) shared += 1;
  }
  return shared;
}

/**
 * Renders a 1080×1920 (9:16) Head-to-Head VS Story Card PNG Blob comparing two athletes
 * across Player, Setter, or Coach records.
 */
export async function renderCompareStoryCardBlob(
  athleteA: Athlete,
  athleteB: Athlete,
  options: { section?: ProfileSection } = {},
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  await waitForFontsReady();

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const section = options.section || getAthleteDefaultSection(athleteA);
  const isCoachFocus =
    section === "coaches" && Boolean(athleteA.coaching || athleteB.coaching);
  const isSetterFocus =
    section === "setters" &&
    Boolean(
      (athleteA.setterStats && athleteA.setterStats.totalSets > 0) ||
        (athleteB.setterStats && athleteB.setterStats.totalSets > 0),
    );

  // 1. Obsidian canvas + subtle architectural radial glow
  ctx.fillStyle = "#030303";
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, 180, 40, W * 0.5, 240, 760);
  glow.addColorStop(
    0,
    isCoachFocus
      ? "rgba(56, 189, 248, 0.14)"
      : isSetterFocus
        ? "rgba(244, 244, 245, 0.10)"
        : "rgba(254, 115, 44, 0.13)",
  );
  glow.addColorStop(1, "rgba(3, 3, 3, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 940);

  const cardX = 56;
  const cardY = 88;
  const cardW = W - cardX * 2;
  const cardH = H - cardY * 2;
  fillAndStrokeCard(ctx, cardX, cardY, cardW, cardH, 40, "#09090b", "#27272a", 2);

  const padX = cardX + 64;
  const innerW = cardW - 128;

  // 2. Top Brand Header
  ctx.textBaseline = "alphabetic";
  ctx.font = '700 28px "Space Grotesk", system-ui, sans-serif';
  ctx.fillStyle = "#ffffff";
  ctx.fillText("APEX PARKOUR WORLD", padX, cardY + 86);

  ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#71717a";
  ctx.fillText("HEAD-TO-HEAD PUBLIC RECORD", padX, cardY + 120);

  const roleLabel = isCoachFocus
    ? "COACH MATCHUP"
    : isSetterFocus
      ? "SETTER MATCHUP"
      : "PLAYER MATCHUP";
  const roleTextColor = isCoachFocus ? "#38bdf8" : "#e4e4e7";
  const roleBorderColor = isCoachFocus ? "#0369a1" : "#27272a";
  const roleBgColor = isCoachFocus ? "#082f49" : "#111114";

  ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
  const roleTextW = ctx.measureText(roleLabel).width;
  const roleBoxW = roleTextW + 44;
  const roleBoxX = cardX + cardW - 64 - roleBoxW;
  const roleBoxY = cardY + 58;
  fillAndStrokeCard(ctx, roleBoxX, roleBoxY, roleBoxW, 50, 14, roleBgColor, roleBorderColor, 2);
  ctx.fillStyle = roleTextColor;
  ctx.fillText(roleLabel, roleBoxX + 22, roleBoxY + 32);

  // Hairline divider
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, cardY + 158);
  ctx.lineTo(padX + innerW, cardY + 158);
  ctx.stroke();

  // 3. Dual Contender Banner
  const bannerY = cardY + 188;
  const bannerH = 196;
  fillAndStrokeCard(ctx, padX, bannerY, innerW, bannerH, 26, "#111114", "#27272a", 2);

  // Center VS Pill
  const vsW = 78;
  const vsH = 44;
  const vsX = padX + (innerW - vsW) / 2;
  const vsY = bannerY + (bannerH - vsH) / 2;
  fillAndStrokeCard(ctx, vsX, vsY, vsW, vsH, 14, "#18181b", "#3f3f46", 2);
  ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#a1a1aa";
  const vsTextW = ctx.measureText("VS").width;
  ctx.fillText("VS", vsX + (vsW - vsTextW) / 2, vsY + 29);

  const sideMaxW = (innerW - vsW) / 2 - 48;
  const flagA = formatEntityFlags(athleteA.flag);
  const flagB = formatEntityFlags(athleteB.flag);

  // Left Athlete (A)
  ctx.font = '600 18px "JetBrains Mono", "Apple Color Emoji", "Noto Color Emoji", monospace';
  ctx.fillStyle = "#a1a1aa";
  const metaA = [flagA, athleteA.homeCountry || athleteA.countries[0] || "APW"]
    .filter(Boolean)
    .join("  ");
  ctx.fillText(truncateCanvasText(ctx, metaA, sideMaxW), padX + 32, bannerY + 60);

  ctx.font = '700 38px "Space Grotesk", system-ui, sans-serif';
  ctx.fillStyle = "#ffffff";
  ctx.fillText(truncateCanvasText(ctx, athleteA.name, sideMaxW), padX + 32, bannerY + 114);

  const subA = `${getAthleteTotalClips(athleteA)} CLIPS · ${athleteA.uniqueCountries} ${athleteA.uniqueCountries === 1 ? "COUNTRY" : "COUNTRIES"}`;
  ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#71717a";
  ctx.fillText(truncateCanvasText(ctx, subA, sideMaxW), padX + 32, bannerY + 154);

  // Right Athlete (B) — right-aligned
  ctx.font = '600 18px "JetBrains Mono", "Apple Color Emoji", "Noto Color Emoji", monospace';
  ctx.fillStyle = "#a1a1aa";
  const metaB = [athleteB.homeCountry || athleteB.countries[0] || "APW", flagB]
    .filter(Boolean)
    .join("  ");
  const metaBTrunc = truncateCanvasText(ctx, metaB, sideMaxW);
  ctx.fillText(metaBTrunc, padX + innerW - 32 - ctx.measureText(metaBTrunc).width, bannerY + 60);

  ctx.font = '700 38px "Space Grotesk", system-ui, sans-serif';
  ctx.fillStyle = "#ffffff";
  const nameBTrunc = truncateCanvasText(ctx, athleteB.name, sideMaxW);
  ctx.fillText(nameBTrunc, padX + innerW - 32 - ctx.measureText(nameBTrunc).width, bannerY + 114);

  const subB = `${getAthleteTotalClips(athleteB)} CLIPS · ${athleteB.uniqueCountries} ${athleteB.uniqueCountries === 1 ? "COUNTRY" : "COUNTRIES"}`;
  ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#71717a";
  const subBTrunc = truncateCanvasText(ctx, subB, sideMaxW);
  ctx.fillText(subBTrunc, padX + innerW - 32 - ctx.measureText(subBTrunc).width, bannerY + 154);

  // 4. 5-Row Head-to-Head Comparison Matrix
  interface VsMetricRow {
    label: string;
    aVal: number;
    bVal: number;
    prefix?: string;
    suffix?: string;
    scaleMax?: number;
    accentColor: string;
  }

  const metricRows: VsMetricRow[] = isCoachFocus
    ? [
        {
          label: "CERTIFICATIONS EARNED",
          aVal: getEarnedCoachCertCount(athleteA.coaching),
          bVal: getEarnedCoachCertCount(athleteB.coaching),
          scaleMax: 4,
          accentColor: "#38bdf8",
        },
        {
          label: "LVL 1 CERTIFICATION",
          aVal: athleteA.coaching?.l1 || 0,
          bVal: athleteB.coaching?.l1 || 0,
          suffix: "%",
          scaleMax: 100,
          accentColor: "#34d399",
        },
        {
          label: "STRENGTH CERTIFICATION",
          aVal: athleteA.coaching?.strength || 0,
          bVal: athleteB.coaching?.strength || 0,
          suffix: "%",
          scaleMax: 100,
          accentColor: "#34d399",
        },
        {
          label: "SPEED CERTIFICATION",
          aVal: athleteA.coaching?.speed || 0,
          bVal: athleteB.coaching?.speed || 0,
          suffix: "%",
          scaleMax: 100,
          accentColor: "#f4792f",
        },
        {
          label: "LVL 2 CERTIFICATION",
          aVal: athleteA.coaching?.l2 || 0,
          bVal: athleteB.coaching?.l2 || 0,
          suffix: "%",
          scaleMax: 100,
          accentColor: "#38bdf8",
        },
      ]
    : isSetterFocus
      ? [
          {
            label: "TOTAL COURSES SET",
            aVal: athleteA.setterStats?.totalSets || 0,
            bVal: athleteB.setterStats?.totalSets || 0,
            accentColor: "#ffffff",
          },
          {
            label: "LEAD COURSES SET",
            aVal: athleteA.setterStats?.leadSets || 0,
            bVal: athleteB.setterStats?.leadSets || 0,
            accentColor: "#e4e4e7",
          },
          {
            label: "SPEED COURSES SET",
            aVal: athleteA.setterStats?.speedSets || 0,
            bVal: athleteB.setterStats?.speedSets || 0,
            accentColor: "#f4792f",
          },
          {
            label: "SKILL CHALLENGES SET",
            aVal: athleteA.setterStats?.skillSets || 0,
            bVal: athleteB.setterStats?.skillSets || 0,
            accentColor: "#3b82f6",
          },
          {
            label: "CITIES DESIGNED",
            aVal: athleteA.setterStats?.uniqueCities || 0,
            bVal: athleteB.setterStats?.uniqueCities || 0,
            accentColor: "#38bdf8",
          },
        ]
      : [
          {
            label: "SPEED LEVEL",
            aVal: athleteA.speedLevel,
            bVal: athleteB.speedLevel,
            prefix: "LVL ",
            accentColor: "#f4792f",
          },
          {
            label: "SKILL LEVEL",
            aVal: athleteA.skillLevel,
            bVal: athleteB.skillLevel,
            prefix: "LVL ",
            accentColor: "#3b82f6",
          },
          {
            label: "FREE LEVEL",
            aVal: athleteA.freeLevel,
            bVal: athleteB.freeLevel,
            prefix: "LVL ",
            accentColor: "#a855f7",
          },
          {
            label: "VERIFIED CLIPS",
            aVal: getAthleteTotalClips(athleteA),
            bVal: getAthleteTotalClips(athleteB),
            accentColor: "#ffffff",
          },
          {
            label: "COUNTRIES EXPLORED",
            aVal: athleteA.uniqueCountries,
            bVal: athleteB.uniqueCountries,
            accentColor: "#34d399",
          },
        ];

  const rowsTop = bannerY + bannerH + 30;
  const rowH = 180;
  const rowGap = 20;

  metricRows.forEach((row, idx) => {
    const y = rowsTop + idx * (rowH + rowGap);
    const aWins = row.aVal > row.bVal;
    const bWins = row.bVal > row.aVal;
    const delta = row.aVal - row.bVal;
    const maxScale = row.scaleMax
      ? Math.max(row.scaleMax, row.aVal, row.bVal)
      : Math.max(1, row.aVal, row.bVal);

    fillAndStrokeCard(ctx, padX, y, innerW, rowH, 24, "#0c0c0f", "#27272a", 2);

    // Center Metric Label + Delta Tag
    const deltaTxt = delta > 0 ? `+${delta}` : delta === 0 ? "EVEN" : `${delta}`;
    const centerLabel = `${row.label}  ·  ${deltaTxt}`;
    ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#a1a1aa";
    const clW = ctx.measureText(centerLabel).width;
    ctx.fillText(centerLabel, padX + (innerW - clW) / 2, y + 46);

    // Left Value (A)
    const aText = `${row.prefix || ""}${row.aVal}${row.suffix || ""}`;
    ctx.font = '700 50px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = aWins ? row.accentColor : row.aVal === row.bVal ? "#e4e4e7" : "#71717a";
    ctx.fillText(aText, padX + 34, y + 114);

    // Right Value (B)
    const bText = `${row.prefix || ""}${row.bVal}${row.suffix || ""}`;
    ctx.fillStyle = bWins ? row.accentColor : row.aVal === row.bVal ? "#e4e4e7" : "#71717a";
    const bTextW = ctx.measureText(bText).width;
    ctx.fillText(bText, padX + innerW - 34 - bTextW, y + 114);

    // Dual opposing bars
    const barGap = 18;
    const halfBarW = (innerW - 68 - barGap) / 2;
    const barY = y + 142;

    // Left track (fills right-to-left from center)
    const leftTrackX = padX + 34;
    drawRoundedRect(ctx, leftTrackX, barY, halfBarW, 12, 6);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
    if (row.aVal > 0) {
      const fillW = Math.max(14, Math.round((row.aVal / maxScale) * halfBarW));
      drawRoundedRect(ctx, leftTrackX + halfBarW - fillW, barY, fillW, 12, 6);
      ctx.fillStyle = aWins ? row.accentColor : "#71717a";
      ctx.fill();
    }

    // Right track (fills left-to-right from center)
    const rightTrackX = leftTrackX + halfBarW + barGap;
    drawRoundedRect(ctx, rightTrackX, barY, halfBarW, 12, 6);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
    if (row.bVal > 0) {
      const fillW = Math.max(14, Math.round((row.bVal / maxScale) * halfBarW));
      drawRoundedRect(ctx, rightTrackX, barY, fillW, 12, 6);
      ctx.fillStyle = bWins ? row.accentColor : "#71717a";
      ctx.fill();
    }
  });

  // 5. Bottom Overlap & Matchup Strip
  const stripY = cardY + cardH - 230;
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, stripY);
  ctx.lineTo(padX + innerW, stripY);
  ctx.stroke();

  const sharedCourses = isSetterFocus
    ? countSharedIds(athleteA.setterCourseIds, athleteB.setterCourseIds)
    : countSharedIds(athleteA.courseIds, athleteB.courseIds);
  const combinedClips = getAthleteTotalClips(athleteA) + getAthleteTotalClips(athleteB);
  const combinedSets =
    (athleteA.setterStats?.totalSets || 0) + (athleteB.setterStats?.totalSets || 0);
  const rowsWonA = metricRows.filter((r) => r.aVal > r.bVal).length;
  const rowsWonB = metricRows.filter((r) => r.bVal > r.aVal).length;

  const stripStats = [
    { label: "CATEGORY EDGE", value: `${rowsWonA} – ${rowsWonB}` },
    {
      label: isSetterFocus ? "SHARED SETS" : "SHARED COURSES",
      value: String(sharedCourses),
    },
    { label: "COMBINED CLIPS", value: String(combinedClips) },
    { label: "COMBINED SETS", value: String(combinedSets) },
  ];
  const colW = innerW / stripStats.length;
  stripStats.forEach((st, idx) => {
    const sx = padX + idx * colW;
    ctx.font = '600 15px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#71717a";
    ctx.fillText(st.label, sx, stripY + 46);

    ctx.font = '700 36px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#f4f4f5";
    ctx.fillText(st.value, sx, stripY + 98);
  });

  // 6. Canonical Matchup URL Footer
  const footerY = cardY + cardH - 52;
  const canonicalUrl = `apexparkourworld.com/${section}/${athleteA.slug}?compare=${athleteB.slug}`;
  ctx.font = '600 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#e4e4e7";
  ctx.fillText(truncateCanvasText(ctx, canonicalUrl, innerW), padX, footerY);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

/**
 * Exports a rendered 9:16 Head-to-Head VS Story Card PNG Blob via native Web Share or download.
 */
export async function exportCompareStoryCardBlob(
  blob: Blob,
  athleteA: Athlete,
  athleteB: Athlete,
  mode: "share" | "download",
): Promise<StoryCardOutcome> {
  const filename = `apw-${athleteA.slug}-vs-${athleteB.slug}.png`;

  if (mode === "share") {
    const shareOutcome = await tryNativeSharePngFile(
      blob,
      filename,
      `${athleteA.name} vs ${athleteB.name} — APEX PARKOUR WORLD`,
    );
    if (shareOutcome === "shared" || shareOutcome === "cancelled") {
      return shareOutcome;
    }
  }

  try {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/**
 * Renders a 1080×1920 (9:16) Spot Story Card PNG Blob for any Speed Course or Skill Challenge
 * on the global APEX PARKOUR WORLD map.
 */
export async function renderSpotStoryCardBlob(
  spot: SpotRecord,
  options: SpotStoryCardStats = {},
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  await waitForFontsReady();

  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const isSpeed = spot.track === "speed";
  const accentHex = isSpeed ? "#f4792f" : "#3b82f6";
  const accentLightHex = isSpeed ? "#fb923c" : "#60a5fa";
  const accentBgHex = isSpeed ? "#2b1206" : "#0d1829";
  const clearerCount =
    typeof options.clearerCount === "number"
      ? options.clearerCount
      : typeof spot.clearerCount === "number"
        ? spot.clearerCount
        : Array.isArray(spot.clearers)
          ? spot.clearers.length
          : 0;
  const firstClearName =
    options.firstClearName?.trim() || spot.firstClear?.athleteName?.trim() || "";
  const firstClearDate =
    options.firstClearDate?.trim() ||
    (spot.firstClear?.date && spot.firstClear.date !== "?" ? spot.firstClear.date : "");

  // 1. Obsidian canvas + discipline radial glow
  ctx.fillStyle = "#030303";
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, 160, 40, W * 0.5, 220, 740);
  glow.addColorStop(0, isSpeed ? "rgba(244, 121, 47, 0.16)" : "rgba(59, 130, 246, 0.16)");
  glow.addColorStop(1, "rgba(3, 3, 3, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 920);

  const cardX = 56;
  const cardY = 88;
  const cardW = W - cardX * 2;
  const cardH = H - cardY * 2;
  fillAndStrokeCard(ctx, cardX, cardY, cardW, cardH, 40, "#09090b", "#27272a", 2);

  const padX = cardX + 64;
  const innerW = cardW - 128;

  // 2. Top Brand Header + Discipline Tag
  ctx.textBaseline = "alphabetic";
  ctx.font = '700 28px "Space Grotesk", system-ui, sans-serif';
  ctx.fillStyle = "#ffffff";
  ctx.fillText("APEX PARKOUR WORLD", padX, cardY + 86);

  ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#71717a";
  ctx.fillText("GLOBAL SPOT RECORD", padX, cardY + 120);

  const trackBadge = isSpeed ? "SPEED COURSE" : "SKILL CHALLENGE";
  ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
  const badgeTextW = ctx.measureText(trackBadge).width;
  const badgeW = badgeTextW + 44;
  const badgeX = cardX + cardW - 64 - badgeW;
  const badgeY = cardY + 58;
  fillAndStrokeCard(ctx, badgeX, badgeY, badgeW, 50, 14, accentBgHex, accentHex, 2);
  ctx.fillStyle = accentLightHex;
  ctx.fillText(trackBadge, badgeX + 22, badgeY + 32);

  // Hairline divider
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, cardY + 158);
  ctx.lineTo(padX + innerW, cardY + 158);
  ctx.stroke();

  // 3. Spot Identity Block
  const flagToken = formatEntityFlags(spot.flag);
  const displayName = flagToken ? `${flagToken}  ${spot.name}` : spot.name;

  let nameFontSize = 66;
  ctx.font = `700 ${nameFontSize}px "Space Grotesk", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  while (nameFontSize > 38 && ctx.measureText(displayName).width > innerW) {
    nameFontSize -= 4;
    ctx.font = `700 ${nameFontSize}px "Space Grotesk", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(truncateCanvasText(ctx, displayName, innerW), padX, cardY + 252);

  const locText =
    [spot.city, spot.state, spot.country].filter(Boolean).join(", ") || "Global Parkour Map";
  const subtitleParts = [locText];
  if (spot.dateSet) subtitleParts.push(`Set ${spot.dateSet}`);
  const subtitle = subtitleParts.join("  ·  ");
  ctx.font = '500 24px "Inter", system-ui, sans-serif';
  ctx.fillStyle = "#a1a1aa";
  ctx.fillText(truncateCanvasText(ctx, subtitle, innerW), padX, cardY + 304);

  // 4. 4-Card Spot Telemetry Matrix
  const matrixTop = cardY + 356;
  const rowH = 224;
  const rowGap = 24;

  const specPrimary = spot.lengthMeters
    ? `${Math.round(spot.lengthMeters)}M LINE`
    : spot.courseType
      ? spot.courseType.toUpperCase()
      : "OUTDOOR LINE";
  const specSub = `GPS ${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`;

  const clearerSub = firstClearName
    ? `FIRST CLEAR: ${firstClearName.toUpperCase()}${firstClearDate ? ` · ${firstClearDate}` : ""}`
    : clearerCount > 0
      ? "VERIFIED COMMUNITY VIDEO PROOF"
      : "OPEN FOR FIRST VERIFIED CLEAR";

  const leadLabel =
    spot.leadNames.length > 0 ? spot.leadNames.join(", ") : "Community Set";
  const setterSub =
    spot.assistNames.length > 0
      ? `ASSIST: ${spot.assistNames.join(", ").toUpperCase()}`
      : "VERIFIED LEAD SETTER";

  const tiles = [
    {
      label: isSpeed ? "SPEED COURSE SPECS" : "SKILL CHALLENGE SPECS",
      value: specPrimary,
      sub: specSub,
      bg: accentBgHex,
      border: accentHex,
      accent: accentLightHex,
      isTextValue: true,
    },
    {
      label: "VERIFIED CLEARS",
      value: String(clearerCount),
      sub: clearerSub,
      bg: "#111114",
      border: clearerCount > 0 ? "#f4f4f5" : "#27272a",
      accent: clearerCount > 0 ? "#e4e4e7" : "#a1a1aa",
      isTextValue: false,
    },
    {
      label: "COURSE SETTERS",
      value: leadLabel,
      sub: setterSub,
      bg: "#0c0c0f",
      border: "#27272a",
      accent: "#a1a1aa",
      isTextValue: true,
    },
    {
      label: isSpeed ? "APEX SPEED RUN" : "APEX SKILL RUN",
      value: isSpeed ? "+1 SPEED LVL" : "+1 SKILL LVL",
      sub: isSpeed
        ? "VERIFIED CLEAR LEVELS UP SPEED ON APW"
        : "VERIFIED CLEAR LEVELS UP SKILL ON APW",
      bg: "#0c0c0f",
      border: "#27272a",
      accent: accentLightHex,
      isTextValue: true,
    },
  ];

  tiles.forEach((tile, idx) => {
    const y = matrixTop + idx * (rowH + rowGap);
    fillAndStrokeCard(ctx, padX, y, innerW, rowH, 26, tile.bg, tile.border, 2.5);

    ctx.font = '700 20px "Space Grotesk", system-ui, sans-serif';
    ctx.fillStyle = "#a1a1aa";
    ctx.fillText(tile.label, padX + 36, y + 54);

    if (tile.isTextValue) {
      let valSize = 58;
      ctx.font = `700 ${valSize}px "Space Grotesk", system-ui, sans-serif`;
      while (valSize > 34 && ctx.measureText(tile.value).width > innerW - 72) {
        valSize -= 4;
        ctx.font = `700 ${valSize}px "Space Grotesk", system-ui, sans-serif`;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillText(truncateCanvasText(ctx, tile.value, innerW - 72), padX + 36, y + 140);
    } else {
      ctx.font = '700 80px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tile.value, padX + 36, y + 150);
    }

    ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = tile.accent;
    ctx.fillText(truncateCanvasText(ctx, tile.sub, innerW - 72), padX + 36, y + 190);
  });

  // 5. Bottom Spot Telemetry Strip
  const stripY = cardY + cardH - 252;
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, stripY);
  ctx.lineTo(padX + innerW, stripY);
  ctx.stroke();

  const setterCount = Math.max(1, spot.leadSlugs.length + spot.assistSlugs.length);
  const stats = [
    { label: "FORMAT", value: isSpeed ? "SPEED" : "SKILL" },
    { label: "CLEARS", value: String(clearerCount) },
    { label: "SETTERS", value: String(setterCount) },
    { label: "CITY", value: (spot.city || spot.country || "MAP").toUpperCase() },
  ];
  const colW = innerW / stats.length;
  stats.forEach((st, idx) => {
    const sx = padX + idx * colW;
    ctx.font = '600 16px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#71717a";
    ctx.fillText(st.label, sx, stripY + 46);

    ctx.font = '700 34px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "#f4f4f5";
    ctx.fillText(truncateCanvasText(ctx, st.value, colW - 18), sx, stripY + 98);
  });

  // 6. Canonical Spot Record Footer
  const footerY = cardY + cardH - 56;
  const canonicalUrl = `apexparkourworld.com/map/${spot.slug}`;
  ctx.font = '600 21px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = "#e4e4e7";
  ctx.fillText(truncateCanvasText(ctx, canonicalUrl, innerW), padX, footerY);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

/**
 * Exports a rendered 9:16 Spot Story Card PNG Blob via native Web Share or direct download.
 */
export async function exportSpotStoryCardBlob(
  blob: Blob,
  spot: SpotRecord,
  mode: "share" | "download",
): Promise<StoryCardOutcome> {
  const filename = `apw-spot-${spot.slug}.png`;

  if (mode === "share") {
    const shareOutcome = await tryNativeSharePngFile(
      blob,
      filename,
      `${spot.name} — APEX PARKOUR WORLD`,
    );
    if (shareOutcome === "shared" || shareOutcome === "cancelled") {
      return shareOutcome;
    }
  }

  try {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}
