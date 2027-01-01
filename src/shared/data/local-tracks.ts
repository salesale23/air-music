import type { Track } from "@/shared/contracts/track";
import type { Track as ClientTrack } from "@/shared/types";

// There are no built-in demo songs: home, library and search are filled from
// live YouTube Music charts, SoundCloud, Spotify and the user's own activity.
export interface LocalTrackDef {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  streamUrl: string;
  coverArtUrl: string;
}

export const LOCAL_TRACK_ID_PREFIX = "air-local:";

export function isLocalStarterTrackId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(LOCAL_TRACK_ID_PREFIX);
}

// starter artwork URL builder kept alongside the (now empty) starter collection
// oxlint-disable-next-line no-unused-vars -- retained for legacy starter-track cover URLs
const cover = (seed: string) =>
  "https://picsum.photos/seed/" + seed + "/400/400";

export const LOCAL_TRACKS: LocalTrackDef[] = [];

const tracksById = new Map(LOCAL_TRACKS.map((track) => [track.id, track]));

export function localStarterTrackById(id: string): LocalTrackDef | undefined {
  return tracksById.get(id);
}

const COVER_DIMENSIONS = { width: 400, height: 400 };

export function toContractLocalTrack(
  track: LocalTrackDef,
): Track & { type: "track" } {
  return {
    type: "track",
    id: track.id,
    title: track.title,
    artists: [{ id: null, name: track.artist }],
    durationMs: track.durationMs,
    album: { id: "air-local:album:" + track.album, title: track.album },
    cover: { url: track.coverArtUrl, ...COVER_DIMENSIONS },
  };
}

export function toCatalogLocalTrack(track: LocalTrackDef) {
  const {
    unavailable: _unavailable,
    unavailableReason: _reason,
    explicit: _explicit,
    ...rest
  } = toContractLocalTrack(track) as Track & Record<string, unknown>;
  void _unavailable;
  void _reason;
  void _explicit;
  return rest as {
    type: "track";
    id: string;
    title: string;
    artists: { id: string | null; name: string }[];
    durationMs: number;
    album?: { id: string; title: string };
    cover?: { url: string; width: number; height: number };
  };
}

export function toClientLocalTrack(track: LocalTrackDef): ClientTrack {
  return {
    id: track.id,
    title: track.title,
    artists: track.artist,
    artistList: [{ id: "", name: track.artist }],
    coverUrl: track.coverArtUrl,
    durationMs: track.durationMs,
    playCount: 0,
    album: { id: "air-local:album:" + track.album, title: track.album },
  };
}

export const LOCAL_LIBRARY_PLAYLIST_ID = "air-local-library";
export const LOCAL_LIBRARY_TITLE = "Air Starter Library";

export function localStarterLibraryTracks(): ClientTrack[] {
  return LOCAL_TRACKS.map(toClientLocalTrack);
}

export function searchLocalStarterTracks(query: string): LocalTrackDef[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return LOCAL_TRACKS;
  return LOCAL_TRACKS.filter((track) =>
    (track.title + " " + track.artist + " " + track.album)
      .toLowerCase()
      .includes(needle),
  );
}

function groupTracks(
  tracks: LocalTrackDef[],
  keyOf: (track: LocalTrackDef) => string,
): Array<[string, LocalTrackDef[]]> {
  const groups = new Map<string, LocalTrackDef[]>();
  for (const track of tracks) {
    const key = keyOf(track);
    const list = groups.get(key) ?? [];
    list.push(track);
    groups.set(key, list);
  }
  return [...groups.entries()];
}

export function localStarterAlbums(): Array<{
  id: string;
  title: string;
  artist: string;
  coverArtUrl: string;
  tracks: LocalTrackDef[];
}> {
  return groupTracks(LOCAL_TRACKS, (track) => track.album).map(
    ([title, tracks]) => ({
      id: "air-local:album:" + title,
      title,
      artist: tracks[0]?.artist ?? "Unknown",
      coverArtUrl: tracks[0]?.coverArtUrl ?? "",
      tracks,
    }),
  );
}

export function localStarterArtists(): Array<{
  id: string;
  name: string;
  coverArtUrl: string;
  tracks: LocalTrackDef[];
}> {
  return groupTracks(LOCAL_TRACKS, (track) => track.artist).map(
    ([name, tracks]) => ({
      id: "air-local:artist:" + name,
      name,
      coverArtUrl: tracks[0]?.coverArtUrl ?? "",
      tracks,
    }),
  );
}
