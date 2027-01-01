import { getAuthSession } from "./auth-session";

export interface EdgeKeyAnswer {
  key: string;
  rotatesAt: string;
}

type FetchEdgeKey = () => Promise<EdgeKeyAnswer>;

const MIN_DELAY_MS = 60_000;
const MAX_DELAY_MS = 10 * 60_000;
const EARLY_MS = 2 * 60_000;
const RETRY_MS = 10 * 60_000;

let fetchKey: FetchEdgeKey | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let pendingRefresh: Promise<boolean> | null = null;
let currentKey: string | null = null;

function clampDelay(delayMs: number): number {
  return Math.min(MAX_DELAY_MS, Math.max(MIN_DELAY_MS, delayMs));
}

function handKey(key: string | null): void {
  currentKey = key;
  if (typeof window !== "undefined") window.airElectron?.setEdgeKey?.(key);
}

function clearRefreshTimer(): void {
  if (!refreshTimer) return;
  clearTimeout(refreshTimer);
  refreshTimer = null;
}

function scheduleRefresh(delayMs: number): void {
  clearRefreshTimer();
  refreshTimer = setTimeout(() => void refreshEdgeKey(), clampDelay(delayMs));
}

export function nextRefreshDelay(rotatesAt: string, now = Date.now()): number {
  const rotation = Date.parse(rotatesAt);
  if (Number.isNaN(rotation)) return RETRY_MS;
  return clampDelay(rotation - now - EARLY_MS);
}

async function runRefresh(load: FetchEdgeKey): Promise<boolean> {
  try {
    const answer = await load();
    handKey(answer.key);
    scheduleRefresh(nextRefreshDelay(answer.rotatesAt));
    return true;
  } catch {
    scheduleRefresh(RETRY_MS);
    return false;
  }
}

export function refreshEdgeKey(): Promise<boolean> {
  if (!fetchKey || !getAuthSession()) {
    clearRefreshTimer();
    handKey(null);
    return Promise.resolve(false);
  }
  if (pendingRefresh) return pendingRefresh;
  const load = fetchKey;
  const refresh = runRefresh(load).finally(() => {
    pendingRefresh = null;
  });
  pendingRefresh = refresh;
  return refresh;
}

export function heldEdgeKey(): string | null {
  return currentKey;
}

export function initEdgeKey(fetchEdgeKey: FetchEdgeKey): () => void {
  fetchKey = fetchEdgeKey;
  const onAuthChange = () => void refreshEdgeKey();
  window.addEventListener("auth:changed", onAuthChange);
  void refreshEdgeKey();
  return () => {
    window.removeEventListener("auth:changed", onAuthChange);
    clearRefreshTimer();
    fetchKey = null;
    handKey(null);
  };
}
