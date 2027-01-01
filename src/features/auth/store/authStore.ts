import { create } from "zustand";
import {
  ApiError,
  HumanCheckCancelledError,
  clearAuthSession,
  getAuthSession,
  setAuthSession,
  runSignOutTasks,
  type AuthTokens,
  type AuthUser,
} from "@/shared/api";
import { playerEngine as playbackEngine } from "@/features/player";
import { queryCache as apiQueryCache } from "@/shared/cache/queryCache";
import {
  clearPersistedScreenCache,
  clearScreenCache,
} from "@/shared/cache/screenCache";
import { useSearchHistoryStore as searchHistoryStore } from "@/features/search/store/searchHistoryStore";
import { prefersSignOutWithAir, signOutYoutube } from "@/shared/youtube";
import { createTranslatorSync, getStoredLocale } from "@/languages";

const PLAYBACK_CLEAR_TIMEOUT_MS = 3_000;
const SIGN_OUT_TASKS_TIMEOUT_MS = 10_000;
const USERNAME_SHAPE = /^[a-z0-9_]{3,30}$/;

function desktopBridge() {
  return typeof window === "undefined"
    ? undefined
    : window.airElectron?.supabaseAuth;
}

/** Optional supabase bridge exposed by the desktop preload script. */
type AuthBridge = NonNullable<ReturnType<typeof desktopBridge>>;

type BridgeReply = {
  ok: boolean;
  error?: string;
  code?: string;
  status?: number;
  needsConfirmation?: boolean;
};

type ErrorFallback = {
  status: number;
  key: string;
  code: string;
};

type StoreSet = (partial: Partial<AuthState>) => void;

const SIGN_UP_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.sign_up_failed",
  code: "SIGN_UP_FAILED",
};
const VERIFY_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.verification_failed",
  code: "verification_failed",
};
const RESEND_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.resend_failed",
  code: "verification_failed",
};
const RESET_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.reset_failed",
  code: "verification_failed",
};
const PASSWORD_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.password_update_failed",
  code: "verification_failed",
};
const PROFILE_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.profile_update_failed",
  code: "PROFILE_UPDATE_FAILED",
};
const EMAIL_FALLBACK: ErrorFallback = {
  status: 400,
  key: "errors.auth.email_update_failed",
  code: "EMAIL_UPDATE_FAILED",
};

/** Sign-in refusals that deserve their own status and wording. */
const SIGN_IN_REFUSALS: Record<
  string,
  { status: number; key: string; code: string }
> = {
  email_not_confirmed: {
    status: 403,
    key: "errors.auth.email_not_confirmed",
    code: "EMAIL_NOT_CONFIRMED",
  },
  rate_limited: {
    status: 429,
    key: "errors.auth.too_many_attempts",
    code: "EMAIL_RATE_LIMITED",
  },
};

function translate(key: string, vars?: Record<string, string>): string {
  return createTranslatorSync(getStoredLocale())(key, vars);
}

/** 503 raised when the desktop bridge (or one of its methods) is missing. */
function bridgeMissing(key: string, code: string): ApiError {
  return new ApiError(503, translate(key), code);
}

/** Turns a failed bridge reply into the same ApiError shape as before. */
function errorFromReply(reply: BridgeReply, fallback: ErrorFallback): ApiError {
  return new ApiError(
    reply.status ?? fallback.status,
    reply.error ?? translate(fallback.key),
    (reply.code ?? fallback.code).toUpperCase(),
  );
}

function wipeCaches(): void {
  apiQueryCache.clear();
  clearScreenCache();
  clearPersistedScreenCache();
}

function emitLibraryChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("library:changed"));
}

/** Picks the fields the profile lookup added or corrected, or null when nothing moved. */
function withProfileFields(
  user: AuthUser,
  profile: { username?: string; displayName?: string },
  applyDisplayName: boolean,
): AuthUser | null {
  const next: AuthUser = { ...user };
  if (profile.username && profile.username !== user.username) {
    next.username = profile.username;
  }
  if (applyDisplayName && profile.displayName) {
    next.displayName = profile.displayName;
  }
  const settled =
    next.username === user.username && next.displayName === user.displayName;
  return settled ? null : next;
}

