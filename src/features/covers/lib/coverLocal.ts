const LOCAL_COVER_LIMIT = 100;
const localCovers = new Map<string, Promise<string | undefined>>();

export function clearLocalCovers(): void {
  localCovers.clear();
}

export function loadCoverLocally(url: string): Promise<string | undefined> {
  const known = localCovers.get(url);
  if (known) return known;
  const fetchCover =
    typeof window === "undefined" ? undefined : window.airElectron?.fetchCover;
  if (!fetchCover) return Promise.resolve(undefined);

  const loading = fetchCover(url)
    .catch(() => null)
    .then((data) => {
      if (!data) localCovers.delete(url);
      return data ?? undefined;
    });
  localCovers.set(url, loading);
  if (localCovers.size > LOCAL_COVER_LIMIT) {
    const oldest = localCovers.keys().next().value;
    if (oldest !== undefined) localCovers.delete(oldest);
  }
  return loading;
}
