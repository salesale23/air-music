import CoverImage from "@/features/covers/ui/CoverImage";
import { COVER_IMAGE_HOVER_CLASS, COVER_SQUARE_CLASS } from "@/shared/ui";

export interface ReleaseCoverTileProps {
  coverUrl: string;
  title: string;
}

export default function ReleaseCoverTile({ coverUrl, title }: ReleaseCoverTileProps) {
  return (
    <div className={COVER_SQUARE_CLASS}>
      {coverUrl && (
        <CoverImage src={coverUrl} alt={title} fill sizes="(max-width: 768px) 50vw, (max-width: 1200px) 25vw, 16vw" className={COVER_IMAGE_HOVER_CLASS} />
      )}
    </div>
  );
}
