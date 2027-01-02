/**
 * Tauri replacement for the Electron preload (air/electron/preload.ts).
 *
 * The UI in this app was written against window.airElectron. This module
 * exposes the exact same surface, but every call goes to the Rust backend
 * over the "airipc" URI scheme (see handle_ipc_request in src-tauri/src/lib.rs):
 *   - request/response routes: POST <ipc>/call with { route, args, window }
 *     answered by { ok, value } or { ok, error }
 *   - main -> renderer events: long poll GET <ipc>/poll?after=<seq> returning
 *     { events: [{ route, args }], last } dispatched to per-route listeners here.
 * UI files are never modified to know about Tauri.
 */

type PersistedAuthSession = any;
type AuthRefresh = any;
type YoutubeTvSessionModel = any;
type YoutubeSolveOutput = any;
type NetDiagnosis = any;
type AirPublishInput = any;
type AirJoinReply = any;
type AirRequestReply = any;
type AirStartReply = any;
type AirRoomEvent = any;
type OverlayPrefs = any;
type DiscordSettingsPayload = any;
type DiscordStatePayload = any;
type BarAction = any;
type BarLabels = any;
type BarStateUpdate = any;
type OverlayCommand = any;
type OverlaySnapshot = any;
type ProbeOptions = any;
type ProbeResult = any;
type ImportOutcome = any;
type LocalUsage = any;
type LocalTrack = any;
type SavedUsage = any;
type SavedLyrics = any;
type SaveTrackPayload = any;
type SavedTrack = any;
type SavedPartUsage = any;
type SbCallReply = { ok: boolean; error?: string; code?: string; status?: number; needsConfirmation?: boolean };
type SimpleReply = { ok: boolean; error?: string };
type UserLookupReply = SbCallReply & { username?: string };
type StorageRelocationPlan = { status: string; target: string | null; bytes: number; freeBytes: number | null; existing: boolean };
type SessionTokensInput = { accessToken: string; refreshToken: string } | null;
type StorageDirInfo = { custom: boolean; dir: string; unavailable: boolean; result: { ok: boolean; to: string | null } | null };
type UpdateProbeResult = { available: boolean; version?: string; releaseNotes?: string; error?: string };
type UpdateFetchResult = { success: boolean; error?: string };

export interface DiscordStatus { connected: boolean; username?: string; avatarUrl?: string; viaArrpc?: boolean }
export interface DeeplinkTarget { type: "profile" | "track" | "playlist" | "album" | "artist"; id: string }
export interface ElectronCacheStats { cacheSize: number; httpCacheSize: number; codeCacheSize: number; serviceWorkerSize: number; indexedDbSize: number; localStorageSize: number; blobStorageSize: number; cachePath: string }
export interface UpdateInfo { version: string; releaseNotes?: string; releaseDate?: string }
export interface UpdateDownloadProgress { percent: number; transferred: number; total: number; bytesPerSecond: number }
export interface WindowState { isMaximized: boolean; isFullScreen: boolean; isVisible?: boolean }

