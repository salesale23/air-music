import React, { act } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import {
  useWindowDrag,
  resetWindowDragTimeForTests,
} from "./useWindowDrag";

function DragTestComponent(props: {
  topAreaHeight?: number;
  dragThreshold?: number;
}) {
  useWindowDrag(props);
  return (
    <div id="root-test">
      <div id="empty-drag-area" style={{ height: 32 }} />
      <button id="test-button">Click Me</button>
      <div id="below-area" style={{ height: 200 }} />
    </div>
  );
}

const clickBase = { button: 0, bubbles: true, cancelable: true };

function pointerEvent(
  type: "pointerdown" | "pointermove" | "pointerup",
  clientX: number,
  clientY: number,
  screenX: number,
  screenY: number,
) {
  return new PointerEvent(type, {
    ...clickBase,
    clientX,
    clientY,
    screenX,
    screenY,
    pointerType: "mouse",
  });
}

function doubleClick(clientX: number, clientY: number) {
  return new MouseEvent("dblclick", { ...clickBase, clientX, clientY });
}

// a press in the empty top strip followed by pointer moves on the window
function pressTop() {
  const area = document.getElementById("empty-drag-area")!;
  area.dispatchEvent(pointerEvent("pointerdown", 50, 10, 100, 100));
  return area;
}

function moveOnWindow(clientX: number, clientY: number) {
  window.dispatchEvent(
    pointerEvent("pointermove", clientX, clientY, clientX + 50, clientY + 90),
  );
}

describe("useWindowDrag", () => {
  let container: HTMLDivElement;
  let root: Root;
  let mockDragStart: any;
  let mockDragMove: any;
  let mockDragEnd: any;
  let mockToggleMaximize: any;

  const render = async (
    props: { topAreaHeight?: number; dragThreshold?: number } = {
      topAreaHeight: 32,
      dragThreshold: 5,
    },
  ) => {
    await act(async () => {
      root.render(<DragTestComponent {...props} />);
    });
  };

  beforeEach(async () => {
    resetWindowDragTimeForTests();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    mockDragStart = vi.fn();
    mockDragMove = vi.fn();
    mockDragEnd = vi.fn();
    mockToggleMaximize = vi.fn();

    (window as any).airElectron = {
      dragStart: mockDragStart,
      dragMove: mockDragMove,
      dragEnd: mockDragEnd,
      toggleMaximize: mockToggleMaximize,
    };
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    delete (window as any).airElectron;
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
    vi.restoreAllMocks();
  });

  it("does not drag on single click inside the top drag area", async () => {
    await render();

    pressTop();
    window.dispatchEvent(pointerEvent("pointerup", 50, 10, 100, 100));

    expect(mockDragMove).not.toHaveBeenCalled();
  });

  it("does not drag on button or interactive elements", async () => {
    await render();

    const button = document.getElementById("test-button")!;
    button.dispatchEvent(pointerEvent("pointerdown", 50, 10, 100, 100));
    moveOnWindow(80, 30);

    expect(mockDragMove).not.toHaveBeenCalled();
  });

  it("triggers drag when movement exceeds drag threshold in drag region", async () => {
    await render();

    pressTop();
    // Movement less than threshold (e.g. 2px)
    moveOnWindow(52, 10);
    expect(mockDragMove).not.toHaveBeenCalled();

    // Movement exceeding threshold (e.g. 10px total from start)
    moveOnWindow(60, 15);

    expect(mockDragMove).toHaveBeenCalledWith(10, 5);
  });

  it("does not drag when pointerdown is outside top area without data-window-drag", async () => {
    await render();

    const belowArea = document.getElementById("below-area")!;
    belowArea.dispatchEvent(pointerEvent("pointerdown", 50, 100, 100, 200));
    moveOnWindow(80, 150);

    expect(mockDragMove).not.toHaveBeenCalled();
  });

  it("toggles maximize on double click on non-interactive area", async () => {
    await render({ topAreaHeight: 32 });

    const area = document.getElementById("empty-drag-area")!;
    area.dispatchEvent(doubleClick(50, 10));

    expect(mockToggleMaximize).toHaveBeenCalledTimes(1);
  });

  it("does not toggle maximize on double click on button", async () => {
    await render({ topAreaHeight: 32 });

    const button = document.getElementById("test-button")!;
    button.dispatchEvent(doubleClick(50, 10));

    expect(mockToggleMaximize).not.toHaveBeenCalled();
  });

  it("does not toggle maximize on double click after dragging window", async () => {
    await render();

    const area = pressTop();
    moveOnWindow(60, 15);
    window.dispatchEvent(pointerEvent("pointerup", 60, 15, 110, 105));
    area.dispatchEvent(doubleClick(60, 15));

    expect(mockToggleMaximize).not.toHaveBeenCalled();
  });

  describe("on linux", () => {
    beforeEach(() => {
      (window as any).airElectron.platform = "linux";
    });

    it("starts a native move drag through the bridge (WebKitGTK has no CSS app-region)", async () => {
      await render();

      pressTop();
      // below the threshold nothing is sent to the backend
      moveOnWindow(52, 10);
      expect(mockDragStart).not.toHaveBeenCalled();
      expect(mockDragMove).not.toHaveBeenCalled();

      moveOnWindow(60, 15);
      expect(mockDragStart).toHaveBeenCalledTimes(1);
      expect(mockDragMove).toHaveBeenCalledWith(10, 5);
      expect(mockToggleMaximize).not.toHaveBeenCalled();

      window.dispatchEvent(pointerEvent("pointerup", 60, 15, 110, 105));
      expect(mockDragEnd).toHaveBeenCalledTimes(1);
    });

    it("does not install the old app-region drag strip on linux", async () => {
      await render({ topAreaHeight: 40 });

      expect(document.getElementById("window-drag-strip")).toBeNull();
      expect(
        document.documentElement.classList.contains("native-window-drag"),
      ).toBe(false);
    });
  });
});
