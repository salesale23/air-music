import { useSearchParams as useRouteParams } from "react-router-dom";
import { useStableNavigate as useStableGo } from "@/shared/hooks/useStableNavigate";
import { PlaylistByline as Byline } from "./PlaylistByline";
import PlayGlyph from "@/shared/ui/PlayIcon";
import { formatTrackLength as formatDuration } from "@/shared/utils/formatTime";
import { preloadCoverArt as warmCover } from "@/features/covers/lib/coverArt";
import {
  useCallback as useCb,
  useEffect as useEff,
  useLayoutEffect as useLayout,
  useMemo as useMem,
  useRef as useBox,
  useState as useS,
  memo as memoize,
  Suspense as Boundary,
} from "react";
import { useVirtualizer as useRowsVirtualizer } from "@tanstack/react-virtual";
import PageSkeleton from "./PlaylistPageSkeleton";
import { EMPTY_STATE_TITLE_CLASS as EMPTY_TITLE } from "./TrackListEmptyState";
import {
  useToast as useNotifier,
  ReorderDropPlaceholder as DropSlot,
  FloatingDragCard as DragCard,
  CoverBanner as HeroBanner,
  BANNER_TITLE_CLASS as BANNER_TITLE,
  HERO_SUBTITLE_CLASS as HERO_SUBTITLE,
  HeroMeta as MetaRow,
  HERO_BUTTON_CLASS as HERO_BTN,
  HERO_GLASS_BUTTON_CLASS as HERO_GLASS,
  PAGE_ROOT_CLASS as PAGE_ROOT,
  PAGE_LAYERS_CLASS as PAGE_LAYERS,
  PAGE_LIST_SCROLL_CLASS as PAGE_SCROLLER,
  COVER_BACKDROP_IMAGE_CLASS as BACKDROP_IMAGE,
  PageMessage as MessagePanel,
  AddToQueueIcon as QueueIcon,
  RetryButton as Retry,
  ListPanel as Panel,
  overlayScrollbar as fadeScrollbar,
  showToast,
} from "@/shared/ui";
import { useLikesCover as useLikedCover } from "../hooks/useLikesCover";
import {
  scheduleAiChecks,
  useAiHiddenChecker,
  usePersonalizationStore,
} from "@/features/personalization";
import { useSavedTracksStore as useSavedStore } from "../saved";
import { isSavedTrack as isSaved } from "@/shared/media/saved";
import { useAuthStore as useAuth } from "@/features/auth";
import { userDisplayName as nameOfUser } from "@/entities/user";
import {
  More1Fill as MoreGlyph,
  PlaylistFill as PlaylistGlyph,
  ShareForwardLine as ShareGlyph,
} from "@mingcute/react";
import {
  LuImageOff as IconImageOff,
  LuImagePlus as IconImagePlus,
  LuPencil as IconPencil,
  LuTrash2 as IconTrash,
  LuText as IconText,
  LuShuffle as IconShuffle,
  LuSparkles as IconMarkAi,
} from "react-icons/lu";
import Btn from "@/shared/ui/Button";
import Menu from "@/shared/ui/DropdownMenu";
import SongRow from "@/features/player/ui/SongCardWithMenu";
import CoverImg from "@/features/covers/ui/CoverImage";
import { CoverMosaic as Mosaic } from "@/features/covers/ui/CoverMosaic";
import { useModalStore as useModals } from "../store/modalStore";
import { usePlaylistCover as useCoverUpload } from "../hooks/usePlaylistCover";
import GenreBar from "./PlaylistGenreBar";
import {
  usePlaylist as usePlaylistDetail,
  usePlaylistsList as useSummaryList,
  useLikedTracks as useLikes,
  useReorderPlaylistTracks as useTrackReorder,
  reloadLikedTracks as refreshLikes,
  usePlaylistVisibility as useVisibility,
  useCopyPlaylist as useCopyList,
} from "../hooks";
import { statusOf as statusCode } from "@/features/connectivity";
import {
  useListReorder as useRowReorder,
  useSkeletonExit as useSkeletonLeave,
} from "@/shared/hooks";
import {
  playerEngine as engine,
  usePlayerStore as usePlayback,
} from "@/features/player";
import type { Track as TrackInfo } from "@/shared/types";
import { useTranslation as useTr } from "@/languages";
import {
  api as backend,
  isLocalPlaylistId as isDevicePlaylistId,
} from "@/shared/api";
import { formatArtists as joinArtists } from "@/shared/api/track";
import { LOCAL_LIBRARY_PLAYLIST_ID as DEVICE_LIBRARY_ID } from "@/shared/data/local-tracks";
import {
  useTrackSearch as useSearchModel,
  HeroTrackSearch as HeroSearch,
  TrackSearchEmpty as SearchEmpty,
} from "./TrackSearch";
import {
  useTrackSort as useSortModel,
  TrackSortMenu as SortMenu,
} from "./TrackSort";

type TrFn = ReturnType<typeof useTr> extends { t: infer F } ? F : never;
type LikesData =
  ReturnType<typeof useLikes> extends { data: infer D }
    ? NonNullable<D>
    : never;
type PlaylistData =
  ReturnType<typeof usePlaylistDetail> extends {
    data: infer D;
  }
    ? NonNullable<D>
    : never;
type SummariesData =
  ReturnType<typeof useSummaryList> extends {
    data: infer D;
  }
    ? NonNullable<D>
    : never;
type SummaryEntry = SummariesData extends {
  playlists?: (infer P)[] | null;
}
  ? P
  : never;
type CoverController = ReturnType<typeof useCoverUpload>;
type MenuEntry = Parameters<typeof Menu>[0] extends {
  items: (infer I)[];
}
  ? I
  : never;
type HeroPreview = {
  title: string;
  subtitle?: string;
  coverUrls: string[];
};
type PlaylistView = {
  title: string;
  bio: string;
  countLabel: string;
  coverUrl: string;
  coverUrls: string[];
  tracks: TrackInfo[];
  durationMs?: number;
  revision: number;
};

interface RowItemProps {
  track: TrackInfo;
  playlistId?: string;
  editable?: boolean;
  playlistTitle: string;
  playlistCoverUrl: string;
  allTracks: TrackInfo[];
  style?: React.CSSProperties;
  showReorderHandle?: boolean;
  onGrabStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  highlight?: string;
}

