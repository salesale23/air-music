import { Link } from "react-router-dom";
import { useContextMenu } from "@/shared/hooks";
import PlayIcon from "@/shared/ui/PlayIcon";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import ExplicitBadge from "@/shared/ui/ExplicitBadge";
import { CARD_SUBTITLE_CLASS, CARD_TITLE_CLASS } from "@/shared/ui";
import CoverImage from "@/features/covers/ui/CoverImage";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { useTranslation } from "@/languages";
import { playerEngine } from "@/features/player";
import { useSongMenuItems } from "@/features/player/hooks/useSongMenuItems";
import {
  fetchCollection,
  prefetchCollection,
} from "@/features/collection/hooks/useCollection";
import {
  collectionPath,
  collectionPreviewState,
  releasePath,
} from "@/features/collection/lib/collectionPreview";
import { releaseClick } from "@/features/collection/lib/openRelease";

export interface LatestReleaseCardProps {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  releaseType: "album" | "single" | "ep";
  year?: string;
  trackCount?: number;
  explicit?: boolean;
}

type ReleaseKind = LatestReleaseCardProps["releaseType"];
type Translate = (key: string) => string;

const RELEASE_DETAILS_SEPARATOR = " · ";
const COVER_SIZE = "64px";

/** albums open their collection page; singles and EPs open the release page */
function targetPathFor(id: string, releaseType: ReleaseKind): string {
  if (releaseType === "album") return collectionPath("album", id);
  return releasePath(id);
}

/** the line under the title: kind, year and track count, with whatever is missing left out */
function releaseDetails(
  t: Translate,
  releaseType: ReleaseKind,
  year: string | undefined,
  trackCount: number | undefined,
): string {
  const pieces: string[] = [t(`collection.${releaseType}`)];
  if (year) pieces.push(year);
  if (trackCount && trackCount > 1) {
    pieces.push(`${trackCount} ${t("collection.tracks_count")}`);
  }
  return pieces.join(RELEASE_DETAILS_SEPARATOR);
}

/** loads the release and starts it from the top, queueing the rest of it behind the first track */
async function playRelease(id: string): Promise<void> {
  playerEngine.primeUserGesture();
  const data = await fetchCollection("album", id).catch(() => null);
  const firstTrack = data?.tracks[0];
  if (!data || !firstTrack) return;
  playerEngine.clearQueue();
  playerEngine.playTrack(firstTrack, data.tracks, `album:${id}`, data.coverUrl);
}

function ReleasePlayOverlay() {
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
      {/* the triangle's visual centre sits left of its box */}
      <PlayIcon size={16} className="translate-x-[1px]" />
    </span>
  );
}

function ReleaseMetaLine({
  explicit,
  details,
}: {
  explicit: boolean;
  details: string;
}) {
  return (
    <span className="flex items-center gap-[5px] truncate text-body text-text-secondary">
      {explicit && <ExplicitBadge />}
      <span className="truncate">{details}</span>
    </span>
  );
}

// the artist's newest release as a tile in the artist hero, across from the title:
// cover, title and "Single · 2026"; the cover plays the release (play shows on hover),
// the text opens it, the release menu opens on right click like the other cards
export default function LatestReleaseCard({
  id,
  title,
  artist,
  coverUrl,
  releaseType,
  year,
  trackCount,
  explicit = false,
}: LatestReleaseCardProps) {
  const { t } = useTranslation();
  const navigate = useStableNavigate();
  const menuItems = useSongMenuItems({
    id,
    title,
    artists: artist,
    coverUrl,
    searchType: "album",
    totalTracks: trackCount,
  });
  const contextMenu = useContextMenu(menuItems.length > 0);

  const pagePath = targetPathFor(id, releaseType);
  const previewState = collectionPreviewState({ coverUrl, title });
  const detailLine = releaseDetails(t, releaseType, year, trackCount);

  const openRelease = (event: React.MouseEvent<HTMLAnchorElement>) => {
    // opens (or plays, for a one-track single) like the release cards do
    releaseClick(event, id, () => navigate(pagePath, previewState), {
      releaseType: releaseType === "album" ? undefined : releaseType,
      trackCount,
    });
  };

  return (
    <div
      onContextMenu={contextMenu.onContextMenu}
      className="flex items-center gap-[12px] rounded-[12px] p-[8px] pr-[14px] bg-bg-panel border border-border-primary/50"
    >
      <button
        type="button"
        onClick={() => void playRelease(id)}
        aria-label={t("artist.play")}
        title={t("artist.play")}
        className="group relative size-[64px] shrink-0 cursor-pointer overflow-hidden rounded-[8px] border-0 bg-border-alpha-14 p-0"
      >
        {coverUrl ? (
          <CoverImage
            src={coverUrl}
            alt={title}
            fill
            sizes={COVER_SIZE}
            className="object-cover"
          />
        ) : null}
        <ReleasePlayOverlay />
      </button>
      <Link
        to={pagePath}
        state={previewState}
        onPointerDown={() => prefetchCollection("album", id)}
        onClick={openRelease}
        className="flex min-w-0 flex-1 no-underline"
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={CARD_SUBTITLE_CLASS}>
            {t("artist.latest_release")}
          </span>
          <span className={CARD_TITLE_CLASS}>{title}</span>
          <ReleaseMetaLine explicit={explicit} details={detailLine} />
        </div>
      </Link>
      {menuItems.length > 0 ? (
        <DropdownMenu
          trigger={<span />}
          items={menuItems}
          open={contextMenu.open}
          onOpenChange={contextMenu.onOpenChange}
          position={contextMenu.position}
        />
      ) : null}
    </div>
  );
}
