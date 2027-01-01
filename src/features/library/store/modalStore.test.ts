import { beforeEach, it, expect, describe } from "vitest";
import {
  useModalStore as store,
  type AlbumDetail as Album,
} from "./modalStore";

const ID = "MPREb_x";
const TITLE = "Album";
const ARTIST = "Artist";
const COVER = "https://example.test/cover.jpg";
const TRACK_A = "aaaaaaaaaaa";
const TRACK_B = "bbbbbbbbbbb";

const record: Album = {
  id: ID,
  title: TITLE,
  artists: ARTIST,
  coverUrl: COVER,
  trackIds: [TRACK_A, TRACK_B],
};

const SUITE = "add album to playlist";
const T_OPEN = "opens the playlist picker for a whole album";
const T_CLEAR = "clears the album when the picker closes";
const T_CARRY = "carries the album into the new playlist dialog";

beforeEach(() => store.getState().closeAddToPlaylist());

describe(SUITE, () => {
  it(T_OPEN, () => {
    store.getState().openAddAlbumToPlaylist(record);
    const view = store.getState();
    expect(view.addToPlaylistOpen).toBe(true);
    expect(view.addToPlaylistAlbum).toEqual(record);
    expect(view.addToPlaylistTrack).toBeNull();
  });

  it(T_CLEAR, () => {
    store.getState().openAddAlbumToPlaylist(record);
    store.getState().closeAddToPlaylist();
    expect(store.getState().addToPlaylistAlbum).toBeNull();
  });

  it(T_CARRY, () => {
    store.getState().openCreatePlaylist(undefined, null, record);
    expect(store.getState().createPlaylistPendingAlbum).toEqual(record);
    store.getState().closeCreatePlaylist();
    expect(store.getState().createPlaylistPendingAlbum).toBeNull();
  });
});
