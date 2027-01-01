import { RdIcon, type RdIconName } from "@/shared/ui/rd-icons/RdIcon";
import {
  LIB_CARD_CLASS,
  LIB_COVER_CLASS,
  LIB_ROW_CLASS,
  LIB_ROW_COVER_CLASS,
  LIB_ROW_MAIN_CLASS,
  LIB_SHIMMER_CLASS,
  LIB_SUBTITLE_MONO_CLASS,
  LIB_TEXT_STACK_CLASS,
  LIB_TILE_ICON_CLASS,
  LIB_TITLE_CLASS,
} from "./libraryRdClasses";

interface LibraryShelfCardProps {
  viewMode?: "grid" | "list";
  title: string;
  /** track count label; null shows a loading shimmer */
  count: string | null;
  /** gradient tile class (`rd-tile-*`) painted behind the glyph */
  tileClass: string;
  /** glyph centered on the gradient tile */
  icon: RdIconName;
  onOpen: () => void;
}

const ROW_ICON_CLASS = "pointer-events-none text-[#F4F3FF]";
const TILE_ICON_SIZE = 52;
const ROW_ICON_SIZE = 22;

/**
 * Grid/list card for the device-local library shelves (cached songs and local
 * files) shown on the Library page: a gradient tile with a centered glyph.
 */
export default function LibraryShelfCard({
  viewMode = "grid",
  title,
  count,
  tileClass,
  icon,
  onOpen,
}: LibraryShelfCardProps) {
  if (viewMode === "list") {
    return (
      <div onClick={onOpen} className={LIB_ROW_CLASS}>
        <div className={LIB_ROW_MAIN_CLASS}>
          <div className={`${LIB_ROW_COVER_CLASS} ${tileClass}`}>
            <RdIcon name={icon} size={ROW_ICON_SIZE} className={ROW_ICON_CLASS} />
          </div>
          <div className={LIB_TEXT_STACK_CLASS}>
            <h3 className={LIB_TITLE_CLASS} title={title}>
              {title}
            </h3>
            {count === null ? (
              <span className={LIB_SHIMMER_CLASS} />
            ) : (
              <p className={LIB_SUBTITLE_MONO_CLASS}>
                <span className="truncate">{count}</span>
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div onClick={onOpen} className={LIB_CARD_CLASS} draggable={false}>
      <div
        className={`${LIB_COVER_CLASS} ${tileClass} flex items-center justify-center`}
      >
        <RdIcon name={icon} size={TILE_ICON_SIZE} className={LIB_TILE_ICON_CLASS} />
      </div>
      <div className={LIB_TEXT_STACK_CLASS}>
        <span className={LIB_TITLE_CLASS} title={title}>
          {title}
        </span>
        {count === null ? (
          <span className={LIB_SHIMMER_CLASS} />
        ) : (
          <span className={LIB_SUBTITLE_MONO_CLASS}>
            <span className="truncate">{count}</span>
          </span>
        )}
      </div>
    </div>
  );
}
