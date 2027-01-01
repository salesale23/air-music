import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("framer-motion", () => {
  const components: Record<string, any> = {};
  const motionOnlyProps = [
    "initial",
    "animate",
    "exit",
    "transition",
    "layoutId",
  ];

  function createMotionComponent(tag: string) {
    if (!components[tag]) {
      components[tag] = React.forwardRef(
        ({ children, ...props }: any, ref: any) => {
          const forwarded = { ...props };
          for (const propName of motionOnlyProps) delete forwarded[propName];
          return React.createElement(tag, { ref, ...forwarded }, children);
        },
      );
    }
    return components[tag];
  }

  return {
    AnimatePresence: ({ children }: any) => <>{children}</>,
    MotionGlobalConfig: { skipAnimations: false },
    motion: new Proxy(
      {},
      {
        get: (_target, tag: string) => createMotionComponent(tag),
      },
    ),
  };
});

vi.mock("@/languages", () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, string | number>) =>
      vars ? `${key}:${Object.values(vars).join("/")}` : key,
  }),
}));

import { TrackSearchField, useTrackSearch } from "./TrackSearch";

const TRACKS = [
  { title: "ДИНАСТИЯ", artists: "VILLIAN, madk1d" },
  { title: "Дві весни", artists: "Jerry Heil" },
  { title: "8 миля", artists: "madk1d, VILLIAN" },
];

type TrackSearchResult = ReturnType<
  typeof useTrackSearch<(typeof TRACKS)[number]>
>;

let latest: TrackSearchResult | null = null;
const onSubmit = vi.fn();

function Harness({ resetKey = "a" }: { resetKey?: string }) {
  const search = useTrackSearch(TRACKS, resetKey);
  latest = search;
  return (
    <TrackSearchField
      search={search}
      totalCount={TRACKS.length}
      placeholder="Search in playlist"
      onSubmit={onSubmit}
    />
  );
}

function getInput(): HTMLInputElement | null {
  return document.querySelector("input");
}

function typeQuery(value: string) {
  const field = getInput()!;
  const valueSetter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    valueSetter.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function pressKey(target: EventTarget, init: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("track search", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    onSubmit.mockReset();
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    latest = null;
  });

  it("is always visible and ctrl+f focuses it", () => {
    expect(getInput()).not.toBeNull();
    const event = pressKey(window, { code: "KeyF", key: "f", ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(getInput());
  });

  it("works with a Cyrillic layout because it uses the physical key", () => {
    pressKey(window, { code: "KeyF", key: "а", ctrlKey: true });
    expect(document.activeElement).toBe(getInput());
  });

  it("filters, keeps original indices and shows the count", () => {
    typeQuery("madk1d");
    expect(latest!.matches?.map((match) => match.index)).toEqual([0, 2]);
    expect(container.textContent).toContain("track_search.count:2/3");
  });

  it("escape clears first, then blurs, and stops the app-wide escape", () => {
    act(() => latest!.focus());
    typeQuery("vill");
    const firstEscape = pressKey(getInput()!, { key: "Escape" });
    expect(firstEscape.defaultPrevented).toBe(true);
    expect(latest!.query).toBe("");
    expect(document.activeElement).toBe(getInput());
    pressKey(getInput()!, { key: "Escape" });
    expect(getInput()).not.toBeNull();
    expect(document.activeElement).not.toBe(getInput());
  });

  it("enter submits (plays the first match)", () => {
    typeQuery("весни");
    pressKey(getInput()!, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("resets when the page changes", () => {
    typeQuery("vill");
    act(() => root.render(<Harness resetKey="b" />));
    expect(latest!.query).toBe("");
  });
});
