import { formatArtists } from "@/shared/api/track";
import { toClientTrack } from "@/shared/api";
import type { ProfileModule as ApiModule, Track } from "@/shared/contracts";
import { toSquareArtworkUrl } from "@air/ytmusic";
import type { ProfileModule, ProfileTrack } from "../model/types";

const ARTWORK_SIZE = 256;

type ReadyApiModule = Extract<ApiModule, { state: "ready" }>;

function squareCover(url: string | undefined): string | undefined {
  return url ? toSquareArtworkUrl(url, ARTWORK_SIZE) : undefined;
}

function toProfileTrack(track: Track): ProfileTrack {
  return {
    title: track.title,
    artist: formatArtists(track.artists as never),
    coverUrl: squareCover(track.cover?.url),
    playable: toClientTrack(track),
  };
}

function convertReadyModule(module: ReadyApiModule): ProfileModule | null {
  switch (module.type) {
    case "top_tracks": {
      const { items, listenedMs } = module.data;
      return {
        kind: "top-tracks",
        tracks: items.map((item) => toProfileTrack(item.track)),
        listenedMs,
      };
    }
    case "top_artists": {
      return {
        kind: "top-artists",
        artists: module.data.items.map((item) => ({
          id: item.artist.id,
          name: item.artist.name,
          imageUrl: squareCover(item.cover?.url),
        })),
      };
    }
    case "recent_tracks": {
      return {
        kind: "recent",
        tracks: module.data.items.map((item) => ({
          ...toProfileTrack(item.track),
          playedAt: Date.parse(item.playedAt),
        })),
      };
    }
    default:
      return null;
  }
}

export function listeningModules(modules: ApiModule[]): ProfileModule[] {
  const result: ProfileModule[] = [];
  for (const module of modules) {
    if (module.state !== "ready") continue;
    const converted = convertReadyModule(module);
    if (converted) result.push(converted);
  }
  return result;
}
