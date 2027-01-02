import { formatArtists as joinArtists } from "@/shared/api/track";
import { useSkeletonExit as useShellLeave } from "@/shared/hooks";
import {
  Link as RouterLink,
  Navigate as Redirect,
  useLocation as useRouteLocation,
  useSearchParams as useRouteParams,
} from "react-router-dom";
import { isUserPlaylistId as isOwnPlaylistId } from "@/shared/contracts";
import { isPersonalYoutubeSystemPlaylist as isYoutubeOwnedPlaylist } from "@/shared/youtube";
import { formatTrackLength as formatLength } from "@/shared/utils/formatTime";
import {
  useCallback as useCb,
  useEffect as useEff,
  useState as useS,
  useMemo as useMem,
  useRef as useBox,
  Suspense as Boundary,
} from "react";
import PageSkeleton from "./CollectionPageSkeleton";
import {
  NewFolderLine as IconFolderNew,
  FolderCheckFill as IconFolderCheck,
  // oxlint-disable-next-line no-unused-vars
  ShareForwardLine as IconShare,
  PlaylistLine as IconPlaylist,
} from "@mingcute/react";
import SongRow from "@/features/player/ui/SongCardWithMenu";
import CoverImg from "@/features/covers/ui/CoverImage";
import { preloadCoverArt as warmCover } from "@/features/covers/lib/coverArt";
import { playerEngine as engine, usePlayerStore } from "@/features/player";
import { ArtistAvatar as AvatarGroup } from "@/features/artist";
import {
  useToast as useNotifier,
  DropdownMenu as Menu,
  PAGE_LAYERS_CLASS as PAGE_LAYERS,
  Reveal,
  showToast,
} from "@/shared/ui";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { HistoryNavIsland } from "@/widgets/header/ui/HistoryNavIsland";
import type { Track as TrackInfo } from "@/shared/types";
import { useTranslation as useTr } from "@/languages";
import { useModalStore as useModals } from "@/features/library";
import {
  scheduleAiChecks,
  useAiHiddenChecker,
  usePersonalizationStore,
} from "@/features/personalization";
import { openShare as launchShare } from "@/features/share/store/shareStore";
import { useExternalItems as useSavedItems } from "@/features/library/hooks";
import { useCollection as useCollectionQuery } from "../hooks/useCollection";
import { readCollectionPreview as readPreview } from "../lib/collectionPreview";
import {
  useTrackSearch as useSearchModel,
  RdTrackSearchField as FindField,
  RdTrackSearchEmpty as SearchEmpty,
} from "@/features/library/ui/TrackSearch";
import {
  useTrackSort as useSortModel,
  TrackSortMenu as SortMenu,
} from "@/features/library/ui/TrackSort";
import GenreBar from "@/features/library/ui/PlaylistGenreBar";
import {
  COL_ACTIONS_CLASS,
  COL_COLUMN_CLASS,
  COL_COVER_FRAME_CLASS,
  COL_COVER_IMG_CLASS,
  COL_CREDIT_LINK_CLASS,
  COL_EYEBROW_CLASS,
  COL_GHOST_PILL_CLASS,
  COL_HERO_CLASS,
  COL_HERO_TEXT_CLASS,
  COL_ICON_BTN_CLASS,
  COL_KIND_DOT_CLASS,
  COL_KIND_ROW_CLASS,
  COL_LIST_CLASS,
  COL_META_DOT_CLASS,
  COL_META_FACT_CLASS,
  COL_META_NAME_CLASS,
  COL_META_ROW_CLASS,
  COL_PAGE_CLASS,
  COL_PANEL_CLASS,
  COL_PLAY_BTN_CLASS,
  COL_TAGS_ROW_CLASS,
  COL_TITLE_CLASS,
  COL_TOOLBAR_CLASS,
  COL_TOOLBAR_END_CLASS,
  COL_TOP_ROW_CLASS,
  COL_WASH_CLASS,
} from "./collectionRdClasses";

