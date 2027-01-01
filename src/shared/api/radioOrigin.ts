import type { PlaybackContext } from "@/shared/contracts";

const MAX_REMEMBERED = 2000;
const WAVE_ORIGIN_PREFIX = "wave:";
const origins = new Map<string, string>();

/** records the latest origin of a track, moving it to the newest position */
function markOrigin(trackId: string, origin: string): void {
  origins.delete(trackId);
  origins.set(trackId, origin);
}

export function rememberRadioOrigin(trackIds: string[], origin: string): void {
  trackIds.forEach((id) => markOrigin(id, origin));
  for (const oldest of origins.keys()) {
    if (origins.size <= MAX_REMEMBERED) break;
    origins.delete(oldest);
  }
}

export function waveBatchOf(trackId: string): string | undefined {
  const origin = origins.get(trackId);
  if (!origin?.startsWith(WAVE_ORIGIN_PREFIX)) return undefined;
  return origin.slice(WAVE_ORIGIN_PREFIX.length);
}

export function radioPlayContext(
  context: PlaybackContext | undefined,
  trackId: string,
): PlaybackContext | undefined {
  switch (context?.type) {
    case "wave": {
      const batch = waveBatchOf(trackId);
      return batch ? { type: "wave", id: batch } : context;
    }
    case "radio": {
      const station = origins.get(trackId);
      return station ? { type: "radio", id: station } : context;
    }
    default:
      return context;
  }
}

export function forgetRadioOrigins(): void {
  origins.clear();
}
