import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import PageCoverBackdrop from "./PageCoverBackdrop";

const COVER = "data:image/svg+xml,<svg></svg>";

function mountPage(root: Root, child: React.ReactNode) {
  return act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/"]}>
        <main style={{ position: "relative", height: "800px" }}>
          <PageCoverBackdrop coverSrc={COVER} isDark={true} />
          {child}
        </main>
      </MemoryRouter>,
    );
  });
}

function sizeScroller(element: HTMLElement) {
  const props: Array<[string, number]> = [
    ["scrollHeight", 2000],
    ["clientHeight", 800],
  ];
  for (const [name, value] of props) {
    Object.defineProperty(element, name, { value, configurable: true });
  }
}

function scrollTo(scroller: HTMLElement, top: number) {
  scroller.scrollTop = top;
  return act(async () => {
    scroller.dispatchEvent(new Event("scroll", { bubbles: false }));
    vi.runAllTimers();
  });
}

describe("PageCoverBackdrop scroll tracking", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame"],
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
  });

  it("updates transform when page scroller scrolls down and clears it at top", async () => {
    await mountPage(
      root,
      <div className="overflow-y-auto" style={{ height: "800px" }}>
        <div style={{ height: "2000px" }}>Content</div>
      </div>,
    );

    const backdrop = container.querySelector(
      ".will-change-transform",
    ) as HTMLElement;
    expect(backdrop).toBeDefined();

    const scroller = container.querySelector(".overflow-y-auto") as HTMLElement;
    sizeScroller(scroller);

    // Scroll down 150px
    await scrollTo(scroller, 150);
    expect(backdrop.style.transform).toBe("translate3d(0, -150px, 0)");

    // Scroll down 400px
    await scrollTo(scroller, 400);
    expect(backdrop.style.transform).toBe("translate3d(0, -400px, 0)");

    // Scroll back to top
    await scrollTo(scroller, 0);
    expect(backdrop.style.transform).toBe("");
  });

  it("ignores scroll events from aside drawer or dialogs", async () => {
    await mountPage(
      root,
      <aside className="overflow-y-auto" style={{ height: "800px" }}>
        <div style={{ height: "2000px" }}>Queue</div>
      </aside>,
    );

    const backdrop = container.querySelector(
      ".will-change-transform",
    ) as HTMLElement;
    const aside = container.querySelector("aside") as HTMLElement;
    sizeScroller(aside);
    await scrollTo(aside, 250);

    expect(backdrop.style.transform).toBe("");
  });
});
