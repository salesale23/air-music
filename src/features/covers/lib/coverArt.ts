import { useCallback, useSyncExternalStore } from "react";

type CoverStatus = "loading" | "loaded" | "error";

interface CoverEntry {
  status: CoverStatus;
  effectiveUrl?: string;
  opaque?: boolean;
  promise: Promise<void>;
}

export const COVER_REGISTRY_LIMIT = 300;
export const DECODED_COVER_LIMIT = 8;

const registry = new Map<string, CoverEntry>();
const aliasToKey = new Map<string, string>();
const decodedElements = new Map<string, HTMLImageElement>();
const pendingDecodes = new Map<string, Promise<void>>();
const subscribers = new Map<string, Set<() => void>>();

function resolveKey(url: string): string {
  if (registry.has(url)) return url;
  return aliasToKey.get(url) ?? url;
}

function touchEntry(key: string, entry: CoverEntry): void {
  registry.delete(key);
  registry.set(key, entry);
}

function hasSubscriber(key: string, entry: CoverEntry): boolean {
  if (subscribers.has(key)) return true;
  const alias = entry.effectiveUrl;
  return Boolean(alias && subscribers.has(alias));
}

function dropEntry(key: string, entry: CoverEntry): void {
  registry.delete(key);
  decodedElements.delete(key);
  const alias = entry.effectiveUrl;
  if (alias && aliasToKey.get(alias) === key) aliasToKey.delete(alias);
}

function enforceRegistryLimit(): void {
  if (registry.size <= COVER_REGISTRY_LIMIT) return;
  for (const [key, entry] of registry) {
    if (registry.size <= COVER_REGISTRY_LIMIT) break;
    if (entry.status === "loading" || hasSubscriber(key, entry)) continue;
    dropEntry(key, entry);
  }
}

function insertEntry(key: string, entry: CoverEntry): void {
  touchEntry(key, entry);
  enforceRegistryLimit();
}

function assignEffectiveUrl(
  key: string,
  entry: CoverEntry,
  effectiveUrl: string,
): void {
  const previous = entry.effectiveUrl;
  if (previous === effectiveUrl) return;
  if (previous && aliasToKey.get(previous) === key) {
    aliasToKey.delete(previous);
  }
  entry.effectiveUrl = effectiveUrl;
  if (effectiveUrl !== key) aliasToKey.set(effectiveUrl, key);
}

function cacheDecoded(key: string, img: HTMLImageElement): void {
  decodedElements.delete(key);
  decodedElements.set(key, img);
  while (decodedElements.size > DECODED_COVER_LIMIT) {
    const oldest = decodedElements.keys().next().value as string;
    decodedElements.delete(oldest);
  }
}

function emitFor(key: string): void {
  const alias = registry.get(key)?.effectiveUrl;
  const targets = alias && alias !== key ? [key, alias] : [key];
  for (const target of targets) {
    const listeners = subscribers.get(target);
    if (!listeners) continue;
    for (const listener of listeners) listener();
  }
}

function watch(url: string, onChange: () => void): () => void {
  const existing = subscribers.get(url);
  const listeners = existing ?? new Set<() => void>();
  if (!existing) subscribers.set(url, listeners);
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) subscribers.delete(url);
  };
}

function makeImage(withCors = true): HTMLImageElement {
  const img = new window.Image();
  if (withCors) img.crossOrigin = "anonymous";
  img.decoding = "async";
  return img;
}

export function isCoverReady(url: string | undefined): boolean {
  return Boolean(url) && registry.get(resolveKey(url!))?.status === "loaded";
}

export function clearCoverRegistry(): void {
  registry.clear();
  aliasToKey.clear();
  decodedElements.clear();
  pendingDecodes.clear();
  for (const listeners of subscribers.values()) {
    for (const listener of listeners) listener();
  }
}

export function getCoverElement(
  url: string | undefined,
): HTMLImageElement | undefined {
  if (!url) return undefined;
  const key = resolveKey(url);
  const entry = registry.get(key);
  if (entry?.status !== "loaded" || entry.opaque) return undefined;
  return decodedElements.get(key);
}

export function getCoverCrossOrigin(
  url: string | undefined,
): "anonymous" | undefined {
  if (!url) return "anonymous";
  return registry.get(resolveKey(url))?.opaque ? undefined : "anonymous";
}

function isCoverSettled(url: string | undefined): boolean {
  if (!url) return true;
  const status = registry.get(resolveKey(url))?.status;
  return status === "loaded" || status === "error";
}

