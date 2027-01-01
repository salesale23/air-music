import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@/features/covers/ui/CoverImage", () => ({ default: () => null }));
// USES_POINTER_DRAG is read at module load; the preload stub must exist first
vi.hoisted(() => {
  (window as unknown as { airElectron?: unknown }).airElectron = {
    platform: "win32",
  };
});

import { OverlayPlayer } from "./OverlayPlayer";

const BASE_STATE = {
  status: "playing",
  track: { id: "a", title: "Song", artist: "Artist", durationMs: 200_000 },
  positionMs: 30_000,
  durationMs: 200_000,
  volume: 1,
  isLiked: false,
};

interface ActionRecord {
  type: string;
}

describe("OverlayPlayer animation loop", () => {
  let host: HTMLDivElement;
  let tree: Root;
  let rafCalls: number;
  let visibility: ((visible: boolean) => void) | null;
  let sentActions: ActionRecord[];
  let pushState: ((state: unknown) => void) | null;
  let initialState: Record<string, unknown>;

  function byAriaLabel(label: string) {
    return host.querySelector<HTMLElement>(`[aria-label='${label}']`);
  }

  function sentType(type: string): boolean {
    return sentActions.some((action) => action.type === type);
  }

  function pointerEvent(type: string, init: PointerEventInit) {
    return new PointerEvent(type, { bubbles: true, pointerId: 1, ...init });
  }

  async function mount() {
    window.airElectron = {
      platform: "win32",
      getOverlayInitialState: () => Promise.resolve(initialState),
      onOverlayState: (cb: (state: unknown) => void) => {
        pushState = cb;
        return () => {};
      },
      onOverlayVisibility: (cb: (visible: boolean) => void) => {
        visibility = cb;
        return () => {};
      },
      overlayReady: () => {},
      sendOverlayAction: (a: { type: string }) => {
        sentActions.push(a);
      },
    } as never;
    await act(async () => {
      tree.render(<OverlayPlayer />);
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  async function advance(ms: number) {
    await act(async () => {
      vi.advanceTimersByTime(ms);
    });
  }

  async function flushMicrotask() {
    await act(async () => {
      await Promise.resolve();
    });
  }

  async function setVisible(visible: boolean) {
    await act(async () => visibility?.(visible));
  }

  function progressPercent() {
    const bar = Array.from(host.querySelectorAll<HTMLElement>("[style]")).find(
      (el) => el.style.width.endsWith("%"),
    );
    return bar ? parseFloat(bar.style.width) : NaN;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    rafCalls = 0;
    visibility = null;
    sentActions = [];
    pushState = null;
    initialState = { ...BASE_STATE };
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafCalls += 1;
      return setTimeout(() => cb(performance.now()), 16) as unknown as number;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    host = document.createElement("div");
    document.body.appendChild(host);
    tree = createRoot(host);
  });

  afterEach(() => {
    act(() => tree.unmount());
    host.remove();
    delete window.airElectron;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("does not animate while the overlay window is hidden", async () => {
    await mount();
    await advance(2_000);
    rafCalls = 0;
    await advance(10_000);
    const hidden = rafCalls;

    await setVisible(true);
    await flushMicrotask();
    rafCalls = 0;
    await advance(1_000);
    const shown = rafCalls;

    await setVisible(false);
    await advance(2_000);
    rafCalls = 0;
    await advance(10_000);
    const hiddenAgain = rafCalls;
    process.stdout.write(
      `[perf] overlay rAF calls: 10s hidden ${hidden}, 1s shown ${shown}, 10s hidden again ${hiddenAgain}\n`,
    );

    expect(hidden).toBe(0);
    expect(shown).toBeGreaterThan(10);
    expect(hiddenAgain).toBe(0);
    expect(pushState).not.toBeNull();
  });

  it("paints the liked heart in the accent it receives", async () => {
    initialState = { ...BASE_STATE, isLiked: true, accent: "#FF4545" };
    await mount();
    const heart = () => byAriaLabel("Stop loving it");
    expect(heart()?.style.color).toBe("rgb(255, 69, 69)");
    await act(async () =>
      pushState?.({ ...BASE_STATE, isLiked: true, accent: "#8D76FF" }),
    );
    expect(heart()?.style.color).toBe("rgb(141, 118, 255)");
  });

  it("opens the main window on a single click anywhere on the card", async () => {
    await mount();
    await setVisible(true);
    const card = byAriaLabel("Bring up Air");
    expect(card).not.toBeNull();
    await act(async () => {
      card!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(sentType("focusMainWindow")).toBe(true);
  });

  it("hides the overlay on right-click", async () => {
    await mount();
    await setVisible(true);
    const card = byAriaLabel("Bring up Air");
    await act(async () => {
      card!.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      );
    });
    expect(sentType("closeOverlay")).toBe(true);
  });

  it("right-button press never starts a drag and a click after a real drag is not a restore", async () => {
    await mount();
    await setVisible(true);
    const card = byAriaLabel("Bring up Air");
    const pd = (button: number, x = 0, y = 0) =>
      pointerEvent("pointerdown", { button, clientX: x, clientY: y });
    const pm = (x: number, y: number) =>
      pointerEvent("pointermove", { clientX: x, clientY: y });
    // right button: no dragStart, ever
    await act(async () => {
      card!.dispatchEvent(pd(2));
    });
    await act(async () => {
      card!.dispatchEvent(pm(80, 80));
    });
    expect(sentType("dragStart")).toBe(false);
    // left button without movement: no dragStart (click must be able to restore)
    await act(async () => {
      card!.dispatchEvent(pd(0, 10, 10));
    });
    await act(async () => {
      card!.dispatchEvent(pm(11, 11));
    });
    expect(sentType("dragStart")).toBe(false);
    // left button moved past threshold: drag starts, following click suppressed
    await act(async () => {
      card!.dispatchEvent(pd(0, 10, 10));
    });
    await act(async () => {
      card!.dispatchEvent(pm(60, 10));
    });
    // fresh press then move (the no-move press above was released by the earlier pointerup-less sequence)
    await act(async () => {
      card!.dispatchEvent(pd(0, 10, 10));
    });
    await act(async () => {
      card!.dispatchEvent(pm(60, 10));
    });
    expect(sentType("dragStart")).toBe(true);
    await act(async () => {
      card!.dispatchEvent(pointerEvent("pointerup", { button: 0 }));
    });
    sentActions.length = 0;
    await act(async () => {
      card!.dispatchEvent(
        new MouseEvent("click", { bubbles: true, button: 0 }),
      );
    });
    expect(sentType("focusMainWindow")).toBe(false);
    // and a fresh plain click still restores
    await act(async () => {
      card!.dispatchEvent(
        new MouseEvent("click", { bubbles: true, button: 0 }),
      );
    });
    expect(sentType("focusMainWindow")).toBe(true);
  });

  it("does not open the main window when a playback button is clicked", async () => {
    await mount();
    await setVisible(true);
    const next = byAriaLabel("Track after");
    await act(async () => {
      next!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(sentType("next")).toBe(true);
    expect(sentType("focusMainWindow")).toBe(false);
  });

  it("ticks when the window was revealed before the page listened for it", async () => {
    // the visibility event went out before mount; only the initial state knows
    initialState = { ...BASE_STATE, visible: true };
    await mount();
    rafCalls = 0;
    await advance(1_000);
    expect(rafCalls).toBeGreaterThan(10);
  });

  it("starts from the position extrapolated since the state was sampled", async () => {
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    initialState = {
      ...BASE_STATE,
      positionMs: 30_000,
      positionAt: Date.now() - 20_000,
    };
    await mount();
    await setVisible(true);
    await flushMicrotask();
    await advance(100);
    expect(progressPercent()).toBeGreaterThan(24.9);
    expect(progressPercent()).toBeLessThan(25.5);
  });
});
