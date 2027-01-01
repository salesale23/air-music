import {
  CLOSE_CODES,
  PROTOCOL_VERSION,
  type ClientPayload,
  type ClientRequestType,
  type ClientResult,
  type ServerError,
  type ServerEventMap,
  type ServerEventType,
} from "./protocol";

const REPLY_TIMEOUT_MS = 10_000;
const PING_EVERY_MS = 30_000;
const BACKOFF_START_MS = 1_000;
const BACKOFF_CAP_MS = 30_000;
const BACKOFF_MAX_DOUBLINGS = 6;
const BACKOFF_JITTER = 0.3;
/** close codes that mean "the session is no longer trusted": worth one instant retry */
const AUTH_CLOSE_CODES: ReadonlySet<number> = new Set([
  CLOSE_CODES.unauthorized,
  CLOSE_CODES.sessionExpired,
]);

export type RealtimeState = "idle" | "connecting" | "open";

/** A request the server answered with an error, or that got no answer. */
export class RealtimeError extends Error {
  constructor(
    readonly code: ServerError["code"] | "timeout" | "closed",
    message: string,
  ) {
    super(message);
    this.name = "RealtimeError";
  }
}

export interface RealtimeClientOptions {
  url: () => string | null;
  token: () => Promise<string | null>;
  device: { platform: string; clientVersion: string };
  createSocket?: (url: string) => WebSocket;
  random?: () => number;
}

interface PendingCall {
  settle: (value: unknown) => void;
  fail: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

type Handler<T> = (payload: T) => void;

/**
 * Owns the app's single realtime socket.
 *
 * Lifecycle: connect -> `hello` handshake -> open. While open, requests are
 * matched to replies by id and server events are fanned out to subscribers.
 * A drop schedules a reconnect with exponential backoff; auth-related close
 * codes retry immediately once (a fresh token is fetched first). A periodic
 * ping detects a socket that died without a close event. The server counts
 * an open socket as "online", so presence needs nothing beyond this.
 */
export class RealtimeClient {
  private ws: WebSocket | null = null;
  private running = false;
  private phase: RealtimeState = "idle";
  private lastId = 0;
  private failedAttempts = 0;
  private retryHandle: ReturnType<typeof setTimeout> | null = null;
  private pingHandle: ReturnType<typeof setInterval> | null = null;
  private readonly pending = new Map<string, PendingCall>();
  private readonly eventListeners = new Map<
    ServerEventType,
    Set<Handler<never>>
  >();
  private readonly phaseListeners = new Set<Handler<RealtimeState>>();
  private readonly openListeners = new Set<() => void>();
  /** How far the server clock runs ahead of (or behind) this machine's, in ms. */
  private skewMs = 0;

  constructor(private readonly options: RealtimeClientOptions) {}

  get state(): RealtimeState {
    return this.phase;
  }

  /** A server-stamped time (`serverTime`) converted onto this machine's clock. */
  localTime(serverTime: number): number {
    return serverTime - this.skewMs;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.failedAttempts = 0;
    void this.openSocket();
  }

  stop(): void {
    this.running = false;
    this.cancelReconnect();
    this.discardSocket(1000);
    this.setPhase("idle");
  }

  /** Reconnect right away when the socket is down (network back, session changed). */
  nudge(): void {
    if (!this.running || this.phase !== "idle") return;
    this.cancelReconnect();
    this.failedAttempts = 0;
    void this.openSocket();
  }

  on<T extends ServerEventType>(
    event: T,
    listener: Handler<ServerEventMap[T]>,
  ): () => void {
    let group = this.eventListeners.get(event);
    if (!group) {
      group = new Set();
      this.eventListeners.set(event, group);
    }
    const stored = listener as Handler<never>;
    group.add(stored);
    return () => {
      group.delete(stored);
    };
  }

  onState(listener: Handler<RealtimeState>): () => void {
    this.phaseListeners.add(listener);
    return () => {
      this.phaseListeners.delete(listener);
    };
  }

  /** Fires after every successful handshake, including reconnects. */
  onOpen(listener: () => void): () => void {
    this.openListeners.add(listener);
    return () => {
      this.openListeners.delete(listener);
    };
  }

  request<T extends Exclude<ClientRequestType, "hello">>(
    type: T,
    payload: ClientPayload<T>,
  ): Promise<ClientResult<T>> {
    if (this.phase !== "open") {
      return Promise.reject(new RealtimeError("closed", "socket is not open"));
    }
    return this.send(type, payload);
  }

