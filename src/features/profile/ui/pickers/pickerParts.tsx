import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CloseCircleFill, SearchLine } from "@mingcute/react";
import { AnimatePresence, motion } from "framer-motion";
import { useTranslation } from "@/languages";
import { useScrollFade } from "@/shared/hooks";
import { cn } from "@/shared/lib";
import Dialog from "@/shared/ui/Dialog";
import {
  DialogActions,
  DialogButton,
  DialogHeader,
  FLAT_BACKDROP_CLASS,
  FLAT_PANEL_CLASS,
  ROW_TITLE_CLASS,
} from "@/shared/ui";
import { MODULE_TEXT_STACK_CLASS } from "../modules/ModuleCard";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
/** quick and settled, no bounce: what every picker motion uses */
export const PICKER_SPRING = {
  type: "spring",
  stiffness: 520,
  damping: 40,
  mass: 0.8,
} as const;

/** the dialog's own entrance (`Dialog`, 0.2 s) and a margin: the size springs only after it */
const OPEN_SETTLE_MS = 320;
/** how long a load runs before the grey rows show: a quick answer goes straight to the list */
const SKELETON_DELAY_MS = 220;
const SKELETON_COUNT = 5;
const STAGGER_MS = 80;

const FADE_IN = {
  opacity: 1,
  transition: { duration: 0.2, ease: EASE },
};
const FADE_OUT = {
  opacity: 0,
  transition: { duration: 0.12, ease: "easeOut" as const },
};

const STEP_VARIANTS = {
  enter: (direction: number) => ({ opacity: 0, x: 28 * direction }),
  center: {
    opacity: 1,
    x: 0,
    transition: { ...PICKER_SPRING, opacity: { duration: 0.18 } },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: -20 * direction,
    transition: { duration: 0.14, ease: "easeIn" as const },
  }),
};

const CLS = {
  searchPlate:
    "group flex h-10 shrink-0 cursor-text items-center gap-2 rounded-item bg-fill px-3 transition-colors duration-150 hover:bg-fill-hover focus-within:bg-fill-strong",
  searchIcon:
    "shrink-0 text-text-tertiary transition-colors duration-150 group-focus-within:text-text-primary",
  searchInput:
    "w-full min-w-0 border-0 bg-transparent p-0 text-label font-[500] text-text-primary outline-none placeholder:font-[400] placeholder:text-text-tertiary",
  clearButton:
    "-mr-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-text-tertiary transition-colors duration-150 hover:text-text-primary",
  rowBase:
    "group flex w-full shrink-0 cursor-pointer items-center gap-3 rounded-item border-0 p-1.5 pr-3 text-left transition-[background-color,transform,opacity] duration-150 enabled:active:scale-[0.985] disabled:cursor-default",
  rowIdle: "bg-transparent enabled:hover:bg-fill",
  rowSelected: "bg-fill-strong",
  rowDisabled: "opacity-45",
  caption: "truncate text-caption font-[500] text-text-secondary",
  sectionLabel:
    "shrink-0 px-1.5 pt-0.5 pb-1 text-caption font-[600] text-text-tertiary",
  skeletonRow: "flex shrink-0 animate-pulse items-center gap-3 p-1.5",
  skeletonTitle: "h-3 rounded-full bg-fill",
  skeletonLine: "h-2.5 rounded-full bg-fill-subtle",
  countActive: "bg-btn-primary-bg text-btn-primary-text",
  countIdle: "bg-fill text-text-tertiary",
  trailingEmpty:
    "size-6 shrink-0 rounded-full border-2 border-border-alpha-33 transition-colors duration-150 group-enabled:group-hover:border-text-tertiary",
  trailingFilled:
    "flex size-6 shrink-0 items-center justify-center rounded-full bg-btn-primary-bg text-[12px] font-[700] text-btn-primary-text",
  noteWrap: "m-auto flex flex-col items-center gap-2.5 py-8 text-center",
  noteIcon:
    "flex size-11 items-center justify-center rounded-full bg-fill text-text-tertiary",
  noteText: "m-0 max-w-[240px] text-body font-[500] text-text-tertiary",
} as const;

interface FadeSwapProps {
  swapKey: string;
  children: ReactNode;
  className?: string;
  /** a scrolling list: its edges fade out where there is more to scroll (useScrollFade) */
  scrollFade?: boolean;
}

/**
 * Cross-fades its content when `swapKey` changes (loading → the list, the list → empty): the
 * new one comes in while the old one leaves, nothing waits. The leaving one is taken out of the
 * layout at once (`popLayout`), so the size follows the new content from the first frame.
 */
