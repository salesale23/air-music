import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as sessionModule from "./auth-session";

const {
  getAuthSession: readSession,
  setAuthSession: writeSession,
  getValidAccessToken: validAccessToken,
  refreshAuthSession: refreshSession,
  getSessionExpiryMs: expiryMs,
} = sessionModule;

type AuthTokens = sessionModule.AuthTokens;
type AuthUser = sessionModule.AuthUser;

const CREATED_AT = "2026-03-01T00:00:00.000Z";
const USER_EMAIL = "user@example.com";
const UID = "u1";
const DATE_ISO = "2026-09-02T19:00:00.000Z";
const TEST_EMAIL = "test@air.app";
const EMPTY = "";
const WARN_METHOD = "warn";
const SPACE = " ";
const STORAGE_PROP = "localStorage";
const STORAGE_KEY = "air_auth_session";

const T_A1 = "a1";
const T_R1 = "r1";
const EXPIRED = "expired_token";
const REFRESH_INITIAL = "refresh_token_123";
const NEW_TOKEN = "new_token_456";
const NEW_REFRESH = "new_refresh_789";
const SOON_EXPIRED = "soon_expired_token";
const RT_ABC = "rt_abc";
const REFRESHED_VALID = "refreshed_valid_token";
const NEW_RT = "new_rt";
const CURRENTLY_VALID = "currently_valid_token";
const STALE = "stale_token";
const RT_IN_FLIGHT = "rt_in_flight";
const RACE_TOKEN = "new_token_from_race";
const RACE_REFRESH = "rt_race_new";
const SOON_90 = "soon_expired_90s";
const RT_90 = "rt_90s";
const REFRESHED_FRESH = "refreshed_fresh_token";
const NEW_RT_FRESH = "new_rt_fresh";
const OLD_TOKEN = "old_token";
const RT_1 = "rt_1";
const CODE_INVALID_REFRESH = "INVALID_REFRESH_TOKEN";
const NEW_TOKEN_SHORT = "new_token";
const RT_2 = "rt_2";
const CODE_INVALID_SIGNATURE = "INVALID_SIGNATURE";
const OTHER_WINDOW = "other_window_token";
const RT_9 = "rt_9";
const CODE_TOKEN_REUSED = "TOKEN_REUSED";
const CODE_SESSION_EXPIRED = "REFRESH_SESSION_EXPIRED";
const CODE_SKEWED = "SIGNATURE_SKEWED";

const SUITE = "auth-session token system";
const SUITE_REJECTIONS = "refresh rejections";
const T_EXPIRY_ISO = "reads the expiry from the iso accessTokenExpiresAt";
const T_DEDUPE =
  "deduplicates parallel refresh requests into a single network call";
const T_PROACTIVE =
  "proactively refreshes token in getValidAccessToken when close to expiry";
const T_AMPLE =
  "does not refresh in getValidAccessToken if token has ample lifetime remaining";
const T_STALE =
  "awaits active refreshPromise in getValidAccessToken to avoid using stale tokens";
const T_120S =
  "proactively refreshes in getValidAccessToken when token expires in less than 2 minutes (120s)";
const T_CLEAR =
  "clears session only when the server says the refresh token is dead";
const T_ONE_OFF =
  "a one-off 401 (e.g. a rejected signature) is retried and does not sign out";
const T_ROTATED = "adopts a token rotated elsewhere instead of signing out";
const T_EXPIRED_LOGS = "signs out on an expired refresh session, and logs why";
const T_SKEWED = "keeps the session when signature rejections never clear up";
const T_SERVER_ERROR = "keeps the session on server errors";

const NULL_PASSWORD = null;

const makeUser = (address = USER_EMAIL): AuthUser => ({
  avatarUrl: null,
  createdAt: CREATED_AT,
  displayName: null,
  email: address,
  hasPassword: true,
  id: UID,
  passwordChangedAt: NULL_PASSWORD,
  username: null,
});

const makeSession = (
  access: string,
  refresh: string,
  expiresAt: string,
  address?: string,
): AuthTokens => ({
  accessToken: access,
  accessTokenExpiresAt: expiresAt,
  refreshToken: refresh,
  user: makeUser(address),
});

const fromNow = (offset: number): string =>
  new Date(Date.now() + offset).toISOString();

const installFetchStub = (stub: ReturnType<typeof vi.fn>) => {
  Object.assign(globalThis, { fetch: stub as unknown as typeof fetch });
};

