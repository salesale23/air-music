export type AppleMusicEntityType = "playlist" | "album";

export interface AppleMusicTarget {
  storefront: string;
  type: AppleMusicEntityType;
  id: string;
}

const DEFAULT_STOREFRONT = "us";
const ROUTE = /^\/(?:([a-z]{2})\/)?(album|playlist)(?:\/(.*))?$/i;
const LEGACY_ALBUM_ID = /^id(?=\d+$)/;

function invalidUrl(): Error {
  return new Error("Apple Music playlist URL is invalid.");
}

/**
 * Reads the storefront, entity kind and catalog id out of a music.apple.com or
 * legacy itunes.apple.com link. A missing or two-letter first folder is the
 * storefront, and the last folder after the kind is the id.
 */
export function parseAppleMusicUrl(rawUrl: string): AppleMusicTarget {
  let pathname: string;
  try {
    pathname = new URL(rawUrl.trim()).pathname;
  } catch {
    throw invalidUrl();
  }

  const route = ROUTE.exec(pathname);
  if (!route) throw invalidUrl();

  const [, country, rawKind, rest] = route;
  const trailing = (rest ?? "").split("/").filter(Boolean);
  const rawId = trailing.length > 0 ? trailing[trailing.length - 1] : rawKind;
  const type = rawKind.toLowerCase() as AppleMusicEntityType;
  return {
    storefront: country ? country.toLowerCase() : DEFAULT_STOREFRONT,
    type,
    id: type === "album" ? rawId.replace(LEGACY_ALBUM_ID, "") : rawId,
  };
}
