import { it, expect, describe, vi, afterEach } from "vitest";
import * as soundcloud from "../src";
import * as mappers from "../src/mappers";
import * as fx from "./fixture";

const { createSoundCloud: makeClient } = soundcloud;
const { mapSoundCloudTracks: mapTracks } = mappers;
const { fixture: load } = fx;

const PLAYBACK_IDS = "sc-tracks-ids";
const SEARCH_FIXTURE = "sc-search";
const FETCH = "fetch";
const QUERY = "delilah";
const ID_A = "sc:2388690765";
const ID_B = "sc:2223161378";
const ID_C = "sc:1602207027";
const ID_D = "sc:1343788699";
const ID_E = "sc:1615805337";
const SUITE = "soundcloud play counts";
const T_PLAYS = "puts playback_count on every track as plays";
const T_SEARCH =
  "answers search hits with plays on their tracks, previews left out";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe(SUITE, () => {
  it(T_PLAYS, () => {
    const tracks = mapTracks(load(PLAYBACK_IDS));
    const pairs = tracks.map((track) => [track.id, track.plays]);
    expect(pairs).toEqual([
      [ID_A, 10511],
      [ID_B, 28950],
      [ID_C, 271874],
      [ID_D, 7073300],
      [ID_E, 349594],
    ]);
  });

  it(T_SEARCH, async () => {
    vi.stubGlobal(
      FETCH,
      vi.fn(async () => Response.json(load(SEARCH_FIXTURE))),
    );
    const client = makeClient({ clientId: "c".repeat(32) });
    const hits = await client.search(QUERY);
    const rows = hits.map((hit) => [hit.track.id, hit.plays, hit.track.plays]);
    expect(rows).toEqual([
      [ID_A, 10511, 10511],
      [ID_E, 349594, 349594],
    ]);
  });
});
