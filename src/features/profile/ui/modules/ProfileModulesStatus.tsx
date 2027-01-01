import type { ReactNode as Node } from "react";
import {
  Refresh2Line as RefreshIcon,
  ServerLine as ServerIcon,
  UnlinkLine as UnlinkIcon,
} from "@mingcute/react";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import type { ProfileLoadStatus as LoadStatus } from "../../api/useMyProfile";
import { MODULE_SURFACE as CARD_SURFACE } from "./ModuleCard";
import {
  ModuleNotice as StatusNotice,
  ModuleNoticeButton as NoticeAction,
} from "./ModuleNotice";

const TRACK_SLOTS = [0, 1, 2];
const ALBUM_SLOTS = [0, 1, 2, 3];
const CHIP_WIDTHS = [96, 118, 84, 108];
const PLAYLIST_SLOTS = [0, 1];
const TILE_SKIN =
  "aspect-square w-full animate-pulse rounded-control bg-fill-hover";
const HEADING_SKELETON = "h-[18px] animate-pulse rounded-full bg-fill-hover";
const CARD_BASE = "flex flex-col gap-3 rounded-item p-3";
const TRACK_ROW_BOX = "flex animate-pulse items-center gap-2.5";
const TRACK_COVER_GHOST = "size-8 shrink-0 rounded-control bg-fill-hover";
const TRACK_TEXT_STACK = "flex flex-1 flex-col gap-1.5";
const TRACK_TITLE_GHOST = "h-[11px] rounded-full bg-fill-hover";
const TRACK_ARTIST_GHOST = "h-[9px] rounded-full bg-fill";
const GRID_LAYOUT = "grid grid-cols-2 items-start gap-3";
const COLUMN_STACK = "flex flex-col gap-3";
const TRACK_LIST_BOX = "flex flex-col gap-2";
const ALBUM_GRID = "grid grid-cols-4 gap-2";
const CHIP_ROW = "flex flex-wrap gap-1.5";
const CHIP_GHOST = "h-[36px] animate-pulse rounded-control bg-fill-hover";
const PLAYLIST_GRID = "grid grid-cols-2 p-2";
const STATUS_NOTICE_BOX = "rounded-item p-4";

function PlaceholderCard({
  children,
  className,
}: {
  children: Node;
  className?: string;
}) {
  return (
    <div className={cx(CARD_BASE, CARD_SURFACE, className)}>{children}</div>
  );
}

function HeadingGhost({ width }: { width: string }) {
  return <div className={cx(HEADING_SKELETON, width)} />;
}

function TrackRowGhost({ slot }: { slot: number }) {
  return (
    <div className={TRACK_ROW_BOX} style={{ animationDelay: `${slot * 80}ms` }}>
      <div className={TRACK_COVER_GHOST} />
      <div className={TRACK_TEXT_STACK}>
        <div
          className={TRACK_TITLE_GHOST}
          style={{ width: `${72 - slot * 11}%` }}
        />
        <div
          className={TRACK_ARTIST_GHOST}
          style={{ width: `${48 - slot * 6}%` }}
        />
      </div>
    </div>
  );
}

interface StatusProps {
  status: Exclude<LoadStatus, "ready">;
  onRetry?: () => void;
}

function GridSkeleton() {
  return (
    <div aria-busy className={GRID_LAYOUT}>
      {/* left column: track rows plus an album tile grid */}
      <div className={COLUMN_STACK}>
        <PlaceholderCard>
          <HeadingGhost width="w-[112px]" />
          <div className={TRACK_LIST_BOX}>
            {TRACK_SLOTS.map((slot) => (
              <TrackRowGhost key={slot} slot={slot} />
            ))}
          </div>
        </PlaceholderCard>

        <PlaceholderCard>
          <HeadingGhost width="w-[124px]" />
          <div className={ALBUM_GRID}>
            {ALBUM_SLOTS.map((slot) => (
              <div
                key={slot}
                className={TILE_SKIN}
                style={{ animationDelay: `${slot * 70}ms` }}
              />
            ))}
          </div>
        </PlaceholderCard>
      </div>

      {/* right column: artist chips plus playlist tiles */}
      <div className={COLUMN_STACK}>
        <PlaceholderCard>
          <HeadingGhost width="w-[104px]" />
          <div className={CHIP_ROW}>
            {CHIP_WIDTHS.map((width, slot) => (
              <div
                key={slot}
                className={CHIP_GHOST}
                style={{
                  width,
                  animationDelay: `${slot * 80}ms`,
                }}
              />
            ))}
          </div>
        </PlaceholderCard>

        <PlaceholderCard className={PLAYLIST_GRID}>
          {PLAYLIST_SLOTS.map((slot) => (
            <div
              key={slot}
              className={TILE_SKIN}
              style={{ animationDelay: `${(slot + 1) * 90}ms` }}
            />
          ))}
        </PlaceholderCard>
      </div>
    </div>
  );
}

/**
 * What stands in for the module grid while it cannot show: a skeleton of two columns while it
 * loads, or a card that says why it is not there (this server has no profiles yet, or loading
 * failed, with a retry).
 */
export function ProfileModulesStatus({ status, onRetry }: StatusProps) {
  const { t: tr } = useTr();

  if (status === "loading") return <GridSkeleton />;

  const serverMissing = status === "unavailable";
  const Glyph = serverMissing ? ServerIcon : UnlinkIcon;
  const titleKey = serverMissing
    ? "profile.status.unavailable"
    : "profile.status.failed";
  const hintKey = serverMissing
    ? "profile.status.unavailable_hint"
    : "profile.status.failed_hint";
  const retryButton = onRetry ? (
    <NoticeAction onClick={onRetry}>
      <RefreshIcon size={14} />
      {tr("profile.retry")}
    </NoticeAction>
  ) : undefined;

  return (
    <StatusNotice
      className={cx(STATUS_NOTICE_BOX, CARD_SURFACE)}
      icon={Glyph}
      title={tr(titleKey)}
      hint={tr(hintKey)}
      action={retryButton}
    />
  );
}
