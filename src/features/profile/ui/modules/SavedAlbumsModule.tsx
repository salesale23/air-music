import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import type { ProfileAlbum as Album } from "../../model/types";
import { FadeImage as FadingImage } from "./FadeImage";
import { ModuleCard as AlbumsCard } from "./ModuleCard";
import { useOpenAlbumProps as useAlbumOpen } from "./ProfileLinks";

const SAVED_ALBUMS_LIMIT = 4;

const SLOT_BOX =
  "relative aspect-square w-full overflow-hidden rounded-control bg-fill select-none";
const SLOT_INTERACTIVE =
  "cursor-pointer transition-[filter] duration-150 hover:brightness-110";
const SLOT_GRID = "m-0 grid grid-cols-4 list-none gap-2 p-0";
const SLOT_STATIC = "cursor-default";
const SLOT_COVER = "size-full bg-fill";

/** tooltip text: album title and artist, whichever of the two the album has */
function albumLabel(album: Album): string {
  return [album.title, album.artist]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" — ");
}

function AlbumSlot({ album }: { album: Album }) {
  const open = useAlbumOpen(album);

  return (
    <li
      {...open}
      title={albumLabel(album)}
      className={cx(SLOT_BOX, open ? SLOT_INTERACTIVE : SLOT_STATIC)}
    >
      {album.coverUrl ? (
        <FadingImage src={album.coverUrl} className={SLOT_COVER} />
      ) : null}
    </li>
  );
}

interface SavedAlbumsModuleProps {
  albums: Album[];
}

export function SavedAlbumsModule({ albums }: SavedAlbumsModuleProps) {
  const { t: tr } = useTr();
  const shown = albums.slice(0, SAVED_ALBUMS_LIMIT);

  return (
    <AlbumsCard title={tr("profile.saved_albums_title")}>
      <ul className={SLOT_GRID}>
        {shown.map((album, index) => (
          <AlbumSlot
            key={album.id ?? `${album.title}-${index}`}
            album={album}
          />
        ))}
      </ul>
    </AlbumsCard>
  );
}
