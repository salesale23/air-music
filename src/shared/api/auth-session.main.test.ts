import {
  afterEach,
  beforeEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import type { AuthTokens as Tokens } from "../contracts";

type SessionListener = (tokens: Tokens | null) => void;

const ACCOUNT = {
  id: "u1",
  email: "user@example.com",
  username: null,
  displayName: null,
  avatarUrl: null,
  passwordChangedAt: null as null,
  hasPassword: true,
  createdAt: "2026-03-01T00:00:00.000Z" as string,
};

const DEAD_TOKEN_REASON = "401 INVALID_REFRESH_TOKEN";
const AUTH_EVENT = "auth:changed";
const WARN_METHOD = "warn";

function makeSession(
  refresh: string,
  accessToken = `access_${refresh}`,
): Tokens {
  const expiresAt = new Date(Date.now() - 1000).toISOString();
  return {
    accessToken,
    refreshToken: refresh,
    accessTokenExpiresAt: expiresAt,
    user: { ...ACCOUNT },
  };
}

/** In-memory stand-in for the desktop preload's auth bridge. */
class FakeMainBridge {
  stored: Tokens | null;
  private listeners = new Set<SessionListener>();
  get = vi.fn(() => this.stored);
  set = vi.fn(async (next: Tokens | null) => {
    this.stored = next;
    return next;
  });
  refresh = vi.fn();
  onChange = vi.fn((cb: SessionListener) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  });

  constructor(stored: Tokens | null) {
    this.stored = stored;
  }

  broadcast(next: Tokens | null) {
    this.stored = next;
    for (const cb of this.listeners) cb(next);
  }
}

function installMainBridge(stored: Tokens | null) {
  const fake = new FakeMainBridge(stored);
  const scope = window as unknown as { airElectron: unknown };
  scope.airElectron = {
    authSession: fake,
  };
  return fake;
}

async function loadAuthModule() {
  vi.resetModules();
  return await import("./auth-session");
}

suite("auth-session backed by the main process", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    const scope = window as unknown as { airElectron?: unknown };
    delete scope.airElectron;
    vi.restoreAllMocks();
  });

  scenario(
    "reads the session from main once, not from localStorage",
    async () => {
      const mainBridge = installMainBridge(makeSession("rt_main"));
      const authApi = await loadAuthModule();
      check(authApi.getAuthSession()?.refreshToken).toBe("rt_main");
      check(authApi.getAuthSession()?.refreshToken).toBe("rt_main");
      check(mainBridge.get).toHaveBeenCalledTimes(1);
    },
  );

  scenario(
    "reads only main: a localStorage copy is ignored when bridge exists",
    async () => {
      localStorage.setItem(
        "air_auth_session",
        JSON.stringify(makeSession("rt_stale")),
      );
      const mainBridge = installMainBridge(makeSession("rt_main"));
      const authApi = await loadAuthModule();
      check(authApi.getAuthSession()?.refreshToken).toBe("rt_main");
      check(mainBridge.set).not.toHaveBeenCalled();
    },
  );

  scenario(
    "returns null when main has no session, even if localStorage has one",
    async () => {
      localStorage.setItem(
        "air_auth_session",
        JSON.stringify(makeSession("rt_stale")),
      );
      const mainBridge = installMainBridge(null);
      const authApi = await loadAuthModule();
      check(authApi.getAuthSession()).toBeNull();
      check(mainBridge.set).not.toHaveBeenCalled();
    },
  );

  scenario(
    "saves through main and never writes the token to localStorage",
    async () => {
      const mainBridge = installMainBridge(null);
      const authApi = await loadAuthModule();
      authApi.setAuthSession(makeSession("rt_login"));
      check(mainBridge.set).toHaveBeenCalledWith(
        check.objectContaining({ refreshToken: "rt_login" }),
      );
      check(localStorage.getItem("air_auth_session")).toBeNull();
    },
  );

  scenario("delegates refresh to main and adopts the result", async () => {
    const mainBridge = installMainBridge(makeSession("rt_1"));
    mainBridge.refresh.mockResolvedValue({
      outcome: "refreshed",
      session: makeSession("rt_2"),
    });
    const authApi = await loadAuthModule();
    const callers = [
      authApi.refreshAuthSession(),
      authApi.refreshAuthSession(),
    ];
    const [a, b] = await Promise.all(callers);
    check(mainBridge.refresh).toHaveBeenCalledTimes(1);
    check(mainBridge.refresh).toHaveBeenCalledWith(
      check.objectContaining({ refreshToken: "rt_1" }),
    );
    check(a?.refreshToken).toBe("rt_2");
    check(b?.refreshToken).toBe("rt_2");
    check(authApi.getAuthSession()?.refreshToken).toBe("rt_2");
  });

  scenario(
    "keeps the session when main reports a transient failure",
    async () => {
      vi.spyOn(console, WARN_METHOD).mockImplementation(() => {});
      const mainBridge = installMainBridge(makeSession("rt_1"));
      mainBridge.refresh.mockResolvedValue({
        outcome: "transient",
        session: makeSession("rt_1"),
        reason: "503",
      });
      const authApi = await loadAuthModule();
      check(await authApi.refreshAuthSession()).toBeNull();
      check(authApi.getAuthSession()?.refreshToken).toBe("rt_1");
    },
  );

  scenario(
    "drops the session when main says the refresh token is dead",
    async () => {
      vi.spyOn(console, WARN_METHOD).mockImplementation(() => {});
      const mainBridge = installMainBridge(makeSession("rt_1"));
      mainBridge.refresh.mockResolvedValue({
        outcome: "signed_out",
        session: null,
        reason: DEAD_TOKEN_REASON,
      });
      const authApi = await loadAuthModule();
      check(await authApi.refreshAuthSession()).toBeNull();
      check(authApi.getAuthSession()).toBeNull();
    },
  );

  scenario("follows sessions rotated by another window", async () => {
    const mainBridge = installMainBridge(makeSession("rt_1"));
    const authApi = await loadAuthModule();
    authApi.getAuthSession();
    const changed = vi.fn();
    window.addEventListener(AUTH_EVENT, changed);
    mainBridge.broadcast(makeSession("rt_other"));
    window.removeEventListener(AUTH_EVENT, changed);
    check(authApi.getAuthSession()?.refreshToken).toBe("rt_other");
    check(changed).toHaveBeenCalledTimes(1);
  });
});
