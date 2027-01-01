import { memo, useState } from "react";
import { MoonFill, MoonStarsLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { playerEngine } from "../engine/playerEngine";
import { SLEEP_CUSTOM_MAX_MIN, SLEEP_PRESETS_MIN } from "../engine/sleepTimer";
import {
  PICKER_CHIP_CLASS,
  PICKER_CHIP_IDLE_CLASS,
  PLAYER_PICKER_ROOT_CLASS,
} from "./pickerClasses";
import {
  sleepRemainingLabel,
  useSleepTimerStore,
} from "../store/sleepTimerStore";

const activeChipClass = "bg-accent-brand text-white";

export const SleepTimerPicker = memo(function SleepTimerPicker() {
  const { t } = useTranslation();
  const mode = useSleepTimerStore((s) => s.mode);
  const phase = useSleepTimerStore((s) => s.phase);
  const deadlineMs = useSleepTimerStore((s) => s.deadlineMs);
  const remainingMs = useSleepTimerStore((s) => s.remainingMs);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);

  const active = mode !== "off";
  const label = sleepRemainingLabel(remainingMs);

  const applyCustom = () => {
    const raw = custom.trim();
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value <= 0) {
      setError(t("player.sleep_timer_invalid"));
      return;
    }
    if (value > SLEEP_CUSTOM_MAX_MIN) {
      setError(t("player.sleep_timer_too_long"));
      return;
    }
    setError(null);
    playerEngine.setSleepTimerMinutes(Math.ceil(value));
  };

  const presetActive = (minutes: number) =>
    active &&
    mode === "minutes" &&
    deadlineMs !== null &&
    Math.abs(deadlineMs - Date.now() - minutes * 60_000) < 1000;

  return (
    <div
      className={PLAYER_PICKER_ROOT_CLASS}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-2">
        {mode === "off" ? <MoonStarsLine size={18} /> : <MoonFill size={18} />}
        <span className="text-[13px] font-[600]">{t("player.sleep_timer")}</span>
        {active && label ? (
          <span className="ml-auto text-[12px] font-[600] tabular-nums text-accent-brand-text dark:text-accent-brand">
            {label}
          </span>
        ) : null}
      </div>

      {active ? (
        <div className="flex flex-col gap-2">
          <div className="text-[12px] text-text-secondary">
            {mode === "endOfSong"
              ? t("player.sleep_timer_end_of_song_active")
              : t("player.sleep_timer_stops_in", { time: label })}
          </div>
          <button
            type="button"
            onClick={() => playerEngine.cancelSleepTimer()}
            className={cn(PICKER_CHIP_CLASS, PICKER_CHIP_IDLE_CLASS, "w-full")}
          >
            {t("player.sleep_timer_cancel")}
          </button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <span className="text-[12px] font-[600] text-text-secondary">
          {t("player.sleep_timer_minutes")}
        </span>
        <div className="grid grid-cols-5 gap-1">
          {SLEEP_PRESETS_MIN.map((minutes) => (
            <button
              key={minutes}
              type="button"
              aria-pressed={presetActive(minutes)}
              onClick={() => playerEngine.setSleepTimerMinutes(minutes)}
              className={cn(
                PICKER_CHIP_CLASS,
                presetActive(minutes)
                  ? activeChipClass
                  : PICKER_CHIP_IDLE_CLASS,
              )}
            >
              {t("player.sleep_timer_minutes_short", { count: minutes })}
            </button>
          ))}
        </div>
      </div>

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          applyCustom();
        }}
      >
        <label
          htmlFor="air-sleep-custom"
          className="text-[12px] font-[600] text-text-secondary"
        >
          {t("player.sleep_timer_custom")}
        </label>
        <div className="flex gap-2">
          <input
            id="air-sleep-custom"
            value={custom}
            onChange={(event) => {
              setCustom(event.target.value);
              if (error) setError(null);
            }}
            inputMode="numeric"
            placeholder={t("player.sleep_timer_custom_placeholder")}
            className="h-[30px] min-w-0 flex-1 rounded-[6px] bg-black/[0.06] dark:bg-white/[0.06] px-2 text-[12px] outline-none focus:ring-2 focus:ring-accent-brand"
          />
          <button
            type="submit"
            className={cn(PICKER_CHIP_CLASS, "bg-accent-brand text-white px-3")}
          >
            {t("player.sleep_timer_set")}
          </button>
        </div>
        {error ? (
          <span className="text-[11px] text-red-500">{error}</span>
        ) : null}
      </form>

      <button
        type="button"
        aria-pressed={mode === "endOfSong"}
        onClick={() => playerEngine.setSleepTimerEndOfSong()}
        className={cn(
          PICKER_CHIP_CLASS,
          mode === "endOfSong"
            ? activeChipClass
            : PICKER_CHIP_IDLE_CLASS,
          "w-full",
        )}
      >
        {t("player.sleep_timer_end_of_song")}
      </button>

      {phase === "fading" ? (
        <span className="text-[11px] text-text-tertiary">
          {t("player.sleep_timer_fading")}
        </span>
      ) : null}
    </div>
  );
});