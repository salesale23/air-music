import {
  useState as useS,
  type ComponentType as ComponentKind,
  type ReactNode as Node,
} from "react";
import {
  Album2Line as AlbumIcon,
  HeadphoneLine as HeadphoneIcon,
  MicLine as MicIcon,
  Music2Line as MusicIcon,
  PlaylistLine as PlaylistIcon,
  Refresh2Line as RefreshIcon,
  TimeLine as ClockIcon,
} from "@mingcute/react";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import type { ProfilePlaceholderType as PlaceholderKind } from "../../model/types";
import { ModuleCard as CardShell } from "./ModuleCard";
import {
  ModuleNotice as NoticeBanner,
  ModuleNoticeButton as NoticeButton,
} from "./ModuleNotice";

/** card title for every api module kind, matching the title on the full card */
export const MODULE_TITLE_KEY: Record<PlaceholderKind, string> = {
  top_tracks: "profile.top_tracks",
  top_artists: "profile.top_artists",
  recent_tracks: "profile.recent",
  pinned_playlists: "profile.pinned_title",
  saved: "profile.saved_albums_title",
  saved_albums: "profile.saved_albums_title",
  shelf: "profile.saved_albums_title",
  now_playing: "profile.now_playing_title",
};

type IconType = ComponentKind<{ size?: number; className?: string }>;

/** per-kind content for an empty card: artwork, message line, and owner action */
const EMPTY_LOOKUPS: Record<PlaceholderKind, { icon: IconType; key: string }> =
  {
    top_tracks: { icon: MusicIcon, key: "top_tracks" },
    top_artists: { icon: MicIcon, key: "top_artists" },
    recent_tracks: { icon: ClockIcon, key: "recent_tracks" },
    pinned_playlists: { icon: PlaylistIcon, key: "pinned_playlists" },
    saved: { icon: AlbumIcon, key: "saved_albums" },
    saved_albums: { icon: AlbumIcon, key: "saved_albums" },
    shelf: { icon: AlbumIcon, key: "saved_albums" },
    now_playing: { icon: HeadphoneIcon, key: "now_playing" },
  };

interface PlaceholderProps {
  type: PlaceholderKind;
  state: "empty" | "unavailable";
  /** reloads the card; shown when loading failed */
  onRetry?: () => Promise<void> | void;
  /** opens the picker that fills this card (lyrics or playlists) */
  onConfigure?: () => void;
}

/** retry pill: arrow spins while busy and stays disabled until its reload finishes */
function RetryPill({ onRetry }: { onRetry: () => Promise<void> | void }) {
  const { t: tr } = useTr();
  const [busy, setBusy] = useS(false);

  const retry = async () => {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  };

  return (
    <NoticeButton disabled={busy} onClick={retry}>
      <RefreshIcon
        size={14}
        className={cx("shrink-0", busy && "animate-spin")}
      />
      {tr("profile.retry")}
    </NoticeButton>
  );
}

/** primary pill launching the picker for this kind of card */
function ConfigurePill({
  kind,
  onConfigure,
}: {
  kind: string;
  onConfigure: () => void;
}) {
  const { t: tr } = useTr();
  return (
    <NoticeButton primary onClick={onConfigure}>
      {tr(`profile.empty.${kind}_action`)}
    </NoticeButton>
  );
}

/**
 * A module the owner placed that has nothing to show: an empty state with the module's own art,
 * what will appear here and, where the owner fills it by hand, the button that does; or, when its
 * data could not be read, the reason and a retry. Visitors never get these cards.
 */
export function PlaceholderModule({
  type,
  state,
  onRetry,
  onConfigure,
}: PlaceholderProps) {
  const { t: tr } = useTr();
  const isUnavailable = state === "unavailable";
  const details = EMPTY_LOOKUPS[type] as
    (typeof EMPTY_LOOKUPS)[PlaceholderKind] | undefined;
  if (!details) return null;
  const { icon: EmptyArt, key } = details;

  let action: Node = null;
  if (isUnavailable) {
    if (onRetry) action = <RetryPill onRetry={onRetry} />;
  } else if (onConfigure) {
    action = <ConfigurePill kind={key} onConfigure={onConfigure} />;
  }

  const title = isUnavailable
    ? tr("profile.module_unavailable")
    : tr(`profile.empty.${key}`);
  const hint = isUnavailable
    ? tr("profile.module_unavailable_hint")
    : tr(`profile.empty.${key}_hint`);

  return (
    <CardShell title={tr(MODULE_TITLE_KEY[type])}>
      <NoticeBanner
        className="py-1"
        decorativeIcon
        muted={isUnavailable}
        icon={isUnavailable ? HeadphoneIcon : EmptyArt}
        title={title}
        hint={hint}
        action={action}
      />
    </CardShell>
  );
}
