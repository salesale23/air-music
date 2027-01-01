import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Track } from "@/shared/types";

/** Height of one song card row in the library track lists. */
export const TRACK_ROW_HEIGHT = 64;

export interface TrackListEntry {
  track: Track;
  index: number;
}

/** Absolutely positioned slot a virtualised track row renders into. */
export function TrackRowFrame({
  top,
  children,
}: {
  top: number;
  children: ReactNode;
}) {
  return (
    <div
      className="absolute left-0 top-0 w-full"
      style={{ height: TRACK_ROW_HEIGHT, transform: `translateY(${top}px)` }}
    >
      {children}
    </div>
  );
}

/**
 * The 64px virtualised track list shared by the local, cached and saved-likes
 * pages. Measures its own offset for the scroll margin and hands each visible
 * entry to the caller's row renderer.
 */
export function VirtualTrackList<T extends TrackListEntry>({
  entries,
  scrollRef,
  children,
}: {
  entries: T[];
  scrollRef: RefObject<HTMLDivElement | null>;
  children: (entry: T, top: number) => ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    if (listRef.current) setScrollMargin(listRef.current.offsetTop);
  }, [entries.length]);

  const virtualizer = useVirtualizer({
    count: entries.length,
    scrollMargin,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => TRACK_ROW_HEIGHT,
    overscan: 20,
    getItemKey: (index) => entries[index]?.track.id ?? index,
  });

  return (
    <div
      ref={listRef}
      className="relative"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((row) => {
        const entry = entries[row.index];
        if (!entry) return null;
        return (
          <Fragment key={entry.track.id}>
            {children(entry, row.start - scrollMargin)}
          </Fragment>
        );
      })}
    </div>
  );
}
