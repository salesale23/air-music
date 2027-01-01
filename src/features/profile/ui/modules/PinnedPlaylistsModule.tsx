import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { useLocalPlaylistCoverUrl as useLocalCover } from "@/shared/storage/localPlaylistCovers";
import { formatPlaylistMeta as playlistMeta } from "../../lib/formatProfileStats";
import type { ProfilePlaylist as Playlist } from "../../model/types";
import { FadeImage as FadingImage } from "./FadeImage";
import { ModuleCard as TileCard } from "./ModuleCard";
import { useOpenPlaylist as usePlaylistOpener } from "./ProfileLinks";
import PinIcon from "~icons/basil/pin-solid";

const MAX_PINNED = 4;

const WIDE_TILE = "col-span-2 aspect-[2/1]";
const SQUARE_TILE = "aspect-square";
const TILE_SKIN =
  "relative isolate min-w-0 overflow-hidden rounded-control border-0 [clip-path:inset(0_round_var(--radius-control))] p-0 text-left text-white transition-transform duration-150";
const TILE_INTERACTIVE = "cursor-pointer active:scale-[0.98]";
const TILE_STATIC = "cursor-default";
const CAPTION_BOX =
  "absolute -inset-x-1 -bottom-1.5 flex flex-col gap-0.5 bg-gradient-to-t from-black/60 to-transparent px-3.5 pt-7 pb-4 backdrop-blur-[18px] [mask-image:linear-gradient(to_bottom,transparent,#000_40%)]";
const PIN_BADGE =
  "absolute top-1 left-1 flex size-8 items-center justify-center rounded-control bg-black/20 text-white/90 backdrop-blur-md";
const COVER_FILL = "absolute inset-0 size-full";
const TITLE_TEXT = "truncate text-lg font-[500]";
const META_TEXT = "truncate text-body font-[500] text-white/70";
const TILE_GRID = "grid grid-cols-2 gap-3 p-2";

function PlaylistButton({
  playlist: item,
  wide,
}: {
  playlist: Playlist;
  wide: boolean;
}) {
  const { t: tr } = useTr();
  const open = usePlaylistOpener(item);
  const localCover = useLocalCover(item.id);
  const meta = playlistMeta(item.trackCount, item.durationMs, tr);

  return (
    <button
      type="button"
      onClick={open ?? undefined}
      disabled={!open}
      className={cx(
        wide ? WIDE_TILE : SQUARE_TILE,
        TILE_SKIN,
        open ? TILE_INTERACTIVE : TILE_STATIC,
      )}
    >
      <FadingImage src={localCover ?? item.coverUrl} className={COVER_FILL} />
      <div className={CAPTION_BOX}>
        <span className={TITLE_TEXT}>{item.title}</span>
        <span className={META_TEXT}>{meta}</span>
      </div>
      <span className={PIN_BADGE}>
        <PinIcon width={18} height={18} />
      </span>
    </button>
  );
}

export function PinnedPlaylistsModule({
  playlists,
}: {
  playlists: Playlist[];
}) {
  const shown = playlists.slice(0, MAX_PINNED);
  // when the count is odd, make the final tile span both columns so it never sits alone
  const loneLast = shown.length % 2 === 1;

  return (
    <TileCard className={TILE_GRID}>
      {shown.map((item, index) => (
        <PlaylistButton
          key={item.id ?? `${item.title}-${index}`}
          playlist={item}
          wide={loneLast && index === shown.length - 1}
        />
      ))}
    </TileCard>
  );
}
