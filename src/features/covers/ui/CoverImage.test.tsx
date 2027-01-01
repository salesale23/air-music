import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import CoverView from "./CoverImage";
import { clearCoverRegistry as resetCoverRegistry } from "../lib/coverArt";
import { clearLocalCovers as resetLocalCovers } from "../lib/coverLocal";

type AirWindow = Window["airElectron"];

const DIRECT_URL = "https://i1.sndcdn.com/artworks-abc-t500x500.jpg";

const SUITE = "CoverImage recovery";
const TITLE_DIRECT = "tries the direct url again after a failure";
const TITLE_LOCAL =
  "loads the cover on this computer when the direct url fails";
const TITLE_BACKOFF = "backs off between rounds and stops after the last one";

describe(SUITE, () => {
  let host: HTMLDivElement;
  let view: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    resetCoverRegistry();
    resetLocalCovers();
    host = document.createElement("div");
    document.body.appendChild(host);
    view = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      view.unmount();
    });
    host.remove();
    vi.useRealTimers();
  });

  const imgEl = () => host.querySelector("img") as HTMLImageElement;

  const flush = () => vi.advanceTimersByTimeAsync(0);

  const triggerError = async () => {
    await act(async () => {
      imgEl().dispatchEvent(new Event("error"));
      await flush();
    });
  };

  const sleep = async (span: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(span);
    });
  };

  const mount = async () => {
    await act(async () => {
      view.render(<CoverView src={DIRECT_URL} fill />);
    });
  };

  // one failure just drops cors; the next one counts as a genuine miss
  const doubleError = async () => {
    await triggerError();
    await triggerError();
  };

  it(TITLE_DIRECT, async () => {
    await mount();
    await doubleError();
    const before = imgEl();
    await sleep(999);
    expect(imgEl()).toBe(before);
    await sleep(1);
    expect(imgEl()).not.toBe(before);
    expect(imgEl().src).toBe(DIRECT_URL);
  });

  it(TITLE_LOCAL, async () => {
    const dataUri = "data:image/jpeg;base64,cGl4ZWxz";
    const fetchLocal = vi.fn(async () => dataUri);
    window.airElectron = {
      fetchCover: fetchLocal,
    } as unknown as AirWindow;
    try {
      await mount();
      await doubleError();
      expect(fetchLocal).toHaveBeenCalledWith(DIRECT_URL);
      expect(imgEl().getAttribute("src")).toBe(dataUri);
    } finally {
      delete (window as { airElectron?: AirWindow }).airElectron;
    }
  });

  it(TITLE_BACKOFF, async () => {
    await mount();
    await triggerError();
    for (const span of [1000, 5000, 20000]) {
      const before = imgEl();
      await triggerError();
      await sleep(span - 1);
      expect(imgEl()).toBe(before);
      await sleep(1);
      expect(imgEl()).not.toBe(before);
    }
    const finalImg = imgEl();
    await triggerError();
    await sleep(60000);
    expect(imgEl()).toBe(finalImg);
  });
});
