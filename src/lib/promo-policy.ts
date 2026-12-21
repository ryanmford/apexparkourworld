import type { SpotRecord, ThemeMode } from "../types";
import { CONFIG, buildSisterAppUrl, buildSisterSpotUrl, readStoredUtmParams } from "./apw-utils";
import { classifyTimeZoneToWorldRegion } from "../components/views/map/map-utils";

export type PromoScope = "player" | "spot" | "page";

export type PromoPageKind = "home" | "players" | "setters" | "coaches" | "hof";

export type PromoId =
  | "verify-progress"
  | "parkour-skool"
  | "setter-cert"
  | "speed-run"
  | "skill-run"
  | "apex-substack"
  | "apex-youtube"
  | "coach-mentorship"
  | "apex-denver"
  | "apex-merch"
  | "apex-co";

export type PromoIcon =
  | "upload"
  | "network"
  | "waypoints"
  | "map-pin"
  | "gauge"
  | "zap"
  | "flame"
  | "trending-up"
  | "building"
  | "dumbbell"
  | "shopping-bag"
  | "compass"
  | "book-open"
  | "play";

export type PromoAccent = "zinc" | "blue" | "purple" | "orange" | "emerald" | "amber" | "sky";

export type PromoSpotContext = Pick<SpotRecord, "name" | "track"> & {
  clearerCount?: number;
};

export interface PromoContext {
  scope: PromoScope;
  theme: ThemeMode;
  pageKind?: PromoPageKind;
  entityName?: string;
  entityCountry?: string;
  entityState?: string;
  entityLocation?: string;
  spot?: PromoSpotContext;
  userLocation?: { lat: number; lng: number } | [number, number] | null;
  timeZone?: string | null;
  isCertifiedSetter?: boolean;
}

export interface ResolvedPromoItem {
  id: PromoId;
  tier: "free" | "paid";
  title: string;
  subtitle: string;
  href?: string;
  action?: "submit";
  ctaLabel?: string;
  icon: PromoIcon;
  accent: PromoAccent;
  weight: number;
}

export const PROMO_SEEN_STORAGE_KEY = "apw_seen_promos_v1";

const DENVER_LAT = 39.7392;
const DENVER_LNG = -104.9903;
const DENVER_RADIUS_KM = 150;

const COLORADO_TOKENS = [
  "colorado",
  "denver",
  "boulder",
  "aurora",
  "lakewood",
  "arvada",
  "littleton",
  "thornton",
  "westminster",
  "centennial",
  "englewood",
  "golden",
  "longmont",
  "fort collins",
  "colorado springs",
  "broomfield",
  "lafayette",
  "louisville",
  "superior",
  "parker",
];

const US_COUNTRY_TOKENS = [
  "united states",
  "united states of america",
  "usa",
  "u.s.a.",
  "u.s.",
  "america",
];