/**
 * After a successful sign-in, read back the profile handle/name the server
 * holds and fold any difference into the session and the store. profiles.display_name
 * wins over the provider name, and every failure here is swallowed because the
 * login has already succeeded; this is only a heal.
 */
async function healProfileIdentity(
  bridge: AuthBridge,
  applyDisplayName: boolean,
  set: StoreSet,
): Promise<void> {
  try {
    const mine = await bridge.getMyUsername?.();
    if (!mine?.ok) return;
    if (!mine.username && !mine.displayName) return;
    const current = getAuthSession();
    if (!current?.user) return;
    const nextUser = withProfileFields(current.user, mine, applyDisplayName);
    if (!nextUser) return;
    setAuthSession({ ...current, user: nextUser });
    set({ user: nextUser });
  } catch {
    /* best-effort heal: the caller keeps its authenticated state either way */
  }
}

/** Marks the store authenticated when the bridge left a session behind. */
function adoptFreshSession(set: StoreSet): void {
  const session = getAuthSession();
  if (!session) return;
  wipeCaches();
  set({ status: "authenticated", user: session.user });
}

/** Returns the first string among the display-name aliases a caller supplied. */
function pickDisplayName(payload: Record<string, unknown>): string | undefined {
  const aliases = [`displayName`, `display_name`, `full_name`] as const;
  for (const alias of aliases) {
    const value = payload[alias];
    if (typeof value === "string") return value;
  }
  return undefined;
}

/** Claims a new handle through the bridge, mapping refusals onto ApiErrors. */
async function claimHandle(bridge: AuthBridge, wanted: string): Promise<void> {
  if (!bridge.claimUsername) return;
  const claim = await bridge.claimUsername(wanted.trim().toLowerCase());
  if (claim.ok) return;
  if (claim.code === "username_taken") {
    throw new ApiError(
      409,
      translate("errors.auth.username_taken"),
      "USERNAME_TAKEN",
    );
  }
  if (claim.code === "invalid_username") {
    throw new ApiError(
      400,
      translate("errors.auth.invalid_username"),
      "INVALID_USERNAME",
    );
  }
  throw new ApiError(
    400,
    claim.error ?? translate("errors.auth.profile_update_failed_username"),
    "PROFILE_UPDATE_FAILED",
  );
}

/** Closes any overlay surfaces; they may already be gone by logout time. */
function dismissOverlays(): void {
  try {
    window.airElectron?.closeOverlay?.();
    window.airElectron?.sendOverlayAction?.({ type: "closeOverlay" });
  } catch {
    /* overlay may already be gone */
  }
}

function leavePlayerRoute(): void {
  if (typeof window === "undefined") return;
  if (!window.location.hash.includes("/player")) return;
  window.location.hash = "#/";
}

