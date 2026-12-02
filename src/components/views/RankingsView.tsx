import React from "react";
import { useNavigate } from "react-router-dom";
import { useDataStore } from "../../store/useDataStore";
import {
  APWLeaderboardTable,
  type LeaderboardMode,
} from "../list/APWLeaderboardTable";
import { LeaderboardSkeleton } from "../common/Skeletons";
import { APWEmptyState } from "../common/APWEmptyState";
import { CompactPromoFooter } from "../common/CompactPromoFooter";
import type { Athlete } from "../../types";

interface RankingsViewProps {
  mode: LeaderboardMode;
  onSelectAthlete: (athlete: Athlete, mode: LeaderboardMode) => void;
  onCompareAthlete?: (athlete: Athlete, mode: LeaderboardMode) => void;
}

export const RankingsView: React.FC<RankingsViewProps> = ({
  mode,
  onSelectAthlete,
  onCompareAthlete,
}) => {
  const navigate = useNavigate();
  const players = useDataStore((s) => s.players);
  const setters = useDataStore((s) => s.setters);
  const coaches = useDataStore((s) => s.coaches);
  const allAthletes = useDataStore((s) => s.allAthletes);
  const isLoading = useDataStore((s) => s.isLoading);
  const hasError = useDataStore((s) => s.hasError);
  const errorMessage = useDataStore((s) => s.errorMessage);
  const triggerRefresh = useDataStore((s) => s.triggerRefresh);

  const handleModeChange = (next: LeaderboardMode) => {
    navigate(`/${next}`);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      {isLoading && allAthletes.length === 0 ? (
        <LeaderboardSkeleton />
      ) : hasError && allAthletes.length === 0 ? (
        <APWEmptyState
          title="Unable to sync public record"
          description={errorMessage || "Check your connection and retry."}
          actionLabel="Retry sync"
          onAction={triggerRefresh}
        />
      ) : (
        <>
          <APWLeaderboardTable
            mode={mode}
            players={players}
            setters={setters}
            coaches={coaches}
            onModeChange={handleModeChange}
            onSelectAthlete={onSelectAthlete}
            onCompareAthlete={onCompareAthlete}
          />
          <CompactPromoFooter
            scope="page"
            pageKind={mode}
            entityKey={`rankings-${mode}`}
            className="mt-6 max-w-5xl mx-auto"
          />
        </>
      )}
    </div>
  );
};
