import { YoutubeFill } from "@mingcute/react";
import { IconBadge } from "@/shared/ui";
import { useTranslation } from "@/languages";
import type { LibraryItemSource } from "../types";

export interface SourceBadgeProps {
  source?: LibraryItemSource;
  size?: "sm" | "md";
}

// Icon sizes for the two badge sizes and the only source that gets a badge.
const SMALL_ICON = 9;
const MEDIUM_ICON = 11;
const SMALL_SIZE = "sm";
const MEDIUM_SIZE = "md";
const BADGED_SOURCE = "youtube";
const LABEL_KEY = "library.source_youtube_music";

export default function SourceBadge({
  source,
  size = SMALL_SIZE,
}: SourceBadgeProps) {
  const { t } = useTranslation();
  if (source !== BADGED_SOURCE) return null;
  const iconSize = size === MEDIUM_SIZE ? MEDIUM_ICON : SMALL_ICON;
  const label = t(LABEL_KEY);
  return (
    <IconBadge
      icon={<YoutubeFill size={iconSize} />}
      label={label}
      size={size}
    />
  );
}
