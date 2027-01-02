import { useEffect, useId, useRef, useSyncExternalStore } from "react";

/**
 * Global LIFO stack so only the top-most open modal responds to Escape
 * and document.body scroll lock is cleanly reference-counted.
 */
export type ModalTopChrome = "dark" | "inspector" | "scrim";

interface ModalEntry {
  id: string;
  allowGlobalSearch: boolean;
  topChrome: ModalTopChrome;
}

const modalStack: ModalEntry[] = [];
const modalStackListeners = new Set<() => void>();
let savedBodyOverflow: string | null = null;
let savedBodyPaddingRight: string | null = null;
let savedHtmlOverflow: string | null = null;
let savedHtmlOverscrollY: string | null = null;

function notifyModalStackListeners() {
  modalStackListeners.forEach((listener) => listener());
}

/**
 * Tracks a modal history slot released during a React commit so a newly opening
 * modal in the same tick (e.g. Onboarding -> Submit) can claim the slot via
 * `replaceState` instead of racing an async `window.history.back()`.
 */
let pendingReleasedModalHistoryId: string | null = null;
let pendingReleasedVideoHistoryId: string | null = null;
let pendingReleasedLightboxHistoryId: string | null = null;

function stripRouterKeyFromState(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const copy = { ...(raw as Record<string, unknown>) };
  delete copy.key;
  return copy;
}

export function hasActiveModalHistorySlot(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.history.state?.apwModalShell ||
      window.history.state?.apwVideoModal === true ||
      window.history.state?.apwLightboxModal === true,
  );
}

/**
 * Synchronously syncs an overlay modal with browser/hardware Back history,
 * supporting nested stacks, isolated top-slot lightboxes (`kind: "lightbox"`),
 * same-tick modal-to-modal handoffs, React StrictMode effect remounts, and
 * dirty-form `preventDismiss` guards.
 */
