import type {
  ClientImportedPlaylist,
  ClientImportedTrack,
} from "../../importTypes";
import {
  getSoundCloudClientId,
  hydrateSoundCloudStubs,
} from "@/shared/media/soundcloud";
import { createSoundCloudCollection } from "./soundcloudCollection";
import { scrapeSoundCloudHydration } from "./soundcloudHydration";
import { resolveSoundCloudApi } from "./soundcloudResolve";
import { mapSoundCloudTrack, soundCloudCanonicalId } from "./soundcloudTracks";
import { isSoundCloudLikesUrl, resolveSoundCloudUrl } from "./soundcloudUrl";

// Source tag and the error raised when a playlist yields nothing importable.
const IMPORT_SOURCE = "soundcloud";
const NO_TRACKS_MESSAGE =
  "No tracks found in the SoundCloud playlist. Make sure the playlist is public and contains available tracks.";

export interface SoundCloudImportOptions {
  signal?: AbortSignal;
}

// Scrapes and resolves tracks until the collection has something to import.
async function loadCollection(canonicalUrl: string, signal?: AbortSignal) {
  const collection = createSoundCloudCollection();

  if (!isSoundCloudLikesUrl(canonicalUrl)) {
    await scrapeSoundCloudHydration(canonicalUrl, collection, signal);
  }

  await getSoundCloudClientId(undefined, signal);
  if (collection.rawTracks.length === 0) {
    await resolveSoundCloudApi(canonicalUrl, collection, signal);
  }

  return collection;
}

export async function importSoundCloud(
  rawUrl: string,
  options: SoundCloudImportOptions = {},
): Promise<ClientImportedPlaylist> {
  const { signal } = options;
  const canonicalUrl = await resolveSoundCloudUrl(rawUrl, signal);
  const collection = await loadCollection(canonicalUrl, signal);
  const rawTracks = await hydrateSoundCloudStubs(collection.rawTracks, signal);

  const tracks: ClientImportedTrack[] = [];
  for (const raw of rawTracks) {
    const mapped = mapSoundCloudTrack(raw, collection.artworkUrl);
    if (mapped) tracks.push(mapped);
  }

  if (tracks.length === 0) throw new Error(NO_TRACKS_MESSAGE);

  const playlist: ClientImportedPlaylist = {
    source: IMPORT_SOURCE,
    sourceUrl: rawUrl,
    title: collection.title,
    canonicalTrackIds: tracks.map((track) =>
      soundCloudCanonicalId(track.sourceId),
    ),
    ...(collection.description ? { description: collection.description } : {}),
    ...(collection.artworkUrl ? { coverUrl: collection.artworkUrl } : {}),
    tracks,
  };
  return playlist;
}
