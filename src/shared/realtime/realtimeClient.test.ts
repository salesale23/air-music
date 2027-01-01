import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeClient, RealtimeError } from "./realtimeClient";

const WS_URL = "wss://api.test/v1/realtime/ws";
const HELLO = {
  userId: "u1",
  connectionId: "c1",
  serverTime: 1,
  tokenExpiresAt: 2,
};

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  frames: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  send(data: string) {
    this.frames.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code = 1000) {
    this.readyState = 3;
    this.onclose?.({ code });
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  /** answers the request the client sent last */
  answer(result: unknown) {
    const tail = this.frames[this.frames.length - 1];
    this.receive({ re: tail?.id, ok: true, result });
  }

  get latest() {
    return this.frames[this.frames.length - 1];
  }
}

function build(tokens: (string | null)[] = ["token-1"]) {
  let call = 0;
  const token = vi.fn(
    async () => tokens[Math.min(call++, tokens.length - 1)] ?? null,
  );
  const client = new RealtimeClient({
    url: () => WS_URL,
    token,
    device: { platform: "windows", clientVersion: "1.2.3" },
    createSocket: (url) => new FakeSocket(url) as unknown as WebSocket,
    random: () => 0,
  });
  return { client, token };
}

const newest = () => FakeSocket.all[FakeSocket.all.length - 1]!;
const socketCount = () => FakeSocket.all.length;

async function settle(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
}

async function signedIn(client: RealtimeClient) {
  client.start();
  await settle();
  newest().open();
  newest().answer(HELLO);
  await settle();
}

describe("RealtimeClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
  });
  afterEach(() => vi.useRealTimers());

  it("signs in with hello and tells who listens when it is open", async () => {
    const { client } = build();
    const opened = vi.fn();
    client.onOpen(opened);
    await signedIn(client);

    expect(newest().frames[0]).toMatchObject({
      v: 1,
      type: "hello",
      payload: {
        token: "token-1",
        platform: "windows",
        clientVersion: "1.2.3",
      },
    });
    expect(client.state).toBe("open");
    expect(opened).toHaveBeenCalledTimes(1);
    client.stop();
  });

  it("answers a request with the server's result and rejects with its error code", async () => {
    const { client } = build();
    await signedIn(client);

    const ok = client.request("np.clear", {});
    newest().answer({});
    await expect(ok).resolves.toEqual({});

    const refused = client.request("np.watch", { userId: "u2" });
    newest().receive({
      re: newest().latest?.id,
      ok: false,
      error: { code: "profile_private", message: "no" },
    });
    await expect(refused).rejects.toMatchObject({ code: "profile_private" });
    client.stop();
  });

  it("refuses requests while the socket is not open", async () => {
    const { client } = build();
    await expect(client.request("ping", {})).rejects.toBeInstanceOf(
      RealtimeError,
    );
  });

  it("delivers server events to listeners", async () => {
    const { client } = build();
    await signedIn(client);
    const seen = vi.fn();
    const off = client.on("np.revoked", seen);

    newest().receive({ event: "np.revoked", payload: { userId: "u2" } });
    off();
    newest().receive({ event: "np.revoked", payload: { userId: "u3" } });

    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith({ userId: "u2" });
    client.stop();
  });

  it("reconnects with backoff after a restart and signs in again with a fresh token", async () => {
    const { client, token } = build(["token-1", "token-2"]);
    const opened = vi.fn();
    client.onOpen(opened);
    await signedIn(client);

    newest().close(4100);
    expect(client.state).toBe("idle");
    expect(socketCount()).toBe(1);

    await settle(1_000);
    expect(socketCount()).toBe(2);
    newest().open();
    expect(newest().frames[0]).toMatchObject({ payload: { token: "token-2" } });
    newest().answer(HELLO);
    await settle();

    expect(opened).toHaveBeenCalledTimes(2);
    expect(token).toHaveBeenCalledTimes(2);
    client.stop();
  });

  it("retries at once with a new token when the old one was refused, then backs off", async () => {
    const { client } = build(["old", "new"]);
    await signedIn(client);

    newest().close(4004);
    await settle();
    expect(socketCount()).toBe(2);

    newest().close(4003);
    await settle();
    expect(socketCount()).toBe(2);
    await settle(2_000);
    expect(socketCount()).toBe(3);
    client.stop();
  });

  it("sends the new access token when the session is about to expire", async () => {
    const { client } = build(["token-1", "token-2"]);
    await signedIn(client);

    newest().receive({
      event: "session.expiring",
      payload: { tokenExpiresAt: 9 },
    });
    await settle();

    expect(newest().latest).toMatchObject({
      type: "auth.refresh",
      payload: { token: "token-2" },
    });
    client.stop();
  });

  it("stays idle without a token and connects when nudged after sign-in", async () => {
    const { client } = build([null, "token-1"]);
    client.start();
    await settle();
    expect(socketCount()).toBe(0);

    client.nudge();
    await settle();
    expect(socketCount()).toBe(1);
    client.stop();
  });

  it("does not reconnect after stop", async () => {
    const { client } = build();
    await signedIn(client);
    client.stop();
    await settle(60_000);
    expect(socketCount()).toBe(1);
    expect(client.state).toBe("idle");
  });
});
