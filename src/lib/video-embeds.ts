const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const YOUTU_BE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const YT_THUMB_HOSTS = new Set([
  "i.ytimg.com",
  "i1.ytimg.com",
  "i2.ytimg.com",
  "i3.ytimg.com",
  "i4.ytimg.com",
  "i9.ytimg.com",
  "s.ytimg.com",
  "img.youtube.com",
]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);
const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]);
const TIKTOK_SHORT_HOSTS = new Set(["vm.tiktok.com", "vt.tiktok.com"]);
const LOOM_HOSTS = new Set(["loom.com", "www.loom.com"]);
const STREAMABLE_HOSTS = new Set(["streamable.com", "www.streamable.com"]);
const SKOOL_HOSTS = new Set(["skool.com", "www.skool.com"]);
const ICLOUD_HOSTS = new Set(["icloud.com", "www.icloud.com", "share.icloud.com"]);
const DROPBOX_HOSTS = new Set(["dropbox.com", "www.dropbox.com"]);
const GDRIVE_HOSTS = new Set(["drive.google.com", "www.drive.google.com", "docs.google.com"]);

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const GDRIVE_ID_RE = /^[A-Za-z0-9_-]{10,}$/;
const GDRIVE_RESOURCE_KEY_RE = /^[A-Za-z0-9_-]{4,64}$/;
const IG_SHORTCODE_RE = /^[A-Za-z0-9_-]{5,64}$/;
const LOOM_ID_RE = /^[A-Za-z0-9]{16,40}$/;
const STREAMABLE_ID_RE = /^[A-Za-z0-9]{4,16}$/;
const VIMEO_HASH_RE = /^[A-Za-z0-9]{6,32}$/;

const MAX_MEDIA_TIMESTAMP_SECONDS = 7 * 24 * 60 * 60;

const parseSafeHttpUrl = (raw: string | undefined | null): URL | null => {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed;
  } catch {
    return null;
  }
};

export const isSafeHttpUrl = (raw: string | undefined | null): raw is string =>
  parseSafeHttpUrl(raw) !== null;

export const extractYouTubeId = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();

  if (YOUTU_BE_HOSTS.has(host)) {
    const candidate = parsed.pathname.split("/").filter(Boolean)[0] || "";
    return YT_ID_RE.test(candidate) ? candidate : null;
  }

  if (YT_THUMB_HOSTS.has(host)) {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length >= 2 && (segments[0] === "vi" || segments[0] === "vi_webp")) {
      return YT_ID_RE.test(segments[1]) ? segments[1] : null;
    }
  }

  if (YOUTUBE_HOSTS.has(host)) {
    const vParam = parsed.searchParams.get("v");
    if (vParam && YT_ID_RE.test(vParam)) return vParam;

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === "shorts" ||
        segments[0] === "embed" ||
        segments[0] === "v" ||
        segments[0] === "live")
    ) {
      return YT_ID_RE.test(segments[1]) ? segments[1] : null;
    }
  }

  return null;
};

export const extractGoogleDriveFileId = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!GDRIVE_HOSTS.has(host)) return null;

  const pathname = parsed.pathname;
  if (
    /\/(?:drive\/(?:u\/\d+\/)?)?folders\//i.test(pathname) ||
    /^\/embeddedfolderview(?:\/|$)/i.test(pathname)
  ) {
    return null;
  }

  const fileMatch =
    pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/|$)/i) ||
    pathname.match(/^\/d\/([A-Za-z0-9_-]+)(?:\/|$)/i);
  if (fileMatch && fileMatch[1] && GDRIVE_ID_RE.test(fileMatch[1])) {
    return fileMatch[1];
  }

  if (/^\/(?:open|uc|thumbnail)\/?$/i.test(pathname)) {
    const idParam = parsed.searchParams.get("id")?.trim() || "";
    if (GDRIVE_ID_RE.test(idParam)) {
      return idParam;
    }
  }

  return null;
};