async function clearPlayback(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PLAYBACK_CLEAR_TIMEOUT_MS);
  });
  try {
    await Promise.race([
      playbackEngine.stopAndClear().catch(() => {}),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export type AuthStatus = "anonymous" | "authenticated" | "initializing";

export type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  initialize: () => Promise<void>;
  /** accepts either an email address or a bare username as the first argument */
  login: (identifier: string, password: string) => Promise<void>;
  register: (
    email: string,
    password: string,
    username: string,
    displayName: string,
  ) => Promise<void>;
  signUpEmail: (
    email: string,
    password: string,
    username?: string,
    displayName?: string,
  ) => Promise<{ needsConfirmation: boolean }>;
  verifySignupOtp: (email: string, token: string) => Promise<void>;
  resendSignupOtp: (email: string) => Promise<void>;
  requestResetOtp: (email: string) => Promise<void>;
  verifyRecoveryOtp: (email: string, token: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  updateProfile: (fields: Record<string, unknown>) => Promise<void>;
  updateEmail: (email: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** folds fields the api just returned into the signed-in user and the stored session */
  patchUser: (patch: Partial<AuthUser>) => void;
  /** re-reads `GET /v1/me`, for example after the avatar changed */
  refreshUser: () => Promise<AuthUser>;
  logout: () => Promise<void>;
  setUser: (user: AuthUser) => void;
  acceptTokens: (tokens: AuthTokens) => void;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "initializing",
  user: null,

  initialize: async () => {
    const stored = getAuthSession();
    if (stored?.accessToken && stored.user) {
      set({ status: "authenticated", user: stored.user });
      return;
    }
    set({ status: "anonymous", user: null });
  },

  login: async (identifier, password) => {
    const bridge = desktopBridge();
    if (!bridge?.signInEmail) {
      throw bridgeMissing("errors.auth.sign_in_unavailable", "SIGN_IN_FAILED");
    }
    const account = identifier.trim().toLowerCase();
    const useHandle = !account.includes("@") && Boolean(bridge.signInUsername);
    const reply = useHandle
      ? await bridge.signInUsername!(account, password)
      : await bridge.signInEmail(account, password);
    if (!reply.ok) {
      const refusal = reply.code
        ? lookup(SIGN_IN_REFUSALS, reply.code)
        : undefined;
      if (refusal) {
        throw new ApiError(
          refusal.status,
          translate(refusal.key),
          refusal.code,
        );
      }
      throw new ApiError(
        403,
        translate("errors.auth.invalid_credentials"),
        "INVALID_CREDENTIALS",
      );
    }
    adoptFreshSession(set);
    await healProfileIdentity(bridge, true, set);
  },

  register: async (email, password, username, displayName) => {
    await get().signUpEmail(email, password, username, displayName);
  },

  signUpEmail: async (email, password, username, displayName) => {
    const bridge = desktopBridge();
    if (!bridge?.signUpEmail) {
      throw bridgeMissing("errors.auth.sign_up_unavailable", "SIGN_UP_FAILED");
    }
    const handle = username?.trim().toLowerCase();
    if (handle && bridge.checkUsername && USERNAME_SHAPE.test(handle)) {
      const check = await bridge.checkUsername(handle).catch(() => null);
      if (check?.taken) {
        throw new ApiError(
          409,
          translate("errors.auth.username_taken"),
          "USERNAME_TAKEN",
        );
      }
    }
    const metadata: Record<string, unknown> = {};
    if (username) metadata.username = username.trim().toLowerCase();
    if (displayName) {
      const chosenName = displayName.trim();
      metadata.display_name = chosenName;
      metadata.full_name = chosenName;
    }
    const reply = await bridge.signUpEmail(
      email.trim().toLowerCase(),
      password,
      metadata,
    );
    if (!reply.ok) {
      if (reply.code === "email_already_used") {
        throw new ApiError(
          409,
          translate("errors.auth.email_already_used"),
          "EMAIL_ALREADY_USED",
        );
      }
      if (import.meta.env.DEV) {
        console.error(
          "[Auth] sign-up failed:",
          reply.status,
          reply.code,
          reply.error,
        );
      }
      throw errorFromReply(reply, SIGN_UP_FALLBACK);
    }
    return { needsConfirmation: !!reply.needsConfirmation };
  },

  verifySignupOtp: async (email, token) => {
    const bridge = desktopBridge();
    if (!bridge?.verifyEmailOtp) {
      throw bridgeMissing(
        "errors.auth.verification_unavailable",
        "VERIFICATION_FAILED",
      );
    }
    const reply = await bridge.verifyEmailOtp(
      email.trim().toLowerCase(),
      token.trim(),
      "signup",
    );
    if (!reply.ok) throw errorFromReply(reply, VERIFY_FALLBACK);
    adoptFreshSession(set);
    await healProfileIdentity(bridge, false, set);
  },

  resendSignupOtp: async (email) => {
    const bridge = desktopBridge();
    if (!bridge?.resendSignupOtp) {
      throw bridgeMissing(
        "errors.auth.resend_unavailable",
        "VERIFICATION_FAILED",
      );
    }
    const reply = await bridge.resendSignupOtp(email.trim().toLowerCase());
    if (!reply.ok) throw errorFromReply(reply, RESEND_FALLBACK);
  },

  requestResetOtp: async (email) => {
    const bridge = desktopBridge();
    if (!bridge?.requestResetOtp) {
      throw bridgeMissing(
        "errors.auth.reset_unavailable",
        "VERIFICATION_FAILED",
      );
    }
    const reply = await bridge.requestResetOtp(email.trim().toLowerCase());
    if (!reply.ok) throw errorFromReply(reply, RESET_FALLBACK);
  },

  verifyRecoveryOtp: async (email, token) => {
    const bridge = desktopBridge();
    if (!bridge?.verifyEmailOtp) {
      throw bridgeMissing(
        "errors.auth.verification_unavailable",
        "VERIFICATION_FAILED",
      );
    }
    const reply = await bridge.verifyEmailOtp(
      email.trim().toLowerCase(),
      token.trim(),
      "recovery",
    );
    if (!reply.ok) throw errorFromReply(reply, VERIFY_FALLBACK);
  },

  updatePassword: async (password) => {
    const bridge = desktopBridge();
    if (!bridge?.updatePassword) {
      throw bridgeMissing(
        "errors.auth.password_update_unavailable",
        "VERIFICATION_FAILED",
      );
    }
    const reply = await bridge.updatePassword(password);
    if (!reply.ok) throw errorFromReply(reply, PASSWORD_FALLBACK);
  },

  updateProfile: async (fields) => {
    const bridge = desktopBridge();
    if (!bridge?.updateMetadata) {
      throw bridgeMissing(
        "errors.auth.profile_update_unavailable",
        "PROFILE_UPDATE_FAILED",
      );
    }
    const wantedUsername =
      typeof fields.username === "string" ? fields.username : undefined;
    const { username: _dropped, ...otherFields } = fields;
    const payload: Record<string, unknown> = { ...otherFields };
    const displayName = pickDisplayName(payload);
    // Keep the display-name aliases in step and never send them as username.
    if (displayName !== undefined) {
      payload.display_name = displayName;
      payload.full_name = displayName;
      delete payload.displayName;
    }
    // A successful claim already refreshes metadata and the session, so the
    // remaining fields still go through the metadata call below.
    if (wantedUsername !== undefined) await claimHandle(bridge, wantedUsername);
    if (Object.keys(payload).length > 0) {
      const reply = await bridge.updateMetadata(payload);
      if (!reply.ok) throw errorFromReply(reply, PROFILE_FALLBACK);
    }
  },

  updateEmail: async (email) => {
    const bridge = desktopBridge();
    if (!bridge?.updateEmail) {
      throw bridgeMissing(
        "errors.auth.email_update_unavailable",
        "EMAIL_UPDATE_FAILED",
      );
    }
    const nextEmail = email.trim().toLowerCase();
    const reply = await bridge.updateEmail(nextEmail);
    if (!reply.ok) throw errorFromReply(reply, EMAIL_FALLBACK);
    const session = getAuthSession();
    if (session) {
      setAuthSession({
        ...session,
        user: { ...session.user, email: nextEmail },
      });
    }
    set((prev) =>
      prev.user ? { user: { ...prev.user, email: nextEmail } } : prev,
    );
  },

  deleteAccount: async () => {
    const bridge = desktopBridge();
    if (!bridge?.deleteAccount) {
      throw bridgeMissing(
        "errors.auth.delete_unavailable",
        "DELETE_ACCOUNT_FAILED",
      );
    }
    const reply = await bridge.deleteAccount();
    if (!reply.ok) {
      throw new ApiError(
        400,
        reply.error ?? translate("errors.auth.delete_failed"),
        "DELETE_ACCOUNT_FAILED",
      );
    }
  },

  patchUser: (patch) => {
    const session = getAuthSession();
    if (session) {
      setAuthSession({ ...session, user: { ...session.user, ...patch } });
    }
    set((prev) => ({
      user: prev.user ? { ...prev.user, ...patch } : prev.user,
    }));
  },

  refreshUser: async () => {
    const session = getAuthSession();
    if (!session?.user) {
      throw new ApiError(
        401,
        translate("errors.auth.not_signed_in"),
        "UNAUTHORIZED",
      );
    }
    set({ user: session.user });
    return session.user;
  },

  acceptTokens: (tokens) => {
    setAuthSession(tokens);
    wipeCaches();
    set({ status: "authenticated", user: tokens.user });
    emitLibraryChanged();
  },

  setUser: (user) => {
    const session = getAuthSession();
    if (session) setAuthSession({ ...session, user });
    set({ user });
  },

  logout: async () => {
    await clearPlayback();
    dismissOverlays();
    leavePlayerRoute();
    try {
      await window.airElectron?.supabaseAuth?.signOut();
    } catch {
      /* signing out locally must not depend on the remote call */
    }
    await clearAuthSession();
    if (prefersSignOutWithAir()) void signOutYoutube().catch(() => {});
    wipeCaches();
    searchHistoryStore.getState().clearHistory();
    await runSignOutTasks(SIGN_OUT_TASKS_TIMEOUT_MS);
    set({ status: "anonymous", user: null });
    emitLibraryChanged();
  },
}));

useAuthStore.subscribe((state, previous) => {
  const signedOutNow =
    state.status === "anonymous" && previous.status !== "anonymous";
  if (signedOutNow) void clearPlayback();
});

/** maps any thrown auth error onto the short code the screens branch on */
export function getAuthErrorCode(error: unknown): string {
  if (error instanceof HumanCheckCancelledError) return "human_check_cancelled";
  if (!(error instanceof ApiError)) return "server_unavailable";
  if (error.status === 0) return "server_unavailable";
  const code = error.code;
  if (code) {
    const lower = code.toLowerCase();
    if (lower === "email_rate_limited" || error.status === 429) {
      return "rate_limited";
    }
    const lowered = LOWERED_CODE_RESULTS.get(lower);
    if (lowered) return lowered;
  }
  // A 5xx (including cloudflare 52x) means the service is down; it is not the
  // user's input or their connection at fault.
  if (error.status >= 500) return "server_error";
  const upper = code ? UPPERCASE_CODE_RESULTS.get(code) : undefined;
  if (upper) return upper;
  if (code?.startsWith("TURNSTILE_")) return "human_check_failed";
  return "unknown_error";
}

const LOWERED_CODE_RESULTS = new Map<string, string>([
  ["email_address_invalid", "email_address_invalid"],
  ["weak_password", "weak_password"],
  ["captcha_failed", "captcha_failed"],
  ["signup_disabled", "signup_disabled"],
  ["email_not_confirmed", "email_not_confirmed"],
  ["invalid_code", "invalid_code"],
  ["code_expired", "code_expired"],
  ["verification_failed", "verification_failed"],
]);

const UPPERCASE_CODE_RESULTS = new Map<string, string>([
  ["INVALID_CREDENTIALS", "invalid_credentials"],
  ["EMAIL_ALREADY_USED", "email_already_used"],
  ["USERNAME_RESERVED", "username_reserved"],
  ["USERNAME_TAKEN", "username_taken"],
  ["INVALID_USERNAME", "invalid_username"],
  ["INVALID_INPUT", "invalid_input"],
]);

/** Own-property lookup so codes like `constructor` never hit the prototype. */
function lookup<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key)
    ? table[key]
    : undefined;
}

