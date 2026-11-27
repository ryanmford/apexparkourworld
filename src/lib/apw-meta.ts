import type { Athlete } from "../types.ts";
import { formatCoachCredentials } from "./apw-utils.ts";

export interface PageMeta {
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  canonicalUrl: string;
}

export function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function describeAthlete(athlete: Athlete): string {
  const parts: string[] = [];
  if (athlete.totalRuns > 0) {
    const stylePart = athlete.styleLevel > 0 ? ` · Style Lvl ${athlete.styleLevel}` : "";
    parts.push(
      `Speed Lvl ${athlete.speedLevel} · Skill Lvl ${athlete.skillLevel}${stylePart} · ${athlete.totalRuns} total runs`,
    );
  }
  if (athlete.coaching) {
    parts.push(formatCoachCredentials(athlete.coaching, { includeInProgress: true }));
  }
  if (athlete.foundations?.earned) {
    parts.push("Foundations 26/26 Earned");
  }
  return (
    parts.join(" · ") ||
    `${athlete.name}'s verified public progression record on APEX PARKOUR WORLD.`
  );
}

export function injectMetaTags(template: string, meta: PageMeta): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeAlt = escapeHtml(meta.imageAlt);
  const safeUrl = escapeHtml(meta.canonicalUrl);

  return template
    .replace(/<title>.*?<\/title>/s, `<title>${safeTitle}</title>`)
    .replace(/<meta name="title"[^>]*>/i, `<meta name="title" content="${safeTitle}" />`)
    .replace(/<meta name="description"[^>]*>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${safeUrl}" />`)
    .replace(/<meta property="og:url"[^>]*>/i, `<meta property="og:url" content="${safeUrl}" />`)
    .replace(/<meta property="og:title"[^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(
      /<meta property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${safeDesc}" />`,
    )
    .replace(/<meta property="og:image"[^>]*>/i, `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta property="og:image:alt"[^>]*>/i, `<meta property="og:image:alt" content="${safeAlt}" />`)
    .replace(
      /<meta name="twitter:title"[^>]*>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`,
    )
    .replace(
      /<meta name="twitter:description"[^>]*>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`,
    )
    .replace(/<meta name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${safeImage}" />`)
    .replace(/<meta name="twitter:image:alt"[^>]*>/i, `<meta name="twitter:image:alt" content="${safeAlt}" />`);
}
