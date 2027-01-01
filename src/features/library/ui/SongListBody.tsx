import type { ReactNode } from "react";
import { TrackSearchEmpty, type TrackSearchState } from "./TrackSearch";

export interface SongListBodyProps {
  /** first load: show nothing instead of the empty state */
  isLoading: boolean;
  /** no songs on the page at all */
  isEmpty: boolean;
  /** shown when `isEmpty` (the page's own empty state) */
  emptyState: ReactNode;
  search: TrackSearchState<unknown>;
  children: ReactNode;
}

/**
 * Body switch for the library song pages: nothing while the first load runs,
 * the empty state when there are no songs, the no-results notice when the
 * in-page search has no match, otherwise the song list.
 */
export function SongListBody({
  isLoading,
  isEmpty,
  emptyState,
  search,
  children,
}: SongListBodyProps) {
  if (isLoading) return null;
  if (isEmpty) return <>{emptyState}</>;
  if (search.matches && search.matches.length === 0) {
    return (
      <TrackSearchEmpty
        query={search.activeQuery}
        onClear={() => search.setQuery("")}
      />
    );
  }
  return <>{children}</>;
}

export default SongListBody;
