import { useMemo as useMem, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useStableNavigate as useStableGo } from "@/shared/hooks/useStableNavigate";
import { useContextMenu as useMenuContext } from "@/shared/hooks";
import { collectionPath, collectionPreviewState } from "@/features/collection/lib/collectionPreview";
import { prefetchCollection } from "@/features/collection/hooks/useCollection";
import {
  isSingleRelease,
  openRelease,
  releaseClick,
} from "@/features/collection/lib/openRelease";
import { useReleaseMenu } from "@/features/collection/hooks/useReleaseMenu";
import ListTile from "./PlaylistCard";
import OriginBadge from "./SourceBadge";
import { useSidebarPrefsStore as useSidebarPrefs } from "../store/sidebarPrefsStore";
import CoverImg from "@/features/covers/ui/CoverImage";
import CardMenu, {
  type DropdownMenuItem as CardMenuItem,
} from "@/shared/ui/DropdownMenu";
import { RdIcon, type RdIconName } from "@/shared/ui/rd-icons/RdIcon";
import type {
  LibraryItemViewModel as LibraryItem,
  LibraryTab as LibTab,
  LibraryViewMode as ViewMode,
} from "../types";
import { useTranslation as useTr } from "@/languages";
import { useModalStore as useModals } from "../store/modalStore";
import { usePlaylistVisibility as useVisibility } from "../hooks/usePlaylistVisibility";
import {
  LIB_CARD_CLASS,
  LIB_COVER_CLASS,
  LIB_COVER_IMG_HOVER_CLASS,
  LIB_EMPTY_COPY_CLASS,
  LIB_EMPTY_HEADING_CLASS,
  LIB_EMPTY_PAGE_CLASS,
  LIB_FALLBACK_ICON_CLASS,
  LIB_GHOST_BTN_CLASS,
  LIB_GRID_CLASS,
  LIB_LIST_CLASS,
  LIB_MENU_ANCHOR_CLASS,
  LIB_PRIMARY_BTN_CLASS,
  LIB_ROW_CLASS,
  LIB_ROW_COUNT_CLASS,
  LIB_ROW_COVER_CLASS,
  LIB_ROW_MAIN_CLASS,
  LIB_ROW_META_CLASS,
  LIB_ROW_MORE_BTN_CLASS,
  LIB_SUBTITLE_BODY_CLASS,
  LIB_SUBTITLE_MONO_CLASS,
  LIB_TEXT_STACK_CLASS,
  LIB_TITLE_CLASS,
} from "./libraryRdClasses";

type TrFn = ReturnType<typeof useTr> extends { t: infer F } ? F : never;
type VisibilitySetter =
  ReturnType<typeof useVisibility> extends {
    changeVisibility: infer F;
  }
    ? F
    : never;
type PinSwitch =
  ReturnType<typeof useSidebarPrefs.getState> extends {
    togglePin: infer F;
  }
    ? F
    : never;

interface GridProps {
  items: LibraryItem[];
  loadingMore: boolean;
  hasMore: boolean;
  hasSearchQuery: boolean;
  activeTab: LibTab;
  viewMode?: ViewMode;
  sentinelRef: (node: HTMLDivElement | null) => void;
  prependNode?: React.ReactNode;
  prependNodes?: React.ReactNode[];
  /** replaces the regular empty state when the list is blank (for example a genre filter that finds nothing) */
  emptyState?: React.ReactNode;
}

type KindOf = LibraryItem extends { kind: infer K } ? K : never;
type SourceOf = LibraryItem extends { source?: infer S } ? S : never;

interface MenuSubject {
  id: string;
  title: string;
  imageUrl: string;
  subtitle: string;
  kind: KindOf;
  href: string;
  isOwned?: boolean;
  isPublic?: boolean;
  source?: SourceOf;
}

interface MenuCtx {
  item: MenuSubject;
  t: TrFn;
  pinned: boolean;
  togglePin: PinSwitch;
  changeVisibility: VisibilitySetter;
}

