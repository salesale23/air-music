// Stats feature surface: page, snapshot store, account sync and playback tracker.
export { default as StatsPage } from "./ui/StatsPage";

export {
  buildSnapshot,
  countedPlayThresholdMs,
  getStatsSnapshot,
  initStats,
  recordPlayedMs,
  resetStatsPlay,
  shouldCountPlay,
  syncStatsAccount,
  useStatsSnapshot,
  useStatsStore,
} from "./store/statsStore";
export type {
  AccountStats,
  StatsSnapshot,
  StatsTrackEntry,
} from "./store/statsStore";

export {
  PlaybackStatsTracker,
  createPlaybackStatsTracker,
} from "./engine/playbackStatsTracker";
