import { useSearchParams as useRouteParams } from "react-router-dom";
import {
  Suspense as Boundary,
  useCallback as useCb,
  useEffect as useEff,
  useMemo as useMem,
  useRef as useBox,
  useState as useS,
  type ReactNode as ReactChild,
} from "react";
import {
  FolderCheckFill as IconFolderDone,
  NewFolderLine as IconFolderPlus,
} from "@mingcute/react";
import { LuShuffle as IconShuffle } from "react-icons/lu";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import PlayGlyph from "@/shared/ui/PlayIcon";
import Btn from "@/shared/ui/Button";
import ScrollRow from "@/shared/ui/ScrollableRow";
import { formatTrackLength as formatLength } from "@/shared/utils/formatTime";
import {
  BANNER_TITLE_CLASS as BANNER_TITLE,
  HERO_BUTTON_CLASS as HERO_BTN,
  HERO_GLASS_BUTTON_CLASS as HERO_GLASS,
  HERO_SUBTITLE_CLASS as HERO_SUBTITLE,
  INTERACTIVE_TEXT_CLASS as INLINE_TEXT,
  PAGE_LAYERS_CLASS as PAGE_LAYERS,
  PAGE_ROOT_CLASS as PAGE_ROOT,
  PageMessage as MessagePanel,
  overlayScrollbar as fadeScrollbar,
} from "@/shared/ui";
import { useTranslation as useTr } from "@/languages";
import type {
  Track as TrackInfo,
  TrackArtist as ArtistCredit,
} from "@/shared/types";
import SongRow from "@/features/player/ui/SongCardWithMenu";
import AlbumTile, {
  type AlbumCardProps as AlbumTileProps,
} from "@/features/collection/ui/AlbumCard";
import ReleaseTile from "@/features/collection/ui/ReleaseCard";
import { useSongMenuItems as useSongActions } from "@/features/player/hooks/useSongMenuItems";
import { preloadCoverArt as warmCover } from "@/features/covers/lib/coverArt";
import { playerEngine as engine } from "@/features/player";
import { useModalStore as useModals } from "@/features/library";
import { useExternalItems as useSavedItems } from "@/features/library/hooks";
import {
  useArtist as useArtistQuery,
  type ArtistPageData as ArtistData,
} from "../hooks/useArtist";
import AboutText from "./ArtistAboutText";
import Banner from "./ArtistBanner";
import ArtistLinkRow from "./ArtistLink";
import PageSkeleton from "./ArtistPageSkeleton";
import ProfileSheet from "./ArtistProfileModal";
import VerifiedMark from "./ArtistVerifiedBadge";
import LatestRelease from "./LatestReleaseCard";

type TrFn = ReturnType<typeof useTr>["t"];

// play counts written the way the catalog does: 3.7M, 1.6B
const PLAY_COUNT_FMT = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** how many songs the popular section shows before "show all" reveals the rest */
const INITIAL_SONGS = 5;
/** longest the banner photo may hold the page back, in milliseconds */
const ART_TIMEOUT_MS = 300;
/** how long the skeleton stays after the page is ready so it can fade away */
const SHELL_LINGER_MS = 400;
/** leading number of a listener string like "12.3M": digits, separators and one unit letter */
const LISTENER_PREFIX = /^([\d.,]+[KMBkmb]?)/;
/** easing curve for the expanding list of songs */
const OPEN_CURVE: [number, number, number, number] = [0.25, 1, 0.5, 1];

const SECTION_TITLE = "text-[22px] font-[500] text-text-primary m-0";
const GLASS_ICON_BTN = `${HERO_BTN} ${HERO_GLASS} !w-[52px] !p-0 text-text-primary`;
const PRIMARY_WIDE = `${HERO_BTN} px-[22px]`;
/** small pop-and-turn the folder icon plays whenever the library state flips */
const FOLDER_TWEEN = {
  initial: { scale: 0.5, rotate: -20 },
  animate: { scale: 1, rotate: 0 },
  exit: { scale: 0.5, rotate: 20 },
  transition: { duration: 0.12 },
  className: "flex",
};

const CONTENT_ON = "opacity-100";
const CONTENT_OFF = "opacity-0 pointer-events-none";
const SKELETON_ON = "opacity-100";
const SKELETON_OFF = "opacity-0";

const HEADING_ROW = "flex items-center gap-[8px] min-w-0";
const VERIFIED_BADGE =
  "h-[32px] w-[32px] shrink-0 translate-y-[3px] text-[#1d9bf0]";
