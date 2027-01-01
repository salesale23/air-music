import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { YoutubeAuthTokens } from "./tvTokens";

const STORAGE_KEY = "air_youtube_tv_session";

const tokens = (refreshToken: string): YoutubeAuthTokens => ({
  accessToken: `access_${refreshToken}`,
  refreshToken,
  tokenType: "Bearer",
  expiresAt: Date.now() + 3_600_000,
});

function installBridge(stored: YoutubeAuthTokens | null) {
  const bridge = {
    stored,
    get: vi.fn(() => bridge.stored),
    set: vi.fn(async (next: YoutubeAuthTokens | null) => {
      bridge.stored = next;
      return next;
    }),
  };
  (window as unknown as { airElectron: unknown }).airElectron = {
    youtubeAuthSession: bridge,
  };
  return bridge;
}

async function boot(stored: YoutubeAuthTokens | null) {
  const bridge = installBridge(stored);
  vi.resetModules();
  const auth = await import("./youtubeAuthSession");
  return { bridge, auth };
}

describe("youtube auth session backed by the main process", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    delete (window as unknown as { airElectron?: unknown }).airElectron;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads only main: plain localStorage tokens are ignored when bridge exists", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens("rt_stale")));
    const { bridge, auth } = await boot(null);
    expect(auth.getYoutubeAuthTokens()).toBeNull();
    expect(bridge.set).not.toHaveBeenCalled();
  });

  it("signs out through main without touching localStorage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null)),
    );
    const { bridge, auth } = await boot(tokens("rt_main"));
    expect(auth.isYoutubeSignedIn()).toBe(true);
    await auth.signOutYoutube();
    const checks: Array<[unknown, unknown]> = [
      [bridge.set.mock.calls[0]?.[0], null],
      [bridge.stored, null],
      [auth.isYoutubeSignedIn(), false],
      [localStorage.getItem(STORAGE_KEY), null],
    ];
    for (const [actual, expected] of checks) expect(actual).toBe(expected);
  });

  it("keeps a shared refresh alive when the caller that started it aborts", async () => {
    vi.doMock("./tvOauthClient", () => ({
      getTvOauthClient: async () => ({
        clientId: "id",
        clientSecret: "secret",
      }),
    }));
    let finishRefresh = (_response: Response) => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
            finishRefresh = resolve;
          }),
      ),
    );
    const { bridge, auth } = await boot({
      ...tokens("rt_shared"),
      expiresAt: 0,
    });
    const origin = new AbortController();
    const originAuth = auth.getYoutubeAuthorization(origin.signal);
    const followerAuth = auth.getYoutubeAuthorization();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    origin.abort();
    await expect(originAuth).rejects.toThrow();
    finishRefresh(Response.json({ access_token: "fresh", expires_in: 3600 }));
    await expect(followerAuth).resolves.toBe("Bearer fresh");
    expect(bridge.stored?.accessToken).toBe("fresh");
    vi.doUnmock("./tvOauthClient");
  });

  it("falls back to localStorage outside electron", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens("rt_web")));
    vi.resetModules();
    const auth = await import("./youtubeAuthSession");
    expect(auth.getYoutubeAuthTokens()?.refreshToken).toBe("rt_web");
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });
});
