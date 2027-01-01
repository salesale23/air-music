import { formatArtists } from "@/shared/api/track";
import {
  toClientTrack,
  type ApiProfileCover,
  type ApiProfileModule,
  type ApiProfileTrack,
  type ProfileLayoutBody,
  type ProfileLayout,
  type ProfileLayoutEntry,
  type ProfileLayoutModule,
  type ProfileModuleType,
} from "@/shared/api";
import { MODULE_COLUMNS, type ModuleLayout } from "../lib/moduleLayout";
import type { ProfileModule, ProfileTrack } from "../model/types";

// the api lays the profile out the way the desktop draws it: two columns of whole-width cards and
// a hidden section of two more columns only the owner sees, each listed top to bottom

const SAVED_PLACEHOLDER_TYPES = new Set(["shelf", "saved_albums"]);
const SAVED_FAMILY_TYPES: ReadonlySet<string> = new Set([
  "saved",
  "saved_albums",
  "shelf",
]);
type PlaceholderState =
  Extract<ProfileModule, { kind: "placeholder" }> extends { state: infer S }
    ? S
    : never;

const PICKER_LIMITS = {
  pinnedPlaylists: { min: 2, max: 4 },
  savedAlbums: { min: 1, max: 4 },
};

export const MIN_PINNED_PLAYLISTS = PICKER_LIMITS.pinnedPlaylists.min;
export const MAX_PINNED_PLAYLISTS = PICKER_LIMITS.pinnedPlaylists.max;
export const MIN_SAVED_ALBUMS = PICKER_LIMITS.savedAlbums.min;
export const MAX_SAVED_ALBUMS = PICKER_LIMITS.savedAlbums.max;
export const MIN_SHELF_ALBUMS = MIN_SAVED_ALBUMS;
export const MAX_SHELF_ALBUMS = MAX_SAVED_ALBUMS;

interface SavedAlbumEntry {
  id: string;
  album: { title: string; author?: string; cover?: ApiProfileCover };
}

interface SavedAlbumsData {
  total: number;
  items: SavedAlbumEntry[];
}

function placeholderTypeOf(type: ProfileModuleType): ProfileModuleType {
  return SAVED_PLACEHOLDER_TYPES.has(type as string) ? "saved" : type;
}

function desktopTrack(track: ApiProfileTrack): ProfileTrack {
  return {
    title: track.title,
    artist: formatArtists(track.artists as never),
    coverUrl: track.cover?.url ?? "",
    playable: toClientTrack(track),
  };
}

function desktopAlbum({ id, album }: SavedAlbumEntry) {
  return {
    id,
    title: album?.title ?? "",
    artist: album?.author ?? "",
    coverUrl: album?.cover?.url ?? "",
  };
}

function savedAlbumsCard(id: string, data: SavedAlbumsData): ProfileModule {
  return {
    id,
    kind: "saved-albums",
    total: data.total,
    albums: (data.items ?? []).map(desktopAlbum),
  };
}

function placeholderCard(
  id: string,
  type: ProfileModuleType,
  state: PlaceholderState,
): ProfileModule {
  return {
    id,
    kind: "placeholder",
    type: placeholderTypeOf(type),
    state,
  };
}

/** one api card as the desktop module it renders as; empty and unavailable become placeholders */
export function moduleFromApi(module: ApiProfileModule): ProfileModule {
  if (!module) {
    return placeholderCard("unknown", "saved", "empty");
  }
  if (module.state !== "ready") {
    return placeholderCard(module.id ?? module.type, module.type, module.state);
  }

  const id = module.id ?? module.type;
  const fallbackType = placeholderTypeOf(module.type);
  switch (module.type) {
    case "top_tracks": {
      const { items, listenedMs, range } = module.data;
      return {
        id,
        kind: "top-tracks",
        tracks: (items ?? []).map((entry) => desktopTrack(entry.track)),
        listenedMs,
        range,
      };
    }
    case "top_artists": {
      const { items, range } = module.data;
      return {
        id,
        kind: "top-artists",
        range,
        artists: (items ?? []).map((entry) => {
          const artist = entry.artist;
          return {
            ...(artist.id ? { id: artist.id } : {}),
            name: artist.name,
            imageUrl: entry.cover?.url ?? "",
          };
        }),
      };
    }
    case "recent_tracks": {
      const items = module.data.items ?? [];
      return {
        id,
        kind: "recent",
        tracks: items.map((entry) => ({
          ...desktopTrack(entry.track),
          playedAt: Date.parse(entry.playedAt),
        })),
      };
    }
    case "pinned_playlists": {
      const items = module.data.items ?? [];
      return {
        id,
        kind: "pinned-playlists",
        playlists: items.map((playlist) => ({
          id: playlist.id,
          title: playlist.title,
          coverUrl: playlist.coverUrls[0] ?? "",
          trackCount: playlist.trackCount,
          durationMs: playlist.durationMs,
        })),
      };
    }
    case "saved":
    case "saved_albums":
    case "shelf":
      return savedAlbumsCard(id, module.data as SavedAlbumsData);
    case "now_playing":
      return { id, kind: "now-playing" };
    default:
      return placeholderCard(id, fallbackType, "empty");
  }
}