export const extractGoogleDriveResourceKey = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!GDRIVE_HOSTS.has(host)) return null;
  const raw =
    parsed.searchParams.get("resourcekey") ||
    parsed.searchParams.get("resourceKey") ||
    "";
  const trimmed = raw.trim();
  return GDRIVE_RESOURCE_KEY_RE.test(trimmed) ? trimmed : null;
};

export const isInstagramUrl = (url: string | null | undefined): boolean => {
  const parsed = parseSafeHttpUrl(url);
  return Boolean(parsed && INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase()));
};

export const extractInstagramShortcode = (url: string | null | undefined): string | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (!INSTAGRAM_HOSTS.has(host)) return null;
  // Opaque `/share/p/<token>` and `/share/reel/<token>` URLs are redirect tokens, not direct media shortcodes.
  if (/^\/share\//i.test(parsed.pathname)) return null;
  const match = parsed.pathname.match(
    /^\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)(?:\/|$)/i,
  );
  if (match && match[1] && IG_SHORTCODE_RE.test(match[1])) {
    return match[1];
  }
  return null;
};

export const extractInstagramSlideIndex = (url: string | null | undefined): number | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;
  if (!INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const raw = parsed.searchParams.get("img_index")?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const idx = Number(raw);
  return Number.isInteger(idx) && idx >= 1 && idx <= 99 ? idx : null;
};

export const resolveVideoThumbnailUrl = (
  url: string | null | undefined,
  size: "sm" | "lg" = "lg",
): string | null => {
  const ytId = extractYouTubeId(url);
  if (ytId) {
    return `https://i.ytimg.com/vi/${ytId}/${size === "sm" ? "mqdefault" : "hqdefault"}.jpg`;
  }

  const gdId = extractGoogleDriveFileId(url);
  if (gdId) {
    const resourceKey = extractGoogleDriveResourceKey(url);
    const width = size === "sm" ? "w400" : "w800";
    if (resourceKey) {
      return `https://drive.google.com/thumbnail?id=${gdId}&sz=${width}&resourcekey=${encodeURIComponent(resourceKey)}`;
    }
    return `https://lh3.googleusercontent.com/d/${gdId}=${width}`;
  }

  const igCode = extractInstagramShortcode(url);
  if (igCode) {
    return `https://www.instagram.com/p/${igCode}/media/?size=${size === "sm" ? "m" : "l"}`;
  }

  return null;
};

export type DriveVideoAspect = "portrait" | "landscape";

const MAX_GDRIVE_ASPECT_CACHE_ENTRIES = 500;
const GDRIVE_ASPECT_CACHE = new Map<string, DriveVideoAspect>();
const GDRIVE_ASPECT_INFLIGHT = new Set<string>();

function setDriveAspectCacheEntry(fileId: string, aspect: DriveVideoAspect): void {
  if (GDRIVE_ASPECT_CACHE.has(fileId)) {
    GDRIVE_ASPECT_CACHE.delete(fileId);
  } else if (GDRIVE_ASPECT_CACHE.size >= MAX_GDRIVE_ASPECT_CACHE_ENTRIES) {
    const oldest = GDRIVE_ASPECT_CACHE.keys().next().value;
    if (oldest) GDRIVE_ASPECT_CACHE.delete(oldest);
  }
  GDRIVE_ASPECT_CACHE.set(fileId, aspect);
}

/**
 * Returns a pre-learned orientation (`"portrait"` | `"landscape"`) for a Google Drive video
 * so `APWVideoModal` opens at its exact aspect ratio on Frame 0 with zero `16:9 -> 9:16` snap.
 */
export const getCachedDriveVideoAspect = (
  url: string | null | undefined,
): DriveVideoAspect | null => {
  const fileId = extractGoogleDriveFileId(url);
  if (!fileId) return null;
  return GDRIVE_ASPECT_CACHE.get(fileId) ?? null;
};

/**
 * Records natural poster dimensions from any rendered Google Drive thumbnail (`APWVideoThumb`,
 * spotlight cards, map preview/inspector stages, or modal probes) into the shared aspect cache.
 */
