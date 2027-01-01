import * as reactApi from "react";
import * as mingcute from "@mingcute/react";
import { formatArtists as formatTrackArtists } from "@/shared/api/track";
import * as sharedUi from "@/shared/ui";
import TextField from "@/shared/ui/TextInput";
import DialogShell from "@/shared/ui/Dialog";
import Artwork from "@/features/covers/ui/CoverImage";
import { useTranslation as useTranslator } from "@/languages";
import * as libraryHooks from "../../hooks";
import * as modalStoreModule from "../../store/modalStore";
import { scrollFadeMask as computeScrollFadeMask } from "@/shared/utils/scrollFadeMask";
import * as libraryRowClasses from "../libraryRowClasses";

const {
  useState: useLocalState,
  useMemo: useComputed,
  useRef: useElementRef,
  useCallback: useStableCallback,
  useEffect: useLifecycle,
} = reactApi;
const {
  PlaylistFill: PlaylistGlyph,
  Search2Line: SearchGlyph,
  CloseCircleFill: ClearGlyph,
  AddLine: AddGlyph,
} = mingcute;
const {
  useToast: useToaster,
  CARD_SUBTITLE_CLASS: SUBTITLE_CLASS,
  DialogActions: ActionsBar,
  DialogButton: ActionButton,
  QUIET_INTERACTIVE_TEXT_CLASS: QUIET_TEXT,
} = sharedUi;
const {
  useAddPlaylistTrackList: useAlbumTrackAdder,
  useAddPlaylistTracks: useTrackAdder,
  usePlaylistsList: usePlaylistFeed,
} = libraryHooks;
const { useModalStore: useOverlayState } = modalStoreModule;
const { LIBRARY_DIALOG_ROW_TITLE_CLASS: DIALOG_ROW_TITLE } = libraryRowClasses;

type Translator =
  ReturnType<typeof useTranslator> extends { t: infer F } ? F : never;
type ModalSnapshot = ReturnType<typeof modalStoreModule.useModalStore.getState>;
type TrackSubject = ModalSnapshot extends { addToPlaylistTrack: infer T }
  ? T
  : never;
type AlbumSubject = ModalSnapshot extends { addToPlaylistAlbum: infer T }
  ? T
  : never;

type PlaylistRow = {
  trackCount: number;
  id: string;
  title: string;
  coverUrl?: string | null;
  description?: string | null;
};

type SubjectCard = {
  title: string;
  subtitle: string;
  coverUrl: string | null | undefined;
};

const INITIAL_MASK = "linear-gradient(to bottom, black 0%, black 100%)";
const ITEM_JOINER = " · ";
const ALBUM_FAIL_LOG = "[AddToPlaylistModal] add album to playlist failed:";
const TRACK_FAIL_LOG = "[AddToPlaylistModal] add track to playlist failed:";
const COVER_FIT = "object-cover";
const BUTTON_TYPE = "button";
const TOAST_OK = "checkmark";
const TOAST_ERROR = "error";
const INPUT_SIZE = "sm";
const TERTIARY_TONE = "text-text-tertiary";

const KEYS = {
  addToPlaylist: "common.add_to_playlist",
  addedToPlaylist: "common.added_to_playlist",
  albumAlready: "common.album_already_in_playlist",
  failedAdd: "common.failed_add_playlist",
  noPlaylists: "common.no_playlists_yet",
  trackAlready: "common.track_already_in_playlist",
  tracks: "common.tracks",
  tryAnother: "common.try_another_search_clear",
  searchPlaylists: "library.search_playlists",
  createPlaylist: "library.create_playlist",
} as const;