const BLUR_PLACEHOLDER_DATA =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0OCIgaGVpZ2h0PSI0OCI+PHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiBmaWxsPSIjMTIxMjEyIi8+PC9zdmc+";
const PREPEND_CELL = "min-w-0";
const SENTINEL = "h-[2px] w-full";
const FULL_WIDTH = "w-full";
const CLIP = "truncate";
const ROW_COVER_IMG = "object-cover pointer-events-none";
const PIN_GLYPH = "shrink-0 text-rd-accent";
const MUTE_DRAG = (event: { preventDefault: () => void }) =>
  event.preventDefault();
const CARD_SIZES =
  "(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1024px) 25vw, 16vw";

// Skeleton pieces (rd tokens).
const SKEL_COVER =
  "aspect-square w-full animate-pulse rounded-rd-md bg-rd-surface-container";
const SKEL_TITLE = "h-4 w-[72%] animate-pulse rounded-rd-sm bg-rd-surface-high";
const SKEL_SUB = "h-3 w-[48%] animate-pulse rounded-rd-sm bg-rd-surface-container";
const SKEL_LIST_ROW = "flex items-center gap-gutter-md rounded-rd-md px-gutter-sm py-2";
const SKEL_LIST_ART =
  "h-12 w-12 shrink-0 animate-pulse rounded-rd bg-rd-surface-container";

function rowKey(item: LibraryItem): string {
  return `${item.kind}:${item.id}`;
}

function kindFor(item: { kind: KindOf }): KindOf {
  if (item.kind === "artist") return "artist";
  return item.kind === "album" ? "album" : "playlist";
}

function isCollectionLink(item: LibraryItem): boolean {
  return item.href.startsWith("/collection?");
}

function linkAttrs(item: LibraryItem) {
  const kind =
    item.kind === "album" || item.kind === "playlist" ? item.kind : null;
  if (!kind || !isCollectionLink(item)) {
    return { state: undefined, prefetch: undefined };
  }
  return {
    state: collectionPreviewState({
      coverUrl: item.imageUrl || undefined,
      title: item.title,
      subtitle: item.subtitle,
    }),
    prefetch: () => prefetchCollection(kind, item.id),
  };
}

function visibilityMenu({
  item,
  t: tr,
  changeVisibility: setVisible,
}: MenuCtx): CardMenuItem[] {
  // visibility exists only on the user's own playlists (set by the library page)
  if (item.kind !== "playlist" || item.isPublic === undefined) return [];
  const isPublic = item.isPublic;
  return [
    {
      id: "visibility",
      label: tr(isPublic ? "playlist.make_private" : "playlist.make_public"),
      icon: <RdIcon name={isPublic ? "lock" : "language"} size={16} />,
      onClick: () => void setVisible(item.id, !isPublic),
    },
  ];
}

function pinMenu({
  item,
  t: tr,
  pinned,
  togglePin: flipPin,
}: MenuCtx): CardMenuItem[] {
  if (item.kind !== "playlist" || !item.isOwned) return [];
  return [
    {
      id: "pin",
      label: tr(pinned ? "library.sidebar.unpin" : "library.sidebar.pin"),
      icon: <RdIcon name="push_pin" filled={pinned} size={16} />,
      onClick: () => flipPin(item.id),
    },
  ];
}

function exportMenu({ item, t: tr }: MenuCtx): CardMenuItem[] {
  if (item.kind !== "playlist") return [];
  return [
    {
      id: "export-playlist",
      label: tr("export.menu"),
      icon: <RdIcon name="download" size={16} />,
      onClick: () =>
        useModals.getState().openExport({
          playlistId: item.id,
          title: item.title,
        }),
    },
  ];
}

function removeEntry({ item, t: tr }: MenuCtx): CardMenuItem {
  return {
    id: "remove-from-library",
    label: tr("common.remove_from_library"),
    icon: <RdIcon name="delete" size={16} />,
    danger: true,
    onClick: () => {
      useModals.getState().openRemoveFromLibrary({
        id: item.id,
        title: item.title,
        coverUrl: item.imageUrl,
        type: kindFor(item),
        subtitle: item.subtitle,
        isOwned:
          item.isOwned ??
          (item.kind === "playlist"
            ? item.href.startsWith("/library/playlist")
            : false),
      });
    },
  };
}

function cardMenu(context: MenuCtx): CardMenuItem[] {
  if (context.item.source) return [];
  return [
    ...pinMenu(context),
    ...visibilityMenu(context),
    ...exportMenu(context),
    removeEntry(context),
  ];
}

