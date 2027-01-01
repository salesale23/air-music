import React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CircleDitherCanvas, {
  DITHER_RESIZE_SETTLE_MS,
} from "./CircleDitherCanvas";

describe("CircleDitherCanvas", () => {
  let host: HTMLDivElement;
  let tree: Root;
  let viewport = { width: 800, height: 600 };
  let display = { width: 1920, height: 1080 };
  let onResize: (() => void) | null = null;
  const readPixels = vi.fn((_x: number, _y: number, w: number, h: number) => ({
    data: new Uint8ClampedArray(w * h * 4),
  }));

  const fakeContext = () =>
    new Proxy(
      { getImageData: readPixels } as Record<string | symbol, unknown>,
      {
        get: (target, key) => (key in target ? target[key] : vi.fn()),
        set: () => true,
      },
    );

  const fakeImage = () =>
    class {
      onload: (() => void) | null = null;
      crossOrigin = "";
      width = 1600;
      height = 900;
      naturalWidth = 1600;
      naturalHeight = 900;
      set src(_value: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    };

  const rect = () =>
    ({
      ...viewport,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: viewport.width,
      bottom: viewport.height,
      toJSON: () => ({}),
    }) as DOMRect;

  beforeEach(() => {
    vi.useFakeTimers();
    viewport = { width: 800, height: 600 };
    display = { width: 1920, height: 1080 };
    readPixels.mockClear();
    vi.spyOn(window, "screen", "get").mockImplementation(
      () => display as Screen,
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          onResize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("Image", fakeImage());
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      fakeContext() as never,
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      rect,
    );
    Object.defineProperty(window, "devicePixelRatio", {
      value: 1,
      configurable: true,
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    tree = createRoot(host);
  });

  afterEach(() => {
    act(() => tree.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function mount() {
    act(() => tree.render(<CircleDitherCanvas src="clouds.jpg" />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    return host.querySelector("canvas")!;
  }

  it("draws once at screen size, centered, right after the image loads", async () => {
    const canvas = await mount();
    expect([canvas.width, canvas.height]).toEqual([1920, 1080]);
    expect([canvas.style.width, canvas.style.height]).toEqual([
      "1920px",
      "1080px",
    ]);
    expect(canvas.className).toContain("-translate-x-1/2");
    expect(readPixels).toHaveBeenCalledTimes(1);
  });

  it("keeps the same dots while the window maximizes and restores: no stretch, no redraw", async () => {
    const canvas = await mount();
    readPixels.mockClear();
    for (const [width, height] of [
      [1100, 700],
      [1500, 900],
      [1920, 1080],
      [800, 600],
    ]) {
      viewport = { width, height };
      act(() => {
        onResize?.();
        vi.advanceTimersByTime(30);
      });
    }
    act(() => vi.advanceTimersByTime(DITHER_RESIZE_SETTLE_MS * 2));
    expect([canvas.width, canvas.height]).toEqual([1920, 1080]);
    expect(readPixels).not.toHaveBeenCalled();
  });

  it("redraws once for a screen with a different size", async () => {
    const canvas = await mount();
    readPixels.mockClear();
    display = { width: 2560, height: 1440 };
    act(() => onResize?.());
    expect(readPixels).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(DITHER_RESIZE_SETTLE_MS));
    expect([canvas.width, canvas.height]).toEqual([2560, 1440]);
    expect(readPixels).toHaveBeenCalledTimes(1);
  });
});
