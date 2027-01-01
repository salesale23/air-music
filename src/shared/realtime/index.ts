// Realtime feature surface: client, hooks, stores and protocol types.
import { realtimeClient } from "./realtime";
import { useNowPlaying } from "./useNowPlaying";
import { useRealtimeState } from "./useRealtimeState";
import { useRealtimeSync } from "./useRealtimeSync";
import type { WatchedListener } from "./nowPlayingStore";
import type { NowPlayingTrack } from "./protocol";

export { realtimeClient, useNowPlaying, useRealtimeState, useRealtimeSync };
export type { WatchedListener, NowPlayingTrack };