export interface AirElectronApi {
  platform: string;
  isHyprland: boolean;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<void>;
  toggleFullScreen: () => Promise<void>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  isFullScreen: () => Promise<boolean>;
  getRememberWindowBounds: () => Promise<boolean>;
  getCloseAction?: () => Promise<"minimize-to-tray" | "exit">;
  setCloseAction?: (action: "minimize-to-tray" | "exit") => Promise<"minimize-to-tray" | "exit">;
  getShowOverlayOnMinimize?: () => Promise<boolean>;
  setShowOverlayOnMinimize?: (on: boolean) => Promise<boolean>;
  getLaunchAtStartup?: () => Promise<boolean>;
  setLaunchAtStartup?: (on: boolean) => Promise<boolean>;
  setRememberWindowBounds: (on: boolean) => Promise<boolean>;
  onWindowStateChange: (callback: (state: WindowState) => void) => () => void;
  onWindowRestored?: (callback: () => void) => () => void;
  onWindowMinimized?: (callback: () => void) => () => void;
  notePresence?: () => void;
  warmOverlay?: () => void;
  dragStart: () => void;
  dragMove: (dx: number, dy: number) => void;
  dragEnd: () => void;
  startResize?: (direction: "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw") => void;
  setEdgeKey?: (edgeKey: string | null) => void;
  fetchCover?: (coverUrl: string) => Promise<string | null>;
  authSession?: {
    get: () => PersistedAuthSession | null;
    set: (pendingSession: SessionTokensInput) => Promise<PersistedAuthSession | null>;
    refresh: (input: { apiBaseUrl: string; refreshToken?: string }) => Promise<AuthRefresh>;
    onChange: (callback: (session: PersistedAuthSession | null) => void) => () => void;
  };
  supabaseAuth?: {
    startDiscordSignIn: () => Promise<SimpleReply>;
    startProviderSignIn: (provider: "discord" | "google") => Promise<SimpleReply>;
    cancelSignIn: () => Promise<{ ok: boolean }>;
    isSignInPending?: () => Promise<boolean>;
    signOut: () => Promise<{ ok: boolean }>;
    getSession: () => Promise<unknown>;
    signUpEmail: (email: string, password: string, data?: Record<string, unknown>) => Promise<SbCallReply>;
    signInEmail: (email: string, password: string) => Promise<SbCallReply>;
    verifyEmailOtp: (email: string, token: string, type: "signup" | "recovery") => Promise<SbCallReply>;
    resendSignupOtp: (email: string) => Promise<SbCallReply>;
    requestResetOtp: (email: string) => Promise<SbCallReply>;
    updatePassword: (password: string) => Promise<SbCallReply>;
    updateMetadata: (data: Record<string, unknown>) => Promise<SbCallReply>;
    updateEmail: (email: string) => Promise<SbCallReply>;
    deleteAccount: () => Promise<SbCallReply>;
    checkUsername: (username: string) => Promise<UserLookupReply & { taken?: boolean }>;
    claimUsername: (username: string) => Promise<UserLookupReply>;
    getMyUsername: () => Promise<UserLookupReply & { displayName?: string }>;
    setDisplayName: (name: string) => Promise<SbCallReply & { displayName?: string }>;
    signInUsername: (username: string, password: string) => Promise<SbCallReply>;
  };
  sharedAir?: {
    hostStart: (input: { name: string; avatarUrl?: string | null }) => Promise<AirStartReply>;
    hostPublish: (input: AirPublishInput) => Promise<{ ok: boolean }>;
    hostEnd: (input?: AirPublishInput) => Promise<{ ok: boolean }>;
    guestJoin: (input: { code: string; name: string; avatarUrl?: string | null }) => Promise<AirJoinReply>;
    guestAdd: (track: unknown) => Promise<AirRequestReply>;
    guestRemove: (itemId: string) => Promise<AirRequestReply>;
    guestLeave: () => Promise<{ ok: boolean }>;
    onEvent: (callback: (event: AirRoomEvent) => void) => () => void;
  };
  localCache?: {
    get: (accountKey: string) => Promise<{ cachedSongs: unknown[]; likedSongs: unknown[]; playlists: unknown[]; homeFeed?: unknown } | null>;
    set: (accountKey: string, payload: { cachedSongs?: unknown; likedSongs?: unknown; playlists?: unknown; homeFeed?: unknown }) => Promise<{ ok: boolean }>;
  };
  accountData?: {
    get: (accountKey: string) => Promise<unknown>;
    set: (accountKey: string, data: unknown) => Promise<{ ok: boolean }>;
  };
  youtubeAuthSession?: {
    get: () => PersistedAuthSession | null;
    set: (pendingSession: SessionTokensInput) => Promise<PersistedAuthSession | null>;
  };
  onDeeplink: (callback: (target: DeeplinkTarget) => void) => () => void;
  takeDeeplink: () => Promise<DeeplinkTarget | null>;
  diagnoseNetwork: (hosts: string[]) => Promise<NetDiagnosis>;
  probeNetwork: (optionBag?: ProbeOptions) => Promise<ProbeResult>;
  openDownloads: (customFolder?: string) => Promise<boolean>;
  openExportFolder: (customFolder?: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<boolean>;
  setAppIcon: (iconData: string, optionBag?: { isDefault?: boolean }) => Promise<void>;
  getAppVersion: () => Promise<string>;
  getCacheStats: () => Promise<ElectronCacheStats>;
  openCacheFolder: () => Promise<boolean>;
  getStorageLocation: () => Promise<StorageDirInfo>;
  pickStorageLocation: () => Promise<StorageRelocationPlan>;
  planStorageReset: () => Promise<StorageRelocationPlan>;
  applyStorageLocation: (dest: string | null) => Promise<string>;
  clearCoversCache: () => Promise<boolean>;
  clearAudioCache: (wipeDb?: boolean) => Promise<boolean>;
  clearHttpCache: () => Promise<boolean>;
  checkForUpdates: () => Promise<UpdateProbeResult>;
  downloadUpdate: () => Promise<UpdateFetchResult>;
  quitAndInstall: () => Promise<boolean>;
  onUpdateAvailable: (callback: (info: UpdateInfo) => void) => () => void;
  onUpdateDownloadProgress: (callback: (progress: UpdateDownloadProgress) => void) => () => void;
  onUpdateDownloaded: (callback: (info: { version: string }) => void) => () => void;
  onUpdateError: (callback: (err: { message: string }) => void) => () => void;
  touchbarUpdateState: (state: BarStateUpdate) => void;
  setMainProcessUiLabels?: (labels: BarLabels) => void;
  onTouchBarAction: (callback: (action: BarAction) => void) => () => void;
  sendTouchBarAction: (action: BarAction) => void;
  getTouchBarInitialState: () => Promise<BarStateUpdate | null>;
  onTouchBarRequestSync: (callback: () => void) => () => void;
  overlayUpdateState: (state: OverlaySnapshot) => void;
  overlayReady?: () => void;
  onOverlayAction: (callback: (action: OverlayCommand) => void) => () => void;
  sendOverlayAction: (action: OverlayCommand) => void;
  toggleOverlay: () => Promise<boolean>;
  isOverlayOpen: () => Promise<boolean>;
  closeOverlay: () => void;
  onOverlayState: (callback: (state: OverlaySnapshot) => void) => () => void;
  getOverlayInitialState: () => Promise<OverlaySnapshot | null>;
  updateOverlaySettings: (settings: Partial<OverlayPrefs>) => void;
  pauseOverlayShortcuts: (halted: boolean) => void;
  syncGlobalHotkeys?: () => void;
  getShortcutStatus?: () => Promise<Record<string, string>>;
  onShortcutStatus?: (callback: (status: Record<string, string>) => void) => () => void;
  onOverlaySettingsChanged: (callback: (settings: Partial<OverlayPrefs>) => void) => () => void;
  onOverlayVisibility: (callback: (visible: boolean) => void) => () => void;
  setOverlayAuthenticated?: (authFlag: boolean) => void;
  discordUpdateState: (state: DiscordStatePayload) => void;
  discordUpdateSettings: (settings: Partial<DiscordSettingsPayload>) => void;
  getDiscordStatus: () => Promise<DiscordStatus>;
  mintPoToken: (tokenTarget: string) => Promise<string>;
  youtubeTvSession: () => Promise<YoutubeTvSessionModel>;
  youtubeTvHttp?: (url: string, headers?: [string, string][]) => Promise<{ status: number; body: string }>;
  youtubeSolveN: (videoId: string, nInputs: string[]) => Promise<YoutubeSolveOutput>;
  youtubePlayerEval: (evalScript: string, evalEnv: { n: string; sp: string; sig: string }) => Promise<Record<string, string>>;
  localTracksList: () => Promise<LocalTrack[]>;
  localTracksImport: (paths: string[]) => Promise<ImportOutcome>;
  localTracksPick: () => Promise<ImportOutcome | null>;
  localTracksRemove: (ids: string[]) => Promise<void>;
  localTracksRemoveAll: () => Promise<number>;
  localTracksUsage: () => Promise<LocalUsage>;
  playlistExportSaveTxt: (fileLabel: string, content: string) => Promise<string | null>;
  playlistExportSaveZip: (fileLabel: string) => Promise<string | null>;
  playlistExportWriteChunk: (targetPath: string, chunkData: string) => Promise<boolean>;
  playlistExportRemoveFile: (targetPath: string) => Promise<boolean>;
  playlistExportPickFolder: () => Promise<string | null>;
  playlistExportPickTxt: () => Promise<string | null>;
  playlistExportLocalFiles: (input: { destDir: string; files: { sourceId: string; destName: string }[] }) => Promise<{ copied: number; failed: string[] }>;
  savedTracksList: () => Promise<SavedTrack[]>;
  savedTracksSave: (input: SaveTrackPayload) => Promise<SavedTrack | null>;
  savedTracksRemove: (trackIdList: string[]) => Promise<number>;
  savedTracksRemoveAll: () => Promise<number>;
  savedTracksUsage: () => Promise<SavedUsage>;
  savedTracksUsageOf: (trackIdList: string[]) => Promise<SavedPartUsage>;
  savedTracksOpenFolder: () => Promise<boolean>;
  savedTracksGetLyrics: (savedId: string) => Promise<unknown | null>;
  savedTracksSetLyrics: (savedId: string, state: SavedLyrics, lyrics?: unknown) => Promise<boolean>;
  kuromojiDictFile: (dictKey: string) => Promise<string | null>;
  pathForFile: (pickedFile: File) => string;
}

// The WebView runs with --disable-web-security (fetch has no Origin header), which makes
// Tauri's built-in IPC reject every call, so the bridge speaks its own JSON protocol instead.
const bootRaw: { platform?: string; windowLabel?: string } =
  (window as unknown as { __AIR_BOOT__?: { platform?: string; windowLabel?: string } }).__AIR_BOOT__ ?? {};
const IPC_WINDOWS = bootRaw.platform === "win32" || (!bootRaw.platform && /Windows/i.test(navigator.userAgent));
const IPC_BASE = IPC_WINDOWS ? "http://airipc.localhost" : "airipc://localhost";
const WINDOW_LABEL = bootRaw.windowLabel || (String(window.location.hash || "").includes("/overlay") ? "overlay" : "main");

/** WKWebView/WebKitGTK drop POST bodies on custom schemes, so other platforms put the JSON in the query. */
function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Binary args (savedTracksSave sends the audio bytes and cover as Uint8Array) cannot
 * survive JSON.stringify as such: a typed array would turn into {"0":..,"1":..}.
 * They travel as { __air_b64: "<base64>" } and saved_tracks.rs decodes them.
 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

function encodeArgValue(value: unknown): unknown {
  if (value instanceof ArrayBuffer) return { __air_b64: bytesToBase64(new Uint8Array(value)) };
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    return { __air_b64: bytesToBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
  }
  return value;
}

/** Chunk size (base64url characters) for the non-Windows upload; each request URL stays short. */
const BLOB_CHUNK_CHARS = 6000;

function newBlobId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Non-Windows transport (WKWebView / WebKitGTK drop POST bodies on custom schemes).
 * Small payloads ride in ?p=<base64url>. Larger ones (a saved-tracks:save with audio bytes,
 * long playlists) would make an unreliable long URL, so they are uploaded in small chunks
 * first (POST <ipc>/blob?id=&i=&n=&p=, see store_blob_chunk in src-tauri/src/lib.rs) and
 * then executed with <ipc>/call?b=<id>.
 */
async function postNonWindowsCall(payload: string): Promise<Response> {
  const encoded = toBase64Url(payload);
  if (encoded.length <= BLOB_CHUNK_CHARS) {
    return fetch(IPC_BASE + "/call?p=" + encoded, { method: "POST" });
  }
  const id = newBlobId();
  const count = Math.ceil(encoded.length / BLOB_CHUNK_CHARS);
  for (let index = 0; index < count; index += 1) {
    const part = encoded.slice(index * BLOB_CHUNK_CHARS, (index + 1) * BLOB_CHUNK_CHARS);
    const upload = await fetch(IPC_BASE + "/blob?id=" + id + "&i=" + index + "&n=" + count + "&p=" + part, { method: "POST" });
    if (!upload.ok) throw new Error("airipc blob HTTP " + upload.status);
    const ack = (await upload.json()) as { ok?: boolean; error?: string };
    if (!ack || ack.ok !== true) throw new Error("airipc: upload failed: " + (ack && ack.error ? ack.error : "unknown"));
  }
  return fetch(IPC_BASE + "/call?b=" + id, { method: "POST" });
}

/** Calls a Rust route; the backend returns Result<Value, String>. */
async function call<T>(route: string, ...args: unknown[]): Promise<T> {
  const payload = JSON.stringify({ route, args, window: WINDOW_LABEL }, (_key, value: unknown) => encodeArgValue(value));
  try {
    const response = IPC_WINDOWS
      ? await fetch(IPC_BASE + "/call", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        })
      : await postNonWindowsCall(payload);
    if (!response.ok) throw new Error("airipc HTTP " + response.status);
    const text = await response.text();
    let reply: { ok?: boolean; value?: T; error?: string };
    try {
      reply = JSON.parse(text);
    } catch {
      throw new Error("airipc: invalid reply for " + route + ": " + text.slice(0, 200));
    }
    if (!reply.ok) throw new Error(reply.error || "route failed: " + route);
    return reply.value as T;
  } catch (error) {
    console.warn("[air bridge] " + route + " failed:", error);
    throw error;
  }
}

