import type {
  ClientImportedPlaylist,
  ClientImportedTrack,
} from "../../importTypes";
import { rethrowIfAborted } from "@/shared/utils/abort";
import { log } from "@/shared/utils/logger";
import { fetchSpotifyEmbed } from "./spotifyEmbed";
import {
  fetchSpotifyPlaylistTracks,
  type PathfinderResult,
} from "./spotifyPathfinder";
import {
  parseSpotifyUrl,
  resolveSpotifyUrl,
  type SpotifyEntityType,
} from "./spotifyUrl";

const EMBED_TRACK_CAP = 100;
const SOURCE_SPOTIFY = "spotify";
const LOG_LEVEL = "yellow";
const LOG_SCOPE = "import";
const NO_TRACKS_MESSAGE = "No tracks found in the Spotify playlist.";

const TITLE_ALBUM = "Imported Spotify album";
const TITLE_TRACK = "Imported Spotify track";
const TITLE_PLAYLIST = "Imported Spotify playlist";

type SpotifyEmbed = Awaited<ReturnType<typeof fetchSpotifyEmbed>>;

function defaultTitle(entityType: SpotifyEntityType): string {
  switch (entityType) {
    case "album":
      return TITLE_ALBUM;
    case "track":
      return TITLE_TRACK;
    default:
      return TITLE_PLAYLIST;
  }
}

function warnImport(message: string) {
  log(LOG_LEVEL, LOG_SCOPE, message);
}

async function fetchPathfinderTracks(
  entityId: string,
  signal?: AbortSignal,
): Promise<PathfinderResult> {
  try {
    return await fetchSpotifyPlaylistTracks(entityId, signal);
  } catch (error) {
    rethrowIfAborted(signal);
    warnImport(
      `spotify pathfinder lookup failed (${String(error)}); using the embed page instead`,
    );
    return { tracks: [], total: undefined };
  }
}

function choosePlaylistTracks(
  pathfinder: PathfinderResult,
  embedTracks: ClientImportedTrack[],
): ClientImportedTrack[] {
  const pathfinderCount = pathfinder.tracks.length;
  if (pathfinderCount > 0 && pathfinderCount >= embedTracks.length) {
    const { total } = pathfinder;
    if (total !== undefined && pathfinderCount < total) {
      warnImport(
        `spotify import is partial: got ${pathfinderCount} of ${total} tracks`,
      );
    }
    return pathfinder.tracks;
  }
  if (embedTracks.length >= EMBED_TRACK_CAP) {
    warnImport(
      `spotify embed only lists the first ${EMBED_TRACK_CAP} tracks of this playlist`,
    );
  }
  return embedTracks;
}

function buildPlaylist(
  rawUrl: string,
  embed: SpotifyEmbed,
  fallbackTitle: string,
  tracks: ClientImportedTrack[],
): ClientImportedPlaylist {
  return {
    source: SOURCE_SPOTIFY,
    sourceUrl: rawUrl,
    title: embed.title ?? fallbackTitle,
    ...(embed.description ? { description: embed.description } : {}),
    ...(embed.coverUrl ? { coverUrl: embed.coverUrl } : {}),
    tracks,
  };
}

export async function importSpotify(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<ClientImportedPlaylist> {
  const resolved = await resolveSpotifyUrl(rawUrl, signal);
  const { type: entityType, id: entityId } = parseSpotifyUrl(resolved);
  const fallbackTitle = defaultTitle(entityType);
  const embed = await fetchSpotifyEmbed(
    entityType,
    entityId,
    fallbackTitle,
    signal,
  );

  if (entityType === "playlist") {
    const pathfinder = await fetchPathfinderTracks(entityId, signal);
    const chosen = choosePlaylistTracks(pathfinder, embed.tracks);
    if (chosen.length > 0) {
      return buildPlaylist(rawUrl, embed, fallbackTitle, chosen);
    }
  }
  if (embed.tracks.length > 0) {
    return buildPlaylist(rawUrl, embed, fallbackTitle, embed.tracks);
  }
  throw new Error(NO_TRACKS_MESSAGE);
}
