// Public search API: data hooks, history store and UI components grouped by
// module with value and type exports kept separate.
export { useSearchAll } from "./hooks/useSearchAll";
export type { UseSearchAllOptions } from "./hooks/useSearchAll";

export { useSearchTracks } from "./hooks/useSearchTracks";
export type {
  UseSearchTracksOptions,
  UseSearchTracksResult,
} from "./hooks/useSearchTracks";

export { useSearchAlbums } from "./hooks/useSearchAlbums";
export type {
  UseSearchAlbumsOptions,
  UseSearchAlbumsResult,
} from "./hooks/useSearchAlbums";

export { useSearchArtists } from "./hooks/useSearchArtists";
export type {
  UseSearchArtistsOptions,
  UseSearchArtistsResult,
} from "./hooks/useSearchArtists";

export { useSearchPlaylists } from "./hooks/useSearchPlaylists";
export type {
  UseSearchPlaylistsOptions,
  UseSearchPlaylistsResult,
} from "./hooks/useSearchPlaylists";

export { useSearchProfiles } from "./hooks/useSearchProfiles";
export type {
  UseSearchProfilesOptions,
  UseSearchProfilesResult,
} from "./hooks/useSearchProfiles";

export { useSearchHistoryStore } from "./store/searchHistoryStore";
export type {
  SearchHistoryItem,
  SearchHistoryItemType,
  SearchHistoryState,
} from "./store/searchHistoryStore";

export { SearchHistoryList } from "./ui/SearchHistoryList";
export type { SearchHistoryListProps } from "./ui/SearchHistoryList";

export { SearchBar } from "./ui/SearchBar";
export type { SearchBarProps } from "./ui/SearchBar";

export { useDebouncedValue } from "./ui/useDebouncedValue";