export const recordDriveVideoAspect = (
  url: string | null | undefined,
  naturalWidth: number,
  naturalHeight: number,
): DriveVideoAspect | null => {
  const fileId = extractGoogleDriveFileId(url);
  if (!fileId || !(naturalWidth > 0) || !(naturalHeight > 0)) return null;
  const aspect: DriveVideoAspect =
    naturalHeight > naturalWidth * 1.05 ? "portrait" : "landscape";
  setDriveAspectCacheEntry(fileId, aspect);
  return aspect;
};

/**
 * Speculatively probes a Google Drive video's thumbnail dimensions in the background
 * (e.g. on map preview card mount or adjacent playlist items) to warm the Frame-0 aspect cache.
 */
export const prefetchDriveVideoAspect = (url: string | null | undefined): void => {
  if (typeof Image === "undefined") return;
  const fileId = extractGoogleDriveFileId(url);
  if (!fileId || GDRIVE_ASPECT_CACHE.has(fileId) || GDRIVE_ASPECT_INFLIGHT.has(fileId)) return;

  const resourceKey = extractGoogleDriveResourceKey(url);
  const primarySrc = resourceKey
    ? `https://drive.google.com/thumbnail?id=${fileId}&sz=w320&resourcekey=${encodeURIComponent(resourceKey)}`
    : `https://lh3.googleusercontent.com/d/${fileId}=w320`;
  const fallbackSrc = `https://drive.google.com/thumbnail?id=${fileId}&sz=w320${
    resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : ""
  }`;

  GDRIVE_ASPECT_INFLIGHT.add(fileId);
  let triedFallback = primarySrc === fallbackSrc;
  const probe = new Image();
  probe.referrerPolicy = "no-referrer";
  probe.onload = () => {
    GDRIVE_ASPECT_INFLIGHT.delete(fileId);
    if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
      recordDriveVideoAspect(url, probe.naturalWidth, probe.naturalHeight);
    }
  };
  probe.onerror = () => {
    if (!triedFallback) {
      triedFallback = true;
      probe.src = fallbackSrc;
      return;
    }
    GDRIVE_ASPECT_INFLIGHT.delete(fileId);
  };
  probe.src = primarySrc;
};

export const clearDriveVideoAspectCacheForTests = (): void => {
  GDRIVE_ASPECT_CACHE.clear();
  GDRIVE_ASPECT_INFLIGHT.clear();
};

export const parseMediaTimestampSeconds = (
  raw: string | null | undefined,
): number | null => {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  // 1. Plain seconds or "121s" (supports decimal seconds floored to whole seconds)
  const plainMatch = trimmed.match(/^(\d+(?:\.\d+)?)s?$/);
  if (plainMatch) {
    const secs = Math.floor(Number(plainMatch[1]));
    return Number.isFinite(secs) && secs > 0 && secs <= MAX_MEDIA_TIMESTAMP_SECONDS
      ? secs
      : null;
  }

  // 2. HMS notation: "1h2m3s", "2m1s", "2m1", "1h30s", "2m"
  const hmsMatch = trimmed.match(
    /^(?=.*[hms])(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s?)?$/,
  );
  if (hmsMatch) {
    const hours = hmsMatch[1] ? Number(hmsMatch[1]) : 0;
    const minutes = hmsMatch[2] ? Number(hmsMatch[2]) : 0;
    const seconds = hmsMatch[3] ? Number(hmsMatch[3]) : 0;
    const total = Math.floor(hours * 3600 + minutes * 60 + seconds);
    return Number.isFinite(total) && total > 0 && total <= MAX_MEDIA_TIMESTAMP_SECONDS
      ? total
      : null;
  }

  // 3. Colon clock notation: "2:01" or "1:02:03"
  const colonMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (colonMatch) {
    const total =
      colonMatch[3] !== undefined
        ? Number(colonMatch[1]) * 3600 + Number(colonMatch[2]) * 60 + Number(colonMatch[3])
        : Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
    return Number.isFinite(total) && total > 0 && total <= MAX_MEDIA_TIMESTAMP_SECONDS
      ? total
      : null;
  }

  return null;
};

export const formatMediaTimestamp = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
};

