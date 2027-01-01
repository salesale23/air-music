import { afterEach, it, describe, expect, vi } from "vitest";
import { resolveSoundCloudUrl as resolve } from "./soundcloudUrl";

const CLEAN = "https://soundcloud.com/lildurk/sets/the-voice";
const SLASHED = "https://soundcloud.com/lildurk/sets/the-voice/";
const MOBILE = "m.soundcloud.com";
const WWW = "www.soundcloud.com";
const MOBI = "mobi.soundcloud.com";
const SHORT = "https://on.soundcloud.com/AbCd1";
const LAND = "https://m.soundcloud.com/lildurk/sets/the-voice?utm_source=mobi";
const PLAIN = "soundcloud.com/lildurk/sets/the-voice/?utm_medium=text";
const MOBILE_PAGE = "https://m.soundcloud.com/lildurk/sets/the-voice";

const SUITE = "resolveSoundCloudUrl";
const T_HOSTS =
  "sends mobile and www hosts to soundcloud.com, which is the only host the api resolves";
const T_PLAIN = "keeps a plain album link and drops tracking params";
const T_SHORT = "follows a short link and cleans the mobile page it lands on";
const T_DIRECT =
  "does not fetch when the link is already a soundcloud.com page";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe(SUITE, () => {
  it(T_HOSTS, async () => {
    for (const host of [MOBILE, WWW, MOBI]) {
      const page = `https://${host}/lildurk/sets/the-voice?si=abc&utm_source=clipboard`;
      expect(await resolve(page)).toBe(CLEAN);
    }
  });

  it(T_PLAIN, async () => {
    expect(await resolve(PLAIN)).toBe(SLASHED);
  });

  it(T_SHORT, async () => {
    const spy = vi.fn().mockResolvedValue({ url: LAND });
    vi.stubGlobal("fetch", spy);
    expect(await resolve(SHORT)).toBe(CLEAN);
    expect(spy).toHaveBeenCalledOnce();
  });

  it(T_DIRECT, async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    await resolve(MOBILE_PAGE);
    expect(spy).not.toHaveBeenCalled();
  });
});
