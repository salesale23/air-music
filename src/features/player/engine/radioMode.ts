import type { RepeatMode as RepeatSetting } from "../store/playerStore";

type Context = string | null | undefined;

export const RADIO_CONTEXT_PREFIX = "radio:" as const;
export const WAVE_CONTEXT_PREFIX = "wave:" as const;
export const DAILY_MIX_CONTEXT_PREFIX = "playlist:daily-mix-" as const;
export const RADIO_REFILL_THRESHOLD: number = 1;
export const RADIO_QUEUE_SIZE: number = 20;
export const RADIO_REFILL_SIZE: number = 20;

const contextHasPrefix = (context: Context, prefix: string): boolean =>
  typeof context === "string" && context.startsWith(prefix);

const TEXT_CYCLE: Record<RepeatSetting, RepeatSetting> = {
  off: "all",
  all: "one",
  one: "off",
};
const RADIO_CYCLE: Record<RepeatSetting, RepeatSetting> = {
  off: "one",
  all: "off",
  one: "off",
};

export const isWaveContext = (context: Context): boolean =>
  contextHasPrefix(context, WAVE_CONTEXT_PREFIX);

/** Radio ("Start radio" on a track) and wave queues never repeat as a whole list. */
export const isRadioContext = (context: Context): boolean =>
  isWaveContext(context) || contextHasPrefix(context, RADIO_CONTEXT_PREFIX);

export const isDailyMixContext = (context: Context): boolean =>
  contextHasPrefix(context, DAILY_MIX_CONTEXT_PREFIX);

/** Radio loop skips the whole-queue stop; everything else walks off, all, one. */
export const nextRepeatMode = (
  current: RepeatSetting,
  radio: boolean,
): RepeatSetting => (radio ? RADIO_CYCLE : TEXT_CYCLE)[current];

export const similarBatchSize = (queueLength: number): number =>
  queueLength <= 1 ? RADIO_QUEUE_SIZE - 1 : RADIO_REFILL_SIZE;

export const shouldRefillRadio = (
  queueLength: number,
  currentIndex: number,
): boolean => {
  if (currentIndex < 0) return false;
  const leftAfterCurrent = queueLength - currentIndex - 1;
  return leftAfterCurrent <= RADIO_REFILL_THRESHOLD;
};
