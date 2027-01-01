import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Album2Line,
  CheckLine,
  EyeCloseLine,
  EyeLine,
  PlaylistLine,
} from "@mingcute/react";
import { useTranslation } from "@/languages";
import type { ProfileModuleType } from "@/shared/api";
import type { DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import { MIN_SAVED_ALBUMS } from "../../api/profileModules";
import AlbumPickerDialog from "./AlbumPickerDialog";
import PlaylistPickerDialog from "./PlaylistPickerDialog";

/** what the controls need from the owner's profile (see `useMyProfile`) */
export interface ModuleControlsSource {
  moduleInfo: (key: string) =>
    | {
        type: ProfileModuleType;
        settings: Record<string, unknown>;
        hidden: boolean;
        empty?: boolean;
      }
    | undefined;
  /** `show`: also move it out of the hidden section in the same save */
  updateSettings: (
    key: string,
    settings: Record<string, unknown>,
    show?: boolean,
  ) => void;
  toggleHidden: (key: string) => void;
  /** a module the owner tried to show before it was set up */
  setupRequest: string | null;
  clearSetupRequest: () => void;
  /** a picker closed: a module waiting for its setup where it was dropped goes back */
  cancelSetup?: () => void;
}

type ModuleInfo = NonNullable<ReturnType<ModuleControlsSource["moduleInfo"]>>;
type Translate = ReturnType<typeof useTranslation>["t"];

const RANGES = ["week", "month", "all"] as const;
const RANGED_TYPES: readonly ProfileModuleType[] = [
  "top_tracks",
  "top_artists",
];
/** the api's names for the saved-releases module, all filled by the album picker */
const ALBUM_PICKER_TYPES = new Set<string>(["saved", "saved_albums", "shelf"]);
const PLAYLIST_TYPE = "pinned_playlists";
const TWO_PLAYLISTS = 2;
const FOUR_PLAYLISTS = 4;

/** `show`: the module was being shown; the pick shows it too */
type Picker = {
  kind: "playlists" | "albums";
  key: string;
  selected: string[];
  show: boolean;
};

function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === "string");
}

function pickerFor(
  key: string,
  show: boolean,
  info: ModuleInfo | undefined,
): Picker | null {
  if (!info) return null;
  if (info.type === PLAYLIST_TYPE) {
    return {
      kind: "playlists",
      key,
      show,
      selected: idList(info.settings.playlistIds),
    };
  }
  if (ALBUM_PICKER_TYPES.has(info.type)) {
    return {
      kind: "albums",
      key,
      show,
      selected: idList(info.settings.albumIds),
    };
  }
  return null;
}

function checkSlot(on: boolean): ReactNode {
  return on ? <CheckLine size={14} /> : <span className="size-[14px]" />;
}

function rangeItems(
  source: ModuleControlsSource,
  key: string,
  info: ModuleInfo,
  t: Translate,
): DropdownMenuItem[] {
  return RANGES.map((range) => {
    const active = info.settings.range === range;
    return {
      id: `range-${range}`,
      label: t(`profile.menu.range_${range}`),
      icon: checkSlot(active),
      active,
      onClick: () => source.updateSettings(key, { range }),
    };
  });
}

function pickMenuItem(
  info: ModuleInfo,
  t: Translate,
  open: () => void,
): DropdownMenuItem {
  const forPlaylists = info.type === PLAYLIST_TYPE;
  return {
    id: forPlaylists ? "pick-playlists" : "pick-albums",
    label: forPlaylists
      ? t("profile.menu.pick_playlists")
      : t("profile.menu.pick_albums"),
    icon: forPlaylists ? <PlaylistLine size={14} /> : <Album2Line size={14} />,
    onClick: open,
  };
}

