import { beforeEach, describe, expect, it, vi } from "vitest";
import { UTM_STORAGE_KEY, captureIncomingUtmParams } from "../apw-utils";
import {
  appendPromoUtm,
  getEligiblePromos,
  isColoradoOrNearDenver,
  isDenverEligible,
  pickRandomPromo,
  resetLastShownPromo,
  type PromoContext,
} from "../promo-policy";

describe("APW promo & commercialization policy", () => {
  beforeEach(() => {
    resetLastShownPromo();
  });

  it("strictly restricts personal profiles (scope='player') to free-only items and excludes sister run apps", () => {
    const promos = getEligiblePromos({
      scope: "player",
      theme: "dark",
      entityName: "Jordan Vance",
      entityCountry: "United States",
      entityState: "Colorado",
      userLocation: { lat: 39.7392, lng: -104.9903 },
      isCertifiedSetter: false,
    });

    expect(promos.length).toBeGreaterThan(0);
    expect(promos.every((p) => p.tier === "free")).toBe(true);
    const ids = promos.map((p) => p.id);
    expect(ids).toContain("verify-progress");
    expect(ids).toContain("parkour-skool");
    expect(ids).toContain("setter-cert");
    expect(ids).not.toContain("speed-run");
    expect(ids).not.toContain("skill-run");
    expect(ids).not.toContain("coach-mentorship");
    expect(ids).not.toContain("apex-denver");
    expect(ids).not.toContain("apex-merch");
    expect(ids).not.toContain("apex-co");
  });

  it("hides Course Setter Certification on profiles of athletes who already have sets", () => {
    const promos = getEligiblePromos({
      scope: "player",
      theme: "light",
      isCertifiedSetter: true,
    });

    const ids = promos.map((p) => p.id);
    expect(ids).not.toContain("setter-cert");
    expect(ids).toEqual(["verify-progress", "parkour-skool"]);
  });

  it("allows commercial pool on spots while excluding verify-progress and the matching track's sister app", () => {
    const speedSpotPromos = getEligiblePromos({
      scope: "spot",
      theme: "dark",
      entityName: "Civic Center Sprint",
      entityCountry: "United States",
      entityState: "Colorado",
      spot: { name: "Civic Center Sprint", track: "speed" },
    });

    const speedIds = speedSpotPromos.map((p) => p.id);
    expect(speedIds).not.toContain("verify-progress");
    expect(speedIds).not.toContain("speed-run");
    expect(speedIds).toContain("skill-run");
    expect(speedIds).toContain("coach-mentorship");
    expect(speedIds).toContain("apex-denver");
    expect(speedIds).toContain("apex-merch");
    expect(speedIds).toContain("apex-co");

    const skillSpotPromos = getEligiblePromos({
      scope: "spot",
      theme: "dark",
      entityName: "Boulder Tech Rail",
      entityCountry: "United States",
      entityState: "Colorado",
      spot: { name: "Boulder Tech Rail", track: "skill" },
    });

    const skillIds = skillSpotPromos.map((p) => p.id);
    expect(skillIds).not.toContain("skill-run");
    expect(skillIds).toContain("speed-run");
  });

  it("gives Apex Method Mentorship 3x weight on Coaches leaderboard and 2x weight on other commercialized pages", () => {
    const coachesPromos = getEligiblePromos({
      scope: "page",
      pageKind: "coaches",
      theme: "dark",
    });
    const homePromos = getEligiblePromos({
      scope: "page",
      pageKind: "home",
      theme: "dark",
    });

    const mentorshipOnCoaches = coachesPromos.find((p) => p.id === "coach-mentorship");
    expect(mentorshipOnCoaches?.title).toBe("Apex Method Mentorship");
    expect(mentorshipOnCoaches?.weight).toBe(3);
    expect(mentorshipOnCoaches?.href).toContain("https://apexmovement.co/coach");
    expect(homePromos.find((p) => p.id === "coach-mentorship")?.weight).toBe(2);
  });

  it("geo-targets Apex Denver: 3x weight in Colorado / near Denver GPS, excluded outside US and on Apex Denver itself", () => {
    const coloradoCtx: PromoContext = {
      scope: "spot",
      theme: "dark",
      entityName: "Downtown Plaza",
      entityCountry: "United States",
      entityState: "CO",
    };
    expect(isColoradoOrNearDenver(coloradoCtx)).toBe(true);
    expect(isDenverEligible(coloradoCtx)).toBe(true);
    expect(getEligiblePromos(coloradoCtx).find((p) => p.id === "apex-denver")?.weight).toBe(3);

    const boulderGpsCtx: PromoContext = {
      scope: "page",
      pageKind: "home",
      theme: "dark",
      userLocation: { lat: 40.015, lng: -105.2705 },
    };
    expect(isColoradoOrNearDenver(boulderGpsCtx)).toBe(true);
    expect(getEligiblePromos(boulderGpsCtx).find((p) => p.id === "apex-denver")?.weight).toBe(3);

    const parisCtx: PromoContext = {
      scope: "spot",
      theme: "dark",
      entityName: "Dame du Lac",
      entityCountry: "France",
      entityLocation: "Evry, France",
    };
    expect(isColoradoOrNearDenver(parisCtx)).toBe(false);
    expect(isDenverEligible(parisCtx)).toBe(false);
    expect(getEligiblePromos(parisCtx).some((p) => p.id === "apex-denver")).toBe(false);

    const selfEntityCtx: PromoContext = {
      scope: "spot",
      theme: "dark",
      entityName: "Apex Denver Main Floor",
      entityCountry: "United States",
      entityState: "Colorado",
    };
    expect(isDenverEligible(selfEntityCtx)).toBe(false);
    expect(getEligiblePromos(selfEntityCtx).some((p) => p.id === "apex-denver")).toBe(false);
  });

  it("appends standardized UTM attribution parameters and prevents stored session UTMs from overwriting promo utm_source", () => {
    const out = appendPromoUtm(
      "https://apexmovement.co/coach?theme=dark",
      "coach-mentorship",
      "page",
    );
    const parsed = new URL(out);
    expect(parsed.searchParams.get("theme")).toBe("dark");
    expect(parsed.searchParams.get("utm_source")).toBe("apexparkourworld");
    expect(parsed.searchParams.get("utm_medium")).toBe("promo_footer");
    expect(parsed.searchParams.get("utm_campaign")).toBe("coach-mentorship");
    expect(parsed.searchParams.get("utm_content")).toBe("page");

    const store = new Map<string, string>();
    const sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
    try {
      vi.stubGlobal("window", {
        sessionStorage,
        location: { search: "?utm_source=instagram&utm_medium=bio&utm_campaign=launch" },
      });
      captureIncomingUtmParams();
      expect(store.get(UTM_STORAGE_KEY)).toBeTruthy();

      const promos = getEligiblePromos({
        scope: "page",
        pageKind: "coaches",
        theme: "dark",
      });
      for (const promo of promos) {
        if (!promo.href) continue;
        const url = new URL(promo.href);
        expect(url.searchParams.get("utm_source")).toBe("apexparkourworld");
        expect(url.searchParams.get("utm_medium")).toBe("promo_footer");
        expect(url.searchParams.get("utm_campaign")).toBe(promo.id);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("avoids back-to-back repeats across consecutive pickRandomPromo calls", () => {
    const ctx: PromoContext = {
      scope: "player",
      theme: "dark",
      isCertifiedSetter: true,
    };
    const first = pickRandomPromo(ctx, { rng: () => 0 });
    const second = pickRandomPromo(ctx, { rng: () => 0 });
    expect(first.id).not.toBe(second.id);
  });

  it("uses passive IANA timezone fallback for Apex Denver eligibility/weight and preserves aligned promo icons", () => {
    const londonPageCtx: PromoContext = {
      scope: "page",
      pageKind: "home",
      theme: "dark",
      timeZone: "Europe/London",
    };
    expect(isDenverEligible(londonPageCtx)).toBe(false);
    expect(getEligiblePromos(londonPageCtx).some((p) => p.id === "apex-denver")).toBe(false);

    const denverPageCtx: PromoContext = {
      scope: "page",
      pageKind: "home",
      theme: "dark",
      timeZone: "America/Denver",
    };
    expect(isColoradoOrNearDenver(denverPageCtx)).toBe(true);
    expect(isDenverEligible(denverPageCtx)).toBe(true);
    const denverPromo = getEligiblePromos(denverPageCtx).find((p) => p.id === "apex-denver");
    expect(denverPromo?.weight).toBe(3);
    expect(denverPromo?.icon).toBe("building");

    const nyPageCtx: PromoContext = {
      scope: "page",
      pageKind: "home",
      theme: "dark",
      timeZone: "America/New_York",
    };
    expect(isColoradoOrNearDenver(nyPageCtx)).toBe(false);
    expect(isDenverEligible(nyPageCtx)).toBe(true);
    expect(getEligiblePromos(nyPageCtx).find((p) => p.id === "apex-denver")?.weight).toBe(1);

    // Explicit non-US entity overrides Colorado browser timezone
    const franceEntityFromDenverTz: PromoContext = {
      scope: "spot",
      theme: "dark",
      entityName: "Lisses Plaza",
      entityCountry: "France",
      timeZone: "America/Denver",
    };
    expect(isDenverEligible(franceEntityFromDenverTz)).toBe(false);

    const playerPromos = getEligiblePromos({
      scope: "player",
      theme: "dark",
      isCertifiedSetter: false,
    });
    expect(playerPromos.find((p) => p.id === "setter-cert")?.icon).toBe("waypoints");
  });
});

