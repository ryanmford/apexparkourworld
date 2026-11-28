import React, { useRef } from "react";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { cn } from "../../lib/apw-utils";

interface APWModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  zLayer?: "dialog" | "overlay";
  maxWidthClass?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

export const APWModalShell: React.FC<APWModalShellProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  zLayer = "dialog",
  maxWidthClass = "max-w-md",
  panelClassName,
  children,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalBehavior(isOpen, onClose, dialogRef);

  if (!isOpen) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 flex items-center justify-center p-4",
        zLayer === "overlay" ? "z-[150]" : "z-[140]",
      )}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        onClick={onClose}
        className="apw-backdrop-in absolute inset-0 bg-black/65 backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "apw-dialog-in relative w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl outline-none",
          maxWidthClass,
          panelClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
};