function visibilityItem(
  source: ModuleControlsSource,
  key: string,
  info: ModuleInfo,
  t: Translate,
): DropdownMenuItem {
  const hidden = info.hidden;
  return {
    id: "hide",
    label: hidden ? t("profile.menu.show") : t("profile.menu.hide"),
    icon: hidden ? <EyeLine size={14} /> : <EyeCloseLine size={14} />,
    onClick: () => source.toggleHidden(key),
  };
}

function buildCardMenu(
  source: ModuleControlsSource,
  key: string,
  info: ModuleInfo,
  t: Translate,
  openPicker: (key: string) => (() => void) | undefined,
): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [];
  if (RANGED_TYPES.includes(info.type)) {
    items.push(...rangeItems(source, key, info, t));
  }
  const pick = openPicker(key);
  if (pick) items.push(pickMenuItem(info, t, pick));
  if (!info.hidden || !info.empty) {
    items.push(visibilityItem(source, key, info, t));
  }
  return items;
}

/**
 * The owner's controls of each module card: the right-click menu (time range of the top lists,
 * the playlist and album pickers, hide or show) and the pickers' dialogs, which the caller renders
 * once. A module shown before it was set up opens its picker here, and the pick shows it.
 */
export function useModuleControls(source: ModuleControlsSource | null) {
  const { t } = useTranslation();
  const [picker, setPickerState] = useState<Picker | null>(null);
  // the last picker stays mounted after it closes, so its dialog can animate out; a new opening
  // remounts it (`opening`), so it starts fresh
  const [last, setLast] = useState<Picker | null>(null);
  const [opening, setOpening] = useState(0);

  const setPicker = useCallback((next: Picker | null) => {
    setPickerState(next);
    if (!next) return;
    setLast(next);
    setOpening((current) => current + 1);
  }, []);

  // the pickers call onPick before onClose, so a pick has already placed its module by now
  const cancelSetup = source?.cancelSetup;
  const closePicker = useCallback(() => {
    setPickerState(null);
    cancelSetup?.();
  }, [cancelSetup]);

  const pickerOf = useCallback(
    (key: string, show: boolean) =>
      pickerFor(key, show, source?.moduleInfo(key)),
    [source],
  );

  const configure = useCallback(
    (key: string) => {
      const next = pickerOf(key, false);
      if (!next) return undefined;
      return () => setPicker(next);
    },
    [pickerOf, setPicker],
  );

  // the owner tried to show a module that is not set up: its picker opens
  const request = source?.setupRequest ?? null;
  const clearRequest = source?.clearSetupRequest;
  useEffect(() => {
    if (!request) return;
    setPicker(pickerOf(request, true));
    clearRequest?.();
  }, [clearRequest, pickerOf, request, setPicker]);

  const cardMenu = useCallback(
    (key: string): DropdownMenuItem[] => {
      const info = source?.moduleInfo(key);
      if (!source || !info) return [];
      return buildCardMenu(source, key, info, t, configure);
    },
    [configure, source, t],
  );

  const open = picker !== null;
  const playlistDialog =
    source && last?.kind === "playlists" ? (
      <PlaylistPickerDialog
        key={opening}
        open={open}
        selected={last.selected}
        onClose={closePicker}
        onPick={(playlistIds) =>
          source.updateSettings(
            last.key,
            { playlistIds },
            last.show &&
              (playlistIds.length === TWO_PLAYLISTS ||
                playlistIds.length === FOUR_PLAYLISTS),
          )
        }
      />
    ) : null;
  const albumDialog =
    source && last?.kind === "albums" ? (
      <AlbumPickerDialog
        key={opening}
        open={open}
        selected={last.selected}
        onClose={closePicker}
        onPick={(albumIds) =>
          source.updateSettings(
            last.key,
            { albumIds },
            last.show && albumIds.length >= MIN_SAVED_ALBUMS,
          )
        }
      />
    ) : null;
  const dialogs: ReactNode = playlistDialog ?? albumDialog;

  return { cardMenu, onConfigure: configure, dialogs };
}
