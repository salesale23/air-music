import {
  afterEach,
  beforeEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";

// the player feature imports lottie/canvas ui that jsdom cannot load; initialize() never touches it
const playerStub = vi.hoisted(() => ({
  stopAndClear: vi.fn(async () => {}),
}));
vi.mock("@/features/player", () => ({
  playerEngine: playerStub,
}));
const youtubeStub = vi.hoisted(() => ({ signOut: vi.fn(async () => {}) }));
vi.mock("@/shared/youtube", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/youtube")>();
  return {
    ...actual,
    signOutYoutube: youtubeStub.signOut,
  };
});

import { useAuthStore as authStore } from "./authStore";
import { useYoutubePreferences as useYoutubePrefs } from "@/shared/youtube";
import {
  api,
  ApiError as ApiFailure,
  getAuthSession as currentSession,
  registerSignOutTask as addSignOutTask,
  setAuthSession as saveSession,
  type AuthTokens,
} from "@/shared/api";

/** Snapshot of the store's state and actions. */
const store = () => authStore.getState();

const asTokens = (value: unknown): AuthTokens => value as AuthTokens;

const storedSession = asTokens({
  accessToken: "expired-access" as string,
  refreshToken: "refresh-1" as string,
  user: { id: "u1", username: "leo" },
});

/** A 204 reply, as the logout endpoint returns. */
const noContent = () => new Response(null, { status: 204 });

/** Builds a plain-text http reply carrying the given status code. */
const reply = (body: string, status: number) => new Response(body, { status });

const FETCH_KEY = "fetch" as const;
const INVALID_CODE = { code: "INVALID_REFRESH_TOKEN" };
const DISK_BUSY = "disk busy";

const advanceTimers = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Puts a signed-in user and their stored session in place before a logout test. */
function startSignedIn() {
  saveSession(storedSession);
  authStore.setState({
    status: "authenticated",
    user: storedSession.user,
  });
}

/** Makes global fetch resolve with the given canned reply. */
function answerFetchWith(response: Response) {
  vi.spyOn(globalThis, FETCH_KEY).mockResolvedValue(response);
}

const restorePlayerStub = () =>
  playerStub.stopAndClear.mockImplementation(async () => {});

/** A stop() that never settles, standing in for a hung player. */
const neverFinishingStop = () => new Promise<void>(() => {});

/** Runs a body under fake timers and always restores real timers afterwards. */
async function withFakeTimers(body: () => Promise<void>) {
  vi.useFakeTimers();
  try {
    await body();
  } finally {
    vi.useRealTimers();
  }
}

/** Registers a cleanup task, logs out, and always unregisters the task again. */
async function logoutWatchingCleanup(task: () => Promise<void>) {
  const unregister = addSignOutTask(task);
  try {
    await store().logout();
  } finally {
    unregister();
  }
}

suite("authStore.initialize — expired access token at launch", () => {
  /** Starts from a stored session whose access token the api no longer accepts. */
  const launchWithStaleAccessToken = () => {
    saveSession(storedSession);
    authStore.setState({ status: "initializing", user: null });
    vi.spyOn(api, "getMe").mockRejectedValue(
      new ApiFailure(401, "Unauthorized"),
    );
  };

  beforeEach(launchWithStaleAccessToken);

  afterEach(() => {
    vi.restoreAllMocks();
    saveSession(null);
  });

  scenario(
    "keeps the session when the refresh fails for a transient reason (server down)",
    async () => {
      answerFetchWith(reply("error code: 525", 525));

      await store().initialize();

      check(store().status).toBe("authenticated");
      check(currentSession()?.refreshToken).toBe("refresh-1");
    },
  );

  scenario("signs out when the server rejects the refresh token", async () => {
    answerFetchWith(
      new Response(JSON.stringify(INVALID_CODE), {
        status: 401,
      }),
    );

    await store().initialize();

    check(store().status).toBe("anonymous");
    check(currentSession()).toBeNull();
  });

  scenario(
    "stays signed in when a refresh 401 carries no token verdict",
    async () => {
      answerFetchWith(reply("{}", 401));

      await store().initialize();

      check(store().status).toBe("authenticated");
      check(currentSession()?.refreshToken).toBeTruthy();
    },
  );
});

suite("signing out clears the player", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    playerStub.stopAndClear.mockReset();
    restorePlayerStub();
    saveSession(null);
  });

  scenario(
    "logout stops playback while the old account's token still exists",
    async () => {
      startSignedIn();
      let sessionAtStop: unknown = "not called";
      playerStub.stopAndClear.mockImplementation(async () => {
        if (sessionAtStop === "not called") sessionAtStop = currentSession();
      });
      answerFetchWith(noContent());

      await store().logout();

      check(sessionAtStop).toMatchObject({ refreshToken: "refresh-1" });
      check(currentSession()).toBeNull();
      check(store().status).toBe("anonymous");
    },
  );

  scenario(
    "clears the player whenever the app ends up signed out",
    async () => {
      authStore.setState({ status: "initializing", user: null });

      await store().initialize();

      check(store().status).toBe("anonymous");
      check(playerStub.stopAndClear).toHaveBeenCalled();
    },
  );

  scenario("does not hang logout when the player never finishes", async () => {
    await withFakeTimers(async () => {
      startSignedIn();
      playerStub.stopAndClear.mockImplementation(neverFinishingStop);
      answerFetchWith(noContent());
      const loggingOut = store().logout();
      await advanceTimers(3_000);
      await loggingOut;
      check(store().status).toBe("anonymous");
    });
  });
});

suite("signing out runs the device cleanup", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    saveSession(null);
  });

  scenario(
    "runs sign-out tasks once the session is gone and before going anonymous",
    async () => {
      startSignedIn();
      answerFetchWith(noContent());
      const observed: Array<{ session: unknown; status: string }> = [];

      await logoutWatchingCleanup(async () => {
        observed.push({
          session: currentSession(),
          status: store().status,
        });
      });

      check(observed).toEqual([{ session: null, status: "authenticated" }]);
      check(store().status).toBe("anonymous");
    },
  );

  scenario("finishes signing out when a cleanup task fails", async () => {
    startSignedIn();
    answerFetchWith(noContent());

    await logoutWatchingCleanup(async () => {
      throw new Error(DISK_BUSY);
    });

    check(store().status).toBe("anonymous");
  });
});

suite("signing out of air and the youtube account", () => {
  beforeEach(() => {
    startSignedIn();
    answerFetchWith(noContent());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    youtubeStub.signOut.mockClear();
    useYoutubePrefs.setState({ signOutWithAir: false });
    saveSession(null);
  });

  scenario("keeps the youtube account by default", async () => {
    await store().logout();

    check(youtubeStub.signOut).not.toHaveBeenCalled();
    check(store().status).toBe("anonymous");
  });

  scenario(
    "signs out of youtube too when the setting asks for it",
    async () => {
      useYoutubePrefs.setState({ signOutWithAir: true });

      await store().logout();

      check(youtubeStub.signOut).toHaveBeenCalledTimes(1);
      check(store().status).toBe("anonymous");
    },
  );
});
