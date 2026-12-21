import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Compass,
  Dumbbell,
  Flame,
  Gauge,
  MapPin,
  Network,
  Play,
  ShoppingBag,
  TrendingUp,
  Upload,
  Waypoints,
  Zap,
} from "lucide-react";
import { cn } from "../../lib/cn";
import {
  getEligiblePromos,
  pickRandomPromo,
  type PromoAccent,
  type PromoIcon,
  type PromoId,
  type PromoPageKind,
  type PromoScope,
  type PromoSpotContext,
} from "../../lib/promo-policy";
import { loadCoarseHomeAnchor } from "../views/map/map-utils";
import { useAppStore } from "../../store/useAppStore";

export interface CompactPromoFooterProps {
  scope: PromoScope;
  entityKey?: string;
  pageKind?: PromoPageKind;
  entityName?: string;
  entityCountry?: string;
  entityState?: string;
  entityLocation?: string;
  spot?: PromoSpotContext;
  isCertifiedSetter?: boolean;
  onSubmitClick?: () => void;
  className?: string;
}

const PROMO_ICON_MAP: Record<PromoIcon, React.ReactNode> = {
  upload: <Upload className="w-4 h-4" aria-hidden="true" />,
  network: <Network className="w-4 h-4" aria-hidden="true" />,
  waypoints: <Waypoints className="w-4 h-4" aria-hidden="true" />,
  "map-pin": <MapPin className="w-4 h-4" aria-hidden="true" />,
  gauge: <Gauge className="w-4 h-4" aria-hidden="true" />,
  zap: <Zap className="w-4 h-4" aria-hidden="true" />,
  flame: <Flame className="w-4 h-4" aria-hidden="true" />,
  "trending-up": <TrendingUp className="w-4 h-4" aria-hidden="true" />,
  building: <Building2 className="w-4 h-4" aria-hidden="true" />,
  dumbbell: <Dumbbell className="w-4 h-4" aria-hidden="true" />,
  "shopping-bag": <ShoppingBag className="w-4 h-4" aria-hidden="true" />,
  compass: <Compass className="w-4 h-4" aria-hidden="true" />,
  "book-open": <BookOpen className="w-4 h-4" aria-hidden="true" />,
  play: <Play className="w-4 h-4" aria-hidden="true" />,
};

const PROMO_ACCENT_STYLES: Record<PromoAccent, { badge: string; hover: string }> = {
  zinc: {
    badge: "bg-zinc-200/75 text-zinc-800 dark:bg-white/[0.08] dark:text-zinc-200",
    hover: "hover:border-zinc-400/80 dark:hover:border-white/25",
  },
  blue: {
    badge: "bg-blue-500/12 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400",
    hover: "hover:border-blue-500/40 dark:hover:border-blue-400/35",
  },
  purple: {
    badge: "bg-purple-500/12 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400",
    hover: "hover:border-purple-500/40 dark:hover:border-purple-400/35",
  },
  orange: {
    badge: "bg-orange-500/12 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400",
    hover: "hover:border-orange-500/40 dark:hover:border-orange-400/35",
  },
  emerald: {
    badge: "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
    hover: "hover:border-emerald-500/40 dark:hover:border-emerald-400/35",
  },
  amber: {
    badge: "bg-amber-500/15 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
    hover: "hover:border-amber-500/45 dark:hover:border-amber-400/40",
  },
  sky: {
    badge: "bg-sky-500/12 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400",
    hover: "hover:border-sky-500/40 dark:hover:border-sky-400/35",
  },
};

const CompactPromoFooterInner: React.FC<Omit<CompactPromoFooterProps, "entityKey">> = React.memo(
  ({
    scope,
    pageKind,
    entityName,
    entityCountry,
    entityState,
    entityLocation,
    spot,
    isCertifiedSetter,
    onSubmitClick,
    className,
  }) => {
    const theme = useAppStore((s) => s.theme);
    const userLocation = useAppStore((s) => s.userLocation);
    const openSubmitModal = useAppStore((s) => s.openSubmitModal);
    const effectiveUserLocation = useMemo(
      () => userLocation ?? loadCoarseHomeAnchor(),
      [userLocation],
    );

    const [chosenId] = useState<PromoId>(
      () =>
        pickRandomPromo({
          scope,
          theme,
          pageKind,
          entityName,
          entityCountry,
          entityState,
          entityLocation,
          spot,
          userLocation: effectiveUserLocation,
          isCertifiedSetter,
        }).id,
    );

    const promo = useMemo(() => {
      const eligible = getEligiblePromos({
        scope,
        theme,
        pageKind,
        entityName,
        entityCountry,
        entityState,
        entityLocation,
        spot,
        userLocation: effectiveUserLocation,
        isCertifiedSetter,
      });
      return eligible.find((p) => p.id === chosenId) || eligible[0];
    }, [
      chosenId,
      scope,
      theme,
      pageKind,
      entityName,
      entityCountry,
      entityState,
      entityLocation,
      spot,
      effectiveUserLocation,
      isCertifiedSetter,
    ]);

    if (!promo) return null;

    const accent = PROMO_ACCENT_STYLES[promo.accent];
    const baseClasses = cn(
      "w-full min-h-[56px] px-4 py-3 rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-zinc-900/40 flex items-center justify-between gap-3 transition-colors group text-left outline-none focus-visible:ring-2 focus-visible:ring-zinc-950/30 dark:focus-visible:ring-white/30",
      accent.hover,
      className,
    );

    const innerContent = (
      <>
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
              accent.badge,
            )}
          >
            {PROMO_ICON_MAP[promo.icon]}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-display text-xs font-bold uppercase tracking-tight text-zinc-950 dark:text-zinc-100 truncate">
              {promo.title}
            </span>
            <span className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
              {promo.subtitle}
            </span>
          </div>
        </div>
        <ArrowUpRight
          className="w-4 h-4 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-white group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
          aria-hidden="true"
        />
      </>
    );

    if (promo.action === "submit") {
      return (
        <button
          type="button"
          onClick={() => {
            if (onSubmitClick) {
              onSubmitClick();
            } else {
              openSubmitModal(null);
            }
          }}
          className={cn(baseClasses, "cursor-pointer")}
        >
          {innerContent}
        </button>
      );
    }

    const href = promo.href || "#";
    const isMailto = href.startsWith("mailto:");
    return (
      <a
        href={href}
        target={isMailto ? undefined : "_blank"}
        rel={isMailto ? undefined : "noopener noreferrer"}
        className={baseClasses}
      >
        {innerContent}
      </a>
    );
  },
);

CompactPromoFooterInner.displayName = "CompactPromoFooterInner";

export const CompactPromoFooter: React.FC<CompactPromoFooterProps> = React.memo(
  ({ entityKey, ...rest }) => {
    const rotationKey = `${rest.scope}|${rest.pageKind || ""}|${entityKey || ""}`;
    return <CompactPromoFooterInner key={rotationKey} {...rest} />;
  },
);

CompactPromoFooter.displayName = "CompactPromoFooter";
