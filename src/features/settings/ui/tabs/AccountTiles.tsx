import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/shared/lib";
import { SMOOTH_EASE } from "./StorageOverview";

const DISARM_AFTER_MS = 3000;

const TILE_BASE_CLASS =
  "flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-control";
const TILE_DANGER_CLASS =
  "bg-[#ff3b30]/[0.12] text-[#ff3b30] dark:text-[#ff453a]";
const TILE_NEUTRAL_CLASS = "bg-fill text-text-secondary";

export function Tile({
  children,
  danger = false,
}: {
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <span
      className={cn(
        TILE_BASE_CLASS,
        danger ? TILE_DANGER_CLASS : TILE_NEUTRAL_CLASS,
      )}
    >
      {children}
    </span>
  );
}

const ROW_TITLE_CLASS =
  "flex min-w-0 items-center gap-[6px] text-label font-[500] leading-[18px] tracking-[-0.005em] text-text-primary";
const ROW_DESCRIPTION_CLASS =
  "truncate text-caption leading-[17px] text-text-tertiary";

export function TileRow({
  tile,
  title,
  description,
  control,
}: {
  tile: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  control?: ReactNode;
}) {
  return (
    <div className="flex min-h-[52px] items-center gap-[14px] px-[16px] py-[10px]">
      {tile}
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className={ROW_TITLE_CLASS}>{title}</span>
        {description ? (
          <RollText value={description} className={ROW_DESCRIPTION_CLASS} />
        ) : null}
      </div>
      {control ? <div className="shrink-0">{control}</div> : null}
    </div>
  );
}

export const ROLL_EASE = [0.22, 1, 0.36, 1] as const;

const ROLL_ENTER = { y: "100%", opacity: 0 };
const ROLL_REST = { y: "0%", opacity: 1 };
const ROLL_TIMING = { duration: 0.28, ease: ROLL_EASE };
const ROLL_EXIT = {
  y: "-100%",
  opacity: 0,
  transition: { duration: 0.28, ease: ROLL_EASE, opacity: { duration: 0.12 } },
};
const ROLL_LINE_PLACE = "col-start-1 row-start-1";

/** one line of a rolling swap: in from below, out through the top */
function RollLine({
  value,
  className,
}: {
  value: ReactNode;
  className: string;
}) {
  return (
    <motion.span
      className={className}
      initial={ROLL_ENTER}
      animate={ROLL_REST}
      exit={ROLL_EXIT}
      transition={ROLL_TIMING}
    >
      {value}
    </motion.span>
  );
}

/** text or number values roll over when they change; anything else renders as it is */
function rollKey(value: ReactNode): string | null {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return null;
}

export function RollText({
  value,
  className,
}: {
  value: ReactNode;
  className?: string;
}) {
  const key = rollKey(value);
  if (key === null) return <span className={className}>{value}</span>;
  return (
    <span className={cn("relative grid overflow-hidden", className)}>
      <AnimatePresence initial={false}>
        <RollLine
          key={key}
          value={value}
          className={cn(ROLL_LINE_PLACE, "min-w-0 truncate")}
        />
      </AnimatePresence>
    </span>
  );
}

const PILL_BASE_CLASS =
  "grid h-[30px] shrink-0 cursor-pointer place-items-center overflow-hidden whitespace-nowrap rounded-full border-0 px-[12px] text-body font-[500] transition-colors duration-300 disabled:cursor-default disabled:opacity-50";
const PILL_ACTIVE_CLASS =
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
const PILL_IDLE_CLASS = "bg-fill text-text-secondary";
const PILL_WITH_ICON_CLASS = "flex items-center gap-[5px]";
const PILL_GHOST_CLASS = cn(ROLL_LINE_PLACE, "invisible");

export function PlainPill({
  label,
  icon,
  onClick,
  disabled = false,
}: {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const active = hovered && !disabled;
  const [roll, setRoll] = useState({ active, key: 0 });
  if (roll.active !== active) setRoll({ active, key: roll.key + 1 });

  const withIcon = (
    <span className={PILL_WITH_ICON_CLASS}>
      {icon}
      {label}
    </span>
  );
  const shown = active && icon ? withIcon : label;
  // invisible copies of both looks keep the pill as wide as the wider one
  const ghosts: ReactNode[] = icon ? [label, withIcon] : [label];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className={cn(
        PILL_BASE_CLASS,
        active ? PILL_ACTIVE_CLASS : PILL_IDLE_CLASS,
      )}
    >
      {ghosts.map((ghost, index) => (
        <span key={index} aria-hidden className={PILL_GHOST_CLASS}>
          {ghost}
        </span>
      ))}
      <AnimatePresence initial={false}>
        <RollLine key={roll.key} value={shown} className={ROLL_LINE_PLACE} />
      </AnimatePresence>
    </button>
  );
}