export function markCoverReady(
  url: string | undefined,
  effectiveUrl?: string,
  opaque = false,
): void {
  if (!url) return;
  const key = resolveKey(url);
  const resolved = effectiveUrl ?? url;
  const existing = registry.get(key);

  if (!existing) {
    const created: CoverEntry = {
      status: "loaded",
      opaque,
      promise: Promise.resolve(),
    };
    assignEffectiveUrl(key, created, resolved);
    insertEntry(key, created);
    emitFor(key);
    return;
  }

  if (existing.status === "loaded" && !existing.opaque && opaque) return;
  const aliasChanged = existing.effectiveUrl !== resolved;
  const opacityChanged = Boolean(existing.opaque) !== opaque;
  const changed =
    existing.status !== "loaded" || aliasChanged || opacityChanged;
  if (aliasChanged || opacityChanged) decodedElements.delete(key);
  assignEffectiveUrl(key, existing, resolved);
  existing.status = "loaded";
  existing.opaque = opaque;
  touchEntry(key, existing);
  if (changed) emitFor(key);
}

function decodeCoverElement(key: string, entry: CoverEntry): Promise<void> {
  const cached = decodedElements.get(key);
  if (cached) {
    cacheDecoded(key, cached);
    return Promise.resolve();
  }
  const inflight = pendingDecodes.get(key);
  if (inflight) return inflight;

  const src = entry.effectiveUrl ?? key;
  const img = makeImage(!entry.opaque);
  const decodePromise = new Promise<void>((resolve) => {
    const settle = (ok: boolean) => {
      if (pendingDecodes.get(key) === decodePromise) pendingDecodes.delete(key);
      const current = registry.get(key);
      const stillWanted =
        ok &&
        current?.status === "loaded" &&
        (current.effectiveUrl ?? key) === src;
      if (stillWanted) {
        cacheDecoded(key, img);
        emitFor(key);
      }
      resolve();
    };
    img.onload = () => settle(true);
    img.onerror = () => settle(false);
  });
  pendingDecodes.set(key, decodePromise);
  img.src = src;
  return decodePromise;
}

export function preloadCoverArt(url: string | undefined): Promise<void> {
  if (!url || typeof window === "undefined") return Promise.resolve();

  const key = resolveKey(url);
  const existing = registry.get(key);
  if (existing) {
    if (existing.status === "loaded") {
      touchEntry(key, existing);
      return decodeCoverElement(key, existing);
    }
    if (existing.status === "loading") return existing.promise;
    dropEntry(key, existing);
  }

  const img = makeImage();
  let entry: CoverEntry;

  const loadPromise = new Promise<void>((resolve) => {
    const finalize = (
      status: CoverStatus,
      loadedImg?: HTMLImageElement,
      opaque = false,
    ) => {
      const stillCurrent = registry.get(key) === entry;
      const lateFailure = status === "error" && entry.status === "loaded";
      if (stillCurrent && !lateFailure) {
        entry.status = status;
        entry.opaque = opaque;
        if (loadedImg) {
          assignEffectiveUrl(key, entry, loadedImg.src);
          cacheDecoded(key, loadedImg);
        }
        enforceRegistryLimit();
      }
      emitFor(key);
      resolve();
    };
    const retryWithoutCors = () => {
      const plainImg = makeImage(false);
      plainImg.onload = () => finalize("loaded", plainImg, true);
      plainImg.onerror = () => finalize("error");
      plainImg.src = key;
    };
    img.onload = () => finalize("loaded", img);
    img.onerror = retryWithoutCors;
  });

  entry = { status: "loading", promise: loadPromise };
  insertEntry(key, entry);
  img.src = key;
  return loadPromise;
}

function useCoverValue<T>(
  url: string | undefined,
  preload: boolean,
  read: () => T,
  fallback: T,
): T {
  return useSyncExternalStore(
    useCoverSubscription(url, preload),
    read,
    () => fallback,
  );
}

function useCoverSubscription(url: string | undefined, preload: boolean) {
  return useCallback(
    (onChange: () => void) => {
      if (!url) return () => undefined;
      if (preload) void preloadCoverArt(url);
      return watch(url, onChange);
    },
    [url, preload],
  );
}

export function useCoverReady(url: string | undefined): boolean {
  return useCoverValue(url, true, () => isCoverSettled(url), false);
}

function effectiveCoverSrc(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return registry.get(resolveKey(url))?.effectiveUrl ?? url;
}

export function useCoverSrc(url: string | undefined): string | undefined {
  return useCoverValue(url, true, () => effectiveCoverSrc(url), url);
}

export function useRenderedCoverSrc(
  url: string | undefined,
): string | undefined {
  return useCoverValue(url, false, () => effectiveCoverSrc(url), url);
}

export function useCoverCrossOrigin(
  url: string | undefined,
): "anonymous" | undefined {
  return useCoverValue(url, false, () => getCoverCrossOrigin(url), "anonymous");
}

export function loadCoverElement(
  url: string | undefined,
): Promise<HTMLImageElement | undefined> {
  return preloadCoverArt(url).then(() => getCoverElement(url));
}

export function useCoverElement(
  url: string | undefined,
): HTMLImageElement | undefined {
  return useCoverValue(url, true, () => getCoverElement(url), undefined);
}
