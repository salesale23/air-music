import { create } from "zustand";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { showToast } from "@/shared/ui";
import type { Track } from "@/shared/types";
import type {
  SharedAirEvent,
  SharedAirMember,
  SharedAirMemberRef,
  SharedAirSnapshot,
} from "@/../electron/shared-air-protocol";
import { followGuestSnapshot, stopFollowingGuest } from "../lib/guestFollow";
import {
  addGuestTrack,
  readHostPlayer,
  removeGuestTrack,
  watchHostQueue,
} from "../lib/hostQueue";
import { sharedAirResultKey } from "../lib/sharedAirMessages";
import {
  buildSharedAirPublish,
  fromSharedAirTrack,
  toSharedAirTrack,
} from "../lib/sharedAirTracks";

/** how often the host sends a fresh position while nothing else changes */
export const SHARED_AIR_PUBLISH_INTERVAL_MS = 3000;

type SharedAirBridge = NonNullable<
  NonNullable<Window["airElectron"]>["sharedAir"]
>;
type HostStartReply = Awaited<ReturnType<SharedAirBridge["hostStart"]>>;
type GuestJoinReply = Awaited<ReturnType<SharedAirBridge["guestJoin"]>>;
type GuestAddReply = Awaited<ReturnType<SharedAirBridge["guestAdd"]>>;
type GuestRemoveReply = Awaited<ReturnType<SharedAirBridge["guestRemove"]>>;

export interface SharedAirHostState {
  code: string;
  formattedCode: string;
  hostId: string;
  sessionId: string;
  connected: boolean;
  members: SharedAirMember[];
  /** guest-added songs in the host's queue: itemId -> who added it */
  owned: Record<string, SharedAirMemberRef>;
}

export interface SharedAirGuestState {
  code: string;
  formattedCode: string;
  hostId: string;
  sessionId: string;
  memberId: string;
  snapshot: SharedAirSnapshot | null;
}

export type SharedAirCallResult = { ok: true } | { ok: false; error: string };

export type SharedAirRequestResult =
  { ok: true; requestId: string } | { ok: false; error: string };

export interface SharedAirState {
  role: "none" | "host" | "guest";
  hostStarting: boolean;
  guestJoining: boolean;
  host: SharedAirHostState | null;
  guest: SharedAirGuestState | null;
  hostStart: (input: {
    name: string;
    avatarUrl?: string | null;
  }) => Promise<SharedAirCallResult>;
  hostEnd: () => Promise<void>;
  guestJoin: (input: {
    code: string;
    name: string;
    avatarUrl?: string | null;
  }) => Promise<SharedAirCallResult>;
  guestLeave: () => Promise<void>;
  guestAdd: (track: Track) => Promise<SharedAirRequestResult>;
  guestRemove: (itemId: string) => Promise<SharedAirRequestResult>;
}

interface PendingRequest {
  action: "add" | "remove";
  title: string;
  artists: string;
}

/** an event from the main process, with the moment it reached the app */
interface ReceivedEvent {
  event: SharedAirEvent;
  receivedAt: number;
}

/** everything that lives beside the store for the lifetime of the page */
interface BridgeRuntime {
  /** removes the listener installed by connectSharedAir, once it exists */
  unsubscribe: (() => void) | null;
  /** events the main process sent before the start/join call that began them came back */
  hostBacklog: ReceivedEvent[];
  guestBacklog: ReceivedEvent[];
  stopQueueWatch: (() => void) | null;
  publishTimer: ReturnType<typeof setInterval> | null;
  pending: Map<string, PendingRequest>;
}

const runtime: BridgeRuntime = {
  unsubscribe: null,
  hostBacklog: [],
  guestBacklog: [],
  stopQueueWatch: null,
  publishTimer: null,
  pending: new Map(),
};

function getBridge(): SharedAirBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return window.airElectron?.sharedAir;
}

