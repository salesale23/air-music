import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LIQUID_GLASS,
  LIQUID_GLASS_STORAGE_KEY,
  applyLiquidGlassPreference,
  useLiquidGlassStore,
} from "./liquidGlass";

function savedValue(): unknown {
  const raw = localStorage.getItem(LIQUID_GLASS_STORAGE_KEY);
  return raw
    ? (JSON.parse(raw) as { state?: { liquidGlass?: unknown } }).state
        ?.liquidGlass
    : undefined;
}

describe("liquid glass style", () => {
  beforeEach(() => {
    localStorage.clear();
    useLiquidGlassStore.setState({ liquidGlass: DEFAULT_LIQUID_GLASS });
    applyLiquidGlassPreference(DEFAULT_LIQUID_GLASS);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("is off by default and marks nothing on the document", () => {
    expect(DEFAULT_LIQUID_GLASS).toBe(false);
    expect(useLiquidGlassStore.getState().liquidGlass).toBe(false);
    expect(document.documentElement.dataset.liquidGlass).toBeUndefined();
  });

  it("toggles, persists and applies the attribute immediately", () => {
    useLiquidGlassStore.getState().setLiquidGlass(true);

    expect(useLiquidGlassStore.getState().liquidGlass).toBe(true);
    expect(savedValue()).toBe(true);
    expect(document.documentElement.dataset.liquidGlass).toBe("true");

    useLiquidGlassStore.getState().setLiquidGlass(false);

    expect(useLiquidGlassStore.getState().liquidGlass).toBe(false);
    expect(savedValue()).toBe(false);
    expect(document.documentElement.dataset.liquidGlass).toBeUndefined();
  });

  it("reloads the saved value and ignores an invalid one", async () => {
    localStorage.setItem(
      LIQUID_GLASS_STORAGE_KEY,
      JSON.stringify({ state: { liquidGlass: true }, version: 0 }),
    );
    await useLiquidGlassStore.persist.rehydrate();
    expect(useLiquidGlassStore.getState().liquidGlass).toBe(true);
    expect(document.documentElement.dataset.liquidGlass).toBe("true");

    localStorage.setItem(
      LIQUID_GLASS_STORAGE_KEY,
      JSON.stringify({ state: { liquidGlass: "yes" }, version: 0 }),
    );
    await useLiquidGlassStore.persist.rehydrate();
    expect(useLiquidGlassStore.getState().liquidGlass).toBe(false);
    expect(document.documentElement.dataset.liquidGlass).toBeUndefined();
  });

  it("stays separate from the low quality attribute so CSS can prioritize it", () => {
    const root = document.documentElement;
    root.dataset.lowQuality = "true";
    useLiquidGlassStore.getState().setLiquidGlass(true);

    expect(root.dataset.lowQuality).toBe("true");
    expect(root.dataset.liquidGlass).toBe("true");

    delete root.dataset.lowQuality;
  });
});
