import * as react from "react";
import * as frameMotion from "framer-motion";
import { useTranslation as translate } from "@/languages";
import { formatArtists as renderArtists } from "@/shared/api/track";
import { clamp01 as clampUnit } from "@/shared/lib/utils";
import {
  useIsTrackLiked as useLikedTrack,
  useToggleTrackLike as useLikeToggle,
} from "@/features/library/hooks";
import { usePlayerState as usePlaybackState } from "../hooks/usePlayerState";
import { playerEngine as engine } from "../engine/playerEngine";
import {
  isRadioContext as isRadioSource,
  nextRepeatMode as followingRepeat,
} from "../engine/radioMode";
import {
  toVolumeGain as gainFor,
  toVolumeLevel as levelFor,
} from "../engine/volume";
import { usePlayerStore as usePlaybackStore } from "../store/playerStore";
import { EqualizerPicker as EqualizerPanel } from "./EqualizerPicker";
import { SpeedPitchPicker as SpeedPitchPanel } from "./SpeedPitchPicker";
import { SleepTimerPicker as SleepTimerPanel } from "./SleepTimerPicker";
import { useSleepTimerStore as useSleepStore } from "../store/sleepTimerStore";
import { HoldingPatternPicker as HoldingPatternPanel } from "./HoldingPatternPicker";
import {
  useHoldingMarks as useLoopMarks,
  useHoldingRegion as useLoopRegion,
} from "../store/holdingPatternStore";
import { TimelineSlider as ProgressTimeline } from "./TimelineSlider";
import { ArtistLink as ArtistAnchor } from "@/features/artist";
import CoverArt from "@/features/covers/ui/CoverImage";
import { useSharedAirStore as useAirSessionStore } from "@/features/shared-air/store/sharedAirStore";
import { cn as cx } from "@/shared/lib";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";

const { memo: wrapMemo, useCallback, useEffect, useRef, useState } = react;

type BarHandler = () => void;

type BarPropsShape = {
  onQueueToggle?: BarHandler;
  queueOpen?: boolean;
  onFullscreenOpen?: BarHandler;
};

export type AirPlayerBarProps = BarPropsShape;

type PanelKind = "none" | "eq" | "speed" | "sleep" | "holding";

// redesign dock tokens (mockup: floating playback dock)
const DESKTOP_ONLY = "hidden sm:inline-flex";
const POPOVER_PANEL =
  "absolute bottom-full right-4 sm:right-6 mb-2 z-[92] w-[300px] max-w-[calc(100vw-32px)] rounded-panel bg-bg-panel border border-border-primary shadow-2xl p-4 prevent-seek";
// The redesigned tone-control popover (air_equalizer mockup): wider floating
// panel anchored above the dock's right side, own padding and rd surface.
const EQ_POPOVER_PANEL =
  "rd-glass-dock absolute bottom-full right-4 sm:right-6 mb-2 z-[92] w-[min(448px,calc(100vw-32px))] max-h-[calc(100vh-128px)] overflow-y-auto rounded-rd-xl bg-rd-surface-container/95 backdrop-blur-md border border-rd-outline-variant shadow-2xl p-gutter-lg prevent-seek";
const PRIMARY_BUTTON =
  "w-9 h-9 rounded-full bg-rd-primary text-rd-on-primary flex items-center justify-center transition-transform active:scale-95 hover:opacity-90 cursor-pointer shrink-0";
const TRACK_POSTER =
  "relative w-11 h-11 shrink-0 rounded-rd-sm overflow-hidden border border-rd-outline-variant hover:border-rd-accent transition-colors cursor-pointer bg-rd-surface-high";
const TRACK_TITLE =
  "block max-w-full text-left font-rd-display text-rd-title-md text-rd-on-surface truncate hover:text-rd-accent transition-colors duration-[120ms] cursor-pointer";
const TRACK_ARTISTS =
  "block max-w-full text-left font-rd-display text-rd-body-md text-rd-on-surface-variant truncate";

const ICON_BTN_BASE =
  "inline-flex items-center justify-center transition-colors duration-[120ms] cursor-pointer";
const DOCK_SHELL =
  "rd-glass-dock pointer-events-auto relative z-10 mx-auto mb-4 w-[calc(100%-32px)] sm:w-[calc(100%-64px)] max-w-6xl rounded-rd-xl bg-rd-surface-container/95 backdrop-blur-md border border-rd-outline-variant px-gutter-md sm:px-gutter-lg py-gutter-md grid grid-cols-12 items-center gap-gutter-md shadow-2xl font-rd-display text-rd-on-surface";
const INFO_ROW =
  "col-span-12 sm:col-span-4 flex items-center gap-gutter-md min-w-0";
const POSTER_FALLBACK =
  "flex h-full w-full items-center justify-center text-rd-on-surface-variant";
