import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronUp } from "lucide-react";
import { buildAthleteLocations, buildSetterLocations, cn } from "../../lib/apw-utils";
import { useDataStore } from "../../store/useDataStore";
import type { RunLog, SetterCourseLog } from "../../types";

interface APWLocationsCardProps {
  athleteSlug: string;
  runs: RunLog[];
  countries: string[];
  cities: string[];
  homeCountry?: string;
  setterCourses?: SetterCourseLog[];
  setterCountries?: string[];
  setterCities?: string[];
  hasRuns?: boolean;
  hasSets?: boolean;
  onInspectLocation: (filter: {
    country?: string;
    city?: string;
    source?: "runs" | "sets";
  }) => void;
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
  homeCountry,
  setterCourses,
  setterCountries = [],
  setterCities = [],
  hasRuns = false,
  hasSets = false,
  onInspectLocation,
}) => {
  const spots = useDataStore((s) => s.spots);

  const effectiveRunCountries = useMemo(
    () => (countries.length > 0 ? countries : homeCountry ? [homeCountry] : []),
    [countries, homeCountry],
  );

  const runSummary = useMemo(
    () => buildAthleteLocations(runs, effectiveRunCountries, cities),
    [runs, effectiveRunCountries, cities],
  );

  const setterSummary = useMemo(
    () =>
      hasSets
        ? buildSetterLocations(
            setterCourses || [],
            spots,
            athleteSlug,
            setterCountries,
            setterCities,
          )
        : null,
    [hasSets, setterCourses, spots, athleteSlug, setterCountries, setterCities],
  );

  const hasRunLocations =
    (hasRuns || runs.length > 0 || countries.length > 0 || cities.length > 0 || Boolean(homeCountry)) &&
    (runSummary.totalCountries > 0 || runSummary.totalCities > 0);
  const hasSetterLocations = Boolean(
    setterSummary && (setterSummary.totalCountries > 0 || setterSummary.totalCities > 0),
  );
  const canSwitchMode = hasRunLocations && hasSetterLocations && hasRuns && hasSets;

  const defaultMode: "runs" | "sets" =
    hasRunLocations && (hasRuns || !hasSetterLocations) ? "runs" : "sets";

  const [mode, setMode] = useState<"runs" | "sets">(defaultMode);
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    setMode(defaultMode);
    setSelectedCountry(null);
    setIsExpanded(false);
  }, [athleteSlug, defaultMode]);

  const activeMode: "runs" | "sets" =
    mode === "sets" && hasSetterLocations
      ? "sets"
      : mode === "runs" && hasRunLocations
        ? "runs"
        : defaultMode;

  const isSetterView = activeMode === "sets" && hasSetterLocations;
  const summary = isSetterView && setterSummary ? setterSummary : runSummary;

  if (summary.totalCountries === 0 && summary.totalCities === 0) {
    return null;
  }

  const unitSingular = isSetterView ? "set" : "clip";
  const unitPlural = isSetterView ? "sets" : "clips";

  const showDistinctHomeCountry =
    !isSetterView &&
    !summary.isFallback &&
    Boolean(homeCountry) &&
    !summary.countries.some((c) => c.country.toLowerCase() === homeCountry!.toLowerCase());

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

  const handleSwitchMode = (nextMode: "runs" | "sets") => {
    if (nextMode === activeMode) return;
    setMode(nextMode);
    setSelectedCountry(null);
    setIsExpanded(false);
  };

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/40 p-4 sm:p-5 space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600 dark:text-zinc-400">
            {isSetterView
              ? "Set Locations"
              : summary.isFallback
                ? "Home Region"
                : "Locations Logged"}
          </h3>
          {canSwitchMode && (
            <div
              role="tablist"
              aria-label="Location ledger source"
              className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-zinc-900/80"
            >
              {(["runs", "sets"] as const).map((tab) => {
                const active = activeMode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSwitchMode(tab)}
                    className={cn(
                      "min-h-[44px] sm:min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white",
                    )}
                  >
                    {tab === "runs" ? "Runs" : "Sets"}
                  </button>
                );
              })}
            </div>
          )}
          {showDistinctHomeCountry && homeCountry && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-zinc-200/70 dark:bg-white/[0.07] text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
              Home: {homeCountry}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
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

      {/* Country Passport Stamps (multi-country athletes / setters) */}
      {hasMultipleCountries && (
        <div
          className="grid grid-cols-2 gap-1.5"
          role="group"
          aria-label={
            summary.isFallback
              ? isSetterView
                ? "Countries with set courses"
                : "Logged countries"
              : isSetterView
                ? "Filter set cities by country"
                : "Filter logged cities by country"
          }
        >
          {summary.countries.map((entry) => {
            if (summary.isFallback && !isSetterView) {
              return (
                <span
                  key={entry.country}
                  className="w-full min-w-0 inline-flex items-center justify-between gap-2 min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white/75 dark:bg-white/[0.03] text-xs text-zinc-700 dark:text-zinc-300"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0 overflow-hidden">
                    {entry.flag && (
                      <span className="emoji-font text-sm leading-none shrink-0" aria-hidden="true">
                        {entry.flag}
                      </span>
                    )}
                    <span className="truncate">{entry.country}</span>
                  </span>
                </span>
              );
            }

            if (summary.isFallback && isSetterView) {
              return (
                <button
                  key={entry.country}
                  type="button"
                  onClick={() =>
                    onInspectLocation({ country: entry.country, source: "sets" })
                  }
                  className="w-full min-w-0 inline-flex items-center justify-between gap-2 min-h-[44px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white/75 dark:bg-white/[0.03] text-xs text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0 overflow-hidden">
                    {entry.flag && (
                      <span className="emoji-font text-sm leading-none shrink-0" aria-hidden="true">
                        {entry.flag}
                      </span>
                    )}
                    <span className="truncate">{entry.country}</span>
                  </span>
                </button>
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
                  "w-full min-w-0 inline-flex items-center justify-between gap-2 min-h-[44px] px-3 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer",
                  isSelected
                    ? "border-zinc-900 dark:border-white bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold"
                    : "border-zinc-200 dark:border-white/10 bg-white/75 dark:bg-white/[0.03] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08]",
                )}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 overflow-hidden">
                  {entry.flag && (
                    <span className="emoji-font text-sm leading-none shrink-0" aria-hidden="true">
                      {entry.flag}
                    </span>
                  )}
                  <span className="truncate">{entry.country}</span>
                </span>
                {entry.runCount > 0 && (
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums shrink-0",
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

      {/* Selected Country Context Strip */}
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
                  {activeCountrySummary.runCount === 1 ? unitSingular : unitPlural}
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
                onClick={() =>
                  onInspectLocation({
                    country: activeCountrySummary.country,
                    source: isSetterView ? "sets" : "runs",
                  })
                }
                className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{isSetterView ? "View on map" : "View clips"}</span>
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
              const isInteractive = !summary.isFallback || isSetterView;
              const tooltip = isSetterView
                ? `View spots set in ${entry.city}${entry.country ? `, ${entry.country}` : ""}${
                    !summary.isFallback && entry.runCount > 0
                      ? ` — ${entry.runCount} ${entry.runCount === 1 ? "set" : "sets"}`
                      : ""
                  }${cityYears ? ` (${cityYears})` : ""} on map`
                : summary.isFallback
                  ? entry.city
                  : `${entry.city}${entry.country ? `, ${entry.country}` : ""} — ${entry.runCount} ${
                      entry.runCount === 1 ? "clip" : "clips"
                    }${cityYears ? ` (${cityYears})` : ""}`;

              if (!isInteractive) {
                return (
                  <div
                    key={`${entry.country}-${entry.city}`}
                    title={tooltip}
                    className="min-h-[44px] px-2 -mx-2 rounded-lg flex items-center justify-between gap-2 text-left min-w-0"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        {entry.city}
                      </span>
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={`${entry.country}-${entry.city}`}
                  type="button"
                  title={tooltip}
                  onClick={() =>
                    onInspectLocation({
                      city: entry.city,
                      ...(entry.country ? { country: entry.country } : {}),
                      source: isSetterView ? "sets" : "runs",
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
                    <span className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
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
              className="w-full min-h-[44px] mt-1 rounded-xl border border-zinc-200/80 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.05] inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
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
