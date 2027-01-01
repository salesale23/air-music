import {
  api,
  createLocalPlaylist,
  normalizeTrackArtists,
  isLocalOnlyBaseUrl,
} from "@/shared/api";
import type { Track } from "@/shared/contracts";
import {
  centerCropOf,
  preloadImage,
  renderCover,
  uploadPlaylistCover,
} from "@/features/library/lib/playlistCover";

export interface FinalizedPlaylist {
  playlistId: string;
  saved: number;
  overLimit: number;
}

const CORS_ANONYMOUS = "anonymous";
const COVER_LOAD_ERROR = "cover load failed";
const EMPTY_COVER_URL = "";
const DEFAULT_PLAYLIST_NAME = "Imported playlist";
const TITLE_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 2000;

function dedupeTracksById(tracks: Track[]): Track[] {
  const byId = new Map<string, Track>();
  for (const track of tracks) {
    if (!track?.id) continue;
    if (!byId.has(track.id)) byId.set(track.id, track);
  }
  return [...byId.values()];
}

function loadCoverImage(sourceUrl: string): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const coverImage = new Image();
    coverImage.crossOrigin = CORS_ANONYMOUS;
    coverImage.onload = () => resolve(coverImage);
    coverImage.onerror = () => reject(new Error(COVER_LOAD_ERROR));
    coverImage.src = sourceUrl;
  }).catch(() => null);
}

/** Best-effort: download the source cover and set it square-cropped. Never fails the import. */
async function applyImportedCover(
  playlistId: string,
  coverUrl?: string,
): Promise<void> {
  if (!coverUrl) return;
  try {
    if (!(await preloadImage(coverUrl))) return;
    const image = await loadCoverImage(coverUrl);
    if (!image) return;
    const crop = centerCropOf(image.naturalWidth, image.naturalHeight);
    const blob = await renderCover(image, crop);
    await uploadPlaylistCover(playlistId, blob);
  } catch {
    // Source cover is decoration only: imported tracks and name still save.
  }
}

export async function finalizeImportedPlaylist(
  title: string,
  description: string | undefined,
  tracks: Track[],
  coverUrl?: string,
): Promise<FinalizedPlaylist> {
  const resolvedCover =
    coverUrl ?? tracks.find((track) => track.cover?.url)?.cover?.url;
  // Standalone build (loopback/absent backend) saves the playlist on this device
  // instead: the external playlist fetch already succeeded, and this avoids the "couldn't reach the
  // server" failure from POST /v1/me/playlists against localhost:3000.
  if (isLocalOnlyBaseUrl()) {
    const localTracks = dedupeTracksById(tracks)
      .map((track) => {
        const trackCover = track.cover?.url;
        const normalized = normalizeTrackArtists(track);
        return {
          ...normalized,
          coverUrl: trackCover ?? EMPTY_COVER_URL,
        } as never;
      })
      .filter((track) => Boolean((track as { id?: string }).id));
    const localPlaylist = createLocalPlaylist({
      title,
      description,
      coverUrl: resolvedCover,
      tracks: localTracks as never,
    });
    return {
      playlistId: localPlaylist.id,
      saved: localPlaylist.trackCount,
      overLimit: 0,
    };
  }

  const trimmedDescription = description?.trim();
  const created = await api.createPlaylist({
    title: title.trim().slice(0, TITLE_MAX_LENGTH) || DEFAULT_PLAYLIST_NAME,
    ...(trimmedDescription
      ? {
          description: trimmedDescription.slice(0, DESCRIPTION_MAX_LENGTH),
        }
      : {}),
  });
  await applyImportedCover(created.id, resolvedCover);
  const uniqueTracks = dedupeTracksById(tracks);
  if (uniqueTracks.length === 0) {
    return { playlistId: created.id, saved: 0, overLimit: 0 };
  }
  const { added, overLimit } = await api.addPlaylistTracks(
    created.id,
    uniqueTracks.map((track) => track.id),
  );
  return { playlistId: created.id, saved: added, overLimit };
}