const CLASSES = {
  choice:
    "flex items-center gap-[12px] p-[8px] rounded-control transition-colors hover:bg-bg-elevated active:bg-border-alpha-14 text-left group w-full border-none bg-transparent cursor-pointer disabled:opacity-50",
  previewRow:
    "mt-[10px] flex items-center gap-[10px] rounded-control bg-bg-elevated/60 px-[10px] py-[8px]",
  previewCover:
    "relative h-[40px] w-[40px] shrink-0 overflow-hidden rounded-control bg-bg-elevated flex items-center justify-center",
  letter: "text-title font-[600] text-text-tertiary",
  previewText: "flex min-w-0 flex-1 flex-col gap-[1px]",
  previewTitle: "truncate text-body font-[500] text-text-primary",
  rowCover:
    "relative h-[44px] w-[44px] rounded-lg bg-bg-elevated overflow-hidden shrink-0 flex items-center justify-center",
  rowText: "flex flex-col gap-[1px] min-w-0 flex-1",
  rowCount: "text-caption text-text-tertiary tabular-nums",
  spinner:
    "h-[14px] w-[14px] animate-spin rounded-full border-[2px] border-text-tertiary border-t-text-primary shrink-0",
  addBadge:
    "flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full text-text-tertiary transition-colors group-hover:bg-border-alpha-14 group-hover:text-text-primary",
  emptyBox:
    "mx-[8px] flex flex-col items-center gap-[8px] rounded-control bg-bg-elevated/60 px-[12px] py-[24px] text-center",
  emptyIcon:
    "flex h-[36px] w-[36px] items-center justify-center rounded-full bg-bg-elevated text-text-tertiary",
  emptyText: "m-0 text-body text-text-secondary",
  searchInput:
    "!h-[36px] w-full rounded-control !border-transparent bg-bg-elevated text-body",
  body: "flex flex-col gap-[12px] px-[12px] pb-[12px]",
  headBlock: "px-[8px] pt-[4px]",
  title: "m-0 text-heading font-[600] tracking-[-0.01em] text-text-primary",
  searchWrap: "px-[8px]",
  list: "flex flex-col gap-[2px] max-h-[300px] overflow-y-auto",
  footer: "px-[8px] pb-[8px]",
  createLabel: "inline-flex items-center gap-[6px]",
  clearButton: `border-none bg-transparent p-0 cursor-pointer flex items-center justify-center`,
} as const;

const coverSizes = { preview: "40px", row: "44px" } as const;

const buildSubject = (
  subjectTrack: TrackSubject | null | undefined,
  subjectAlbum: AlbumSubject | null | undefined,
  tr: Translator,
): SubjectCard | null => {
  if (subjectTrack) {
    return {
      title: subjectTrack.title,
      subtitle: formatTrackArtists(subjectTrack.artists as never),
      coverUrl: subjectTrack.coverUrl,
    };
  }
  if (!subjectAlbum) return null;
  const subtitle = [
    formatTrackArtists(subjectAlbum.artists as never),
    tr(KEYS.tracks, { count: subjectAlbum.trackIds.length }),
  ]
    .filter(Boolean)
    .join(ITEM_JOINER);
  return {
    title: subjectAlbum.title,
    subtitle,
    coverUrl: subjectAlbum.coverUrl,
  };
};

const matchesQuery = (row: PlaylistRow, needle: string): boolean => {
  if (row.title.toLowerCase().includes(needle)) return true;
  return row.description
    ? row.description.toLowerCase().includes(needle)
    : false;
};

const filterPlaylists = (
  raw: readonly PlaylistRow[],
  query: string,
): readonly PlaylistRow[] => {
  if (!query.trim()) return raw;
  const needle = query.toLowerCase().trim();
  return raw.filter((row) => matchesQuery(row, needle));
};

const SubjectPreview = ({ subject }: { subject: SubjectCard }) => (
  <div className={CLASSES.previewRow}>
    <div className={CLASSES.previewCover}>
      {subject.coverUrl ? (
        <Artwork
          src={subject.coverUrl}
          alt={subject.title}
          fill
          sizes={coverSizes.preview}
          className={COVER_FIT}
        />
      ) : (
        <span className={CLASSES.letter}>
          {subject.title.slice(0, 1).toUpperCase()}
        </span>
      )}
    </div>
    <div className={CLASSES.previewText}>
      <span className={CLASSES.previewTitle}>{subject.title}</span>
      <span className={SUBTITLE_CLASS}>{subject.subtitle}</span>
    </div>
  </div>
);

type ChoiceProps = {
  row: PlaylistRow;
  busy: boolean;
  disabled: boolean;
  onPick: (playlistId: string) => void;
};