/**
 * Whether a module is empty / without data. An empty module cannot be shown on the profile.
 */
export function isModuleEmpty(module?: ProfileModule | null): boolean {
  if (!module || module.kind === "placeholder") return true;
  switch (module.kind) {
    case "top-tracks":
    case "recent":
      return module.tracks.length === 0;
    case "top-artists":
      return module.artists.length === 0;
    case "pinned-playlists":
      return module.playlists.length === 0;
    case "saved-albums":
      return module.albums.length === 0;
    default:
      return false;
  }
}

/**
 * Whether a module with these settings may be shown: pinned playlists need at least one playlist
 * (unpinning a private one may leave 1 or 3), saved albums need at least one album (the api refuses showing them before, MODULE_NOT_SET_UP).
 */
export function isSetUp(
  type: ProfileModuleType,
  settings: Record<string, unknown>,
): boolean {
  if (type === "pinned_playlists") {
    const playlistIds = settings.playlistIds;
    return Array.isArray(playlistIds) && playlistIds.length > 0;
  }
  if (SAVED_FAMILY_TYPES.has(type as string)) {
    const albumIds = settings.albumIds;
    return Array.isArray(albumIds) && albumIds.length >= MIN_SAVED_ALBUMS;
  }
  return true;
}

function columnIds(columns: { id: string }[][] | undefined): string[][] {
  return Array.from({ length: MODULE_COLUMNS }, (_, index) => {
    const column = columns?.[index];
    return column ? column.map((module) => module.id) : [];
  });
}

/**
 * The desktop's columns of module ids for a profile view: the two columns of the profile, then the
 * two of the hidden section (empty for a visitor, who never gets one).
 */
export function layoutFromView(view: {
  columns: { id: string }[][];
  hidden?: { id: string }[][];
}): ModuleLayout {
  return [...columnIds(view.columns), ...columnIds(view.hidden)];
}

/**
 * The layout save for desktop columns: the first two are the profile's columns, the rest its
 * hidden section, sent as they are (the server keeps each module's visibility and settings). A
 * stored module the columns do not hold stays at the bottom of the column it was in. settings
 * are sent for the modules they name (the server merges them over the current ones and checks
 * them).
 */
export function layoutBody(
  layout: ModuleLayout,
  stored: ProfileLayout<ProfileLayoutModule>,
  revision: number,
  settings: Map<string, Record<string, unknown>> = new Map(),
): ProfileLayoutBody {
  const storedById = new Map<string, ProfileLayoutModule>();
  for (const module of stored.columns.flat().concat(stored.hidden.flat())) {
    storedById.set(module.id, module);
  }

  const placed = new Set<string>();
  const entryFor = (id: string): ProfileLayoutEntry | null => {
    const module = storedById.get(id);
    if (!module || placed.has(id)) return null;
    placed.add(id);
    const changed = settings.get(id);
    return changed
      ? { id, type: module.type, settings: changed }
      : { id, type: module.type };
  };
  const collect = (ids: string[] | undefined): ProfileLayoutEntry[] =>
    (ids ?? [])
      .map(entryFor)
      .filter((entry): entry is ProfileLayoutEntry => entry !== null);

  const columns = Array.from({ length: MODULE_COLUMNS }, (_, index) =>
    collect(layout[index]),
  );
  const hidden = Array.from({ length: MODULE_COLUMNS }, (_, index) =>
    collect(layout[MODULE_COLUMNS + index]),
  );

  const appendUnplaced = (
    source: ProfileLayoutModule[][],
    target: ProfileLayoutEntry[][],
  ): void => {
    source.forEach((column, index) => {
      for (const module of column) {
        if (placed.has(module.id)) continue;
        placed.add(module.id);
        target[index]?.push({ id: module.id, type: module.type });
      }
    });
  };
  appendUnplaced(stored.columns, columns);
  appendUnplaced(stored.hidden, hidden);

  return { revision, columns, hidden };
}
