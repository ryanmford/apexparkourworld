import React from "react";
import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 z-[85] inline-flex items-center gap-2 rounded-xl border border-zinc-300 dark:border-white/15 bg-zinc-950 text-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-medium shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
      <span>Offline — viewing cached record</span>
    </div>
  );
};
