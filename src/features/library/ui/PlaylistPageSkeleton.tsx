import { memo, type ReactNode } from "react";
import { CoverListSkeleton } from "@/shared/ui";

const TRACK_TITLE_WIDTHS = [
  "w-[42%]",
  "w-[34%]",
  "w-[50%]",
  "w-[28%]",
  "w-[46%]",
  "w-[38%]",
  "w-[52%]",
  "w-[30%]",
];

const TRACK_ARTIST_WIDTHS = [
  "w-[24%]",
  "w-[18%]",
  "w-[28%]",
  "w-[22%]",
  "w-[32%]",
  "w-[20%]",
  "w-[26%]",
  "w-[16%]",
];

export interface PlaylistPageSkeletonProps {
  className?: string;
  colorSource?: string;
  artwork?: ReactNode;
  title?: string;
  subtitle?: string;
}

function PlaylistPageSkeletonComponent({
  className = "",
  colorSource,
  artwork,
  title,
  subtitle,
}: PlaylistPageSkeletonProps) {
  return (
    <CoverListSkeleton
      className={className}
      colorSource={colorSource}
      artwork={artwork}
      title={title}
      subtitle={subtitle}
      titleWidths={TRACK_TITLE_WIDTHS}
      artistWidths={TRACK_ARTIST_WIDTHS}
    />
  );
}

const PlaylistPageSkeleton = memo(PlaylistPageSkeletonComponent);
export default PlaylistPageSkeleton;
