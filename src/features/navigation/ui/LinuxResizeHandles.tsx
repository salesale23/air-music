import type { CSSProperties } from "react";

type EdgeDirection = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

interface Handle {
  direction: EdgeDirection;
  cursor: string;
  style: CSSProperties;
}

// thin strips along the window border plus a slightly larger square on each corner
const BAND = 4;
const CORNER = 8;

const HANDLES: Handle[] = [
  { direction: "n", cursor: "ns-resize", style: { top: 0, left: CORNER, right: CORNER, height: BAND } },
  { direction: "s", cursor: "ns-resize", style: { bottom: 0, left: CORNER, right: CORNER, height: BAND } },
  { direction: "w", cursor: "ew-resize", style: { left: 0, top: CORNER, bottom: CORNER, width: BAND } },
  { direction: "e", cursor: "ew-resize", style: { right: 0, top: CORNER, bottom: CORNER, width: BAND } },
  { direction: "nw", cursor: "nwse-resize", style: { top: 0, left: 0, width: CORNER, height: CORNER } },
  { direction: "ne", cursor: "nesw-resize", style: { top: 0, right: 0, width: CORNER, height: CORNER } },
  { direction: "sw", cursor: "nesw-resize", style: { bottom: 0, left: 0, width: CORNER, height: CORNER } },
  { direction: "se", cursor: "nwse-resize", style: { bottom: 0, right: 0, width: CORNER, height: CORNER } },
];

/**
 * Linux (GTK) resize grips for the frameless main window.
 *
 * Windows keeps a native resize border on an undecorated window and macOS handles its own
 * edges; on Linux a decorations:false GTK window has nothing to grab. These invisible
 * strips sit on the window border and ask the backend to start a native resize drag
 * (window:resize-start -> GTK begin_resize_drag), so resizing goes through the same
 * compositor move/resize loop as a decorated window.
 */
export default function LinuxResizeHandles() {
  const api = typeof window !== "undefined" ? window.airElectron : undefined;
  if (!api || api.platform !== "linux" || !api.startResize) return null;
  return (
    <>
      {HANDLES.map((handle) => (
        <div
          key={handle.direction}
          aria-hidden="true"
          data-no-window-drag="true"
          data-linux-resize-handle={handle.direction}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            api.startResize?.(handle.direction);
          }}
          style={{
            position: "fixed",
            zIndex: 2147483000,
            background: "transparent",
            cursor: handle.cursor,
            touchAction: "none",
            ...handle.style,
          }}
        />
      ))}
    </>
  );
}
