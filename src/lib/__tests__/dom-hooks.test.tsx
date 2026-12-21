// @vitest-environment happy-dom
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasOpenModal,
  useHasOpenModal,
  useModalBehavior,
  useModalHistoryEntry,
} from "../../hooks/useModalBehavior";
import {
  MOBILE_MODAL_SHEET_MAX_PX,
  useSwipeSheet,
} from "../../hooks/useSwipeSheet";
import {
  createClusterHoverPopupNode,
  createHoverPopupNode,
  createUserLocationMarkerDom,
} from "../../components/views/map/map-hover-popup";
import type { SpotRecord } from "../../types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  document.body.style.overflow = "";
  document.body.style.paddingRight = "";
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
});

describe("useModalBehavior & useHasOpenModal (DOM)", () => {
  it("manages LIFO Escape dismissal, body scroll lock, useHasOpenModal(), and focus restoration", async () => {
    const onCloseBottom = vi.fn();
    const onCloseTop = vi.fn();

    function ModalHarness() {
      const [bottomOpen, setBottomOpen] = useState(false);
      const [topOpen, setTopOpen] = useState(false);
      const hasAny = useHasOpenModal();
      const bottomRef = useRef<HTMLDivElement>(null);
      const topRef = useRef<HTMLDivElement>(null);

      useModalBehavior(bottomOpen, () => {
        onCloseBottom();
        setBottomOpen(false);
      }, bottomRef);
      useModalBehavior(topOpen, () => {
        onCloseTop();
        setTopOpen(false);
      }, topRef);

      return (
        <div>
          <span data-testid="has-modal">{String(hasAny)}</span>
          <button data-testid="open-bottom" onClick={() => setBottomOpen(true)}>
            Open Bottom
          </button>
          <button data-testid="open-top" onClick={() => setTopOpen(true)}>
            Open Top
          </button>
          {bottomOpen && (
            <div ref={bottomRef} tabIndex={-1} data-testid="bottom-modal">
              <button>Bottom Inner</button>
            </div>
          )}
          {topOpen && (
            <div ref={topRef} tabIndex={-1} data-testid="top-modal">
              <button>Top Inner</button>
            </div>
          )}
        </div>
      );
    }

    await act(async () => {
      root.render(<ModalHarness />);
    });

    const status = () => container.querySelector('[data-testid="has-modal"]')?.textContent;
    const openBottomBtn = container.querySelector('[data-testid="open-bottom"]') as HTMLButtonElement;
    const openTopBtn = container.querySelector('[data-testid="open-top"]') as HTMLButtonElement;

    expect(status()).toBe("false");
    expect(hasOpenModal()).toBe(false);
    expect(document.body.style.overflow).toBe("");

    // Focus opener and open bottom modal
    openBottomBtn.focus();
    expect(document.activeElement).toBe(openBottomBtn);

    await act(async () => {
      openBottomBtn.click();
    });
    expect(status()).toBe("true");
    expect(document.body.style.overflow).toBe("hidden");

    // Stack top modal on top
    await act(async () => {
      openTopBtn.click();
    });
    expect(status()).toBe("true");

    // First Escape closes ONLY the top modal
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    });
    expect(onCloseTop).toHaveBeenCalledTimes(1);
    expect(onCloseBottom).toHaveBeenCalledTimes(0);
    expect(status()).toBe("true");
    expect(document.body.style.overflow).toBe("hidden");

    // Second Escape closes the bottom modal, restores scroll lock and opener focus
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    });
    expect(onCloseBottom).toHaveBeenCalledTimes(1);
    expect(status()).toBe("false");
    expect(hasOpenModal()).toBe(false);
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(openBottomBtn);
  });

  it("blocks Escape dismissal when preventDismiss is true and invokes onPreventedDismiss", async () => {
    const onClose = vi.fn();
    const onPrevented = vi.fn();

    function GuardedModal() {
      useModalBehavior(true, onClose, undefined, {
        preventDismiss: true,
        onPreventedDismiss: onPrevented,
      });
      return <div>Dirty form modal</div>;
    }

    await act(async () => {
      root.render(<GuardedModal />);
    });

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(onPrevented).toHaveBeenCalledTimes(1);
  });
});

describe("useModalHistoryEntry (DOM)", () => {
  it("pushes modal history state on open and closes on popstate when popped", async () => {
    const onPopClose = vi.fn();
    window.history.replaceState({ base: true }, "");

    function HistoryModal({ open }: { open: boolean }) {
      useModalHistoryEntry(open, "test-modal-1", onPopClose);
      return <div>{open ? "open" : "closed"}</div>;
    }

    await act(async () => {
      root.render(<HistoryModal open={true} />);
    });

    expect(window.history.state?.apwModalShell).toBe("test-modal-1");
    expect(window.history.state?.apwModalStack).toContain("test-modal-1");

    // Simulate browser Back popping the modal state
    window.history.replaceState({ base: true }, "");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: { base: true } }));
    });

    expect(onPopClose).toHaveBeenCalledTimes(1);
  });

  it("re-pushes modal history state and invokes onPreventedDismiss when preventDismiss is active", async () => {
    const onPopClose = vi.fn();
    const onPrevented = vi.fn();
    window.history.replaceState({ base: true }, "");

    function DirtyHistoryModal() {
      useModalHistoryEntry(true, "dirty-modal", onPopClose, {
        preventDismiss: true,
        onPreventedDismiss: onPrevented,
      });
      return <div>dirty</div>;
    }

    await act(async () => {
      root.render(<DirtyHistoryModal />);
    });

    // Simulate back press removing dirty-modal from history state
    window.history.replaceState({ base: true }, "");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: { base: true } }));
    });

    expect(onPopClose).not.toHaveBeenCalled();
    expect(onPrevented).toHaveBeenCalledTimes(1);
    expect(window.history.state?.apwModalShell).toBe("dirty-modal");
  });
});

