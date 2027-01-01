import type {
  AlbumDetails,
  ArtistDetails,
  CatalogPlaylistDetails,
  ListedTrack,
  RadioResponse,
  TrackDetails,
} from "./types";
import { asArray, isRecord, numberValue, trimmedString } from "@air/shared/json";
import { getCollection, getJson, requireId, SoundCloudCatalogError } from "./request";
import { parseSoundCloudPlaylistId, parseSoundCloudUserId, soundCloudPlaylistId } from "./ids";
import {
  mapSoundCloudArtist,
  mapSoundCloudCatalogTrack,
  mapSoundCloudRelease,
  mapSoundCloudTracks,
  soundCloudCover,
  soundCloudPlaylistCover,
  soundCloudReleaseType,
  soundCloudYear,
} from "./mappers";
import type { SoundCloudApi } from "./api";
import { hydrateSoundCloudStubs } from "./stubs";
import { toSoundCloudTrackId } from "./track";

const ARTIST_LIST_LIMIT = "50";
const ARTIST_TOP_LIMIT = "10";
const DEFAULT_RADIO_COUNT = 25;

function dedupeTracks(tracks: ListedTrack[]): ListedTrack[] {
  const seen = new Set<string>();
  const unique: ListedTrack[] = [];
  for (const track of tracks) {
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    unique.push(track);
  }
  return unique;
}

function splitIntoAlbumsSingles(releases: unknown[]): Pick<ArtistDetails, "albums" | "singles"> {
  const split: Pick<ArtistDetails, "albums" | "singles"> = { albums: [], singles: [] };
  for (const raw of releases) {
    const release = mapSoundCloudRelease(raw);
    const kind = soundCloudReleaseType(raw);
    if (!release) continue;
    if (kind === "album") split.albums.push(release);
    else split.singles.push({ ...release, releaseType: kind });
  }
  return split;
}

export function createSoundCloudCatalog(api: SoundCloudApi) {
  async function artistPage(artistId: string, signal?: AbortSignal): Promise<ArtistDetails> {
    const userId = requireId(parseSoundCloudUserId(artistId), "Artist");
    const [user, topTracks, uploads, releases] = await Promise.all([
      getJson(api, `/users/${userId}`, {}, signal),
      getCollection(api, `/users/${userId}/toptracks`, ARTIST_TOP_LIMIT, signal),
      getCollection(api, `/users/${userId}/tracks`, ARTIST_LIST_LIMIT, signal),
      getCollection(api, `/users/${userId}/albums`, ARTIST_LIST_LIMIT, signal),
    ]);
    const artist = mapSoundCloudArtist(user);
    if (!artist) throw new SoundCloudCatalogError("Artist was not found.", 404);
    const cover = soundCloudCover(user.avatar_url);
    const bio = trimmedString(user.description);
    const followers = numberValue(user.followers_count);
    const { albums, singles } = splitIntoAlbumsSingles(releases);
    return {
      type: "artist",
      id: artist.id,
      name: trimmedString(user.full_name) ?? artist.name,
      ...(bio ? { bio } : {}),
      ...(cover ? { cover } : {}),
      ...(followers !== undefined ? { followers } : {}),
      verified: user.verified === true,
      tracks: dedupeTracks([...mapSoundCloudTracks(topTracks), ...mapSoundCloudTracks(uploads)]),
      albums,
      singles,
    };
  }

  async function artistImage(artistId: string, signal?: AbortSignal): Promise<string | undefined> {
    const userId = parseSoundCloudUserId(artistId);
    if (!userId) return undefined;
    return soundCloudCover((await getJson(api, `/users/${userId}`, {}, signal)).avatar_url)?.url;
  }

  async function loadSet(setId: string, signal?: AbortSignal) {
    const playlistId = requireId(parseSoundCloudPlaylistId(setId), "Playlist");
    const record = await getJson(api, `/playlists/${playlistId}`, { representation: "full" }, signal);
    const fullTracks = await hydrateSoundCloudStubs(api, asArray(record.tracks).filter(isRecord), signal);
    const tracks = mapSoundCloudTracks(fullTracks);
    const title = trimmedString(record.title);
    if (!title) throw new SoundCloudCatalogError("Playlist was not found.", 404);
    const cover = soundCloudPlaylistCover({ ...record, tracks: fullTracks });
    const year = soundCloudYear(record);
    return {
      record,
      summary: {
        id: soundCloudPlaylistId(playlistId),
        title,
        ...(year ? { year } : {}),
        ...(cover ? { cover } : {}),
        trackCount: numberValue(record.track_count) ?? tracks.length,
        tracks,
      },
    };
  }

  async function albumPage(albumId: string, signal?: AbortSignal): Promise<AlbumDetails> {
    const { record, summary } = await loadSet(albumId, signal);
    const artist = mapSoundCloudArtist(record.user);
    return { type: "album", ...summary, artists: artist ? [artist] : [] };
  }

  async function playlistPage(playlistId: string, signal?: AbortSignal): Promise<CatalogPlaylistDetails> {
    const { record, summary } = await loadSet(playlistId, signal);
    const author = mapSoundCloudArtist(record.user)?.name;
    const description = trimmedString(record.description);
    return {
      type: "playlist",
      ...summary,
      ...(author ? { author } : {}),
      ...(description ? { description } : {}),
    };
  }

  async function trackPage(trackId: string, signal?: AbortSignal): Promise<TrackDetails> {
    const numericId = requireId(toSoundCloudTrackId(trackId), "Track");
    const record = await getJson(api, `/tracks/${numericId}`, {}, signal);
    const track = mapSoundCloudCatalogTrack(record);
    if (!track) throw new SoundCloudCatalogError("Track was not found.", 404);
    const description = trimmedString(record.description);
    const releaseDate = trimmedString(record.release_date) ?? trimmedString(record.display_date);
    return {
      ...track,
      ...(description ? { description } : {}),
      ...(releaseDate ? { releaseDate } : {}),
    };
  }

  async function tracksById(trackIds: string[], signal?: AbortSignal): Promise<ListedTrack[]> {
    const numericIds = [...new Set(trackIds.flatMap((id) => toSoundCloudTrackId(id) ?? []))];
    const records = await hydrateSoundCloudStubs(
      api,
      numericIds.map((id) => ({ id: Number(id) })),
      signal,
    );
    const tracks: ListedTrack[] = [];
    for (const record of records) {
      const track = mapSoundCloudCatalogTrack(record);
      if (track) tracks.push(track);
    }
    return tracks;
  }

  async function radioFor(trackId: string, count = DEFAULT_RADIO_COUNT, signal?: AbortSignal): Promise<RadioResponse> {
    const numericId = requireId(toSoundCloudTrackId(trackId), "Track");
    const related = await getCollection(api, `/tracks/${numericId}/related`, String(count), signal);
    return { items: mapSoundCloudTracks(related).slice(0, count) };
  }

  return {
    getArtist: artistPage,
    getArtistImage: artistImage,
    getAlbum: albumPage,
    getPlaylist: playlistPage,
    getTrack: trackPage,
    getTracks: tracksById,
    getRadio: radioFor,
  };
}