import type { ComponentType } from "react";
import {
  GridFill,
  Music2Fill,
  User2Fill,
  AlbumFill,
  PlaylistFill,
} from "@mingcute/react";
import {
  formatArtists,
  mediaUrl,
  toClientTrack,
  toMaxQualityAvatarUrl,
} from "@/shared/api";

export type SearchFilterKey =
  "all" | "tracks" | "artists" | "albums" | "playlists";

export const SEARCH_FILTER_KEYS: readonly SearchFilterKey[] = [
  "all",
  "tracks",
  "artists",
  "albums",
  "playlists",
];

// morph: grows out of the sidebar button; slide: the setting is off;
// fade: the system asks for reduced motion
export type SearchMotionMode = "morph" | "slide" | "fade";

export function searchFilterIcon(
  key: SearchFilterKey,
): ComponentType<{ size?: number }> {
  switch (key) {
    case "tracks":
      return Music2Fill;
    case "artists":
      return User2Fill;
    case "albums":
      return AlbumFill;
    case "playlists":
      return PlaylistFill;
    default:
      return GridFill;
  }
}

interface ArtistLike {
  id?: string;
  name?: string;
}

/** artist lists may arrive as names or as objects; make them uniform */
export function normalizeArtistList(artists: unknown) {
  if (!Array.isArray(artists)) return undefined;
  return artists.map((entry) => {
    if (typeof entry === "string") return { id: "", name: entry };
    const value = entry as ArtistLike | null | undefined;
    return { id: value?.id ?? "", name: value?.name ?? "" };
  });
}

function albumArtistFields(artists: unknown) {
  const list = Array.isArray(artists) ? (artists as ArtistLike[]) : [];
  return {
    artists: formatArtists(artists as never),
    artistId: list[0]?.id,
    artistList: normalizeArtistList(artists),
  };
}

function rawCover(record: {
  cover?: { url: string } | null;
  coverUrl?: string;
}) {
  return record.cover ? mediaUrl(record.cover.url) : (record.coverUrl ?? "");
}

function directCover(record: {
  cover?: { url: string } | null;
  coverUrl?: string;
}) {
  if (record.cover) return mediaUrl(record.cover.url);
  return record.coverUrl ? mediaUrl(record.coverUrl) : "";
}

export function mapAllSearchItem(item: any) {
  if (item.type === "profile") {
    return {
      ...item,
      _type: "profile",
      coverUrl: item.coverUrl ? mediaUrl(item.coverUrl) : "",
    };
  }
  const coverUrl = directCover(item);
  if (item.type === "track") {
    const clientTrack = toClientTrack(item);
    return {
      ...clientTrack,
      ...item,
      _type: "track",
      coverUrl: clientTrack.coverUrl || coverUrl,
      artists: clientTrack.artists,
      artistId: clientTrack.artistId,
      artistList: clientTrack.artistList,
    };
  }
  if (item.type === "artist") {
    return {
      ...item,
      _type: "artist",
      title: item.name,
      coverUrl: toMaxQualityAvatarUrl(coverUrl),
      artists: "",
    };
  }
  if (item.type === "album") {
    return {
      ...item,
      _type: "album",
      coverUrl,
      ...albumArtistFields(item.artists),
    };
  }
  return {
    ...item,
    _type: item.type,
    coverUrl,
    artists: item.author ?? item.owner ?? formatArtists(item.artists as never),
    artistId: item.artists?.[0]?.id,
    artistList: normalizeArtistList(item.artists),
  };
}

export function mapTrackSearchResult(track: any) {
  const clientTrack = toClientTrack(track);
  return {
    ...clientTrack,
    ...track,
    _type: "track",
    coverUrl:
      clientTrack.coverUrl ||
      (track.cover ? mediaUrl(track.cover.url) : (track.coverUrl ?? "")),
    artists: clientTrack.artists,
    artistId: clientTrack.artistId,
    artistList: clientTrack.artistList,
  };
}

export function mapArtistSearchResult(artist: any) {
  return {
    ...artist,
    _type: "artist",
    title: artist.name,
    coverUrl: toMaxQualityAvatarUrl(rawCover(artist)),
  };
}

export function mapAlbumSearchResult(album: any) {
  return {
    ...album,
    _type: "album",
    coverUrl: rawCover(album),
    ...albumArtistFields(album.artists),
  };
}

export function mapPlaylistSearchResult(playlist: any) {
  return {
    ...playlist,
    _type: "playlist",
    coverUrl: directCover(playlist),
  };
}

export function mapProfileSearchResult(profile: any) {
  return {
    ...profile,
    _type: "profile",
    title:
      profile.displayName || (profile.username ? `@${profile.username}` : ""),
    coverUrl: profile.avatarUrl ? mediaUrl(profile.avatarUrl) : "",
  };
}

const POINTER_PASSTHROUGH_SELECTORS = [
  "[data-dialog-container]",
  "[data-dialog-backdrop]",
  "[data-dropdown-menu]",
  // a toast action (e.g. Undo after removing a queue track) must not close the open drawer
  "[data-toast]",
];

export function isPointerPassThroughTarget(target: Node): boolean {
  if (!(target instanceof Element)) return false;
  return POINTER_PASSTHROUGH_SELECTORS.some(
    (selector) => target.closest(selector) !== null,
  );
}

const BACK_NAVIGABLE_ROUTES = new Set([
  "/artist",
  "/library/playlist",
  "/library/local",
  "/library/cached",
  "/library/saved",
  "/collection",
]);

export function isBackNavigablePath(pathname: string): boolean {
  return BACK_NAVIGABLE_ROUTES.has(pathname);
}

export function resolveIsDarkTheme(resolvedTheme: string | undefined): boolean {
  if (resolvedTheme) return resolvedTheme === "dark";
  if (typeof document === "undefined") return false;
  const themeAttr = document.documentElement.getAttribute("data-theme");
  if (themeAttr === "dark") return true;
  if (themeAttr) return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
}

export interface SearchMorphRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where the sidebar search button sits relative to the search bar's own box,
 * so the bar background can grow out of it and shrink back into it.
 */
export function measureSearchMorph(
  frame: HTMLElement | null | undefined,
  sidebar: HTMLElement | null | undefined,
  popupLeft: number,
  popupTop: number,
  edgeGap: number,
): SearchMorphRect | null {
  const frameBox = frame?.getBoundingClientRect();
  const trigger = sidebar
    ?.querySelector("[data-search-trigger]")
    ?.getBoundingClientRect();
  if (!frameBox || !trigger) return null;
  // mirrors the bar's w-[min(660px,calc(100vw-72px))], centred in the wrapper,
  // and the wrapper's pt-[54px]
  const wrapperWidth = frameBox.width - popupLeft - edgeGap;
  const barWidth = Math.min(660, window.innerWidth - 72);
  const barLeft = popupLeft + (wrapperWidth - barWidth) / 2;
  const barTop = popupTop + 54;
  return {
    left: trigger.left - frameBox.left - barLeft,
    top: trigger.top - frameBox.top - barTop,
    width: trigger.width,
    height: trigger.height,
  };
}