const extractMediaTimeRange = (
  parsed: URL,
): { startSeconds?: number; endSeconds?: number } => {
  const hashParams = parsed.hash ? new URLSearchParams(parsed.hash.replace(/^#/, "")) : null;

  const startCandidates = [
    parsed.searchParams.get("start"),
    parsed.searchParams.get("t"),
    parsed.searchParams.get("time_continue"),
    hashParams?.get("start"),
    hashParams?.get("t"),
  ];

  let startSeconds: number | undefined;
  for (const candidate of startCandidates) {
    const parsedSecs = parseMediaTimestampSeconds(candidate);
    if (parsedSecs !== null) {
      startSeconds = parsedSecs;
      break;
    }
  }

  const endCandidates = [parsed.searchParams.get("end"), hashParams?.get("end")];
  let endSeconds: number | undefined;
  for (const candidate of endCandidates) {
    const parsedSecs = parseMediaTimestampSeconds(candidate);
    if (parsedSecs !== null && (startSeconds === undefined || parsedSecs > startSeconds)) {
      endSeconds = parsedSecs;
      break;
    }
  }

  return { startSeconds, endSeconds };
};

export interface ExternalVideoHostMeta {
  provider:
    | "youtube"
    | "instagram"
    | "gdrive-file"
    | "gdrive-folder"
    | "gdocs"
    | "vimeo"
    | "tiktok"
    | "loom"
    | "streamable"
    | "skool"
    | "icloud"
    | "dropbox"
    | "direct"
    | "external";
  providerLabel: string;
  kind: "video" | "post" | "document" | "folder";
  slideIndex?: number;
}

export const resolveExternalVideoHostMeta = (
  url: string | null | undefined,
): ExternalVideoHostMeta => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) {
    return { provider: "external", providerLabel: "External Link", kind: "video" };
  }
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (extractYouTubeId(parsed.href) || YOUTUBE_HOSTS.has(host) || YOUTU_BE_HOSTS.has(host)) {
    const isShort = YOUTUBE_HOSTS.has(host) && /^\/shorts\//i.test(pathname);
    return {
      provider: "youtube",
      providerLabel: isShort ? "YouTube Shorts" : "YouTube",
      kind: "video",
    };
  }

  if (INSTAGRAM_HOSTS.has(host)) {
    const slideIndex = extractInstagramSlideIndex(parsed.href);
    return {
      provider: "instagram",
      providerLabel: "Instagram",
      kind: "post",
      ...(slideIndex !== null ? { slideIndex } : {}),
    };
  }

  if (extractGoogleDriveFileId(parsed.href)) {
    return { provider: "gdrive-file", providerLabel: "Google Drive", kind: "video" };
  }

  if (
    (host === "drive.google.com" || host === "www.drive.google.com") &&
    (/\/(?:drive\/(?:u\/\d+\/)?)?folders\//i.test(pathname) ||
      /^\/embeddedfolderview(?:\/|$)/i.test(pathname))
  ) {
    return { provider: "gdrive-folder", providerLabel: "Google Drive Folder", kind: "folder" };
  }

  if (host === "docs.google.com") {
    if (/^\/spreadsheets\//i.test(pathname)) {
      return { provider: "gdocs", providerLabel: "Google Sheets", kind: "document" };
    }
    if (/^\/presentation\//i.test(pathname)) {
      return { provider: "gdocs", providerLabel: "Google Slides", kind: "document" };
    }
    return { provider: "gdocs", providerLabel: "Google Docs", kind: "document" };
  }

  if (host === "drive.google.com" || host === "www.drive.google.com") {
    return { provider: "gdrive-file", providerLabel: "Google Drive", kind: "video" };
  }

  if (VIMEO_HOSTS.has(host)) {
    return { provider: "vimeo", providerLabel: "Vimeo", kind: "video" };
  }

  if (TIKTOK_HOSTS.has(host) || TIKTOK_SHORT_HOSTS.has(host)) {
    return { provider: "tiktok", providerLabel: "TikTok", kind: "video" };
  }

  if (LOOM_HOSTS.has(host)) {
    return { provider: "loom", providerLabel: "Loom", kind: "video" };
  }

  if (STREAMABLE_HOSTS.has(host)) {
    return { provider: "streamable", providerLabel: "Streamable", kind: "video" };
  }

  if (SKOOL_HOSTS.has(host)) {
    return { provider: "skool", providerLabel: "Skool", kind: "post" };
  }

  if (ICLOUD_HOSTS.has(host)) {
    return { provider: "icloud", providerLabel: "iCloud Drive", kind: "video" };
  }

  if (DROPBOX_HOSTS.has(host)) {
    return { provider: "dropbox", providerLabel: "Dropbox", kind: "video" };
  }

  if (parsed.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(pathname)) {
    return { provider: "direct", providerLabel: "Direct Video", kind: "video" };
  }

  const cleanHost = host.replace(/^www\./i, "");
  return {
    provider: "external",
    providerLabel: cleanHost || "External Link",
    kind: "video",
  };
};