const LOGIN_ERROR_KEYS: Record<string, string> = {
  INVALID_CREDENTIALS: "login.errors.invalid_credentials",
  EMAIL_ALREADY_USED: "login.errors.email_already_used",
  USERNAME_RESERVED: "login.errors.username_reserved_owner",
  USERNAME_TAKEN: "login.errors.username_taken",
  INVALID_USERNAME: "login.errors.username_invalid_chars",
  EMAIL_RATE_LIMITED: "login.errors.email_rate_limited",
  EMAIL_ADDRESS_INVALID: "login.errors.email_address_invalid",
  WEAK_PASSWORD: "login.email_auth.errors.weak_password",
  CAPTCHA_FAILED: "login.errors.captcha_failed",
  SIGNUP_DISABLED: "login.errors.signup_disabled",
  EMAIL_NOT_CONFIRMED: "login.email_auth.errors.email_unconfirmed",
  INVALID_CODE: "login.email_auth.errors.invalid_code",
  CODE_EXPIRED: "login.email_auth.errors.code_expired",
  VERIFICATION_FAILED: "login.email_auth.errors.verification_failed",
};

/** human text for an auth failure, preferring the translated screen copy */
export function authErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return translate("login.errors.unable_to_reach_server");
  }
  const known = error.code ? lookup(LOGIN_ERROR_KEYS, error.code) : undefined;
  if (known) return translate(known);
  const detail = error.message?.trim();
  // Short supabase auth messages are safe user-facing copy (never a stack or a secret).
  if (
    detail &&
    detail.length <= 200 &&
    !detail.includes("http") &&
    !detail.includes("{")
  ) {
    return translate("login.errors.sign_up_failed_detail", { message: detail });
  }
  return translate("login.errors.something_went_wrong");
}
