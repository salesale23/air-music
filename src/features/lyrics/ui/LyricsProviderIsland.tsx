import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TimeLine, AddLine, MinimizeLine, Refresh1Line } from "@mingcute/react";
import type { Lyric } from "@braccato/parsers";
import { useLyricsStore } from "../store/lyricsStore";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { useDismiss } from "@/shared/hooks";

// rd tokens: round 28px controls shared by the floating top pill and the offset popover
export const LYRICS_ICON_BUTTON =
  "w-[28px] h-[28px] min-w-[28px] min-h-[28px] max-h-[28px] rounded-full flex items-center justify-center text-rd-on-surface-variant hover:text-rd-on-surface hover:bg-rd-surface-high/70 active:scale-95 transition-colors border-none bg-transparent cursor-pointer";

const ISLAND_ROOT_CLASS =
  "relative inline-flex items-center pointer-events-auto select-none";
const ISLAND_BAR_CLASS =
  "inline-flex items-center h-[28px] min-h-[28px] max-h-[28px] box-border gap-[2px] text-rd-on-surface";
const BADGE_BUTTON_BASE = `flex items-center gap-[4px] h-[28px] min-h-[28px] max-h-[28px] px-[8px] rounded-full font-rd-mono text-[12px] leading-[16px] tabular-nums transition-colors border-none bg-transparent hover:bg-rd-surface-high/70 cursor-pointer`;
const BADGE_BUTTON_ACTIVE = "text-rd-on-surface font-[600]";
const BADGE_BUTTON_IDLE = "text-rd-on-surface-variant font-[500]";
const PANEL_CLASS =
  "absolute top-full right-0 mt-[10px] w-[268px] rounded-rd-lg border border-rd-outline-variant bg-rd-surface-high/95 backdrop-blur-2xl p-[14px] z-50 flex flex-col gap-[12px] text-rd-on-surface shadow-2xl";
const RESET_BUTTON_CLASS =
  "inline-flex items-center gap-[4px] px-[8px] py-[3px] rounded-full text-[11px] leading-[14px] font-[500] text-rd-on-surface-variant hover:text-rd-on-surface hover:bg-rd-surface-highest/70 border-none bg-transparent cursor-pointer transition-colors";
const STEP_ROW_CLASS =
  "flex items-center gap-[6px] rounded-rd-md border border-rd-outline-variant/70 bg-rd-surface-low p-[4px]";
const INPUT_FIELD_CLASS =
  "w-full text-center text-[14px] leading-[20px] font-rd-mono font-[600] text-rd-on-surface bg-transparent border-none outline-none p-0";
const UNIT_GROUP_CLASS =
  "flex items-center rounded-full bg-rd-surface-highest/60 p-[2px] shrink-0";
const UNIT_BUTTON_BASE = `px-[7px] py-[3px] text-[11px] leading-[14px] font-rd-mono rounded-full border-none cursor-pointer transition-colors`;
const UNIT_BUTTON_ACTIVE = "bg-rd-accent/25 text-rd-on-surface font-[600]";
const UNIT_BUTTON_IDLE =
  "bg-transparent text-rd-on-surface-variant hover:text-rd-on-surface";
const PRESET_ROW_CLASS = "flex flex-col gap-[6px]";
const PRESET_HINT_CLASS =
  "flex items-center justify-between text-[11px] leading-[14px] font-[500] text-rd-on-surface-variant px-[2px]";
const PRESET_GRID_CLASS = "grid grid-cols-4 gap-[4px]";
const PRESET_BUTTON_CLASS =
  "py-[5px] text-[11px] leading-[14px] font-rd-mono rounded-rd bg-rd-surface-highest/50 hover:bg-rd-surface-highest text-rd-on-surface-variant hover:text-rd-on-surface transition-colors active:scale-95 text-center border-none cursor-pointer";

const OFFSET_LIMIT_MS = 60000;
const SHORT_STEP_MS = 50;
const LONG_STEP_MS = 100;
const NEGATIVE_PRESETS = [-1000, -500, -200, -100] as const;
const POSITIVE_PRESETS = [100, 200, 500, 1000] as const;

type OffsetUnit = "ms" | "s";

const POPOVER_MOTION = {
  initial: { opacity: 0, scale: 0.95, y: -4 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.95, y: -4 },
  transition: { duration: 0.12, ease: "easeOut" as const },
};

function formatOffsetBadge(ms: number): string {
  if (ms === 0) return "0.0s";
  const sign = ms > 0 ? "+" : "";
  const abs = Math.abs(ms);
  const digits = abs % 100 === 0 ? 1 : 2;
  return `${sign}${(ms / 1000).toFixed(digits)}s`;
}

