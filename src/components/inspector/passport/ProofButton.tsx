import React from "react";
import { Play } from "lucide-react";
import { cn } from "../../../lib/apw-utils";

interface ProofButtonProps {
  onClick: () => void;
  label?: string;
  className?: string;
}

export const PROOF_SLOT_CLASS = "w-[86px] shrink-0 flex items-center justify-end";

export const ProofButton: React.FC<ProofButtonProps> = ({
  onClick,
  label = "Proof",
  className,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "inline-flex items-center justify-center gap-1 w-[86px] min-h-[44px] px-3 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 text-[11px] font-display font-bold uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shrink-0",
      className,
    )}
  >
    <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
    <span>{label}</span>
  </button>
);

export const ProofSlotSpacer: React.FC = () => (
  <span className="w-[86px] shrink-0" aria-hidden="true" />
);

export const DetailSkeletonRows: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-2.5 animate-pulse" aria-busy="true" aria-label="Loading profile details">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="h-12 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-zinc-900/60"
      />
    ))}
  </div>
);
