import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import WindowControls from "./WindowControls";
import type { WindowState } from "../../../../electron/preload";

type WindowStateListener = (state: WindowState) => void;
interface ListenerSlot {
  listener: WindowStateListener | null;
}

const SELECTORS = {
  minimize: "button[aria-label='Hide window']",
  maximize: "button[aria-label='Fill the screen']",
  close: "button[aria-label='Dismiss']",
  exitFullscreen: "button[aria-label='Leave full screen']",
  restore: "button[aria-label='Unmaximize window']",
} as const;

function installElectronBridge(slot: ListenerSlot) {
  const bridge = {
    minimize: vi.fn().mockResolvedValue(undefined),
    toggleMaximize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    isFullScreen: vi.fn().mockResolvedValue(false),
    isMaximized: vi.fn().mockResolvedValue(false),
    onWindowStateChange: (callback: WindowStateListener) => {
      slot.listener = callback;
      return () => {
        slot.listener = null;
      };
    },
  };
  (window as any).airElectron = bridge;
  return bridge;
}

describe("WindowControls", () => {
  let container: HTMLDivElement;
  let root: Root;
  let slot: ListenerSlot;
  let bridge: ReturnType<typeof installElectronBridge>;

  const button = (selector: string) =>
    container.querySelector(selector) as HTMLButtonElement;

  async function renderControls() {
    await act(async () => {
      root.render(<WindowControls />);
    });
  }

  async function click(target: HTMLButtonElement) {
    await act(async () => {
      target.click();
    });
  }

  async function emitState(state: WindowState) {
    await act(async () => {
      slot.listener?.(state);
    });
  }

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    slot = { listener: null };
    bridge = installElectronBridge(slot);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    delete (window as any).airElectron;
    container.remove();
    vi.restoreAllMocks();
  });

  it("renders buttons and handles maximize and close actions", async () => {
    await renderControls();

    const minimizeBtn = button(SELECTORS.minimize);
    const maximizeBtn = button(SELECTORS.maximize);
    const closeBtn = button(SELECTORS.close);

    expect(minimizeBtn).toBeDefined();
    expect(maximizeBtn).toBeDefined();
    expect(closeBtn).toBeDefined();
    expect(minimizeBtn.disabled).toBe(false);

    await click(minimizeBtn);
    expect(bridge.minimize).toHaveBeenCalledTimes(1);

    await click(maximizeBtn);
    expect(bridge.toggleMaximize).toHaveBeenCalledTimes(1);

    await click(closeBtn);
    expect(bridge.close).toHaveBeenCalledTimes(1);
  });

  it("disables minimize button when initialized in fullscreen mode", async () => {
    bridge.isFullScreen.mockResolvedValue(true);
    await renderControls();

    const minimizeBtn = button(SELECTORS.minimize);
    const maximizeBtn = button(SELECTORS.exitFullscreen);

    expect(minimizeBtn.disabled).toBe(true);
    expect(minimizeBtn.getAttribute("aria-disabled")).toBe("true");
    expect(maximizeBtn).toBeDefined();

    await click(minimizeBtn);
    expect(bridge.minimize).not.toHaveBeenCalled();
  });

  it("updates minimize button state and tooltips when windowState changes dynamically", async () => {
    await renderControls();

    const minimizeBtn = button(SELECTORS.minimize);
    expect(minimizeBtn.disabled).toBe(false);

    // transition to fullscreen
    await emitState({ isFullScreen: true, isMaximized: false });

    expect(minimizeBtn.disabled).toBe(true);
    const exitFullscreenBtn = button(SELECTORS.exitFullscreen);
    expect(exitFullscreenBtn).toBeDefined();

    // clicking minimize in fullscreen should not trigger IPC
    await click(minimizeBtn);
    expect(bridge.minimize).not.toHaveBeenCalled();

    // exit fullscreen
    await emitState({ isFullScreen: false, isMaximized: true });

    expect(minimizeBtn.disabled).toBe(false);
    const restoreBtn = button(SELECTORS.restore);
    expect(restoreBtn).toBeDefined();
  });

  it("disables minimize button when running on Hyprland", async () => {
    (window as any).airElectron.isHyprland = true;
    await renderControls();

    const minimizeBtn = button(SELECTORS.minimize);
    expect(minimizeBtn.disabled).toBe(true);
    expect(minimizeBtn.getAttribute("aria-disabled")).toBe("true");

    await click(minimizeBtn);
    expect(bridge.minimize).not.toHaveBeenCalled();
  });
});
