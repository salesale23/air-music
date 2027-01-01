/**
 * Square cover frame on the muted placeholder tint, used by cover cards and
 * their loading skeletons (artist, release, home).
 */
export const COVER_SQUARE_CLASS =
  "relative aspect-square w-full overflow-hidden rounded-control bg-border-alpha-14";

/**
 * Full-bleed cover image stretched edge to edge inside a square frame
 * (the likes cover on the saved / liked playlist hero).
 */
export const COVER_BACKDROP_IMAGE_CLASS =
  "absolute inset-0 h-full w-full object-cover select-none";

/** Cover image inside a clickable card: brightens slightly on card hover. */
export const COVER_IMAGE_HOVER_CLASS =
  "object-cover transition-all duration-300 group-hover:brightness-[1.15]";
