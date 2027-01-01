import { useCachedCover } from "../../hooks/useLikesCover";
import LibraryCoverImage from "../../ui/LibraryCoverImage";

export default function CachedSongsCover({
  className,
}: {
  className?: string;
}) {
  const cover = useCachedCover();
  return <LibraryCoverImage src={cover} className={className} />;
}
