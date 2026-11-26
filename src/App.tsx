import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ThemeContext } from "./theme-context";
import { useAppStore } from "./store/useAppStore";
import { useDataStore } from "./store/useDataStore";
import { useAPWData } from "./hooks/useAPWData";
import { APWHeader } from "./components/common/APWHeader";
import { APWLiveTicker } from "./components/common/APWLiveTicker";
import { APWNavDock, type APWNavKey } from "./components/common/APWNavDock";
import { APWBaseModal } from "./components/common/APWBaseModal";
import { APWVideoModal } from "./components/common/APWVideoModal";
import { APWSubmitModal } from "./components/common/APWSubmitModal";
import { APWOnboarding } from "./components/common/APWOnboarding";
import { APWFooter } from "./components/common/APWFooter";
import { APWEmptyState } from "./components/common/APWEmptyState";
import { OfflineIndicator } from "./components/common/OfflineIndicator";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { PlayerPassport } from "./components/inspector/PlayerPassport";
import { HomeView } from "./components/views/HomeView";
import { RankingsView } from "./components/views/RankingsView";
import { HOFView } from "./components/views/HOFView";
import type { Athlete } from "./types";

interface ProfileHistoryItem {
  slug: string;
  section: "players" | "coaches";
}

export default function App() {
  useAPWData();

  const theme = useAppStore((s) => s.theme);
  const setSubmitModalOpen = useAppStore((s) => s.setIsSubmitModalOpen);
  const setIsCompareOpen = useAppStore((s) => s.setIsCompareOpen);
  const bySlug = useDataStore((s) => s.bySlug);
  const isLoading = useDataStore((s) => s.isLoading);

  const location = useLocation();
  const navigate = useNavigate();

  // Keep <html class="dark"> strictly synced with store
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Modal history stack for smooth Back/Forward when jumping between profiles (e.g., via Compare)
  const [modalHistory, setModalHistory] = useState<ProfileHistoryItem[]>([]);
  const [modalIndex, setModalIndex] = useState(-1);
  const [returnPath, setReturnPath] = useState<string>("/players");

  const profileMatch = useMemo(() => {
    const m = location.pathname.match(/^\/(players|coaches)\/([^/]+)\/?$/i);
    if (!m) return null;
    return {
      section: m[1].toLowerCase() as "players" | "coaches",
      slug: decodeURIComponent(m[2]).toLowerCase(),
    };
  }, [location.pathname]);

  const activeAthlete = profileMatch ? bySlug[profileMatch.slug] || null : null;

  // Update document title dynamically on route changes
  useEffect(() => {
    if (activeAthlete) {
      document.title = `${activeAthlete.name} | APEX PARKOUR WORLD`;
    } else if (location.pathname.startsWith("/coaches")) {
      document.title = "Coaches | APEX PARKOUR WORLD";
    } else if (location.pathname.startsWith("/hof")) {
      document.title = "Hall of Fame | APEX PARKOUR WORLD";
    } else if (location.pathname.startsWith("/players")) {
      document.title = "Players | APEX PARKOUR WORLD";
    } else {
      document.title = "APEX PARKOUR WORLD";
    }
  }, [activeAthlete, location.pathname]);

  // Reset compare drawer when switching athletes
  useEffect(() => {
    setIsCompareOpen(false);
  }, [profileMatch?.slug, setIsCompareOpen]);

  const openProfile = useCallback(
    (slug: string, section: "players" | "coaches" = "players") => {
      if (!profileMatch) {
        const fullReturn = `${location.pathname || "/home"}${location.search || ""}`;
        setReturnPath(fullReturn);
        setModalHistory([{ slug, section }]);
        setModalIndex(0);
      } else {
        setModalHistory((prev) => {
          const trimmed = prev.slice(0, modalIndex + 1);
          const next = [...trimmed, { slug, section }];
          setModalIndex(next.length - 1);
          return next;
        });
      }
      navigate(`/${section}/${slug}`);
    },
    [location.pathname, location.search, modalIndex, navigate, profileMatch],
  );

  const handleSelectAthlete = useCallback(
    (athlete: Athlete, preferredSection?: "players" | "coaches") => {
      const section =
        preferredSection ||
        (athlete.totalRuns === 0 && athlete.coaching ? "coaches" : "players");
      openProfile(athlete.slug, section);
    },
    [openProfile],
  );

  const handleSelectSlug = useCallback(
    (slug: string) => {
      const target = bySlug[slug];
      if (target) {
        handleSelectAthlete(target);
      } else {
        openProfile(slug, "players");
      }
    },
    [bySlug, handleSelectAthlete, openProfile],
  );

  const handleCloseModal = useCallback(() => {
    setModalHistory([]);
    setModalIndex(-1);
    const fallback =
      profileMatch?.section === "coaches" ? "/coaches" : "/players";
    const dest =
      returnPath && !returnPath.match(/^\/(players|coaches)\/[^/]+/i)
        ? returnPath
        : fallback;
    navigate(dest);
  }, [navigate, profileMatch?.section, returnPath]);

  const handleModalBack = useCallback(() => {
    if (modalIndex <= 0) return;
    const prev = modalHistory[modalIndex - 1];
    if (!prev) return;
    setModalIndex(modalIndex - 1);
    navigate(`/${prev.section}/${prev.slug}`, { replace: true });
  }, [modalHistory, modalIndex, navigate]);

  const handleModalForward = useCallback(() => {
    if (modalIndex >= modalHistory.length - 1) return;
    const next = modalHistory[modalIndex + 1];
    if (!next) return;
    setModalIndex(modalIndex + 1);
    navigate(`/${next.section}/${next.slug}`, { replace: true });
  }, [modalHistory, modalIndex, navigate]);

  const activeNavKey: APWNavKey = useMemo(() => {
    if (location.pathname.startsWith("/coaches")) return "coaches";
    if (location.pathname.startsWith("/hof")) return "hof";
    if (location.pathname.startsWith("/players")) return "players";
    return "home";
  }, [location.pathname]);

  const handleNavDockSelect = useCallback(
    (key: APWNavKey) => {
      if (key === "submit") {
        setSubmitModalOpen(true);
        return;
      }
      if (key === "home") navigate("/home");
      else if (key === "players") navigate("/players");
      else if (key === "coaches") navigate("/coaches");
      else if (key === "hof") navigate("/hof");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [navigate, setSubmitModalOpen],
  );

  // Determine which background screen renders behind deep-linked profile modals
  const returnPathnameOnly = returnPath.split("?")[0] || "/players";
  const backgroundPath = profileMatch
    ? returnPathnameOnly && !returnPathnameOnly.match(/^\/(players|coaches)\/[^/]+/i)
      ? returnPathnameOnly
      : `/${profileMatch.section}`
    : location.pathname;

  return (
    <ThemeContext.Provider value={theme}>
      <div className="min-h-screen flex flex-col bg-white dark:bg-[#030303] text-zinc-900 dark:text-zinc-100 font-sans selection:bg-zinc-500/20">
        <APWHeader onSelectAthlete={handleSelectAthlete} />
        {activeNavKey === "home" && <APWLiveTicker onSelectSlug={handleSelectSlug} />}

        <main className="flex-1 w-full">
          <ErrorBoundary resetKey={backgroundPath}>
            <Routes location={{ ...location, pathname: backgroundPath }}>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route
                path="/home"
                element={
                  <HomeView
                    onSelectAthlete={handleSelectAthlete}
                    onSelectSlug={handleSelectSlug}
                  />
                }
              />
              <Route
                path="/players"
                element={
                  <RankingsView
                    mode="players"
                    onSelectAthlete={handleSelectAthlete}
                  />
                }
              />
              <Route
                path="/coaches"
                element={
                  <RankingsView
                    mode="coaches"
                    onSelectAthlete={handleSelectAthlete}
                  />
                }
              />
              <Route
                path="/hof"
                element={<HOFView onSelectAthlete={handleSelectAthlete} />}
              />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
          </ErrorBoundary>
        </main>

        <APWFooter />
        <APWNavDock activeKey={activeNavKey} onSelect={handleNavDockSelect} />

        {/* Deep-linkable Profile Passport Modal */}
        <APWBaseModal
          isOpen={Boolean(profileMatch)}
          onClose={handleCloseModal}
          title={activeAthlete?.name || "Public Record Profile"}
          canBack={modalIndex > 0}
          canForward={modalIndex >= 0 && modalIndex < modalHistory.length - 1}
          onBack={handleModalBack}
          onForward={handleModalForward}
          historyKey={profileMatch?.slug}
        >
          <ErrorBoundary resetKey={profileMatch?.slug}>
            {activeAthlete ? (
              <PlayerPassport
                athlete={activeAthlete}
                onSelectAthlete={(target) => handleSelectAthlete(target)}
              />
            ) : isLoading ? (
              <div className="py-16 text-center text-sm font-mono text-zinc-500">
                Loading public record...
              </div>
            ) : (
              <APWEmptyState
                title="Profile not found"
                description={`No player or coach matching "${profileMatch?.slug}" was found on the public record.`}
                actionLabel="Back to leaderboards"
                onAction={handleCloseModal}
              />
            )}
          </ErrorBoundary>
        </APWBaseModal>

        <APWVideoModal />
        <APWSubmitModal />
        <APWOnboarding />
        <OfflineIndicator />
      </div>
    </ThemeContext.Provider>
  );
}