/** Fire-and-forget route (equivalent of ipcRenderer.send). */
function fire(route: string, ...args: unknown[]): void {
  void call(route, ...args).catch((error) => {
    console.warn("[air bridge] " + route + " failed:", error);
  });
}

// ---------------------------------------------------------------------------
// Main -> renderer events
// ---------------------------------------------------------------------------
type EventHandler = (...args: any[]) => void;
const handlers = new Map<string, Set<EventHandler>>();
let eventListenerStarted = false;

function dispatchEvent(payload: { route?: unknown; args?: unknown }): void {
  if (!payload || typeof payload.route !== "string") return;
  const set = handlers.get(payload.route);
  if (!set) return;
  const args = Array.isArray(payload.args) ? payload.args : [];
  for (const handler of [...set]) {
    try {
      handler(...args);
    } catch (error) {
      console.error("[air bridge] listener for " + payload.route + " failed:", error);
    }
  }
}

let eventCursor = 0;

/** Long-polls the backend event log for as long as the window is alive. */
function ensureEventListener(): void {
  if (eventListenerStarted) return;
  eventListenerStarted = true;
  void (async () => {
    let failures = 0;
    while (eventListenerStarted) {
      try {
        const url = IPC_BASE + "/poll?after=" + eventCursor + "&window=" + encodeURIComponent(WINDOW_LABEL);
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("airipc poll HTTP " + response.status);
        const data = (await response.json()) as { events?: { route?: unknown; args?: unknown }[]; last?: number };
        failures = 0;
        if (typeof data.last === "number" && data.last > eventCursor) eventCursor = data.last;
        if (Array.isArray(data.events)) {
          for (const payload of data.events) dispatchEvent(payload);
        }
      } catch (error) {
        if (!eventListenerStarted) break;
        failures += 1;
        if (failures === 1) console.warn("[air bridge] event poll failed:", error);
        await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * failures, 5000)));
      }
    }
  })();
}