export interface VideoEmbedSpec {
  kind: "iframe" | "video";
  src: string;
  provider:
    | "youtube"
    | "instagram"
    | "gdrive-file"
    | "gdrive-folder"
    | "vimeo"
    | "tiktok"
    | "loom"
    | "streamable"
    | "direct";
  layout: "landscape" | "portrait" | "card";
  startSeconds?: number;
  endSeconds?: number;
}

export const resolveVideoEmbed = (url: string | null | undefined): VideoEmbedSpec | null => {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // 1. YouTube (watch, youtu.be, shorts, embed, live — preserves start/end timestamps)
  const ytId = extractYouTubeId(parsed.href);
  if (ytId) {
    const isShort = YOUTUBE_HOSTS.has(host) && /^\/shorts\//i.test(pathname);
    const { startSeconds, endSeconds } = extractMediaTimeRange(parsed);
    const params = new URLSearchParams({
      autoplay: "1",
      rel: "0",
      playsinline: "1",
    });
    if (startSeconds !== undefined) {
      params.set("start", String(startSeconds));
    }
    if (endSeconds !== undefined) {
      params.set("end", String(endSeconds));
    }
    return {
      kind: "iframe",
      src: `https://www.youtube-nocookie.com/embed/${ytId}?${params.toString()}`,
      provider: "youtube",
      layout: isShort ? "portrait" : "landscape",
      ...(startSeconds !== undefined ? { startSeconds } : {}),
      ...(endSeconds !== undefined ? { endSeconds } : {}),
    };
  }

  // 2. Instagram (/p/, /reel/, /reels/, /tv/, with or without username prefix; excludes /share/ tokens)
  if (INSTAGRAM_HOSTS.has(host) && !/^\/share\//i.test(pathname)) {
    const igMatch = pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)(?:\/|$)/i);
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
  }

  // 3. Google Drive file preview (preserves ?resourcekey= & optional start timestamp) & folder grid
  const gdFileId = extractGoogleDriveFileId(parsed.href);
  if (gdFileId) {
    const resourceKey = extractGoogleDriveResourceKey(parsed.href);
    const { startSeconds } = extractMediaTimeRange(parsed);
    const query = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : "";
    return {
      kind: "iframe",
      src: `https://drive.google.com/file/d/${gdFileId}/preview${query}`,
      provider: "gdrive-file",
      layout: "landscape",
      ...(startSeconds !== undefined ? { startSeconds } : {}),
    };
  }
  if (host === "drive.google.com" || host === "www.drive.google.com") {
    const gdFolderMatch = pathname.match(
      /^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)(?:\/|$)/i,
    );
    if (gdFolderMatch && gdFolderMatch[1]) {
      const resourceKey = extractGoogleDriveResourceKey(parsed.href);
      const rkQuery = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : "";
      return {
        kind: "iframe",
        src: `https://drive.google.com/embeddedfolderview?id=${gdFolderMatch[1]}${rkQuery}#grid`,
        provider: "gdrive-folder",
        layout: "card",
      };
    }
  }

  // 4. Vimeo (preserves optional unlisted privacy hash & #t / ?t start timestamp)
  if (VIMEO_HOSTS.has(host)) {
    const vimeoMatch = pathname.match(/^\/(?:video\/)?(\d+)(?:\/([A-Za-z0-9]+))?(?:\/|$)/i);
    if (vimeoMatch && vimeoMatch[1]) {
      const { startSeconds } = extractMediaTimeRange(parsed);
      const rawHash = vimeoMatch[2] || parsed.searchParams.get("h") || "";
      const privacyHash = VIMEO_HASH_RE.test(rawHash) ? rawHash : null;
      const params = new URLSearchParams();
      if (privacyHash) {
        params.set("h", privacyHash);
      }
      params.set("autoplay", "1");
      const hashSuffix = startSeconds !== undefined ? `#t=${startSeconds}s` : "";
      return {
        kind: "iframe",
        src: `https://player.vimeo.com/video/${vimeoMatch[1]}?${params.toString()}${hashSuffix}`,
        provider: "vimeo",
        layout: "landscape",
        ...(startSeconds !== undefined ? { startSeconds } : {}),
      };
    }
  }

  // 5. TikTok
  if (TIKTOK_HOSTS.has(host)) {
    const tiktokMatch =
      pathname.match(/^\/@[^/]+\/video\/(\d+)(?:\/|$)/i) ||
      pathname.match(/^\/(?:embed\/v2|video)\/(\d+)(?:\/|$)/i);
    if (tiktokMatch && tiktokMatch[1]) {
      return {
        kind: "iframe",
        src: `https://www.tiktok.com/embed/v2/${tiktokMatch[1]}`,
        provider: "tiktok",
        layout: "portrait",
      };
    }
  }

  // 6. Loom
  if (LOOM_HOSTS.has(host)) {
    const loomMatch = pathname.match(/^\/(?:share|embed)\/([A-Za-z0-9]+)(?:\/|$)/i);
    if (loomMatch && loomMatch[1] && LOOM_ID_RE.test(loomMatch[1])) {
      return {
        kind: "iframe",
        src: `https://www.loom.com/embed/${loomMatch[1]}`,
        provider: "loom",
        layout: "landscape",
      };
    }
  }

  // 7. Streamable
  if (STREAMABLE_HOSTS.has(host)) {
    const streamableMatch = pathname.match(/^\/(?:e\/)?([A-Za-z0-9]+)(?:\/|$)/i);
    if (streamableMatch && streamableMatch[1] && STREAMABLE_ID_RE.test(streamableMatch[1])) {
      return {
        kind: "iframe",
        src: `https://streamable.com/e/${streamableMatch[1]}`,
        provider: "streamable",
        layout: "landscape",
      };
    }
  }

  // 8. Direct HTML5 video files (HTTPS only to prevent mixed-content blocking)
  if (parsed.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(pathname)) {
    const { startSeconds } = extractMediaTimeRange(parsed);
    return {
      kind: "video",
      src: parsed.href,
      provider: "direct",
      layout: "landscape",
      ...(startSeconds !== undefined ? { startSeconds } : {}),
    };
  }

  return null;
};

/**
 * Builds a shareable timestamped URL for the current playhead.
 * Rewrites YouTube Shorts (`/shorts/<id>`) to `/watch?v=<id>&t=<sec>s` because YouTube's
 * Shorts player ignores `?t=` query params, uses `#t=<sec>` on direct video files, and
 * `#t=<sec>s` on Vimeo.
 */
export const buildTimestampedVideoUrl = (rawUrl: string, seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed || whole <= 0) return rawUrl;

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  const ytId = extractYouTubeId(parsed.href);
  if (ytId) {
    if (YOUTUBE_HOSTS.has(host) && /^\/shorts\//i.test(pathname)) {
      return `https://www.youtube.com/watch?v=${ytId}&t=${whole}s`;
    }
    parsed.searchParams.set("t", `${whole}s`);
    return parsed.toString();
  }

  if (VIMEO_HOSTS.has(host)) {
    parsed.hash = `t=${whole}s`;
    return parsed.toString();
  }

  if (parsed.protocol === "https:" && /\.(mp4|webm|mov|m4v)$/i.test(pathname)) {
    parsed.hash = `t=${whole}`;
    return parsed.toString();
  }

  return rawUrl;
};
