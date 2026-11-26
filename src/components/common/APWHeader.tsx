import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Moon, Search, Sun, X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { APWGlobalSearch } from "./APWGlobalSearch";
import { PWAInstallButton } from "./PWAInstallButton";
import type { Athlete } from "../../types";

interface APWHeaderProps {
  onSelectAthlete: (athlete: Athlete, preferredSection?: "players" | "coaches") => void;
}

export const APWHeader: React.FC<APWHeaderProps> = ({ onSelectAthlete }) => {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const location = useLocation();

  const navLinks = [
    { to: "/home", label: "Home" },
    { to: "/players", label: "Players" },
    { to: "/coaches", label: "Coaches" },
    { to: "/hof", label: "Hall of Fame" },
  ];

  const isActive = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <header className="sticky top-0 z-[60] w-full border-b border-zinc-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-zinc-950/85 backdrop-blur-xl pt-[var(--safe-top)]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <Link
          to="/home"
          className="font-display font-bold tracking-tight text-sm sm:text-base uppercase text-zinc-950 dark:text-white whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
        >
          APEX PARKOUR WORLD
        </Link>

        {/* Zone 2: Desktop Nav */}
        <nav
          className="hidden md:flex items-center gap-6 shrink-0"
          aria-label="Primary"
        >
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`text-sm whitespace-nowrap shrink-0 transition-colors ${
                isActive(link.to)
                  ? "text-zinc-950 dark:text-white font-semibold"
                  : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* Zone 3: Search + Theme Toggle */}
        <div className="flex items-center gap-2 shrink-0 flex-1 md:flex-initial justify-end max-w-xs">
          <div className="hidden md:block w-56 lg:w-64">
            <APWGlobalSearch onSelectAthlete={onSelectAthlete} />
          </div>

          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label={mobileSearchOpen ? "Close search" : "Search public record"}
            className="md:hidden min-w-[44px] min-h-[44px] rounded-full border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
          >
            {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
          </button>

          <PWAInstallButton />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            className="min-w-[44px] min-h-[44px] rounded-full border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Collapsible Mobile Search Drawer (keeps default mobile header slim) */}
      {mobileSearchOpen && (
        <div className="md:hidden px-4 pb-3 border-t border-zinc-100 dark:border-white/[0.05] pt-2.5">
          <APWGlobalSearch
            autoFocus
            onSelectAthlete={(athlete, section) => {
              setMobileSearchOpen(false);
              onSelectAthlete(athlete, section);
            }}
          />
        </div>
      )}
    </header>
  );
};
