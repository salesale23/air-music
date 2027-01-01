import type { ReactNode as Node } from "react";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { useGlideHeight as useAnimatedSectionHeight } from "./useGlideHeight";
import HiddenEyeIcon from "~icons/ph/eye-slash";

interface HiddenModulesProps {
  columns: string[][];
  dragging: boolean;
  renderCard: (key: string) => Node;
}

const SECTION_BOX =
  "flex flex-col gap-3 rounded-item border border-dashed border-border-primary p-3 transition-colors duration-150";
const HEADER_ROW = "flex min-w-0 items-baseline justify-between gap-3";
const HEADING_TEXT =
  "m-0 flex items-center gap-2 text-xl font-[600] tracking-[-0.04em] text-text-primary/80";
const CAPTION_TEXT = "shrink-0 text-title text-text-tertiary";
const EMPTY_TEXT = "m-0 py-6 text-center text-body text-text-tertiary";
const COLUMN_GRID = "grid grid-cols-2 items-start gap-3";
const COLUMN_STACK = "flex min-w-0 flex-col gap-3";
const ICON_CLASS = "shrink-0";
const DRAG_BORDER = "border-text-tertiary";

/** the owner's hidden drawer below the profile: modules that are not on it (each module appears once), laid out in two columns; dragging one up shows it */
export function HiddenModules({
  columns,
  dragging,
  renderCard,
}: HiddenModulesProps) {
  const { t: tr } = useTr();
  const sectionRef = useAnimatedSectionHeight<HTMLElement>();
  const noModules = columns.every((column) => column.length === 0);

  return (
    <section
      ref={sectionRef}
      data-hidden-modules=""
      className={cx(SECTION_BOX, dragging ? DRAG_BORDER : false)}
    >
      <header className={HEADER_ROW}>
        <h3 className={HEADING_TEXT}>
          <HiddenEyeIcon width={20} height={20} className={ICON_CLASS} />
          {tr("profile.hidden_title")}
        </h3>
        <span className={CAPTION_TEXT}>{tr("profile.hidden_caption")}</span>
      </header>
      {noModules ? (
        <p className={EMPTY_TEXT}>{tr("profile.hidden_empty")}</p>
      ) : (
        <div className={COLUMN_GRID}>
          {columns.map((column, columnIndex) => (
            <div key={columnIndex} className={COLUMN_STACK}>
              {column.map(renderCard)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