const SONG_LINE_META = "shrink-0 whitespace-pre";
const SONG_LINE_PLAYS = "shrink-0 whitespace-nowrap";
const SONG_LINE_ARTIST_LINK = "text-text-secondary";

const TRACKS_HEADER = "flex items-center justify-between mb-[16px]";
const TRACKS_STACK = "flex flex-col -mt-[14px] -mx-[8px]";
const EXPANDED_BOX = "overflow-hidden flex flex-col";
const EMPTY_NOTE = "text-text-secondary px-[8px] py-[14px]";
const SHELF_ROW = "flex w-full gap-[16px] overflow-x-auto pb-[24px]";
const SHELF_PAD = "w-[32px]";
const CARD_WIDTH = "w-[180px] shrink-0";

const CONTENT_LAYER = `col-start-1 row-start-1 w-full h-full min-h-0 overflow-hidden transition-opacity duration-200 ease-out`;
const SKELETON_LAYER = `col-start-1 row-start-1 w-full h-full z-10 transition-opacity duration-300 ease-out overflow-hidden pointer-events-none`;
const SCROLLER =
  "relative z-10 h-full w-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain box-border pb-(--page-inset-bottom)";
const SCROLL_STYLE: React.CSSProperties = { willChange: "scroll-position" };
const BODY_PAD = "relative z-10 px-[24px] pt-[28px]";
const BODY_STACK = "flex flex-col gap-[40px]";

function yearOf(release?: { releaseDate?: string }): number {
  return Number(release?.releaseDate) || 0;
}

// first release of the newest year: only the year is known, so within one year
// the catalog's own newest-first order decides; undated releases are ignored
function latestIn<T extends { releaseDate?: string }>(
  releases: T[],
): T | undefined {
  return releases.reduce<T | undefined>((best, release) => {
    const newer = yearOf(release) > yearOf(best);
    return newer ? release : best;
  }, undefined);
}

// an album beats a single from the same year on a tie
function chooseLatest(data: ArtistData) {
  const album = latestIn(data.albums);
  const single = latestIn(data.singles);
  if (single && yearOf(single) > yearOf(album)) return single;
  return album ? { ...album, releaseType: "album" as const } : null;
}

/** "12.3M monthly audience" built from the catalog listener string, or a short follower number */
function audienceText(data: ArtistData, tr: TrFn): string | null {
  if (data.monthlyListeners) {
    const parsed = data.monthlyListeners.match(LISTENER_PREFIX);
    const count = parsed ? parsed[1] : data.monthlyListeners;
    return tr("artist.monthly_audience", { count });
  }
  if (data.followers) {
    const compact = Intl.NumberFormat("en-US", { notation: "compact" }).format(
      data.followers,
    );
    return `${compact} ${tr("artist.followers")}`;
  }
  return null;
}

/** everyone on a track except this page's artist, compared by id and by name */
function otherArtists(
  track: TrackInfo,
  pageArtist: string,
  pageArtistId: string,
): ArtistCredit[] {
  const others: ArtistCredit[] = [];
  for (const artist of track.artistList ?? []) {
    const name = artist.name.trim();
    const isSelf = artist.id === pageArtistId;
    if (name.length === 0 || isSelf) continue;
    if (name.toLowerCase() === pageArtist) continue;
    others.push(artist);
  }
  return others;
}

// second line under a song on the artist page: the featured names and the play count
// ("with rizza, 3.7M plays"); plain credits when the catalog has neither
function songSubtitle(
  track: TrackInfo,
  pageTitle: string,
  pageArtistId: string,
  tr: TrFn,
): ReactChild {
  const featured = otherArtists(
    track,
    pageTitle.trim().toLowerCase(),
    pageArtistId,
  );
  const plays =
    track.plays !== undefined
      ? tr("artist.plays", { count: PLAY_COUNT_FMT.format(track.plays) })
      : undefined;
  if (featured.length === 0 && !plays) return undefined;

  return (
    <>
      {featured.length > 0 && (
        <>
          <span className={SONG_LINE_META}>{tr("artist.featuring") + " "}</span>
          <ArtistLinkRow
            name={featured.map((artist) => artist.name).join(", ")}
            artistList={featured}
            className={SONG_LINE_ARTIST_LINK}
          />
          {plays && <span className={SONG_LINE_META}>, </span>}
        </>
      )}
      {plays && <span className={SONG_LINE_PLAYS}>{plays}</span>}
    </>
  );
}

