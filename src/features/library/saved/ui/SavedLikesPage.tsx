import { useRef, type RefObject } from "react";
import { HeartLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { usePageBackdrop } from "@/shared/lib";
import type { Track } from "@/shared/types";
import { COVER_BACKDROP_IMAGE_CLASS, PAGE_ROOT_CLASS } from "@/shared/ui";
import { HeroTrackSearch } from "../../ui/TrackSearch";
import TrackListEmptyState from "../../ui/TrackListEmptyState";
import { SongListBody } from "../../ui/SongListBody";
import TrackPageShell from "../../ui/TrackPageShell";
import { TrackSortMenu } from "../../ui/TrackSort";
import { useTrackListControls } from "../../ui/useTrackListControls";
import { useLikesCover } from "../../hooks/useLikesCover";
import { useSavedTracks } from "../hooks/useSavedTracks";
import { SongCollectionHero } from "../../ui/SongCollectionHero";
import { SongTrackRow } from "../../ui/SongTrackRow";
import {
  VirtualTrackList,
  type TrackListEntry,
} from "../../ui/VirtualTrackList";

const PAGE_KEY = "saved-likes";
const SANS_FONT = { fontFamily: "var(--font-inter)" };

function SavedTrackList({
  entries,
  queue,
  context,
  highlight,
  scrollRef,
}: {
  entries: TrackListEntry[];
  queue: Track[];
  context: string;
  highlight?: string;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <VirtualTrackList entries={entries} scrollRef={scrollRef}>
      {(entry, top) => (
        <SongTrackRow
          track={entry.track}
          queue={queue}
          context={context}
          highlight={highlight}
          top={top}
          linkArtists
        />
      )}
    </VirtualTrackList>
  );
}

interface SavedTracksViewProps {
  pageKey: string;
  title: string;
  subtitle: string;
  cover: string;
  tracks: Track[];
  isLoading: boolean;
  emptyTitle: string;
  emptySubtitle: string;
}

export function SavedTracksView({
  pageKey,
  title,
  subtitle,
  cover,
  tracks,
  isLoading,
  emptyTitle,
  emptySubtitle,
}: SavedTracksViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  usePageBackdrop(cover || undefined, { blur: 56, dim: 0.22 });

  const { sort, search, entries, playAll, shuffle, submitSearch } =
    useTrackListControls(tracks, pageKey, title, scrollRef);
  const context = title;
  const empty = tracks.length === 0;

  return (
    <div className={PAGE_ROOT_CLASS}>
      <TrackPageShell
        scrollRef={scrollRef}
        itemCount={tracks.length}
        hero={
          <SongCollectionHero
            cover={
              <img
                src={cover}
                alt=""
                draggable={false}
                className={COVER_BACKDROP_IMAGE_CLASS}
              />
            }
            title={title}
            subtitle={subtitle}
            songCount={tracks.length}
            empty={empty}
            onPlayAll={playAll}
            onShuffle={shuffle}
            search={
              <HeroTrackSearch
                search={search}
                totalCount={tracks.length}
                onSubmit={submitSearch}
              />
            }
            sort={<TrackSortMenu sort={sort} disabled={tracks.length < 2} />}
          />
        }
      >
        <SongListBody
          isLoading={isLoading}
          isEmpty={empty}
          emptyState={
            <TrackListEmptyState
              style={SANS_FONT}
              icon={<HeartLine size={40} className="text-border-alpha-33" />}
              title={emptyTitle}
              subtitle={emptySubtitle}
            />
          }
          search={search}
        >
          <SavedTrackList
            entries={entries}
            queue={sort.sorted}
            context={context}
            highlight={search.activeQuery || undefined}
            scrollRef={scrollRef}
          />
        </SongListBody>
      </TrackPageShell>
    </div>
  );
}

export default function SavedLikesPage() {
  const { t } = useTranslation();
  const likesCover = useLikesCover();
  const { tracks, isLoading } = useSavedTracks();
  return (
    <SavedTracksView
      pageKey={PAGE_KEY}
      title={t("library.liked_songs")}
      subtitle={t("library.saved.subtitle")}
      cover={likesCover}
      tracks={tracks}
      isLoading={isLoading}
      emptyTitle={t("library.saved.empty_title")}
      emptySubtitle={t("library.saved.empty_subtitle")}
    />
  );
}