export function useModalHistoryEntry(
  isOpen: boolean,
  modalHistoryId: string,
  onPopClose: () => void,
  options?: {
    kind?: "shell" | "video" | "lightbox";
    preventDismiss?: boolean;
    onPreventedDismiss?: () => void;
  },
) {
  const kind = options?.kind ?? "shell";
  const pushedHistoryRef = useRef(false);
  const onPopCloseRef = useRef(onPopClose);
  onPopCloseRef.current = onPopClose;
  const preventDismissRef = useRef(Boolean(options?.preventDismiss));
  preventDismissRef.current = Boolean(options?.preventDismiss);
  const onPreventedDismissRef = useRef(options?.onPreventedDismiss);
  onPreventedDismissRef.current = options?.onPreventedDismiss;

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;

    const rawPrev =
      window.history.state && typeof window.history.state === "object"
        ? (window.history.state as Record<string, unknown>)
        : {};
    const safePrev = stripRouterKeyFromState(rawPrev);

    if (kind === "video") {
      if (pendingReleasedVideoHistoryId && rawPrev.apwVideoModal === true) {
        pendingReleasedVideoHistoryId = null;
        window.history.replaceState({ ...safePrev, apwVideoModal: true }, "");
      } else if (pendingReleasedLightboxHistoryId && rawPrev.apwLightboxModal === true) {
        pendingReleasedLightboxHistoryId = null;
        window.history.replaceState(
          { ...safePrev, apwLightboxModal: undefined, apwVideoModal: true },
          "",
        );
      } else if (
        pendingReleasedModalHistoryId &&
        rawPrev.apwModalShell === pendingReleasedModalHistoryId
      ) {
        const releasedId = pendingReleasedModalHistoryId;
        pendingReleasedModalHistoryId = null;
        const prevStack = Array.isArray(rawPrev.apwModalStack)
          ? (rawPrev.apwModalStack as unknown[]).filter(
              (id): id is string => typeof id === "string" && id !== releasedId,
            )
          : [];
        window.history.replaceState(
          {
            ...safePrev,
            apwModalShell: prevStack[prevStack.length - 1] ?? undefined,
            apwModalStack: prevStack,
            apwVideoModal: true,
          },
          "",
        );
      } else {
        window.history.pushState({ ...safePrev, apwVideoModal: true }, "");
      }
    } else if (kind === "lightbox") {
      if (pendingReleasedLightboxHistoryId && rawPrev.apwLightboxModal === true) {
        pendingReleasedLightboxHistoryId = null;
        window.history.replaceState({ ...safePrev, apwLightboxModal: true }, "");
      } else if (pendingReleasedVideoHistoryId && rawPrev.apwVideoModal === true) {
        pendingReleasedVideoHistoryId = null;
        window.history.replaceState(
          { ...safePrev, apwVideoModal: undefined, apwLightboxModal: true },
          "",
        );
      } else if (
        pendingReleasedModalHistoryId &&
        rawPrev.apwModalShell === pendingReleasedModalHistoryId
      ) {
        const releasedId = pendingReleasedModalHistoryId;
        pendingReleasedModalHistoryId = null;
        const prevStack = Array.isArray(rawPrev.apwModalStack)
          ? (rawPrev.apwModalStack as unknown[]).filter(
              (id): id is string => typeof id === "string" && id !== releasedId,
            )
          : [];
        window.history.replaceState(
          {
            ...safePrev,
            apwModalShell: prevStack[prevStack.length - 1] ?? undefined,
            apwModalStack: prevStack,
            apwLightboxModal: true,
          },
          "",
        );
      } else {
        window.history.pushState({ ...safePrev, apwLightboxModal: true }, "");
      }
    } else {
      const prevStack: string[] = Array.isArray(rawPrev.apwModalStack)
        ? (rawPrev.apwModalStack as unknown[]).filter(
            (id): id is string => typeof id === "string",
          )
        : [];

      if (pendingReleasedVideoHistoryId && rawPrev.apwVideoModal === true) {
        pendingReleasedVideoHistoryId = null;
        const nextStack = [...prevStack.filter((id) => id !== modalHistoryId), modalHistoryId];
        window.history.replaceState(
          {
            ...safePrev,
            apwVideoModal: undefined,
            apwModalShell: modalHistoryId,
            apwModalStack: nextStack,
          },
          "",
        );
      } else if (pendingReleasedLightboxHistoryId && rawPrev.apwLightboxModal === true) {
        pendingReleasedLightboxHistoryId = null;
        const nextStack = [...prevStack.filter((id) => id !== modalHistoryId), modalHistoryId];
        window.history.replaceState(
          {
            ...safePrev,
            apwLightboxModal: undefined,
            apwModalShell: modalHistoryId,
            apwModalStack: nextStack,
          },
          "",
        );
      } else if (
        pendingReleasedModalHistoryId &&
        rawPrev.apwModalShell === pendingReleasedModalHistoryId
      ) {
        const releasedId = pendingReleasedModalHistoryId;
        pendingReleasedModalHistoryId = null;
        const nextStack = [
          ...prevStack.filter((id) => id !== releasedId && id !== modalHistoryId),
          modalHistoryId,
        ];
        window.history.replaceState(
          { ...safePrev, apwModalShell: modalHistoryId, apwModalStack: nextStack },
          "",
        );
      } else {
        const nextStack = [...prevStack.filter((id) => id !== modalHistoryId), modalHistoryId];
        window.history.pushState(
          { ...safePrev, apwModalShell: modalHistoryId, apwModalStack: nextStack },
          "",
        );
      }
    }

    pushedHistoryRef.current = true;

    const handlePopState = () => {
      if (!pushedHistoryRef.current) return;

      if (kind === "video") {
        if (window.history.state?.apwVideoModal === true) return;
      } else if (kind === "lightbox") {
        if (window.history.state?.apwLightboxModal === true) return;
      } else {
        const activeStack = Array.isArray(window.history.state?.apwModalStack)
          ? window.history.state.apwModalStack
          : [];
        if (activeStack.includes(modalHistoryId)) return;
      }

      if (preventDismissRef.current) {
        const currentSafe = stripRouterKeyFromState(window.history.state);
        if (kind === "video") {
          window.history.pushState({ ...currentSafe, apwVideoModal: true }, "");
        } else if (kind === "lightbox") {
          window.history.pushState({ ...currentSafe, apwLightboxModal: true }, "");
        } else {
          const baseStack = Array.isArray(currentSafe.apwModalStack)
            ? (currentSafe.apwModalStack as unknown[]).filter(
                (id): id is string => typeof id === "string" && id !== modalHistoryId,
              )
            : [];
          window.history.pushState(
            {
              ...currentSafe,
              apwModalShell: modalHistoryId,
              apwModalStack: [...baseStack, modalHistoryId],
            },
            "",
          );
        }
        onPreventedDismissRef.current?.();
        return;
      }

      pushedHistoryRef.current = false;
      onPopCloseRef.current();
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (!pushedHistoryRef.current) return;
      pushedHistoryRef.current = false;

      if (kind === "video") {
        if (window.history.state?.apwVideoModal === true) {
          pendingReleasedVideoHistoryId = modalHistoryId;
          queueMicrotask(() => {
            if (pendingReleasedVideoHistoryId !== modalHistoryId) return;
            pendingReleasedVideoHistoryId = null;
            if (window.history.state?.apwVideoModal === true) {
              window.history.back();
            }
          });
        }
        return;
      }

      if (kind === "lightbox") {
        if (window.history.state?.apwLightboxModal === true) {
          pendingReleasedLightboxHistoryId = modalHistoryId;
          queueMicrotask(() => {
            if (pendingReleasedLightboxHistoryId !== modalHistoryId) return;
            pendingReleasedLightboxHistoryId = null;
            if (window.history.state?.apwLightboxModal === true) {
              window.history.back();
            }
          });
        }
        return;
      }

      if (
        window.history.state?.apwModalShell === modalHistoryId &&
        window.history.state?.apwVideoModal !== true &&
        window.history.state?.apwLightboxModal !== true
      ) {
        pendingReleasedModalHistoryId = modalHistoryId;
        queueMicrotask(() => {
          if (pendingReleasedModalHistoryId !== modalHistoryId) return;
          pendingReleasedModalHistoryId = null;
          if (
            window.history.state?.apwModalShell === modalHistoryId &&
            window.history.state?.apwVideoModal !== true &&
            window.history.state?.apwLightboxModal !== true
          ) {
            window.history.back();
          }
        });
      }
    };
  }, [isOpen, kind, modalHistoryId]);
}