function extractLatLng(
  loc?: { lat: number; lng: number } | [number, number] | null,
): [number, number] | null {
  if (!loc) return null;
  if (Array.isArray(loc)) {
    if (loc.length === 2 && Number.isFinite(loc[0]) && Number.isFinite(loc[1])) {
      return [loc[0], loc[1]];
    }
    return null;
  }
  if (Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
    return [loc.lat, loc.lng];
  }
  return null;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function hasGeoToken(text: string, tokens: string[]): boolean {
  const lower = text.toLowerCase();
  if (tokens.some((tok) => lower.includes(tok))) return true;
  if (tokens === COLORADO_TOKENS && /(?:^|[,\s(])co(?:$|[,\s)])/i.test(text)) {
    return true;
  }
  return false;
}

function resolvePromoTimeZone(ctx: PromoContext): string | null {
  if (ctx.timeZone !== undefined) return ctx.timeZone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function isColoradoTimeZone(tz: string | null): boolean {
  const lower = String(tz || "").trim().toLowerCase();
  return lower === "america/denver" || lower === "us/mountain" || lower === "mst7mdt";
}

export function isColoradoOrNearDenver(ctx: PromoContext): boolean {
  const coords = extractLatLng(ctx.userLocation);
  if (coords && haversineKm(coords[0], coords[1], DENVER_LAT, DENVER_LNG) <= DENVER_RADIUS_KM) {
    return true;
  }
  const combined = [ctx.entityState, ctx.entityLocation, ctx.entityName]
    .filter(Boolean)
    .join(" ");
  if (combined.trim() && hasGeoToken(combined, COLORADO_TOKENS)) {
    return true;
  }
  const geoContext = [ctx.entityCountry, ctx.entityState, ctx.entityLocation]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (!geoContext && isColoradoTimeZone(resolvePromoTimeZone(ctx))) {
    return true;
  }
  return false;
}

export function isDenverEligible(ctx: PromoContext): boolean {
  const cleanName = String(ctx.entityName || "").trim().toLowerCase();
  if (cleanName.includes("apex denver")) return false;
  if (isColoradoOrNearDenver(ctx)) return true;

  const geoContext = [ctx.entityCountry, ctx.entityState, ctx.entityLocation]
    .filter(Boolean)
    .join(" ")
    .trim();

  if (geoContext) {
    return hasGeoToken(geoContext, US_COUNTRY_TOKENS) || /\bUS\b/.test(geoContext);
  }

  const coords = extractLatLng(ctx.userLocation);
  if (coords) {
    const [lat, lng] = coords;
    return lat >= 24 && lat <= 50 && lng >= -126 && lng <= -66;
  }

  const tzRegion = classifyTimeZoneToWorldRegion(resolvePromoTimeZone(ctx));
  if (tzRegion && tzRegion !== "north_america") {
    return false;
  }

  return true;
}

export function appendPromoUtm(
  rawUrl: string,
  promoId: string,
  scope: PromoScope,
): string {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const stored = readStoredUtmParams();
    parsed.searchParams.set("utm_source", "apexparkourworld");
    parsed.searchParams.set("utm_medium", "promo_footer");
    parsed.searchParams.set("utm_campaign", promoId);
    parsed.searchParams.set("utm_content", scope);
    if (stored.utm_term && !parsed.searchParams.has("utm_term")) {
      parsed.searchParams.set("utm_term", stored.utm_term);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function getEligiblePromos(ctx: PromoContext): ResolvedPromoItem[] {
  const { scope, theme, pageKind, spot, isCertifiedSetter } = ctx;

  const speedHref = appendPromoUtm(
    spot && spot.track === "speed"
      ? buildSisterSpotUrl(spot, theme, { forwardUtms: false })
      : buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme, forwardUtms: false }),
    "speed-run",
    scope,
  );

  const skillHref = appendPromoUtm(
    spot && spot.track === "skill"
      ? buildSisterSpotUrl(spot, theme, { forwardUtms: false })
      : buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, { theme, forwardUtms: false }),
    "skill-run",
    scope,
  );

  const coloradoBoost = isColoradoOrNearDenver(ctx);
  const denverAllowed = isDenverEligible(ctx);
  const isCoachesSurface = pageKind === "coaches";
  const spotClearers =
    scope === "spot" && typeof spot?.clearerCount === "number" ? spot.clearerCount : null;
  const lowClearGrassrootsWeight =
    spotClearers === 0 ? 3 : spotClearers !== null && spotClearers <= 2 ? 2 : 1;

  const catalog: ResolvedPromoItem[] = [
    // --- FREE / GRASSROOTS POOL ---
    {
      id: "verify-progress",
      tier: "free",
      title: "Verify Your Progress",
      subtitle: "Log runs, Foundations, or coaching proofs on the public record",
      action: "submit",
      icon: "upload",
      accent: "zinc",
      weight: scope === "player" ? 2 : 1,
    },
    {
      id: "parkour-skool",
      tier: "free",
      title: "Apex Parkour Skool",
      subtitle:
        spotClearers === 0
          ? "First clear still open — join the community & verify runs"
          : "Free community, training library & verification audits",
      href: appendPromoUtm(CONFIG.LINKS.SKOOL, "parkour-skool", scope),
      icon: "network",
      accent: "zinc",
      weight: scope === "player" ? 2 : lowClearGrassrootsWeight,
    },
    {
      id: "setter-cert",
      tier: "free",
      title: "Course Setter Certification",
      subtitle: "Design & validate official courses and challenges worldwide",
      href: appendPromoUtm(CONFIG.LINKS.SKOOL, "setter-cert", scope),
      icon: "waypoints",
      accent: "emerald",
      weight: scope === "spot" ? lowClearGrassrootsWeight : 1,
    },
    {
      id: "speed-run",
      tier: "free",
      title: "Apex Speed Run",
      subtitle:
        spot?.track === "speed"
          ? "See live times & world records for this course"
          : "Compete on timed parkour courses worldwide",
      href: speedHref,
      icon: "gauge",
      accent: "orange",
      weight: 1,
    },
    {
      id: "skill-run",
      tier: "free",
      title: "Apex Skill Run",
      subtitle:
        spot?.track === "skill"
          ? "See sends & difficulty rating for this challenge"
          : "Test precision on 100-level skill challenges",
      href: skillHref,
      icon: "zap",
      accent: "blue",
      weight: 1,
    },
    {
      id: "apex-substack",
      tier: "free",
      title: "Apex Movement Substack",
      subtitle: "Essays on parkour craft, coaching systems & open-world design",
      href: appendPromoUtm(CONFIG.LINKS.SUBSTACK, "apex-substack", scope),
      icon: "book-open",
      accent: "orange",
      weight: 1,
    },
    {
      id: "apex-youtube",
      tier: "free",
      title: "Apex Movement YouTube",
      subtitle: "Tutorials, course breakdowns & verified movement studies",
      href: appendPromoUtm(CONFIG.LINKS.YOUTUBE, "apex-youtube", scope),
      icon: "play",
      accent: "zinc",
      weight: 1,
    },

    // --- PAID / COMMERCIAL POOL (Strictly blocked on personal profiles) ---
    {
      id: "coach-mentorship",
      tier: "paid",
      title: "Apex Method Mentorship",
      subtitle: "Turn parkour craft into coaching systems & income",
      href: appendPromoUtm(
        buildSisterAppUrl(CONFIG.LINKS.COACH_MENTORSHIP, { theme, forwardUtms: false }),
        "coach-mentorship",
        scope,
      ),
      icon: "trending-up",
      accent: "amber",
      weight: isCoachesSurface ? 3 : 2,
    },
    {
      id: "apex-denver",
      tier: "paid",
      title: "Apex Denver",
      subtitle: "Train at the flagship Apex gym in Colorado",
      href: appendPromoUtm(CONFIG.LINKS.DENVER, "apex-denver", scope),
      icon: "building",
      accent: "emerald",
      weight: coloradoBoost ? 3 : 1,
    },
    {
      id: "apex-merch",
      tier: "paid",
      title: "Apex Movement Gear",
      subtitle: "Official Apex apparel & training essentials",
      href: appendPromoUtm(CONFIG.LINKS.SHOP, "apex-merch", scope),
      icon: "shopping-bag",
      accent: "zinc",
      weight: 1,
    },
    {
      id: "apex-co",
      tier: "paid",
      title: "Apex Movement CO",
      subtitle: "Coaching mentorship & the full Apex ecosystem",
      href: appendPromoUtm(
        buildSisterAppUrl(CONFIG.LINKS.HQ, { theme, forwardUtms: false }),
        "apex-co",
        scope,
      ),
      icon: "compass",
      accent: "zinc",
      weight: 1,
    },
  ];

  return catalog.filter((item) => {
    // Hard policy gate: personal athlete/setter/coach profiles are strictly FREE-ONLY
    // (`verify-progress`, `parkour-skool`, and `setter-cert` for non-setters)
    if (scope === "player") {
      if (item.tier !== "free") return false;
      if (
        item.id === "speed-run" ||
        item.id === "skill-run" ||
        item.id === "apex-substack" ||
        item.id === "apex-youtube"
      ) {
        return false;
      }
      if (item.id === "setter-cert" && isCertifiedSetter) return false;
      return true;
    }

    // Geo-target & self-exclude Apex Denver
    if (item.id === "apex-denver" && !denverAllowed) {
      return false;
    }

    // Spot drawer already has top primary "Open Apex Speed/Skill Run" and "Verify run" CTAs
    if (scope === "spot") {
      if (item.id === "verify-progress") return false;
      if (spot?.track === "speed" && item.id === "speed-run") return false;
      if (spot?.track === "skill" && item.id === "skill-run") return false;
      return true;
    }

    return true;
  });
}

let lastShownPromoId: PromoId | null = null;
let seenPromoIdsByScope: Record<PromoScope, PromoId[]> = {
  player: [],
  spot: [],
  page: [],
};

function readSeenPromos(scope: PromoScope): PromoId[] {
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(PROMO_SEEN_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<Record<PromoScope, unknown>>;
      const list = parsed?.[scope];
      if (!Array.isArray(list)) return [];
      return list.filter((x): x is PromoId => typeof x === "string");
    } catch {
      return seenPromoIdsByScope[scope] || [];
    }
  }
  return seenPromoIdsByScope[scope] || [];
}

