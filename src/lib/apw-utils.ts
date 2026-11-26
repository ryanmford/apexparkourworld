import type { ThemeMode } from "../theme-context";
import type { Athlete, CoachStats, TickerEvent, Track } from "../types";

export const CONFIG = {
  SNAPSHOT_KEY: "apw_snapshot_vault_v2",
  ETAG_KEY: "apw_snapshot_etag_v2",
  THEME_KEY: "apw_theme_v1",
  REFRESH_INTERVAL_MS: 2 * 60 * 1000,
  SPEED_SHEET_ID: "1DcLZyAO2QZij_176vsC7_rWWTVbxwt8X9Jw7YWM_7j4",
  SKILL_SHEET_ID: "19qI0mQJc4iW_tz-OycA1atgAM4qMzrS_diChMAbrobo",
  COACHES_SHEET_ID: "1m7E-gBABELz5qRr6YvhkQXqLAK6QEunLYQ5LVRjZjFY",
  GIDS: {
    COURSE_STATS: "1961325686",
    RANKINGS_M: "595214914",
    RANKINGS_F: "566627843",
    LIVE_FEED: "623600169",
    STYLE_LIVE_FEED: "31311793",
    COACHES_OVERALL: "655032807",
  },
  LINKS: {
    SPEED_RUN: "https://apexspeedrun.com",
    SKILL_RUN: "https://apexskillrun.com",
    SKOOL: "https://www.skool.com/apexmovement/about?ref=cdbeb6ddf53f452ab40ac16f6a8deb93",
    SKOOL_VERIFY: "https://www.skool.com/apexmovement/share-verify-asr-clips-here",
    GOOGLE_DRIVE: "https://drive.google.com/drive/folders/1EPR8ZK09w8PtZ9XrC7N7lW7P8nPJ-anN?usp=sharing",
    INSTAGRAM: "https://www.instagram.com/apexmovement/",
    YOUTUBE: "https://www.youtube.com/apexmovement",
  },
  MISSION: {
    COUNTRIES_GOAL: 100,
    SPOTS_GOAL: 1000,
    PLAYERS_GOAL: 10000,
  },
} as const;

export const cn = (...classes: (string | undefined | null | false)[]) =>
  classes.filter(Boolean).join(" ");

export const THEME = {
  SURFACE: (t: ThemeMode) =>
    t === "dark"
      ? "bg-zinc-900/75 border-white/10 text-zinc-100"
      : "bg-white border-zinc-200 text-zinc-900",
  SUBSURFACE: (t: ThemeMode) =>
    t === "dark"
      ? "bg-zinc-950/70 border-white/8 text-zinc-200"
      : "bg-zinc-50 border-zinc-200/80 text-zinc-800",
  CARD_HOVER: (t: ThemeMode) =>
    t === "dark"
      ? "hover:bg-zinc-900 hover:border-white/20"
      : "hover:bg-zinc-50 hover:border-zinc-300",
  LABEL:
    "font-display text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400",
  VALUE: "font-mono font-bold tabular-nums tracking-tight",
};

export const normalizeForSearch = (str: string | null | undefined): string => {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
};

export const createSlug = (name: string): string => {
  if (!name) return "";
  return String(name)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-");
};

export const calculateLevel = (totalRuns: number): number => totalRuns;

export interface LevelConfig {
  label: string;
  emoji: string;
  color: string;
  textColor: string;
  accentBg: string;
  rangeLabel: string;
  minLevel: number;
}

