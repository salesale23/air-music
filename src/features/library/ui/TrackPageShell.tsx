import type { ReactNode, RefObject } from "react";
import { ListPanel, overlayScrollbar } from "@/shared/ui";

export interface TrackPageShellProps {
  /** scrolling element measured by the virtualised list and list controls */
  scrollRef: RefObject<HTMLDivElement | null>;
  /** number of rows on the page; drives the overlay scrollbar visibility */
  itemCount: number;
  hero: ReactNode;
  children: ReactNode;
}

/**
 * Scrolling column for the song pages (local files, saved songs, cached songs):
 * a fixed hero strip on top and a list panel that fills the rest.
 */
export default function TrackPageShell({
  scrollRef,
  itemCount,
  hero,
  children,
}: TrackPageShellProps) {
  return (
    <div
      ref={scrollRef}
      data-no-window-drag
      {...overlayScrollbar(itemCount)}
      className="relative z-10 box-border flex h-full w-full min-h-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain pt-(--page-inset-top) pb-(--page-inset-bottom)"
    >
      <div className="shrink-0 px-[24px] pt-[16px]">{hero}</div>
      <ListPanel>{children}</ListPanel>
    </div>
  );
}
