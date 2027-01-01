import { it, expect, describe } from "vitest";
import * as yt from "./youtubeUrl";

const { playlistIdFromYoutube: playlistId, videoIdFromYoutube: videoId } = yt;

const PLAYLIST_URL = "https://music.youtube.com/playlist?list=PLabc";
const BROWSE_URL = "https://music.youtube.com/browse/VLPLabc?list=VLPLabc";
const SHORT_URL = "https://youtu.be/dQw4w9WgXcQ";
const WATCH_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const EMBED_URL = "https://www.youtube.com/embed/dQw4w9WgXcQ";
const HOME_URL = "https://www.youtube.com/";
const VL = "VLPLabc";
const VIDEO = "dQw4w9WgXcQ";
const SUITE = "youtube url helpers";
const T_EXTRACT = "extracts playlist and video identifiers";

describe(SUITE, () => {
  it(T_EXTRACT, () => {
    expect(playlistId(PLAYLIST_URL)).toBe(VL);
    expect(playlistId(BROWSE_URL)).toBe(VL);
    expect(playlistId(SHORT_URL)).toBeUndefined();
    for (const url of [SHORT_URL, WATCH_URL, EMBED_URL]) {
      expect(videoId(url)).toBe(VIDEO);
    }
    expect(videoId(HOME_URL)).toBeUndefined();
  });
});
