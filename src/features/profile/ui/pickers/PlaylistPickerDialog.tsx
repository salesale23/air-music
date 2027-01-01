import { useEffect, useMemo, useState } from "react";
import { LockLine, PlaylistLine, SearchLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { api } from "@/shared/api";
import { useLocalPlaylistCovers } from "@/shared/storage/localPlaylistCovers";
import { usePlaylistVisibility } from "@/features/library/hooks/usePlaylistVisibility";
import Dialog from "@/shared/ui/Dialog";
import {
  DIALOG_BODY_CLASS,
  DIALOG_INTRO_CLASS,
  DIALOG_TITLE_CLASS,
  DialogActions,
  DialogButton,
} from "@/shared/ui";
import {
  Cover,
  PickerNote,
  PickerRow,
  PickerRowText,
  PickerShell,
  PickerTrailing,
  SkeletonRows,
  usePickerSelection,
} from "./pickerParts";

/** playlists one pinned module holds, as the api allows */
const MIN_PINNED = 2;
const MAX_PINNED = 4;
/** a search shows once there are more playlists than this */
const SEARCH_FROM = 8;
const SKELETON_COUNT = 4;

const EMPTY_DIALOG_BUTTON_CLASS = "!min-w-0 !flex-auto !px-[10px]";
const LOCK_TILE_CLASS = "flex size-6 shrink-0 items-center justify-center";

interface PickablePlaylist {
  id: string;
  title: string;
  isPublic: boolean;
  trackCount?: number;
  coverUrls?: string[];
}

interface PlaylistPickerDialogProps {
  open: boolean;
  /** the playlists pinned now, in order */
  selected: string[];
  onClose: () => void;
  onPick: (playlistIds: string[]) => void;
}

function validPinCount(count: number): boolean {
  return count === MIN_PINNED || count === MAX_PINNED;
}

/** Pictures kept on this PC sit in front of the playlist's regular cover. */
function withLocalCovers(
  playlists: PickablePlaylist[],
  localCovers: ReadonlyMap<string, string>,
  filter: string,
): PickablePlaylist[] {
  const items = playlists.map((playlist) => {
    const local = localCovers.get(playlist.id);
    if (!local) return playlist;
    return { ...playlist, coverUrls: [local, ...(playlist.coverUrls ?? [])] };
  });
  const wanted = filter.trim().toLowerCase();
  if (!wanted) return items;
  return items.filter((playlist) =>
    playlist.title.toLowerCase().includes(wanted),
  );
}

function playlistsSwapKey(
  playlists: PickablePlaylist[] | null,
  shownCount: number,
): string {
  if (playlists === null) return "loading";
  return `ready:${playlists.length === 0}:${shownCount === 0}`;
}

function PlaylistRows({
  playlists,
  shown,
  picked,
  onToggle,
}: {
  playlists: PickablePlaylist[] | null;
  shown: PickablePlaylist[];
  picked: string[];
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();

  if (playlists === null) return <SkeletonRows count={SKELETON_COUNT} />;
  if (playlists.length === 0) {
    return (
      <PickerNote
        icon={<PlaylistLine size={18} />}
        text={t("profile.picker.playlists_none")}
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

  const subtitleOf = (playlist: PickablePlaylist, empty: boolean) => {
    if (empty) return t("profile.picker.playlist_empty");
    const tracks = t("profile.tracks", { count: playlist.trackCount ?? 0 });
    if (playlist.isPublic) return tracks;
    return `${t("profile.picker.playlist_private")} · ${tracks}`;
  };

  return (
    <>
      {shown.map((playlist) => {
        const index = picked.indexOf(playlist.id);
        const unpicked = index < 0;
        const full = unpicked && picked.length >= MAX_PINNED;
        const empty = unpicked && playlist.trackCount === 0;
        const trailing = empty ? (
          <span className={LOCK_TILE_CLASS}>
            <LockLine size={16} className="text-text-tertiary" />
          </span>
        ) : (
          <PickerTrailing index={index} />
        );
        return (
          <PickerRow
            key={playlist.id}
            disabled={full || empty}
            selected={index >= 0}
            onClick={() => onToggle(playlist.id)}
            cover={
              <Cover
                url={playlist.coverUrls?.[0]}
                icon={<PlaylistLine size={18} />}
              />
            }
            title={playlist.title}
            subtitle={subtitleOf(playlist, empty)}
            trailing={trailing}
          />
        );
      })}
    </>
  );
}

function PublishPrivateDialog({
  open,
  publishing,
  playlists,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  publishing: boolean;
  playlists: PickablePlaylist[];
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const cancelButton = t("common.cancel");
  const confirmButton = t("profile.picker.publish_confirm");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next && !publishing ? onCancel() : undefined)}
      maxWidth={400}
      zIndex={270}
    >
      <div className={DIALOG_BODY_CLASS} role="alertdialog">
        <h2 className={DIALOG_TITLE_CLASS}>
          {t("profile.picker.publish_title")}
        </h2>
        <p className={DIALOG_INTRO_CLASS}>{t("profile.picker.publish_body")}</p>
        <ul className="m-0 mt-[14px] flex list-none flex-col gap-1.5 p-0">
          {playlists.map((playlist) => (
            <li
              key={playlist.id}
              className="flex items-center gap-3 rounded-item bg-fill p-1.5"
            >
              <Cover
                url={playlist.coverUrls?.[0]}
                icon={<PlaylistLine size={18} />}
                size={48}
              />
              <PickerRowText
                title={playlist.title}
                subtitle={t("profile.tracks", {
                  count: playlist.trackCount ?? 0,
                })}
              />
              <span className="flex size-12 shrink-0 items-center justify-center">
                <LockLine size={16} className="text-text-tertiary" />
              </span>
            </li>
          ))}
        </ul>
        <DialogActions className="mt-[20px] !flex-nowrap">
          <DialogButton
            type="button"
            className={EMPTY_DIALOG_BUTTON_CLASS}
            disabled={publishing}
            onClick={onCancel}
          >
            {cancelButton}
          </DialogButton>
          <DialogButton
            type="button"
            variant="primary"
            className={EMPTY_DIALOG_BUTTON_CLASS}
            disabled={publishing}
            onClick={onConfirm}
          >
            {confirmButton}
          </DialogButton>
        </DialogActions>
      </div>
    </Dialog>
  );
}

export default function PlaylistPickerDialog({
  open,
  selected,
  onClose,
  onPick,
}: PlaylistPickerDialogProps) {
  const { t } = useTranslation();
  const [playlists, setPlaylists] = useState<PickablePlaylist[] | null>(null);
  const { picked, toggle } = usePickerSelection(selected, MAX_PINNED);
  const [filter, setFilter] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const { changeVisibility } = usePlaylistVisibility();
  const localCovers = useLocalPlaylistCovers();

  // mounted per opening (see the caller), so the selection starts from selected each time
  useEffect(() => {
    if (!open) return;
    api
      .listPlaylists()
      .then((answer) => setPlaylists(answer.items))
      .catch(() => setPlaylists([]));
  }, [open]);

  const shown = useMemo(
    () => withLocalCovers(playlists ?? [], localCovers, filter),
    [filter, localCovers, playlists],
  );

  const isValidCount = validPinCount(picked.length);

  const privatePicked = useMemo(() => {
    const byId = new Map(
      (playlists ?? []).map((playlist) => [playlist.id, playlist]),
    );
    return picked
      .map((id) => byId.get(id))
      .filter(
        (playlist): playlist is PickablePlaylist =>
          playlist !== undefined && !playlist.isPublic,
      );
  }, [picked, playlists]);

  const finish = () => {
    onPick(picked);
    onClose();
  };

  const publishAndFinish = async () => {
    setPublishing(true);
    const results = await Promise.all(
      privatePicked.map((playlist) =>
        changeVisibility(playlist.id, true, { quiet: true }),
      ),
    );
    setPublishing(false);
    setConfirming(false);
    if (results.every(Boolean)) finish();
  };

  const search =
    playlists && playlists.length > SEARCH_FROM
      ? {
          value: filter,
          onChange: setFilter,
          placeholder: t("common.search"),
        }
      : null;

  return (
    <>
      <PickerShell
        open={open}
        onClose={onClose}
        title={t("profile.picker.playlists_title")}
        description={t("profile.picker.playlists_hint", {
          min: MIN_PINNED,
          count: MAX_PINNED,
        })}
        count={picked.length}
        max={MAX_PINNED}
        countActive={isValidCount}
        search={search}
        swapKey={playlistsSwapKey(playlists, shown.length)}
        confirmLabel={t("profile.picker.pin")}
        confirmDisabled={!isValidCount}
        onConfirm={() =>
          privatePicked.length > 0 ? setConfirming(true) : finish()
        }
      >
        <PlaylistRows
          playlists={playlists}
          shown={shown}
          picked={picked}
          onToggle={toggle}
        />
      </PickerShell>
      <PublishPrivateDialog
        open={confirming}
        publishing={publishing}
        playlists={privatePicked}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void publishAndFinish()}
      />
    </>
  );
}
