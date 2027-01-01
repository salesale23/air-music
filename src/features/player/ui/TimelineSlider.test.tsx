import React, { act } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { TimelineSlider, formatPlaybackTime } from "./TimelineSlider";

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("framer-motion", () => {
  const cache: Record<string, any> = {};
  return {
    AnimatePresence: ({ children }: any) => <>{children}</>,
    motion: new Proxy(
      {},
      {
        get: (_target, prop: string) => {
          if (!cache[prop]) {
            cache[prop] = React.forwardRef(
              ({ children, className, style, ...props }: any, ref: any) => {
                const cleanProps = { ...props };
                delete cleanProps.layout;
                delete cleanProps.initial;
                delete cleanProps.animate;
                delete cleanProps.exit;
                delete cleanProps.transition;
                return React.createElement(
                  prop,
                  { ref, className, style, ...cleanProps },
                  children,
                );
              },
            );
          }
          return cache[prop];
        },
      },
    ),
  };
});

describe("TimelineSlider Component", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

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

  it("formats playback time correctly", () => {
    const cases: Array<[number, string]> = [
      [0, "0:00"],
      [65000, "1:05"],
      [3600000, "60:00"],
    ];
    for (const [ms, label] of cases) {
      expect(formatPlaybackTime(ms)).toBe(label);
    }
  });

  it("renders with seek slider and shows formatted time", () => {
    const handleSeek = vi.fn();
    act(() => {
      root?.render(
        <TimelineSlider
          positionMs={30000}
          durationMs={180000}
          onSeek={handleSeek}
          showTime
        />,
      );
    });

    const slider = container?.querySelector('[role="slider"]');
    const shows = (text: string) => container?.textContent?.includes(text);
    expect([slider !== null, shows("0:30"), shows("3:00")]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("handles keyboard seek (ArrowRight/ArrowLeft/Home/End)", () => {
    const handleSeek = vi.fn();
    act(() => {
      root?.render(
        <TimelineSlider
          positionMs={30000}
          durationMs={180000}
          onSeek={handleSeek}
        />,
      );
    });

    const slider = container?.querySelector('[role="slider"]') as HTMLElement;
    const press = (key: string) =>
      act(() => {
        slider.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
      });
    const steps: Array<[string, number]> = [
      ["ArrowRight", 35000],
      ["ArrowLeft", 25000],
      ["Home", 0],
      ["End", 180000],
    ];
    for (const [key, target] of steps) {
      press(key);
      expect(handleSeek).toHaveBeenLastCalledWith(target);
    }
  });
});
