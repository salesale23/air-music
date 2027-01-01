import {
  collectionPath,
  collectionPreviewState,
} from "../lib/collectionPreview";
import { prefetchCollection } from "../hooks/useCollection";
import { memo, type ReactNode } from "react";
import type { DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import ExplicitBadge from "@/shared/ui/ExplicitBadge";
import { useReleaseMenu } from "../hooks/useReleaseMenu";
import ReleaseCardBody, { ReleaseMetaDot } from "./ReleaseCardBody";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { isSingleRelease, releaseClick } from "../lib/openRelease";

export interface AlbumCardProps {
  id: string;
  title: string;
  coverUrl: string;
  year?: string;
  explicit?: boolean;
  trackCount?: number;
  subtitle?: string;
  badge?: ReactNode;
  className?: string;
  menuItems?: DropdownMenuItem[];
}

function AlbumCard({
  id,
  title,
  coverUrl,
  year,
  explicit = false,
  trackCount,
  subtitle,
  badge,
  className = "",
  menuItems,
}: AlbumCardProps) {
  const navigate = useStableNavigate();
  const { menu, onContextMenu } = useReleaseMenu(menuItems ?? []);
  const openPath = collectionPath("album", id);
  const previewState = collectionPreviewState({ coverUrl, title, subtitle });

  return (
    <ReleaseCardBody
      to={openPath}
      state={previewState}
      onPointerDown={() => prefetchCollection("album", id)}
      onClick={(event) => {
        if (isSingleRelease({ trackCount }) === false) return;
        releaseClick(event, id, () => navigate(openPath, previewState), {
          trackCount,
        });
      }}
      onContextMenu={onContextMenu}
      coverUrl={coverUrl}
      title={title}
      linkClassName={className}
      menu={menu}
    >
      {badge}
      {explicit && <ExplicitBadge />}
      {subtitle ? (
        <span className="truncate">{subtitle}</span>
      ) : (
        <>
          {year && <span>{year}</span>}
          {year && trackCount && <ReleaseMetaDot />}
          {trackCount && <span>{trackCount} tracks</span>}
        </>
      )}
    </ReleaseCardBody>
  );
}

export default memo(AlbumCard);
