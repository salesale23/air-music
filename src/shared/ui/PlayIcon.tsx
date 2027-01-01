import type { ComponentProps } from "react";
import { PlayFill } from "@mingcute/react";

type PlayIconProps = ComponentProps<typeof PlayFill>;

const DEFAULT_ICON_SIZE = 16;

/**
 * The play glyph used next to labels in buttons and menus. One place to tune
 * its size and optical alignment instead of every call site.
 */
export default function PlayIcon({
  size = DEFAULT_ICON_SIZE,
  ...rest
}: PlayIconProps) {
  return <PlayFill size={size} {...rest} />;
}
