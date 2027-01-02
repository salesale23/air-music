// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionGlobalConfig } from "framer-motion";
import {
  ANIMATIONS_STORAGE_KEY,
  DEFAULT_ANIMATIONS,
  applyAnimationsPreference,
  areAnimationsEnabled,
  useAnimationsStore,
} from "./animations";
import {
  DEFAULT_LOW_QUALITY,
  applyLowQualityPreference,
  useLowQualityStore,
} from "./lowQuality";

function savedValue(): unknown {
  const raw = localStorage.getItem(ANIMATIONS_STORAGE_KEY);
  return raw
    ? (JSON.parse(raw) as { state?: { animations?: unknown } }).state
        ?.animations
    : undefined;
}

describe("animations setting", () => {
  beforeEach(() => {
    localStorage.clear();
    useLowQualityStore.setState({ lowQuality: DEFAULT_LOW_QUALITY });
    applyLowQualityPreference(DEFAULT_LOW_QUALITY);
    useAnimationsStore.setState({ animations: DEFAULT_ANIMATIONS });
    applyAnimationsPreference(DEFAULT_ANIMATIONS);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("is on by default and marks the document", () => {
    expect(DEFAULT_ANIMATIONS).toBe(true);
    expect(areAnimationsEnabled()).toBe(true);
    expect(document.documentElement.dataset.animations).toBe("true");
    expect(MotionGlobalConfig.skipAnimations).toBe(false);
  });

  it("toggles, persists and applies immediately", () => {
    useAnimationsStore.getState().setAnimations(false);

    expect(areAnimationsEnabled()).toBe(false);
    expect(savedValue()).toBe(false);
    expect(document.documentElement.dataset.animations).toBe("false");
    expect(MotionGlobalConfig.skipAnimations).toBe(true);

    useAnimationsStore.getState().setAnimations(true);

    expect(areAnimationsEnabled()).toBe(true);
    expect(savedValue()).toBe(true);
    expect(document.documentElement.dataset.animations).toBe("true");
    expect(MotionGlobalConfig.skipAnimations).toBe(false);
  });

  it("is off while low quality mode is on and comes back afterwards", () => {
    useLowQualityStore.getState().setLowQuality(true);

    expect(areAnimationsEnabled()).toBe(false);
    expect(MotionGlobalConfig.skipAnimations).toBe(true);

    useLowQualityStore.getState().setLowQuality(false);

    expect(areAnimationsEnabled()).toBe(true);
    expect(MotionGlobalConfig.skipAnimations).toBe(false);
    // low quality never touches the saved Animations choice (still the default)
    expect(savedValue()).toBe(true);
  });

  it("stays off when low quality is switched off while animations are off", () => {
    useAnimationsStore.getState().setAnimations(false);
    useLowQualityStore.getState().setLowQuality(true);
    useLowQualityStore.getState().setLowQuality(false);

    expect(areAnimationsEnabled()).toBe(false);
    expect(MotionGlobalConfig.skipAnimations).toBe(true);
  });

  it("reloads the saved value and ignores an invalid one", async () => {
    localStorage.setItem(
      ANIMATIONS_STORAGE_KEY,
      JSON.stringify({ state: { animations: false }, version: 0 }),
    );
    await useAnimationsStore.persist.rehydrate();
    expect(areAnimationsEnabled()).toBe(false);
    expect(document.documentElement.dataset.animations).toBe("false");
    expect(MotionGlobalConfig.skipAnimations).toBe(true);

    localStorage.setItem(
      ANIMATIONS_STORAGE_KEY,
      JSON.stringify({ state: { animations: "no" }, version: 0 }),
    );
    await useAnimationsStore.persist.rehydrate();
    expect(areAnimationsEnabled()).toBe(true);
    expect(document.documentElement.dataset.animations).toBe("true");
  });

  it("follows a change written by the other window", async () => {
    localStorage.setItem(
      ANIMATIONS_STORAGE_KEY,
      JSON.stringify({ state: { animations: false }, version: 0 }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: ANIMATIONS_STORAGE_KEY }),
    );
    await useAnimationsStore.persist.rehydrate();

    expect(areAnimationsEnabled()).toBe(false);
    expect(document.documentElement.dataset.animations).toBe("false");
  });
});
