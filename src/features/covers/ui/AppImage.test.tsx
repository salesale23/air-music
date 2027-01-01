import React from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { act } from "react";
import AppImage from "./AppImage";

const SQUARE = "https://example.com/cover.jpg";
const VIDEO = "https://i.ytimg.com/vi/abc/hqdefault.jpg";

describe("AppImage Letterbox Auto-Scaling", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  });

  async function mount(
    props: React.ComponentProps<typeof AppImage>,
    natural?: [number, number],
  ) {
    await act(async () => {
      root.render(<AppImage width={100} height={100} {...props} />);
    });
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).not.toBeNull();
    if (natural) {
      Object.defineProperty(img, "naturalWidth", {
        value: natural[0],
        configurable: true,
      });
      Object.defineProperty(img, "naturalHeight", {
        value: natural[1],
        configurable: true,
      });
      await act(async () => {
        img.dispatchEvent(new Event("load"));
      });
    }
    return img;
  }

  it("does not apply scale transform on square images (1:1 aspect ratio)", async () => {
    const img = await mount({ src: SQUARE }, [512, 512]);
    expect(img.style.transform).not.toContain("scale(1.34)");
  });

  it("automatically scales up 4:3 / video thumbnails with letterbox bars (e.g. 480x360)", async () => {
    const img = await mount({ src: VIDEO }, [480, 360]);
    expect(img.style.transform).toContain("scale(1.34)");
  });

  it("does not scale if autoCropLetterbox is false", async () => {
    const img = await mount(
      { src: VIDEO, autoCropLetterbox: false },
      [480, 360],
    );
    expect(img.style.transform).not.toContain("scale(1.34)");
  });

  it("combines auto-scaling with user-provided transform style", async () => {
    const img = await mount(
      { src: VIDEO, style: { transform: "rotate(5deg)" } },
      [480, 360],
    );
    expect(img.style.transform).toContain("scale(1.34)");
    expect(img.style.transform).toContain("rotate(5deg)");
  });

  it("does not render skeleton or img when src is empty", async () => {
    await act(async () => {
      root.render(<AppImage src="" width={100} height={100} />);
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".bg-bg-panel")).toBeNull();
  });
});