function writeSeenPromos(scope: PromoScope, ids: PromoId[]): void {
  seenPromoIdsByScope[scope] = [...ids];
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(PROMO_SEEN_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const nextObj = parsed && typeof parsed === "object" ? { ...parsed, [scope]: ids } : { [scope]: ids };
      window.sessionStorage.setItem(PROMO_SEEN_STORAGE_KEY, JSON.stringify(nextObj));
    } catch {
      // Ignore sessionStorage quota or private-mode errors
    }
  }
}

export function resetLastShownPromo(): void {
  lastShownPromoId = null;
  seenPromoIdsByScope = {
    player: [],
    spot: [],
    page: [],
  };
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(PROMO_SEEN_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage errors
    }
  }
}

export function pickRandomPromo(
  ctx: PromoContext,
  options?: {
    excludeId?: PromoId | null;
    rng?: () => number;
    rememberSelection?: boolean;
  },
): ResolvedPromoItem {
  const eligible = getEligiblePromos(ctx);
  if (eligible.length === 0) {
    throw new Error(`No eligible promos configured for scope "${ctx.scope}"`);
  }

  let pool: ResolvedPromoItem[];
  let nextSeenBase: PromoId[] | null = null;

  if (options && "excludeId" in options) {
    pool =
      eligible.length > 1 && options.excludeId
        ? eligible.filter((item) => item.id !== options.excludeId)
        : eligible;
  } else {
    const seenList = readSeenPromos(ctx.scope);
    const seenSet = new Set<PromoId>(seenList);
    const unseen = eligible.filter((item) => !seenSet.has(item.id));
    if (unseen.length > 0) {
      pool = unseen;
      nextSeenBase = seenList;
    } else {
      pool =
        eligible.length > 1 && lastShownPromoId
          ? eligible.filter((item) => item.id !== lastShownPromoId)
          : eligible;
      nextSeenBase = [];
    }
  }

  const totalWeight = pool.reduce((sum, item) => sum + Math.max(1, item.weight), 0);
  const rand = options?.rng
    ? options.rng()
    : typeof window === "undefined"
      ? 0
      : Math.random();

  let threshold = Math.max(0, Math.min(0.999999, rand)) * totalWeight;
  let chosen = pool[pool.length - 1];
  for (const item of pool) {
    threshold -= Math.max(1, item.weight);
    if (threshold < 0) {
      chosen = item;
      break;
    }
  }

  if (options?.rememberSelection !== false) {
    lastShownPromoId = chosen.id;
    const base = nextSeenBase ?? readSeenPromos(ctx.scope);
    const updated = base.includes(chosen.id) ? base : [...base, chosen.id];
    writeSeenPromos(ctx.scope, updated);
  }

  return chosen;
}
