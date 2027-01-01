import type { ReactNode as Node } from "react";
import {
  HeartFill as HeartIcon,
  Download2Line as DownloadIcon,
} from "@mingcute/react";
import { ToggleSwitch as Switch } from "@/shared/ui";
import { PresetPills as Pills } from "@/shared/ui/PresetPills";
import { useTranslation as useTr } from "@/languages";
import {
  LocalFilesIcon as LocalIcon,
  useLocalLibraryStore as useLocalLibrary,
} from "@/features/library/local";
import { useSavedTracksStore as useSavedStore } from "@/features/library/saved";
import {
  formatStorageBytes as formatBytes,
  openDownloadsFolder as openDownloads,
  type StorageCategoryItem as CategoryItem,
} from "@/shared/utils/cacheManager";
import { SettingRow as Row, SettingSection as Section } from "../controls";
import { StorageSizeAction as SizeAction } from "./StorageSizeAction";
import { StorageFolderButton as FolderButton } from "./StorageFolderButton";
import { useSongEstimate as useEstimate } from "./StorageOverview";

const BYTES_PER_GB = 1024 * 1024 * 1024;
const LIMIT_STEPS = [2, 5, 20, 0];
const ICON_BADGE =
  "flex h-[36px] w-[36px] items-center justify-center rounded-control bg-fill text-text-secondary";
const CONTROL_ROW = "flex items-center gap-[12px]";
const LIKED_ICON_SIZE = 17;
const SHARED_ICON_SIZE = 17;
const LOCAL_ICON_SIZE = 18;
const CLOCK_FORMAT: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
};

type Translator = (
  key: string,
  vars?: Record<string, string | number>,
) => string;
type SavedStatus = ReturnType<typeof useSavedStore.getState>["status"];

function Badge({ children }: { children: Node }) {
  return <span className={ICON_BADGE}>{children}</span>;
}

/** the one-line status of the liked-songs download under its title */
function likedStatusText(
  enabled: boolean,
  status: SavedStatus,
  savedCount: number,
  tr: Translator,
): string {
  if (!enabled) return tr("settings.storage.liked_status.disabled");
  switch (status.phase) {
    case "saving":
      return tr("settings.storage.liked_status.saving", {
        count: status.pending,
      });
    case "starting":
      return tr("settings.storage.liked_status.starting");
    case "waiting": {
      const resumeAt = status.resumeAt ?? Date.now();
      return tr("settings.storage.liked_status.waiting", {
        time: new Date(resumeAt).toLocaleTimeString([], CLOCK_FORMAT),
      });
    }
    case "offline":
      return tr("settings.storage.liked_status.offline");
    case "limit":
      return tr("settings.storage.liked_status.limit", {
        count: status.pending,
      });
    case "disk":
      return tr("settings.storage.liked_status.disk");
    default:
      return tr("settings.storage.liked_desc", {
        songs: tr("common.songs", { count: savedCount }),
      });
  }
}

function removeSizeText(bytes: number, tr: Translator): string {
  return tr("settings.storage.remove_size", { size: formatBytes(bytes) });
}

export type StorageRemoveKind = "liked" | "local" | "shared";

