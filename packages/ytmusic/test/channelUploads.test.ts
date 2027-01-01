import { it, expect, describe } from "vitest";
import * as uploads from "../src/catalog/channelUploads";

const ARTIST_ID = "UCN7668OKiM_Wkq5Uf2tPozw";
const artist = { name: "shadowraze best", id: ARTIST_ID };
const LINKED = "UCr-EPKkR9kIDJL0yNkF90Ug";
const MPLA = "MPLAUCxyz";
const VIDEO = "LOCKUP_CONTENT_TYPE_VIDEO";
const PLAYLIST = "LOCKUP_CONTENT_TYPE_PLAYLIST";
const SONG = "ASTRAL STEP";
const FULL = "ASTRAL STEP (FULL)";
const SHORT = "2:01";
const LONG = "1:02:03";
const ID_ONE = "PhkYvRQBgzc";
const ID_TWO = "Abc123xyz00";
const PLAYLIST_ID = "PLsomething";
const MIX = "Mix";
const URL_ONE = "https://i.ytimg.com/vi/PhkYvRQBgzc/hqdefault.jpg";
const URL_TWO = "https://i.ytimg.com/vi/Abc123xyz00/hqdefault.jpg";

function videoLockup(contentId: string, caption: string, duration: string) {
  const badge = { text: duration };
  const bottom = { badges: [{ thumbnailBadgeViewModel: badge }] };
  const overlays = [{ thumbnailBottomOverlayViewModel: bottom }];
  return {
    lockupViewModel: {
      contentId,
      contentType: VIDEO,
      metadata: {
        lockupMetadataViewModel: { title: { content: caption } },
      },
      contentImage: {
        thumbnailViewModel: { overlays },
      },
    },
  };
}

const SUITE = "channel uploads";
const T_HEADER = "prefers the channel linked from the music artist header";
const T_MAP = "maps video lockups from the uploads playlist into tracks";

describe(SUITE, () => {
  it(T_HEADER, () => {
    const renderer = {
      subscribeButton: { subscribeButtonRenderer: { channelId: LINKED } },
    };
    const header = { musicImmersiveHeaderRenderer: renderer };
    const body = { header };
    const channel = uploads.channelIdOfArtist;
    expect(channel(artist.id, body)).toBe(LINKED);
    expect(channel(artist.id, {})).toBe(artist.id);
    expect(channel(MPLA, {})).toBeUndefined();
  });

  it(T_MAP, () => {
    const playlistEntry = {
      lockupViewModel: {
        contentId: PLAYLIST_ID,
        contentType: PLAYLIST,
        metadata: {
          lockupMetadataViewModel: { title: { content: MIX } },
        },
      },
    };
    const body = {
      contents: [
        videoLockup(ID_ONE, SONG, SHORT),
        videoLockup(ID_ONE, SONG, SHORT),
        videoLockup(ID_TWO, FULL, LONG),
        playlistEntry,
      ],
    };

    const expected = [
      {
        id: ID_ONE,
        title: SONG,
        artists: [artist],
        durationMs: 121_000,
        cover: { url: URL_ONE, width: 480, height: 360 },
      },
      {
        id: ID_TWO,
        title: FULL,
        artists: [artist],
        durationMs: 3_723_000,
        cover: { url: URL_TWO, width: 480, height: 360 },
      },
    ];
    expect(uploads.mapChannelUploads(body, artist)).toEqual(expected);
  });
});
