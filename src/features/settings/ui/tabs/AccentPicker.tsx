import * as React from "react";
import * as ReactDOM from "react-dom";
import * as framer from "framer-motion";
import { useTranslation } from "@/languages";
import ColorField from "@/shared/ui/ColorField";
import * as sharedHooks from "@/shared/hooks";
import * as accentStore from "../../store/accentStore";
import { useIsDarkTheme } from "../../store/customizationStore";

const SWATCH_SIZE = 22;
const SWATCH_GAP = 10;
const RING_PADDING = 4;
const RING_STROKE = 2;
const COLOR_SLIDE_MS = 200;
const POPOVER_WIDTH = 216;
const WHEEL_SLICE_COUNT = 72;
const RIM_RADIUS = SWATCH_SIZE / 2 - 0.3;
const RAIL_HEIGHT = SWATCH_SIZE + RING_PADDING * 2;
const PRESETS: readonly accentStore.AccentColor[] = [
  accentStore.MONO_ACCENT,
  ...accentStore.ACCENT_COLORS,
];
const SLOT_COUNT = PRESETS.length + 1;
const RAIL_WIDTH =
  SLOT_COUNT * (SWATCH_SIZE + SWATCH_GAP) - SWATCH_GAP + RING_PADDING * 2;
const FIRST_CUSTOM = "#FF7A59";

const HUE_RED = [255, 255, 124, 95, 107, 255, 255] as const;
const HUE_GREEN = [95, 212, 255, 240, 123, 95, 95] as const;
const HUE_BLUE = [95, 95, 107, 255, 255, 225, 95] as const;
const HUE_CHANNELS = [HUE_RED, HUE_GREEN, HUE_BLUE] as const;

const ROW_CLASS = "relative flex items-center";
const RAIL_CLASS = "pointer-events-none absolute block max-w-none";
const RING_TRANSITION_CLASS =
  "transition-[cx,stroke] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";
const SWATCH_BUTTON_CLASS =
  "relative shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-text-primary/40";
const POPOVER_CLASS =
  "fixed z-[200] rounded-[14px] border-0 bg-bg-panel p-[14px] shadow-[0_12px_32px_rgba(0,0,0,0.35)]";

const POPOVER_INITIAL = { opacity: 0, scale: 0.96, y: -4 };
const POPOVER_ANIMATE = { opacity: 1, scale: 1, y: 0 };
const POPOVER_EXIT = { opacity: 0, scale: 0.96, y: -4 };
const POPOVER_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];
const POPOVER_TRANSITION = { duration: 0.16, ease: POPOVER_EASE };

interface PopoverAnchor {
  right: number;
  top: number;
}

interface PendingCommit {
  timer: number;
  commit: () => void;
}

function sampleChannel(channel: readonly number[], position: number): number {
  const lower = Math.min(Math.floor(position), channel.length - 2);
  const progress = position - lower;
  const start = channel[lower];
  return Math.round(start + (channel[lower + 1] - start) * progress);
}

function wheelColor(turn: number): string {
  const position = turn * (HUE_RED.length - 1);
  const channels = HUE_CHANNELS.map((channel) =>
    sampleChannel(channel, position),
  );
  return `rgb(${channels.join(",")})`;
}

function rimPoint(turn: number): [number, number] {
  const angle = turn * Math.PI * 2;
  return [Math.sin(angle) * RIM_RADIUS, -Math.cos(angle) * RIM_RADIUS];
}

function buildWheelSlices() {
  return Array.from({ length: WHEEL_SLICE_COUNT }, (_, slice) => {
    const [x0, y0] = rimPoint(slice / WHEEL_SLICE_COUNT);
    const [x1, y1] = rimPoint((slice + 1) / WHEEL_SLICE_COUNT);
    const arc = `A${RIM_RADIUS} ${RIM_RADIUS} 0 0 1 ${x1} ${y1}`;
    return {
      d: `M0 0L${x0} ${y0}${arc}Z`,
      fill: wheelColor((slice + 0.5) / WHEEL_SLICE_COUNT),
    };
  });
}

