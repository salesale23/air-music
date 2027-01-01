import type { CSSProperties, ReactNode } from "react";

interface TrackListEmptyStateProps {
  icon: ReactNode;
  title: string;
  subtitle: string;
  action?: ReactNode;
  style?: CSSProperties;
}

/** Title line of an empty-state block. */
export const EMPTY_STATE_TITLE_CLASS = "m-0 text-title font-[500] text-text-primary";

/** Centred empty state used by the library track pages. */
export default function TrackListEmptyState({
  icon,
  title,
  subtitle,
  action,
  style,
}: TrackListEmptyStateProps) {
  return (
    <div
      className="flex min-h-[50vh] flex-col items-center justify-center gap-[14px] text-center"
      style={style}
    >
      {icon}
      <div className="flex flex-col gap-[4px]">
        <p className={EMPTY_STATE_TITLE_CLASS}>{title}</p>
        <p className="m-0 max-w-[360px] text-body text-text-tertiary">
          {subtitle}
        </p>
      </div>
      {action}
    </div>
  );
}
