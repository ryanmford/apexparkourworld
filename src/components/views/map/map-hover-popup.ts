import { resolveVideoThumbnailUrl } from "../../../lib/video-embeds";
import type { SpotRecord } from "../../../types";
import { resolveSpotPreviewVideo } from "./map-utils";

export interface PinnedTrackTargetInfo {
  remaining: number;
  nextTierLabel: string;
  isMax: boolean;
}

export const createHoverPopupNode = (
  spot: SpotRecord,
  options: {
    stackCount: number;
    clearerCount: number;
    isCleared: boolean;
    hasPinnedAthlete: boolean;
    trackTarget?: PinnedTrackTargetInfo;
  },
): HTMLDivElement => {
  const { stackCount, clearerCount, isCleared, hasPinnedAthlete, trackTarget } = options;
  const root = document.createElement("div");
  root.className = "apw-map-popup-inner";

  const previewVideo = resolveSpotPreviewVideo(spot);
  const posterUrl = previewVideo ? resolveVideoThumbnailUrl(previewVideo.url) : null;
  if (posterUrl) {
    const posterWrap = document.createElement("div");
    posterWrap.className = "apw-map-popup-poster";
    const img = document.createElement("img");
    img.src = posterUrl;
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => {
      posterWrap.remove();
    };
    posterWrap.appendChild(img);
    root.appendChild(posterWrap);
  }

  const titleRow = document.createElement("div");
  titleRow.className = "apw-map-popup-title";

  const dot = document.createElement("span");
  dot.className =
    spot.track === "speed" ? "apw-map-popup-dot apw-dot-speed" : "apw-map-popup-dot apw-dot-skill";
  titleRow.appendChild(dot);

  const name = document.createElement("span");
  name.className = "apw-map-popup-name";
  name.textContent = spot.name;
  titleRow.appendChild(name);

  root.appendChild(titleRow);

  const sub = document.createElement("div");
  sub.className = "apw-map-popup-meta";
  const trackLabel = spot.track === "speed" ? "Speed" : "Skill";
  const loc = [spot.city, spot.country].filter(Boolean).join(", ");
  const metaParts = [trackLabel];
  if (loc) metaParts.push(loc);
  if (clearerCount > 0) {
    metaParts.push(`${clearerCount} ${clearerCount === 1 ? "clearer" : "clearers"}`);
  }
  sub.textContent = metaParts.join(" · ");
  root.appendChild(sub);

  if (hasPinnedAthlete) {
    const statusRow = document.createElement("div");
    if (isCleared) {
      statusRow.className = "apw-map-popup-status apw-status-cleared";
      statusRow.textContent = "Cleared";
    } else {
      statusRow.className =
        spot.track === "speed"
          ? "apw-map-popup-status apw-status-speed"
          : "apw-map-popup-status apw-status-skill";
      if (trackTarget && !trackTarget.isMax && trackTarget.remaining <= 3) {
        statusRow.textContent =
          trackTarget.remaining === 1
            ? `Uncleared · 1 ${trackLabel} to ${trackTarget.nextTierLabel}`
            : `Uncleared · ${trackTarget.remaining} ${trackLabel} to ${trackTarget.nextTierLabel}`;
      } else {
        statusRow.textContent = `Uncleared · +1 ${trackLabel} LVL`;
      }
    }
    root.appendChild(statusRow);
  }

  if (stackCount > 1) {
    const extra = stackCount - 1;
    const stackRow = document.createElement("div");
    stackRow.className = "apw-map-popup-stack";
    stackRow.textContent = `+${extra} more ${extra === 1 ? "spot" : "spots"} here · click to pick`;
    root.appendChild(stackRow);
  }

  return root;
};

