/**
 * Synthesizes a loop-proof parent history entry before React Router mounts when a user
 * cold-opens a deep-linked profile (`/players/:slug`, `/setters/:slug`, `/coaches/:slug`)
 * or spot (`/map/:spotSlug`, `/map?spot=...`) so Android System Back and iOS swipe-back
 * close the modal/drawer onto the parent directory/map instead of exiting the app.
 */

export interface ColdSeededRouteState {
  backgroundPath?: string;
  backgroundSearch?: string;
  openedInApp?: boolean;
  apwColdSeeded?: boolean;
  apwColdParent?: boolean;
}

export function resolveColdDeepLinkParentUrl(
  pathname: string,
  search: string,
  routerBasename = "/",
): { parentAppPath: string; parentSearch: string; parentFullUrl: string } | null {
  const cleanBase = routerBasename === "/" ? "" : routerBasename.replace(/\/+$/, "");
  let appPath = pathname;
  if (cleanBase && appPath.toLowerCase().startsWith(cleanBase.toLowerCase())) {
    appPath = appPath.slice(cleanBase.length) || "/";
  }

  const profileMatch = appPath.match(/^\/(players|setters|coaches)\/([^/]+)\/?$/i);
  if (profileMatch) {
    const parentAppPath = `/${profileMatch[1].toLowerCase()}`;
    return {
      parentAppPath,
      parentSearch: "",
      parentFullUrl: `${cleanBase}${parentAppPath}`,
    };
  }

  const mapSlugMatch = appPath.match(/^\/map\/([^/]+)\/?$/i);
  if (mapSlugMatch) {
    const params = new URLSearchParams(search);
    params.delete("spot");
    const qs = params.toString();
    const parentSearch = qs ? `?${qs}` : "";
    return {
      parentAppPath: "/map",
      parentSearch,
      parentFullUrl: `${cleanBase}/map${parentSearch}`,
    };
  }

  if (/^\/map\/?$/i.test(appPath) && search) {
    const params = new URLSearchParams(search);
    const rawSpot = params.get("spot")?.trim();
    if (rawSpot) {
      params.delete("spot");
      const qs = params.toString();
      const parentSearch = qs ? `?${qs}` : "";
      return {
        parentAppPath: "/map",
        parentSearch,
        parentFullUrl: `${cleanBase}/map${parentSearch}`,
      };
    }
  }

  return null;
}

export function seedColdDeepLinkParentHistory(routerBasename = "/"): boolean {
  if (typeof window === "undefined" || !window.history) return false;

  try {
    const rawState = window.history.state as
      | {
          idx?: number;
          apwColdSeeded?: boolean;
          apwColdParent?: boolean;
          usr?: ColdSeededRouteState | null;
        }
      | null;

    if (
      rawState &&
      (rawState.apwColdSeeded ||
        rawState.apwColdParent ||
        rawState.usr?.apwColdSeeded ||
        rawState.usr?.apwColdParent ||
        rawState.usr?.openedInApp ||
        (typeof rawState.idx === "number" && rawState.idx > 0))
    ) {
      return false;
    }

    const parent = resolveColdDeepLinkParentUrl(
      window.location.pathname,
      window.location.search,
      routerBasename,
    );
    if (!parent) return false;

    const childUrl = window.location.pathname + window.location.search + window.location.hash;
    window.history.replaceState(
      {
        usr: { apwColdParent: true } satisfies ColdSeededRouteState,
        key: "apw-cold-parent",
        idx: 0,
      },
      "",
      parent.parentFullUrl,
    );
    window.history.pushState(
      {
        usr: {
          backgroundPath: parent.parentAppPath,
          backgroundSearch: parent.parentSearch,
          openedInApp: true,
          apwColdSeeded: true,
        } satisfies ColdSeededRouteState,
        key: "apw-cold-child",
        idx: 1,
      },
      "",
      childUrl,
    );
    return true;
  } catch {
    return false;
  }
}