type TrFn = ReturnType<typeof useTr> extends { t: infer F } ? F : never;
type ColQuery = ReturnType<typeof useCollectionQuery>;
type ColData = NonNullable<ColQuery extends { data: infer D } ? D : never>;
type ColPreview = NonNullable<ReturnType<typeof readPreview>>;
type ColArtist = ColData extends { artists?: (infer A)[] | null } ? A : never;
type RowEntry = { track: TrackInfo; index: number };

const EMPTY_TRACKS: TrackInfo[] = [];
const MIX_PREFIXES = ["daily-mix", "mix-"] as const;
const PANEL_BASE = `col-start-1 row-start-1 w-full h-full min-h-0 overflow-hidden`;
const PANEL_SWAP = "relative z-20 transition-opacity duration-[180ms] ease-out";
const PANEL_FADE = "transition-opacity duration-200 ease-out";
const PANEL_READY = "opacity-100";
const PANEL_HIDDEN = "opacity-0 pointer-events-none";
const SKELETON_BASE = `col-start-1 row-start-1 w-full h-full overflow-hidden pointer-events-none`;
const SKELETON_FADE = `z-10 transition-opacity duration-200 ease-out`;
const SCROLL_STYLE: React.CSSProperties = { willChange: "scroll-position" };
const NOT_FOUND_BOX =
  "relative z-10 mx-auto flex min-h-[60vh] w-full max-w-7xl items-center justify-center px-4 sm:px-6 lg:px-8";
const NOT_FOUND_TEXT =
  "m-0 text-center font-rd-display text-rd-title-md text-rd-on-surface-variant";
const CREDIT_ITEM = "inline-flex items-center";
const CREDIT_COMMA = "ml-[2px] text-rd-on-surface-variant";
const AVATAR_GAP = "mr-gutter-xs";
const CLIP_TEXT = "truncate";
const DESC_TEXT =
  "m-0 line-clamp-2 max-w-[560px] font-rd-display text-rd-body-md text-rd-on-surface-variant";
// no locale key names a "studio album" / "LP": the kind eyebrow uses the app's own words
const ALBUM_KIND_KEY = "collection.album";
const PLAYLIST_KIND_KEY = "collection.playlist";

function topCredit(tracks: readonly TrackInfo[]): string | null {
  const counts = new Map<string, number>();
  for (const track of tracks) {
    const credit = joinArtists(track.artists as never);
    counts.set(credit, (counts.get(credit) ?? 0) + 1);
  }
  let top: string | null = null;
  let topCount = 0;
  for (const [credit, count] of counts) {
    if (count > topCount) {
      top = credit;
      topCount = count;
    }
  }
  return top;
}