const LIKED_ID = "likes";
const BASE_SORT = "default";
const ROW_HEIGHT = 68;
const DRAG_EASE = "transform 180ms cubic-bezier(0.2, 0, 0, 1)";

const PANEL_BASE = `col-start-1 row-start-1 w-full h-full min-h-0 overflow-hidden`;
const PANEL_SWAP = "relative z-20 transition-opacity duration-[180ms] ease-out";
const PANEL_FADE = "transition-opacity duration-200 ease-out";
const PANEL_VISIBLE = "opacity-100";
const PANEL_HIDDEN = "opacity-0 pointer-events-none";
const LOADER_BASE = `col-start-1 row-start-1 w-full h-full overflow-hidden pointer-events-none`;
const LOADER_STATIC = "z-0";
const LOADER_FADE = `z-10 transition-opacity duration-200 ease-out`;
const LOADER_SHOWN = "opacity-0";
const LOADER_HIDDEN = "opacity-100";
const HERO_WIDE_BTN = `${HERO_BTN} px-[22px]`;
const HERO_ICON_BTN = `${HERO_BTN} ${HERO_GLASS} !w-[52px] !p-0 text-text-primary`;
const HERO_QUEUE_BTN = `${HERO_BTN} ${HERO_GLASS} px-[22px]`;
const ROW_ITEM = `rounded-item transition-colors duration-150`;
const ROW_WRAP = "py-[2px]";
const ROW_CURRENT = "bg-fill";
const ROW_IDLE = "bg-transparent hover:bg-fill-subtle";
const COVER_FALLBACK = "absolute inset-0 flex items-center justify-center";
const COVER_FALLBACK_ICON = "text-border-alpha-33";
const COVER_OVERLAY = `absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-[8px] bg-black/50 text-white outline-none transition-opacity duration-200 ease-out hover:opacity-100 focus-visible:opacity-100`;
const COVER_OVERLAY_ON = "opacity-100";
const COVER_OVERLAY_OFF = "opacity-0";
const COVER_REMOVE_BTN =
  "absolute top-[8px] right-[8px] z-10 flex size-[32px] cursor-pointer items-center justify-center rounded-full bg-black/55 text-white opacity-0 outline-none backdrop-blur-md transition-opacity duration-200 ease-out group-hover:opacity-100 focus-visible:opacity-100 disabled:cursor-default";
const COVER_SPINNER =
  "inline-block h-[22px] w-[22px] rounded-full border-[2px] border-current border-t-transparent animate-spin";
const COVER_OVERLAY_LABEL = "text-label font-[500]";
const TITLE_EDITABLE = "cursor-text outline-none transition-colors";
const EDITABLE_SURFACE = "bg-border-alpha-14 rounded-[4px] -ml-[4px] px-[4px]";
const BIO_EDITABLE = `cursor-text outline-none transition-colors empty:min-h-[21px]`;
const ADD_BIO_BTN =
  "cursor-pointer border-0 bg-transparent p-0 text-left text-body font-[400] text-text-tertiary transition-colors hover:text-text-primary";
const ERROR_PANEL =
  "h-full w-full bg-transparent flex flex-col items-center justify-center gap-[6px] px-[24px] text-center";
const ERROR_TITLE = "text-title font-[600] text-text-primary";
const ERROR_DESC = "text-body text-text-secondary";
const EMPTY_PANEL =
  "flex min-h-[50vh] flex-col items-center justify-center gap-[12px] text-center";
const EMPTY_TEXT = "flex flex-col gap-[4px]";
const EMPTY_SUBTITLE = "m-0 text-body text-text-tertiary";
const DROP_PLACEHOLDER = "px-0 py-[2px]";
const VIRTUAL_BOX = "relative";
const FLOATING_ROW = "bg-transparent";
const GROUP_STAGE = "group absolute inset-0";
const IMAGE_FIT = "object-cover";
const NO_SHRINK = "shrink-0";
const CLIP_TEXT = "truncate";
const FLUSH_TOP = "mt-0";
const DROP_PLACEHOLDER_STYLE: React.CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  width: "100%",
  height: "68px",
  transition: DRAG_EASE,
  pointerEvents: "none",
  zIndex: 0,
};

function playlistContext(
  playlistId: string | null | undefined,
  fallbackTitle: string,
): string {
  return playlistId ? `playlist:${playlistId}` : fallbackTitle;
}

function rowItemClassName(isCurrent: boolean): string {
  return `${ROW_ITEM} ${isCurrent ? ROW_CURRENT : ROW_IDLE}`;
}

const RowItem = memoize(function RowItem({
  track,
  playlistId,
  editable,
  playlistTitle,
  playlistCoverUrl,
  allTracks,
  style,
  showReorderHandle,
  onGrabStart,
  highlight,
}: RowItemProps) {
  const currentRow = usePlayback(
    (state) => state.currentTrack?.id === track.id,
  );
  const startPlayback = useCb(() => {
    if (typeof window !== "undefined" && window.__airWasDragging) return;
    const ctx = playlistContext(playlistId, playlistTitle);
    engine.playTrack(track, allTracks, ctx, playlistCoverUrl);
  }, [track, allTracks, playlistId, playlistTitle, playlistCoverUrl]);

  return (
    <div style={style} data-reorder-item className={ROW_WRAP}>
      <SongRow
        id={track.id}
        className={rowItemClassName(currentRow)}
        title={track.title}
        artists={joinArtists(track.artists as never) || track.artists}
        artistId={track.artistId}
        artistList={track.artistList}
        coverUrl={track.coverUrl || playlistCoverUrl}
        playlistId={editable ? playlistId : undefined}
        playlistItemId={editable ? track.playlistItemId : undefined}
        playlistTitle={playlistTitle}
        showReorderHandle={showReorderHandle}
        onGrabStart={onGrabStart}
        highlight={highlight}
        duration={
          track.durationMs ? formatDuration(track.durationMs) : undefined
        }
        durationMs={track.durationMs}
        explicit={track.explicit}
        onPlay={startPlayback}
      />
    </div>
  );
});