function on<T extends unknown[]>(route: string, handler: (...args: T) => void): () => void {
  ensureEventListener();
  const set = handlers.get(route) ?? new Set<EventHandler>();
  handlers.set(route, set);
  set.add(handler as EventHandler);
  return () => {
    set.delete(handler as EventHandler);
    if (set.size === 0) handlers.delete(route);
  };
}

function onVoid(route: string, handler: () => void): () => void {
  return on(route, () => handler());
}

// ---------------------------------------------------------------------------
// Boot data injected by Rust before the page loads (synchronous getters)
// ---------------------------------------------------------------------------
interface AirBootData {
  platform?: string;
  windowLabel?: string;
  isHyprland?: boolean;
  authSession?: PersistedAuthSession | null;
  youtubeAuthSession?: PersistedAuthSession | null;
}
const boot: AirBootData = ((window as unknown as { __AIR_BOOT__?: AirBootData }).__AIR_BOOT__ ?? {});

function detectPlatform(): string {
  if (boot.platform) return boot.platform;
  const agent = navigator.userAgent;
  if (/Windows/i.test(agent)) return "win32";
  if (/Mac OS X|Macintosh/i.test(agent)) return "darwin";
  return "linux";
}

const bridgeApi: AirElectronApi = {
  platform: detectPlatform(),
  isHyprland: Boolean(boot.isHyprland),
  minimize: () => call("window:minimize"),
  toggleMaximize: () => call("window:toggle-maximize"),
  toggleFullScreen: () => call("window:toggle-fullscreen"),
  close: () => call("window:close"),
  isMaximized: () => call("window:is-maximized"),
  isFullScreen: () => call("window:is-fullscreen"),
  getRememberWindowBounds: () => call("window:get-remember-bounds"),
  setRememberWindowBounds: (on) => call("window:set-remember-bounds", on),
  getCloseAction: () => call("window:get-close-action"),
  setCloseAction: (action) => call("window:set-close-action", action),
  getShowOverlayOnMinimize: () => call("window:get-show-overlay-on-minimize"),
  setShowOverlayOnMinimize: (on) => call("window:set-show-overlay-on-minimize", on),
  getLaunchAtStartup: () => call("app:get-launch-at-startup"),
  setLaunchAtStartup: (on) => call("app:set-launch-at-startup", on),
  onWindowStateChange: (callback) => on("window:state-changed", callback),
  onWindowRestored: (callback) => onVoid("window:restored", callback),
  onWindowMinimized: (callback) => onVoid("window:minimized", callback),
  notePresence: () => fire("window:presence"),
  warmOverlay: () => fire("overlay:warm"),
  dragStart: () => fire("window:drag-start"),
  dragMove: (deltaX, deltaY) => fire("window:drag-move", { deltaX, deltaY }),
  dragEnd: () => fire("window:drag-end"),
  startResize: (direction) => fire("window:resize-start", direction),
  setEdgeKey: (edgeKey) => fire("edge:set-key", edgeKey),
  fetchCover: (coverUrl) => call("covers:fetch-local", coverUrl),
  authSession: {
    get: () => boot.authSession ?? null,
    set: (pendingSession) => call("auth:set-session", pendingSession),
    refresh: (input) => call("auth:refresh", input),
    onChange: (callback) => on("auth:session-changed", callback),
  },
  supabaseAuth: {
    startDiscordSignIn: () => call("supabase:start-discord-sign-in"),
    startProviderSignIn: (provider) => call("supabase:start-provider-sign-in", provider),
    cancelSignIn: () => call("supabase:cancel-sign-in"),
    isSignInPending: () => call("supabase:is-sign-in-pending"),
    signOut: () => call("supabase:sign-out"),
    getSession: () => call("supabase:get-session"),
    signUpEmail: (email, password, data) => call("supabase:sign-up-email", email, password, data ?? {}),
    signInEmail: (email, password) => call("supabase:sign-in-email", email, password),
    verifyEmailOtp: (email, token, type) => call("supabase:verify-email-otp", email, token, type),
    resendSignupOtp: (email) => call("supabase:resend-signup-otp", email),
    requestResetOtp: (email) => call("supabase:request-reset-otp", email),
    updatePassword: (password) => call("supabase:update-password", password),
    updateMetadata: (data) => call("supabase:update-metadata", data),
    updateEmail: (email) => call("supabase:update-email", email),
    deleteAccount: () => call("supabase:delete-account"),
    checkUsername: (username) => call("supabase:check-username", username),
    claimUsername: (username) => call("supabase:claim-username", username),
    getMyUsername: () => call("supabase:get-my-username"),
    setDisplayName: (name) => call("supabase:set-display-name", name),
    signInUsername: (username, password) => call("supabase:sign-in-username", username, password),
  },
  sharedAir: {
    hostStart: (input) => call("shared-air:host-start", input),
    hostPublish: (input) => call("shared-air:host-publish", input),
    hostEnd: (input) => call("shared-air:host-end", input),
    guestJoin: (input) => call("shared-air:guest-join", input),
    guestAdd: (track) => call("shared-air:guest-add", track),
    guestRemove: (itemId) => call("shared-air:guest-remove", itemId),
    guestLeave: () => call("shared-air:guest-leave"),
    onEvent: (callback) => on("shared-air:event", callback),
  },
  localCache: {
    get: (accountKey) => call("local-cache:get", accountKey),
    set: (accountKey, payload) => call("local-cache:set", accountKey, payload),
  },
  accountData: {
    get: (accountKey) => call("account-data:get", accountKey),
    set: (accountKey, data) => call("account-data:set", accountKey, data),
  },
  youtubeAuthSession: {
    get: () => boot.youtubeAuthSession ?? null,
    set: (pendingSession) => call("youtube-auth:set-session", pendingSession),
  },
  diagnoseNetwork: (hosts) => call("net:diagnose", hosts),
  probeNetwork: (optionBag) => call("net:probe", optionBag),
  openDownloads: (customFolder) => call("shell:open-downloads", customFolder),
  openExportFolder: (customFolder) => call("shell:open-export-folder", customFolder),
  openExternal: (url) => call("app:open-external", url),
  setAppIcon: (iconData, optionBag) => call("app:set-icon", iconData, optionBag),
  getAppVersion: () => call("app:get-version"),
  getCacheStats: () => call("storage:get-cache-stats"),
  openCacheFolder: () => call("shell:open-cache-folder"),
  getStorageLocation: () => call("storage:get-location"),
  pickStorageLocation: () => call("storage:pick-location"),
  planStorageReset: () => call("storage:plan-reset"),
  applyStorageLocation: (dest) => call("storage:apply-location", dest),
  clearCoversCache: () => call("storage:clear-covers-cache"),
  clearAudioCache: (wipeDb) => call("storage:clear-audio-cache", wipeDb),
  clearHttpCache: () => call("storage:clear-http-cache"),
  checkForUpdates: () => call("updater:check-for-updates"),
  downloadUpdate: () => call("updater:download-update"),
  quitAndInstall: () => call("updater:quit-and-install"),
  onUpdateAvailable: (callback) => on("updater:update-available", callback),
  onUpdateDownloadProgress: (callback) => on("updater:download-progress", callback),
  onUpdateDownloaded: (callback) => on("updater:update-downloaded", callback),
  onUpdateError: (callback) => on("updater:error", callback),
  takeDeeplink: () => call("deeplink:take"),
  onDeeplink: (callback) => on("deeplink:open", callback),
  touchbarUpdateState: (state) => fire("touchbar:update-state", state),
  setMainProcessUiLabels: (labels) => fire("touchbar:update-state", { status: "idle", track: null, labels }),
  onTouchBarAction: (callback) => on("touchbar:action", callback),
  sendTouchBarAction: (action) => fire("touchbar:send-action", action),
  getTouchBarInitialState: () => call("touchbar:get-initial-state"),
  onTouchBarRequestSync: (callback) => onVoid("touchbar:request-sync", callback),
  overlayReady: () => fire("overlay:ready"),
  overlayUpdateState: (state) => fire("overlay:update-state", state),
  onOverlayAction: (callback) => on("overlay:action", callback),
  sendOverlayAction: (action) => fire("overlay:send-action", action),
  toggleOverlay: () => call("overlay:toggle"),
  isOverlayOpen: () => call("overlay:is-open"),
  closeOverlay: () => fire("overlay:close"),
  onOverlayState: (callback) => on("overlay:state", callback),
  getOverlayInitialState: () => call("overlay:get-initial-state"),
  updateOverlaySettings: (settings) => fire("overlay:update-settings", settings),
  pauseOverlayShortcuts: (halted) => fire("overlay:pause-shortcuts", halted),
  getShortcutStatus: () => call("shortcuts:get-status"),
  syncGlobalHotkeys: () => fire("shortcuts:sync"),
  onShortcutStatus: (callback) => on("shortcuts:status", callback),
  onOverlaySettingsChanged: (callback) => on("overlay:settings-changed", callback),
  onOverlayVisibility: (callback) => on("overlay:visibility", callback),
  setOverlayAuthenticated: (authFlag) => fire("overlay:set-authenticated", authFlag),
  discordUpdateState: (state) => fire("discord:update-state", state),
  discordUpdateSettings: (settings) => fire("discord:update-settings", settings),
  getDiscordStatus: () => call("discord:get-status"),
  mintPoToken: (tokenTarget) => call("potoken:mint", tokenTarget),
  youtubeTvSession: () => call("youtube:tv-session"),
  youtubeTvHttp: (url, headers) => call("youtube:tv-http", { url, method: "GET", headers: headers ?? [] }),
  youtubeSolveN: (videoId, nInputs) => call("youtube:solve-n", { playerId: videoId, values: nInputs }),
  youtubePlayerEval: (evalScript, evalEnv) => call("youtube:player-eval", { script: evalScript, env: evalEnv }),
  localTracksList: () => call("local-tracks:list"),
  localTracksImport: (paths) => call("local-tracks:import", paths),
  localTracksPick: () => call("local-tracks:pick"),
  localTracksRemove: (ids) => call("local-tracks:remove", ids),
  localTracksRemoveAll: () => call("local-tracks:remove-all"),
  localTracksUsage: () => call("local-tracks:usage"),
  playlistExportSaveTxt: (fileLabel, content) => call("playlist-export:save-txt", fileLabel, content),
  playlistExportSaveZip: (fileLabel) => call("playlist-export:save-zip", fileLabel),
  playlistExportWriteChunk: (targetPath, chunkData) => call("playlist-export:write-chunk", targetPath, chunkData),
  playlistExportRemoveFile: (targetPath) => call("playlist-export:remove-file", targetPath),
  playlistExportPickFolder: () => call("playlist-export:pick-folder"),
  playlistExportPickTxt: () => call("playlist-export:pick-txt"),
  playlistExportLocalFiles: (input) => call("playlist-export:local-files", input),
  savedTracksList: () => call("saved-tracks:list"),
  savedTracksSave: (input) => call("saved-tracks:save", input),
  savedTracksRemove: (trackIdList) => call("saved-tracks:remove", trackIdList),
  savedTracksRemoveAll: () => call("saved-tracks:remove-all"),
  savedTracksUsage: () => call("saved-tracks:usage"),
  savedTracksUsageOf: (trackIdList) => call("saved-tracks:usage-of", trackIdList),
  savedTracksOpenFolder: () => call("saved-tracks:open-folder"),
  savedTracksGetLyrics: (savedId) => call("saved-tracks:lyrics-get", savedId),
  savedTracksSetLyrics: (savedId, state, lyrics) => call("saved-tracks:lyrics-set", savedId, state, lyrics),
  kuromojiDictFile: (dictKey) => call("kuromoji:dict-file", dictKey),
  pathForFile: (pickedFile) => (pickedFile as unknown as { path?: string }).path ?? pickedFile?.name ?? "",
};

