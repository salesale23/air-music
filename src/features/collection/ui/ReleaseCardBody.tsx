import type {
  MouseEvent as ReactMouseEvent,
  MouseEventHandler,
  ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { CARD_TITLE_CLASS } from "@/shared/ui";
import ReleaseCoverTile from "./ReleaseCoverTile";

/** Separator dot between the pieces of a release's meta line. */
export function ReleaseMetaDot() {
  return (
    <span
      className="w-[3px] h-[3px] rounded-full bg-text-tertiary/40 shrink-0"
      aria-hidden
    />
  );
}

export interface ReleaseCardBodyProps {
  to: string;
  state?: unknown;
  onPointerDown: () => void;
  onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => void;
  onContextMenu: MouseEventHandler<HTMLDivElement>;
  coverUrl: string;
  title: string;
  /** extra classes for the link itself (grid sizing from the caller) */
  linkClassName?: string;
  /** classes for the outer element; omitted for cards laid out by their grid */
  wrapperClassName?: string;
  /** right-click menu returned by useReleaseMenu */
  menu: ReactNode;
  /** content of the meta line under the title */
  children: ReactNode;
}

/**
 * Shared tile of the album and release cards: cover on top, title and a
 * meta line underneath, wrapped in the link that opens (or plays) the release.
 */
export default function ReleaseCardBody({
  to,
  state,
  onPointerDown,
  onClick,
  onContextMenu,
  coverUrl,
  title,
  linkClassName = "",
  wrapperClassName,
  menu,
  children,
}: ReleaseCardBodyProps) {
  return (
    <div onContextMenu={onContextMenu} className={wrapperClassName}>
      <Link
        to={to}
        state={state}
        onPointerDown={onPointerDown}
        onClick={onClick}
        className={`group flex flex-col gap-[8px] no-underline cursor-pointer ${linkClassName}`}
      >
        <ReleaseCoverTile coverUrl={coverUrl} title={title} />
        <div className="flex flex-col">
          <span className={CARD_TITLE_CLASS}>
            {title}
          </span>
          <span className="flex items-center gap-[5px] truncate text-body text-text-tertiary">
            {children}
          </span>
        </div>
      </Link>
      {menu}
    </div>
  );
}
