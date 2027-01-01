// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { freshFor, useCachedResource } from "./useCachedResource";
import {
  clearScreenCache,
  readScreenCache,
  writeScreenCache,
} from "./screenCache";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let latest: { data: string[] | undefined; isLoading: boolean } | null = null;
let renders = 0;

type ProbeProps = {
  cacheKey: string;
  load: () => Promise<string[]>;
  sessionOnly?: boolean;
};

function Probe({ cacheKey, load, sessionOnly = false }: ProbeProps) {
  renders += 1;
  latest = useCachedResource(cacheKey, load, {
    isFresh: freshFor(60_000),
    ...(sessionOnly ? { sessionOnly: true } : {}),
  });
  return null;
}

describe("useCachedResource", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mount = async (element: ReactElement) => {
    await act(async () => {
      root.render(element);
    });
  };

  beforeEach(() => {
    clearScreenCache();
    renders = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    latest = null;
    vi.useRealTimers();
  });

  it("serves fresh cached data without loading again", async () => {
    writeScreenCache("fresh", ["cached"]);
    const load = vi.fn(async () => ["network"]);
    await mount(<Probe cacheKey="fresh" load={load} />);
    expect([load.mock.calls.length, latest]).toEqual([
      0,
      { data: ["cached"], isLoading: false },
    ]);
  });

  it("revalidates stale data and skips a rerender when nothing changed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    writeScreenCache("stale", ["same"]);
    vi.setSystemTime(Date.now() + 120_000);
    const load = vi.fn(async () => ["same"]);
    await mount(<Probe cacheKey="stale" load={load} />);
    expect(load).toHaveBeenCalledTimes(1);
    expect([latest?.data, renders, readScreenCache("stale")?.savedAt]).toEqual([
      ["same"],
      1,
      Date.now(),
    ]);
  });

  it("ignores a copy from disk in session-only mode and shows only the server result", async () => {
    writeScreenCache("mixes", ["from disk"]);
    let resolve: (value: string[]) => void = () => undefined;
    const load = vi.fn(() => new Promise<string[]>((done) => (resolve = done)));
    await mount(<Probe cacheKey="mixes" load={load} sessionOnly />);
    expect(load).toHaveBeenCalledTimes(1);
    expect(latest).toEqual({ data: undefined, isLoading: true });
    await act(async () => resolve(["from server"]));
    expect(latest).toEqual({ data: ["from server"], isLoading: false });
    expect(readScreenCache("mixes")?.sessionOnly).toBe(true);
  });

  it("stops reporting loading when the first load fails", async () => {
    const load = vi.fn(async (): Promise<string[]> => {
      throw new Error("offline");
    });
    await mount(<Probe cacheKey="failing" load={load} />);
    expect(latest).toEqual({ data: undefined, isLoading: false });
  });
});