function GridPlaceholder() {
  return (
    <div className={LIB_CARD_CLASS}>
      <div className={SKEL_COVER} />
      <div className="flex min-w-0 flex-col gap-gutter-xs">
        <div className={SKEL_TITLE} />
        <div className={SKEL_SUB} />
      </div>
    </div>
  );
}

function RowPlaceholder() {
  return (
    <div className={SKEL_LIST_ROW}>
      <div className={SKEL_LIST_ART} />
      <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
        <div className={SKEL_TITLE} />
        <div className={SKEL_SUB} />
      </div>
    </div>
  );
}

export function LibraryGridSkeleton({
  viewMode: mode = "grid",
  count: total = 12,
}: {
  viewMode?: ViewMode;
  count?: number;
}) {
  const cells = Array.from({ length: total }, (_, index) => index);
  if (mode === "list") {
    return (
      <div className={LIB_LIST_CLASS}>
        {cells.map((index) => (
          <RowPlaceholder key={index} />
        ))}
      </div>
    );
  }
  return (
    <div className={LIB_GRID_CLASS}>
      {cells.map((index) => (
        <GridPlaceholder key={index} />
      ))}
    </div>
  );
}

function useRowMenu(item: LibraryItem): CardMenuItem[] {
  const { t: tr } = useTr();
  const { changeVisibility } = useVisibility();
  const pinned = useSidebarPrefs((s) => s.pinnedPlaylistIds.includes(item.id));
  const togglePin = useSidebarPrefs((s) => s.togglePin);
  const {
    id,
    title,
    imageUrl,
    subtitle,
    kind,
    href,
    isOwned,
    isPublic,
    source,
  } = item;
  return useMem(
    () =>
      cardMenu({
        item: {
          id,
          title,
          imageUrl,
          subtitle,
          kind,
          href,
          isOwned,
          isPublic,
          source,
        },
        t: tr,
        pinned,
        togglePin,
        changeVisibility,
      }),
    [
      id,
      title,
      imageUrl,
      subtitle,
      kind,
      isOwned,
      source,
      href,
      isPublic,
      changeVisibility,
      pinned,
      togglePin,
      tr,
    ],
  );
}

function RowBadge({ item }: { item: LibraryItem }) {
  const pinned = useSidebarPrefs((s) => s.pinnedPlaylistIds.includes(item.id));
  if (item.source) return <OriginBadge source={item.source} />;
  if (pinned && item.kind === "playlist") {
    return <RdIcon name="push_pin" filled size={13} className={PIN_GLYPH} />;
  }
  return null;
}

/**
 * Album / record tile in the rd look. Keeps the shared click behaviour of
 * AlbumCard: a one-track single plays in place, everything else opens the
 * collection page, and the cover prefetches on pointer down.
 */
function AlbumRdTile({
  item,
  badge,
  menuItems,
}: {
  item: LibraryItem;
  badge: ReactNode;
  menuItems: CardMenuItem[];
}) {
  const navigate = useStableGo();
  const { menu, onContextMenu } = useReleaseMenu(menuItems);
  const openPath = collectionPath("album", item.id);
  const subtitle = item.subtitle || undefined;
  const previewState = collectionPreviewState({
    coverUrl: item.imageUrl,
    title: item.title,
    subtitle,
  });

  return (
    <div onContextMenu={onContextMenu} className="relative min-w-0">
      <Link
        to={openPath}
        state={previewState}
        onPointerDown={() => prefetchCollection("album", item.id)}
        onClick={(event) => {
          if (isSingleRelease({ trackCount: item.trackCount }) === false) return;
          releaseClick(
            event,
            item.id,
            () => navigate(openPath, previewState),
            { trackCount: item.trackCount },
          );
        }}
        className={LIB_CARD_CLASS}
        draggable={false}
        onDragStart={MUTE_DRAG}
      >
        <div className={`${LIB_COVER_CLASS} flex items-center justify-center`}>
          {item.imageUrl ? (
            <CoverImg
              src={item.imageUrl}
              alt={item.title}
              fill
              sizes={CARD_SIZES}
              className={LIB_COVER_IMG_HOVER_CLASS}
              draggable={false}
              unoptimized
            />
          ) : (
            <RdIcon
              name="album"
              size={36}
              className={LIB_FALLBACK_ICON_CLASS}
            />
          )}
        </div>
        <div className={LIB_TEXT_STACK_CLASS}>
          <span className={LIB_TITLE_CLASS} title={item.title}>
            {item.title}
          </span>
          <span className={LIB_SUBTITLE_BODY_CLASS}>
            {badge}
            <span className={CLIP}>{item.subtitle}</span>
          </span>
        </div>
      </Link>
      <div className={LIB_MENU_ANCHOR_CLASS}>{menu}</div>
    </div>
  );
}