const LIKE_BUTTON =
  "hidden sm:inline-flex ml-gutter-xs transition-colors duration-[120ms] cursor-pointer";
const CENTER_COLUMN =
  "col-span-12 sm:col-span-4 flex flex-col items-center gap-gutter-xs min-w-0";
const TRANSPORT_ROW = "flex items-center gap-3 sm:gap-gutter-md";
const HOST_CHIP =
  "flex min-w-0 items-center gap-2 rounded-full bg-rd-surface-low py-1.5 pl-2.5 pr-3 border border-rd-outline-variant";
const PING_WRAP = "relative flex h-2 w-2 shrink-0";
const PING_RING =
  "absolute inline-flex h-full w-full animate-ping rounded-full bg-rd-accent opacity-60 motion-reduce:hidden";
const PING_DOT = "relative inline-flex h-2 w-2 rounded-full bg-rd-accent";
const HOST_LABEL =
  "truncate font-rd-display text-rd-label-lg text-rd-on-surface";
const TIMELINE_WRAP = "hidden sm:block w-full max-w-md";
const TOOLS_ROW =
  "hidden sm:flex sm:col-span-4 items-center justify-end gap-2.5 lg:gap-4 min-w-0";
const VOLUME_ROW = "flex items-center gap-1";
const VOLUME_TRACK =
  "relative flex h-5 w-20 items-center cursor-pointer touch-none outline-none";
const VOLUME_RAIL =
  "relative h-1 w-full overflow-hidden rounded-full bg-rd-surface-highest pointer-events-none";
const VOLUME_FILL = "absolute inset-0 rounded-full bg-rd-primary";

const PANEL_MOTION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 8 },
  transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const },
};

const iconButtonClass = (active: boolean) =>
  cx(
    ICON_BTN_BASE,
    active
      ? "text-rd-accent"
      : "text-rd-on-surface-variant hover:text-rd-on-surface",
  );

const PANELS_BY_KIND = {
  eq: EqualizerPanel,
  sleep: SleepTimerPanel,
  holding: HoldingPatternPanel,
  speed: SpeedPitchPanel,
} as const;

