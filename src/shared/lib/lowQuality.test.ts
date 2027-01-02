// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionGlobalConfig } from "framer-motion";
import {
  DEFAULT_LOW_QUALITY,
  LOW_QUALITY_STORAGE_KEY,
  applyLowQualityPreference,
  isLowQualityMode,
  useLowQualityStore,
} from "./lowQuality";
import { revealThemeChange } from "./themeReveal";

function savedValue(): unknown {
  const raw = localStorage.getItem(LOW_QUALITY_STORAGE_KEY);
  return raw
    ? (JSON.parse(raw) as { state?: { lowQuality?: unknown } }).state
        ?.lowQuality
    : undefined;
}

describe("low quality mode", () => {
  beforeEach(() => {
    localStorage.clear();
    useLowQualityStore.setState({ lowQuality: DEFAULT_LOW_QUALITY });
    applyLowQualityPreference(DEFAULT_LOW_QUALITY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("is off by default and turns nothing on", () => {
    expect(DEFAULT_LOW_QUALITY).toBe(false);
    expect(isLowQualityMode()).toBe(false);
    expect(document.documentElement.dataset.lowQuality).toBeUndefined();
    expect(MotionGlobalConfig.skipAnimations).toBe(false);
  });

  it("toggles, persists and applies immediately", () => {
    useLowQualityStore.getState().setLowQuality(true);

    expect(isLowQualityMode()).toBe(true);
    expect(savedValue()).toBe(true);
    expect(document.documentElement.dataset.lowQuality).toBe("true");
    expect(MotionGlobalConfig.skipAnimations).toBe(true);

    useLowQualityStore.getState().setLowQuality(false);

    expect(isLowQualityMode()).toBe(false);
    expect(savedValue()).toBe(false);
    expect(document.documentElement.dataset.lowQuality).toBeUndefined();
    expect(MotionGlobalConfig.skipAnimations).toBe(false);
  });

  it("reloads the saved value and ignores an invalid one", async () => {
    localStorage.setItem(
      LOW_QUALITY_STORAGE_KEY,
      JSON.stringify({ state: { lowQuality: true }, version: 0 }),
    );
    await useLowQualityStore.persist.rehydrate();
    expect(isLowQualityMode()).toBe(true);
    expect(MotionGlobalConfig.skipAnimations).toBe(true);

    localStorage.setItem(
      LOW_QUALITY_STORAGE_KEY,
      JSON.stringify({ state: { lowQuality: "yes" }, version: 0 }),
    );
    await useLowQualityStore.persist.rehydrate();
    expect(isLowQualityMode()).toBe(false);
    expect(document.documentElement.dataset.lowQuality).toBeUndefined();
  });

  it("follows a change written by the other window", async () => {
    localStorage.setItem(
      LOW_QUALITY_STORAGE_KEY,
      JSON.stringify({ state: { lowQuality: true }, version: 0 }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: LOW_QUALITY_STORAGE_KEY }),
    );
    await useLowQualityStore.persist.rehydrate();

    expect(isLowQualityMode()).toBe(true);
    expect(document.documentElement.dataset.lowQuality).toBe("true");
  });

  it("skips the theme reveal transition", () => {
    const startViewTransition = vi.fn();
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: startViewTransition,
    });
    try {
      const apply = vi.fn();
      useLowQualityStore.getState().setLowQuality(true);
      revealThemeChange(apply, { x: 10, y: 10 });

      expect(apply).toHaveBeenCalledTimes(1);
      expect(startViewTransition).not.toHaveBeenCalled();
    } finally {
      delete (document as { startViewTransition?: unknown })
        .startViewTransition;
    }
  });
});