/** the square cover above the name: one cover, or a 2×2 grid of the first four */
function HeroArtwork({
  urls,
  title,
  likesCover,
}: {
  urls: string[];
  title: string;
  likesCover?: string;
}) {
  if (urls.length === 0 && !likesCover) {
    return (
      <div className={COVER_FALLBACK}>
        <PlaylistGlyph size={48} className={COVER_FALLBACK_ICON} />
      </div>
    );
  }
  if (urls.length === 0) {
    return (
      <img
        src={likesCover}
        alt={title}
        draggable={false}
        className={BACKDROP_IMAGE}
      />
    );
  }
  if (urls.length === 1) {
    return (
      <CoverImg
        src={urls[0]}
        alt={title}
        fill
        sizes="280px"
        className={IMAGE_FIT}
        draggable={false}
        unoptimized
      />
    );
  }
  return (
    <Mosaic
      urls={urls}
      title={title}
      sizes="140px"
      imageClassName={IMAGE_FIT}
    />
  );
}

function selectNodeText(element: HTMLElement) {
  element.focus();
  const sel = window.getSelection();
  const span = document.createRange();
  span.selectNodeContents(element);
  span.collapse(false);
  sel?.removeAllRanges();
  sel?.addRange(span);
}

function useSelectOnEdit(
  editing: boolean,
  elementRef: React.RefObject<HTMLElement | null>,
) {
  useEff(() => {
    if (editing && elementRef.current) {
      selectNodeText(elementRef.current);
    }
  }, [editing, elementRef]);
}

function gatherCoverUrls(view: PlaylistView | null): string[] {
  if (!view) return [];
  const urls = new Set<string>();
  if (view.coverUrl) urls.add(view.coverUrl);
  for (const url of view.coverUrls ?? []) {
    if (url) urls.add(url);
  }
  return Array.from(urls);
}

function useCoverPreload(isLoading: boolean, hasData: boolean, urls: string[]) {
  const [artReady, setArtReady] = useS(() => !isLoading && hasData);
  const [loaderGone, setLoaderGone] = useS(() => !isLoading && hasData);

  useEff(() => {
    if (isLoading || !hasData) {
      setArtReady(false);
      setLoaderGone(false);
      return;
    }
    if (urls.length === 0) {
      setArtReady(true);
      return;
    }
    let alive = true;
    let done = false;
    const fallbackTimer = setTimeout(() => {
      if (alive && !done) {
        done = true;
        setArtReady(true);
      }
    }, 150);

    Promise.all(urls.map((url) => warmCover(url))).then(() => {
      if (alive && !done) {
        done = true;
        clearTimeout(fallbackTimer);
        setArtReady(true);
      }
    });

    return () => {
      alive = false;
      clearTimeout(fallbackTimer);
    };
  }, [isLoading, hasData, urls]);

  return { artReady, setLoaderGone, loaderGone };
}

function buildView(
  likedView: boolean,
  likes: LikesData | null | undefined,
  detail: PlaylistData | null | undefined,
  tr: TrFn,
): PlaylistView | null {
  if (likedView) {
    if (!likes) return null;
    const tracks: TrackInfo[] = (likes.tracks ?? []).map((item) => ({
      ...item,
      playCount: 0,
    }));
    return {
      title: tr("playlist.liked_songs"),
      bio: "",
      countLabel: tr("common.tracks", { count: tracks.length }),
      coverUrl: "",
      coverUrls: [] as string[],
      tracks,
      revision: 0,
    };
  }
  if (!detail) return null;
  const bio = detail.description?.trim() ?? "";
  return {
    title: detail.title || tr("playlist.untitled_playlist"),
    bio,
    countLabel: tr("common.tracks", { count: detail.trackCount }),
    coverUrl: detail.coverUrl || "",
    coverUrls: detail.coverUrls ?? (detail.coverUrl ? [detail.coverUrl] : []),
    tracks: detail.tracks,
    durationMs: detail.durationMs,
    revision: detail.revision,
  };
}

function findOwnSummary(
  list: SummariesData | undefined,
  key: string | null,
): SummaryEntry | undefined {
  return list?.playlists?.find((entry) => entry.id === key);
}

function findSavedCopy(
  list: SummariesData | undefined,
  key: string | null,
): SummaryEntry | undefined {
  return list?.playlists?.find((entry) => entry.sourcePlaylistId === key);
}

function buildPreview(
  likedView: boolean,
  ownerName: string | undefined,
  summary: SummaryEntry | undefined,
  tr: TrFn,
): HeroPreview | undefined {
  if (likedView) {
    return {
      title: tr("playlist.liked_songs"),
      subtitle: ownerName || undefined,
      coverUrls: [] as string[],
    };
  }
  if (!summary) return undefined;
  return {
    title: summary.title || tr("playlist.untitled_playlist"),
    subtitle: summary.description?.trim() || undefined,
    coverUrls:
      summary.coverUrls?.length > 0
        ? summary.coverUrls
        : summary.coverUrl
          ? [summary.coverUrl]
          : [],
  };
}

function formatTotalDuration(view: PlaylistView, tr: TrFn): string {
  const totalMs =
    view.durationMs ??
    view.tracks.reduce((sum, item) => sum + (item.durationMs || 0), 0);
  const totalMins = Math.floor(totalMs / 60000);
  if (totalMins > 60) {
    return `${Math.floor(totalMins / 60)} ${tr("playlist.hr")} ${totalMins % 60} ${tr("playlist.min")}`;
  }
  const totalSecs = Math.floor((totalMs % 60000) / 1000);
  return `${totalMins} ${tr("playlist.min")} ${totalSecs} ${tr("playlist.sec")}`;
}

function buildMeta(
  view: PlaylistView,
  likedView: boolean,
  saveLikedOn: boolean,
  tr: TrFn,
) {
  return [
    view.countLabel,
    formatTotalDuration(view, tr),
    likedView &&
      saveLikedOn &&
      view.tracks.length > 0 &&
      tr("library.saved_count", {
        saved: view.tracks.filter((item) => isSaved(item.id)).length,
        total: view.tracks.length,
      }),
  ];
}

function LoadErrorPanel({
  isLikesMode: likedView,
  t: tr,
}: {
  isLikesMode: boolean;
  t: TrFn;
}) {
  return (
    <div className={ERROR_PANEL}>
      <span className={ERROR_TITLE}>
        {tr(likedView ? "playlist.likes_load_failed" : "playlist.load_failed")}
      </span>
      <span className={ERROR_DESC}>{tr("playlist.load_failed_desc")}</span>
      {likedView ? <Retry onClick={() => void refreshLikes()} /> : null}
    </div>
  );
}

