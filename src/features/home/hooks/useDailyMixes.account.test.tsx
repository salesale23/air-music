import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";

const auth = vi.hoisted(() => ({ userId: "user-a" }));
const fetchMixes = vi.hoisted(() => vi.fn());

vi.mock("@/shared/api", () => ({
  api: { getDailyMixes: fetchMixes },
  getAuthSession: () => ({ user: { id: auth.userId } }),
  mediaUrl: (raw: string) => raw,
  toClientTrack: (t: any) => ({
    id: t.id,
    title: t.title,
    artists: t.artists || "",
    coverUrl: "",
    durationMs: 0,
    playCount: 0,
  }),
}));

import { useDailyMixes as useMixes } from "./useDailyMixes";

function buildMixes(who: string) {
  return {
    items: [
      {
        id: "daily-mix-1",
        title: `${who} mix`,
        description: "",
        clusterArtists: [`${who} artist`],
        trackCount: 1,
        tracks: [{ id: `${who}-track`, title: "t", artists: `${who} artist` }],
      },
    ],
  };
}

function MixProbe() {
  const { data: mixes } = useMixes();
  return (
    <div data-testid="titles">
      {mixes.map((entry) => entry.title).join("|")}
    </div>
  );
}

const SUITE = "useDailyMixes account switch";
const FIRST_TITLE =
  "never shows the previous account's cached mixes after signing in as someone else";
const SWITCH_TITLE =
  "refetches for the new account when the session changes while mounted";
const RETRY_TITLE =
  "retries after a failed first load instead of staying empty";

function tick(ms: number) {
  return vi.advanceTimersByTimeAsync(ms);
}

describe(SUITE, () => {
  let host: HTMLDivElement;
  let view: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    view = createRoot(host);
    fetchMixes.mockImplementation(async () => buildMixes(auth.userId));
  });

  afterEach(() => {
    act(() => view.unmount());
    document.body.removeChild(host);
  });

  it(FIRST_TITLE, async () => {
    auth.userId = "user-a";
    await act(async () => {
      view.render(<MixProbe />);
    });
    expect(host.textContent).toBe("user-a mix");

    act(() => view.unmount());
    view = createRoot(host);
    auth.userId = "user-b";

    let earlyText = "";
    fetchMixes.mockImplementation(async () => {
      earlyText = host.textContent ?? "";
      return buildMixes("user-b");
    });
    await act(async () => {
      view.render(<MixProbe />);
    });

    expect(earlyText).not.toContain("user-a");
    expect(host.textContent).toBe("user-b mix");
    expect(fetchMixes).toHaveBeenCalledTimes(2);
  });

  it(SWITCH_TITLE, async () => {
    auth.userId = "user-c";
    await act(async () => {
      view.render(<MixProbe />);
    });
    expect(host.textContent).toBe("user-c mix");

    auth.userId = "user-d";
    await act(async () => {
      window.dispatchEvent(new Event("auth:changed", {}));
    });
    expect(host.textContent).toBe("user-d mix");
  });

  it(RETRY_TITLE, async () => {
    vi.useFakeTimers();
    try {
      auth.userId = "user-e";
      const failure = Object.assign(new Error("offline"), { status: 0 });
      fetchMixes
        .mockRejectedValueOnce(failure)
        .mockImplementationOnce(async () => buildMixes("user-e"));
      await act(async () => {
        view.render(<MixProbe />);
      });
      expect(host.textContent).toBe("");
      await act(async () => {
        await tick(1_000);
      });
      expect(host.textContent).toBe("user-e mix");
    } finally {
      vi.useRealTimers();
    }
  });
});