describe(SUITE, () => {
  const savedFetch = globalThis.fetch;
  const storage = new Map<string, string>();

  const storageStub = {
    clear: vi.fn(() => {
      storage.clear();
    }),
    getItem: vi.fn((name: string) => storage.get(name) ?? null),
    removeItem: vi.fn((name: string) => {
      storage.delete(name);
    }),
    setItem: vi.fn((name: string, value: string) => {
      storage.set(name, value);
    }),
  };

  const attachStorage = (target: object) => {
    Object.defineProperty(target, STORAGE_PROP, {
      configurable: true,
      value: storageStub,
      writable: true,
    });
  };

  const installMockStorage = () => {
    attachStorage(globalThis);
    if (typeof window === "undefined") return;
    attachStorage(window);
  };

  const useWarnSpy = () =>
    vi.spyOn(console, WARN_METHOD).mockImplementation(() => {});
  const fetchTally = () => (globalThis.fetch as any).mock.calls.length;

  beforeEach(() => {
    storage.clear();
    installMockStorage();
    writeSession(null);
  });

  afterEach(() => {
    globalThis.fetch = savedFetch;
    vi.restoreAllMocks();
  });

  it(T_EXPIRY_ISO, () => {
    const session1 = makeSession(T_A1, T_R1, DATE_ISO, TEST_EMAIL);
    const expectedMs = new Date(DATE_ISO).getTime();
    expect(expiryMs(session1)).toBe(expectedMs);
    expect(expiryMs({ ...session1, accessTokenExpiresAt: EMPTY })).toBeNull();
  });

  it(T_DEDUPE, async () => {
    const initialSession = makeSession(
      EXPIRED,
      REFRESH_INITIAL,
      fromNow(-1000),
    );
    writeSession(initialSession);

    let callCount = 0;
    installFetchStub(
      vi.fn().mockImplementation(async () => {
        callCount++;
        await new Promise<void>((settle) => setTimeout(settle, 50));
        return {
          json: async () => ({
            accessToken: NEW_TOKEN,
            accessTokenExpiresAt: fromNow(1800_000),
            refreshToken: NEW_REFRESH,
          }),
          ok: true,
        };
      }),
    );

    const results = await Promise.all(
      Array.from({ length: 5 }, () => refreshSession()),
    );

    expect(callCount).toBe(1);

    for (const entry of results) {
      expect(entry?.accessToken).toBe(NEW_TOKEN);
      expect(entry?.refreshToken).toBe(NEW_REFRESH);
      expect(entry?.user.id).toBe(UID);
      expect(entry?.user.email).toBe(USER_EMAIL);
    }

    const stored = readSession();
    expect(stored?.accessToken).toBe(NEW_TOKEN);
    expect(stored?.user.email).toBe(USER_EMAIL);
  });

  it(T_PROACTIVE, async () => {
    writeSession(makeSession(SOON_EXPIRED, RT_ABC, fromNow(10_000)));

    installFetchStub(
      vi.fn().mockResolvedValue({
        json: async () => ({
          accessToken: REFRESHED_VALID,
          accessTokenExpiresAt: fromNow(1800_000),
          refreshToken: NEW_RT,
        }),
        ok: true,
      }),
    );

    const token = await validAccessToken();
    expect(token).toBe(REFRESHED_VALID);
    expect(readSession()?.accessToken).toBe(REFRESHED_VALID);
  });

  it(T_AMPLE, async () => {
    writeSession(makeSession(CURRENTLY_VALID, RT_ABC, fromNow(1500_000)));

    const requestSpy = vi.fn();
    installFetchStub(requestSpy);

    const token = await validAccessToken();
    expect(token).toBe(CURRENTLY_VALID);
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it(T_STALE, async () => {
    writeSession(makeSession(STALE, RT_IN_FLIGHT, fromNow(500_000)));

    let resolveSlow: (value: any) => void;
    const slowFetch = new Promise((settle) => {
      resolveSlow = settle;
    });

    installFetchStub(vi.fn().mockImplementation(() => slowFetch));

    const refreshOp = refreshSession();
    const pendingToken = validAccessToken();

    resolveSlow!({
      json: async () => ({
        accessToken: RACE_TOKEN,
        accessTokenExpiresAt: fromNow(1800_000),
        refreshToken: RACE_REFRESH,
      }),
      ok: true,
    });

    await refreshOp;
    const token = await pendingToken;
    expect(token).toBe(RACE_TOKEN);
  });

  it(T_120S, async () => {
    writeSession(makeSession(SOON_90, RT_90, fromNow(90_000)));

    installFetchStub(
      vi.fn().mockResolvedValue({
        json: async () => ({
          accessToken: REFRESHED_FRESH,
          accessTokenExpiresAt: fromNow(1800_000),
          refreshToken: NEW_RT_FRESH,
        }),
        ok: true,
      }),
    );

    expect(await validAccessToken()).toBe(REFRESHED_FRESH);
  });

  it(T_CLEAR, async () => {
    writeSession(makeSession(OLD_TOKEN, RT_1, fromNow(-1000)));

    installFetchStub(vi.fn().mockResolvedValue({ ok: false, status: 500 }));

    const serverErrorResult = await refreshSession();
    expect(serverErrorResult).toBeNull();
    expect(readSession()).not.toBeNull();
    expect(readSession()?.refreshToken).toBe(RT_1);

    useWarnSpy();
    installFetchStub(vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    expect(await refreshSession()).toBeNull();
    expect(readSession()?.refreshToken).toBe(RT_1);

    installFetchStub(
      vi.fn().mockResolvedValue({
        clone() {
          return {
            json: async () => ({ code: CODE_INVALID_REFRESH }),
          };
        },
        ok: false,
        status: 401,
      }),
    );

    expect(await refreshSession()).toBeNull();
    expect(readSession()).toBeNull();
  });

  describe(SUITE_REJECTIONS, () => {
    const baseSession = (): AuthTokens =>
      makeSession(OLD_TOKEN, RT_1, fromNow(-1000));
    const reject = (status = 401, code = CODE_INVALID_SIGNATURE) => ({
      clone() {
        return { json: async () => ({ code }) };
      },
      headers: { get: () => null },
      ok: false,
      status,
    });
    const okRefresh = () => ({
      headers: { get: () => null },
      json: async () => ({
        accessToken: NEW_TOKEN_SHORT,
        accessTokenExpiresAt: fromNow(3600_000),
        refreshToken: RT_2,
      }),
      ok: true,
      status: 200,
    });

    it(T_ONE_OFF, async () => {
      useWarnSpy();
      writeSession(baseSession());
      const rejected = reject();
      installFetchStub(
        vi
          .fn()
          .mockResolvedValueOnce(rejected)
          .mockResolvedValueOnce(okRefresh()),
      );
      const result = await refreshSession();
      expect(result?.refreshToken).toBe(RT_2);
      expect(readSession()?.accessToken).toBe(NEW_TOKEN_SHORT);
      expect(fetchTally()).toBe(2);
    });

    it(T_ROTATED, async () => {
      writeSession(baseSession());
      const rotated = {
        ...baseSession(),
        accessToken: OTHER_WINDOW,
        refreshToken: RT_9,
      };
      installFetchStub(
        vi.fn().mockImplementation(async () => {
          storage.set(STORAGE_KEY, JSON.stringify(rotated));
          return reject(401, CODE_TOKEN_REUSED);
        }),
      );
      const result = await refreshSession();
      expect(result?.refreshToken).toBe(RT_9);
      expect(readSession()?.accessToken).toBe(OTHER_WINDOW);
      expect(fetchTally()).toBe(1);
    });

    it(T_EXPIRED_LOGS, async () => {
      const warn = useWarnSpy();
      writeSession(baseSession());
      installFetchStub(
        vi.fn().mockResolvedValue(reject(401, CODE_SESSION_EXPIRED)),
      );
      const result = await refreshSession();
      expect(result).toBeNull();
      expect(readSession()).toBeNull();
      expect(fetchTally()).toBe(1);
      const logLine = warn.mock.calls.flat().join(SPACE);
      expect(logLine).toContain(CODE_SESSION_EXPIRED);
    });

    it(T_SKEWED, async () => {
      useWarnSpy();
      writeSession(baseSession());
      installFetchStub(vi.fn().mockResolvedValue(reject(401, CODE_SKEWED)));
      expect(await refreshSession()).toBeNull();
      expect(readSession()?.refreshToken).toBe(RT_1);
      expect(fetchTally()).toBe(2);
    });

    it(T_SERVER_ERROR, async () => {
      useWarnSpy();
      writeSession(baseSession());
      installFetchStub(
        vi.fn().mockResolvedValue({
          headers: { get: () => null },
          ok: false,
          status: 503,
        }),
      );
      expect(await refreshSession()).toBeNull();
      expect(readSession()?.refreshToken).toBe(RT_1);
    });
  });
});
