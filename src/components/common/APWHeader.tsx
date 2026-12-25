import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, Check, ChevronDown, Moon, Plus, Search, Sun } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import {
  CONFIG,
  buildSisterAppUrl,
  buildSisterAthleteUrl,
  buildSisterSpotUrl,
  cn,
  getSearchShortcutLabel,
  scrollToTopSmooth,
  withApwUtmSource,
} from "../../lib/apw-utils";
import { preloadRouteChunk, type PreloadableRouteKey } from "../../lib/route-preload";
import { PWAInstallButton } from "./PWAInstallButton";
import { ApexLogoMark } from "./SocialIcons";

interface APWHeaderProps {
  activeAthleteSlug?: string | null;
  activeAthleteName?: string | null;
  hasSpeedRuns?: boolean;
  hasSkillRuns?: boolean;
  hasSpeedSets?: boolean;
  hasSkillSets?: boolean;
  activeSpotName?: string | null;
  activeSpotTrack?: "speed" | "skill" | null;
}

export const APWHeader: React.FC<APWHeaderProps> = React.memo(
  ({
    activeAthleteSlug = null,
    activeAthleteName = null,
    hasSpeedRuns = false,
    hasSkillRuns = false,
    hasSpeedSets = false,
    hasSkillSets = false,
    activeSpotName = null,
    activeSpotTrack = null,
  }) => {
    const theme = useAppStore((s) => s.theme);
    const toggleTheme = useAppStore((s) => s.toggleTheme);
    const openSubmitModal = useAppStore((s) => s.openSubmitModal);
    const setSearchOpen = useAppStore((s) => s.setIsSearchOpen);
    const lastRankingsMode = useAppStore((s) => s.lastRankingsMode);
    const triggerMapReset = useAppStore((s) => s.triggerMapReset);
    const location = useLocation();
    const [switcherOpen, setSwitcherOpen] = useState(false);
    const switcherRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const shortcutLabel = useMemo(() => getSearchShortcutLabel(), []);

    useEffect(() => {
      setSwitcherOpen(false);
    }, [location.pathname]);

    useEffect(() => {
      if (!switcherOpen) return;
      const handlePointerDown = (e: PointerEvent) => {
        if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
          setSwitcherOpen(false);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          setSwitcherOpen(false);
          triggerRef.current?.focus();
          return;
        }
        if (!menuRef.current) return;
        const items = Array.from(
          menuRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]'),
        );
        if (items.length === 0) return;
        const currentIdx = items.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          items[(currentIdx + 1) % items.length]?.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          items[currentIdx <= 0 ? items.length - 1 : currentIdx - 1]?.focus();
        } else if (e.key === "Home") {
          e.preventDefault();
          items[0]?.focus();
        } else if (e.key === "End") {
          e.preventDefault();
          items[items.length - 1]?.focus();
        }
      };
      document.addEventListener("pointerdown", handlePointerDown);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("pointerdown", handlePointerDown);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [switcherOpen]);

    const navLinks = useMemo(
      () => [
        {
          key: "home",
          to: "/",
          label: "Home",
          match: (p: string) => p === "/" || p === "/home" || p.startsWith("/home/"),
        },
        {
          key: "map",
          to: "/map",
          label: "Map",
          match: (p: string) => p === "/map" || p.startsWith("/map/"),
        },
        {
          key: "rankings",
          to: `/${lastRankingsMode}`,
          label: "Rankings",
          match: (p: string) =>
            p.startsWith("/players") ||
            p.startsWith("/setters") ||
            p.startsWith("/coaches") ||
            p === "/hof" ||
            p.startsWith("/hof/"),
        },
      ],
      [lastRankingsMode],
    );

    const hqUrl = withApwUtmSource(
      buildSisterAppUrl(CONFIG.LINKS.HQ, { theme }),
      "app_switcher",
    );

    const speedAthleteLink = activeAthleteSlug
      ? buildSisterAthleteUrl("speed", activeAthleteSlug, {
          hasRuns: hasSpeedRuns,
          hasSets: hasSpeedSets,
          theme,
        })
      : null;
    const skillAthleteLink = activeAthleteSlug
      ? buildSisterAthleteUrl("skill", activeAthleteSlug, {
          hasRuns: hasSkillRuns,
          hasSets: hasSkillSets,
          theme,
        })
      : null;

    const speedSpotMatch = Boolean(activeSpotName && activeSpotTrack === "speed");
    const skillSpotMatch = Boolean(activeSpotName && activeSpotTrack === "skill");

    const speedRunUrl = withApwUtmSource(
      speedSpotMatch
        ? buildSisterSpotUrl({ name: activeSpotName!, track: "speed" }, theme)
        : speedAthleteLink?.url || buildSisterAppUrl(CONFIG.LINKS.SPEED_RUN, { theme }),
      "app_switcher",
    );

    const skillRunUrl = withApwUtmSource(
      skillSpotMatch
        ? buildSisterSpotUrl({ name: activeSpotName!, track: "skill" }, theme)
        : skillAthleteLink?.url || buildSisterAppUrl(CONFIG.LINKS.SKILL_RUN, { theme }),
      "app_switcher",
    );

    const speedContextHint = speedSpotMatch
      ? activeSpotName
      : speedAthleteLink && activeAthleteName
        ? activeAthleteName
        : null;

    const skillContextHint = skillSpotMatch
      ? activeSpotName
      : skillAthleteLink && activeAthleteName
        ? activeAthleteName
        : null;

    const speedBadgeLabel = speedSpotMatch
      ? "Course"
      : speedAthleteLink
        ? speedAthleteLink.kind === "setter"
          ? "Setter"
          : "Profile"
        : null;

    const skillBadgeLabel = skillSpotMatch
      ? "Challenge"
      : skillAthleteLink
        ? skillAthleteLink.kind === "setter"
          ? "Setter"
          : "Profile"
        : null;

    return (
      <header
        data-apw-no-page-zoom="true"
        className="sticky top-0 z-[60] w-full border-b border-zinc-200/80 dark:border-white/[0.07] bg-white/95 dark:bg-zinc-950/95 sm:bg-white/90 sm:dark:bg-zinc-950/85 sm:backdrop-blur-xl pt-[var(--safe-top)]"
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-[calc(3.5rem-1px)] sm:h-[calc(4rem-1px)] flex items-center justify-between gap-1.5 sm:gap-2 md:gap-3 lg:gap-6">
          {/* Zone 1: Brand Wordmark + Ecosystem Switcher */}
          <div ref={switcherRef} className="relative flex items-center gap-0.5 sm:gap-1.5 min-w-0">
            <Link
              to="/"
              onPointerEnter={() => preloadRouteChunk("home")}
              onTouchStart={() => preloadRouteChunk("home")}
              onClick={() => {
                if (location.pathname === "/" || location.pathname === "/home") {
                  scrollToTopSmooth();
                  if (
                    !location.search &&
                    typeof window !== "undefined" &&
                    window.scrollY < 40
                  ) {
                    useDataStore.getState().triggerRefresh();
                  }
                }
              }}
              aria-label="APEX PARKOUR WORLD Home"
              className="min-h-[44px] min-w-0 inline-flex items-center gap-1.5 min-[390px]:gap-2 sm:gap-2.5 text-zinc-950 dark:text-white hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 dark:focus-visible:ring-white rounded-lg"
            >
              <ApexLogoMark className="h-[18px] min-[390px]:h-5 sm:h-6 w-auto shrink-0 pointer-events-none" />
              <span className="font-display font-bold tracking-tight text-[12.5px] min-[390px]:text-[13.5px] sm:text-base uppercase truncate">
                APEX PARKOUR WORLD
              </span>
            </Link>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setSwitcherOpen((open) => !open)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && !switcherOpen) {
                  e.preventDefault();
                  setSwitcherOpen(true);
                  window.requestAnimationFrame(() => {
                    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
                  });
                }
              }}
              aria-label="Switch Apex app"
              aria-expanded={switcherOpen}
              aria-haspopup="menu"
              className={cn(
                "min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer shrink-0",
                switcherOpen
                  ? "bg-zinc-100 dark:bg-white/10 text-zinc-950 dark:text-white"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10",
              )}
            >
              <ChevronDown
                className={cn(
                  "w-4 h-4 transition-transform duration-150",
                  switcherOpen && "rotate-180",
                )}
              />
            </button>

            {switcherOpen && (
              <div
                ref={menuRef}
                role="menu"
                aria-label="Apex Apps"
                className="apw-dialog-in absolute left-0 top-full mt-2 w-64 rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 shadow-2xl p-1.5 z-[90]"
              >
                <div className="px-2.5 pt-1 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                  APEX APPS
                </div>

                <button
                  type="button"
                  role="menuitem"
                  aria-current="page"
                  onClick={() => setSwitcherOpen(false)}
                  className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-white/[0.08] flex items-center justify-between gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/30 dark:focus-visible:ring-white/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-1 h-4 rounded-full bg-zinc-950 dark:bg-white shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-display text-xs font-bold uppercase tracking-tight text-zinc-950 dark:text-white truncate">
                      APEX PARKOUR WORLD
                    </span>
                  </div>
                  <Check className="w-4 h-4 text-zinc-900 dark:text-white shrink-0" aria-hidden="true" />
                </button>

                <a
                  href={speedRunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setSwitcherOpen(false)}
                  className="mt-0.5 w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/30 dark:focus-visible:ring-white/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-1 h-4 rounded-full bg-[#f4792f] shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="block font-display text-xs font-bold uppercase tracking-tight text-zinc-950 dark:text-white truncate">
                        APEX SPEED RUN
                      </span>
                      {speedContextHint && (
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          Opens {speedContextHint}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {speedBadgeLabel && (
                      <span className="font-mono text-[10px] font-semibold text-orange-600 dark:text-orange-400">
                        {speedBadgeLabel}
                      </span>
                    )}
                    <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                  </span>
                </a>

                <a
                  href={skillRunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setSwitcherOpen(false)}
                  className="mt-0.5 w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/30 dark:focus-visible:ring-white/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-1 h-4 rounded-full bg-[#3b82f6] shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="block font-display text-xs font-bold uppercase tracking-tight text-zinc-950 dark:text-white truncate">
                        APEX SKILL RUN
                      </span>
                      {skillContextHint && (
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          Opens {skillContextHint}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {skillBadgeLabel && (
                      <span className="font-mono text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                        {skillBadgeLabel}
                      </span>
                    )}
                    <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                  </span>
                </a>

                <a
                  href={hqUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setSwitcherOpen(false)}
                  className="mt-0.5 w-full min-h-[44px] px-2.5 py-2 rounded-xl hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/30 dark:focus-visible:ring-white/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-1 h-4 rounded-full bg-zinc-400 dark:bg-zinc-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-display text-xs font-bold uppercase tracking-tight text-zinc-950 dark:text-white truncate">
                      APEX MOVEMENT CO
                    </span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>

          {/* Zone 2: Desktop Nav */}
          <nav className="hidden md:flex items-center gap-4 lg:gap-6 shrink-0" aria-label="Primary">
            {navLinks.map((link) => {
              const active = link.match(location.pathname);
              return (
                <Link
                  key={link.key}
                  to={link.to}
                  onPointerEnter={() => preloadRouteChunk(link.key as PreloadableRouteKey)}
                  onTouchStart={() => preloadRouteChunk(link.key as PreloadableRouteKey)}
                  onFocus={() => preloadRouteChunk(link.key as PreloadableRouteKey)}
                  onClick={(e) => {
                    if (active) {
                      if (link.key === "map") {
                        triggerMapReset();
                        if (location.pathname === "/map" && location.search === "") {
                          e.preventDefault();
                        }
                        return;
                      }
                      scrollToTopSmooth();
                      if (
                        location.pathname === link.to &&
                        !location.search &&
                        typeof window !== "undefined" &&
                        window.scrollY < 40
                      ) {
                        useDataStore.getState().triggerRefresh();
                      }
                    }
                  }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative min-h-[44px] inline-flex items-center text-sm whitespace-nowrap shrink-0 transition-colors",
                    active
                      ? "text-zinc-950 dark:text-white font-semibold"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white",
                  )}
                >
                  {link.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-zinc-950 dark:bg-white"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Search Trigger + Verify CTA + Install + Theme Toggle */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 justify-end">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={`Search APEX PARKOUR WORLD (${shortcutLabel})`}
              className="hidden md:inline-flex items-center justify-between gap-2.5 w-28 lg:w-64 min-h-[44px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-white/20 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium min-w-0 overflow-hidden">
                <Search className="w-4 h-4 shrink-0" />
                <span className="truncate lg:hidden">search...</span>
                <span className="hidden lg:inline truncate">search Apex Parkour World...</span>
              </span>
              <kbd
                aria-hidden="true"
                className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded-md border border-zinc-300 dark:border-white/15 bg-white/80 dark:bg-zinc-800/80 font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 shrink-0"
              >
                {shortcutLabel}
              </kbd>
            </button>

            <button
              type="button"
              onPointerEnter={() => preloadRouteChunk("submit")}
              onFocus={() => preloadRouteChunk("submit")}
              onClick={() => openSubmitModal(null)}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 active:scale-95 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Verify</span>
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/80 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>
    );
  },
);

APWHeader.displayName = "APWHeader";