// waits for the banner photo no longer than ART_TIMEOUT_MS; hands back a cancel function
function awaitImage(urls: string[], onSettled: () => void): () => void {
  let cancelled = false;
  let done = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const settle = () => {
    if (cancelled || done) return;
    done = true;
    if (timer !== null) clearTimeout(timer);
    onSettled();
  };
  timer = setTimeout(settle, ART_TIMEOUT_MS);
  void Promise.all(urls.map((url) => warmCover(url))).then(settle);
  return () => {
    cancelled = true;
    if (timer !== null) clearTimeout(timer);
  };
}

type AlbumTileWithArtist = AlbumTileProps & { artist: string };

function ArtistAlbumCard({ artist, ...album }: AlbumTileWithArtist) {
  const menuItems = useSongActions({
    id: album.id,
    title: album.title,
    artists: artist,
    coverUrl: album.coverUrl,
    searchType: "album",
    totalTracks: album.trackCount,
  });
  return <AlbumTile {...album} menuItems={menuItems} />;
}

function BannerHeading({
  title,
  verified,
}: {
  title: string;
  verified: boolean;
}) {
  return (
    <div className={HEADING_ROW}>
      <h1 className={BANNER_TITLE}>{title}</h1>
      {verified ? <VerifiedMark className={VERIFIED_BADGE} /> : null}
    </div>
  );
}

interface SubtitleProps {
  audience: string | null;
  description: string;
  onShowAll: () => void;
}

function BannerSub({ audience, description, onShowAll }: SubtitleProps) {
  return (
    <>
      {audience && <p className={HERO_SUBTITLE}>{audience}</p>}
      {description && (
        <AboutText description={description} onShowAll={onShowAll} />
      )}
    </>
  );
}

function FolderToggle({ saved }: { saved: boolean }) {
  return (
    <Presence mode="wait" initial={false}>
      {saved ? (
        <M.span key="saved" {...FOLDER_TWEEN}>
          <IconFolderDone size={18} />
        </M.span>
      ) : (
        <M.span key="unsaved" {...FOLDER_TWEEN}>
          <IconFolderPlus size={18} />
        </M.span>
      )}
    </Presence>
  );
}

interface ActionRowProps {
  data: ArtistData;
  inLibrary: boolean;
  onPlayAll: () => void;
  onShuffle: () => void;
  onToggleLibrary: () => void;
}

/** play, shuffle and the library toggle in the banner action row */
function BannerActions({
  data,
  inLibrary: saved,
  onPlayAll: playAll,
  onShuffle: shuffleAll,
  onToggleLibrary: flipLibrary,
}: ActionRowProps) {
  const { t: tr } = useTr();
  const noTracks = data.tracks.length === 0;
  const libraryTip = saved
    ? tr("artist.remove_from_library")
    : tr("artist.save_to_library");

  return (
    <>
      <Btn
        variant="primary"
        onClick={playAll}
        disabled={noTracks}
        className={PRIMARY_WIDE}
      >
        <PlayGlyph size={16} />
        <span>{tr("artist.play")}</span>
      </Btn>
      <Btn
        variant="secondary"
        onClick={shuffleAll}
        disabled={noTracks}
        className={GLASS_ICON_BTN}
        title={tr("common.shuffle")}
      >
        <IconShuffle size={18} />
      </Btn>
      <Btn
        variant="secondary"
        onClick={flipLibrary}
        className={GLASS_ICON_BTN}
        title={libraryTip}
      >
        <FolderToggle saved={saved} />
      </Btn>
    </>
  );
}

interface TrackRowProps {
  track: TrackInfo;
  data: ArtistData;
  artistId: string;
  t: TrFn;
}

function PopularRow({ track, data, artistId, t: tr }: TrackRowProps) {
  const duration = track.durationMs
    ? formatLength(track.durationMs)
    : undefined;
  return (
    <SongRow
      id={track.id}
      title={track.title}
      artists={track.artists}
      artistId={track.artistId}
      artistList={track.artistList}
      coverUrl={track.coverUrl || data.coverUrl}
      duration={duration}
      durationMs={track.durationMs}
      subtitle={songSubtitle(track, data.title, artistId, tr)}
      explicit={track.explicit}
      onPlay={() =>
        engine.playTrack(track, data.tracks, data.title, data.coverUrl)
      }
    />
  );
}

