import { useState } from "react";
import { usePlayerState } from "../hooks/usePlayerState";
import { playerEngine } from "../engine/playerEngine";
import { TimelineSlider, formatPlaybackTime } from "./TimelineSlider";
import { useHoldingMarks } from "../store/holdingPatternStore";
import { useSharedAirStore } from "@/features/shared-air/store/sharedAirStore";

// Layout, slider and time row class tokens for the fullscreen timeline.
const ROOT_CLASS = "flex w-full flex-col gap-[4px]";
const SLIDER_SIZE = "md";
const SLIDER_CLASS = "w-full";
const SLIDER_TRACK_BG = "#28224a";
const SLIDER_TRACK_ACTIVE_BG = "#3b3468";
const SLIDER_FILL_CLASS = "bg-rd-accent";
const TIME_ROW_CLASS =
  "flex items-center justify-between font-rd-mono text-[12px] leading-[16px] font-[500] tabular-nums text-rd-on-surface-variant";

export function FullscreenTimeline() {
  const player = usePlayerState();
  const loopMarks = useHoldingMarks(player.currentTrack?.id);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  // a Shared Air guest is following the host, so seeking is unavailable
  const following = useSharedAirStore(
    (state) => state.guest?.snapshot?.host.name != null,
  );

  const handleScrub = (ms: number | null) => setScrubMs(ms);
  const handleSeek = (pos: number) => {
    setScrubMs(null);
    playerEngine.seek(pos);
  };
  const shownMs = scrubMs ?? player.positionMs;

  return (
    <div className={ROOT_CLASS}>
      <TimelineSlider
        positionMs={player.positionMs}
        durationMs={player.durationMs}
        loopMarks={loopMarks}
        onScrub={handleScrub}
        onSeek={handleSeek}
        size={SLIDER_SIZE}
        className={SLIDER_CLASS}
        trackBg={SLIDER_TRACK_BG}
        trackActiveBg={SLIDER_TRACK_ACTIVE_BG}
        fillClassName={SLIDER_FILL_CLASS}
        disabled={following}
      />
      <div className={TIME_ROW_CLASS}>
        <span>{formatPlaybackTime(shownMs)}</span>
        <span>{formatPlaybackTime(player.durationMs)}</span>
      </div>
    </div>
  );
}
