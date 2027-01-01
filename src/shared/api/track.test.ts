import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { toClientTrack } from "./track";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

interface LinkProps {
  name: string;
  artistId?: string;
  artistList?: Array<{ id: string; name: string }>;
}

async function mountLink(props: LinkProps) {
  const { createRoot } = await import("react-dom/client");
  const { default: ArtistLink } =
    await import("../../features/artist/ui/ArtistLink");
  const router = await import("react-router-dom");
  const { act } = await import("react");

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const location = { current: "" };
  function LocationProbe() {
    const current = router.useLocation();
    location.current = current.pathname + current.search;
    return null;
  }

  await act(async () => {
    root.render(
      React.createElement(
        router.MemoryRouter,
        { initialEntries: ["/"] },
        React.createElement(LocationProbe, null),
        React.createElement(ArtistLink, props as never),
      ),
    );
  });

  const button = () =>
    container.querySelector("[role='button']") as HTMLElement;

  return {
    container,
    location,
    button,
    async click() {
      await act(async () => {
        button().dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    },
    async cleanup() {
      await act(async () => {
        root.unmount();
      });
      document.body.removeChild(container);
    },
  };
}

describe("toClientTrack", () => {
  it("maps an api track", () => {
    const c1 = toClientTrack({
      id: "4IbRT6Vfl_U",
      title: "One Dance",
      artists: [{ id: "UCECJhbsxgI5hWFz8EU0TY-g", name: "Drake" }],
      durationMs: 227000,
      cover: { url: "https://i.ytimg.com/a.jpg", width: null, height: null },
    });
    expect(c1.artistId).toBe("UCECJhbsxgI5hWFz8EU0TY-g");
    expect(c1.artistList).toEqual([
      { id: "UCECJhbsxgI5hWFz8EU0TY-g", name: "Drake" },
    ]);
    expect(c1.artists).toBe("Drake");
    expect(c1.coverUrl).toBe("https://i.ytimg.com/a.jpg");
    expect(c1.durationMs).toBe(227000);
  });

  it("renders unknown artist ids and durations gracefully", () => {
    const t = toClientTrack({
      id: "sc:123",
      title: "Test 2",
      artists: [
        { id: null, name: "Artist A" },
        { id: "idB", name: "Artist B" },
      ],
      durationMs: null,
    });
    expect(t.artists).toBe("Artist A, Artist B");
    expect(t.artistId).toBe("idB");
    expect(t.artistList).toEqual([
      { id: "", name: "Artist A" },
      { id: "idB", name: "Artist B" },
    ]);
    expect(t.durationMs).toBe(0);
    expect(t.coverUrl).toBe("");
  });

  it("handles string or non-array artists gracefully without throwing", () => {
    const t1 = toClientTrack({
      id: "track1",
      title: "Song 1",
      artists: "greyrock, Sqwore" as any,
      durationMs: 140000,
    });
    expect(t1.artists).toBe("greyrock, Sqwore");
    expect(t1.artistList).toEqual([{ id: "", name: "greyrock, Sqwore" }]);

    const t2 = toClientTrack({
      id: "track2",
      title: "Song 2",
      artists: null as any,
      durationMs: 120000,
    });
    expect(t2.artists).toBe("");
    expect(t2.artistList).toBeUndefined();
  });

  it("maps album metadata when present", () => {
    const t = toClientTrack({
      id: "track1abcde",
      title: "Come Together",
      artists: [{ id: null, name: "The Beatles" }],
      durationMs: null,
      album: { id: "alb1", title: "Abbey Road" },
    });
    expect(t.album).toEqual({ id: "alb1", title: "Abbey Road" });
  });

  it("renders ArtistLink and tests click behavior", async () => {
    const view = await mountLink({
      name: "Drake",
      artistId: "UCECJhbsxgI5hWFz8EU0TY-g",
      artistList: [{ id: "UCECJhbsxgI5hWFz8EU0TY-g", name: "Drake" }],
    });

    const button = view.button();
    expect(button).not.toBeNull();
    expect(button?.textContent).toBe("Drake");
    expect(view.location.current).toBe("/");

    await view.click();

    expect(view.location.current).toBe("/artist?id=UCECJhbsxgI5hWFz8EU0TY-g");
    await view.cleanup();
    // the first test pays for the cold import of the artist link graph
  }, 20_000);

  it("resolves the artist by name when artistId is absent", async () => {
    const { api } = await import("./api");
    const search = vi.spyOn(api, "search").mockResolvedValue({
      items: [
        { type: "artist", id: "UCtribute", name: "The Beatles Tribute" },
        { type: "artist", id: "UCbeatles", name: "the beatles" },
      ],
    });

    const view = await mountLink({ name: "The Beatles" });
    expect(view.button()?.textContent).toBe("The Beatles");

    await view.click();

    expect(search).toHaveBeenCalledWith("The Beatles", "artist");
    expect(view.location.current).toBe("/artist?id=UCbeatles");
    await view.cleanup();
    search.mockRestore();
  });

  it("falls back to plain text when no artist matches the name", async () => {
    const { api } = await import("./api");
    const search = vi.spyOn(api, "search").mockResolvedValue({ items: [] });

    const view = await mountLink({ name: "Nobody Known" });
    await view.click();

    expect(view.location.current).toBe("/");
    expect(view.container.querySelector("[role='button']")).toBeNull();
    expect(view.container.textContent).toBe("Nobody Known");
    await view.cleanup();
    search.mockRestore();
  });
});