const WHEEL_SLICES = buildWheelSlices();

function slotCenter(slot: number): number {
  return RING_PADDING + SWATCH_SIZE / 2 + slot * (SWATCH_SIZE + SWATCH_GAP);
}

function useAccentSelection(
  value: accentStore.AccentColor,
  onChange: (color: accentStore.AccentColor) => void,
) {
  const [shown, setShown] = React.useState(value);
  const [transitionEnabled, setTransitionEnabled] = React.useState(false);
  const [lastCustom, setLastCustom] = React.useState(() =>
    accentStore.isCustomAccent(value) ? value : FIRST_CUSTOM,
  );
  const pending = React.useRef<PendingCommit | null>(null);

  React.useEffect(() => {
    setShown(value);
    if (accentStore.isCustomAccent(value)) setLastCustom(value);
  }, [value]);

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setTransitionEnabled(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  React.useEffect(
    () => () => {
      const queued = pending.current;
      if (!queued) return;
      window.clearTimeout(queued.timer);
      queued.commit();
    },
    [],
  );

  const cancelPendingTimer = () => {
    const queued = pending.current;
    if (!queued) return;
    window.clearTimeout(queued.timer);
    pending.current = null;
  };

  const queueSelection = (color: accentStore.AccentColor) => {
    setTransitionEnabled(true);
    setShown(color);
    cancelPendingTimer();
    const commit = () => {
      pending.current = null;
      onChange(color);
    };
    pending.current = {
      timer: window.setTimeout(commit, COLOR_SLIDE_MS),
      commit,
    };
  };

  const applyWheelColor = (color: string) => {
    cancelPendingTimer();
    setLastCustom(color);
    setShown(color);
    onChange(color);
  };

  return {
    shown,
    lastCustom,
    transitionEnabled,
    queueSelection,
    applyWheelColor,
  };
}

function AccentRail({
  dark,
  shown,
  activeSlot,
  transitionEnabled,
}: {
  dark: boolean;
  shown: accentStore.AccentColor;
  activeSlot: number;
  transitionEnabled: boolean;
}) {
  const middle = RAIL_HEIGHT / 2;
  const ringCenter = slotCenter(activeSlot);
  return (
    <svg
      aria-hidden
      width={RAIL_WIDTH}
      height={RAIL_HEIGHT}
      viewBox={`0 0 ${RAIL_WIDTH} ${RAIL_HEIGHT}`}
      className={RAIL_CLASS}
      style={{ left: -RING_PADDING, top: -RING_PADDING }}
    >
      {PRESETS.map((color, slot) => (
        <circle
          key={color}
          cx={slotCenter(slot)}
          cy={middle}
          r={SWATCH_SIZE / 2}
          fill={accentStore.accentTones(color, dark).fill}
        />
      ))}
      <g transform={`translate(${slotCenter(PRESETS.length)} ${middle})`}>
        {WHEEL_SLICES.map((slice) => (
          <path
            key={slice.d}
            d={slice.d}
            fill={slice.fill}
            stroke={slice.fill}
            strokeWidth={0.6}
          />
        ))}
      </g>
      <circle
        className={transitionEnabled ? RING_TRANSITION_CLASS : undefined}
        cx={ringCenter}
        cy={middle}
        r={RAIL_HEIGHT / 2 - RING_STROKE / 2}
        fill="none"
        strokeWidth={RING_STROKE}
        style={{
          cx: ringCenter,
          stroke: accentStore.accentTones(shown, dark).fill,
        }}
      />
    </svg>
  );
}

function SwatchButton({
  color,
  checked,
  label,
  onPick,
}: {
  color: accentStore.AccentColor;
  checked: boolean;
  label: string;
  onPick: (color: accentStore.AccentColor) => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onPick(color)}
      className={SWATCH_BUTTON_CLASS}
      style={{ width: SWATCH_SIZE, height: SWATCH_SIZE }}
    />
  );
}

