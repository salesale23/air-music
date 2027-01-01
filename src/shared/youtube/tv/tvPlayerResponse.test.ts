import { it, expect, describe } from "vitest";
import { readTvPlayerResponse as readResponse } from "./tvPlayerResponse";
import { isBotCheckError as isBotCheck } from "../auth/signInRequest";

const OPUS_MIME = 'audio/webm; codecs="opus"';
const OK_STATUS = { status: "OK" };
const SABR_URL = "https://rr1.googlevideo.com/videoplayback?n=abc";
const LENGTH = "2458815";
const AUDIO_QUALITY = "AUDIO_QUALITY_MEDIUM";
const USTREAMER = { videoPlaybackUstreamerConfig: "Cgo=" };
const NEED_LOGIN = "LOGIN_REQUIRED";
const REASON = "Sign in to confirm you’re not a bot";
const VISIONOS_MSG = "VISIONOS: Sign in to confirm you’re not a bot";
const REQUIRED_MSG = "YouTube sign-in is required.";
const REJECT_MSG = "stream url rejected with 403";

const playable = {
  playabilityStatus: OK_STATUS,
  streamingData: {
    serverAbrStreamingUrl: SABR_URL,
    adaptiveFormats: [
      {
        itag: 251,
        bitrate: 140000,
        mimeType: OPUS_MIME,
        audioQuality: AUDIO_QUALITY,
        contentLength: LENGTH,
      },
      { mimeType: "broken" },
    ],
  },
  playerConfig: {
    mediaCommonConfig: {
      mediaUstreamerRequestConfig: USTREAMER,
    },
  },
};

const SUITE_READ = "readTvPlayerResponse";
const SUITE_BOT = "isBotCheckError";
const T_EXTRACT = "extracts the sabr url, ustreamer config and valid formats";
const T_REASON = "surfaces the playability reason";
const T_BOT = "recognises bot checks and missing sign-in";

describe(SUITE_READ, () => {
  it(T_EXTRACT, () => {
    const parsed = readResponse(playable);
    expect(parsed.serverAbrStreamingUrl).toContain("videoplayback");
    expect(parsed.ustreamerConfig).toBe("Cgo=");
    expect(parsed.formats).toHaveLength(1);
    expect(parsed.formats[0]).toMatchObject({
      itag: 251,
      contentLength: LENGTH,
    });
  });

  it(T_REASON, () => {
    expect(() =>
      readResponse({
        playabilityStatus: { status: NEED_LOGIN, reason: REASON },
      }),
    ).toThrow(REASON);
  });
});

describe(SUITE_BOT, () => {
  it(T_BOT, () => {
    expect(isBotCheck(new Error(VISIONOS_MSG))).toBe(true);
    expect(isBotCheck(new Error(REQUIRED_MSG))).toBe(true);
    expect(isBotCheck(new Error(REJECT_MSG))).toBe(false);
  });
});
