import { memo, useCallback, type RefObject } from "react";
import { localFileId } from "@/shared/media/local";
import type { Track } from "@/shared/types";
import { useTranslation } from "@/languages";
import { useLocalLibraryStore } from "../store/localLibraryStore";
import { SongTrackRow } from "../../ui/SongTrackRow";
import {
  VirtualTrackList,
  type TrackListEntry,
} from "../../ui/VirtualTrackList";

interface LocalTrackRowProps {
  track: Track;
  queue: Track[];
  context: string;
  highlight?: string;
  top: number;
}

const LocalTrackRow = memo(function LocalTrackRow({
  track,
  queue,
  context,
  highlight,
  top,
}: LocalTrackRowProps) {
  const remove = useLocalLibraryStore((state) => state.remove);
  const removeFromDevice = useCallback(
    () => void remove([localFileId(track.id)]),
    [remove, track.id],
  );

  return (
    <SongTrackRow
      track={track}
      queue={queue}
      context={context}
      highlight={highlight}
      top={top}
      onRemoveFromDevice={removeFromDevice}
    />
  );
});

interface LocalTrackListProps {
  entries: TrackListEntry[];
  queue: Track[];
  highlight?: string;
  scrollRef: RefObject<HTMLDivElement | null>;
}

export default function LocalTrackList({
  entries,
  queue,
  highlight,
  scrollRef,
}: LocalTrackListProps) {
  const { t } = useTranslation();
  const context = t("library.local.title");

  return (
    <VirtualTrackList entries={entries} scrollRef={scrollRef}>
      {(entry, top) => (
        <LocalTrackRow
          track={entry.track}
          queue={queue}
          context={context}
          highlight={highlight}
          top={top}
        />
      )}
    </VirtualTrackList>
  );
}