function CustomSwatchButton({
  selected,
  expanded,
  label,
  onClick,
}: {
  selected: boolean;
  expanded: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-label={label}
      onClick={onClick}
      className={SWATCH_BUTTON_CLASS}
      style={{ width: SWATCH_SIZE, height: SWATCH_SIZE }}
    />
  );
}

function CustomColorPopover({
  open,
  anchor,
  popoverRef,
  value,
  onChange,
}: {
  open: boolean;
  anchor: PopoverAnchor | null;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  value: string;
  onChange: (color: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <framer.AnimatePresence>
      {open && anchor && (
        <framer.motion.div
          ref={popoverRef}
          role="dialog"
          aria-label={t("settings.accent.custom")}
          initial={POPOVER_INITIAL}
          animate={POPOVER_ANIMATE}
          exit={POPOVER_EXIT}
          transition={POPOVER_TRANSITION}
          className={POPOVER_CLASS}
          style={{
            right: anchor.right,
            top: anchor.top,
            width: POPOVER_WIDTH,
            transformOrigin: "top right",
          }}
        >
          <ColorField
            value={value}
            onChange={onChange}
            label={t("settings.accent.hue")}
          />
        </framer.motion.div>
      )}
    </framer.AnimatePresence>
  );
}

export function AccentPicker({
  value,
  onChange,
  label,
}: {
  value: accentStore.AccentColor;
  onChange: (color: accentStore.AccentColor) => void;
  label: string;
}) {
  const { t } = useTranslation();
  const dark = useIsDarkTheme();
  const {
    shown,
    lastCustom,
    transitionEnabled,
    queueSelection,
    applyWheelColor,
  } = useAccentSelection(value, onChange);
  const [open, setOpen] = React.useState(false);
  const [anchor, setAnchor] = React.useState<PopoverAnchor | null>(null);
  const rowRef = React.useRef<HTMLDivElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const custom = accentStore.isCustomAccent(shown);
  const activeSlot = custom
    ? SLOT_COUNT - 1
    : Math.max(0, PRESETS.indexOf(shown));

  React.useLayoutEffect(() => {
    const row = rowRef.current;
    if (!open || !row) return;
    const rect = row.getBoundingClientRect();
    setAnchor({
      right: Math.max(8, window.innerWidth - rect.right - RING_PADDING),
      top: rect.bottom + 10,
    });
  }, [open]);

  sharedHooks.useDismiss(open, () => setOpen(false), popoverRef, rowRef);

  const selectPreset = (color: accentStore.AccentColor) => {
    setOpen(false);
    queueSelection(color);
  };

  const toggleCustom = () => {
    if (open) {
      setOpen(false);
      return;
    }
    if (!custom) queueSelection(lastCustom);
    setOpen(true);
  };

  return (
    <div
      ref={rowRef}
      role="radiogroup"
      aria-label={label}
      className={ROW_CLASS}
      style={{ gap: SWATCH_GAP }}
    >
      <AccentRail
        dark={dark}
        shown={shown}
        activeSlot={activeSlot}
        transitionEnabled={transitionEnabled}
      />
      {PRESETS.map((color) => (
        <SwatchButton
          key={color}
          color={color}
          checked={color === shown}
          label={
            color === accentStore.MONO_ACCENT
              ? t("settings.accent.default")
              : color
          }
          onPick={selectPreset}
        />
      ))}
      <CustomSwatchButton
        selected={custom}
        expanded={open}
        label={t("settings.accent.custom")}
        onClick={toggleCustom}
      />
      {ReactDOM.createPortal(
        <CustomColorPopover
          open={open}
          anchor={anchor}
          popoverRef={popoverRef}
          value={lastCustom}
          onChange={applyWheelColor}
        />,
        document.body,
      )}
    </div>
  );
}