export function StorageDownloadsSection({
  liked,
  local,
  shared,
  onRemove: remove,
  songBytes,
  searchQuery: query,
}: {
  songBytes: number;
  liked?: CategoryItem;
  local?: CategoryItem;
  shared?: CategoryItem;
  onRemove: (
    kind: StorageRemoveKind,
    bytes: number,
    action: () => Promise<unknown>,
  ) => void;
  searchQuery?: string;
}) {
  const { t: tr } = useTr();
  const likedOn = useSavedStore((state) => state.enabled);
  const limit = useSavedStore((state) => state.limitBytes);
  const likedState = useSavedStore((state) => state.status);
  const savedRecords = useSavedStore((state) => state.records);
  const toggleLiked = useSavedStore((state) => state.setEnabled);
  const changeLimit = useSavedStore((state) => state.setLimitBytes);
  const clearSaved = useSavedStore((state) => state.removeAll);
  const clearLocal = useLocalLibrary((state) => state.removeAll);
  const clearShared = useSavedStore((state) => state.removeShared);
  const sharedTotal = useSavedStore((state) => state.sharedCount);

  const limitEstimate = useEstimate(limit, songBytes);
  const savedTotal = savedRecords.length;
  const likedSize =
    savedTotal > 0
      ? savedRecords.reduce((sum, record) => sum + record.byteSize, 0)
      : (liked?.bytes ?? 0);
  const sharedSize = sharedTotal > 0 ? (shared?.bytes ?? 0) : 0;
  const localSize = local?.bytes ?? 0;
  const localTotal = local?.count ?? 0;
  const removeText = tr("settings.storage.remove");

  return (
    <Section
      label={tr("settings.storage.downloads_title")}
      action={
        <FolderButton
          label={tr("settings.storage.open_folder_short")}
          onOpen={() => void openDownloads()}
        />
      }
    >
      <Row
        icon={
          <Badge>
            <HeartIcon size={LIKED_ICON_SIZE} />
          </Badge>
        }
        title={tr("settings.storage.categories.liked")}
        description={likedStatusText(likedOn, likedState, savedTotal, tr)}
        explained
        titleKey="settings.storage.categories.liked"
        searchQuery={query}
        control={
          <div className={CONTROL_ROW}>
            <SizeAction
              bytes={likedSize}
              actionLabel={removeText}
              confirmLabel={removeSizeText(likedSize, tr)}
              disabled={likedSize === 0 && savedTotal === 0}
              onConfirm={() => remove("liked", likedSize, clearSaved)}
            />
            <Switch
              variant="rd"
              checked={likedOn}
              onChange={toggleLiked}
              ariaLabel={tr("settings.storage.liked_toggle")}
            />
          </div>
        }
      />

      {sharedTotal > 0 ? (
        <Row
          icon={
            <Badge>
              <DownloadIcon size={SHARED_ICON_SIZE} />
            </Badge>
          }
          title={tr("settings.storage.categories.shared")}
          description={tr("settings.storage.shared_desc", {
            songs: tr("common.songs", { count: sharedTotal }),
          })}
          explained
          titleKey="settings.storage.categories.shared"
          searchQuery={query}
          control={
            <SizeAction
              bytes={sharedSize}
              actionLabel={removeText}
              confirmLabel={removeSizeText(sharedSize, tr)}
              onConfirm={() => remove("shared", sharedSize, clearShared)}
            />
          }
        />
      ) : null}

      <Row
        icon={
          <Badge>
            <LocalIcon size={LOCAL_ICON_SIZE} />
          </Badge>
        }
        title={tr("settings.storage.categories.local")}
        description={
          localTotal > 0
            ? tr("settings.storage.local_desc", {
                songs: tr("common.songs", { count: localTotal }),
              })
            : tr("settings.storage.local_empty")
        }
        explained
        titleKey="settings.storage.categories.local"
        searchQuery={query}
        control={
          <SizeAction
            bytes={localSize}
            actionLabel={removeText}
            confirmLabel={removeSizeText(localSize, tr)}
            disabled={localTotal === 0}
            onConfirm={() => remove("local", localSize, clearLocal)}
          />
        }
      />

      <Row
        title={tr("settings.storage.downloads_limit")}
        description={
          limit > 0
            ? tr("settings.storage.downloads_limit_hint", {
                count: limitEstimate,
              })
            : tr("settings.storage.downloads_limit_unlimited")
        }
        explained
        titleKey="settings.storage.downloads_limit"
        searchQuery={query}
        control={
          <Pills
            ariaLabel={tr("settings.storage.downloads_limit")}
            size="md"
            fill={false}
            value={limit}
            onChange={changeLimit}
            disabled={!likedOn}
            options={LIMIT_STEPS.map((gb) => ({
              value: gb * BYTES_PER_GB,
              label: gb === 0 ? tr("settings.storage.no_limit") : `${gb} GB`,
            }))}
          />
        }
      />
    </Section>
  );
}