export const createClusterHoverPopupNode = (options: {
  totalCount: number;
  speedCount: number;
  skillCount: number;
  clearedCount: number;
  hasPinnedAthlete: boolean;
}): HTMLDivElement => {
  const { totalCount, speedCount, skillCount, clearedCount, hasPinnedAthlete } = options;
  const root = document.createElement("div");
  root.className = "apw-map-popup-inner";

  const titleRow = document.createElement("div");
  titleRow.className = "apw-map-popup-title";

  if (speedCount > 0 && skillCount === 0) {
    const dot = document.createElement("span");
    dot.className = "apw-map-popup-dot apw-dot-speed";
    titleRow.appendChild(dot);
  } else if (skillCount > 0 && speedCount === 0) {
    const dot = document.createElement("span");
    dot.className = "apw-map-popup-dot apw-dot-skill";
    titleRow.appendChild(dot);
  }

  const label = document.createElement("span");
  label.className = "apw-map-popup-name";
  label.textContent = `${totalCount} ${totalCount === 1 ? "spot" : "spots"}`;
  titleRow.appendChild(label);
  root.appendChild(titleRow);

  const hasSingleDot = (speedCount > 0 && skillCount === 0) || (skillCount > 0 && speedCount === 0);
  const metaParts: string[] = [];
  if (speedCount > 0) metaParts.push(`${speedCount} Speed`);
  if (skillCount > 0) metaParts.push(`${skillCount} Skill`);
  if (metaParts.length > 0) {
    const sub = document.createElement("div");
    sub.className = hasSingleDot ? "apw-map-popup-meta" : "apw-map-popup-meta apw-popup-flush";
    sub.textContent = metaParts.join(" · ");
    root.appendChild(sub);
  }

  if (hasPinnedAthlete && clearedCount > 0) {
    const statusRow = document.createElement("div");
    statusRow.className = hasSingleDot
      ? "apw-map-popup-status apw-status-cleared"
      : "apw-map-popup-status apw-status-cleared apw-popup-flush";
    statusRow.textContent =
      clearedCount >= totalCount ? "All cleared" : `${clearedCount}/${totalCount} cleared`;
    root.appendChild(statusRow);
  }

  return root;
};

export const createUserLocationMarkerDom = (): {
  root: HTMLDivElement;
  povEl: HTMLDivElement;
} => {
  const root = document.createElement("div");
  root.className = "apw-user-marker";
  root.setAttribute("aria-hidden", "true");

  // Translucent Google Maps POV viewing direction cone
  const povEl = document.createElement("div");
  povEl.className = "apw-user-pov";

  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 84 84");
  svg.setAttribute("width", "84");
  svg.setAttribute("height", "84");

  const defs = document.createElementNS(svgNs, "defs");
  const grad = document.createElementNS(svgNs, "radialGradient");
  grad.setAttribute("id", "apw-user-pov-gradient");
  grad.setAttribute("cx", "42");
  grad.setAttribute("cy", "42");
  grad.setAttribute("r", "40");
  grad.setAttribute("gradientUnits", "userSpaceOnUse");

  const stops: Array<[string, string]> = [
    ["0%", "0.62"],
    ["42%", "0.28"],
    ["78%", "0.09"],
    ["100%", "0"],
  ];
  for (const [offset, opacity] of stops) {
    const stop = document.createElementNS(svgNs, "stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", "#4285F4");
    stop.setAttribute("stop-opacity", opacity);
    grad.appendChild(stop);
  }
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Symmetric 72-degree FOV cone pointing straight up (North at 0 deg)
  const beam = document.createElementNS(svgNs, "path");
  beam.setAttribute("d", "M 42 42 L 17.9 8.83 A 41 41 0 0 1 66.1 8.83 Z");
  beam.setAttribute("fill", "url(#apw-user-pov-gradient)");
  svg.appendChild(beam);

  povEl.appendChild(svg);
  root.appendChild(povEl);

  const pulseA = document.createElement("div");
  pulseA.className = "apw-user-pulse";
  root.appendChild(pulseA);

  const pulseB = document.createElement("div");
  pulseB.className = "apw-user-pulse apw-user-pulse-delay";
  root.appendChild(pulseB);

  const dot = document.createElement("div");
  dot.className = "apw-user-dot-core";
  root.appendChild(dot);

  return { root, povEl };
};