function pushModal(
  id: string,
  allowGlobalSearch: boolean,
  topChrome: ModalTopChrome = "scrim",
) {
  const existingIdx = modalStack.findIndex((m) => m.id === id);
  if (existingIdx !== -1) modalStack.splice(existingIdx, 1);
  if (modalStack.length === 0 && typeof document !== "undefined") {
    savedBodyOverflow = document.body.style.overflow;
    savedBodyPaddingRight = document.body.style.paddingRight;
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedHtmlOverscrollY = document.documentElement.style.overscrollBehaviorY;
    if (typeof window !== "undefined") {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      if (scrollbarWidth > 0) {
        const computedPadding =
          Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
        document.body.style.paddingRight = `${computedPadding + scrollbarWidth}px`;
        document.documentElement.style.setProperty("--apw-scrollbar-comp", `${scrollbarWidth}px`);
      }
    }
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.documentElement.style.overscrollBehaviorY = "none";
    document.documentElement.dataset.apwModalLock = "true";
  }
  modalStack.push({ id, allowGlobalSearch, topChrome });
  notifyModalStackListeners();
}

function popModal(id: string) {
  const idx = modalStack.findIndex((m) => m.id === id);
  if (idx !== -1) modalStack.splice(idx, 1);
  if (modalStack.length === 0 && typeof document !== "undefined") {
    document.body.style.overflow = savedBodyOverflow ?? "";
    document.body.style.paddingRight = savedBodyPaddingRight ?? "";
    document.documentElement.style.overflow = savedHtmlOverflow ?? "";
    document.documentElement.style.overscrollBehaviorY = savedHtmlOverscrollY ?? "";
    document.documentElement.style.removeProperty("--apw-scrollbar-comp");
    delete document.documentElement.dataset.apwModalLock;
    savedBodyOverflow = null;
    savedBodyPaddingRight = null;
    savedHtmlOverflow = null;
    savedHtmlOverscrollY = null;
  }
  notifyModalStackListeners();
}