  private send<T extends ClientRequestType>(
    type: T,
    payload: ClientPayload<T>,
  ): Promise<ClientResult<T>> {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) {
      return Promise.reject(new RealtimeError("closed", "socket is not open"));
    }
    this.lastId += 1;
    const id = `c${this.lastId}`;
    return new Promise<ClientResult<T>>((settle, fail) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        fail(new RealtimeError("timeout", type + " got no answer"));
      }, REPLY_TIMEOUT_MS);
      this.pending.set(id, {
        settle: settle as (value: unknown) => void,
        fail,
        timeout,
      });
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, id, type, payload }));
    });
  }

  private async openSocket(): Promise<void> {
    if (!this.running || this.ws) return;
    const url = this.options.url();
    const token = url ? await this.options.token() : null;
    if (!this.running || this.ws) return;
    if (!url || !token) return; // signed out; the session change nudges us back

    this.setPhase("connecting");
    let ws: WebSocket;
    try {
      const makeSocket =
        this.options.createSocket ?? ((u: string) => new WebSocket(u));
      ws = makeSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      const askedAt = Date.now();
      this.send("hello", {
        token,
        platform: this.options.device.platform,
        clientVersion: this.options.device.clientVersion,
      }).then(
        (hello) => {
          if (this.ws !== ws) return;
          if (Number.isFinite(hello?.serverTime)) {
            const answeredAt = Date.now();
            this.skewMs =
              hello.serverTime - (askedAt + (answeredAt - askedAt) / 2);
          }
          this.failedAttempts = 0;
          this.setPhase("open");
          this.startPing();
          for (const listener of this.openListeners) listener();
        },
        () => {
          if (this.ws === ws) ws.close();
        },
      );
    };
    ws.onmessage = (event) => {
      if (this.ws === ws) this.handleFrame(event.data);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.handleClose(event.code);
    };
    ws.onerror = () => {
      // the close handler owns recovery
    };
  }

  private handleFrame(raw: unknown): void {
    if (typeof raw !== "string") return;
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const replyTo = frame.re;
    if (typeof replyTo === "string") {
      const call = this.pending.get(replyTo);
      if (!call) return;
      this.pending.delete(replyTo);
      clearTimeout(call.timeout);
      if (frame.ok === true) {
        call.settle(frame.result);
      } else {
        const error = frame.error as ServerError | undefined;
        call.fail(
          new RealtimeError(error?.code ?? "internal", error?.message ?? ""),
        );
      }
      return;
    }

    const name = frame.event;
    if (typeof name !== "string") return;
    const event = name as ServerEventType;
    if (event === "session.expiring") void this.refreshToken();
    const group = this.eventListeners.get(event);
    if (!group) return;
    for (const listener of group) {
      (listener as Handler<unknown>)(frame.payload);
    }
  }

  /** Swaps in a fresh access token without dropping the connection. */
  private async refreshToken(): Promise<void> {
    const token = await this.options.token().catch(() => null);
    if (!token || this.phase !== "open") return;
    try {
      await this.send("auth.refresh", { token });
    } catch {
      // the socket will close with an auth code and reconnect cleanly
    }
  }

  private handleClose(code: number): void {
    this.stopPing();
    this.rejectPending("socket closed " + String(code));
    this.setPhase("idle");
    if (!this.running) return;
    // an auth refusal gets a single immediate retry with a fresh token
    if (AUTH_CLOSE_CODES.has(code) && this.failedAttempts === 0) {
      this.failedAttempts = 1;
      void this.openSocket();
      return;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (!this.running || this.retryHandle) return;
    const doublings = Math.min(this.failedAttempts, BACKOFF_MAX_DOUBLINGS);
    const wait = Math.min(BACKOFF_CAP_MS, BACKOFF_START_MS * 2 ** doublings);
    this.failedAttempts += 1;
    const roll = this.options.random?.() ?? Math.random();
    const delay = wait + wait * BACKOFF_JITTER * roll;
    this.setPhase("idle");
    this.retryHandle = setTimeout(() => {
      this.retryHandle = null;
      void this.openSocket();
    }, delay);
  }

  private cancelReconnect(): void {
    if (this.retryHandle) clearTimeout(this.retryHandle);
    this.retryHandle = null;
  }

  private startPing(): void {
    this.stopPing();
    this.pingHandle = setInterval(() => {
      this.request("ping", {}).catch((error: unknown) => {
        // no answer in time: the socket is a zombie, drop it so the close path runs
        if (error instanceof RealtimeError && error.code === "timeout") {
          this.ws?.close();
        }
      });
    }, PING_EVERY_MS);
  }

  private stopPing(): void {
    if (this.pingHandle) clearInterval(this.pingHandle);
    this.pingHandle = null;
  }

  private rejectPending(reason: string): void {
    for (const [id, call] of this.pending) {
      clearTimeout(call.timeout);
      call.fail(new RealtimeError("closed", reason));
      this.pending.delete(id);
    }
  }

  private discardSocket(code: number): void {
    const ws = this.ws;
    this.ws = null;
    this.stopPing();
    this.rejectPending("client stopped");
    if (!ws) return;
    ws.onclose = null;
    ws.onmessage = null;
    ws.onopen = null;
    ws.close(code);
  }

  private setPhase(next: RealtimeState): void {
    if (this.phase === next) return;
    this.phase = next;
    for (const listener of this.phaseListeners) listener(next);
  }
}
