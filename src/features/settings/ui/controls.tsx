import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getTranslationsForAllLocales } from "@/languages";
import { cn } from "@/shared/lib/utils";

const ROW_SURFACE_CLASS = "px-gutter-md";
const CHANGE_SETTLE_MS = 1200;
const DESCRIPTION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DESCRIPTION_ENTER = { y: 30, opacity: 0, filter: "blur(3px)" };
const DESCRIPTION_REST = { y: 0, opacity: 1, filter: "blur(0px)" };
const DESCRIPTION_LEAVE = { y: -12, opacity: 0, filter: "blur(4px)" };
const DESCRIPTION_MOTION = { duration: 0.45, ease: DESCRIPTION_EASE };

// Redesign look (rd tokens): plain rows inside a surface-container card, separated by 1px outline dividers.
const ROW_CLASS = cn(
  ROW_SURFACE_CLASS,
  "flex min-h-[64px] items-center justify-between gap-gutter-md border-t border-rd-outline-variant py-[12px] first:border-t-0",
);
const BLOCK_CLASS = cn(
  ROW_SURFACE_CLASS,
  "flex flex-col gap-gutter-sm border-t border-rd-outline-variant py-[14px] first:border-t-0",
);
const ICON_WRAP_CLASS =
  "flex shrink-0 self-start pt-[2px] text-rd-on-surface-variant [&_svg]:h-[18px] [&_svg]:w-[18px]";
const TITLE_CLASS =
  "text-pretty font-rd-display text-rd-title-md text-rd-on-surface";
const DESCRIPTION_CLASS =
  "relative block max-w-[480px] text-pretty font-rd-display text-rd-body-md text-rd-on-surface-variant";
const CARD_CLASS =
  "overflow-hidden rounded-rd-lg border border-rd-outline-variant bg-rd-surface-container";

/** bumping this counter lets the description animate again when its text changes after mount */
function useChangeVersion(value: string | undefined): number {
  const mountedAt = useRef(Date.now());
  const previous = useRef(value);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (Date.now() - mountedAt.current > CHANGE_SETTLE_MS) {
      setVersion((count) => count + 1);
    }
  }, [value]);
  return version;
}

interface SearchableProps {
  title: string;
  description?: string;
  titleKey?: string;
  descKey?: string;
  searchQuery?: string;
}

/** collects every piece of text a row can be found by: what is shown plus all translations of its keys */
function textsForMatch({
  title,
  description,
  titleKey,
  descKey,
}: SearchableProps): string[] {
  const texts = [title, description ?? ""];
  if (titleKey) texts.push(...getTranslationsForAllLocales(titleKey));
  if (descKey) texts.push(...getTranslationsForAllLocales(descKey));
  return texts;
}

function matchesSearch(props: SearchableProps): boolean {
  const query = props.searchQuery?.toLowerCase().trim();
  if (!query) return true;
  return textsForMatch(props).some((text) =>
    text.toLowerCase().includes(query),
  );
}

function RowText({ title, description }: SearchableProps) {
  const version = useChangeVersion(description);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
      <span className={TITLE_CLASS}>{title}</span>
      {description ? (
        <span className={DESCRIPTION_CLASS}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={version}
              className="block"
              initial={DESCRIPTION_ENTER}
              animate={DESCRIPTION_REST}
              exit={DESCRIPTION_LEAVE}
              transition={DESCRIPTION_MOTION}
            >
              {description}
            </motion.span>
          </AnimatePresence>
        </span>
      ) : null}
    </div>
  );
}

interface SettingRowProps extends SearchableProps {
  control?: ReactNode;
  icon?: ReactNode;
  explained?: boolean;
}

export function SettingRow({ control, icon, ...text }: SettingRowProps) {
  if (!matchesSearch(text)) return null;

  return (
    <div className={ROW_CLASS}>
      {icon ? <span className={ICON_WRAP_CLASS}>{icon}</span> : null}
      <RowText {...text} />
      {control ? <div className="shrink-0">{control}</div> : null}
    </div>
  );
}

/**
 * A titled group that sits straight on the page instead of inside a card (the theme tiles
 * in the mockup): title + description as the heading, then whatever control follows.
 */
export function SettingGroup({
  children,
  ...text
}: SearchableProps & { children: ReactNode }) {
  if (!matchesSearch(text)) return null;

  return (
    <section className="flex flex-col gap-gutter-sm">
      <div className="flex flex-col gap-[2px] px-gutter-xs">
        <h4 className="m-0 font-rd-display text-rd-title-md text-rd-on-surface">
          {text.title}
        </h4>
        {text.description ? (
          <p className="m-0 font-rd-display text-rd-body-md text-rd-on-surface-variant">
            {text.description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

interface SettingBlockProps extends SearchableProps {
  children: ReactNode;
}

export function SettingBlock({ children, ...text }: SettingBlockProps) {
  if (!matchesSearch(text)) return null;

  return (
    <div className={BLOCK_CLASS}>
      <RowText {...text} />
      {children}
    </div>
  );
}

export function SettingSection({
  label,
  action,
  children,
}: {
  label?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col [&:has(>[data-settings-card]>div:empty)]:hidden">
      {label ? (
        <div className="flex items-center justify-between gap-gutter-sm px-gutter-sm pb-gutter-sm">
          <h4 className="m-0 font-rd-mono text-rd-mono-sm font-[500] uppercase tracking-widest text-rd-on-surface-variant">
            {label}
          </h4>
          {action ? (
            <div className="flex shrink-0">{action}</div>
          ) : null}
        </div>
      ) : null}
      <div data-settings-card className={CARD_CLASS}>
        <div className="flex flex-col">{children}</div>
      </div>
    </section>
  );
}

export { SegmentedControl } from "@/shared/ui";