interface TracksSectionProps {
  data: ArtistData;
  artistId: string;
  t: TrFn;
  showAll: boolean;
  onToggleShowAll: () => void;
}

function PopularTracks({
  data,
  artistId,
  t: tr,
  showAll,
  onToggleShowAll: toggleAll,
}: TracksSectionProps) {
  const renderRow = (track: TrackInfo) => (
    <PopularRow
      key={track.id}
      track={track}
      data={data}
      artistId={artistId}
      t={tr}
    />
  );
  const hasOverflow = data.tracks.length > INITIAL_SONGS;
  return (
    <section id="artist-tracks-section">
      <div className={TRACKS_HEADER}>
        <h2 className={SECTION_TITLE}>{tr("artist.popular_songs")}</h2>
        {hasOverflow && (
          <button
            type="button"
            onClick={toggleAll}
            className={`text-body font-[500] ${INLINE_TEXT} transition-colors cursor-pointer bg-transparent border-0 p-0`}
          >
            {showAll ? tr("artist.show_less") : tr("artist.show_all")}
          </button>
        )}
      </div>
      <div className={TRACKS_STACK}>
        {data.tracks.slice(0, INITIAL_SONGS).map(renderRow)}
        <Presence initial={false}>
          {showAll && (
            <M.div
              key="expanded-tracks"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: OPEN_CURVE }}
              className={EXPANDED_BOX}
            >
              {data.tracks.slice(INITIAL_SONGS).map(renderRow)}
            </M.div>
          )}
        </Presence>
        {data.tracks.length === 0 && (
          <p className={EMPTY_NOTE}>{tr("artist.no_popular_songs")}</p>
        )}
      </div>
    </section>
  );
}

function Shelf({ title, children }: { title: string; children: ReactChild }) {
  return (
    <section>
      <h2 className={`${SECTION_TITLE} mb-[16px]`}>{title}</h2>
      <ScrollRow overlayWidth={SHELF_PAD} className={SHELF_ROW}>
        {children}
      </ScrollRow>
    </section>
  );
}

