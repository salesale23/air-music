import type { RefObject } from "react";
import type { Track } from "@/shared/types";
import { useTranslation } from "@/languages";
import { SongTrackRow } from "../../ui/SongTrackRow";
import {
  VirtualTrackList,
  type TrackListEntry,
} from "../../ui/VirtualTrackList";

export default function CachedTrackList({
  entries,
  queue,
  highlight,
  scrollRef,
}: {
  entries: TrackListEntry[];
  queue: Track[];
  highlight?: string;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useTranslation();
  const context = t("library.cached.title");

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
