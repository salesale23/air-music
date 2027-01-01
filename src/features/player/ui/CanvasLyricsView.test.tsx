import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { detectParser } from "@braccato/parsers";
import {
  resetWindowDragTimeForTests,
  useWindowDrag,
} from "@/shared/hooks/useWindowDrag";
import { CanvasLyricsView } from "./CanvasLyricsView";

const seek = vi.hoisted(() => vi.fn());

vi.mock("../engine/playerEngine", () => ({
  playerEngine: {
    seek,
    getSnapshot: () => ({ status: "paused" }),
  },
}));

vi.mock("../hooks/pixelSnap", () => ({
  snapStage: () => ({ width: 600, height: 400, dpr: 1 }),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const LRC = Array.from({ length: 12 }, (_, index) => {
  const seconds = 5 + index * 4;
  const stamp = String(seconds).padStart(2, "0");
  return `[00:${stamp}.00]line number ${index + 1}`;
}).join("\n");

function contextStub(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} };
  const fallback = (key: string) => {
    if (key === "measureText")
      return (text: string) => ({
        width: text.length * 16,
        fontBoundingBoxAscent: 30,
        fontBoundingBoxDescent: 8,
      });
    if (key === "createLinearGradient") return () => gradient;
    return () => {};
  };
  return new Proxy({} as Record<string, unknown>, {
    get(target, key) {
      if (key in target) return target[key as string];
      return fallback(key as string);
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function Stage() {
  useWindowDrag();
  return <CanvasLyricsView lyrics={detectParser(LRC).parse(LRC)} />;
}

function canvasOf(host: HTMLElement): HTMLCanvasElement {
  const canvas = host.querySelector<HTMLCanvasElement>("canvas.inset-0");
  if (!canvas) throw new Error("lyrics canvas is missing");
  return canvas;
}

// the first lyric line starts at TOP_INSET_PX (96px, below the floating top pill)
const FIRST_LINE_Y = 110;

function gesture(target: Element, type: string, clientY: number) {
  const init = {
    screenY: clientY,
    screenX: 120,
    clientY,
    clientX: 120,
    button: 0,
    bubbles: true,
  };
  target.dispatchEvent(new MouseEvent(type, init));
}

describe("CanvasLyricsView clicks", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetWindowDragTimeForTests();
    seek.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => contextStub() as never,
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {}
        observe() {
          this.callback();
        }
        disconnect() {}
      },
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(<Stage />);
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("seeks to a lyric line on a normal click", () => {
    const canvas = canvasOf(container);
    for (const type of ["pointerdown", "click"])
      gesture(canvas, type, FIRST_LINE_Y);
    expect(seek).toHaveBeenCalledTimes(1);
  });

  it("ignores the click that ends a window drag from the top strip", () => {
    const canvas = canvasOf(container);
    gesture(canvas, "pointerdown", 10);
    for (const type of ["pointermove", "pointerup"]) {
      gesture(window.document.body, type, 200);
    }
    gesture(canvas, "click", FIRST_LINE_Y);
    expect(seek).not.toHaveBeenCalled();
  });
});