function isTopModal(id: string): boolean {
  return modalStack.length > 0 && modalStack[modalStack.length - 1].id === id;
}

export function hasOpenModal(): boolean {
  return modalStack.length > 0;
}

export function subscribeModalStack(listener: () => void): () => void {
  modalStackListeners.add(listener);
  return () => {
    modalStackListeners.delete(listener);
  };
}

/**
 * Reactive boolean indicating whether any blocking modal registered via `useModalBehavior`
 * is currently mounted (including locally-owned modals like Footer legal dialogs or Story Card preview).
 */
export function getTopModalChrome(): ModalTopChrome | null {
  return modalStack.length > 0 ? modalStack[modalStack.length - 1].topChrome : null;
}

export function useHasOpenModal(): boolean {
  return useSyncExternalStore(
    subscribeModalStack,
    () => modalStack.length > 0,
    () => false,
  );
}

/**
 * Reactive LIFO top-modal chrome polarity (`"dark" | "inspector" | "scrim" | null`)
 * so dark full-viewport theaters (`APWVideoModal`) can sync iOS 26 status-bar `color-scheme`
 * and `#030303` root background without darkening Light Mode sheets/passports.
 */
export function useTopModalChrome(): ModalTopChrome | null {
  return useSyncExternalStore(
    subscribeModalStack,
    getTopModalChrome,
    () => null,
  );
}

export function hasBlockingModalForSearch(): boolean {
  return modalStack.some((m) => !m.allowGlobalSearch);
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getVisibleFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.getClientRects().length > 0 &&
      window.getComputedStyle(el).visibility !== "hidden",
  );
}

export function useModalBehavior(
  isOpen: boolean,
  onClose: () => void,
  containerRef?: React.RefObject<HTMLElement | null>,
  options?: {
    allowGlobalSearch?: boolean;
    preventDismiss?: boolean;
    onPreventedDismiss?: () => void;
    topChrome?: ModalTopChrome;
  },
) {
  const id = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const preventDismissRef = useRef(Boolean(options?.preventDismiss));
  preventDismissRef.current = Boolean(options?.preventDismiss);
  const onPreventedDismissRef = useRef(options?.onPreventedDismiss);
  onPreventedDismissRef.current = options?.onPreventedDismiss;
  const allowGlobalSearch = Boolean(options?.allowGlobalSearch);
  const topChrome: ModalTopChrome = options?.topChrome ?? "scrim";

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;

    pushModal(id, allowGlobalSearch, topChrome);

    // Move initial focus inside dialog if focus is still outside (skipping responsive hidden controls)
    const focusTimer = window.setTimeout(() => {
      const container = containerRef?.current;
      if (!container) return;
      if (!container.contains(document.activeElement)) {
        const firstFocusable = getVisibleFocusables(container)[0];
        if (firstFocusable) {
          firstFocusable.focus({ preventScroll: true });
        } else {
          container.focus({ preventScroll: true });
        }
      }
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(id)) return;

      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (preventDismissRef.current) {
          onPreventedDismissRef.current?.();
          return;
        }
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab" && containerRef?.current) {
        const focusables = getVisibleFocusables(containerRef.current);

        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !containerRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || active === last || !containerRef.current.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isTopModal(id)) return;
      const container = containerRef?.current;
      if (!container) return;
      const target = e.target;
      if (!(target instanceof Node) || container.contains(target)) return;
      if (
        target instanceof Element &&
        target.closest('[role="tooltip"], [data-apw-focus-exempt="true"]')
      ) {
        return;
      }
      const firstFocusable = getVisibleFocusables(container)[0];
      if (firstFocusable) {
        firstFocusable.focus({ preventScroll: true });
      } else {
        container.focus({ preventScroll: true });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
      popModal(id);
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        // Restore focus only if element is still connected in DOM
        if (previouslyFocused.isConnected) {
          previouslyFocused.focus({ preventScroll: true });
        }
      }
    };
  }, [isOpen, id, containerRef, allowGlobalSearch, topChrome]);
}