const ICON_SIZE = 28;
const PADDING_LEFT = 10;
const PADDING_RIGHT = 4;

const EXPAND_BASE_CLASS =
  "relative flex h-[28px] shrink-0 cursor-pointer items-center justify-end overflow-hidden rounded-full border-0 text-caption font-[500] select-none transition-colors duration-300 disabled:cursor-default disabled:opacity-50";
const EXPAND_ARMED_CLASS = "bg-[#ff3b30] text-white dark:bg-[#ff453a]";
const EXPAND_OPEN_CLASS = "bg-fill text-text-primary";
const EXPAND_IDLE_CLASS = "bg-transparent text-text-tertiary";
const MEASURE_CLASS =
  "pointer-events-none invisible absolute whitespace-nowrap";
const WIDTH_MOTION = { duration: 0.4, ease: SMOOTH_EASE };
const SWAP_OFF = { x: 8, opacity: 0, filter: "blur(3px)" };
const SWAP_ON = { x: 0, opacity: 1, filter: "blur(0px)" };
const SWAP_MOTION = { duration: 0.3, ease: SMOOTH_EASE };

function measuredWidth(el: HTMLSpanElement | null): number {
  return el ? Math.ceil(el.offsetWidth) : 0;
}

/** an icon-only action that opens on hover, and on the first click arms itself to confirm on the next */
export function ExpandingAction({
  icon,
  label,
  confirmLabel,
  onConfirm,
  disabled = false,
}: {
  icon: ReactNode;
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [armed, setArmed] = useState(false);
  const labelRef = useRef<HTMLSpanElement>(null);
  const confirmRef = useRef<HTMLSpanElement>(null);
  const [textWidths, setTextWidths] = useState({ label: 0, confirm: 0 });
  const shown = armed ? confirmLabel : label;
  const open = hovered || armed;

  useLayoutEffect(() => {
    setTextWidths({
      label: measuredWidth(labelRef.current),
      confirm: measuredWidth(confirmRef.current),
    });
  }, [label, confirmLabel]);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), DISARM_AFTER_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  // never shrink when going from hover to armed: the left edge would retreat from under
  // the cursor, fire pointerleave and disarm right away
  const textWidth = armed
    ? Math.max(textWidths.label, textWidths.confirm)
    : textWidths.label;
  const width = open
    ? PADDING_LEFT + textWidth + ICON_SIZE + PADDING_RIGHT
    : ICON_SIZE + PADDING_RIGHT;
  const toneClass = armed
    ? EXPAND_ARMED_CLASS
    : open
      ? EXPAND_OPEN_CLASS
      : EXPAND_IDLE_CLASS;

  return (
    <motion.button
      type="button"
      aria-label={shown}
      disabled={disabled}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => {
        setHovered(false);
        setArmed(false);
      }}
      onClick={() => {
        setHovered(true);
        if (armed) {
          setArmed(false);
          onConfirm();
          return;
        }
        setArmed(true);
      }}
      initial={false}
      animate={{ width }}
      transition={WIDTH_MOTION}
      className={cn(EXPAND_BASE_CLASS, toneClass)}
      style={{
        paddingLeft: open ? PADDING_LEFT : 0,
        paddingRight: PADDING_RIGHT,
      }}
    >
      <span ref={labelRef} aria-hidden className={MEASURE_CLASS}>
        {label}
      </span>
      <span ref={confirmRef} aria-hidden className={MEASURE_CLASS}>
        {confirmLabel}
      </span>
      <AnimatePresence initial={false} mode="popLayout">
        {open ? (
          <motion.span
            key={shown}
            className="pointer-events-none flex-1 whitespace-nowrap text-center"
            initial={SWAP_OFF}
            animate={SWAP_ON}
            exit={SWAP_OFF}
            transition={SWAP_MOTION}
          >
            {shown}
          </motion.span>
        ) : null}
      </AnimatePresence>
      <span
        className="pointer-events-none flex shrink-0 items-center justify-center"
        style={{ width: ICON_SIZE, height: ICON_SIZE }}
      >
        {icon}
      </span>
    </motion.button>
  );
}

const CAPTION_BASE_CLASS = "m-0 px-[2px] text-caption leading-[17px]";
const CAPTION_DANGER_CLASS = "text-[#ff3b30] dark:text-[#ff453a]";
const CAPTION_MUTED_CLASS = "text-text-tertiary";

export function AccountCaption({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "danger";
}) {
  return (
    <p
      className={cn(
        CAPTION_BASE_CLASS,
        tone === "danger" ? CAPTION_DANGER_CLASS : CAPTION_MUTED_CLASS,
      )}
    >
      {children}
    </p>
  );
}
