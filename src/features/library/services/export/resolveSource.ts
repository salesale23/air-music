import { api, toClientTrack } from "@/shared/api";
import type { Track } from "@/shared/types";
import {
  likedTracksSnapshot,
  loadLikedTracks,
} from "../../hooks/useLikedTracks";
import {
  exportPlaylist,
  type ExportKind,
  type ExportResult,
} from "./playlistExport";

export interface ResolvedExportSource {
  title: string;
  tracks: Track[];
}

interface ExportSourceInput {
  playlistId?: string;
  title: string;
  isLiked?: boolean;
}

async function likedExportSource(title: string): Promise<ResolvedExportSource> {
  await loadLikedTracks().catch(() => undefined);
  return { title, tracks: likedTracksSnapshot().tracks };
}

function nextPageCursor(page: object): string | null | undefined {
  return (page as { nextCursor?: string | null }).nextCursor;
}

async function collectPlaylistTracks(playlistId: string): Promise<Track[]> {
  const collected: Track[] = [];
  let cursor: string | undefined;
  const seenCursors = new Set<string>();
  for (;;) {
    const page = await api.readUserPlaylist(
      playlistId,
      cursor ? ({ cursor } as never) : {},
    );
    if (page.notModified) break;
    for (const item of page.items ?? []) {
      collected.push(toClientTrack(item.track));
    }
    const nextCursor = nextPageCursor(page);
    if (!nextCursor || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  return collected;
}

export async function resolveExportSource(
  input: ExportSourceInput,
): Promise<ResolvedExportSource> {
  if (input.isLiked) return likedExportSource(input.title);
  const id = input.playlistId;
  if (!id) return { title: input.title, tracks: [] };
  return { title: input.title, tracks: await collectPlaylistTracks(id) };
}

export { exportPlaylist };
export type { ExportKind, ExportResult };
