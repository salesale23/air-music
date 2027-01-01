import { memo, useRef } from "react";
import { CloseLine, Search3Line } from "@mingcute/react";
import SongCardWithMenu from "@/features/player/ui/SongCardWithMenu";
import { useTranslation } from "@/languages";
import { useSearchHistoryStore } from "../store/searchHistoryStore";
import { ProfileAvatar } from "./ProfileAvatar";
import { QUIET_INTERACTIVE_TEXT_CLASS } from "@/shared/ui/stateClasses";

export interface SearchHistoryListProps {
  onSelectQuery: (query: string) => void;
  onPlayTrack: (track: any) => void;
  onNavigateItem: (item: any) => void;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  maskStyle?: React.CSSProperties;
}

interface RemoveButtonProps {
  label: string;
  onRemove: () => void;
}

function RemoveHistoryButton({ label, onRemove }: RemoveButtonProps) {
  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onRemove();
  };
  const stopPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={stopPointer}
      onClick={handleClick}
      className="shrink-0 flex items-center justify-center w-[28px] h-[28px] rounded-[6px] text-text-tertiary group-hover:text-text-primary border-none bg-transparent cursor-pointer"
    >
      <CloseLine size={16} />
    </button>
  );
}

interface HistoryHeaderProps {
  title: string;
  clearLabel: string;
  onClear: () => void;
}

function HistoryHeader({ title, clearLabel, onClear }: HistoryHeaderProps) {
  const stopPointer = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
  };
  return (
    <div className="flex items-center justify-between px-[6px] pt-[4px] pb-[10px]">
      <span className="text-body font-medium text-text-secondary tracking-tight">
        {title}
      </span>
      <button
        type="button"
        onPointerDown={stopPointer}
        onClick={onClear}
        className={`text-caption ${QUIET_INTERACTIVE_TEXT_CLASS} transition-colors border-none bg-transparent cursor-pointer p-0 select-none`}
      >
        {clearLabel}
      </button>
    </div>
  );
}

export const SearchHistoryList = memo(function SearchHistoryList({
  onSelectQuery,
  onPlayTrack,
  onNavigateItem,
  scrollRef,
  onScroll,
  maskStyle,
}: SearchHistoryListProps) {
  const { t } = useTranslation();
  const internalRef = useRef<HTMLDivElement>(null);
  const containerRef = scrollRef ?? internalRef;

  const items = useSearchHistoryStore((state) => state.items);
  const clearHistory = useSearchHistoryStore((state) => state.clearHistory);
  const removeItem = useSearchHistoryStore((state) => state.removeItem);

  if (items.length === 0) return null;

  const removeLabel = t("common.remove");

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      className="max-h-[480px] overflow-y-auto px-[14px] pt-[8px] pb-[14px]"
      style={maskStyle}
    >
      <HistoryHeader
        title={t("common.recent_searches")}
        clearLabel={t("common.clear_recent")}
        onClear={clearHistory}
      />

      <div className="flex flex-col gap-[6px]">
        {items.map((item) => {
          const removeButton = (
            <RemoveHistoryButton
              label={removeLabel}
              onRemove={() => removeItem(item.id)}
            />
          );

          if (item.type === "query") {
            return (
              <div
                key={item.id}
                onClick={() => onSelectQuery(item.title)}
                className="group flex items-center w-full min-w-0 rounded-control hover:bg-border-alpha-14 cursor-pointer transition-colors select-none"
              >
                <div className="flex flex-1 items-center gap-[12px] min-w-0 pl-[12px] py-[9px]">
                  <span className="shrink-0 text-text-tertiary group-hover:text-text-primary transition-colors">
                    <Search3Line size={17} />
                  </span>
                  <span className="truncate text-[14.5px] font-[400] text-text-primary">
                    {item.title}
                  </span>
                </div>
                {removeButton}
              </div>
            );
          }

          const rounded = item.type === "artist" || item.type === "profile";
          const payload = item.itemData ?? item;

          return (
            <SongCardWithMenu
              key={item.id}
              id={item.id}
              title={item.title}
              artistId={payload?.artistId ?? payload?.artist_id}
              artistList={payload?.artistList}
              artists={item.subtitle || ""}
              coverUrl={item.coverUrl || ""}
              explicit={item.explicit}
              imageShape={rounded ? "circle" : "square"}
              icon={
                item.type === "profile" ? (
                  <ProfileAvatar
                    displayName={payload?.displayName}
                    username={payload?.username}
                    title={item.title}
                    avatarUrl={item.coverUrl}
                  />
                ) : undefined
              }
              duration={item.duration}
              durationMs={item.durationMs}
              searchType={item.type === "profile" ? undefined : item.type}
              totalTracks={payload?.totalTracks ?? payload?.total_tracks}
              onPlay={
                item.type === "track"
                  ? () => onPlayTrack(payload)
                  : () => onNavigateItem(payload)
              }
              onNavigate={() => onNavigateItem(payload)}
              trailingAction={removeButton}
            />
          );
        })}
      </div>
    </div>
  );
});

export default SearchHistoryList;
