import React, { act } from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import {
  PlayerMorphIcon,
  ICON_PLAY,
  ICON_PAUSE,
  ICON_VOLUME_MUTE,
} from "./morphPlayerIcons";

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("PlayerMorphIcon rendered markup", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const show = (icon: typeof ICON_PLAY) => {
    act(() => {
      root?.render(<PlayerMorphIcon icon={icon} size={16} />);
    });
    return container!;
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    container = null;
    root = null;
  });

  it("paints fill on the svg root so shapes inherit it (no lucide stroke)", () => {
    const svg = show(ICON_PLAY).querySelector("svg");
    // MorphIcon defaults to stroke=currentColor (lucide style), which fattens
    // every fill shape; play/pause use nonzero because their morph overlaps
    // source and target subpaths mid-flight.
    expect([
      svg?.getAttribute("fill"),
      svg?.getAttribute("fill-rule"),
      svg?.getAttribute("stroke"),
    ]).toEqual(["currentColor", "nonzero", "none"]);

    const path = svg?.querySelector("path");
    // solar Play Bold geometry (canonical resampling rounds to 4 decimals)
    expect([
      path !== null,
      path?.getAttribute("d")?.startsWith("M21.4086 9.3526"),
    ]).toEqual([true, true]);
  });

  it("shows the pause endpoint geometry for the pause icon", () => {
    const path = show(ICON_PAUSE).querySelector("path");
    expect(path?.getAttribute("d")?.startsWith("M2 6C2 4.1144")).toBe(true);
  });

  it("keeps evenodd fill rule for icons whose geometry needs it", () => {
    const svg = show(ICON_VOLUME_MUTE).querySelector("svg");
    // the mute slash crosses the speaker body
    expect(svg?.getAttribute("fill-rule")).toBe("evenodd");
  });

  it("keeps the VolumePicker mute geometry verbatim (solar VolumeCross Bold)", () => {
    const path = show(ICON_VOLUME_MUTE).querySelector("path");
    expect(path?.getAttribute("d")?.startsWith("M20.5145 6.3164")).toBe(true);
  });
});