export const PROGRESSION_LEVELS = [0, 1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

export const getLevelConfig = (level: number): LevelConfig => {
  if (level <= 0) {
    return {
      label: "Zero",
      emoji: "🔘",
      color: "text-zinc-500 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700 bg-zinc-100/90 dark:bg-zinc-900/70",
      textColor: "text-zinc-500 dark:text-zinc-400",
      accentBg: "bg-zinc-400 dark:bg-zinc-600",
      rangeLabel: "0",
      minLevel: 0,
    };
  }

  const baseLevel = Math.floor(level / 10) * 10;

  if (baseLevel >= 100) {
    return {
      label: "Ether",
      emoji: "🔳",
      color: "text-sky-950 dark:text-white border-sky-500/80 dark:border-sky-300/80 bg-gradient-to-br from-sky-100 via-white to-indigo-100 dark:from-sky-950/80 dark:via-zinc-950 dark:to-indigo-950/70 shadow-[0_0_10px_rgba(56,189,248,0.2)]",
      textColor: "text-sky-700 dark:text-sky-300",
      accentBg: "bg-sky-500 dark:bg-sky-400",
      rangeLabel: "100+",
      minLevel: 100,
    };
  }

  switch (baseLevel) {
    case 90:
      return {
        label: "Onyx",
        emoji: "⬛",
        color: "text-slate-900 dark:text-slate-100 border-slate-700 dark:border-slate-400/80 bg-slate-900/12 dark:bg-slate-900 ring-1 ring-inset ring-slate-500/25",
        textColor: "text-slate-800 dark:text-slate-200",
        accentBg: "bg-slate-700 dark:bg-slate-300",
        rangeLabel: "90–99",
        minLevel: 90,
      };
    case 80:
      return {
        label: "Black",
        emoji: "⚫",
        color: "text-zinc-950 dark:text-zinc-100 border-zinc-800 dark:border-zinc-500 bg-zinc-900/12 dark:bg-zinc-950",
        textColor: "text-zinc-900 dark:text-zinc-200",
        accentBg: "bg-zinc-900 dark:bg-zinc-300",
        rangeLabel: "80–89",
        minLevel: 80,
      };
    case 70:
      return {
        label: "Brown",
        emoji: "🟤",
        color: "text-amber-900 dark:text-amber-400 border-amber-700/60 dark:border-amber-600/75 bg-amber-800/12 dark:bg-amber-950/45",
        textColor: "text-amber-800 dark:text-amber-400",
        accentBg: "bg-amber-700 dark:bg-amber-600",
        rangeLabel: "70–79",
        minLevel: 70,
      };
    case 60:
      return {
        label: "Purple",
        emoji: "🟣",
        color: "text-purple-700 dark:text-purple-300 border-purple-500/60 dark:border-purple-400/70 bg-purple-500/12 dark:bg-purple-500/20",
        textColor: "text-purple-700 dark:text-purple-400",
        accentBg: "bg-purple-500",
        rangeLabel: "60–69",
        minLevel: 60,
      };
    case 50:
      return {
        label: "Blue",
        emoji: "🔵",
        color: "text-blue-700 dark:text-blue-300 border-blue-500/60 dark:border-blue-400/70 bg-blue-500/12 dark:bg-blue-500/20",
        textColor: "text-blue-700 dark:text-blue-400",
        accentBg: "bg-blue-500",
        rangeLabel: "50–59",
        minLevel: 50,
      };
    case 40:
      return {
        label: "Green",
        emoji: "🟢",
        color: "text-emerald-700 dark:text-emerald-300 border-emerald-500/60 dark:border-emerald-400/70 bg-emerald-500/12 dark:bg-emerald-500/20",
        textColor: "text-emerald-700 dark:text-emerald-400",
        accentBg: "bg-emerald-500",
        rangeLabel: "40–49",
        minLevel: 40,
      };
    case 30:
      return {
        label: "Red",
        emoji: "🔴",
        color: "text-red-700 dark:text-red-300 border-red-500/60 dark:border-red-400/70 bg-red-500/12 dark:bg-red-500/20",
        textColor: "text-red-700 dark:text-red-400",
        accentBg: "bg-red-500",
        rangeLabel: "30–39",
        minLevel: 30,
      };
    case 20:
      return {
        label: "Orange",
        emoji: "🟠",
        color: "text-orange-700 dark:text-orange-300 border-orange-500/60 dark:border-orange-400/70 bg-orange-500/12 dark:bg-orange-500/20",
        textColor: "text-orange-700 dark:text-orange-400",
        accentBg: "bg-orange-500",
        rangeLabel: "20–29",
        minLevel: 20,
      };
    case 10:
      return {
        label: "Yellow",
        emoji: "🟡",
        color: "text-amber-700 dark:text-yellow-300 border-amber-500/60 dark:border-yellow-400/70 bg-yellow-400/16 dark:bg-yellow-400/18",
        textColor: "text-amber-700 dark:text-yellow-400",
        accentBg: "bg-yellow-400",
        rangeLabel: "10–19",
        minLevel: 10,
      };
    default:
      return {
        label: "White",
        emoji: "⚪",
        color: "text-zinc-800 dark:text-white border-zinc-300 dark:border-white/50 bg-white dark:bg-white/10",
        textColor: "text-zinc-800 dark:text-zinc-100",
        accentBg: "bg-zinc-400 dark:bg-white",
        rangeLabel: "1–9",
        minLevel: 1,
      };
  }
};

export interface HighestBeltBadge {
  level: number;
  trackLabel: string;
  config: LevelConfig;
}

export const getEarnedPlayerBelts = (
  athlete: Pick<Athlete, "speedLevel" | "skillLevel" | "styleLevel">,
): HighestBeltBadge[] => {
  const tracks = [
    { level: athlete.speedLevel, trackLabel: "Speed" },
    { level: athlete.skillLevel, trackLabel: "Skill" },
    { level: athlete.styleLevel, trackLabel: "Style" },
  ];
  return tracks
    .filter((t) => t.level > 0)
    .map((t) => ({
      level: t.level,
      trackLabel: t.trackLabel,
      config: getLevelConfig(t.level),
    }));
};

export const getTrackBelt = (
  athlete: Pick<Athlete, "speedLevel" | "skillLevel" | "styleLevel">,
  track?: Track,
): HighestBeltBadge | null => {
  if (!track) return null;
  const level =
    track === "speed"
      ? athlete.speedLevel
      : track === "skill"
        ? athlete.skillLevel
        : athlete.styleLevel;
  if (level <= 0) return null;
  const trackLabel = track === "speed" ? "Speed" : track === "skill" ? "Skill" : "Style";
  return {
    level,
    trackLabel,
    config: getLevelConfig(level),
  };
};

export const getHighestPlayerBelt = (
  athlete: Pick<Athlete, "speedLevel" | "skillLevel" | "styleLevel">,
): HighestBeltBadge | null => {
  const candidates = [
    { level: athlete.speedLevel, trackLabel: "Speed" },
    { level: athlete.skillLevel, trackLabel: "Skill" },
    { level: athlete.styleLevel, trackLabel: "Style" },
  ];
  const best = candidates.reduce((acc, curr) => (curr.level > acc.level ? curr : acc), candidates[0]);
  if (best.level <= 0) return null;
  return {
    level: best.level,
    trackLabel: best.trackLabel,
    config: getLevelConfig(best.level),
  };
};

export const getHighestCoachBelt = (coaching?: CoachStats): HighestBeltBadge | null => {
  if (!coaching) return null;
  const candidates = [
    { level: coaching.l1, trackLabel: "L1" },
    { level: coaching.strength, trackLabel: "Strength" },
    { level: coaching.speed, trackLabel: "Speed" },
    { level: coaching.l2, trackLabel: "L2" },
  ];
  const best = candidates.reduce((acc, curr) => (curr.level > acc.level ? curr : acc), candidates[0]);
  if (best.level <= 0) return null;
  return {
    level: best.level,
    trackLabel: best.trackLabel,
    config: getLevelConfig(best.level),
  };
};

export const getEventMilestoneLevel = (ev: Pick<TickerEvent, "type" | "milestoneLevel" | "title">): number | null => {
  if (ev.type !== "milestone") return null;
  if (typeof ev.milestoneLevel === "number" && ev.milestoneLevel > 0) return ev.milestoneLevel;
  const match = ev.title.match(/level\s+(\d+)/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const getTrackTextColor = (track?: Track | "SPD" | "SKL" | "STL"): string => {
  if (track === "speed" || track === "SPD") return "text-blue-600 dark:text-blue-400";
  if (track === "skill" || track === "SKL") return "text-purple-600 dark:text-purple-400";
  if (track === "style" || track === "STL") return "text-orange-600 dark:text-orange-400";
  return "text-zinc-500 dark:text-zinc-400";
};

export const getNextBeltTarget = (currentLevel: number) => {
  if (currentLevel >= 100) {
    return {
      isMax: true,
      currentTier: getLevelConfig(currentLevel),
      nextTier: getLevelConfig(100),
      nextThreshold: 100,
      remaining: 0,
      progressPct: 100,
    };
  }
  const nextThreshold = currentLevel === 0 ? 1 : Math.floor(currentLevel / 10) * 10 + 10;
  const prevThreshold = currentLevel === 0 ? 0 : currentLevel < 10 ? 1 : Math.floor(currentLevel / 10) * 10;
  const span = Math.max(1, nextThreshold - prevThreshold);
  const progressPct = currentLevel === 0 ? 0 : Math.min(100, Math.round(((currentLevel - prevThreshold) / span) * 100));

  return {
    isMax: false,
    currentTier: getLevelConfig(currentLevel),
    nextTier: getLevelConfig(nextThreshold),
    nextThreshold,
    remaining: Math.max(0, nextThreshold - currentLevel),
    progressPct,
  };
};

export const isSafeHttpUrl = (raw: string | undefined | null): raw is string => {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

export const extractYouTubeId = (url: string | null | undefined): string | null => {
  if (!url) return null;
  const cleaned = url.trim();
  const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
  const match = cleaned.match(regExp);
  return match && match[2] && match[2].length === 11 ? match[2] : null;
};

export interface VideoEmbedSpec {
  kind: "iframe" | "video";
  src: string;
  provider: "youtube" | "instagram" | "gdrive-file" | "gdrive-folder" | "vimeo" | "tiktok" | "direct";
  layout: "landscape" | "portrait" | "card";
}

export const resolveVideoEmbed = (url: string | null | undefined): VideoEmbedSpec | null => {
  if (!isSafeHttpUrl(url)) return null;
  const cleaned = url.trim();

  // 1. YouTube (watch, youtu.be, shorts, embed)
  const ytId = extractYouTubeId(cleaned);
  if (ytId) {
    const isShort = /youtube\.com\/shorts\//i.test(cleaned);
    return {
      kind: "iframe",
      src: `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&playsinline=1`,
      provider: "youtube",
      layout: isShort ? "portrait" : "landscape",
    };
  }

  // 2. Instagram (/p/, /reel/, /reels/, /tv/, with or without username prefix)
  const igMatch = cleaned.match(
    /instagram\.com\/(?:[^/?#]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i,
  );
  if (igMatch && igMatch[2]) {
    const rawType = igMatch[1].toLowerCase();
    const normType = rawType === "reels" ? "reel" : rawType;
    return {
      kind: "iframe",
      src: `https://www.instagram.com/${normType}/${igMatch[2]}/embed/`,
      provider: "instagram",
      layout: "card",
    };
  }

  // 3. Google Drive file preview
  const gdFileMatch = cleaned.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (gdFileMatch && gdFileMatch[1]) {
    return {
      kind: "iframe",
      src: `https://drive.google.com/file/d/${gdFileMatch[1]}/preview`,
      provider: "gdrive-file",
      layout: "landscape",
    };
  }

  // 4. Google Drive folder embedded grid
  const gdFolderMatch = cleaned.match(/drive\.google\.com\/drive\/folders\/([a-zA-Z0-9_-]+)/i);
  if (gdFolderMatch && gdFolderMatch[1]) {
    return {
      kind: "iframe",
      src: `https://drive.google.com/embeddedfolderview?id=${gdFolderMatch[1]}#grid`,
      provider: "gdrive-folder",
      layout: "card",
    };
  }

  // 5. Vimeo
  const vimeoMatch = cleaned.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      kind: "iframe",
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
      provider: "vimeo",
      layout: "landscape",
    };
  }

  // 6. TikTok
  const tiktokMatch = cleaned.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/i);
  if (tiktokMatch && tiktokMatch[1]) {
    return {
      kind: "iframe",
      src: `https://www.tiktok.com/embed/v2/${tiktokMatch[1]}`,
      provider: "tiktok",
      layout: "portrait",
    };
  }

  // 7. Direct HTML5 video files
  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(cleaned)) {
    return {
      kind: "video",
      src: cleaned,
      provider: "direct",
      layout: "landscape",
    };
  }

  return null;
};

export const getDenverDateSeed = (): number => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Denver",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    let hash = 2166136261;
    for (let i = 0; i < parts.length; i++) {
      hash ^= parts.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash);
  } catch {
    return new Date().getDate();
  }
};

export const pickDeterministic = <T,>(items: T[], salt: number): T | null => {
  if (!items || items.length === 0) return null;
  const seed = getDenverDateSeed();
  return items[(seed + salt * 31) % items.length] ?? null;
};