function CoverArtwork({
  cover,
  canManageCover,
  isLikesMode: likedView,
  likesCover,
  urls,
  title,
  t: tr,
}: {
  cover: CoverController;
  canManageCover: boolean;
  isLikesMode: boolean;
  likesCover: string | undefined;
  urls: string[];
  title: string;
  t: TrFn;
}) {
  return (
    <div className={GROUP_STAGE} {...(canManageCover ? cover.dropProps : {})}>
      <HeroArtwork
        urls={urls}
        title={title}
        likesCover={likedView ? likesCover : undefined}
      />
      {canManageCover && (
        <button
          type="button"
          onClick={cover.pick}
          aria-label={tr("playlist.cover.change")}
          className={`${COVER_OVERLAY} ${
            cover.busy ? COVER_OVERLAY_ON : COVER_OVERLAY_OFF
          }`}
        >
          {cover.busy ? (
            <span aria-hidden className={COVER_SPINNER} />
          ) : (
            <>
              <IconImagePlus size={24} />
              <span className={COVER_OVERLAY_LABEL}>
                {tr("playlist.cover.change")}
              </span>
            </>
          )}
        </button>
      )}
      {canManageCover && cover.hasLocalCover && (
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            void cover.remove();
          }}
          disabled={cover.busy}
          aria-label={tr("playlist.cover.remove")}
          title={tr("playlist.cover.remove")}
          className={COVER_REMOVE_BTN}
        >
          <IconImageOff size={16} />
        </button>
      )}
    </div>
  );
}

function TitleEditor({
  decodedId: playlistKey,
  title,
  canEdit,
  editing,
  onEditingChange,
  inputRef,
}: {
  decodedId: string | null;
  title: string;
  canEdit: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  inputRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <h1
      ref={inputRef}
      className={`${BANNER_TITLE} ${canEdit ? TITLE_EDITABLE : ""} ${
        editing ? EDITABLE_SURFACE : ""
      }`}
      contentEditable={canEdit && editing}
      suppressContentEditableWarning
      onBlur={(ev) => {
        if (!editing) return;
        const nextTitle = ev.currentTarget.textContent?.trim();
        if (nextTitle && playlistKey && nextTitle !== title) {
          void backend
            .updatePlaylist(playlistKey, { title: nextTitle })
            .then(() => window.dispatchEvent(new Event("library:changed")));
        }
        onEditingChange(false);
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          ev.currentTarget.blur();
        }
        if (ev.key === "Escape") {
          ev.currentTarget.textContent = title;
          ev.currentTarget.blur();
          onEditingChange(false);
        }
      }}
      onClick={() => {
        if (canEdit) onEditingChange(true);
      }}
    >
      {title}
    </h1>
  );
}

function BioEditor({
  decodedId: playlistKey,
  bio,
  editing,
  onEditingChange,
  inputRef,
}: {
  decodedId: string | null;
  bio: string;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  inputRef: React.RefObject<HTMLParagraphElement | null>;
}) {
  return (
    <p
      ref={inputRef}
      className={`${HERO_SUBTITLE} ${BIO_EDITABLE} ${
        editing ? EDITABLE_SURFACE : ""
      }`}
      contentEditable={editing}
      suppressContentEditableWarning
      onBlur={(ev) => {
        if (!editing) return;
        const nextBio = ev.currentTarget.textContent?.trim() ?? "";
        if (playlistKey && nextBio !== bio) {
          void backend
            .updatePlaylist(playlistKey, { description: nextBio })
            .then(() => window.dispatchEvent(new Event("library:changed")));
        }
        onEditingChange(false);
      }}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          ev.currentTarget.blur();
        }
        if (ev.key === "Escape") {
          ev.currentTarget.textContent = bio;
          ev.currentTarget.blur();
          onEditingChange(false);
        }
      }}
      onClick={() => onEditingChange(true)}
    >
      {bio}
    </p>
  );
}

function renderPlaylistSubtitle({
  isLikesMode: likedView,
  likesOwnerName: ownerName,
  viewData: view,
  canEdit,
  editingDescription: bioEditing,
  onEditingDescriptionChange: setBioEditing,
  descriptionRef: bioRef,
  decodedId: playlistKey,
  t: tr,
}: {
  isLikesMode: boolean;
  likesOwnerName: string | undefined;
  viewData: PlaylistView;
  canEdit: boolean;
  editingDescription: boolean;
  onEditingDescriptionChange: (editing: boolean) => void;
  descriptionRef: React.RefObject<HTMLParagraphElement | null>;
  decodedId: string | null;
  t: TrFn;
}): React.ReactNode {
  if (likedView) {
    return ownerName ? <p className={HERO_SUBTITLE}>{ownerName}</p> : undefined;
  }
  if (!canEdit) {
    return view.bio ? <p className={HERO_SUBTITLE}>{view.bio}</p> : undefined;
  }
  if (view.bio || bioEditing) {
    return (
      <BioEditor
        decodedId={playlistKey}
        bio={view.bio}
        editing={bioEditing}
        onEditingChange={setBioEditing}
        inputRef={bioRef}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setBioEditing(true)}
      className={ADD_BIO_BTN}
    >
      {tr("common.add_description")}
    </button>
  );
}

function buildMenuEntries({
  decodedId: playlistKey,
  title,
  coverUrl,
  cover,
  hasCustomCover,
  onRename,
  onEditDescription,
  t: tr,
}: {
  decodedId: string | null;
  title: string;
  coverUrl: string;
  cover: CoverController;
  hasCustomCover: boolean;
  onRename: () => void;
  onEditDescription: () => void;
  t: TrFn;
}): MenuEntry[] {
  return [
    {
      id: "rename",
      icon: <IconPencil size={15} />,
      label: tr("common.rename"),
      onClick: onRename,
    },
    {
      id: "change-cover",
      icon: <IconImagePlus size={15} />,
      label: tr("playlist.cover.change"),
      onClick: cover.pick,
    },
    ...(hasCustomCover || cover.hasLocalCover
      ? [
          {
            id: "remove-cover",
            icon: <IconImageOff size={15} />,
            label: tr("playlist.cover.remove"),
            onClick: () => void cover.remove(),
          },
        ]
      : []),
    {
      id: "edit-description",
      icon: <IconText size={15} />,
      label: tr("common.edit_description"),
      onClick: onEditDescription,
    },
    // Phase 1: public/private visibility and share-to-friend need the old backend; hidden.
    {
      id: "delete",
      icon: <IconTrash size={15} />,
      label: tr("common.delete"),
      danger: true,
      onClick: () => {
        if (!playlistKey) return;
        useModals.getState().openRemoveFromLibrary({
          id: playlistKey,
          title,
          coverUrl,
          type: "playlist",
          isOwned: true,
        });
      },
    },
  ];
}

