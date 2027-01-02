import { useEffect, useState } from "react";
import { usePlayerStore } from "../store/playerStore";

/**
 * Fullscreen-only cover upgrade: when the fullscreen player is open, the current cover and
 * every following song try to switch to the highest quality image the source offers.
 * The current cover is shown until the higher quality file has loaded and its real pixel
 * size was checked to be larger. Other covers in the app are untouched.
 */

interface ImageDims {
  width: number;
  height: number;
}

const PROBE_TIMEOUT_MS = 8000;
const RESOLVED_CACHE_LIMIT = 400;
/** cover url -> higher quality url, or null when the current cover is already the best */
const resolvedCache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function remember(coverUrl: string, result: string | null): void {
  resolvedCache.delete(coverUrl);
  resolvedCache.set(coverUrl, result);
  while (resolvedCache.size > RESOLVED_CACHE_LIMIT) {
    const oldest = resolvedCache.keys().next().value as string;
    resolvedCache.delete(oldest);
  }
}

/** Candidate higher-quality URLs, best first, based on the source's URL pattern. */
export function highQualityCoverCandidates(coverUrl: string): string[] {
  if (!coverUrl || !/^https?:\/\//i.test(coverUrl)) return [];
  const out: string[] = [];
  const add = (candidate: string) => {
    if (candidate && candidate !== coverUrl && !out.includes(candidate)) out.push(candidate);
  };

  // YouTube video thumbnails: /vi/<id>/hqdefault.jpg -> maxresdefault, maxres1-3, hq720, sddefault
  const youtube = /^(https?:\/\/i\d?\.ytimg\.com\/vi(?:_webp)?\/[^/?#]+)\/[^/?#]+/i.exec(coverUrl);
  if (youtube) {
    const base = youtube[1];
    for (const name of ["maxresdefault", "maxres1", "maxres2", "maxres3", "hq720", "sddefault"]) {
      add(`${base}/${name}.jpg`);
    }
    return out;
  }

  // Google-hosted artwork (albums, avatars, YouTube Music covers) with =w...-h... size parameters
  if (/(?:googleusercontent\.com|ggpht\.com)/i.test(coverUrl)) {
    const base = coverUrl.replace(/=[^/?#]*$/, "");
    add(`${base}=s0`);
    add(`${base}=w2000-h2000-l90-rj`);
    return out;
  }

  // SoundCloud artwork: ...-t500x500.jpg -> -original, -t1200x1200
  if (/sndcdn\.com/i.test(coverUrl)) {
    const base = coverUrl.replace(/-(?:t\d+x\d+|large|crop|small|big|original)(\.(?:jpg|jpeg|png|webp))/i, "$1");
    add(`${base.replace(/(\.(?:jpg|jpeg|png|webp))(?=.*$)/i, "-original$1")}`);
    add(`${base.replace(/(\.(?:jpg|jpeg|png|webp))(?=.*$)/i, "-t1200x1200$1")}`);
    return out;
  }

  return out;
}

function loadImageDims(url: string): Promise<ImageDims | null> {
  if (typeof window === "undefined" || typeof window.Image === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new window.Image();
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (dims: ImageDims | null) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(dims);
    };
    timer = setTimeout(() => finish(null), PROBE_TIMEOUT_MS);
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      if (!dims.width || !dims.height) {
        finish(null);
        return;
      }
      // Wait for the image to be fully decoded so swapping it in never flashes.
      const settle = () => finish(dims);
      if (typeof img.decode === "function") {
        img.decode().then(settle, settle);
      } else {
        settle();
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

async function resolveUncached(coverUrl: string): Promise<string | null> {
  const candidates = highQualityCoverCandidates(coverUrl);
  if (candidates.length === 0) return null;
  const current = await loadImageDims(coverUrl);
  for (const candidate of candidates) {
    const dims = await loadImageDims(candidate);
    if (!dims) continue;
    const better = current
      ? dims.width > current.width && dims.height > current.height
      : dims.width >= 640 || dims.height >= 640;
    if (better) return candidate;
  }
  return null;
}

/** Resolves (and caches) the best verified cover URL for one cover; null means keep the current. */
export function resolveHighQualityCover(coverUrl: string): Promise<string | null> {
  if (!coverUrl) return Promise.resolve(null);
  const cached = resolvedCache.get(coverUrl);
  if (cached !== undefined) return Promise.resolve(cached);
  const running = inflight.get(coverUrl);
  if (running) return running;
  const job = resolveUncached(coverUrl)
    .then((result) => {
      remember(coverUrl, result);
      return result;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(coverUrl);
    });
  inflight.set(coverUrl, job);
  return job;
}

function cachedResolution(coverUrl: string): string | null | undefined {
  return resolvedCache.get(coverUrl);
}

/**
 * Called by the fullscreen cover art. Returns the higher quality URL only after it was
 * verified to be larger; otherwise null (the caller keeps showing the normal cover).
 * While mounted it also warms the higher quality cover of the next queued song.
 */
export function useFullscreenHighQualityCover(): string | null {
  const track = usePlayerStore((state) => state.currentTrack);
  const coverUrl = track?.coverUrl ?? "";
  const [state, setState] = useState<{ forUrl: string; url: string | null }>(() => ({
    forUrl: coverUrl,
    url: cachedResolution(coverUrl) ?? null,
  }));

  useEffect(() => {
    let cancelled = false;
    if (!coverUrl) {
      setState({ forUrl: coverUrl, url: null });
      return;
    }
    const cached = cachedResolution(coverUrl);
    if (cached !== undefined) {
      setState({ forUrl: coverUrl, url: cached });
    } else {
      // Keep the current cover visible until a larger one has loaded.
      setState({ forUrl: coverUrl, url: null });
      void resolveHighQualityCover(coverUrl).then((url) => {
        if (!cancelled) setState({ forUrl: coverUrl, url });
      });
    }

    // Every next song: warm its higher quality cover so it is ready when the song starts.
    const snapshot = usePlayerStore.getState();
    const nextIndex = snapshot.currentIndex + 1;
    const upNext =
      snapshot.queue[nextIndex] ??
      (snapshot.repeat === "all" ? snapshot.queue[0] : undefined);
    if (upNext?.coverUrl && upNext.coverUrl !== coverUrl) {
      void resolveHighQualityCover(upNext.coverUrl);
    }
    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  return state.forUrl === coverUrl && state.url && state.url !== coverUrl
    ? state.url
    : null;
}
