import { useLocalFilesCover } from "../../hooks/useLikesCover";
import LibraryCoverImage from "../../ui/LibraryCoverImage";

interface LocalFilesCoverProps {
  className?: string;
}

export default function LocalFilesCover({ className }: LocalFilesCoverProps) {
  const cover = useLocalFilesCover();
  return <LibraryCoverImage src={cover} className={className} />;
}