function say(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

function toast(
  message: string,
  variant: "checkmark" | "error" | "info",
  description?: string,
): void {
  showToast(message, variant, description ? { description } : undefined);
}

function songLabel(request: PendingRequest | undefined): string | undefined {
  if (!request || !request.title) return undefined;
  return request.artists
    ? `${request.title} — ${request.artists}`
    : request.title;
}

function isBusy(state: SharedAirState): boolean {
  return state.role !== "none" || state.hostStarting || state.guestJoining;
}

/* ---------- host: keeping everyone up to date ---------- */

/** what a snapshot sent to the guests is made of, owned guest songs included */
function hostPayload(host: SharedAirHostState) {
  return buildSharedAirPublish(
    readHostPlayer(),
    new Set(Object.keys(host.owned)),
  );
}

function publishHostNow(): void {
  const bridge = getBridge();
  const host = useSharedAirStore.getState().host;
  if (!bridge || !host) return;
  void Promise.resolve(bridge.hostPublish(hostPayload(host))).catch(
    () => undefined,
  );
}

function stopHostPublishing(): void {
  runtime.stopQueueWatch?.();
  runtime.stopQueueWatch = null;
  if (runtime.publishTimer !== null) {
    clearInterval(runtime.publishTimer);
    runtime.publishTimer = null;
  }
}

function startHostPublishing(): void {
  stopHostPublishing();
  publishHostNow();
  runtime.stopQueueWatch = watchHostQueue(() => publishHostNow());
  runtime.publishTimer = setInterval(
    () => publishHostNow(),
    SHARED_AIR_PUBLISH_INTERVAL_MS,
  );
}

function resetHost(): void {
  stopHostPublishing();
  runtime.hostBacklog = [];
  useSharedAirStore.setState({ role: "none", host: null, hostStarting: false });
}

function resetGuest(): void {
  runtime.guestBacklog = [];
  runtime.pending.clear();
  // leaving the session stops mirroring the host and hands the guest's own queue back
  stopFollowingGuest();
  useSharedAirStore.setState({
    role: "none",
    guest: null,
    guestJoining: false,
  });
}

/* ---------- events from the main process ---------- */

/** replaces a few host fields without touching the rest of the session */
function patchHost(
  host: SharedAirHostState,
  patch: Partial<SharedAirHostState>,
): void {
  useSharedAirStore.setState({ host: { ...host, ...patch } });
}

function applyHostEvent(event: SharedAirEvent): void {
  const host = useSharedAirStore.getState().host;
  if (!host) return;
  if (event.type === "host_connection") {
    patchHost(host, { connected: event.connected });
    return;
  }
  if (event.type === "host_members") {
    patchHost(host, { members: event.members });
    return;
  }
  if (event.type === "host_add") {
    // recorded as ours before the row lands, so the first snapshot already carries it
    patchHost(host, {
      owned: { ...host.owned, [event.itemId]: event.addedBy },
    });
    addGuestTrack(fromSharedAirTrack(event.track, event.itemId), event.itemId);
    return;
  }
  if (event.type === "host_remove") {
    if (!(event.itemId in host.owned)) return;
    const owned = { ...host.owned };
    delete owned[event.itemId];
    patchHost(host, { owned });
    removeGuestTrack(event.itemId);
    return;
  }
  if (event.type === "host_stopped") {
    resetHost();
    toast(say("shared_air.host_stopped"), "error");
  }
}

type GuestResultEvent = Extract<SharedAirEvent, { type: "guest_result" }>;

/** announces how a guest add/remove request ended, naming the song when known */
function announceGuestResult(event: GuestResultEvent): void {
  const request = runtime.pending.get(event.requestId);
  runtime.pending.delete(event.requestId);
  const label = songLabel(request);
  const adding = event.action === "add";
  if (event.ok) {
    toast(
      say(adding ? "shared_air.song_added" : "shared_air.song_removed"),
      "checkmark",
      label,
    );
    return;
  }
  const why = say(sharedAirResultKey(event.reason));
  toast(
    say(adding ? "shared_air.add_failed" : "shared_air.remove_failed"),
    "error",
    label ? `${why} · ${label}` : why,
  );
}

function applyGuestEvent(event: SharedAirEvent, receivedAt: number): void {
  const guest = useSharedAirStore.getState().guest;
  if (event.type === "guest_snapshot") {
    if (!guest) return;
    if (guest.snapshot && event.snapshot.seq <= guest.snapshot.seq) return;
    useSharedAirStore.setState({
      guest: { ...guest, snapshot: event.snapshot },
    });
    // the guest's own Air plays the host's song, following their playback
    followGuestSnapshot(event.snapshot, receivedAt);
    return;
  }
  if (event.type === "guest_result") {
    if (!guest) return;
    announceGuestResult(event);
    return;
  }
  if (event.type === "guest_ended") {
    if (!guest) return;
    const reason = event.reason;
    resetGuest();
    if (reason === "host_ended") toast(say("shared_air.host_ended"), "info");
    else if (reason === "host_lost") {
      toast(say("shared_air.host_lost"), "error");
    }
  }
}

function handleBridgeEvent(event: SharedAirEvent): void {
  const state = useSharedAirStore.getState();
  const received: ReceivedEvent = { event, receivedAt: Date.now() };
  if (event.type.startsWith("host_")) {
    // the session is not in the store yet while start() is still answering
    if (state.hostStarting) {
      runtime.hostBacklog.push(received);
      return;
    }
    applyHostEvent(event);
    return;
  }
  if (state.guestJoining) {
    runtime.guestBacklog.push(received);
    return;
  }
  applyGuestEvent(event, received.receivedAt);
}

function replayHostBacklog(): void {
  const queued = runtime.hostBacklog;
  runtime.hostBacklog = [];
  for (const entry of queued) applyHostEvent(entry.event);
}

function replayGuestBacklog(): void {
  const queued = runtime.guestBacklog;
  runtime.guestBacklog = [];
  for (const entry of queued) {
    applyGuestEvent(entry.event, entry.receivedAt);
  }
}

/** starts listening to the main process; safe to call from every screen that needs it */
export function connectSharedAir(): void {
  if (runtime.unsubscribe) return;
  const bridge = getBridge();
  if (!bridge) return;
  runtime.unsubscribe = bridge.onEvent(handleBridgeEvent);
}

/* ---------- the store ---------- */

export const useSharedAirStore = create<SharedAirState>()((set, get) => ({
  role: "none",
  hostStarting: false,
  guestJoining: false,
  host: null,
  guest: null,

  hostStart: async (input) => {
    const bridge = getBridge();
    if (!bridge) return { ok: false, error: "no_bridge" };
    if (isBusy(get())) return { ok: false, error: "busy" };
    runtime.hostBacklog = [];
    set({ hostStarting: true });
    let reply: HostStartReply;
    try {
      reply = await bridge.hostStart({
        name: input.name,
        avatarUrl: input.avatarUrl ?? null,
      });
    } catch {
      reply = { ok: false, error: "connect_failed" };
    }
    if (!reply.ok) {
      runtime.hostBacklog = [];
      set({ hostStarting: false });
      return { ok: false, error: reply.error };
    }
    set({
      role: "host",
      hostStarting: false,
      host: {
        code: reply.code,
        formattedCode: reply.formattedCode,
        hostId: reply.hostId,
        sessionId: reply.sessionId,
        connected: false,
        members: [],
        owned: {},
      },
    });
    replayHostBacklog();
    startHostPublishing();
    return { ok: true };
  },

  hostEnd: async () => {
    const bridge = getBridge();
    const host = get().host;
    if (!bridge || !host) {
      resetHost();
      return;
    }
    // the last snapshot rides along with the goodbye so guests see where things stood
    try {
      await bridge.hostEnd(hostPayload(host));
    } catch {
      // the session is over either way
    }
    if (get().role === "host") resetHost();
  },

  guestJoin: async (input) => {
    const bridge = getBridge();
    if (!bridge) return { ok: false, error: "no_bridge" };
    if (isBusy(get())) return { ok: false, error: "busy" };
    runtime.guestBacklog = [];
    runtime.pending.clear();
    set({ guestJoining: true });
    let reply: GuestJoinReply;
    try {
      reply = await bridge.guestJoin({
        code: input.code,
        name: input.name,
        avatarUrl: input.avatarUrl ?? null,
      });
    } catch {
      reply = { ok: false, error: "connect_failed" };
    }
    if (!reply.ok) {
      runtime.guestBacklog = [];
      set({ guestJoining: false });
      return { ok: false, error: reply.error };
    }
    set({
      role: "guest",
      guestJoining: false,
      guest: {
        code: reply.code,
        formattedCode: reply.formattedCode,
        hostId: reply.hostId,
        sessionId: reply.sessionId,
        memberId: reply.memberId,
        snapshot: null,
      },
    });
    replayGuestBacklog();
    return { ok: true };
  },

  guestLeave: async () => {
    const state = get();
    if (state.role !== "guest" && !state.guestJoining) return;
    const bridge = getBridge();
    try {
      await bridge?.guestLeave();
    } catch {
      // nothing left to keep
    }
    const after = get();
    if (after.guest || after.role === "guest" || after.guestJoining) {
      resetGuest();
    }
  },

  guestAdd: async (track) => {
    const bridge = getBridge();
    if (!bridge || !get().guest) return { ok: false, error: "not_joined" };
    const payload = toSharedAirTrack(track);
    if (!payload) return { ok: false, error: "bad_track" };
    let reply: GuestAddReply;
    try {
      reply = await bridge.guestAdd(payload);
    } catch {
      reply = { ok: false, error: "bad_request" };
    }
    if (!reply.ok) return { ok: false, error: reply.error };
    runtime.pending.set(reply.requestId, {
      action: "add",
      title: payload.title,
      artists: payload.artists.map((artist) => artist.name).join(", "),
    });
    return { ok: true, requestId: reply.requestId };
  },

  guestRemove: async (itemId) => {
    const bridge = getBridge();
    const guest = get().guest;
    if (!bridge || !guest) return { ok: false, error: "not_joined" };
    let reply: GuestRemoveReply;
    try {
      reply = await bridge.guestRemove(itemId);
    } catch {
      reply = { ok: false, error: "bad_request" };
    }
    if (!reply.ok) return { ok: false, error: reply.error };
    const item = guest.snapshot?.upNext.find(
      (entry) => entry.itemId === itemId,
    );
    runtime.pending.set(reply.requestId, {
      action: "remove",
      title: item?.track.title ?? "",
      artists: item
        ? item.track.artists.map((artist) => artist.name).join(", ")
        : "",
    });
    return { ok: true, requestId: reply.requestId };
  },
}));
