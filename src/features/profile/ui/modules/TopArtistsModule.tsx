import { useState as useS } from "react";
import {
  sizedAvatarUrl as avatarUrlAt,
  useArtistAvatar as useAvatarFor,
} from "@/features/artist";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { CARD_TITLE_CLASS as CARD_TITLE } from "@/shared/ui";
import type {
  ProfileArtist as Artist,
  ProfileRange as Range,
} from "../../model/types";
import { FadeImage as FadingImage } from "./FadeImage";
import {
  ModuleCard as ArtistCardShell,
  RangedTitle as PeriodTitle,
} from "./ModuleCard";
import { useOpenArtistProps as useArtistOpen } from "./ProfileLinks";

const BUBBLE_SIZE_PX = 192;
const MAX_ARTISTS = 5;

const BUBBLE_FADE = "transition-[opacity,filter] duration-200 ease-out";
const BUBBLE_BASE = "shrink-0 rounded-full";
const CLUSTER_BOX =
  "pointer-events-none absolute -top-2 -right-12 flex flex-col items-start [mask-image:linear-gradient(to_right,#000_55%,rgb(0_0_0/0.55))] dark:[mask-image:linear-gradient(to_right,#000_15%,rgb(0_0_0/0.3))]";
const CHIP_SKIN =
  "relative z-10 flex min-w-0 items-center gap-1.5 rounded-item bg-[rgb(240_240_243/0.9)] backdrop-blur-md px-2 py-1 dark:bg-fill";
const CHIP_INTERACTIVE =
  "cursor-pointer transition-[background-color,transform] duration-150 ease-out hover:bg-[#e4e4e9] dark:hover:bg-fill-strong active:scale-[0.97]";
const RANK_TEXT = "shrink-0 text-heading text-text-primary tabular-nums";
const CHIP_LIST_BOX =
  "relative z-10 m-0 flex max-w-[75%] list-none flex-wrap gap-1.5 p-0";
const LINE_BOX = "flex gap-3";
const SECOND_LINE_SHIFT = "-mt-2.5 ml-11";
const BUBBLE_LG = "size-[84px]";
const BUBBLE_MD = "size-[92px]";
const BUBBLE_SM = "size-7";

/** resolved avatar url, or a pending flag while the lookup is still in flight */
function useBubbleImage(artist: Artist): {
  url?: string;
  pending: boolean;
} {
  const avatar = useAvatarFor(artist.id);
  if (avatar) {
    return { url: avatarUrlAt(avatar, BUBBLE_SIZE_PX), pending: false };
  }
  if (avatar === null) return { url: artist.imageUrl, pending: false };
  return { url: undefined, pending: Boolean(artist.id) };
}

function AvatarBubble({
  artist,
  diameter,
  className,
}: {
  artist: Artist;
  diameter: string;
  className?: string;
}) {
  const { url, pending } = useBubbleImage(artist);
  return (
    <FadingImage
      src={url}
      pending={pending}
      className={cx(BUBBLE_BASE, diameter, className)}
    />
  );
}

/** the hovered artist lights up, every other bubble dims and loses its colour */
function bubbleFilter(index: number, active: number | null): string {
  if (active === null) return "";
  return index === active ? "brightness-110" : "opacity-50 saturate-50";
}

interface BubbleLineProps {
  artists: Artist[];
  from: number;
  to: number;
  diameter: string;
  active: number | null;
  className?: string;
}

function BubbleLine({
  artists,
  from,
  to,
  diameter,
  active,
  className,
}: BubbleLineProps) {
  return (
    <div className={cx(LINE_BOX, className)}>
      {artists.slice(from, to).map((artist, offset) => (
        <AvatarBubble
          key={artist.name}
          artist={artist}
          diameter={diameter}
          className={cx(BUBBLE_FADE, bubbleFilter(from + offset, active))}
        />
      ))}
    </div>
  );
}

/** two rows of oversized avatars bleeding off the card's top right corner, behind the chips */
function BubbleBackdrop({
  artists,
  active,
}: {
  artists: Artist[];
  active: number | null;
}) {
  return (
    <div aria-hidden className={CLUSTER_BOX}>
      <BubbleLine
        artists={artists}
        from={0}
        to={3}
        diameter={BUBBLE_LG}
        active={active}
      />
      <BubbleLine
        artists={artists}
        from={3}
        to={5}
        diameter={BUBBLE_MD}
        active={active}
        className={SECOND_LINE_SHIFT}
      />
    </div>
  );
}

function ArtistChip({
  artist,
  rank,
  onHover,
}: {
  artist: Artist;
  rank: number;
  onHover: (hovering: boolean) => void;
}) {
  const open = useArtistOpen(artist);
  return (
    <li
      {...open}
      onPointerEnter={open ? () => onHover(true) : undefined}
      onPointerLeave={open ? () => onHover(false) : undefined}
      className={cx(CHIP_SKIN, open ? CHIP_INTERACTIVE : false)}
    >
      <span className={RANK_TEXT}>{rank}</span>
      <AvatarBubble artist={artist} diameter={BUBBLE_SM} />
      <span className={CARD_TITLE}>{artist.name}</span>
    </li>
  );
}

export function TopArtistsModule({
  artists,
  range,
}: {
  artists: Artist[];
  range?: Range;
}) {
  const { t: tr } = useTr();
  const top = artists.slice(0, MAX_ARTISTS);
  const [active, setActive] = useS<number | null>(null);

  const hover = (index: number, hovering: boolean) => {
    setActive((current) => {
      if (hovering) return index;
      return current === index ? null : current;
    });
  };

  return (
    <ArtistCardShell
      title={<PeriodTitle title={tr("profile.top_artists")} range={range} />}
    >
      <BubbleBackdrop artists={top} active={active} />
      <ol className={CHIP_LIST_BOX}>
        {top.map((artist, index) => (
          <ArtistChip
            key={artist.name}
            artist={artist}
            rank={index + 1}
            onHover={(isOver) => hover(index, isOver)}
          />
        ))}
      </ol>
    </ArtistCardShell>
  );
}
