import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronUp } from "lucide-react";
import { buildAthleteLocations, cn } from "../../lib/apw-utils";
import type { RunLog } from "../../types";

interface APWLocationsCardProps {
  athleteSlug: string;
  runs: RunLog[];
  countries: string[];
  cities: string[];
  onInspectLocation: (filter: { country?: string; city?: string }) => void;
}

const DEFAULT_ALL_CITY_LIMIT = 12;
const DEFAULT_COUNTRY_CITY_LIMIT = 18;

const formatYearSpan = (firstDate?: string, lastDate?: string): string | null => {
  const firstYear = firstDate?.slice(0, 4);
  const lastYear = lastDate?.slice(0, 4);
  if (!firstYear && !lastYear) return null;
  if (firstYear && lastYear && firstYear !== lastYear) {
    return `${firstYear}–${lastYear}`;
  }
  return lastYear || firstYear || null;
};

export const APWLocationsCard: React.FC<APWLocationsCardProps> = ({
  athleteSlug,
  runs,
  countries,
  cities,
  onInspectLocation,
}) => {
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    setSelectedCountry(null);
    setIsExpanded(false);
  }, [athleteSlug]);

  const summary = useMemo(
    () => buildAthleteLocations(runs, countries, cities),
    [runs, countries, cities],
  );

  if (summary.totalCountries === 0 && summary.totalCities === 0) {
    return null;
  }

  const hasMultipleCountries = summary.countries.length > 1;
  const activeCountrySummary = selectedCountry
    ? summary.countries.find((c) => c.country === selectedCountry) || null
    : null;

  const activeCities =
    activeCountrySummary && !summary.isFallback ? activeCountrySummary.cities : summary.allCities;
  const cityLimit = activeCountrySummary ? DEFAULT_COUNTRY_CITY_LIMIT : DEFAULT_ALL_CITY_LIMIT;
  const visibleCities = isExpanded ? activeCities : activeCities.slice(0, cityLimit);
  const hiddenCityCount = Math.max(0, activeCities.length - visibleCities.length);
  const canToggleExpand = activeCities.length > cityLimit;
  const showCityFlags = hasMultipleCountries && !activeCountrySummary && !summary.isFallback;

  const singleCountry = summary.countries.length === 1 ? summary.countries[0] : null;
  const activeYearSpan = activeCountrySummary
    ? formatYearSpan(activeCountrySummary.firstDate, activeCountrySummary.lastDate)
    : singleCountry
      ? formatYearSpan(singleCountry.firstDate, singleCountry.lastDate)
      : null;

  const handleToggleCountry = (countryName: string) => {
    setIsExpanded(false);
    setSelectedCountry((prev) => (prev === countryName ? null : countryName));
  };

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
          Locations Logged
        </h3>
        <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          {singleCountry ? (
            <>
              {singleCountry.flag && (
                <span className="emoji-font text-xs leading-none" aria-hidden="true">
                  {singleCountry.flag}
                </span>
              )}
              <span className="font-sans font-medium text-zinc-700 dark:text-zinc-300">
                {singleCountry.country}
              </span>
              {summary.totalCities > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {summary.totalCities} {summary.totalCities === 1 ? "city" : "cities"}
                  </span>
                </>
              )}
              {activeYearSpan && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{activeYearSpan}</span>
                </>
              )}
            </>
          ) : (
            <>
              {summary.totalCountries > 0 && (
                <span>
                  {summary.totalCountries}{" "}
                  {summary.totalCountries === 1 ? "country" : "countries"}
                </span>
              )}
              {summary.totalCountries > 0 && summary.totalCities > 0 && (
                <span aria-hidden="true">·</span>
              )}
              {summary.totalCities > 0 && (
                <span>
                  {summary.totalCities} {summary.totalCities === 1 ? "city" : "cities"}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Country Passport Stamps (multi-country athletes) */}
      {hasMultipleCountries && (
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={summary.isFallback ? "Logged countries" : "Filter logged cities by country"}
        >
          {summary.countries.map((entry) => {
            if (summary.isFallback) {
              return (
                <span
                  key={entry.country}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white/75 dark:bg-white/[0.03] text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap"
                >
                  {entry.flag && (
                    <span className="emoji-font text-sm leading-none shrink-0" aria-hidden="true">
                      {entry.flag}
                    </span>
                  )}
                  <span>{entry.country}</span>
                </span>
              );
            }

            const isSelected = selectedCountry === entry.country;
            return (
              <button
                key={entry.country}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleToggleCountry(entry.country)}
                className={cn(
                  "inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-xl border text-xs transition-colors whitespace-nowrap cursor-pointer",
                  isSelected
                    ? "border-zinc-900 dark:border-white bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold"
                    : "border-zinc-200 dark:border-white/10 bg-white/75 dark:bg-white/[0.03] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08]",
                )}
              >
                {entry.flag && (
                  <span className="emoji-font text-sm leading-none shrink-0" aria-hidden="true">
                    {entry.flag}
                  </span>
                )}
                <span>{entry.country}</span>
                {entry.runCount > 0 && (
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      isSelected
                        ? "text-white/75 dark:text-zinc-950/70"
                        : "text-zinc-500 dark:text-zinc-400",
                    )}
                  >
                    {entry.runCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Country Memento Context Strip */}
      {activeCountrySummary && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/80 dark:border-white/[0.07] text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-zinc-600 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-zinc-100">
              {activeCountrySummary.flag && (
                <span className="emoji-font text-sm leading-none" aria-hidden="true">
                  {activeCountrySummary.flag}
                </span>
              )}
              <span>{activeCountrySummary.country}</span>
            </span>
            {!summary.isFallback && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeCountrySummary.runCount}{" "}
                  {activeCountrySummary.runCount === 1 ? "clip" : "clips"}
                </span>
                {activeCountrySummary.cityCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeCountrySummary.cityCount}{" "}
                      {activeCountrySummary.cityCount === 1 ? "city" : "cities"}
                    </span>
                  </>
                )}
                {activeYearSpan && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{activeYearSpan}</span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            {!summary.isFallback && (
              <button
                type="button"
                onClick={() => onInspectLocation({ country: activeCountrySummary.country })}
                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>View clips</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedCountry(null);
                setIsExpanded(false);
              }}
              className="inline-flex items-center min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap cursor-pointer"
            >
              All
            </button>
          </div>
        </div>
      )}

      {/* Ranked City Index */}
      {visibleCities.length > 0 && (
        <div
          className={cn(
            "space-y-2",
            hasMultipleCountries && !activeCountrySummary
              ? "pt-3 border-t border-zinc-200/80 dark:border-white/[0.07]"
              : "",
          )}
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-0.5">
            {visibleCities.map((entry) => {
              const cityYears = formatYearSpan(entry.firstDate, entry.lastDate);
              const tooltip = summary.isFallback
                ? `View clips in ${entry.city}`
                : `${entry.city}${entry.country ? `, ${entry.country}` : ""} — ${entry.runCount} ${
                    entry.runCount === 1 ? "clip" : "clips"
                  }${cityYears ? ` (${cityYears})` : ""}`;

              return (
                <button
                  key={`${entry.country}-${entry.city}`}
                  type="button"
                  title={tooltip}
                  onClick={() =>
                    onInspectLocation({
                      city: entry.city,
                      ...(entry.country ? { country: entry.country } : {}),
                    })
                  }
                  className="min-h-[44px] px-2 -mx-2 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer group min-w-0"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {showCityFlags && entry.flag && (
                      <span
                        className="emoji-font text-xs leading-none shrink-0 opacity-90"
                        aria-hidden="true"
                      >
                        {entry.flag}
                      </span>
                    )}
                    <span className="truncate text-xs sm:text-[13px] font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                      {entry.city}
                    </span>
                  </span>

                  {!summary.isFallback && entry.runCount > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-zinc-200 shrink-0 transition-colors">
                      {entry.runCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {canToggleExpand && (
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              aria-expanded={isExpanded}
              className="w-full min-h-[44px] mt-1 rounded-xl border border-zinc-200/80 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.05] inline-flex items-center justify-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
            >
              {isExpanded ? (
                <>
                  <span>Show top {cityLimit}</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>
                    Show all {activeCities.length} cities
                    {activeCountrySummary ? ` in ${activeCountrySummary.country}` : ""} (+
                    {hiddenCityCount})
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