function GridCard({ item }: { item: LibraryItem }) {
  const menuItems = useRowMenu(item);
  const link = linkAttrs(item);
  const badge = <RowBadge item={item} />;

  if (item.kind === "album") {
    return <AlbumRdTile item={item} badge={badge} menuItems={menuItems} />;
  }

  return (
    <ListTile
      title={item.title}
      author={item.subtitle}
      imageUrl={item.imageUrl}
      coverUrls={item.coverUrls}
      variant={item.kind === "artist" ? "artist" : "playlist"}
      href={item.href}
      linkState={link.state}
      onPointerDown={link.prefetch}
      badge={badge}
      menuItems={menuItems}
    />
  );
}

function fallbackIconFor(kind: KindOf): RdIconName {
  if (kind === "album") return "album";
  if (kind === "artist") return "artist";
  return "playlist_play";
}

function ListRow({ item }: { item: LibraryItem }) {
  const menuItems = useRowMenu(item);
  const link = linkAttrs(item);
  const navigate = useStableGo();
  const { t: tr } = useTr();
  const {
    onContextMenu: onRowMenu,
    setOpen: setMenuOpen,
    open: menuOpen,
    position: menuPos,
  } = useMenuContext(menuItems.length > 0);

  function openItem() {
    const go = () => navigate(item.href, link.state);
    if (item.kind !== "album" || !isCollectionLink(item)) {
      go();
      return;
    }
    void openRelease(item.id, go, { trackCount: item.trackCount });
  }

  const trackCountLabel =
    item.trackCount === undefined
      ? null
      : item.trackCount === 1
        ? `1 ${tr("library.track")}`
        : `${item.trackCount.toLocaleString()} ${tr("library.tracks")}`;

  const subtitleClass =
    item.kind === "album" ? LIB_SUBTITLE_BODY_CLASS : LIB_SUBTITLE_MONO_CLASS;

  return (
    <div
      onContextMenu={onRowMenu}
      onPointerDown={link.prefetch}
      onClick={openItem}
      className={LIB_ROW_CLASS}
    >
      <div className={LIB_ROW_MAIN_CLASS}>
        <div className={LIB_ROW_COVER_CLASS}>
          {item.imageUrl ? (
            <CoverImg
              src={item.imageUrl}
              alt={item.title}
              fill
              sizes="48px"
              placeholder="blur"
              blurDataURL={BLUR_PLACEHOLDER_DATA}
              className={ROW_COVER_IMG}
            />
          ) : (
            <RdIcon
              name={fallbackIconFor(item.kind)}
              size={22}
              className={LIB_FALLBACK_ICON_CLASS}
            />
          )}
        </div>

        <div className={LIB_TEXT_STACK_CLASS}>
          <h3 className={LIB_TITLE_CLASS} title={item.title}>
            {item.title}
          </h3>
          <p className={subtitleClass}>
            <RowBadge item={item} />
            <span className={CLIP}>{item.subtitle}</span>
          </p>
        </div>
      </div>

      <div className={LIB_ROW_META_CLASS}>
        {trackCountLabel !== null && (
          <span className={LIB_ROW_COUNT_CLASS}>{trackCountLabel}</span>
        )}

        {menuItems.length > 0 && (
          <CardMenu
            trigger={
              <button
                type="button"
                aria-label={tr("common.more_options")}
                data-no-tooltip="true"
                className={LIB_ROW_MORE_BTN_CLASS}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setMenuOpen(!menuOpen);
                }}
              >
                <RdIcon name="more_vert" size={20} />
              </button>
            }
            items={menuItems}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            position={menuPos}
          />
        )}
      </div>
    </div>
  );
}

