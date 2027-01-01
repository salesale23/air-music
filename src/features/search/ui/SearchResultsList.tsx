import { formatArtists } from "@/shared/api/track";
import { formatTrackLength } from "@/shared/utils/formatTime";
import { memo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import SongCardWithMenu from "@/features/player/ui/SongCardWithMenu";
import { useTranslation } from "@/languages";
import { ProfileAvatar } from "./ProfileAvatar";

export interface SearchResultsListProps {
  items: any[];
  isArtistSearchFilter: boolean;
  isPlaylistSearchFilter: boolean;
  isUserSearchFilter?: boolean;
  onPlayFromSearch: (track: any) => void;
  onNavigateItem: (item: any) => void;
  onScroll?: () => void;
  maskStyle?: React.CSSProperties;
  partialWarning?: string | null;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

const ROW_ESTIMATE = 64;
const ROW_GAP = 6;
const OVERSCAN_COUNT = 5;

interface RowOptions {
  artistFilter: boolean;
  playlistFilter: boolean;
  userFilter: boolean;
}

interface RowKind {
  isProfile: boolean;
  isArtist: boolean;
  isAlbumOrPlaylist: boolean;
}

function detectRowKind(entry: any, options: RowOptions): RowKind {
  const isProfile = options.userFilter || entry._type === "profile";
  const isArtist =
    !isProfile &&
    (options.artistFilter ||
      entry._type === "artist" ||
      entry.followers !== undefined);
  const isAlbumOrPlaylist =
    !isProfile &&
    (options.playlistFilter ||
      entry._type === "playlist" ||
      entry._type === "album");
  return { isProfile, isArtist, isAlbumOrPlaylist };
}

function profileSubtitle(entry: any): string {
  const handle = entry.username ? `@${entry.username}` : "";
  if (entry.username && entry.displayName) return handle;
  return entry.bio || handle;
}

export const SearchResultsList = memo(function SearchResultsList({
  items,
  isArtistSearchFilter,
  isPlaylistSearchFilter,
  isUserSearchFilter = false,
  onPlayFromSearch,
  onNavigateItem,
  onScroll,
  maskStyle,
  partialWarning,
  scrollRef,
}: SearchResultsListProps) {
  const { t } = useTranslation();
  const internalRef = useRef<HTMLDivElement>(null);
  const containerRef = scrollRef ?? internalRef;

  // 64px rows plus a 6px gap keep the virtual measurement aligned with cards
  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => containerRef.current,
    estimateSize: () => ROW_ESTIMATE,
    getItemKey: (index) => items[index]?.id || index,
    gap: ROW_GAP,
    overscan: OVERSCAN_COUNT,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      className="h-full overflow-y-auto px-[14px] pt-[8px] pb-[14px]"
      style={maskStyle}
    >
      <div
        className="relative w-full"
        style={{
          height: `${rowVirtualizer.getTotalSize()}px`,
        }}
      >
        {virtualRows.map((virtualRow) => {
          const entry = items[virtualRow.index];
          if (!entry) return null;

          const kind = detectRowKind(entry, {
            artistFilter: isArtistSearchFilter,
            playlistFilter: isPlaylistSearchFilter,
            userFilter: isUserSearchFilter,
          });
          const trackCount = entry.totalTracks ?? entry.total_tracks;
          const needsTrackCount =
            (entry.isAirPlaylist || kind.isAlbumOrPlaylist) &&
            trackCount !== undefined;
          const trackCountText = needsTrackCount
            ? `${trackCount} ${t("common.tracks")}`
            : "";

          let subtitle: string;
          if (kind.isProfile) {
            subtitle = profileSubtitle(entry);
          } else if (kind.isArtist && entry.followers) {
            subtitle = t("common.followers", {
              count: entry.followers.toLocaleString(),
            });
          } else if (entry.isAirPlaylist) {
            subtitle = [entry.owner || "", trackCountText]
              .filter(Boolean)
              .join(" · ");
          } else if (kind.isAlbumOrPlaylist && trackCount !== undefined) {
            subtitle = trackCountText;
          } else {
            subtitle =
              formatArtists(entry.artists as never) ||
              formatArtists(entry.artist as never) ||
              entry.owner ||
              "";
          }

          const durationMs = entry.durationMs ?? entry.duration_ms;
          const durationStr = durationMs ? formatTrackLength(durationMs) : "";
          const rowStyle: React.CSSProperties = {
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            transform: `translateY(${virtualRow.start}px)`,
          };

          return (
            <div
              key={virtualRow.key}
              ref={rowVirtualizer.measureElement}
              data-index={virtualRow.index}
              style={rowStyle}
            >
              {kind.isProfile ? (
                <button
                  type="button"
                  onClick={() => onNavigateItem(entry)}
                  className="flex h-[64px] w-full cursor-pointer items-center gap-[12px] rounded-item border-0 bg-transparent px-[8px] text-left transition-colors duration-150 hover:bg-fill-subtle active:scale-[0.99]"
                >
                  <ProfileAvatar
                    displayName={entry.displayName}
                    username={entry.username}
                    title={entry.title || entry.name}
                    avatarUrl={entry.coverUrl || entry.imageUrl}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-[2px] leading-tight">
                    <span className="truncate text-title font-[500] text-text-primary">
                      {entry.title || entry.name || entry.displayName || ""}
                    </span>
                    {subtitle ? (
                      <span className="truncate text-body text-text-secondary">
                        {subtitle}
                      </span>
                    ) : null}
                  </div>
                </button>
              ) : (
                <SongCardWithMenu
                  id={entry.id}
                  title={entry.title || entry.name || ""}
                  artistId={entry.artistId ?? entry.artist_id}
                  artistList={entry.artistList}
                  artists={subtitle}
                  coverUrl={entry.coverUrl || entry.imageUrl || ""}
                  explicit={entry.explicit}
                  imageShape={kind.isArtist ? "circle" : "square"}
                  duration={durationStr}
                  durationMs={durationMs}
                  searchType={entry._type}
                  showSource={entry._type === "track"}
                  sources={entry.sources}
                  totalTracks={trackCount}
                  onPlay={
                    entry._type === "track"
                      ? () => onPlayFromSearch(entry)
                      : () => onNavigateItem(entry)
                  }
                  onNavigate={() => onNavigateItem(entry)}
                />
              )}
            </div>
          );
        })}
      </div>
      {partialWarning ? (
        <div className="text-accent-tertiary text-caption px-[8px] py-[6px] mt-[6px]">
          {partialWarning}
        </div>
      ) : null}
    </div>
  );
});

export default SearchResultsList;