/** true when no line carries timing at all (every line starts and lasts zero) */
function isUntimedLyrics(lines: readonly Lyric[]): boolean {
  return lines.every(
    (line) => (line.startTimeMs ?? 0) === 0 && (line.durationMs ?? 0) === 0,
  );
}

/** the offset as shown in the input box for the chosen unit */
function offsetInputText(offsetMs: number, unit: OffsetUnit): string {
  return String(unit === "ms" ? offsetMs : offsetMs / 1000);
}

function hasTimedLines(
  braccatoLyrics: readonly Lyric[],
  rawFormat: string | null,
): boolean {
  if (braccatoLyrics.length === 0 || rawFormat === "plain") return false;
  return !isUntimedLyrics(braccatoLyrics);
}

export function useOffsetControlVisible(): boolean {
  const braccatoLyrics = useLyricsStore((s) => s.braccatoLyrics);
  const rawFormat = useLyricsStore((s) => s.rawFormat);
  return hasTimedLines(braccatoLyrics, rawFormat);
}

function BarNudgeButton({
  delta,
  label,
  children,
}: {
  delta: number;
  label: string;
  children: ReactNode;
}) {
  const adjustOffset = useLyricsStore((s) => s.adjustOffset);
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        adjustOffset(delta);
      }}
      aria-label={label}
      title={label}
      className={LYRICS_ICON_BUTTON}
    >
      {children}
    </button>
  );
}

function UnitSwitch({
  unit,
  onUnitChange,
}: {
  unit: OffsetUnit;
  onUnitChange: (next: OffsetUnit) => void;
}) {
  return (
    <div className={UNIT_GROUP_CLASS}>
      <button
        type="button"
        onClick={() => onUnitChange("ms")}
        className={cn(
          UNIT_BUTTON_BASE,
          unit === "ms" ? UNIT_BUTTON_ACTIVE : UNIT_BUTTON_IDLE,
        )}
      >
        ms
      </button>
      <button
        type="button"
        onClick={() => onUnitChange("s")}
        className={cn(
          UNIT_BUTTON_BASE,
          unit === "s" ? UNIT_BUTTON_ACTIVE : UNIT_BUTTON_IDLE,
        )}
      >
        s
      </button>
    </div>
  );
}

function PresetGrid({ onAdjust }: { onAdjust: (deltaMs: number) => void }) {
  const { t } = useTranslation();
  return (
    <div className={PRESET_ROW_CLASS}>
      <div className={PRESET_HINT_CLASS}>
        <span>{t("player.earlier")} (-)</span>
        <span>{t("player.later")} (+)</span>
      </div>
      <div className={PRESET_GRID_CLASS}>
        {NEGATIVE_PRESETS.map((delta) => (
          <button
            key={delta}
            type="button"
            onClick={() => onAdjust(delta)}
            className={PRESET_BUTTON_CLASS}
          >
            {delta / 1000}s
          </button>
        ))}
        {POSITIVE_PRESETS.map((delta) => (
          <button
            key={delta}
            type="button"
            onClick={() => onAdjust(delta)}
            className={PRESET_BUTTON_CLASS}
          >
            +{delta / 1000}s
          </button>
        ))}
      </div>
    </div>
  );
}

interface OffsetPanelProps {
  offsetMs: number;
  unit: OffsetUnit;
  inputValue: string;
  onReset: () => void;
  onUnitChange: (next: OffsetUnit) => void;
  onInputChange: (value: string) => void;
  onInputFocus: () => void;
  onInputBlur: () => void;
  onInputKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onAdjust: (deltaMs: number) => void;
}

function OffsetPanel({
  offsetMs,
  unit,
  inputValue,
  onReset,
  onUnitChange,
  onInputChange,
  onInputFocus,
  onInputBlur,
  onInputKeyDown,
  onAdjust,
}: OffsetPanelProps) {
  const { t } = useTranslation();
  const step = unit === "ms" ? SHORT_STEP_MS : LONG_STEP_MS;
  return (
    <motion.div {...POPOVER_MOTION} className={PANEL_CLASS}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-[6px]">
          <TimeLine size={14} className="text-rd-accent" />
          <span className="text-[12px] leading-[16px] font-[600] text-rd-on-surface">
            {t("player.lyrics_offset")}
          </span>
        </div>
        {offsetMs !== 0 && (
          <button
            type="button"
            onClick={onReset}
            className={RESET_BUTTON_CLASS}
          >
            <Refresh1Line size={11} />
            <span>{t("player.reset")}</span>
          </button>
        )}
      </div>

      <div className={STEP_ROW_CLASS}>
        <button
          type="button"
          onClick={() => onAdjust(-step)}
          aria-label={t("lyrics.decrease_offset")}
          className={cn(LYRICS_ICON_BUTTON, "shrink-0")}
        >
          <MinimizeLine size={12} />
        </button>

        <div className="flex-1 flex items-center justify-center min-w-0">
          <input
            type="text"
            value={inputValue}
            onFocus={onInputFocus}
            onBlur={onInputBlur}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="0"
            className={INPUT_FIELD_CLASS}
          />
        </div>

        <button
          type="button"
          onClick={() => onAdjust(step)}
          aria-label={t("lyrics.increase_offset")}
          className={cn(LYRICS_ICON_BUTTON, "shrink-0")}
        >
          <AddLine size={12} />
        </button>

        <UnitSwitch unit={unit} onUnitChange={onUnitChange} />
      </div>

      <PresetGrid onAdjust={onAdjust} />
    </motion.div>
  );
}

