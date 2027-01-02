import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBaseScriptUrl, parseTvOauthClient } from "./tvOauthClient";
import {
  pollTvDeviceToken,
  requestTvDeviceCode,
  type TvDeviceCode,
} from "./tvDeviceFlow";
import { YoutubeAuthError } from "./tvTokens";
import { TV_PROFILE } from "../innertube/playbackProfiles";

const client = {
  clientId: "id.apps.googleusercontent.com",
  clientSecret: "secret",
};
const DEVICE_PAGE = "https://www.google.com/device";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function deviceCode(overrides: Partial<TvDeviceCode> = {}): TvDeviceCode {
  return {
    deviceCode: "device",
    userCode: "ABC-DEF-GHI",
    verificationUrl: DEVICE_PAGE,
    activationUrl: "https://www.google.com/device?user_code=ABC-DEF-GHI",
    expiresAt: Date.now() + 60_000,
    intervalMs: 1,
    ...overrides,
  };
}

const stubFetch = (impl: () => Promise<Response>) => {
  const mock = vi.fn(impl);
  vi.stubGlobal("fetch", mock);
  return mock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("tv oauth client scraping", () => {
  it("finds the kabuki base script and its first client credentials", () => {
    const page = `s.src = '/s/_/kabuki/_/js/k=kabuki.base.en_US.x/d=1/m=base';`;
    expect(parseBaseScriptUrl(page)).toBe(
      "https://www.youtube.com/s/_/kabuki/_/js/k=kabuki.base.en_US.x/d=1/m=base",
    );
    const script = `a={clientId:"first.apps.googleusercontent.com",bi:"s1"};b={clientId:"second",bi:"s2"}`;
    const parsed = parseTvOauthClient(script);
    expect(parsed).toEqual({
      clientId: "first.apps.googleusercontent.com",
      clientSecret: "s1",
    });
    expect(parseTvOauthClient("nothing here")).toBeNull();
  });
});

describe("tv oauth client through the desktop bridge", () => {
  it("fetches the tv page and base script with the Cobalt user agent", async () => {
    vi.resetModules();
    const tvHttp = vi.fn(async (url: string) =>
      url === "https://www.youtube.com/tv"
        ? {
            status: 200,
            body: "s.src='/s/_/kabuki/_/js/k=kabuki.base.en_US.x/m=base';",
          }
        : {
            status: 200,
            body: 'a={clientId:"bridge.apps.googleusercontent.com",bi:"s"};',
          },
    );
    vi.stubGlobal("window", { airElectron: { youtubeTvHttp: tvHttp } });
    const mod = await import("./tvOauthClient");
    await expect(mod.getTvOauthClient()).resolves.toEqual({
      clientId: "bridge.apps.googleusercontent.com",
      clientSecret: "s",
    });
    expect(tvHttp).toHaveBeenCalledTimes(2);
    const [pageUrl, pageHeaders] = tvHttp.mock.calls[0] as unknown as [
      string,
      [string, string][],
    ];
    expect(pageUrl).toBe("https://www.youtube.com/tv");
    expect(pageHeaders).toEqual([["x-air-user-agent", TV_PROFILE.userAgent]]);
    expect(tvHttp.mock.calls[1][0]).toBe(
      "https://www.youtube.com/s/_/kabuki/_/js/k=kabuki.base.en_US.x/m=base",
    );
  });

  it("reports a failed bridge status as a tv_http error", async () => {
    vi.resetModules();
    const tvHttp = vi.fn(async () => ({ status: 503, body: "" }));
    vi.stubGlobal("window", { airElectron: { youtubeTvHttp: tvHttp } });
    const mod = await import("./tvOauthClient");
    await expect(mod.getTvOauthClient()).rejects.toThrow("503");
  });
});

describe("tv device flow", () => {
  it("requests a device code and builds the activation url", async () => {
    const fetchMock = stubFetch(async () =>
      jsonResponse({
        device_code: "dc",
        user_code: "HSD-DPH-YKQX",
        expires_in: 1800,
        interval: 5,
        verification_url: DEVICE_PAGE,
      }),
    );
    const code = await requestTvDeviceCode(client);
    expect(code).toMatchObject({
      deviceCode: "dc",
      userCode: "HSD-DPH-YKQX",
      activationUrl: "https://www.google.com/device?user_code=HSD-DPH-YKQX",
      intervalMs: 5000,
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).toMatchObject({
      client_id: client.clientId,
      device_model: "ytlr::",
    });
  });

  it("keeps polling while authorization is pending and returns the tokens", async () => {
    const queue = [
      jsonResponse({ error: "authorization_pending" }, 428),
      jsonResponse({ error: "slow_down" }, 403),
      jsonResponse({
        access_token: "at",
        refresh_token: "rt",
        expires_in: 3600,
        token_type: "Bearer",
      }),
    ];
    const fetchMock = stubFetch(async () => queue.shift() ?? jsonResponse({}));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const pending = pollTvDeviceToken(client, deviceCode());
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    await expect(pending).resolves.toMatchObject({
      accessToken: "at",
      refreshToken: "rt",
      tokenType: "Bearer",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("stops when the user denies access", async () => {
    stubFetch(async () => jsonResponse({ error: "access_denied" }, 403));
    await expect(pollTvDeviceToken(client, deviceCode())).rejects.toThrow(
      YoutubeAuthError,
    );
  });

  it("gives up once the device code expires", async () => {
    const fetchMock = stubFetch(async () =>
      jsonResponse({ error: "authorization_pending" }),
    );
    await expect(
      pollTvDeviceToken(client, deviceCode({ expiresAt: Date.now() - 1 })),
    ).rejects.toMatchObject({ code: "expired_token" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