const PlaylistChoice = ({ row, busy, disabled, onPick }: ChoiceProps) => {
  const { t: tr } = useTranslator();
  return (
    <button
      type={BUTTON_TYPE}
      disabled={disabled}
      onClick={() => onPick(row.id)}
      className={CLASSES.choice}
    >
      <div className={CLASSES.rowCover}>
        {row.coverUrl ? (
          <Artwork
            src={row.coverUrl}
            alt={row.title}
            fill
            sizes={coverSizes.row}
            className={COVER_FIT}
          />
        ) : (
          <PlaylistGlyph size={20} className={TERTIARY_TONE} />
        )}
      </div>

      <div className={CLASSES.rowText}>
        <span className={DIALOG_ROW_TITLE}>{row.title}</span>
        <span className={CLASSES.rowCount}>
          {tr(KEYS.tracks, { count: row.trackCount })}
        </span>
      </div>

      {busy ? (
        <span className={CLASSES.spinner} />
      ) : (
        <span className={CLASSES.addBadge}>
          <AddGlyph size={18} />
        </span>
      )}
    </button>
  );
};

const EmptyPlaylistChoices = ({ text }: { text: string }) => (
  <div className={CLASSES.emptyBox}>
    <span className={CLASSES.emptyIcon}>
      <PlaylistGlyph size={18} />
    </span>
    <p className={CLASSES.emptyText}>{text}</p>
  </div>
);

