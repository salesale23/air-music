import type { HTMLAttributes as HtmlAttrs, ReactNode as Node } from "react";
import { cn as cx } from "@/shared/lib";
import { CARD_TITLE_CLASS as CARD_TITLE } from "@/shared/ui";
import { useTranslation as useTr } from "@/languages";
import type {
  ProfileRange as Range,
  ProfileTrack as Track,
} from "../../model/types";
import { FadeImage as FadingImage } from "./FadeImage";
import {
  PRESSABLE_ROW as ROW_PRESSABLE,
  TRACK_ROW_CLASS as TRACK_ROW_BASE,
  TrackArtistsLink as RowArtistsLink,
  playTrackProps as playHandlers,
  useTrackContextMenu as useSongMenuFor,
} from "./ProfileLinks";

interface CardProps extends Omit<HtmlAttrs<HTMLElement>, "title"> {
  title?: Node;
  action?: Node;
}

export const MODULE_SURFACE =
  "bg-white not-dark:[--text-tertiary:rgb(0_0_0/0.58)] dark:bg-fill-subtle";

/** Text column next to the icon or cover of a profile module row. */
export const MODULE_TEXT_STACK_CLASS =
  "flex min-w-0 flex-1 flex-col gap-0.5 leading-tight";

/** Top-five track list inside a profile module card (recent, top tracks). */
export const MODULE_TRACK_LIST_CLASS =
  "m-0 -mb-1.5 flex list-none flex-col gap-0.5 p-0";

const SHELL_CLASS =
  "relative isolate flex min-w-0 flex-col gap-3 overflow-hidden rounded-item p-3";
const HEADER_ROW_CLASS =
  "relative z-10 flex min-w-0 items-baseline justify-between gap-3";
const HEADING_LINE_CLASS =
  "m-0 truncate text-xl font-[600] tracking-[-0.04em] text-text-primary/80";
const RANGE_LABEL_CLASS =
  "ml-2 text-label font-[500] tracking-normal text-text-tertiary";
const TRACK_TEXT_STACK = "flex min-w-0 flex-col gap-0.5 leading-tight";
const TRACK_ARTIST_LINE = "text-caption text-text-secondary";
const COVER_SHAPE = "size-8 shrink-0 rounded-control";
const COVER_EMPTY = "bg-fill-strong";
const ROW_MENU_OPEN = "bg-fill";
const ROW_COVER_SIZE = "size-10";
const ROW_TEXT_GROW = "flex-1";
const ROW_TITLE_SIZE = "text-title";
const ROW_ARTIST_SIZE = "text-body";

export function ModuleCard({
  title,
  action,
  className,
  children,
  ...rest
}: CardProps) {
  const hasHeader = Boolean(title || action);

  return (
    <section className={cx(SHELL_CLASS, MODULE_SURFACE, className)} {...rest}>
      {hasHeader ? (
        <header className={HEADER_ROW_CLASS}>
          {title ? <h3 className={HEADING_LINE_CLASS}>{title}</h3> : null}
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function RangedTitle({
  title,
  range,
}: {
  title: string;
  range?: Range;
}) {
  const { t: tr } = useTr();
  if (range === undefined) return <>{title}</>;
  return (
    <>
      {title}
      <span className={RANGE_LABEL_CLASS}>{tr(`profile.range_${range}`)}</span>
    </>
  );
}

export function TrackCover({
  src,
  className,
}: {
  src?: string;
  className?: string;
}) {
  const shape = cx(COVER_SHAPE, className);
  if (!src) {
    return <div aria-hidden className={cx(shape, COVER_EMPTY)} />;
  }
  return <FadingImage src={src} className={shape} />;
}

interface TrackTextProps {
  track: Track;
  className?: string;
  titleClassName?: string;
  artistClassName?: string;
}

export function TrackText({
  track,
  className,
  titleClassName,
  artistClassName,
}: TrackTextProps) {
  return (
    <div className={cx(TRACK_TEXT_STACK, className)}>
      <span className={cx(CARD_TITLE, titleClassName)}>{track.title}</span>
      <RowArtistsLink
        track={track}
        className={cx(TRACK_ARTIST_LINE, artistClassName)}
      />
    </div>
  );
}

interface TrackModuleRowProps<T extends Track> {
  track: T;
  /** complete list of the module, so playing one row queues the remaining tracks */
  queue: T[];
  /** rendered ahead of the cover, e.g. a rank number */
  leading?: Node;
  /** rendered after the text, e.g. the played-at time */
  trailing?: Node;
}

/** a playable row inside a profile module: artwork, title/artist, right-click song menu */
export function TrackModuleRow<T extends Track>({
  track,
  queue,
  leading,
  trailing,
}: TrackModuleRowProps<T>) {
  const play = playHandlers(track, queue);
  const contextMenu = useSongMenuFor(track);
  const rowClass = cx(
    TRACK_ROW_BASE,
    play && ROW_PRESSABLE,
    contextMenu.open && ROW_MENU_OPEN,
  );

  return (
    <li
      {...play}
      onContextMenu={contextMenu.onContextMenu}
      className={rowClass}
    >
      {leading}
      <TrackCover src={track.coverUrl} className={ROW_COVER_SIZE} />
      <TrackText
        track={track}
        className={ROW_TEXT_GROW}
        titleClassName={ROW_TITLE_SIZE}
        artistClassName={ROW_ARTIST_SIZE}
      />
      {trailing}
      {contextMenu.menu}
    </li>
  );
}
