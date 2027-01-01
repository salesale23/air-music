import React, { act as runAct } from "react";
import {
  afterEach as afterCase,
  beforeEach as beforeCase,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import { createRoot, type Root } from "react-dom/client";
import {
  useWindowState as useWindowStateHook,
  type WindowStateHookResult as WindowHookResult,
} from "./useWindowState";
import type { WindowState as ElectronWindowState } from "../../../../electron/preload";

const win = window as any;

type StateListener = (state: ElectronWindowState) => void;

interface ExpectedWindowState {
  isMaximized: boolean;
  isFullScreen: boolean;
  isEdgeToEdge: boolean;
}

const BODY_CLASS = "h-full w-full bg-transparent overflow-hidden p-1";
const TEST_ID = "window-state";
const KEYDOWN_EVENT = "keydown";
const FULLSCREEN_ELEMENT_KEY = "fullscreenElement";
const FULLSCREEN_CHANGE_EVENT = "fullscreenchange";
const EDGE_ATTR = "data-edge-to-edge";
const RESIZE_EVENT = "resize";
const REMOVE_LISTENER = "removeEventListener";
const PAD_ONE = "p-1";
const PAD_ZERO = "p-0";

function HookProbe({
  onState,
}: {
  onState: (state: WindowHookResult) => void;
}) {
  const state = useWindowStateHook();
  onState(state);
  const { isMaximized, isFullScreen, isEdgeToEdge } = state;
  return (
    <div
      data-testid={TEST_ID}
      data-maximized={isMaximized}
      data-fullscreen={isFullScreen}
      data-edgetoedge={isEdgeToEdge}
    />
  );
}

suite("useWindowState", () => {
  let mountHost: HTMLDivElement | null = null;
  let root: Root | null = null;
  let latestState: WindowHookResult | null = null;
  let bridge: { isFullScreen: any; isMaximized: any; toggleFullScreen: any };
  let listeners: { state: StateListener | null; unsubscribe: any };

  function capture(state: WindowHookResult) {
    latestState = state;
  }

  function installBridge() {
    win.airElectron = {
      platform: "win32",
      isFullScreen: bridge.isFullScreen,
      isMaximized: bridge.isMaximized,
      toggleFullScreen: bridge.toggleFullScreen,
      onWindowStateChange: (cb: StateListener) => {
        listeners.state = cb;
        return listeners.unsubscribe;
      },
    };
  }

  async function mount() {
    await runAct(async () => {
      root!.render(<HookProbe onState={capture} />);
    });
  }

  async function flushMicrotasks() {
    await runAct(async () => {
      await Promise.resolve();
    });
  }

  async function pushWindowState(state: ElectronWindowState) {
    await runAct(async () => {
      listeners.state!(state);
    });
  }

  function expectState(expected: ExpectedWindowState) {
    check(latestState).toEqual({ ...expected, usesNativeControls: false });
  }

  function pressF11(init: KeyboardEventInit = {}) {
    const keyEvent = new KeyboardEvent(KEYDOWN_EVENT, {
      key: "F11",
      cancelable: true,
      ...init,
    });
    window.dispatchEvent(keyEvent);
    return keyEvent;
  }

  function setFullscreenElement(value: Element | null) {
    Object.defineProperty(document, FULLSCREEN_ELEMENT_KEY, {
      value,
      configurable: true,
      writable: true,
    });
  }

  async function dispatchFullscreenChange() {
    await runAct(async () => {
      document.dispatchEvent(new Event(FULLSCREEN_CHANGE_EVENT));
    });
  }

  beforeCase(() => {
    mountHost = document.createElement("div");
    document.body.appendChild(mountHost);
    root = createRoot(mountHost);
    latestState = null;
    listeners = {
      state: null,
      unsubscribe: vi.fn(() => {
        listeners.state = null;
      }),
    };
    bridge = {
      isFullScreen: vi.fn().mockResolvedValue(false),
      isMaximized: vi.fn().mockResolvedValue(false),
      toggleFullScreen: vi.fn().mockResolvedValue(undefined),
    };
    document.body.className = BODY_CLASS;
    document.body.removeAttribute(EDGE_ATTR);
    installBridge();
  });

  afterCase(async () => {
    if (root && mountHost) {
      await runAct(async () => {
        root!.unmount();
      });
      if (mountHost.parentNode) {
        mountHost.parentNode.removeChild(mountHost);
      }
    }
    root = null;
    mountHost = null;
    latestState = null;
    delete win.airElectron;
    vi.restoreAllMocks();
  });

  scenario(
    "returns false for all states initially when not maximized or fullscreen",
    async () => {
      await mount();

      expectState({
        isMaximized: false,
        isFullScreen: false,
        isEdgeToEdge: false,
      });
      check(bridge.isFullScreen).toHaveBeenCalled();
      check(bridge.isMaximized).toHaveBeenCalled();
    },
  );

  scenario("hydrates initial maximized state from electron", async () => {
    bridge.isMaximized.mockResolvedValue(true);

    await mount();
    await flushMicrotasks();

    expectState({ isMaximized: true, isFullScreen: false, isEdgeToEdge: true });
  });

  scenario("hydrates initial fullscreen state from electron", async () => {
    bridge.isFullScreen.mockResolvedValue(true);

    await mount();
    await flushMicrotasks();

    expectState({ isMaximized: false, isFullScreen: true, isEdgeToEdge: true });
  });

  scenario("updates state when onWindowStateChange event fires", async () => {
    await mount();

    check(listeners.state).toBeTypeOf("function");

    // Maximize window
    await pushWindowState({ isMaximized: true, isFullScreen: false });
    expectState({ isMaximized: true, isFullScreen: false, isEdgeToEdge: true });

    // Restore window
    await pushWindowState({ isMaximized: false, isFullScreen: false });
    expectState({
      isMaximized: false,
      isFullScreen: false,
      isEdgeToEdge: false,
    });

    // Fullscreen window
    await pushWindowState({ isMaximized: false, isFullScreen: true });
    expectState({ isMaximized: false, isFullScreen: true, isEdgeToEdge: true });
  });

  scenario("re-checks window state on resize event", async () => {
    await mount();

    bridge.isMaximized.mockResolvedValue(true);

    await runAct(async () => {
      window.dispatchEvent(new Event(RESIZE_EVENT));
      await Promise.resolve();
    });

    expectState({ isMaximized: true, isFullScreen: false, isEdgeToEdge: true });
  });

  scenario("unsubscribes and cleans up listeners on unmount", async () => {
    const removeEventListenerSpy = vi.spyOn(window, REMOVE_LISTENER);
    await mount();

    await runAct(async () => {
      root!.unmount();
    });
    root = null;

    check(listeners.unsubscribe).toHaveBeenCalledTimes(1);
    check(removeEventListenerSpy).toHaveBeenCalledWith(
      RESIZE_EVENT,
      check.any(Function),
    );
  });

  scenario(
    "works safely when window.airElectron is undefined (browser mode)",
    async () => {
      delete win.airElectron;

      await mount();

      expectState({
        isMaximized: false,
        isFullScreen: false,
        isEdgeToEdge: false,
      });
    },
  );

  scenario(
    "enters and exits fullscreen via fullscreenchange in browser mode",
    async () => {
      delete win.airElectron;

      await mount();

      expectState({
        isMaximized: false,
        isFullScreen: false,
        isEdgeToEdge: false,
      });

      // Enter fullscreen
      setFullscreenElement(document.createElement("div"));
      await dispatchFullscreenChange();

      expectState({
        isMaximized: false,
        isFullScreen: true,
        isEdgeToEdge: true,
      });

      // Exit fullscreen
      setFullscreenElement(null);
      await dispatchFullscreenChange();

      expectState({
        isMaximized: false,
        isFullScreen: false,
        isEdgeToEdge: false,
      });
    },
  );

  scenario(
    "handles IPC query promise rejections gracefully without unhandled errors",
    async () => {
      bridge.isFullScreen.mockRejectedValue(new Error("IPC failed"));
      bridge.isMaximized.mockRejectedValue(new Error("IPC failed"));

      await mount();

      expectState({
        isMaximized: false,
        isFullScreen: false,
        isEdgeToEdge: false,
      });
    },
  );

  scenario(
    "ignores IPC query results that resolve after a newer onWindowStateChange push event",
    async () => {
      let resolveFsPromise: (val: boolean) => void = () => {};
      bridge.isFullScreen.mockImplementation(
        () =>
          new Promise<boolean>((settle) => {
            resolveFsPromise = settle;
          }),
      );

      await runAct(async () => {
        root!.render(<HookProbe onState={capture} />);
      });

      // a newer push arrives before the first query settles
      await pushWindowState({ isFullScreen: false, isMaximized: true });

      check(latestState?.isMaximized).toBe(true);
      check(latestState?.isFullScreen).toBe(false);

      // the older query now resolves as true, which is stale
      await runAct(async () => {
        resolveFsPromise(true);
      });

      // the stale query result must be ignored
      check(latestState?.isFullScreen).toBe(false);
    },
  );

  scenario(
    "prevents default on F11 keydown to disable uncoordinated fullscreen",
    async () => {
      await mount();

      const event = pressF11();

      check(event.defaultPrevented).toBe(true);
    },
  );

  scenario(
    "toggles native fullscreen on F11 when running on Linux",
    async () => {
      win.airElectron.platform = "linux";
      await mount();

      const event = pressF11();

      check(event.defaultPrevented).toBe(true);
      check(bridge.toggleFullScreen).toHaveBeenCalledTimes(1);
    },
  );

  scenario(
    "keeps F11 ignored outside Linux while still swallowing the platform default",
    async () => {
      await mount();

      const event = pressF11();

      check(event.defaultPrevented).toBe(true);
      check(bridge.toggleFullScreen).not.toHaveBeenCalled();
    },
  );

  scenario("does not toggle again while F11 auto-repeats", async () => {
    win.airElectron.platform = "linux";
    await mount();

    const event = pressF11({ repeat: true });

    check(event.defaultPrevented).toBe(true);
    check(bridge.toggleFullScreen).not.toHaveBeenCalled();
  });

  scenario(
    "updates document.body classes and data-edge-to-edge attribute",
    async () => {
      await mount();

      check(document.body.getAttribute(EDGE_ATTR)).toBeNull();
      check(document.body.classList.contains(PAD_ONE)).toBe(true);
      check(document.body.classList.contains(PAD_ZERO)).toBe(false);

      // Maximize window
      await pushWindowState({ isMaximized: true, isFullScreen: false });

      check(document.body.getAttribute(EDGE_ATTR)).toBe("true");
      check(document.body.classList.contains(PAD_ZERO)).toBe(true);
      check(document.body.classList.contains(PAD_ONE)).toBe(false);

      // Restore window
      await pushWindowState({ isMaximized: false, isFullScreen: false });

      check(document.body.getAttribute(EDGE_ATTR)).toBeNull();
      check(document.body.classList.contains(PAD_ONE)).toBe(true);
      check(document.body.classList.contains(PAD_ZERO)).toBe(false);
    },
  );
});