const AddToPlaylistModal = () => {
  const { toast } = useToaster();
  const { t: tr } = useTranslator();

  const open = useOverlayState((state) => state.addToPlaylistOpen);
  const activeTrack = useOverlayState((state) => state.addToPlaylistTrack);
  const activeAlbum = useOverlayState((state) => state.addToPlaylistAlbum);
  const close = useOverlayState((state) => state.closeAddToPlaylist);
  const openCreatePlaylist = useOverlayState(
    (state) => state.openCreatePlaylist,
  );

  const [busyTarget, setBusyTarget] = useLocalState<string | null>(null);
  const [queryText, setQueryText] = useLocalState("");
  const [fadeMask, setFadeMask] = useLocalState(INITIAL_MASK);

  const listRef = useElementRef<HTMLDivElement>(null);
  const { data: playlistFeed } = usePlaylistFeed();
  const addTrack = useTrackAdder();
  const addTrackList = useAlbumTrackAdder();

  const subject = buildSubject(activeTrack, activeAlbum, tr);

  const allPlaylists: readonly PlaylistRow[] = useComputed(
    () => activeTrack?.playlists ?? playlistFeed?.playlists ?? [],
    [activeTrack?.playlists, playlistFeed?.playlists],
  );

  const visiblePlaylists = useComputed(
    () => filterPlaylists(allPlaylists, queryText),
    [allPlaylists, queryText],
  );

  const hasManyPlaylists = allPlaylists.length >= 5;

  // refresh the top and bottom fade mask as the list scrolls
  const refreshFadeMask = useStableCallback(() => {
    const viewport = listRef.current;
    if (!viewport) return;
    setFadeMask(computeScrollFadeMask(viewport, 4, 6));
  }, []);

  useLifecycle(() => {
    if (open) return;
    setQueryText("");
  }, [open]);

  useLifecycle(() => {
    if (hasManyPlaylists) refreshFadeMask();
  }, [
    open,
    allPlaylists.length,
    visiblePlaylists.length,
    refreshFadeMask,
    hasManyPlaylists,
  ]);

  const addAlbumToPlaylist = async (targetId: string) => {
    if (!activeAlbum) return;
    const chosenPlaylist = visiblePlaylists.find((p) => p.id === targetId);
    setBusyTarget(targetId);
    try {
      const outcome = await addTrackList.mutateAsync({
        playlistId: targetId,
        trackIds: activeAlbum.trackIds,
      });
      if (outcome.added > 0) {
        toast(tr(KEYS.addedToPlaylist), TOAST_OK, {
          description: [
            tr(KEYS.tracks, { count: outcome.added }),
            chosenPlaylist?.title,
          ]
            .filter(Boolean)
            .join(ITEM_JOINER),
        });
        close();
      } else if (outcome.duplicates > 0) {
        toast(tr(KEYS.albumAlready), TOAST_ERROR, {
          description: chosenPlaylist?.title || undefined,
        });
      } else {
        toast(tr(KEYS.failedAdd), TOAST_ERROR);
      }
    } catch (err) {
      console.error(ALBUM_FAIL_LOG, err);
      toast(tr(KEYS.failedAdd), TOAST_ERROR);
    } finally {
      setBusyTarget(null);
    }
  };

  const addSingleTrack = async (targetId: string) => {
    if (!activeTrack) return;
    const chosenPlaylist = visiblePlaylists.find((p) => p.id === targetId);
    setBusyTarget(targetId);
    try {
      const outcome = await addTrack.mutateAsync({
        playlistId: targetId,
        trackId: activeTrack.id,
        track: {
          id: activeTrack.id,
          title: activeTrack.title,
          artists: activeTrack.artists,
          coverUrl: activeTrack.coverUrl,
          durationMs: activeTrack.durationMs ?? 0,
          playCount: 0,
        },
      });
      if (outcome.duplicates > 0) {
        toast(tr(KEYS.trackAlready), TOAST_ERROR, {
          description: activeTrack.title || undefined,
        });
      } else if (outcome.added === 0) {
        // rejected: the client catalog does not know the activeTrack and neither does the server
        toast(tr(KEYS.failedAdd), TOAST_ERROR);
      } else {
        toast(tr(KEYS.addedToPlaylist), TOAST_OK, {
          description: chosenPlaylist?.title || undefined,
        });
        close();
      }
    } catch (err) {
      console.error(TRACK_FAIL_LOG, err);
      toast(tr(KEYS.failedAdd), TOAST_ERROR);
    } finally {
      setBusyTarget(null);
    }
  };

  const addToPlaylist = async (targetId: string) => {
    if (activeAlbum) {
      await addAlbumToPlaylist(targetId);
      return;
    }
    await addSingleTrack(targetId);
  };

  const startNewPlaylist = () => {
    const queuedTrack = activeTrack;
    const queuedAlbum = activeAlbum;
    close();
    openCreatePlaylist(undefined, queuedTrack, queuedAlbum);
  };

  const emptyText = queryText ? tr(KEYS.tryAnother) : tr(KEYS.noPlaylists);

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => (next ? undefined : close())}
      maxWidth={400}
      animateHeight
    >
      {/* the outer gutters are set here (12px); rows only bleed 8px on hover,
          so cover art lines up with the header text inset of 20px */}
      <div className={CLASSES.body}>
        <div className={CLASSES.headBlock}>
          <h2 className={CLASSES.title}>{tr(KEYS.addToPlaylist)}</h2>
          {subject && <SubjectPreview subject={subject} />}
        </div>

        {hasManyPlaylists && (
          <div className={CLASSES.searchWrap}>
            <TextField
              size={INPUT_SIZE}
              value={queryText}
              onChange={(ev) => setQueryText(ev.target.value)}
              placeholder={tr(KEYS.searchPlaylists)}
              icon={<SearchGlyph size={16} />}
              rightSlot={
                queryText ? (
                  <button
                    type={BUTTON_TYPE}
                    onClick={() => setQueryText("")}
                    className={`${CLASSES.clearButton} ${QUIET_TEXT}`}
                  >
                    <ClearGlyph size={15} />
                  </button>
                ) : null
              }
              className={CLASSES.searchInput}
            />
          </div>
        )}

        <div
          ref={listRef}
          onScroll={hasManyPlaylists ? refreshFadeMask : undefined}
          style={
            hasManyPlaylists
              ? {
                  WebkitMaskImage: fadeMask,
                  maskImage: fadeMask,
                }
              : undefined
          }
          className={CLASSES.list}
        >
          {visiblePlaylists.length > 0 ? (
            visiblePlaylists.map((row) => (
              <PlaylistChoice
                key={row.id}
                row={row}
                busy={busyTarget === row.id}
                disabled={busyTarget !== null}
                onPick={(id) => void addToPlaylist(id)}
              />
            ))
          ) : (
            <EmptyPlaylistChoices text={emptyText} />
          )}
        </div>

        <div className={CLASSES.footer}>
          <ActionsBar>
            <ActionButton type={BUTTON_TYPE} onClick={startNewPlaylist}>
              <span className={CLASSES.createLabel}>
                <AddGlyph size={16} />
                {tr(KEYS.createPlaylist)}
              </span>
            </ActionButton>
          </ActionsBar>
        </div>
      </div>
    </DialogShell>
  );
};

export default AddToPlaylistModal;
