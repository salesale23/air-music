import { mintWebPoToken } from "./web-minter.js";
import { getTvSession } from "./tv-session.js";
import { solveN } from "./n-solver.js";
import { evalPlayerScript } from "./player-eval.js";
import { callBackend, sendWorkerReply, sleep, WORKER_GENERATION } from "./backend.js";

/**
 * Entry point of the hidden worker window (runs on https://www.youtube.com).
 *
 * Requests are pushed into the page by Rust (window.__AIR_WORKER_DELIVER__) as
 * {id, method, payload}; the answer goes back as the "potoken:result" route under
 * the same id. This file is bundled into one IIFE by the npm script build:worker
 * and injected into the worker page by the Rust side.
 */

interface WorkerRequest {
  id: number;
  method: string;
  payload: Record<string, unknown>;
}

const textOf = (value: unknown): string => String(value ?? "");

function handle(method: string, payload: Record<string, unknown>): Promise<unknown> {
  switch (method) {
    case "mint":
      return mintWebPoToken(textOf(payload.identifier));
    case "tv-session":
      return getTvSession();
    case "solve-n": {
      const values = Array.isArray(payload.values) ? payload.values.map(textOf) : [];
      return solveN(textOf(payload.playerId), values);
    }
    case "player-eval": {
      const env = (payload.env ?? {}) as Record<string, unknown>;
      return Promise.resolve().then(() =>
        evalPlayerScript(textOf(payload.script), {
          n: textOf(env.n),
          sp: textOf(env.sp),
          sig: textOf(env.sig),
        }),
      );
    }
    default:
      return Promise.reject(new Error("unknown worker method"));
  }
}

const seen = new Set<number>();
const seenOrder: number[] = [];
const running = new Set<Promise<void>>();

function startRequest(request: WorkerRequest): void {
  if (!request || typeof request.id !== "number" || !Number.isFinite(request.id)) return;
  if (seen.has(request.id)) return;
  seen.add(request.id);
  seenOrder.push(request.id);
  while (seenOrder.length > 512) {
    const oldest = seenOrder.shift();
    if (oldest !== undefined) seen.delete(oldest);
  }
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const task = Promise.resolve()
    .then(() => handle(request.method, payload))
    .then(
      (value) => sendWorkerReply({ id: request.id, value }),
      (error) => {
        const message = error instanceof Error ? error.message : String(error);
        // An empty error must never look like a successful reply.
        return sendWorkerReply({ id: request.id, error: message || "YouTube worker failed" });
      },
    )
    .catch(() => {})
    .finally(() => {
      running.delete(task);
    });
  running.add(task);
}

// Rust pushes requests here through WebviewWindow::eval. It is installed before "ready"
// is sent, and Rust sends nothing before ready.
(globalThis as { __AIR_WORKER_DELIVER__?: (request: WorkerRequest) => void }).__AIR_WORKER_DELIVER__ =
  startRequest;

/**
 * The TV session fetches YouTube pages with an "x-air-user-agent" header asking for the
 * Cobalt (TV) user agent. A page cannot set User-Agent itself, so those requests are sent
 * through the backend, which swaps the header into the real User-Agent like the old
 * Electron main process did. Every other fetch is left untouched.
 */
function installTvFetch(): void {
  const original = globalThis.fetch.bind(globalThis);
  const patched = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let agent = "";
    const headers: [string, string][] = [];
    new Headers(init?.headers).forEach((value, key) => {
      if (key.toLowerCase() === "x-air-user-agent") agent = value;
      else headers.push([key, value]);
    });
    if (!agent) return original(input, init);
    headers.push(["x-air-user-agent", agent]);
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const reply = await callBackend<{ status: number; body: string }>("potoken:http", {
      url: new URL(raw, location.href).toString(),
      method: init?.method ?? "GET",
      headers,
      body: typeof init?.body === "string" ? init.body : null,
    });
    return new Response(reply.body, { status: reply.status });
  };
  globalThis.fetch = patched as typeof fetch;
}

/** Sends a diagnostic line to the backend, which logs it to stderr when debugging. */
function logWorker(message: string): void {
  void callBackend("potoken:log", message).catch(() => {});
}

async function announceReady(): Promise<void> {
  let lastError = "";
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await callBackend("potoken:ready", { gen: WORKER_GENERATION });
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await sleep(250);
    }
  }
  logWorker("worker did not become ready: " + lastError);
}

async function boot(): Promise<void> {
  installTvFetch();
  const signal = () => {
    void announceReady();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", signal, { once: true });
  } else {
    signal();
  }
}

void boot();