function AirPlayerBar({
  onQueueToggle: openQueue,
  queueOpen: isQueueOpen = false,
  onFullscreenOpen: openFullscreen,
}: AirPlayerBarProps) {
  const { t: tr } = translate();
  const state = usePlaybackState();
  const track = state.currentTrack;
  const playing = state.status === "playing";
  const isLiked = useLikedTrack(track?.id);
  const toggleLiked = useLikeToggle();

  const [panel, setPanel] = useState<PanelKind>("none");
  const sleepMode = useSleepStore((s) => s.mode);
  const sleepOn = sleepMode !== "off";
  const holdingOn = useLoopRegion(track?.id)?.active ?? false;
  const loopMarks = useLoopMarks(track?.id);
  // in a Shared Air session as a guest, this Air plays what the host plays
  const hostName = useAirSessionStore(
    (session) => session.guest?.snapshot?.host.name ?? null,
  );
  const followingHost = hostName !== null;

  const [draggedLevel, setDraggedLevel] = useState<number | null>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const isMuted = state.volume === 0;
  const shownVolume = draggedLevel ?? levelFor(state.volume);
  const totalDuration =
    state.durationMs > 0 ? state.durationMs : (track?.durationMs ?? 0);
  const title = track?.title ?? tr("player.nothing_playing");
  const artists = track
    ? renderArtists(track.artists as never)
    : tr("player.choose_track");

  const changeVolume = useCallback((level: number) => {
    const clamped = clampUnit(level);
    setDraggedLevel(clamped);
    engine.setVolume(gainFor(clamped));
  }, []);

  const pointerLevel = useCallback(
    (clientX: number) => {
      const rect = sliderRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return shownVolume;
      return clampUnit((clientX - rect.left) / rect.width);
    },
    [shownVolume],
  );

  const startVolumeDrag = (ev: react.PointerEvent<HTMLDivElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    changeVolume(pointerLevel(ev.clientX));
  };

  const dragVolume = (ev: react.PointerEvent<HTMLDivElement>) => {
    if (ev.buttons !== 1) return;
    changeVolume(pointerLevel(ev.clientX));
  };

  const toggleMute = () => {
    changeVolume(shownVolume > 0 ? 0 : 0.7);
  };

  const flipPanel = (next: PanelKind) =>
    setPanel((cur) => (cur === next ? "none" : next));

  const cycleRepeat = () => {
    const store = usePlaybackStore.getState();
    engine.setRepeat(
      followingRepeat(store.repeat, isRadioSource(store.playbackContext)),
    );
  };

  const onVolumeKey = (ev: react.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "ArrowRight" || ev.key === "ArrowUp") {
      changeVolume(shownVolume + 0.05);
    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") {
      changeVolume(shownVolume - 0.05);
    } else if (ev.key === "Home") {
      changeVolume(0);
    } else if (ev.key === "End") {
      changeVolume(1);
    }
  };

  // speed, holding and sleep are the guest's own tools and do nothing while following
  useEffect(() => {
    if (!followingHost) return;
    setPanel((cur) =>
      cur === "speed" || cur === "sleep" || cur === "holding" ? "none" : cur,
    );
  }, [followingHost]);

  const PanelContent = panel === "none" ? null : PANELS_BY_KIND[panel];

  return (
    <footer aria-label={tr("player.queue")} className={DOCK_SHELL}>
      <frameMotion.AnimatePresence>
        {PanelContent && (
          <frameMotion.motion.div
            key={panel}
            {...PANEL_MOTION}
            className={panel === "eq" ? EQ_POPOVER_PANEL : POPOVER_PANEL}
            onPointerDown={(ev) => ev.stopPropagation()}
          >
            <PanelContent />
          </frameMotion.motion.div>
        )}
      </frameMotion.AnimatePresence>

      <div className={INFO_ROW}>
        <button
          type="button"
          onClick={openFullscreen}
          aria-label={tr("player.open_player")}
          data-air-mini-cover
          className={TRACK_POSTER}
        >
          {track?.coverUrl ? (
            <CoverArt
              key={track.coverUrl}
              src={track.coverUrl}
              alt={title}
              fill
              sizes="48px"
              className="object-cover"
              draggable={false}
              unoptimized
            />
          ) : (
            <span className={POSTER_FALLBACK}>
              <RdIcon name="music_note" size={20} />
            </span>
          )}
        </button>
        <div className="min-w-0">
          <button
            type="button"
            onClick={openFullscreen}
            className={TRACK_TITLE}
          >
            {title}
          </button>
          <div className={TRACK_ARTISTS}>
            {track?.artistId ? (
              <ArtistAnchor
                name={artists}
                artistId={track.artistId}
                artistList={track.artistList}
              />
            ) : (
              artists
            )}
          </div>
        </div>
        {track ? (
          <button
            type="button"
            onClick={() => toggleLiked(track.id)}
            aria-label={isLiked ? tr("common.unlike") : tr("common.like")}
            aria-pressed={isLiked}
            className={cx(LIKE_BUTTON, iconButtonClass(isLiked))}
          >
            <RdIcon name="favorite" size={20} filled={isLiked} />
          </button>
        ) : null}
      </div>

      <div className={CENTER_COLUMN}>
        <div className={TRANSPORT_ROW}>
          {followingHost ? (
            <div className={HOST_CHIP}>
              <span aria-hidden="true" className={PING_WRAP}>
                <span className={PING_RING} />
                <span className={PING_DOT} />
              </span>
              <span className={HOST_LABEL}>
                {tr("shared_air.following_host", { name: hostName })}
              </span>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  usePlaybackStore.getState().setShuffle(!state.shuffle)
                }
                aria-label={tr("common.shuffle")}
                aria-pressed={state.shuffle}
                title={tr("common.shuffle")}
                className={cx(DESKTOP_ONLY, iconButtonClass(state.shuffle))}
              >
                <RdIcon name="shuffle" size={18} />
              </button>
              <button
                type="button"
                onClick={() => void engine.skipPrevious()}
                aria-label={tr("player.previous_track")}
                title={tr("player.previous_track")}
                className={iconButtonClass(false)}
              >
                <RdIcon name="skip_previous" size={22} filled />
              </button>
              <button
                type="button"
                onClick={() => engine.togglePlayPause()}
                aria-label={playing ? tr("player.pause") : tr("player.play")}
                className={PRIMARY_BUTTON}
              >
                <RdIcon
                  name={playing ? "pause" : "play_arrow"}
                  size={22}
                  filled
                />
              </button>
              <button
                type="button"
                onClick={() => void engine.skipNext(false)}
                aria-label={tr("player.next_track")}
                title={tr("player.next_track")}
                className={iconButtonClass(false)}
              >
                <RdIcon name="skip_next" size={22} filled />
              </button>
              <button
                type="button"
                onClick={cycleRepeat}
                aria-label={tr(`player.repeat_${state.repeat}`)}
                aria-pressed={state.repeat !== "off"}
                title={tr(`player.repeat_${state.repeat}`)}
                className={cx(
                  DESKTOP_ONLY,
                  iconButtonClass(state.repeat !== "off"),
                )}
              >
                <RdIcon
                  name={state.repeat === "one" ? "repeat_one" : "repeat"}
                  size={18}
                />
              </button>
              <button
                type="button"
                onClick={() => flipPanel("holding")}
                aria-label={tr("player.holding_pattern")}
                aria-pressed={holdingOn}
                title={tr("player.holding_pattern")}
                className={cx(
                  "sm:hidden",
                  iconButtonClass(holdingOn || panel === "holding"),
                )}
              >
                <RdIcon name="loop_ab" size={20} />
              </button>
              <button
                type="button"
                onClick={() => flipPanel("sleep")}
                aria-label={tr("player.sleep_timer")}
                aria-pressed={sleepOn}
                title={tr("player.sleep_timer")}
                className={cx(
                  "sm:hidden",
                  iconButtonClass(sleepOn || panel === "sleep"),
                )}
              >
                <RdIcon name="bedtime" size={20} />
              </button>
            </>
          )}
          {openQueue ? (
            <button
              type="button"
              onClick={openQueue}
              aria-label={tr("player.queue")}
              aria-pressed={isQueueOpen}
              title={tr("player.queue")}
              className={cx("sm:hidden", iconButtonClass(isQueueOpen))}
            >
              <RdIcon name="queue_music" size={20} filled={isQueueOpen} />
            </button>
          ) : null}
        </div>

        <div className={TIMELINE_WRAP}>
          <ProgressTimeline
            positionMs={state.positionMs}
            durationMs={totalDuration}
            onSeek={(ms) => engine.seek(ms)}
            showTime
            size="xs"
            loopMarks={loopMarks}
            disabled={followingHost}
            tone="rd"
            trackBg="var(--rd-surface-highest)"
            trackActiveBg="var(--rd-surface-highest)"
            fillColor="var(--rd-accent)"
          />
        </div>
      </div>

      <div className={TOOLS_ROW}>
        {!followingHost ? (
          <>
            <button
              type="button"
              onClick={() => flipPanel("holding")}
              aria-label={tr("player.holding_pattern")}
              aria-pressed={holdingOn}
              title={tr("player.holding_pattern")}
              className={iconButtonClass(holdingOn || panel === "holding")}
            >
              <RdIcon name="loop_ab" size={20} />
            </button>
            <button
              type="button"
              onClick={() => flipPanel("sleep")}
              aria-label={tr("player.sleep_timer")}
              aria-pressed={sleepOn}
              title={tr("player.sleep_timer")}
              className={iconButtonClass(sleepOn || panel === "sleep")}
            >
              <RdIcon name="bedtime" size={20} filled={sleepOn} />
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={() => flipPanel("eq")}
          aria-label={tr("player.equalizer")}
          aria-pressed={panel === "eq"}
          title={tr("player.equalizer")}
          className={iconButtonClass(panel === "eq")}
        >
          <RdIcon name="tune" size={20} />
        </button>
        {!followingHost ? (
          <button
            type="button"
            onClick={() => flipPanel("speed")}
            aria-label={tr("player.speed_pitch")}
            aria-pressed={panel === "speed"}
            title={tr("player.speed_pitch")}
            className={iconButtonClass(panel === "speed")}
          >
            <RdIcon name="slow_motion_video" size={20} />
          </button>
        ) : null}
        {openQueue ? (
          <button
            type="button"
            onClick={openQueue}
            aria-label={tr("player.queue")}
            aria-pressed={isQueueOpen}
            title={tr("player.queue")}
            className={iconButtonClass(isQueueOpen)}
          >
            <RdIcon name="queue_music" size={20} filled={isQueueOpen} />
          </button>
        ) : null}

        <div className={VOLUME_ROW}>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? tr("player.unmute") : tr("player.mute")}
            title={tr("player.volume")}
            className={iconButtonClass(false)}
          >
            <RdIcon
              name={
                isMuted || shownVolume === 0
                  ? "volume_off"
                  : shownVolume < 0.5
                    ? "volume_down"
                    : "volume_up"
              }
              size={20}
            />
          </button>
          <div
            ref={sliderRef}
            role="slider"
            tabIndex={0}
            aria-label={tr("player.volume")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(shownVolume * 100)}
            onPointerDown={startVolumeDrag}
            onPointerMove={dragVolume}
            onPointerUp={() => setDraggedLevel(null)}
            onKeyDown={onVolumeKey}
            className={VOLUME_TRACK}
          >
            <div className={VOLUME_RAIL}>
              <div
                className={VOLUME_FILL}
                style={{
                  transform: `translateX(${shownVolume * 100 - 100}%)`,
                }}
              />
            </div>
          </div>
        </div>

        {openFullscreen ? (
          <button
            type="button"
            onClick={openFullscreen}
            aria-label={tr("player.open_player")}
            title={tr("player.open_player")}
            className={iconButtonClass(false)}
          >
            <RdIcon name="open_in_full" size={20} />
          </button>
        ) : null}
      </div>
    </footer>
  );
}


export default wrapMemo(AirPlayerBar);
