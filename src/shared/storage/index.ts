// Storage helpers: the app database wrapper and the audio cache.
export { airDb } from "./airDb";
export type {
  CachedTrackRecord,
  CachedAudioRecord,
  CachedLyricsRecord,
  CachedArtistRecord,
} from "./airDb";

export {
  audioCache,
  AUDIO_CACHE_LIMIT_STORAGE_KEY,
  DEFAULT_AUDIO_CACHE_LIMIT_BYTES,
  MIN_AUDIO_CACHE_LIMIT_BYTES,
} from "./audioCache";
