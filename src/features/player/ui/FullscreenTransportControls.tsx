import {
  SkipNext,
  SkipPrevious,
  Repeat,
  RepeatOne,
  Shuffle,
} from "@solar-icons/react";
import { PlayerMorphIcon, ICON_PLAY, ICON_PAUSE } from "./morphPlayerIcons";
import { usePlayerState } from "../hooks/usePlayerState";
import { playerEngine } from "../engine/playerEngine";
import { isRadioContext, nextRepeatMode } from "../engine/radioMode";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { useSharedAirStore } from "@/features/shared-air/store/sharedAirStore";

// rd transport row: round 36px side buttons and a 48px primary circle for play/pause
const ROW_CLASS = "flex w-full items-center justify-center gap-[20px]";
const SIDE_BUTTON_CLASS =
  "inline-flex h-[36px] w-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent transition-colors duration-150 ease-out active:scale-[0.94]";
const SIDE_ON_CLASS = "text-rd-accent";
const SIDE_OFF_CLASS =
  "text-rd-on-surface-variant hover:text-rd-on-surface";
const STEP_BUTTON_CLASS =
  "inline-flex h-[36px] w-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-rd-on-surface transition-opacity duration-150 ease-out hover:opacity-80 active:scale-[0.94]";
const PLAY_BUTTON_CLASS =
  "inline-flex h-[48px] w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-rd-primary text-rd-on-primary transition-transform duration-150 ease-out active:scale-95";
const ICON_SIDE = 20;
const ICON_STEP = 26;
const PLAY_ICON_SIZE = 24;
const GUEST_WRAP_CLASS =
  "flex min-h-[44px] w-full items-center justify-center";
const GUEST_PILL_CLASS =
  "flex min-w-0 items-center gap-[10px] rounded-full border border-rd-outline-variant bg-rd-surface-container/80 px-[18px] py-[10px] text-rd-on-surface";
const GUEST_DOT_WRAP_CLASS = "relative flex h-[8px] w-[8px] shrink-0";
const GUEST_PING_CLASS =
  "absolute inline-flex h-full w-full animate-ping rounded-full bg-rd-accent opacity-60 motion-reduce:hidden";
const GUEST_DOT_CLASS =
  "relative inline-flex h-[8px] w-[8px] rounded-full bg-rd-accent";
const GUEST_TEXT_CLASS = "truncate text-[15px] leading-none font-[600]";
const OUTLINE_WEIGHT = "Outline" as const;

interface TransportButtonProps {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}

function TransportButton({ label, onClick, className, children }: TransportButtonProps) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={className}>
      {children}
    </button>
  );
}

interface PlayPauseIconProps {
  status: string;
}

function PlayPauseIcon({ status }: PlayPauseIconProps) {
  const { t } = useTranslation();
  const loading = status === "loading";
  const playing = status === "playing";
  return (
    <span className="relative flex h-[30px] w-[30px] items-center justify-center">
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center transition-transform",
          loading && "opacity-0",
          !playing && "translate-x-[2px]",
        )}
      >
        <PlayerMorphIcon icon={playing ? ICON_PAUSE : ICON_PLAY} size={PLAY_ICON_SIZE} />
      </span>
      {loading && (
        <span
          className="absolute h-[24px] w-[24px] animate-spin rounded-full border-[2px] border-current border-t-transparent"
          aria-label={t("player.loading_playback")}
        />
      )}
    </span>
  );
}

export function FullscreenTransportControls() {
  const player = usePlayerState();
  const { t } = useTranslation();
  // in a Shared Air session as a guest, the host's playback drives this one
  const followingHost = useSharedAirStore(
    (state) => state.guest?.snapshot?.host.name ?? null,
  );

  if (followingHost) {
    return (
      <div className={GUEST_WRAP_CLASS}>
        <div className={GUEST_PILL_CLASS}>
          <span aria-hidden="true" className={GUEST_DOT_WRAP_CLASS}>
            <span className={GUEST_PING_CLASS} />
            <span className={GUEST_DOT_CLASS} />
          </span>
          <span className={GUEST_TEXT_CLASS}>
            {t("shared_air.following_host", { name: followingHost })}
          </span>
        </div>
      </div>
    );
  }

  const repeatOn = player.repeat !== "off";

  return (
    <div className={ROW_CLASS}>
      <TransportButton
        label={player.shuffle ? t("player.shuffle_on") : t("player.shuffle_off")}
        onClick={() => playerEngine.setShuffle(!player.shuffle)}
        className={cn(SIDE_BUTTON_CLASS, player.shuffle ? SIDE_ON_CLASS : SIDE_OFF_CLASS)}
      >
        <Shuffle size={ICON_SIDE} weight={OUTLINE_WEIGHT} />
      </TransportButton>

      <TransportButton
        label={t("player.previous_track")}
        onClick={() => void playerEngine.skipPrevious()}
        className={STEP_BUTTON_CLASS}
      >
        <SkipPrevious size={ICON_STEP} weight="Bold" />
      </TransportButton>

      <TransportButton
        label={player.status === "playing" ? t("player.pause") : t("player.play")}
        onClick={() => void playerEngine.togglePlayPause()}
        className={PLAY_BUTTON_CLASS}
      >
        <PlayPauseIcon status={player.status} />
      </TransportButton>

      <TransportButton
        label={t("player.next_track")}
        onClick={() => void playerEngine.skipNext()}
        className={STEP_BUTTON_CLASS}
      >
        <SkipNext size={ICON_STEP} weight="Bold" />
      </TransportButton>

      <TransportButton
        label={t("player.repeat")}
        onClick={() =>
          playerEngine.setRepeat(
            nextRepeatMode(player.repeat, isRadioContext(player.playbackContext)),
          )
        }
        className={cn(SIDE_BUTTON_CLASS, repeatOn ? SIDE_ON_CLASS : SIDE_OFF_CLASS)}
      >
        {player.repeat === "one" ? (
          <RepeatOne size={ICON_SIDE} weight={OUTLINE_WEIGHT} />
        ) : (
          <Repeat size={ICON_SIDE} weight={OUTLINE_WEIGHT} />
        )}
      </TransportButton>
    </div>
  );
}