export function LyricsProviderIsland() {
  const { t } = useTranslation();
  const braccatoLyrics = useLyricsStore((s) => s.braccatoLyrics);
  const rawFormat = useLyricsStore((s) => s.rawFormat);
  const offsetMs = useLyricsStore((s) => s.offsetMs);
  const setOffset = useLyricsStore((s) => s.setOffset);
  const adjustOffset = useLyricsStore((s) => s.adjustOffset);
  const resetOffset = useLyricsStore((s) => s.resetOffset);

  const [offsetOpen, setOffsetOpen] = useState(false);
  const [unit, setUnit] = useState<OffsetUnit>("ms");
  const [inputValue, setInputValue] = useState(String(offsetMs));
  const isInputFocusedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isInputFocusedRef.current) {
      setInputValue(offsetInputText(offsetMs, unit));
    }
  }, [offsetMs, unit]);

  useDismiss(offsetOpen, () => setOffsetOpen(false), containerRef);

  const handleInputChange = useCallback(
    (val: string) => {
      setInputValue(val);
      const parsed = parseFloat(val);
      if (isNaN(parsed)) return;
      const targetMs =
        unit === "ms" ? Math.round(parsed) : Math.round(parsed * 1000);
      if (targetMs >= -OFFSET_LIMIT_MS && targetMs <= OFFSET_LIMIT_MS) {
        setOffset(targetMs);
      }
    },
    [unit, setOffset],
  );

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const step = unit === "ms" ? SHORT_STEP_MS : LONG_STEP_MS;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      adjustOffset(step);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      adjustOffset(-step);
    } else if (event.key === "Enter") {
      (event.target as HTMLInputElement).blur();
    }
  };

  if (braccatoLyrics.length === 0) return null;
  const purePlain =
    rawFormat === "plain" ||
    (braccatoLyrics.length > 0 && isUntimedLyrics(braccatoLyrics));
  if (purePlain) return null;

  const badgeTone = offsetMs !== 0 ? BADGE_BUTTON_ACTIVE : BADGE_BUTTON_IDLE;
  const iconTone =
    offsetMs !== 0 ? "text-rd-accent" : "text-rd-on-surface-variant";

  return (
    <div ref={containerRef} className={ISLAND_ROOT_CLASS}>
      <div className={ISLAND_BAR_CLASS}>
        <BarNudgeButton
          delta={-LONG_STEP_MS}
          label={`${t("player.earlier")} (-0.1s)`}
        >
          <MinimizeLine size={12} />
        </BarNudgeButton>

        <button
          type="button"
          onClick={() => setOffsetOpen((v) => !v)}
          className={cn(BADGE_BUTTON_BASE, badgeTone)}
          title={t("player.lyrics_offset")}
        >
          <TimeLine size={12} className={iconTone} />
          <span>{formatOffsetBadge(offsetMs)}</span>
        </button>

        <BarNudgeButton
          delta={LONG_STEP_MS}
          label={`${t("player.later")} (+0.1s)`}
        >
          <AddLine size={12} />
        </BarNudgeButton>
      </div>

      <AnimatePresence>
        {offsetOpen && (
          <OffsetPanel
            offsetMs={offsetMs}
            unit={unit}
            inputValue={inputValue}
            onReset={resetOffset}
            onUnitChange={setUnit}
            onInputChange={handleInputChange}
            onInputFocus={() => {
              isInputFocusedRef.current = true;
            }}
            onInputBlur={() => {
              isInputFocusedRef.current = false;
              setInputValue(offsetInputText(offsetMs, unit));
            }}
            onInputKeyDown={handleInputKeyDown}
            onAdjust={adjustOffset}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
