import {
  FOUNDATIONS_REQUIRED_CLIPS,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getLevelConfig,
  getNextLevelTarget,
} from "./apw-utils";
import type { Athlete, ProfileSection } from "../types";

export type StoryCardOutcome = "shared" | "downloaded" | "cancelled" | "failed";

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
        : "rgba(59, 130, 246, 0.13)",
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
  const flagToken = athlete.flag ? athlete.flag.split(" ")[0] : "";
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
        border: "#3b82f6",
        bg: "#0d1829",
        accent: "#60a5fa",
      },
      {
        label: "SKILL CHALLENGES",
        value: String(s.skillSets),
        sub: `${s.skillLeadSets} LEAD · APEX SKILL RUN`,
        border: "#a855f7",
        bg: "#1a1026",
        accent: "#c084fc",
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
      { label: "SPEED", dot: "#3b82f6", level: athlete.speedLevel, runs: athlete.speedRuns },
      { label: "SKILL", dot: "#a855f7", level: athlete.skillLevel, runs: athlete.skillRuns },
      { label: "FREE", dot: "#f97316", level: athlete.freeLevel, runs: athlete.freeRuns },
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

  if (
    mode === "share" &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof File === "function"
  ) {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      const canShareFiles =
        typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          title: `${athlete.name} — APEX PARKOUR WORLD`,
          files: [file],
        });
        return "shared";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to direct file download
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

  const isCoarsePointer =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  return exportStoryCardBlob(blob, athlete, section, isCoarsePointer ? "share" : "download");
}