function MoreMenu({
  canEdit,
  decodedId: playlistKey,
  title,
  coverUrl,
  cover,
  hasCustomCover,
  onRename,
  onEditDescription,
  t: tr,
}: {
  canEdit: boolean;
  decodedId: string | null;
  title: string;
  coverUrl: string;
  cover: CoverController;
  hasCustomCover: boolean;
  onRename: () => void;
  onEditDescription: () => void;
  t: TrFn;
}) {
  if (!canEdit) return null;
  const entries = buildMenuEntries({
    decodedId: playlistKey,
    title,
    coverUrl,
    cover,
    hasCustomCover,
    onRename,
    onEditDescription,
    t: tr,
  });
  return (
    <Menu
      trigger={
        <Btn
          variant="secondary"
          className={HERO_ICON_BTN}
          title={tr("common.more")}
        >
          <MoreGlyph size={20} />
        </Btn>
      }
      items={entries}
    />
  );
}

function EmptyTracks({ t: tr }: { t: TrFn }) {
  return (
    <div className={EMPTY_PANEL}>
      <PlaylistGlyph size={40} className={COVER_FALLBACK_ICON} />
      <div className={EMPTY_TEXT}>
        <p className={EMPTY_TITLE}>{tr("playlist.empty_title")}</p>
        <p className={EMPTY_SUBTITLE}>{tr("playlist.empty_subtitle")}</p>
      </div>
    </div>
  );
}

function DropPlaceholder({ dropIndex: targetIndex }: { dropIndex: number }) {
  return (
    <div
      style={{
        ...DROP_PLACEHOLDER_STYLE,
        transform: `translateY(${targetIndex * ROW_HEIGHT}px)`,
      }}
      className={DROP_PLACEHOLDER}
    >
      <DropSlot />
    </div>
  );
}

function FloatingPreview({
  track: item,
  playlistId: listId,
  playlistTitle: listTitle,
  playlistCoverUrl: listCover,
  x: left,
  y: top,
  offsetX: dx,
  offsetY: dy,
  width: rowWidth,
}: {
  track: TrackInfo;
  playlistId: string | undefined;
  playlistTitle: string;
  playlistCoverUrl: string;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
}) {
  return (
    <DragCard x={left} y={top} offsetX={dx} offsetY={dy} width={rowWidth}>
      <SongRow
        id={item.id}
        title={item.title}
        artists={item.artists}
        artistId={item.artistId}
        artistList={item.artistList}
        coverUrl={item.coverUrl || listCover}
        playlistId={listId}
        playlistItemId={item.playlistItemId}
        playlistTitle={listTitle}
        duration={item.durationMs ? formatDuration(item.durationMs) : undefined}
        durationMs={item.durationMs}
        explicit={item.explicit}
        className={FLOATING_ROW}
      />
    </DragCard>
  );
}

function ContentPanel({
  swapsInPlace: swapInPlace,
  isReady: ready,
  layerRef,
  onExited: handleExited,
  children,
}: {
  swapsInPlace: boolean;
  isReady: boolean;
  layerRef: React.RefObject<HTMLDivElement | null>;
  onExited: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`${PANEL_BASE} ${
        swapInPlace ? PANEL_SWAP : PANEL_FADE
      } ${ready ? PANEL_VISIBLE : PANEL_HIDDEN}`}
      ref={layerRef}
      onTransitionEnd={(ev) => {
        if (swapInPlace && ready && ev.target === ev.currentTarget) {
          handleExited();
        }
      }}
    >
      {children}
    </div>
  );
}

function LoaderPanel({
  swapsInPlace: swapInPlace,
  isReady: ready,
  onExited: handleExited,
  isLikesMode: likedView,
  likesCover,
  preview,
}: {
  swapsInPlace: boolean;
  isReady: boolean;
  onExited: () => void;
  isLikesMode: boolean;
  likesCover: string | undefined;
  preview: HeroPreview | undefined;
}) {
  const stateClass = swapInPlace
    ? LOADER_STATIC
    : `${LOADER_FADE} ${ready ? LOADER_SHOWN : LOADER_HIDDEN}`;
  return (
    <div
      className={`${LOADER_BASE} ${stateClass}`}
      onTransitionEnd={(ev) => {
        if (ev.target === ev.currentTarget) handleExited();
      }}
    >
      <PageSkeleton
        colorSource={likedView ? likesCover : preview?.coverUrls[0]}
        artwork={
          preview ? (
            <HeroArtwork
              urls={preview.coverUrls}
              title={preview.title}
              likesCover={likedView ? likesCover : undefined}
            />
          ) : undefined
        }
        title={preview?.title}
        subtitle={preview?.subtitle}
      />
    </div>
  );
}

function rowShift(
  index: number,
  fromIndex: number | null,
  toIndex: number | null,
  isMoving: boolean,
): number {
  if (
    !isMoving ||
    fromIndex === null ||
    toIndex === null ||
    index === fromIndex
  ) {
    return 0;
  }
  if (fromIndex < toIndex) {
    return index > fromIndex && index <= toIndex ? -ROW_HEIGHT : 0;
  }
  if (fromIndex > toIndex) {
    return index >= toIndex && index < fromIndex ? ROW_HEIGHT : 0;
  }
  return 0;
}

function rowStyle({
  virtualStart: start,
  virtualSize: size,
  scrollMargin: margin,
  shiftY: shift,
  isDragging: moving,
  isDragged: dragged,
}: {
  virtualStart: number;
  virtualSize: number;
  scrollMargin: number;
  shiftY: number;
  isDragging: boolean;
  isDragged: boolean;
}): React.CSSProperties {
  return {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: `${size}px`,
    transform: `translateY(${start - margin + shift}px)`,
    transition: moving ? DRAG_EASE : undefined,
    opacity: dragged ? 0 : 1,
    zIndex: 1,
  };
}

