import type { HTMLAttributes } from "react";
import { cn } from "@/shared/lib";

// Surface class tokens shared by panel variants and the list container.
export const PANEL_GLASS_CLASS =
  "rounded-panel bg-surface-glass backdrop-blur-2xl backdrop-saturate-150";

export const PANEL_FILL_CLASS =
  "rounded-control border border-border-primary bg-bg-panel";

const LIST_PANEL_CLASS =
  "mx-[24px] mt-[20px] mb-[24px] shrink-0 overflow-hidden rounded-panel border border-border-primary bg-bg-panel p-[4px]";

const GLASS_VARIANT = "glass";
const FILL_VARIANT = "fill";

export interface PanelProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "glass" | "fill";
}

/**
 * Two surface treatments used across the app: glass for floating containers
 * and fill for blocks placed inside them. Callers keep control of spacing.
 */
export default function Panel({
  variant = FILL_VARIANT,
  className,
  ...rest
}: PanelProps) {
  const surfaceClass =
    variant === GLASS_VARIANT ? PANEL_GLASS_CLASS : PANEL_FILL_CLASS;
  return <div className={cn(surfaceClass, className)} {...rest} />;
}

/**
 * Panel used for track lists under an entity hero (playlist, album, saved,
 * local, cached). It hugs its rows with the page's 24px gap below; long lists
 * scroll with the page and still stop above the mini player.
 */
export function ListPanel({
  className,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn(LIST_PANEL_CLASS, className)} {...rest} />;
}