function matchMixPrefix(value: string | null | undefined): boolean {
  if (!value) return false;
  return MIX_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function isMixCollection(
  kind: string,
  itemId: string,
  rawId: string | null,
  flag: boolean | undefined,
): boolean {
  if (flag) return true;
  if (kind !== "playlist") return false;
  return matchMixPrefix(itemId) || matchMixPrefix(rawId);
}

function collectCoverUrls(coverUrl: string | null | undefined): string[] {
  if (!coverUrl) return [];
  const urls = new Set<string>();
  urls.add(coverUrl);
  return Array.from(urls);
}

function totalDuration(tracks: readonly TrackInfo[]): number {
  return tracks.reduce((sum, track) => sum + (track.durationMs || 0), 0);
}

function formatSpan(totalMs: number, tr: TrFn): string {
  const mins = Math.floor(totalMs / 60000);
  if (mins > 60) {
    return `${Math.floor(mins / 60)} ${tr("collection.hr")} ${mins % 60} ${tr("collection.min")}`;
  }
  const secs = Math.floor((totalMs % 60000) / 1000);
  return `${mins} ${tr("collection.min")} ${secs} ${tr("collection.sec")}`;
}

function useArtPreload(loading: boolean, hasData: boolean, urls: string[]) {
  const [artLoaded, setArtLoaded] = useS(() => !loading && hasData);
  const [shellGone, setShellGone] = useS(() => !loading && hasData);

  useEff(() => {
    if (loading || !hasData) {
      setArtLoaded(false);
      setShellGone(false);
      return;
    }
    if (urls.length === 0) {
      setArtLoaded(true);
      return;
    }
    let alive = true;
    let done = false;
    const timer = setTimeout(() => {
      if (alive && !done) {
        done = true;
        setArtLoaded(true);
      }
    }, 150);

    Promise.all(urls.map((url) => warmCover(url))).then(() => {
      if (alive && !done) {
        done = true;
        clearTimeout(timer);
        setArtLoaded(true);
      }
    });

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [loading, hasData, urls]);

  return { artLoaded, shellGone, setShellGone };
}

/** Artist avatars + linked names (rd hero meta line, title-size text). */
function CreditsLine({ artists }: { artists: readonly ColArtist[] }) {
  return (
    <p className={COL_META_NAME_CLASS}>
      <AvatarGroup
        artistList={artists.map((artist) => ({
          id: artist.id ?? undefined,
          name: artist.name,
        }))}
        size={20}
        className={AVATAR_GAP}
      />
      {artists.map((artist, idx) => (
        <span key={artist.id || idx} className={CREDIT_ITEM}>
          {artist.id ? (
            <RouterLink
              to={`/artist?id=${encodeURIComponent(artist.id)}`}
              className={COL_CREDIT_LINK_CLASS}
            >
              {artist.name}
            </RouterLink>
          ) : (
            <span>{artist.name}</span>
          )}
          {idx < artists.length - 1 && <span className={CREDIT_COMMA}>{", "}</span>}
        </span>
      ))}
    </p>
  );
}

function SubtitleBlock({ data: collection }: { data: ColData }) {
  if (collection.artists && collection.artists.length > 0) {
    return <CreditsLine artists={collection.artists} />;
  }
  if (collection.author) {
    return <p className={COL_META_NAME_CLASS}>{collection.author}</p>;
  }
  if (collection.description) {
    return <p className={DESC_TEXT}>{collection.description}</p>;
  }
  return undefined;
}

function FadeLayer({
  swapsInPlace: crossfade,
  isReady: shown,
  layerRef,
  onExited: handleGone,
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
        crossfade ? PANEL_SWAP : PANEL_FADE
      } ${shown ? PANEL_READY : PANEL_HIDDEN}`}
      ref={layerRef}
      onTransitionEnd={(ev) => {
        if (crossfade && shown && ev.target === ev.currentTarget) {
          handleGone();
        }
      }}
    >
      {children}
    </div>
  );
}

function SkeletonLayer({
  swapsInPlace: crossfade,
  isReady: shown,
  onExited: handleGone,
  isAlbum: albumMode,
  preview: teaser,
}: {
  swapsInPlace: boolean;
  isReady: boolean;
  onExited: () => void;
  isAlbum: boolean;
  preview: ColPreview | null | undefined;
}) {
  const layerClass = crossfade
    ? "z-0"
    : `${SKELETON_FADE} ${shown ? "opacity-0" : "opacity-100"}`;
  return (
    <div
      className={`${SKELETON_BASE} ${layerClass}`}
      onTransitionEnd={(ev) => {
        if (ev.target === ev.currentTarget) handleGone();
      }}
    >
      <PageSkeleton isAlbum={albumMode} preview={teaser ?? undefined} />
    </div>
  );
}

function TrackListRows({
  entries,
  data: collection,
  isAlbum: albumMode,
  albumArtists: albumCredit,
  trackNumberById: numbers,
  activeQuery: query,
  activeTrackId,
  onPlay: playOne,
}: {
  entries: RowEntry[];
  data: ColData;
  isAlbum: boolean;
  albumArtists: string | null;
  trackNumberById: Map<string, number>;
  activeQuery: string;
  activeTrackId: string | null;
  onPlay: (track: TrackInfo) => void;
}) {
  return (
    <div className={COL_LIST_CLASS}>
      {entries.map(({ track, index }) => (
        <SongRow
          key={track.id}
          variant="rd"
          active={activeTrackId === track.id}
          id={track.id}
          title={track.title}
          artists={track.artists}
          artistId={track.artistId}
          artistList={track.artistList}
          coverUrl={track.coverUrl || collection.coverUrl}
          highlight={query || undefined}
          trackNumber={
            albumMode ? (numbers.get(track.id) ?? index + 1) : undefined
          }
          duration={
            track.durationMs ? formatLength(track.durationMs) : undefined
          }
          durationMs={track.durationMs}
          explicit={track.explicit}
          unavailable={track.unavailable}
          unavailableReason={track.unavailableReason}
          hideArtists={albumCredit !== null && track.artists === albumCredit}
          onPlay={() => playOne(track)}
        />
      ))}
    </div>
  );
}

function CollectionScreen() {
  const [queryParams] = useRouteParams();
  const rawType = queryParams.get("type");
  const kind = rawType === "playlist" ? "playlist" : "album";
  const rawId = queryParams.get("id");
  const { t: tr } = useTr();

  const routeLoc = useRouteLocation();
  const teaser = readPreview(routeLoc.state);
  const { data: collection, loading: pending } = useCollectionQuery(
    kind,
    rawId,
  );
  // for an album, the credit that repeats most often is the compact row;
  // featured artists keep the two-line layout with their names
  const albumCredit = useMem(() => {
    if (kind === "playlist" || !collection || collection.tracks.length === 0) {
      return null;
    }
    return topCredit(collection.tracks);
  }, [kind, collection]);
  const entryKind = kind === "playlist" ? "playlist" : "album";
  const itemId = rawId ? decodeURIComponent(rawId) : "";
  const dailyMix = isMixCollection(kind, itemId, rawId, collection?.isDailyMix);

  const { data: savedAlbums } = useSavedItems("album");
  const { data: savedPlaylists } = useSavedItems("playlist");
  const saved =
    entryKind === "album"
      ? savedAlbums.some((album) => album.id === itemId)
      : savedPlaylists.some((playlist) => playlist.id === itemId);

  const youtubeOwned =
    entryKind === "playlist" && isYoutubeOwnedPlaylist(itemId);
  const canSave = !youtubeOwned || saved;

  // the row of the track that is playing right now gets the mockup's accent number
  const activeTrackId = usePlayerStore((s) => s.currentTrack?.id ?? null);

  const artUrls = useMem(
    () => collectCoverUrls(collection?.coverUrl),
    [collection],
  );
  const { artLoaded, shellGone, setShellGone } = useArtPreload(
    pending,
    Boolean(collection),
    artUrls,
  );

  const shown = !pending && !!collection && artLoaded;
  const panelRef = useBox<HTMLDivElement>(null);
  const crossfade = Boolean(teaser?.title);

  useShellLeave(shown, shellGone, crossfade, panelRef, setShellGone);

  const playCtx = rawId ? `${entryKind}:${itemId}` : collection?.title || null;

  const orderKey = `${kind}:${itemId}`;
  const ordering = useSortModel(collection?.tracks ?? EMPTY_TRACKS, orderKey);
  const orderedTracks = ordering.sorted;
  const finder = useSearchModel(orderedTracks, orderKey);
  const isHiddenAi = useAiHiddenChecker();
  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  // Songs in this collection are checked in the background; flagged ones drop out live.
  useEff(() => {
    if (orderedTracks.length > 0) scheduleAiChecks(orderedTracks);
  }, [orderedTracks, aiDetection]);
  const rows = useMem(() => {
    const base =
      finder.matches ?? orderedTracks.map((track, index) => ({ track, index }));
    // AI-detected songs, hand-marked songs and songs by marked artists stay saved but hidden.
    return base.filter((row) => !isHiddenAi(row.track));
  }, [finder.matches, orderedTracks, isHiddenAi]);
  // release order is kept for album numbers regardless of the active sort
  const trackNumbers = useMem(() => {
    const map = new Map<string, number>();
    (collection?.tracks ?? EMPTY_TRACKS).forEach((track, index) =>
      map.set(track.id, index + 1),
    );
    return map;
  }, [collection?.tracks]);

  const submitFind = useCb(() => {
    const first = finder.matches?.[0];
    if (!collection || !first) return;
    engine.playTrack(first.track, orderedTracks, playCtx, collection.coverUrl);
  }, [finder.matches, collection, orderedTracks, playCtx]);

  const { toast: notify } = useNotifier();
  const [queueFlash, setQueueFlash] = useS(false);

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

  function playAll() {
    if (!collection || orderedTracks.length === 0) return;
    const [firstTrack] = orderedTracks;
    engine.clearQueue();
    engine.playTrack(firstTrack, orderedTracks, playCtx, collection.coverUrl);
  }

  const shuffleAll = useCb(() => {
    if (!collection || collection.tracks.length === 0) return;
    engine.clearQueue();
    void engine.playShuffled(collection.tracks, playCtx, collection.coverUrl);
  }, [collection, playCtx]);

  const queueAll = useCb(() => {
    if (!collection || orderedTracks.length === 0) return;
    for (const track of orderedTracks) engine.addToQueue(track);
    notify(tr("collection.added_to_queue"), "info", {
      description: collection.title || undefined,
    });
    setQueueFlash(true);
    const timer = setTimeout(() => {
      setQueueFlash(false);
    }, 1200);
    return () => clearTimeout(timer);
  }, [collection, orderedTracks, notify, tr]);

  function toggleSaved() {
    if (!collection || !rawId) return;
    const decoded = decodeURIComponent(rawId);
    const modalState = useModals.getState();
    if (saved) {
      modalState.openRemoveFromLibrary({
        id: decoded,
        title: collection.title,
        coverUrl: collection.coverUrl,
        type: entryKind,
        isOwned: false,
      });
      return;
    }
    modalState.openAddToLibrary({
      id: decoded,
      title: collection.title,
      coverUrl: collection.coverUrl,
      type: entryKind,
      subtitle: collection.author ?? joinArtists(collection.artists as never),
      totalTracks:
        entryKind === "playlist" ? collection.tracks.length : undefined,
    });
  }

  function addToPlaylist() {
    if (!collection || collection.tracks.length === 0) return;
    useModals.getState().openAddAlbumToPlaylist({
      id: itemId,
      title: collection.title,
      artists:
        collection.author ?? joinArtists(collection.artists as never) ?? "",
      coverUrl: collection.coverUrl,
      trackIds: [...new Set(collection.tracks.map((track) => track.id))],
    });
  }

  // oxlint-disable-next-line no-unused-vars
  function shareItem() {
    if (!itemId) return;
    launchShare({
      kind: entryKind,
      itemId,
      title: collection?.title ?? "",
      subtitle: collection?.author ?? joinArtists(collection?.artists as never),
      artworkUrl: collection?.coverUrl,
    });
  }

  const scrollerRef = useBox<HTMLDivElement>(null);

  // jump back to the top whenever the query or the order changes
  useEff(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [finder.activeQuery, ordering.option]);

  if (!pending && !collection) {
    return (
      <div className={COL_PAGE_CLASS}>
        <div aria-hidden="true" className={COL_WASH_CLASS} />
        <div className={NOT_FOUND_BOX}>
          <p className={NOT_FOUND_TEXT}>{tr("collection.not_found")}</p>
        </div>
      </div>
    );
  }

  const albumMode = kind !== "playlist";
  const kindLabel = tr(albumMode ? ALBUM_KIND_KEY : PLAYLIST_KIND_KEY);
  const trackCount = collection?.tracks.length ?? 0;
  const countLabel = `${trackCount} ${tr("collection.tracks_count")}`;
  const durationLabel = formatSpan(
    totalDuration(collection?.tracks ?? EMPTY_TRACKS),
    tr,
  );
  const hasSubtitle = Boolean(
    collection &&
      ((collection.artists && collection.artists.length > 0) ||
        collection.author ||
        collection.description),
  );
  const playTrack = (track: TrackInfo) => {
    if (!collection) return;
    engine.playTrack(track, orderedTracks, playCtx, collection.coverUrl);
  };
  const metaDot = (
    <span aria-hidden="true" className={COL_META_DOT_CLASS}>
      &middot;
    </span>
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-transparent">
      <div className={PAGE_LAYERS}>
        {collection && (
          <FadeLayer
            swapsInPlace={crossfade}
            isReady={shown}
            layerRef={panelRef}
            onExited={() => setShellGone(true)}
          >
            <div
              ref={scrollerRef}
              data-no-window-drag
              data-overlay-scrollbar
              className={COL_PAGE_CLASS}
              style={SCROLL_STYLE}
            >
              <div aria-hidden="true" className={COL_WASH_CLASS} />

              <div className={COL_COLUMN_CLASS}>
                <div className={COL_TOP_ROW_CLASS}>
                  <HistoryNavIsland />
                  <span className={COL_EYEBROW_CLASS}>
                    {kindLabel} &middot; {countLabel}
                  </span>
                </div>

                <Reveal>
                  <section aria-label={kindLabel} className={COL_HERO_CLASS}>
                    <div className={COL_COVER_FRAME_CLASS}>
                      {collection.coverUrl ? (
                        <CoverImg
                          src={collection.coverUrl}
                          alt={collection.title}
                          fill
                          sizes="176px"
                          className={COL_COVER_IMG_CLASS}
                          draggable={false}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-rd-on-surface-variant/50">
                          <RdIcon
                            name={albumMode ? "album" : "queue_music"}
                            size={56}
                          />
                        </div>
                      )}
                    </div>

                    <div className={`${COL_HERO_TEXT_CLASS} min-w-0 flex-1`}>
                      <div className={COL_KIND_ROW_CLASS}>
                        <span aria-hidden="true" className={COL_KIND_DOT_CLASS} />
                        <span>{kindLabel}</span>
                      </div>
                      <h1 className={COL_TITLE_CLASS}>{collection.title}</h1>
                      <div className={COL_META_ROW_CLASS}>
                        {hasSubtitle && (
                          <>
                            <SubtitleBlock data={collection} />
                            {metaDot}
                          </>
                        )}
                        {collection.year ? (
                          <>
                            <span className={COL_META_FACT_CLASS}>
                              {collection.year}
                            </span>
                            {metaDot}
                          </>
                        ) : null}
                        <span className={COL_META_FACT_CLASS}>{countLabel}</span>
                        {trackCount > 0 && (
                          <>
                            {metaDot}
                            <span className={COL_META_FACT_CLASS}>
                              {durationLabel}
                            </span>
                          </>
                        )}
                      </div>
                      {entryKind === "playlist" &&
                      itemId &&
                      !dailyMix &&
                      !youtubeOwned ? (
                        <div className={COL_TAGS_ROW_CLASS}>
                          <GenreBar playlistId={itemId} canEdit variant="rd" />
                        </div>
                      ) : null}
                    </div>
                  </section>
                </Reveal>

                <Reveal delay={0.06}>
                  <section aria-label={kindLabel} className={COL_TOOLBAR_CLASS}>
                    <div className={COL_ACTIONS_CLASS}>
                      <button
                        type="button"
                        onClick={playAll}
                        disabled={trackCount === 0}
                        title={tr("common.play_all")}
                        className={COL_PLAY_BTN_CLASS}
                      >
                        <RdIcon name="play_arrow" filled size={20} />
                        <span>{tr("common.play_all")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={shuffleAll}
                        disabled={trackCount === 0}
                        title={tr("common.shuffle")}
                        aria-label={tr("common.shuffle")}
                        className={COL_ICON_BTN_CLASS}
                      >
                        <RdIcon name="shuffle" size={20} />
                      </button>
                    </div>

                    <div className={COL_TOOLBAR_END_CLASS}>
                      <FindField
                        search={finder}
                        totalCount={trackCount}
                        placeholder={tr(
                          albumMode
                            ? "track_search.placeholder_album"
                            : "track_search.placeholder_playlist",
                        )}
                        onSubmit={submitFind}
                        className="w-full sm:w-56"
                      />
                      <button
                        type="button"
                        onClick={queueAll}
                        disabled={trackCount === 0}
                        title={tr("common.add_to_queue")}
                        className={`${COL_GHOST_PILL_CLASS} ${
                          !dailyMix ? "[&>*]:-translate-x-px" : ""
                        }`}
                      >
                        <RdIcon
                          name={queueFlash ? "check" : "add"}
                          size={18}
                          className={queueFlash ? "text-rd-accent" : undefined}
                        />
                        <span className={CLIP_TEXT}>
                          {tr("common.add_to_queue")}
                        </span>
                      </button>
                      {aiDetection &&
                        entryKind === "playlist" &&
                        rows.length > 0 && (
                          <button
                            type="button"
                            onClick={markRemainingAsAi}
                            title={tr("common.mark_remaining_ai")}
                            className={COL_GHOST_PILL_CLASS}
                          >
                            <RdIcon name="auto_awesome" size={18} />
                            <span className={CLIP_TEXT}>
                              {tr("common.mark_remaining_ai")}
                            </span>
                          </button>
                        )}
                      <SortMenu
                        sort={ordering}
                        disabled={trackCount < 2}
                        variant="rd"
                      />
                      {!dailyMix && (canSave || !youtubeOwned) && (
                        <Menu
                          align="end"
                          trigger={
                            <button
                              type="button"
                              className={COL_ICON_BTN_CLASS}
                              title={tr("common.more")}
                              aria-label={tr("common.more")}
                            >
                              <RdIcon name="more_horiz" size={20} />
                            </button>
                          }
                          items={[
                            ...(canSave
                              ? [
                                  {
                                    id: "library",
                                    icon: saved ? (
                                      <IconFolderCheck size={16} />
                                    ) : (
                                      <IconFolderNew size={16} />
                                    ),
                                    label: saved
                                      ? tr("common.remove_from_library")
                                      : tr("common.save_to_library"),
                                    onClick: toggleSaved,
                                  },
                                ]
                              : []),
                            ...(albumMode && trackCount > 0
                              ? [
                                  {
                                    id: "add-to-playlist",
                                    icon: <IconPlaylist size={16} />,
                                    label: tr("common.add_album_to_playlist"),
                                    onClick: addToPlaylist,
                                  },
                                ]
                              : []),
                            // sharing to a friend stays hidden until the backend supports it
                          ]}
                        />
                      )}
                    </div>
                  </section>
                </Reveal>

                <Reveal delay={0.1}>
                  <div className={COL_PANEL_CLASS}>
                    <section aria-label={kindLabel}>
                      {finder.matches && finder.matches.length === 0 ? (
                        <SearchEmpty
                          query={finder.activeQuery}
                          onClear={() => finder.setQuery("")}
                        />
                      ) : (
                        <TrackListRows
                          entries={rows}
                          data={collection}
                          isAlbum={albumMode}
                          albumArtists={albumCredit}
                          trackNumberById={trackNumbers}
                          activeQuery={finder.activeQuery}
                          activeTrackId={activeTrackId}
                          onPlay={playTrack}
                        />
                      )}
                    </section>
                  </div>
                </Reveal>
              </div>
            </div>
          </FadeLayer>
        )}

        {/* skeleton shown while the first payload and its artwork load */}
        {!shellGone && (
          <SkeletonLayer
            swapsInPlace={crossfade}
            isReady={shown}
            onExited={() => setShellGone(true)}
            isAlbum={albumMode}
            preview={teaser}
          />
        )}
      </div>
    </div>
  );
}

function CollectionPageRoute() {
  const [queryParams] = useRouteParams();
  const rawId = queryParams.get("id") ?? "";
  if (queryParams.get("type") === "playlist" && isOwnPlaylistId(rawId)) {
    return (
      <Redirect
        to={`/library/playlist?id=${encodeURIComponent(rawId)}`}
        replace
      />
    );
  }
  return (
    <Boundary fallback={<PageSkeleton />}>
      <CollectionScreen />
    </Boundary>
  );
}

export default CollectionPageRoute;