function ArtistScreen() {
  const { t: tr } = useTr();
  const [query] = useRouteParams();
  const artistIdParam = query.get("id");

  const { data: profile, loading: pending } = useArtistQuery(artistIdParam);
  const [expandTracks, setExpandTracks] = useS(false);
  const [aboutOpen, setAboutOpen] = useS(false);
  const [artReady, setArtReady] = useS(() => !pending && !!profile);
  const [shellGone, setShellGone] = useS(() => !pending && !!profile);
  const lastIdRef = useBox(artistIdParam);
  const scrollerRef = useBox<HTMLDivElement>(null);

  const artistKey = artistIdParam ? decodeURIComponent(artistIdParam) : "";
  const { data: savedArtistsList } = useSavedItems("artist");
  const inSaved = savedArtistsList.some((artist) => artist.id === artistKey);

  // the banner photo is the only image this page waits on
  const coverUrls = useMem(
    () => (profile?.coverUrl ? [profile.coverUrl] : []),
    [profile],
  );

  useEff(() => {
    if (pending || !profile) {
      setArtReady(false);
      setShellGone(false);
      return;
    }
    if (coverUrls.length === 0) {
      setArtReady(true);
      return;
    }
    return awaitImage(coverUrls, () => setArtReady(true));
  }, [pending, profile, coverUrls]);

  const newest = useMem(
    () => (profile ? chooseLatest(profile) : null),
    [profile],
  );

  const ready = !pending && !!profile && artReady;

  useEff(() => {
    if (!ready || shellGone) return;
    const timer = setTimeout(() => setShellGone(true), SHELL_LINGER_MS);
    return () => clearTimeout(timer);
  }, [ready, shellGone]);

  useEff(() => {
    if (lastIdRef.current === artistIdParam) return;
    lastIdRef.current = artistIdParam;
    setExpandTracks(false);
    setAboutOpen(false);
    setArtReady(false);
    setShellGone(false);
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [artistIdParam]);

  const playAll = () => {
    if (!profile || profile.tracks.length === 0) return;
    const [first] = profile.tracks;
    engine.clearQueue();
    engine.playTrack(first, profile.tracks, profile.title, profile.coverUrl);
  };

  const shuffleAll = useCb(() => {
    if (!profile || profile.tracks.length === 0) return;
    engine.clearQueue();
    void engine.playShuffled(profile.tracks, profile.title, profile.coverUrl);
  }, [profile]);

  const flipLibrary = () => {
    if (!profile || !artistIdParam) return;
    const library = useModals.getState();
    const entry = {
      id: decodeURIComponent(artistIdParam),
      title: profile.title,
      coverUrl: profile.coverUrl,
      type: "artist" as const,
    };
    if (inSaved) library.openRemoveFromLibrary(entry);
    else library.openAddToLibrary(entry);
  };

  if (!pending && !profile) {
    return <MessagePanel>{tr("artist.artist_not_found")}</MessagePanel>;
  }

  const audienceLine = profile ? audienceText(profile, tr) : null;
  const showSubtitle = Boolean(audienceLine || profile?.description);
  const contentClass = ready ? CONTENT_ON : CONTENT_OFF;
  const skeletonClass = ready ? SKELETON_OFF : SKELETON_ON;

  return (
    <div className={PAGE_ROOT}>
      <div className={PAGE_LAYERS}>
        {profile && (
          <div className={`${CONTENT_LAYER} ${contentClass}`}>
            <div
              ref={scrollerRef}
              data-no-window-drag
              {...fadeScrollbar(profile.tracks.length)}
              className={SCROLLER}
              style={SCROLL_STYLE}
            >
              <div>
                <Banner
                  scrollRef={scrollerRef}
                  imageUrl={profile.coverUrl}
                  alt={profile.title}
                  title={
                    <BannerHeading
                      title={profile.title}
                      verified={profile.verified}
                    />
                  }
                  subtitle={
                    showSubtitle ? (
                      <BannerSub
                        audience={audienceLine}
                        description={profile.description}
                        onShowAll={() => setAboutOpen(true)}
                      />
                    ) : undefined
                  }
                  actions={
                    <BannerActions
                      data={profile}
                      inLibrary={inSaved}
                      onPlayAll={playAll}
                      onShuffle={shuffleAll}
                      onToggleLibrary={flipLibrary}
                    />
                  }
                  aside={
                    newest ? (
                      <LatestRelease
                        id={newest.id}
                        title={newest.title}
                        artist={profile.title}
                        coverUrl={newest.coverUrl}
                        releaseType={newest.releaseType}
                        year={newest.releaseDate}
                        trackCount={newest.totalTracks}
                        explicit={newest.explicit}
                      />
                    ) : undefined
                  }
                />
              </div>

              <div className={BODY_PAD}>
                <div className={BODY_STACK}>
                  <PopularTracks
                    data={profile}
                    artistId={artistKey}
                    t={tr}
                    showAll={expandTracks}
                    onToggleShowAll={() =>
                      setExpandTracks((previous) => !previous)
                    }
                  />

                  {profile.albums.length > 0 && (
                    <Shelf title={tr("artist.albums")}>
                      {profile.albums.map((album) => (
                        <ArtistAlbumCard
                          key={album.id}
                          artist={profile.title}
                          id={album.id}
                          title={album.title}
                          coverUrl={album.coverUrl}
                          year={album.releaseDate}
                          explicit={album.explicit}
                          trackCount={album.totalTracks}
                          className={CARD_WIDTH}
                        />
                      ))}
                    </Shelf>
                  )}

                  {profile.singles.length > 0 && (
                    <Shelf title={tr("artist.singles")}>
                      {profile.singles.map((single) => (
                        <ReleaseTile
                          key={single.id}
                          id={single.id}
                          title={single.title}
                          coverUrl={single.coverUrl}
                          releaseType={single.releaseType}
                          year={single.releaseDate}
                          explicit={single.explicit}
                          className={CARD_WIDTH}
                        />
                      ))}
                    </Shelf>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {!shellGone && (
          <div
            className={`${SKELETON_LAYER} ${skeletonClass}`}
            onTransitionEnd={(ev) => {
              if (ev.target === ev.currentTarget) setShellGone(true);
            }}
          >
            <PageSkeleton />
          </div>
        )}
      </div>

      {profile && (
        <ProfileSheet
          open={aboutOpen}
          onClose={() => setAboutOpen(false)}
          name={profile.title}
          verified={profile.verified}
          fallbackImageUrl={profile.coverUrl}
          bio={profile.description}
        />
      )}
    </div>
  );
}

function ArtistPageRoute() {
  return (
    <Boundary fallback={<PageSkeleton />}>
      <ArtistScreen />
    </Boundary>
  );
}

export default ArtistPageRoute;
