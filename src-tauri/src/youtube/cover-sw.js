/**
 * Cover-art service worker.
 *
 * Serves artwork hosts from Cache Storage (cache-first), deduplicates
 * concurrent downloads of the same URL, and trims the cache to a fixed
 * number of entries. Registered by CoverSwRegistrar at "/cover-sw.js".
 */

const CACHE_NAME = "air-covers-v2";
const MAX_ENTRIES = 600;
const IGNORED_PATHS = new Set(["/", "/health"]);

const ARTWORK_HOSTS = new Set([
  "yt3.googleusercontent.com",
  "lh3.googleusercontent.com",
  "i1.sndcdn.com",
  "i2.sndcdn.com",
  "i3.sndcdn.com",
  "i4.sndcdn.com",
  "img.sndcdn.com",
  "a1.sndcdn.com",
  "i.pinimg.com",
  "images.genius.com",
  "yandex-images.clstorage.net",
]);

const downloadsInFlight = new Map();

function isArtworkUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (!parsed.pathname || IGNORED_PATHS.has(parsed.pathname)) return false;
  if (ARTWORK_HOSTS.has(parsed.hostname)) return true;
  for (const host of ARTWORK_HOSTS) {
    if (parsed.hostname.endsWith("." + host)) return true;
  }
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

async function trimToLimit(cache) {
  try {
    const keys = await cache.keys();
    const excess = keys.length - MAX_ENTRIES;
    if (excess <= 0) return;
    const stale = keys.slice(0, excess);
    await Promise.all(stale.map((request) => cache.delete(request)));
  } catch {}
}

async function downloadAndStore(request, cache, cacheKey) {
  let pending = downloadsInFlight.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(request);
      if (response.ok && response.type !== "opaque") {
        await cache.put(cacheKey, response.clone());
        void trimToLimit(cache);
      }
      return response;
    })().finally(() => downloadsInFlight.delete(cacheKey));
    downloadsInFlight.set(cacheKey, pending);
  }
  return (await pending).clone();
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !isArtworkUrl(request.url)) return;

  const cacheKey = request.url;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(cacheKey, { ignoreVary: true });
      if (hit) return hit;

      try {
        return await downloadAndStore(request, cache, cacheKey);
      } catch (error) {
        const stale = await cache.match(cacheKey, { ignoreVary: true });
        if (stale) return stale;
        throw error;
      }
    })(),
  );
});