function EmptyAction({ search, label }: { search: boolean; label: string }) {
  if (!search) {
    return (
      <button
        type="button"
        onClick={() => useModals.getState().openCreatePlaylist()}
        className={LIB_PRIMARY_BTN_CLASS}
      >
        <RdIcon name="add" size={18} />
        <span>{label}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => useModals.getState().openSearch()}
      className={LIB_GHOST_BTN_CLASS}
    >
      <RdIcon name="search" size={18} />
      <span>{label}</span>
    </button>
  );
}

function EmptyNotice({
  activeTab: tab,
  hasSearchQuery: queryActive,
}: {
  activeTab: LibTab;
  hasSearchQuery: boolean;
}) {
  const { t: tr } = useTr();

  if (queryActive) {
    return (
      <div className={LIB_EMPTY_PAGE_CLASS}>
        <div className="flex max-w-[360px] flex-col items-center gap-gutter-xs">
          <h3 className={LIB_EMPTY_HEADING_CLASS}>{tr("common.no_results")}</h3>
          <p className={LIB_EMPTY_COPY_CLASS}>
            {tr("common.try_another_search_clear")}
          </p>
        </div>
      </div>
    );
  }

  const asksForPlaylists = tab === "playlists" || tab === "all";
  const asksForAlbums = tab === "albums";
  const headingKey = asksForPlaylists
    ? "library.no_playlists_title"
    : asksForAlbums
      ? "library.no_albums_title"
      : "library.no_artists_title";
  const descriptionKey = asksForPlaylists
    ? "library.no_playlists_desc"
    : asksForAlbums
      ? "library.no_albums_desc"
      : "library.no_artists_desc";

  return (
    <div className={LIB_EMPTY_PAGE_CLASS}>
      <div className="flex max-w-[360px] flex-col items-center gap-gutter-xs">
        <h3 className={LIB_EMPTY_HEADING_CLASS}>{tr(headingKey)}</h3>
        <p className={LIB_EMPTY_COPY_CLASS}>{tr(descriptionKey)}</p>
      </div>
      {asksForPlaylists ? (
        <EmptyAction search={false} label={tr("library.create_playlist")} />
      ) : (
        <EmptyAction search label={tr("library.search_music")} />
      )}
    </div>
  );
}

export default function LibraryGrid({
  items: entries,
  loadingMore: fetchingMore,
  hasMore: moreAvailable,
  hasSearchQuery: queryActive,
  activeTab: tab,
  viewMode: mode = "grid",
  sentinelRef: sentinelCb,
  prependNode: leadNode,
  prependNodes: leadNodes,
  emptyState: blankState,
}: GridProps) {
  const prepends = useMem(() => {
    if (leadNodes && leadNodes.length > 0) return leadNodes;
    return leadNode ? [leadNode] : [];
  }, [leadNode, leadNodes]);

  if (entries.length === 0 && prepends.length === 0) {
    if (blankState) return <>{blankState}</>;
    return <EmptyNotice activeTab={tab} hasSearchQuery={queryActive} />;
  }

  const sentinel = moreAvailable ? (
    <div ref={sentinelCb} className={SENTINEL} />
  ) : null;

  if (mode === "list") {
    return (
      <div className={LIB_LIST_CLASS}>
        {prepends.map((node, index) => (
          <div key={`prepend-${index}`} className={FULL_WIDTH}>
            {node}
          </div>
        ))}
        {entries.map((item) => (
          <ListRow key={rowKey(item)} item={item} />
        ))}

        {fetchingMore
          ? Array.from({ length: 4 }, (_, index) => (
              <RowPlaceholder key={`loader-${index}`} />
            ))
          : null}

        {sentinel}
      </div>
    );
  }

  return (
    <div className={LIB_GRID_CLASS}>
      {prepends.map((node, index) => (
        <div key={`prepend-${index}`} className={PREPEND_CELL}>
          {node}
        </div>
      ))}
      {entries.map((item) => (
        <div key={rowKey(item)} className={PREPEND_CELL}>
          <GridCard item={item} />
        </div>
      ))}

      {fetchingMore
        ? Array.from({ length: 6 }, (_, index) => (
            <div key={`loader-${index}`} className={FULL_WIDTH}>
              <GridPlaceholder />
            </div>
          ))
        : null}

      {sentinel}
    </div>
  );
}
