import { create as makeStore } from "zustand";
import type { ImportReview as ReviewBatch } from "@/shared/api";

type CollectionKind = "album" | "artist" | "playlist";
type NullableText = string | null;
type Text = string;
type VoidAction = () => void;

interface LibraryItemDetailShape {
  id: string;
  title: string;
  coverUrl: string;
  type: CollectionKind;
  subtitle?: string;
  totalTracks?: number;
}

export type LibraryItemDetail = LibraryItemDetailShape;

interface PlaylistOptionShape {
  id: string;
  title: string;
  description?: NullableText;
  coverUrl: string;
  trackCount: number;
}

export type PlaylistOption = PlaylistOptionShape;

interface TrackDetailShape {
  id: string;
  title: string;
  artists: string;
  coverUrl: string;
  duration?: string;
  durationMs?: number;
  playlists?: Array<PlaylistOption>;
}

export type TrackDetail = TrackDetailShape;

interface AlbumDetailShape {
  id: string;
  title: string;
  artists: string;
  coverUrl: string;
  trackIds: string[];
}

export type AlbumDetail = AlbumDetailShape;

interface RemoveLibraryDetailShape {
  id: string;
  title: string;
  coverUrl: string;
  type: CollectionKind;
  subtitle?: string;
  isOwned?: boolean;
}

export type RemoveLibraryDetail = RemoveLibraryDetailShape;

interface ExportDetailShape {
  playlistId?: string;
  title: string;
  isLiked?: boolean;
}

export type ExportDetail = ExportDetailShape;

interface RemovePlaylistDetailShape {
  trackId: string;
  playlistItemId?: Text;
  trackTitle: string;
  trackArtists: string;
  trackCoverUrl: string;
  playlistId?: string;
  playlistTitle?: string;
}

export type RemovePlaylistDetail = RemovePlaylistDetailShape;

interface ModalState {
  readonly addToLibraryOpen: boolean;
  readonly addToLibraryItem: LibraryItemDetail | null;
  openAddToLibrary: (entry: LibraryItemDetail) => void;
  closeAddToLibrary: VoidAction;

  readonly addToPlaylistOpen: boolean;
  readonly addToPlaylistTrack: TrackDetail | null;
  readonly addToPlaylistAlbum: AlbumDetail | null;
  openAddToPlaylist: (chosen: TrackDetail) => void;
  openAddAlbumToPlaylist: (picked: AlbumDetail) => void;
  closeAddToPlaylist: VoidAction;

  readonly createPlaylistOpen: boolean;
  readonly createPlaylistInitialUrl: string;
  readonly createPlaylistPendingTrack: TrackDetail | null;
  readonly createPlaylistPendingAlbum: AlbumDetail | null;
  openCreatePlaylist: (
    initialUrl?: string,
    trackEntry?: TrackDetail | null,
    albumEntry?: AlbumDetail | null,
  ) => void;
  closeCreatePlaylist: VoidAction;

  readonly removeFromLibraryOpen: boolean;
  readonly removeFromLibraryDetail: RemoveLibraryDetail | null;
  openRemoveFromLibrary: (info: RemoveLibraryDetail) => void;
  closeRemoveFromLibrary: VoidAction;

  readonly exportOpen: boolean;
  readonly exportDetail: ExportDetail | null;
  openExport: (info: ExportDetail) => void;
  closeExport: VoidAction;

  readonly removeFromPlaylistOpen: boolean;
  readonly removeFromPlaylistDetail: RemovePlaylistDetail | null;
  openRemoveFromPlaylist: (info: RemovePlaylistDetail) => void;
  closeRemoveFromPlaylist: VoidAction;

  readonly importLikesOpen: boolean;
  readonly importLikesInitialUsername: string;
  openImportLikes: (username?: string) => void;
  closeImportLikes: VoidAction;

  readonly importReviewOpen: boolean;
  readonly importReviewJobId: string | null;
  readonly importReviewPrefetched: ReviewBatch[] | null;
  readonly importReviewApprovedTracks: any[] | null;
  openImportReview: (
    jobId: string,
    prefetched?: ReviewBatch[],
    approvedTracks?: any[],
  ) => void;
  closeImportReview: VoidAction;

  readonly searchOpen: boolean;
  openSearch: VoidAction;
  closeSearch: VoidAction;
  toggleSearch: VoidAction;

  readonly settingsOpen: boolean;
  readonly settingsTab: string | null;
  openSettings: (initialTab?: string) => void;
  closeSettings: VoidAction;
  toggleSettings: VoidAction;
}

// Closed-state fragments are reused by the initial state and close actions.
function closedAddToPlaylist() {
  return {
    addToPlaylistOpen: false as boolean,
    addToPlaylistTrack: null as TrackDetail | null,
    addToPlaylistAlbum: null as AlbumDetail | null,
  };
}
function closedCreatePlaylist() {
  return {
    createPlaylistOpen: false as boolean,
    createPlaylistInitialUrl: "" as string,
    createPlaylistPendingTrack: null as TrackDetail | null,
    createPlaylistPendingAlbum: null as AlbumDetail | null,
  };
}
function closedImportLikes() {
  return {
    importLikesOpen: false as boolean,
    importLikesInitialUsername: "" as string,
  };
}

