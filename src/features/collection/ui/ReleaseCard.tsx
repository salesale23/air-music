import ExplicitBadge from "@/shared/ui/ExplicitBadge";
import { useSongMenuItems } from "@/features/player/hooks/useSongMenuItems";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { prefetchCollection } from "../hooks/useCollection";
import { releaseClick } from "../lib/openRelease";
import { releasePath } from "../lib/collectionPreview";
import { useReleaseMenu } from "../hooks/useReleaseMenu";
import ReleaseCardBody, { ReleaseMetaDot } from "./ReleaseCardBody";

export interface ReleaseCardProps {
  id: string;
  title: string;
  coverUrl: string;
  releaseType: "single" | "ep";
  year?: string;
  explicit?: boolean;
  className?: string;
}

export default function ReleaseCard({
  id,
  title,
  coverUrl,
  releaseType,
  year,
  explicit = false,
  className = "",
}: ReleaseCardProps) {
  const label = releaseType === "ep" ? "EP" : "Single";
  const navigate = useStableNavigate();
  const path = releasePath(id);

  const menuItems = useSongMenuItems({
    id,
    title,
    artists: "",
    coverUrl,
    searchType: "album",
  });

  const { menu, onContextMenu } = useReleaseMenu(menuItems);

  return (
    <ReleaseCardBody
      to={path}
      onPointerDown={() => prefetchCollection("album", id)}
      onClick={(event) => {
        if (releaseType !== "single") return;
        releaseClick(event, id, () => navigate(path), { releaseType });
      }}
      onContextMenu={onContextMenu}
      coverUrl={coverUrl}
      title={title}
      linkClassName={className}
      wrapperClassName="relative"
      menu={menu}
    >
      {explicit && <ExplicitBadge />}
      <span>{label}</span>
      {year && (
        <>
          <ReleaseMetaDot />
          <span>{year}</span>
        </>
      )}
    </ReleaseCardBody>
  );
}
