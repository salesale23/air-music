import { memo, type ReactNode } from "react";

export interface SectionHeadingProps {
  /** Two-digit section number shown in the accent mono style, e.g. "01". */
  number: string;
  title: string;
  /** Right-hand text action (rendered only together with onAction). */
  actionLabel?: string;
  onAction?: () => void;
}

const ROW_CLASS = "flex items-baseline justify-between gap-gutter-md";
const LEAD_CLASS = "flex min-w-0 items-baseline gap-gutter-sm";
const NUMBER_CLASS =
  "shrink-0 font-rd-mono text-rd-mono-sm tabular-nums text-rd-accent";
const TITLE_CLASS =
  "m-0 truncate font-rd-display rd-wide text-rd-headline-md text-rd-on-surface";
const ACTION_CLASS =
  "shrink-0 cursor-pointer rounded-rd-sm font-rd-display text-rd-label-sm text-rd-on-surface-variant transition-colors duration-150 hover:text-rd-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

/** Numbered editorial heading: "01  Made for you" with an optional text action. */
function SectionHeading({
  number,
  title,
  actionLabel,
  onAction,
}: SectionHeadingProps) {
  return (
    <div className={ROW_CLASS}>
      <div className={LEAD_CLASS}>
        <span aria-hidden="true" className={NUMBER_CLASS}>
          {number}
        </span>
        <h2 className={TITLE_CLASS}>{title}</h2>
      </div>
      {actionLabel && onAction ? (
        <button type="button" onClick={onAction} className={ACTION_CLASS}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

const SECTION_BASE = "flex flex-col gap-gutter-md";
const SECTION_FIRST = SECTION_BASE;
const SECTION_AFTER = SECTION_BASE + " pt-gutter-lg";

/** Vertical rhythm between the home sections. */
export function HomeSection({
  first = false,
  children,
}: {
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={first ? SECTION_FIRST : SECTION_AFTER}>
      {children}
    </section>
  );
}

export default memo(SectionHeading);
