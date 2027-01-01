import { useEffect, useMemo, useState } from "react";
import { Album2Line, SearchLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { api } from "@/shared/api";
import {
  Cover,
  PickerNote,
  PickerRow,
  PickerShell,
  PickerTrailing,
  SkeletonRows,
  usePickerSelection,
} from "./pickerParts";
import { MAX_SAVED_ALBUMS, MIN_SAVED_ALBUMS } from "../../api/profileModules";

const SEARCH_FROM = 8;
const SKELETON_COUNT = 4;

interface PickableAlbum {
  id: string;
  title: string;
  artist: string;
  coverUrl?: string;
}

/** the parts of a saved album entry the picker lists */
interface SavedAlbumEntry {
  id: string;
  snapshot: {
    title: string;
    author?: string;
    cover?: { url: string };
  } | null;
}

interface AlbumPickerDialogProps {
  open: boolean;
  selected: string[];
  onClose: () => void;
  onPick: (albumIds: string[]) => void;
}

function pickableAlbums(entries: SavedAlbumEntry[]): PickableAlbum[] {
  return entries.flatMap((entry) => {
    const snapshot = entry.snapshot;
    if (!snapshot) return [];
    return [
      {
        id: entry.id,
        title: snapshot.title,
        artist: snapshot.author ?? "",
        coverUrl: snapshot.cover?.url,
      },
    ];
  });
}

function albumsMatching(
  albums: PickableAlbum[] | null,
  filter: string,
): PickableAlbum[] {
  const list = albums ?? [];
  const wanted = filter.trim().toLowerCase();
  if (!wanted) return list;
  const matches = (text: string) => text.toLowerCase().includes(wanted);
  return list.filter((album) => matches(album.title) || matches(album.artist));
}

function albumsSwapKey(
  albums: PickableAlbum[] | null,
  shownCount: number,
): string {
  if (albums === null) return "loading";
  return `ready:${albums.length === 0}:${shownCount === 0}`;
}

function AlbumRows({
  albums,
  shown,
  picked,
  onToggle,
}: {
  albums: PickableAlbum[] | null;
  shown: PickableAlbum[];
  picked: string[];
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();

  if (albums === null) return <SkeletonRows count={SKELETON_COUNT} />;
  if (albums.length === 0) {
    return (
      <PickerNote
        icon={<Album2Line size={18} />}
        text={t("profile.picker.albums_none")}
      />
    );
  }
  if (shown.length === 0) {
    return (
      <PickerNote
        icon={<SearchLine size={18} />}
        text={t("common.no_results")}
      />
    );
  }

  return (
    <>
      {shown.map((album) => {
        const index = picked.indexOf(album.id);
        const full = index < 0 && picked.length >= MAX_SAVED_ALBUMS;
        return (
          <PickerRow
            key={album.id}
            disabled={full}
            selected={index >= 0}
            onClick={() => onToggle(album.id)}
            cover={
              <Cover url={album.coverUrl} icon={<Album2Line size={18} />} />
            }
            title={album.title}
            subtitle={album.artist}
            trailing={<PickerTrailing index={index} />}
          />
        );
      })}
    </>
  );
}

export default function AlbumPickerDialog({
  open,
  selected,
  onClose,
  onPick,
}: AlbumPickerDialogProps) {
  const { t } = useTranslation();
  const [albums, setAlbums] = useState<PickableAlbum[] | null>(null);
  const { picked, setPicked, toggle } = usePickerSelection(
    selected,
    MAX_SAVED_ALBUMS,
  );
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!open) return;
    api
      .listSavedCollections("albums")
      .then((answer) => {
        const items = pickableAlbums(answer.items);
        setAlbums(items);
        const validIds = new Set(items.map((album) => album.id));
        setPicked((prev) => prev.filter((id) => validIds.has(id)));
      })
      .catch(() => setAlbums([]));
  }, [open, setPicked]);

  const shown = useMemo(() => albumsMatching(albums, filter), [albums, filter]);
  const search =
    albums && albums.length > SEARCH_FROM
      ? {
          value: filter,
          onChange: setFilter,
          placeholder: t("common.search"),
        }
      : null;
  const finish = () => {
    onPick(picked);
    onClose();
  };

  return (
    <PickerShell
      open={open}
      onClose={onClose}
      title={t("profile.picker.albums_title")}
      description={t("profile.picker.albums_hint", {
        min: MIN_SAVED_ALBUMS,
        count: MAX_SAVED_ALBUMS,
      })}
      count={picked.length}
      max={MAX_SAVED_ALBUMS}
      countActive={picked.length >= MIN_SAVED_ALBUMS}
      search={search}
      swapKey={albumsSwapKey(albums, shown.length)}
      confirmLabel={t("profile.picker.save_albums")}
      confirmDisabled={picked.length < MIN_SAVED_ALBUMS}
      onConfirm={finish}
    >
      <AlbumRows
        albums={albums}
        shown={shown}
        picked={picked}
        onToggle={toggle}
      />
    </PickerShell>
  );
}
