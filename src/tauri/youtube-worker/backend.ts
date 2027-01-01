/**
 * Transport from the hidden youtube.com worker window to the Rust backend.
 *
 * This is the same JSON protocol the main window's bridge uses ("airipc"), with
 * the only difference that the page origin is https://www.youtube.com. Windows
 * serves the custom scheme at http://airipc.localhost (loopback, so the HTTPS
 * page may call it); everywhere else it is addressed as airipc://localhost and
 * the payload travels base64url-encoded in the query string.
 */

const IS_WINDOWS = /Windows/i.test(navigator.userAgent);
const IPC_BASE = IS_WINDOWS ? "http://airipc.localhost" : "airipc://localhost";
export const WORKER_LABEL = "youtube-worker";

/** The generation number Rust wrote into the page before this script ran. */
export const WORKER_GENERATION = Number(
  (globalThis as { __AIR_WORKER_GEN__?: number }).__AIR_WORKER_GEN__ ?? 0,
);

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface TauriInternals {
  invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Calls an "air_invoke" route. Tauri's own IPC is used when the runtime injected it,
 * because WebView2 blocks the airipc scheme from this remote origin (the youtube.com
 * page is not the app's own page and its requests never reach the custom scheme).
 * The fetch path is kept only as a fallback for webviews that expose no Tauri IPC.
 */
export async function callBackend<T>(route: string, ...args: unknown[]): Promise<T> {
  const internals = (globalThis as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === "function") {
    try {
      return (await internals.invoke("air_invoke", { route, args })) as T;
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  }
  const payload = JSON.stringify({ route, args, window: WORKER_LABEL });
  const response = IS_WINDOWS
    ? await fetch(IPC_BASE + "/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      })
    : await fetch(IPC_BASE + "/call?p=" + toBase64Url(payload), { method: "POST" });
  if (!response.ok) throw new Error("airipc HTTP " + response.status);
  const reply = (await response.json()) as { ok?: boolean; value?: T; error?: string };
  if (!reply.ok) throw new Error(reply.error || "route failed: " + route);
  return reply.value as T;
}

/** A reply to a worker request; generation lets Rust ignore replies from an old window. */
export async function sendWorkerReply(reply: Record<string, unknown>): Promise<void> {
  await callBackend("potoken:result", { gen: WORKER_GENERATION, ...reply });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
