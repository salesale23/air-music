import React, { act } from "react";
import {
  afterEach as teardownEach,
  beforeEach as setupEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { useGlobalShortcuts as useGlobalHotkeys } from "./useGlobalShortcuts";
import type * as ShortcutHookTypes from "./useGlobalShortcuts";

type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "error";

type NowPlayingSummary = { id: string } | null;

const mockPlayerState: {
  volume: number;
  positionMs: number;
  durationMs: number;
  currentTrack: NowPlayingSummary;
  status: PlaybackStatus;
} = {
  volume: 1,
  positionMs: 10_000,
  durationMs: 60_000,
  currentTrack: null,
  status: "idle",
};

vi.mock("@/features/player", () => {
  return {
    playerEngine: {
      togglePlayPause: vi.fn(),
      seek: vi.fn((targetMs: number) => {
        mockPlayerState.positionMs = targetMs;
      }),
      setVolume: vi.fn((nextVolume: number) => {
        mockPlayerState.volume = nextVolume;
      }),
    },
    usePlayerStore: { getState: () => mockPlayerState },
    toVolumeGain: (volumeLevel: number) => volumeLevel,
    toVolumeLevel: (gainValue: number) => gainValue,
  };
});

import { playerEngine as mockableEngine } from "@/features/player";

const engine = mockableEngine;
import { useShortcutsStore as shortcutsState } from "@/features/shortcuts";

const INITIAL_VOLUME = 1;
const INITIAL_POSITION_MS = 10_000;
const INITIAL_DURATION_MS = 60_000;

type MountedContainer = HTMLDivElement;

interface MountedShortcuts {
  hostElement: MountedContainer;
  root: Root;
}

function resetPlayerState(): void {
  mockPlayerState.volume = INITIAL_VOLUME;
  mockPlayerState.positionMs = INITIAL_POSITION_MS;
  mockPlayerState.durationMs = INITIAL_DURATION_MS;
  mockPlayerState.currentTrack = null;
  mockPlayerState.status = "idle";
}

function makeOptions(
  overrides: Partial<ShortcutHookTypes.GlobalShortcutsOptions> = {},
): ShortcutHookTypes.GlobalShortcutsOptions {
  return {
    searchOpen: false,
    openSearch: vi.fn(),
    closeSearch: vi.fn(),
    rightPanelOpen: false,
    openRightPanel: vi.fn(),
    closeRightPanel: vi.fn(),
    fullscreenOpen: false,
    openFullscreen: vi.fn(),
    closeFullscreen: vi.fn(),
    ...overrides,
  };
}

function ShortcutHost({
  options,
}: {
  options: ShortcutHookTypes.GlobalShortcutsOptions;
}) {
  useGlobalHotkeys(options);
  return null;
}

function mountShortcuts(
  options: ShortcutHookTypes.GlobalShortcutsOptions,
): MountedShortcuts {
  const hostElement = document.createElement("div");
  document.body.appendChild(hostElement);
  const root = createRoot(hostElement);
  act(() => {
    root.render(<ShortcutHost options={options} />);
  });
  return { hostElement, root };
}

function dispatchKey(
  code: string,
  eventInit: Partial<KeyboardEventInit> = {},
  dispatchTarget: EventTarget = document,
): KeyboardEvent {
  const keyEvent = new KeyboardEvent("keydown", {
    code,
    bubbles: true,
    cancelable: true,
    ...eventInit,
  });
  act(() => {
    dispatchTarget.dispatchEvent(keyEvent);
  });
  return keyEvent;
}

function appendFocusedInput(): HTMLInputElement {
  const textField = document.createElement("input");
  document.body.appendChild(textField);
  textField.focus();
  return textField;
}

function patchPlayer(patch: Partial<typeof mockPlayerState>): void {
  Object.assign(mockPlayerState, patch);
}

function appendElement(tag: string): HTMLElement {
  const node = document.createElement(tag);
  document.body.appendChild(node);
  return node;
}

function appendRoleElement(role: string): HTMLDivElement {
  const node = document.createElement("div");
  node.setAttribute("role", role);
  document.body.appendChild(node);
  return node;
}

function appendDialogHost(): HTMLDivElement {
  const dialogHost = document.createElement("div");
  dialogHost.setAttribute("data-dialog-container", "true");
  document.body.appendChild(dialogHost);
  return dialogHost;
}

suite("useGlobalShortcuts", () => {
  let mounted: MountedShortcuts | null = null;

  function unmountCurrent(): void {
    if (!mounted) return;
    act(() => {
      mounted!.root.unmount();
    });
    document.body.removeChild(mounted.hostElement);
    mounted = null;
  }

  setupEach(() => {
    vi.clearAllMocks();
    resetPlayerState();
  });

  teardownEach(() => {
    unmountCurrent();
    const pageBody = document.body;
    pageBody.innerHTML = "";
  });

  scenario(
    "Space toggles play/pause and prevents the default page scroll",
    () => {
      mounted = mountShortcuts(makeOptions());
      const keyEvent = dispatchKey("Space");
      check(engine.togglePlayPause).toHaveBeenCalledTimes(1);
      check(keyEvent.defaultPrevented).toBe(true);
    },
  );

  scenario("does not toggle Play/Pause while typing in an input", () => {
    const field = appendFocusedInput();
    mounted = mountShortcuts(makeOptions());
    const keyEvent = dispatchKey("Space", {}, field);

    check(engine.togglePlayPause).not.toHaveBeenCalled();
    check(keyEvent.defaultPrevented).toBe(false);
  });

  scenario(
    "F opens Fullscreen Player when closed and a track is loaded, and closes it when open",
    () => {
      patchPlayer({ currentTrack: { id: "track-1" }, status: "playing" });

      const onOpenFullscreen = vi.fn();
      mounted = mountShortcuts(
        makeOptions({
          fullscreenOpen: false,
          openFullscreen: onOpenFullscreen,
        }),
      );
      dispatchKey("KeyF");
      check(onOpenFullscreen).toHaveBeenCalledTimes(1);

      unmountCurrent();

      const onCloseFullscreen = vi.fn();
      mounted = mountShortcuts(
        makeOptions({
          fullscreenOpen: true,
          closeFullscreen: onCloseFullscreen,
        }),
      );
      dispatchKey("KeyF");
      check(onCloseFullscreen).toHaveBeenCalledTimes(1);
    },
  );

  scenario("F does nothing when no track is loaded/playing", () => {
    patchPlayer({ currentTrack: null, status: "idle" });

    const onOpenFullscreen = vi.fn();
    mounted = mountShortcuts(
      makeOptions({ fullscreenOpen: false, openFullscreen: onOpenFullscreen }),
    );
    dispatchKey("KeyF");
    check(onOpenFullscreen).not.toHaveBeenCalled();
  });

  scenario(
    "Q opens the queue panel when closed and closes it when open",
    () => {
      const openQueuePanel = vi.fn();
      mounted = mountShortcuts(
        makeOptions({ rightPanelOpen: false, openRightPanel: openQueuePanel }),
      );
      dispatchKey("KeyQ");
      check(openQueuePanel).toHaveBeenCalledTimes(1);
      check(engine.togglePlayPause).not.toHaveBeenCalled();
      check(engine.seek).not.toHaveBeenCalled();

      unmountCurrent();

      const closeQueuePanel = vi.fn();
      mounted = mountShortcuts(
        makeOptions({ rightPanelOpen: true, closeRightPanel: closeQueuePanel }),
      );
      dispatchKey("KeyQ");
      check(closeQueuePanel).toHaveBeenCalledTimes(1);
    },
  );

  scenario("L does not open the queue panel", () => {
    const openQueuePanel = vi.fn();
    mounted = mountShortcuts(
      makeOptions({ rightPanelOpen: false, openRightPanel: openQueuePanel }),
    );
    dispatchKey("KeyL");
    check(openQueuePanel).not.toHaveBeenCalled();
  });

  scenario("M mutes and restores the previous volume level on toggle", () => {
    patchPlayer({ volume: 0.65 });
    mounted = mountShortcuts(makeOptions());

    dispatchKey("KeyM");
    check(engine.setVolume).toHaveBeenLastCalledWith(0);

    dispatchKey("KeyM");
    check(engine.setVolume).toHaveBeenLastCalledWith(0.65);
  });

  scenario(
    "/ opens Search and prevents the character from being typed elsewhere",
    () => {
      const onOpenSearch = vi.fn();
      mounted = mountShortcuts(makeOptions({ openSearch: onOpenSearch }));
      const keyEvent = dispatchKey("Slash");
      check(onOpenSearch).toHaveBeenCalledTimes(1);
      check(keyEvent.defaultPrevented).toBe(true);
    },
  );

  scenario(
    "does not open Search while the user is typing (e.g. a literal '/' in a field)",
    () => {
      const field = appendFocusedInput();

      const onOpenSearch = vi.fn();
      mounted = mountShortcuts(makeOptions({ openSearch: onOpenSearch }));
      const keyEvent = dispatchKey("Slash", {}, field);

      check(onOpenSearch).not.toHaveBeenCalled();
      check(keyEvent.defaultPrevented).toBe(false);
    },
  );

  scenario("seeks 5s backward and forward, clamped to [0, duration]", () => {
    patchPlayer({ positionMs: 10_000, durationMs: 60_000 });
    mounted = mountShortcuts(makeOptions());

    dispatchKey("ArrowRight");
    check(engine.seek).toHaveBeenLastCalledWith(15_000);

    patchPlayer({ positionMs: 15_000 });
    dispatchKey("ArrowLeft");
    check(engine.seek).toHaveBeenLastCalledWith(10_000);
  });

  scenario("does not seek before 0:00", () => {
    patchPlayer({ positionMs: 2_000 });
    mounted = mountShortcuts(makeOptions());
    dispatchKey("ArrowLeft");
    check(engine.seek).toHaveBeenLastCalledWith(0);
  });

  scenario("adjusts volume by 5%, clamped to [0, 1]", () => {
    patchPlayer({ volume: 0.6 });
    mounted = mountShortcuts(makeOptions());

    dispatchKey("ArrowUp");
    check(engine.setVolume).toHaveBeenLastCalledWith(0.65);

    patchPlayer({ volume: 0.6 });
    dispatchKey("ArrowDown");
    check(engine.setVolume).toHaveBeenLastCalledWith(0.55);

    patchPlayer({ volume: 0.98 });
    dispatchKey("ArrowUp");
    check(engine.setVolume).toHaveBeenLastCalledWith(1);
  });

  scenario(
    "lets a focused volume slider (role=slider) handle arrow keys instead of the global shortcut",
    () => {
      const slider = appendRoleElement("slider");

      mounted = mountShortcuts(makeOptions());
      const keyEvent = dispatchKey("ArrowUp", {}, slider);

      check(engine.setVolume).not.toHaveBeenCalled();
      check(keyEvent.defaultPrevented).toBe(false);
    },
  );

  scenario(
    "Space toggles playback even when a button happens to be focused",
    () => {
      const button = appendElement("button");

      mounted = mountShortcuts(makeOptions());
      const keyEvent = dispatchKey("Space", {}, button);

      check(engine.togglePlayPause).toHaveBeenCalledTimes(1);
      check(keyEvent.defaultPrevented).toBe(true);
    },
  );

  scenario(
    "ignores shortcuts combined with Ctrl/Cmd/Alt so browser shortcuts keep working",
    () => {
      mounted = mountShortcuts(makeOptions({ openFullscreen: vi.fn() }));

      const ctrlF = dispatchKey("KeyF", { ctrlKey: true });
      check(ctrlF.defaultPrevented).toBe(false);

      const altLeft = dispatchKey("ArrowLeft", { altKey: true });
      check(altLeft.defaultPrevented).toBe(false);
      check(engine.seek).not.toHaveBeenCalled();
    },
  );

  scenario("ignores shortcuts while a dialog is open", () => {
    appendDialogHost();

    mounted = mountShortcuts(makeOptions());
    dispatchKey("Space");
    dispatchKey("KeyF");

    check(engine.togglePlayPause).not.toHaveBeenCalled();
  });

  scenario(
    "does not fire the toggle shortcuts repeatedly while a key is held",
    () => {
      mounted = mountShortcuts(makeOptions());
      dispatchKey("Space", { repeat: false });
      dispatchKey("Space", { repeat: true });
      check(engine.togglePlayPause).toHaveBeenCalledTimes(1);
    },
  );

  scenario(
    "still allows held arrow keys to keep seeking/adjusting volume",
    () => {
      mounted = mountShortcuts(makeOptions());
      dispatchKey("ArrowRight", { repeat: true });
      check(engine.seek).toHaveBeenCalledTimes(1);
    },
  );

  suite("volume hotkey settings", () => {
    teardownEach(() => {
      shortcutsState.setState({ volumeStep: 0.05, volumeHoldRepeats: true });
    });

    scenario(
      "changes volume once per press when holding is set to one step",
      () => {
        shortcutsState.setState({ volumeHoldRepeats: false });
        patchPlayer({ volume: 0.5 });
        mounted = mountShortcuts(makeOptions());

        dispatchKey("ArrowUp");
        dispatchKey("ArrowUp", { repeat: true });
        dispatchKey("ArrowUp", { repeat: true });
        check(engine.setVolume).toHaveBeenCalledTimes(1);

        const heldKey = dispatchKey("ArrowUp", { repeat: true });
        check(heldKey.defaultPrevented).toBe(true);
      },
    );

    scenario("keeps changing volume while held by default", () => {
      patchPlayer({ volume: 0.5 });
      mounted = mountShortcuts(makeOptions());
      dispatchKey("ArrowDown");
      dispatchKey("ArrowDown", { repeat: true });
      dispatchKey("ArrowDown", { repeat: true });
      check(engine.setVolume).toHaveBeenCalledTimes(3);
    });

    scenario("uses the chosen volume step", () => {
      shortcutsState.setState({ volumeStep: 0.1 });
      patchPlayer({ volume: 0.5 });
      mounted = mountShortcuts(makeOptions());
      dispatchKey("ArrowUp");
      check(engine.setVolume).toHaveBeenLastCalledWith(0.6);
    });
  });

  suite("Escape priority", () => {
    scenario(
      "closes Search first when Search, the right panel and Fullscreen are all open",
      () => {
        const onCloseSearch = vi.fn();
        const onCloseQueue = vi.fn();
        const onCloseFullscreen = vi.fn();
        mounted = mountShortcuts(
          makeOptions({
            searchOpen: true,
            closeSearch: onCloseSearch,
            rightPanelOpen: true,
            closeRightPanel: onCloseQueue,
            fullscreenOpen: true,
            closeFullscreen: onCloseFullscreen,
          }),
        );
        dispatchKey("Escape");
        check(onCloseSearch).toHaveBeenCalledTimes(1);
        check(onCloseQueue).not.toHaveBeenCalled();
        check(onCloseFullscreen).not.toHaveBeenCalled();
      },
    );

    scenario(
      "closes the right panel next once Search is already closed",
      () => {
        const onCloseQueue = vi.fn();
        const onCloseFullscreen = vi.fn();
        mounted = mountShortcuts(
          makeOptions({
            searchOpen: false,
            rightPanelOpen: true,
            closeRightPanel: onCloseQueue,
            fullscreenOpen: true,
            closeFullscreen: onCloseFullscreen,
          }),
        );
        dispatchKey("Escape");
        check(onCloseQueue).toHaveBeenCalledTimes(1);
        check(onCloseFullscreen).not.toHaveBeenCalled();
      },
    );

    scenario("closes Fullscreen Player next", () => {
      const onCloseFullscreen = vi.fn();
      mounted = mountShortcuts(
        makeOptions({
          searchOpen: false,
          rightPanelOpen: false,
          fullscreenOpen: true,
          closeFullscreen: onCloseFullscreen,
        }),
      );
      dispatchKey("Escape");
      check(onCloseFullscreen).toHaveBeenCalledTimes(1);
    });

    scenario(
      "falls back to the caller's Escape handler last (e.g. navigating back on the artist page)",
      () => {
        const escapeFallback = vi.fn(() => true);
        mounted = mountShortcuts(
          makeOptions({ onEscapeFallback: escapeFallback }),
        );
        const keyEvent = dispatchKey("Escape");
        check(escapeFallback).toHaveBeenCalledTimes(1);
        check(keyEvent.defaultPrevented).toBe(true);
      },
    );

    scenario(
      "does nothing when there is no dismissible overlay open and the fallback declines",
      () => {
        const escapeFallback = vi.fn(() => false);
        mounted = mountShortcuts(
          makeOptions({ onEscapeFallback: escapeFallback }),
        );
        const keyEvent = dispatchKey("Escape");
        check(keyEvent.defaultPrevented).toBe(false);
      },
    );

    scenario(
      "does nothing when there is no dismissible overlay and no fallback is provided",
      () => {
        mounted = mountShortcuts(makeOptions());
        const keyEvent = dispatchKey("Escape");
        check(keyEvent.defaultPrevented).toBe(false);
      },
    );

    scenario(
      "defers to an open dialog instead of closing Search itself",
      () => {
        appendDialogHost();

        const onCloseSearch = vi.fn();
        mounted = mountShortcuts(
          makeOptions({ searchOpen: true, closeSearch: onCloseSearch }),
        );
        dispatchKey("Escape");
        check(onCloseSearch).not.toHaveBeenCalled();
      },
    );

    scenario(
      "still closes Search on Escape even while the search input is focused",
      () => {
        const field = appendFocusedInput();

        const onCloseSearch = vi.fn();
        mounted = mountShortcuts(
          makeOptions({ searchOpen: true, closeSearch: onCloseSearch }),
        );
        dispatchKey("Escape", {}, field);
        check(onCloseSearch).toHaveBeenCalledTimes(1);
      },
    );
  });
});
