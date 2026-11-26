import React from "react";
import { Inbox } from "lucide-react";

interface APWEmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export const APWEmptyState: React.FC<APWEmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6">
    <div className="w-12 h-12 rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500 dark:text-zinc-400 mb-4">
      {icon || <Inbox className="w-5 h-5" />}
    </div>
    <h3 className="font-display text-base font-bold text-zinc-900 dark:text-white tracking-tight">
      {title}
    </h3>
    {description && (
      <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm leading-relaxed">
        {description}
      </p>
    )}
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-display font-bold uppercase tracking-wider bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);