function reuseExistingList<T>(
  sameJob: boolean,
  incoming: T[] | undefined,
  previous: T[] | null,
): T[] | null {
  if (incoming && incoming.length > 0) return incoming;
  return sameJob ? previous : null;
}

/** Reopening the current review keeps its prefetched arrays unless new ones arrive. */
function reviewPatchFor(
  state: ModalState,
  targetJobId: string,
  prefetched?: ReviewBatch[],
  approvedTracks?: any[],
) {
  const sameJob = state.importReviewJobId === targetJobId;
  return {
    importReviewOpen: true as const,
    importReviewJobId: targetJobId,
    importReviewPrefetched: reuseExistingList(
      sameJob,
      prefetched,
      state.importReviewPrefetched,
    ),
    importReviewApprovedTracks: reuseExistingList(
      sameJob,
      approvedTracks,
      state.importReviewApprovedTracks,
    ),
  };
}

export const useModalStore = makeStore<ModalState>((set) => ({
  addToLibraryOpen: false as boolean,
  addToLibraryItem: null as LibraryItemDetail | null,
  openAddToLibrary: (entry) =>
    set({ addToLibraryOpen: true, addToLibraryItem: entry }),
  closeAddToLibrary: () => {
    set({
      addToLibraryOpen: false as const,
      addToLibraryItem: null as LibraryItemDetail | null,
    });
  },

  ...closedAddToPlaylist(),
  openAddToPlaylist: (chosen) =>
    set({ addToPlaylistOpen: true, addToPlaylistTrack: chosen }),
  openAddAlbumToPlaylist: (picked) =>
    set({
      addToPlaylistOpen: true as const,
      addToPlaylistTrack: null as TrackDetail | null,
      addToPlaylistAlbum: picked,
    }),
  closeAddToPlaylist: () => set(closedAddToPlaylist()),

  ...closedCreatePlaylist(),
  openCreatePlaylist: (startUrl = "", trackEntry = null, albumEntry = null) =>
    set({
      createPlaylistOpen: true as const,
      createPlaylistInitialUrl: startUrl,
      createPlaylistPendingTrack: trackEntry,
      createPlaylistPendingAlbum: albumEntry,
    }),
  closeCreatePlaylist: () => set(closedCreatePlaylist()),

  removeFromLibraryOpen: false as boolean,
  removeFromLibraryDetail: null as RemoveLibraryDetail | null,
  openRemoveFromLibrary: (info) =>
    set({ removeFromLibraryOpen: true, removeFromLibraryDetail: info }),
  closeRemoveFromLibrary: () => {
    set({
      removeFromLibraryOpen: false as const,
      removeFromLibraryDetail: null as RemoveLibraryDetail | null,
    });
  },

  exportOpen: false as boolean,
  exportDetail: null as ExportDetail | null,
  openExport: (info) => set({ exportOpen: true, exportDetail: info }),
  closeExport: () =>
    set({
      exportOpen: false as const,
      exportDetail: null as ExportDetail | null,
    }),

  removeFromPlaylistOpen: false as boolean,
  removeFromPlaylistDetail: null as RemovePlaylistDetail | null,
  openRemoveFromPlaylist: (info) =>
    set({ removeFromPlaylistOpen: true, removeFromPlaylistDetail: info }),
  closeRemoveFromPlaylist: () => {
    set({
      removeFromPlaylistOpen: false as const,
      removeFromPlaylistDetail: null as RemovePlaylistDetail | null,
    });
  },

  ...closedImportLikes(),
  openImportLikes: (username = "") =>
    set({ importLikesOpen: true, importLikesInitialUsername: username }),
  closeImportLikes: () => set(closedImportLikes()),

  importReviewOpen: false as boolean,
  importReviewJobId: null as string | null,
  importReviewPrefetched: null as ReviewBatch[] | null,
  importReviewApprovedTracks: null as any[] | null,
  openImportReview: (targetJobId, prefetched, approvedTracks) =>
    set((state) =>
      reviewPatchFor(state, targetJobId, prefetched, approvedTracks),
    ),
  closeImportReview: () => set({ importReviewOpen: false as const }),

  searchOpen: false as boolean,
  openSearch: () => set({ searchOpen: true as const }),
  closeSearch: () => set({ searchOpen: false as const }),
  toggleSearch: () => set((current) => ({ searchOpen: !current.searchOpen })),

  settingsOpen: false as boolean,
  settingsTab: null as string | null,
  openSettings: (initialTab) =>
    set({ settingsOpen: true as const, settingsTab: initialTab ?? null }),
  closeSettings: () => set({ settingsOpen: false as const }),
  toggleSettings: () =>
    set((current) => ({ settingsOpen: !current.settingsOpen })),
}));