function PlaylistScreen() {
  const [queryParams] = useRouteParams();
  const routeId = queryParams.get("id");
  const likedView = routeId === LIKED_ID;
  const saveLikedOn = useSavedStore((state) => state.enabled);
  useSavedStore((state) => state.records);
  const me = useAuth((state) => state.user);
  const likesOwner = nameOfUser(me);
  const playlistKey = routeId ? decodeURIComponent(routeId) : null;
  const scrollerRef = useBox<HTMLDivElement>(null);
  const { t: tr } = useTr();

  const [titleEditing, setTitleEditing] = useS(false);
  const [bioEditing, setBioEditing] = useS(false);
  const trackReorder = useTrackReorder();
  const headingRef = useBox<HTMLHeadingElement>(null);
  const bioRef = useBox<HTMLParagraphElement>(null);

  const {
    data: detail,
    isLoading: detailLoading,
    error: detailError,
  } = usePlaylistDetail(likedView ? null : playlistKey);

  const {
    data: likes,
    isLoading: likesLoading,
    error: likesError,
  } = useLikes(likedView ? { limit: 1000, offset: 0 } : undefined);

  const failed = likedView
    ? likesError && likes.tracks.length === 0
    : !detail && detailError !== undefined && statusCode(detailError) !== 404;

  const loading = likedView ? likesLoading : detailLoading;

  const view = buildView(likedView, likes, detail, tr);
  const likedCover = useLikedCover();
  const { data: summaries } = useSummaryList();
  const ownSummary = likedView
    ? undefined
    : findOwnSummary(summaries, playlistKey);
  const preview = buildPreview(likedView, likesOwner, ownSummary, tr);

  useSelectOnEdit(titleEditing, headingRef);
  useSelectOnEdit(bioEditing, bioRef);

  const listBoxRef = useBox<HTMLDivElement>(null);
  const [pendingTracks, setPendingTracks] = useS<TrackInfo[] | null>(null);

  useEff(() => {
    setPendingTracks(null);
  }, [view?.revision, playlistKey]);

  const baseTracks = useMem(() => {
    return pendingTracks ?? view?.tracks ?? [];
  }, [pendingTracks, view?.tracks]);

  const sortState = useSortModel(baseTracks, routeId);
  const orderedTracks = sortState.sorted;
  const sortedActive = sortState.option !== BASE_SORT;
  const searchState = useSearchModel(orderedTracks, routeId);
  const filtering = searchState.matches !== null;
  const isHiddenAi = useAiHiddenChecker();
  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  // Songs in playlists are checked in the background; flagged ones drop out of the list live.
  useEff(() => {
    if (orderedTracks.length > 0) scheduleAiChecks(orderedTracks);
  }, [orderedTracks, aiDetection]);
  const rows = useMem(() => {
    const base =
      searchState.matches ??
      orderedTracks.map((item, index) => ({ track: item, index }));
    // AI-detected songs, hand-marked songs and songs by marked artists stay saved but hidden.
    return base.filter((row) => !isHiddenAi(row.track));
  }, [searchState.matches, orderedTracks, isHiddenAi]);

  // results start at the top, not wherever the full list was scrolled to
  useEff(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [searchState.activeQuery, sortState.option]);

  useEff(() => {
    if (!playlistKey || orderedTracks.length === 0) return;
    engine.syncPlaylistTracks(`playlist:${playlistKey}`, orderedTracks);
  }, [playlistKey, orderedTracks]);

  const submitSearch = useCb(() => {
    const first = searchState.matches?.[0];
    if (!first || !view) return;
    const ctx = playlistContext(playlistKey, view.title);
    engine.playTrack(first.track, orderedTracks, ctx, view.coverUrl);
  }, [searchState.matches, view, playlistKey, orderedTracks]);

  const playAll = useCb(() => {
    if (!orderedTracks.length || !view) return;
    const ctx = playlistContext(playlistKey, view.title);
    engine.clearQueue();
    engine.playTrack(orderedTracks[0], orderedTracks, ctx, view.coverUrl);
  }, [orderedTracks, view, playlistKey]);

  const shuffleAll = useCb(() => {
    if (!orderedTracks.length || !view) return;
    const ctx = playlistContext(playlistKey, view.title);
    engine.clearQueue();
    void engine.playShuffled(orderedTracks, ctx, view.coverUrl);
  }, [orderedTracks, view, playlistKey]);

  const { toast: notify } = useNotifier();
  const [queuedFlash, setQueuedFlash] = useS(false);

  const queueAll = useCb(() => {
    if (!orderedTracks.length || !view) return;
    for (const item of orderedTracks) {
      engine.addToQueue(item);
    }
    const listTitle = view.title || tr("playlist.untitled_playlist");
    notify(tr("playlist.added_to_queue"), "info", {
      description: listTitle,
    });
    setQueuedFlash(true);
    const timer = setTimeout(() => {
      setQueuedFlash(false);
    }, 1200);
    return () => clearTimeout(timer);
  }, [orderedTracks, view, notify, tr]);

  // the list store answers a visibility change at once, the details only after a reload
  const isPublic = ownSummary?.isPublic ?? detail?.isPublic ?? false;
  const { sharePlaylist } = useVisibility();

  const deviceLibrary = playlistKey === DEVICE_LIBRARY_ID;

  // One click hides every song still shown in this playlist as AI (and blocks their uploaders too).
  const markRemainingAsAi = useCb(() => {
    const remaining = rows.map((row) => row.track);
    if (remaining.length === 0) return;
    const store = usePersonalizationStore.getState();
    const undo = store.markTracksAsAi(remaining);
    showToast(tr("common.mark_remaining_ai_done"), "checkmark", {
      description: tr("common.mark_as_ai_hint"),
      action: {
        label: tr("common.undo"),
        onClick: () => usePersonalizationStore.getState().undoMarkAi(undo),
      },
    });
    engine.applyAiDetectionChange();
  }, [rows, tr]);

  const editable =
    !deviceLibrary &&
    !likedView &&
    (detail ? detail.ownerId === me?.id : Boolean(ownSummary));
  const visitor = !deviceLibrary && !likedView && !editable && Boolean(detail);
  // On-device playlists have no server editing, but their picture is kept on
  // this PC, so they can still be given one.
  const devicePlaylist = Boolean(
    playlistKey && isDevicePlaylistId(playlistKey),
  );
  const canEditCover =
    !deviceLibrary &&
    !likedView &&
    Boolean(playlistKey) &&
    (editable || devicePlaylist);
  const coverCtl = useCoverUpload(canEditCover ? playlistKey : null);
  const customCover = ownSummary?.customCover ?? detail?.customCover ?? false;
  const copyEntry = visitor ? findSavedCopy(summaries, playlistKey) : undefined;
  const author = editable
    ? (detail?.author ?? ownSummary?.author ?? null)
    : null;
  const go = useStableGo();
  const { copyPlaylist } = useCopyList();
  // oxlint-disable-next-line no-unused-vars
  const saveLabel = tr(
    copyEntry ? "playlist.open_copy" : "common.save_to_library",
  );
  // oxlint-disable-next-line no-unused-vars
  const saveOrOpen = useCb(() => {
    if (copyEntry) {
      go(`/library/playlist?id=${encodeURIComponent(copyEntry.id)}`);
    } else if (playlistKey) {
      void copyPlaylist(playlistKey);
    }
  }, [copyEntry, playlistKey, go, copyPlaylist]);

  const share = useCb(() => {
    if (playlistKey) {
      sharePlaylist(playlistKey, isPublic, view?.title, view?.coverUrl);
    }
  }, [playlistKey, isPublic, sharePlaylist, view?.title, view?.coverUrl]);

  const commitReorder = useCb(
    (fromIndex: number, toIndex: number, moving: TrackInfo) => {
      if (!playlistKey || !view || !editable) return;
      if (fromIndex === toIndex || !moving.playlistItemId) return;

      const nextList = [...baseTracks];
      const [moved] = nextList.splice(fromIndex, 1);
      nextList.splice(toIndex, 0, moved);

      const nextItem = nextList[toIndex + 1];
      const beforeItemId = nextItem ? (nextItem.playlistItemId ?? null) : null;

      setPendingTracks(nextList);

      trackReorder.mutate({
        playlistId: playlistKey,
        itemId: moving.playlistItemId,
        beforeItemId,
        revision: view.revision,
      });
    },
    [baseTracks, playlistKey, editable, trackReorder, view],
  );

  const {
    isDragging: dragging,
    dragIndex: dragFrom,
    dropIndex: dropAt,
    draggedItem: movingItem,
    pointerPos: pointer,
    grabOffset: grabDelta,
    itemWidth: rowWidth,
    handleCardGrab: grabCard,
  } = useRowReorder<TrackInfo>({
    items: baseTracks,
    scrollContainerRef: scrollerRef,
    listContainerRef: listBoxRef,
    itemHeight: ROW_HEIGHT,
    onReorder: commitReorder,
    edgeThreshold: 80,
    maxScrollSpeed: 22,
  });

  const [listOffset, setListOffset] = useS(0);
  const listVisible =
    baseTracks.length > 0 &&
    !(searchState.matches && searchState.matches.length === 0);
  useLayout(() => {
    const list = listBoxRef.current;
    const hero = scrollerRef.current?.firstElementChild;
    if (!list) return;
    const measure = () => setListOffset(list.offsetTop);
    measure();
    if (!hero || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(hero);
    return () => observer.disconnect();
  }, [listVisible, view]);

  const virtualRows = useRowsVirtualizer({
    scrollMargin: listOffset,
    count: rows.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 25,
    getItemKey: (index) =>
      rows[index]?.track.playlistItemId ?? rows[index]?.track.id ?? index,
  });

  const preloadUrls = useMem(() => gatherCoverUrls(view), [view]);

  const { artReady, loaderGone, setLoaderGone } = useCoverPreload(
    loading,
    Boolean(view),
    preloadUrls,
  );

  const ready = !loading && !!view && artReady;
  const contentRef = useBox<HTMLDivElement>(null);
  const swapInPlace = Boolean(preview);

  useSkeletonLeave(ready, loaderGone, swapInPlace, contentRef, setLoaderGone);

  const playingId = usePlayback((state) => state.currentTrack?.id ?? null);
  const playingRef = useBox(playingId);
  playingRef.current = playingId;
  const scrolledFor = useBox<string | null>(null);

  useEff(() => {
    if (!loaderGone || scrolledFor.current === routeId) return;
    scrolledFor.current = routeId;
    const current = playingRef.current;
    if (!current) return;
    const index = rows.findIndex((entry) => entry.track.id === current);
    if (index < 0) return;
    virtualRows.scrollToIndex(index, { align: "center" });
  }, [loaderGone, routeId, rows, virtualRows]);

  if (!loading && failed) {
    return <LoadErrorPanel isLikesMode={likedView} t={tr} />;
  }

  if (!loading && !view) {
    return (
      <MessagePanel>
        {likedView ? tr("playlist.likes_empty") : tr("playlist.not_found")}
      </MessagePanel>
    );
  }

  const queueClass = `${HERO_QUEUE_BTN} ${
    // optical centring: with three icon buttons beside it the label reads 1px right
    !likedView ? "[&>*]:-translate-x-px" : ""
  }`;

  return (
    <div className={PAGE_ROOT}>
      {coverCtl.elements}
      <div className={PAGE_LAYERS}>
        {view && (
          <ContentPanel
            swapsInPlace={swapInPlace}
            isReady={ready}
            layerRef={contentRef}
            onExited={() => setLoaderGone(true)}
          >
            <div
              ref={scrollerRef}
              data-no-window-drag
              {...fadeScrollbar(orderedTracks.length)}
              className={PAGE_SCROLLER}
              style={{ willChange: "scroll-position" }}
            >
              <div className={NO_SHRINK} data-no-window-drag>
                <HeroBanner
                  colorSource={
                    likedView
                      ? likedCover
                      : (view.coverUrls[0] ?? (view.coverUrl || undefined))
                  }
                  artwork={
                    <CoverArtwork
                      cover={coverCtl}
                      canManageCover={canEditCover}
                      isLikesMode={likedView}
                      likesCover={likedCover}
                      urls={view.coverUrls}
                      title={view.title}
                      t={tr}
                    />
                  }
                  title={
                    <TitleEditor
                      decodedId={playlistKey}
                      title={view.title}
                      canEdit={editable}
                      editing={titleEditing}
                      onEditingChange={setTitleEditing}
                      inputRef={headingRef}
                    />
                  }
                  byline={
                    visitor && detail ? (
                      <Byline person={detail.author ?? detail.owner} />
                    ) : author ? (
                      <Byline
                        person={author}
                        prefix={tr("playlist.originally_by")}
                      />
                    ) : undefined
                  }
                  subtitle={renderPlaylistSubtitle({
                    isLikesMode: likedView,
                    likesOwnerName: likesOwner,
                    viewData: view,
                    canEdit: editable,
                    editingDescription: bioEditing,
                    onEditingDescriptionChange: setBioEditing,
                    descriptionRef: bioRef,
                    decodedId: playlistKey,
                    t: tr,
                  })}
                  meta={
                    <MetaRow
                      items={buildMeta(view, likedView, saveLikedOn, tr)}
                    />
                  }
                  tags={
                    playlistKey && !likedView && !deviceLibrary ? (
                      <GenreBar
                        playlistId={playlistKey}
                        canEdit={canEditCover}
                      />
                    ) : undefined
                  }
                  actions={
                    <>
                      <Btn
                        variant="primary"
                        onClick={playAll}
                        disabled={baseTracks.length === 0}
                        className={HERO_WIDE_BTN}
                      >
                        <PlayGlyph size={16} />
                        <span>{tr("common.play_all")}</span>
                      </Btn>
                      <Btn
                        variant="secondary"
                        onClick={shuffleAll}
                        disabled={baseTracks.length === 0}
                        className={HERO_ICON_BTN}
                        title={tr("common.shuffle")}
                      >
                        <IconShuffle size={18} />
                      </Btn>
                    </>
                  }
                  trailingActions={
                    <>
                      <HeroSearch
                        search={searchState}
                        totalCount={baseTracks.length}
                        onSubmit={submitSearch}
                      />
                      <Btn
                        variant="secondary"
                        onClick={queueAll}
                        disabled={baseTracks.length === 0}
                        className={queueClass}
                      >
                        <QueueIcon added={queuedFlash} />
                        <span className={CLIP_TEXT}>
                          {tr("common.add_to_queue")}
                        </span>
                      </Btn>
                      {aiDetection &&
                        !likedView &&
                        !deviceLibrary &&
                        rows.length > 0 && (
                          <Btn
                            variant="secondary"
                            onClick={markRemainingAsAi}
                            className={queueClass}
                            title={tr("common.mark_remaining_ai")}
                          >
                            <IconMarkAi size={16} />
                            <span className={CLIP_TEXT}>
                              {tr("common.mark_remaining_ai")}
                            </span>
                          </Btn>
                        )}
                      <SortMenu
                        sort={sortState}
                        disabled={baseTracks.length < 2}
                      />
                      {visitor && (
                        <Btn
                          variant="secondary"
                          onClick={share}
                          className={HERO_ICON_BTN}
                          title={tr("common.share")}
                        >
                          <ShareGlyph size={18} />
                        </Btn>
                      )}
                      <MoreMenu
                        canEdit={editable}
                        decodedId={playlistKey}
                        title={view.title}
                        coverUrl={view.coverUrl}
                        cover={coverCtl}
                        hasCustomCover={customCover}
                        onRename={() => setTitleEditing(true)}
                        onEditDescription={() => setBioEditing(true)}
                        t={tr}
                      />
                    </>
                  }
                />
              </div>

              {/* the banner's own 20px is the gap, the same as in the skeleton */}
              <Panel className={FLUSH_TOP}>
                {baseTracks.length === 0 ? (
                  <EmptyTracks t={tr} />
                ) : searchState.matches && searchState.matches.length === 0 ? (
                  <SearchEmpty
                    query={searchState.activeQuery}
                    onClear={() => searchState.setQuery("")}
                  />
                ) : (
                  <div
                    ref={listBoxRef}
                    className={VIRTUAL_BOX}
                    style={{
                      height: `${virtualRows.getTotalSize()}px`,
                    }}
                  >
                    {dragging && dropAt !== null && (
                      <DropPlaceholder dropIndex={dropAt} />
                    )}

                    {virtualRows.getVirtualItems().map((virtualRow) => {
                      const entry = rows[virtualRow.index];
                      if (!entry) return null;
                      // original position; equals the row index whenever not filtering
                      const { track: item, index } = entry;

                      const draggedRow = dragging && index === dragFrom;
                      const shift = rowShift(index, dragFrom, dropAt, dragging);

                      // reordering a filtered view would be ambiguous, so it waits for the full list
                      const canReorder = Boolean(
                        editable &&
                        playlistKey &&
                        item.playlistItemId &&
                        !filtering &&
                        !sortedActive,
                      );

                      return (
                        <RowItem
                          key={item.playlistItemId ?? `${item.id}-${index}`}
                          track={item}
                          playlistId={
                            likedView ? undefined : (playlistKey ?? undefined)
                          }
                          editable={editable}
                          playlistTitle={view.title}
                          playlistCoverUrl={view.coverUrl}
                          allTracks={orderedTracks}
                          showReorderHandle={canReorder}
                          highlight={searchState.activeQuery || undefined}
                          onGrabStart={
                            canReorder && !dragging
                              ? (ev) => grabCard(index, item, ev)
                              : undefined
                          }
                          style={rowStyle({
                            virtualStart: virtualRow.start,
                            virtualSize: virtualRow.size,
                            scrollMargin: listOffset,
                            shiftY: shift,
                            isDragging: dragging,
                            isDragged: draggedRow,
                          })}
                        />
                      );
                    })}
                  </div>
                )}

                {dragging && movingItem && (
                  <FloatingPreview
                    track={movingItem}
                    playlistId={
                      editable ? (playlistKey ?? undefined) : undefined
                    }
                    playlistTitle={view.title}
                    playlistCoverUrl={view.coverUrl}
                    x={pointer.x}
                    y={pointer.y}
                    offsetX={grabDelta.x}
                    offsetY={grabDelta.y}
                    width={rowWidth}
                  />
                )}
              </Panel>
            </div>
          </ContentPanel>
        )}

        {!loaderGone && (
          <LoaderPanel
            swapsInPlace={swapInPlace}
            isReady={ready}
            onExited={() => setLoaderGone(true)}
            isLikesMode={likedView}
            likesCover={likedCover}
            preview={preview}
          />
        )}
      </div>
    </div>
  );
}

function PlaylistPageRoute() {
  return (
    <Boundary fallback={<PageSkeleton />}>
      <PlaylistScreen />
    </Boundary>
  );
}

export default PlaylistPageRoute;