export function FadeSwap({
  swapKey,
  children,
  className,
  scrollFade = false,
}: FadeSwapProps) {
  const fade = useScrollFade<HTMLDivElement>();
  // the step coming in takes the fade; the one leaving never hands it back (null)
  const attachFade = scrollFade
    ? (node: HTMLDivElement | null) => {
        if (node) fade.attach(node);
      }
    : undefined;

  return (
    <div className="relative flex flex-1 flex-col">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={swapKey}
          ref={attachFade}
          onScroll={scrollFade ? fade.onScroll : undefined}
          style={scrollFade ? fade.style : undefined}
          initial={{ opacity: 0 }}
          animate={FADE_IN}
          exit={FADE_OUT}
          // grow, not flex-1: a basis of 0% in the dialog's column (no set height) falls back to
          // the content, which ignored a list's own height and pushed the buttons out unscrolled
          className={cn("grow", className)}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

interface StepSwapProps {
  stepKey: string;
  direction: 1 | -1;
  children: ReactNode;
  className?: string;
}

/**
 * A step of a picker: the new one springs in from the side it comes from while the old one
 * slips out the other way; `direction` 1 goes forward (the song → its lines), -1 back. The old
 * step leaves the layout at once (`popLayout`), so the dialog resizes together with the slide,
 * not after it.
 */
export function StepSwap({
  stepKey,
  direction,
  children,
  className,
}: StepSwapProps) {
  return (
    <div className="relative min-h-0">
      <AnimatePresence initial={false} custom={direction} mode="popLayout">
        <motion.div
          key={stepKey}
          custom={direction}
          variants={STEP_VARIANTS}
          initial="enter"
          animate="center"
          exit="exit"
          className={cn(className, "min-w-0")}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/**
 * The dialog's content with its height following the content on a spring, so a part that comes or
 * goes (the chosen song, a search, a longer hint) resizes the dialog smoothly instead of jumping.
 * It holds the dialog's padding, so a sliding step is clipped at the dialog's edges.
 */
export function AutoHeight({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");

  useLayoutEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    // the exact (fractional) layout height; offsetHeight rounds, and the half pixel it drops
    // made the centred dialog settle a little lower once the spring caught up; the observer
    // reports the exact one right after observe
    let measured = node.offsetHeight;
    let pinned = false;
    const watcher = new ResizeObserver((entries) => {
      const box = entries[0]?.borderBoxSize?.[0];
      measured = box?.blockSize ?? node.offsetHeight;
      if (pinned) setHeight(measured);
    });
    watcher.observe(node);
    // while the dialog opens, the box simply follows its content (auto); after that it pins the
    // height it has, which looks the same, and springs from there on every change
    const settle = setTimeout(() => {
      pinned = true;
      setHeight(measured);
    }, OPEN_SETTLE_MS);
    return () => {
      clearTimeout(settle);
      watcher.disconnect();
    };
  }, []);

  return (
    <motion.div
      initial={false}
      animate={{ height }}
      transition={PICKER_SPRING}
      className="min-h-0 shrink-0 overflow-hidden"
    >
      <div ref={contentRef} className={cn("p-4", className)}>
        {children}
      </div>
    </motion.div>
  );
}

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}

/**
 * The pickers' search: a borderless plate like the fields of the profile editor; hovering and
 * focus only deepen the fill. A clear button shows once something is typed.
 */
export function SearchField({
  value,
  onChange,
  placeholder,
  autoFocus,
}: SearchFieldProps) {
  const { t } = useTranslation();
  const fieldRef = useRef<HTMLInputElement>(null);

  // not autoFocus: focusing scrolls the dialog's clipped boxes while it is still animating in,
  // and the content jerks once it settles
  useEffect(() => {
    if (autoFocus) fieldRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  return (
    <label className={CLS.searchPlate}>
      <SearchLine size={16} className={CLS.searchIcon} />
      <input
        ref={fieldRef}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className={CLS.searchInput}
      />
      <AnimatePresence initial={false}>
        {value ? (
          <motion.button
            key="clear"
            type="button"
            aria-label={t("common.clear_recent")}
            onClick={() => onChange("")}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.14, ease: EASE }}
            className={CLS.clearButton}
          >
            <CloseCircleFill size={16} />
          </motion.button>
        ) : null}
      </AnimatePresence>
    </label>
  );
}

interface CoverProps {
  url: string | null | undefined;
  icon: ReactNode;
  size?: number;
}

/** a square cover, or a tinted tile with the icon when there is none */
export function Cover({ url, icon, size = 44 }: CoverProps) {
  const box = { width: size, height: size };
  const tileClass =
    "flex shrink-0 items-center justify-center rounded-control bg-fill text-text-tertiary";

  return url ? (
    <img
      src={url}
      alt=""
      draggable={false}
      className="shrink-0 rounded-control object-cover"
      style={box}
    />
  ) : (
    <span className={tileClass} style={box}>
      {icon}
    </span>
  );
}

interface PickerRowProps {
  cover: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  trailing?: ReactNode;
  selected?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** one row of a picker list: a cover, two lines of text and something at the end */
export function PickerRow({
  cover,
  title,
  subtitle,
  trailing,
  selected,
  disabled,
  onClick,
}: PickerRowProps) {
  const stateClass = selected ? CLS.rowSelected : CLS.rowIdle;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(CLS.rowBase, stateClass, disabled && CLS.rowDisabled)}
    >
      {cover}
      <PickerRowText title={title} subtitle={subtitle} />
      {trailing}
    </button>
  );
}

/** the two text lines of a picker row: a title and a muted subtitle */
export function PickerRowText({
  title,
  subtitle,
}: {
  title: ReactNode;
  subtitle: ReactNode;
}) {
  return (
    <span className={MODULE_TEXT_STACK_CLASS}>
      <span className={ROW_TITLE_CLASS}>{title}</span>
      <span className={CLS.caption}>{subtitle}</span>
    </span>
  );
}

/** a small caption over a part of a list */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <span className={CLS.sectionLabel}>{children}</span>;
}