// ---------------------------------------------------------------------------
// air-local:// / air-local-dict:// on Windows
// ---------------------------------------------------------------------------
// WebView2 only lets wry intercept custom schemes through the http workaround URI
// http://<scheme>.localhost/... (the Rust handler reverts it to <scheme>://localhost/...
// and accepts both shapes). On macOS/Linux the raw schemes work as they are, so this
// rewrite is Windows-only. It is the only change the renderer sees besides the bridge.
function rewriteLocalUrl<T>(url: T): T {
  if (!IPC_WINDOWS || typeof url !== "string") return url;
  if (url.startsWith("air-local://")) {
    return ("http://air-local.localhost/" + url.slice("air-local://".length)) as unknown as T;
  }
  if (url.startsWith("air-local-dict://")) {
    return ("http://air-local-dict.localhost/" + url.slice("air-local-dict://".length)) as unknown as T;
  }
  return url;
}

function installLocalSchemeRewrite(): void {
  if (!IPC_WINDOWS || typeof window === "undefined") return;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string") input = rewriteLocalUrl(input);
    else if (typeof URL !== "undefined" && input instanceof URL) input = rewriteLocalUrl(input.href);
    return nativeFetch(input, init);
  }) as typeof window.fetch;

  const xhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    const target = typeof url === "string" ? rewriteLocalUrl(url) : url;
    return (xhrOpen as (...params: unknown[]) => void).call(this, method, target, ...rest);
  } as typeof XMLHttpRequest.prototype.open;

  const patchSrc = (proto: object) => {
    const descriptor = Object.getOwnPropertyDescriptor(proto, "src");
    if (!descriptor?.set || !descriptor.configurable) return;
    const nativeSet = descriptor.set;
    Object.defineProperty(proto, "src", {
      ...descriptor,
      set(this: unknown, value: string) {
        nativeSet.call(this, rewriteLocalUrl(value));
      },
    });
  };
  patchSrc(HTMLMediaElement.prototype);
  patchSrc(HTMLImageElement.prototype);

  const nativeSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
    const next = typeof value === "string" ? rewriteLocalUrl(value) : value;
    return nativeSetAttribute.call(this, name, next);
  } as typeof Element.prototype.setAttribute;
}

installLocalSchemeRewrite();

if (typeof window !== "undefined") {
  window.airElectron = bridgeApi;
}

export default bridgeApi;
