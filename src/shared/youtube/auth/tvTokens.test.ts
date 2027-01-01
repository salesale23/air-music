import { it, expect, describe, vi, afterEach } from "vitest";
import * as tv from "./tvTokens";

const { refreshTvTokens: refresh } = tv;

const CLIENT = { clientId: "id", clientSecret: "secret" };
const RT = "rt";
const NEXT = "next";
const INVALID = "invalid_grant";
const FETCH = "fetch";
const SUITE = "tv token refresh";
const T_KEEP = "keeps the old refresh token when google does not rotate it";
const T_REVOKED = "surfaces revoked refresh tokens";

const reply = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe(SUITE, () => {
  it(T_KEEP, async () => {
    const respond = vi.fn(async () =>
      reply({ access_token: NEXT, expires_in: 3600 }),
    );
    vi.stubGlobal(FETCH, respond);
    const result = await refresh(CLIENT, RT);
    expect(result).toMatchObject({ accessToken: NEXT, refreshToken: RT });
  });

  it(T_REVOKED, async () => {
    const respond = vi.fn(async () => reply({ error: INVALID }, 400));
    vi.stubGlobal(FETCH, respond);
    await expect(refresh(CLIENT, RT)).rejects.toMatchObject({ code: INVALID });
  });
});
