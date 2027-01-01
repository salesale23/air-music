import { memo, useEffect, useState } from "react";
import { PingpongFill, PingpongLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { formatTrackLength } from "@/shared/utils/formatTime";
import { playerEngine } from "../engine/playerEngine";
import type { HoldingPickResult } from "../engine/holdingPattern";
import {
  getHoldingRegion,
  useHoldingPatternStore,
} from "../store/holdingPatternStore";
import { usePlayerState } from "../hooks/usePlayerState";
import {
  PICKER_CHIP_CLASS,
  PICKER_CHIP_IDLE_CLASS,
  PICKER_HINT_CLASS,
  PLAYER_PICKER_ROOT_CLASS,
} from "./pickerClasses";

type HoldingIssue = Exclude<HoldingPickResult, "ok">;

const ACTIVE_CHIP_CLASS = "bg-accent-brand text-white";
const MESSAGE_KEYS: Record<HoldingIssue, string> = {
  "no-track": "player.holding_pattern_no_track",
  "track-too-short": "player.holding_pattern_too_short",
  "no-start": "player.holding_pattern_start_first",
  "end-too-early": "player.holding_pattern_end_too_early",
};

// Tailwind reads these letters straight from the source, so each badge stays a full class
const BADGE_CLASS =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[11px] font-[700]";
const BADGE_START_CLASS = "before:content-['A']";
const BADGE_END_CLASS = "before:content-['B']";
const DISABLED_CHIP_CLASS = "disabled:pointer-events-none disabled:opacity-40";

const HEADER_CLASS = "flex items-center gap-2";
const LIST_CLASS = "flex flex-col gap-2";
const ROW_CLASS = "flex items-center gap-2";
const TITLE_CLASS = "text-[13px] font-[600]";
const RANGE_BASE_CLASS = "ml-auto text-[12px] font-[600] tabular-nums";
const RANGE_ACTIVE_CLASS = "text-accent-brand-text dark:text-accent-brand";
const RANGE_IDLE_CLASS = "text-text-secondary";
const HINT_CLASS = cn(PICKER_HINT_CLASS, "m-0");
const POINT_TEXT_CLASS = "flex min-w-0 flex-1 flex-col";
const POINT_TITLE_CLASS = "text-[12px] font-[600]";
const POINT_VALUE_CLASS = "text-[11px] tabular-nums text-text-tertiary";
const MESSAGE_CLASS = "text-[11px] text-red-500";

const POINT_CHIP_CLASS = cn(
  PICKER_CHIP_CLASS,
  PICKER_CHIP_IDLE_CLASS,
  "shrink-0 px-2.5",
  DISABLED_CHIP_CLASS,
);
const CLEAR_CHIP_CLASS = cn(
  PICKER_CHIP_CLASS,
  PICKER_CHIP_IDLE_CLASS,
  "w-full",
);

function loopChipClass(active: boolean): string {
  return cn(
    PICKER_CHIP_CLASS,
    active ? ACTIVE_CHIP_CLASS : PICKER_CHIP_IDLE_CLASS,
    "w-full",
    DISABLED_CHIP_CLASS,
  );
}

/** One of the two loop points: its letter badge, the stored time and the button that sets it. */
function PointRow({
  badgeClass,
  title,
  value,
  actionLabel,
  chosen,
  disabled,
  onPick,
}: {
  badgeClass: string;
  title: string;
  value: string;
  actionLabel: string;
  chosen: boolean;
  disabled: boolean;
  onPick: () => void;
}) {
  return (
    <div className={ROW_CLASS}>
      <span
        aria-hidden="true"
        className={cn(
          BADGE_CLASS,
          badgeClass,
          chosen ? ACTIVE_CHIP_CLASS : PICKER_CHIP_IDLE_CLASS,
        )}
      />
      <div className={POINT_TEXT_CLASS}>
        <span className={POINT_TITLE_CLASS}>{title}</span>
        <span className={POINT_VALUE_CLASS}>{value}</span>
      </div>
      <button
        type="button"
        onClick={onPick}
        disabled={disabled}
        className={POINT_CHIP_CLASS}
      >
        {actionLabel}
      </button>
    </div>
  );
}

export const HoldingPatternPicker = memo(function HoldingPatternPicker() {
  const { t } = useTranslation();
  const player = usePlayerState();
  const currentTrack = player.currentTrack;
  const pattern = useHoldingPatternStore();
  const region = getHoldingRegion(pattern, currentTrack?.id);
  const [message, setMessage] = useState<HoldingIssue | null>(null);

  // a new song starts with nothing picked, so any message about the old one is stale
  const trackId = currentTrack?.id ?? null;
  useEffect(() => {
    setMessage(null);
  }, [trackId]);

  const onTrack = Boolean(trackId) && pattern.trackId === trackId;
  const startMs = onTrack ? pattern.startMs : null;
  const endMs = onTrack ? pattern.endMs : null;
  const hasPoints = startMs !== null || endMs !== null;
  const active = region?.active ?? false;
  const notSet = t("player.holding_pattern_not_set");

  const record = (result: HoldingPickResult) => {
    setMessage(result === "ok" ? null : result);
  };
  const toggleLoop = () => {
    if (region) playerEngine.setHoldingActive(!region.active);
  };
  const clearPoints = () => {
    playerEngine.clearHolding();
    setMessage(null);
  };

  return (
    <div
      className={PLAYER_PICKER_ROOT_CLASS}
      onClick={(event) => event.stopPropagation()}
    >
      <div className={HEADER_CLASS}>
        {active ? <PingpongFill size={18} /> : <PingpongLine size={18} />}
        <span className={TITLE_CLASS}>{t("player.holding_pattern")}</span>
        {region ? (
          <span
            className={cn(
              RANGE_BASE_CLASS,
              active ? RANGE_ACTIVE_CLASS : RANGE_IDLE_CLASS,
            )}
          >
            {`${formatTrackLength(region.startMs)} – ${formatTrackLength(region.endMs)}`}
          </span>
        ) : null}
      </div>

      <p className={HINT_CLASS}>{t("player.holding_pattern_desc")}</p>

      <div className={LIST_CLASS}>
        <PointRow
          badgeClass={BADGE_START_CLASS}
          title={t("player.holding_pattern_start")}
          value={startMs !== null ? formatTrackLength(startMs) : notSet}
          actionLabel={t("player.holding_pattern_set_start")}
          chosen={startMs !== null}
          disabled={!currentTrack}
          onPick={() => record(playerEngine.pickHoldingStart())}
        />
        <PointRow
          badgeClass={BADGE_END_CLASS}
          title={t("player.holding_pattern_end")}
          value={endMs !== null ? formatTrackLength(endMs) : notSet}
          actionLabel={t("player.holding_pattern_set_end")}
          chosen={endMs !== null}
          disabled={!currentTrack}
          onPick={() => record(playerEngine.pickHoldingEnd())}
        />
      </div>

      {message !== null ? (
        <span role="status" className={MESSAGE_CLASS}>
          {t(MESSAGE_KEYS[message])}
        </span>
      ) : null}

      <button
        type="button"
        aria-pressed={active}
        disabled={!region}
        onClick={toggleLoop}
        className={loopChipClass(active)}
      >
        {t("player.holding_pattern_loop")}
      </button>

      {hasPoints ? (
        <button
          type="button"
          onClick={clearPoints}
          className={CLEAR_CHIP_CLASS}
        >
          {t("player.holding_pattern_clear")}
        </button>
      ) : null}
    </div>
  );
});
