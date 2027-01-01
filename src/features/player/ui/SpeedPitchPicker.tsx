import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SparklesFill } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { usePlayerStore } from "../store/playerStore";
import { playerEngine } from "../engine/playerEngine";
import { RulerControl } from "./speed/RulerControl";
import { OptionToggle } from "./speed/OptionToggle";
import { SpeedPresets } from "./speed/SpeedPresets";
import { PLAYER_PICKER_ROOT_CLASS } from "./pickerClasses";

export interface SpeedPitchPickerProps {
  className?: string;
  onClose?: () => void;
}

const REVERB_MIN_ON = 0.1;
const REVERB_DEFAULT = 0.4;
const SWITCHES_CLASS = "flex flex-col gap-[12px] pt-[2px]";
const REVERB_BODY_CLASS = "pt-[12px]";
const SPARKLE_CLASS = "shrink-0 text-amber-400";

const asRate = (value: number) => `x${value.toFixed(2)}`;
const asPitch = (value: number) =>
  `${value > 0 ? "+" : ""}${value.toFixed(1)} st`;
const asPercent = (value: number) => `${Math.round(value * 100)}%`;

export const SpeedPitchPicker = memo(function SpeedPitchPicker({
  className,
}: SpeedPitchPickerProps) {
  const { t } = useTranslation();
  // field selectors, not usePlayerState: that re-rendered the three rulers on
  // every playback position tick, mid open / close animation
  const speedRate = usePlayerStore((s) => s.playbackRate) ?? 1;
  const pitchValue = usePlayerStore((s) => s.pitchSemitones) ?? 0;
  const linkPitch = usePlayerStore((s) => s.isPitchLinked) ?? true;
  const keepAcross = usePlayerStore((s) => s.keepSpeedAcrossTracks) ?? true;
  const reverbOn = usePlayerStore((s) => s.isReverbEnabled) ?? false;
  const reverbValue = usePlayerStore((s) => s.reverbLevel) ?? 0.35;
  const trackId = usePlayerStore((s) => s.currentTrack?.id);
  const savedForTrack = usePlayerStore((s) =>
    Boolean(trackId && s.trackAudioOverrides?.[trackId]?.speedPitch),
  );

  const applyReverbSwitch = (enabled: boolean) => {
    if (enabled && reverbValue < REVERB_MIN_ON) {
      playerEngine.setReverbLevel(REVERB_DEFAULT);
    }
    playerEngine.setIsReverbEnabled(enabled);
  };

  const reverbTitle = (
    <>
      {t("player.reverb")}
      <SparklesFill size={13} className={SPARKLE_CLASS} />
    </>
  );

  return (
    <div
      className={cn(PLAYER_PICKER_ROOT_CLASS, className)}
      onClick={(event) => event.stopPropagation()}
    >
      <SpeedPresets
        rate={speedRate}
        onSelect={(rate) => playerEngine.setPlaybackRate(rate)}
      />
      <RulerControl
        label={t("player.speed")}
        value={speedRate}
        min={0.5}
        max={2}
        step={0.05}
        neutral={1}
        format={asRate}
        onChange={(rate) => playerEngine.setPlaybackRate(rate)}
      />
      <RulerControl
        label={t("player.pitch")}
        value={pitchValue}
        min={-12}
        max={12}
        step={0.5}
        neutral={0}
        format={asPitch}
        onChange={(pitch) => playerEngine.setPitchSemitones(pitch)}
      />
      <div className={SWITCHES_CLASS}>
        <OptionToggle
          title={t("player.link_speed_pitch")}
          hint={
            linkPitch
              ? t("player.link_speed_pitch_hint")
              : t("player.key_lock_hint")
          }
          checked={linkPitch}
          ariaLabel={t("player.link_speed_pitch")}
          onChange={(linked) => playerEngine.setIsPitchLinked(linked)}
        />
        <OptionToggle
          title={t("player.keep_speed_across_tracks")}
          hint={t("player.keep_speed_hint")}
          checked={keepAcross}
          ariaLabel={t("player.keep_speed_across_tracks")}
          onChange={(keep) => playerEngine.setKeepSpeedAcrossTracks(keep)}
        />
        <div>
          <OptionToggle
            title={reverbTitle}
            hint={t("player.reverb_hint")}
            checked={reverbOn}
            ariaLabel={t("player.reverb")}
            onChange={applyReverbSwitch}
          />
          <AnimatePresence initial={false}>
            {reverbOn && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className={REVERB_BODY_CLASS}>
                  <RulerControl
                    label={t("player.reverb_amount")}
                    value={reverbValue}
                    min={0.05}
                    max={1}
                    step={0.05}
                    format={asPercent}
                    onChange={(level) => playerEngine.setReverbLevel(level)}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <OptionToggle
          title={t("player.save_for_this_song")}
          hint={
            trackId
              ? t("player.save_speed_for_song_hint")
              : t("player.save_for_song_no_track")
          }
          checked={savedForTrack}
          ariaLabel={t("player.save_for_this_song")}
          disabled={!trackId}
          onChange={(saved) => playerEngine.setTrackSpeedPitchSaved(saved)}
        />
      </div>
    </div>
  );
});

export default SpeedPitchPicker;