describe("useSwipeSheet (DOM)", () => {
  function setViewportWidth(width: number) {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: width,
    });
  }

  function makeTouchPointerEvent(
    type: "pointerdown" | "pointermove" | "pointerup",
    clientY: number,
    pointerType = "touch",
  ) {
    const ev = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      button: 0,
      clientX: 120,
      clientY,
      pointerType,
    });
    return ev;
  }

  it("enforces handleOnly, viewport maxWidthPx ceiling, and dismisses past threshold on touch drag", async () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    function SheetHarness({ handleOnly = true }: { handleOnly?: boolean }) {
      const panelRef = useRef<HTMLDivElement>(null);
      const handlers = useSwipeSheet({
        panelRef,
        enabled: true,
        maxWidthPx: MOBILE_MODAL_SHEET_MAX_PX,
        dismissDistancePx: 90,
        handleOnly,
        onDismiss,
      });
      return (
        <div ref={panelRef} data-testid="panel" {...handlers}>
          <div data-swipe-handle="true" data-testid="handle">
            Handle
          </div>
          <div data-testid="body">Body content</div>
        </div>
      );
    }

    await act(async () => {
      root.render(<SheetHarness handleOnly={true} />);
    });

    const panel = container.querySelector('[data-testid="panel"]') as HTMLDivElement;
    const handle = container.querySelector('[data-testid="handle"]') as HTMLDivElement;
    const body = container.querySelector('[data-testid="body"]') as HTMLDivElement;

    // 1. Desktop width (>= 640px) ignores drag even on handle
    setViewportWidth(1024);
    await act(async () => {
      handle.dispatchEvent(makeTouchPointerEvent("pointerdown", 100));
      panel.dispatchEvent(makeTouchPointerEvent("pointermove", 250));
      panel.dispatchEvent(makeTouchPointerEvent("pointerup", 250));
      vi.advanceTimersByTime(300);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    // 2. Mobile width (< 640px): dragging outside handle is ignored when handleOnly is true
    setViewportWidth(390);
    await act(async () => {
      body.dispatchEvent(makeTouchPointerEvent("pointerdown", 100));
      panel.dispatchEvent(makeTouchPointerEvent("pointermove", 250));
      panel.dispatchEvent(makeTouchPointerEvent("pointerup", 250));
      vi.advanceTimersByTime(300);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    // 3. Mobile width: mouse pointer is ignored
    await act(async () => {
      handle.dispatchEvent(makeTouchPointerEvent("pointerdown", 100, "mouse"));
      panel.dispatchEvent(makeTouchPointerEvent("pointermove", 250, "mouse"));
      panel.dispatchEvent(makeTouchPointerEvent("pointerup", 250, "mouse"));
      vi.advanceTimersByTime(300);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    // 4. Mobile width: touch drag inside handle past dismissDistancePx dismisses sheet
    await act(async () => {
      handle.dispatchEvent(makeTouchPointerEvent("pointerdown", 100, "touch"));
      panel.dispatchEvent(makeTouchPointerEvent("pointermove", 120, "touch"));
      panel.dispatchEvent(makeTouchPointerEvent("pointermove", 230, "touch"));
      panel.dispatchEvent(makeTouchPointerEvent("pointerup", 230, "touch"));
      vi.advanceTimersByTime(220);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("map-hover-popup DOM builders (XSS-safe & state rendering)", () => {
  const sampleSpot: SpotRecord = {
    id: "speed:xss-spot",
    slug: "xss-spot",
    track: "speed",
    name: '<img src=x onerror="alert(1)"> Plaza Run',
    city: "Denver",
    state: "CO",
    country: "United States",
    flag: "🇺🇸",
    lat: 39.7392,
    lng: -104.9903,
    leadSlugs: ["alex-chen"],
    assistSlugs: [],
    leadNames: ["Alex Chen"],
    assistNames: [],
    rulesUrl: "https://youtu.be/dQw4w9WgXcQ",
    clearerCount: 7,
  };

  it("renders spot hover popup using safe textContent with no injected script/img tags", () => {
    const node = createHoverPopupNode(sampleSpot, {
      stackCount: 3,
      clearerCount: 7,
      isCleared: true,
      hasPinnedAthlete: true,
    });
    expect(node.querySelector("script")).toBeNull();
    // Only the safe YouTube thumbnail <img> may exist; the malicious spot name must remain plain text
    const nameEl = node.querySelector(".apw-map-popup-name");
    expect(nameEl?.textContent).toBe(sampleSpot.name);
    expect(nameEl?.querySelector("img")).toBeNull();
    expect(node.textContent).toContain("+2 more spots here");
    expect(node.textContent).toContain("Cleared");
    expect(node.textContent).toContain("7 clearers");
  });

  it("renders cluster hover popup and user location marker safely", () => {
    const clusterNode = createClusterHoverPopupNode({
      totalCount: 14,
      speedCount: 9,
      skillCount: 5,
      clearedCount: 4,
      hasPinnedAthlete: true,
    });
    expect(clusterNode.textContent).toContain("14 spots");
    expect(clusterNode.textContent).toContain("9 Speed");
    expect(clusterNode.textContent).toContain("5 Skill");
    expect(clusterNode.textContent).toContain("4/14 cleared");

    const { root: markerRoot, povEl } = createUserLocationMarkerDom();
    expect(markerRoot.className).toBe("apw-user-marker");
    expect(markerRoot.getAttribute("aria-hidden")).toBe("true");
    expect(povEl.className).toBe("apw-user-pov");
    expect(markerRoot.querySelector(".apw-user-dot-core")).not.toBeNull();
  });
});