function barWidth(
  index: number,
  start: number,
  step: number,
  spread: number,
): string {
  return `${start - ((index * step) % spread)}%`;
}

/** grey rows standing in for a list that is loading, faded in only if the load takes a while */
export function SkeletonRows({
  count = SKELETON_COUNT,
  cover = true,
}: {
  count?: number;
  cover?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const rows = Array.from({ length: count }, (_, index) => index);
  return (
    <div
      aria-hidden
      className={cn(
        "flex flex-col gap-1 transition-opacity duration-200",
        visible ? "opacity-100" : "opacity-0",
      )}
    >
      {rows.map((index) => (
        <div
          key={index}
          className={CLS.skeletonRow}
          style={{ animationDelay: `${index * STAGGER_MS}ms` }}
        >
          {cover ? (
            <span className="size-11 shrink-0 rounded-control bg-fill" />
          ) : null}
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span
              className={CLS.skeletonTitle}
              style={{ width: barWidth(index, 70, 13, 30) }}
            />
            {cover ? (
              <span
                className={CLS.skeletonLine}
                style={{ width: barWidth(index, 40, 7, 15) }}
              />
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

/** the ordered pick a picker dialog keeps: toggling adds up to the cap or removes, order kept */
export function usePickerSelection(selected: string[], max: number) {
  const [picked, setPicked] = useState<string[]>(selected);

  const toggle = (id: string) => {
    setPicked((prev) => {
      if (prev.includes(id)) return prev.filter((entry) => entry !== id);
      return prev.length >= max ? prev : [...prev, id];
    });
  };

  return { picked, setPicked, toggle };
}

/** the dialog header counter: lit once the pick is a valid count, plain otherwise */
export function CountBadge({
  count,
  max,
  active,
}: {
  count: number;
  max: number;
  active: boolean;
}) {
  return (
    <span
      className={cn(
        "flex h-7 items-center rounded-control px-2.5 text-body font-[600] tabular-nums transition-colors duration-150",
        active ? CLS.countActive : CLS.countIdle,
      )}
    >
      {count} / {max}
    </span>
  );
}

/** the end of a picker row: the pick order when picked, an empty ring when not */
export function PickerTrailing({ index }: { index: number }) {
  if (index < 0) {
    return <span className={CLS.trailingEmpty} />;
  }
  return <span className={CLS.trailingFilled}>{index + 1}</span>;
}

interface PickerShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  count: number;
  max: number;
  countActive: boolean;
  /** search field shown above the list; omit it when the list is short or not loaded yet */
  search: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
  } | null;
  swapKey: string;
  confirmLabel: string;
  confirmDisabled: boolean;
  onConfirm: () => void;
  children: ReactNode;
}

/** the frame every picker dialog shares: header with count, optional search, a fading list and the cancel/confirm pair */
export function PickerShell({
  open,
  onClose,
  title,
  description,
  count,
  max,
  countActive,
  search,
  swapKey,
  confirmLabel,
  confirmDisabled,
  onConfirm,
  children,
}: PickerShellProps) {
  const { t } = useTranslation();
  const panelClass = `flex flex-col ${FLAT_PANEL_CLASS}`;
  const searchRow = search ? (
    <SearchField
      autoFocus
      value={search.value}
      onChange={search.onChange}
      placeholder={search.placeholder}
    />
  ) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next ? onClose() : undefined)}
      maxWidth={420}
      zIndex={260}
      backdropClassName={FLAT_BACKDROP_CLASS}
      className={panelClass}
    >
      <AutoHeight className="flex flex-col gap-3">
        <DialogHeader
          title={title}
          description={description}
          trailing={<CountBadge count={count} max={max} active={countActive} />}
        />
        {searchRow}
        <FadeSwap
          swapKey={swapKey}
          scrollFade
          className="-mx-1 flex h-[min(50vh,340px)] flex-col gap-1 overflow-y-auto px-1"
        >
          {children}
        </FadeSwap>
        <DialogActions>
          <DialogButton type="button" onClick={onClose}>
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            type="button"
            variant="primary"
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </DialogButton>
        </DialogActions>
      </AutoHeight>
    </Dialog>
  );
}

/** an empty or failed list: an icon in a soft circle and one line under it */
export function PickerNote({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className={CLS.noteWrap}>
      <span className={CLS.noteIcon}>{icon}</span>
      <p className={CLS.noteText}>{text}</p>
    </div>
  );
}
