// Shared view-model types for the library grid, tabs and sorting controls.
export type LibraryTab = "all" | "playlists" | "albums" | "artists";

export type LibraryItemKind = "playlist" | "album" | "artist";

export type LibraryItemSource = "youtube";

export interface LibraryItemViewModel {
  /** Up to four cover image URLs used for playlist collages; [imageUrl] is the fallback. */
  coverUrls?: string[];
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  /** Whether others can open the user's own playlist and which share link it has. */
  isPublic?: boolean;
  kind: LibraryItemKind;
  href: string;
  addedAt: string;
  trackCount?: number;
  isOwned?: boolean;
  source?: LibraryItemSource;
}

export type LibrarySortOption = "recent" | "title" | "creator";

export type LibraryViewMode = "grid" | "list";

export type PlaylistVariant = "playlist" | "artist";
