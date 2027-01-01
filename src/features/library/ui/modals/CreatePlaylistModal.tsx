import {
  useCallback as useCb,
  useEffect as useEff,
  useId as useUid,
  useRef as useBox,
  useState as useS,
} from "react";
import type { CSSProperties as StyleObject } from "react";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import NameField from "@/shared/ui/TextInput";
import Tip from "@/shared/ui/Tooltip";
import {
  CheckLine as OkIcon,
  InformationLine as InfoIcon,
  LinkLine as LinkIcon,
} from "@mingcute/react";
import {
  useAddPlaylistTrackList as useAddTrackList,
  useAddPlaylistTracks as useAddTrack,
  useCreatePlaylist as useNewPlaylist,
} from "../../hooks";
import { notifyLibraryChanged as broadcastLibrary } from "../../hooks/usePlaylists";
import Sheet from "@/shared/ui/Dialog";
import {
  useToast as useNotifier,
  DIALOG_BODY_16_CLASS as BODY_PAD,
  DIALOG_INPUT_CLASS as FIELD_INPUT,
  DialogActions as Actions,
  DialogButton as ActionBtn,
  DialogHeader as Header,
  INTERACTIVE_TEXT_CLASS as INLINE_TEXT,
  QUIET_INTERACTIVE_TEXT_CLASS as QUIET_TEXT,
  SlidingPill as Pill,
} from "@/shared/ui";
import { useTranslation as useTr } from "@/languages";
import { useModalStore as useModals } from "../../store/modalStore";
import { useImportStore as useImporter } from "../../store/importStore";
import {
  createLocalPlaylist as makeLocalPlaylist,
  resolveApiErrorMessage as apiErrorText,
} from "@/shared/api";
import {
  CorruptedAirFileError as BadAirFileError,
  pickAndParseAirPlaylist as chooseAirFile,
  UnsupportedAirVersionError as OldAirVersionError,
} from "../../services/export/playlistExport";
import { isYoutubeHost as isYT } from "@/shared/youtube";
import { useElementSize as useBoxSize } from "@/shared/hooks/useElementSize";

type ModalTab = "create" | "import";
type TrFn = ReturnType<typeof useTr> extends { t: infer F } ? F : never;
type SlotTween = ReturnType<typeof useSlotTween>;
type NewPlaylistFn =
  ReturnType<typeof useNewPlaylist> extends {
    mutateAsync: infer F;
  }
    ? F
    : never;
type FreshPlaylist = Awaited<ReturnType<NewPlaylistFn>>;

const NAME_LIMIT = 20;
const TWEEN_MS = 260;
const TWEEN_CSS = `height ${TWEEN_MS}ms cubic-bezier(0.32, 0.72, 0, 1)`;
const EASE_CURVE = [0.32, 0.72, 0, 1] as const;
const ENTER_TWEEN = { duration: 0.2, ease: EASE_CURVE };
const EXIT_TWEEN = { duration: 0.12, ease: "easeOut" } as const;

const TABS: readonly { id: ModalTab; labelKey: string }[] = [
  { id: "create", labelKey: "common.from_scratch" },
  { id: "import", labelKey: "common.import" },
];

const APPLE_HOSTS = [
  "music.apple.com",
  "geo.music.apple.com",
  "itunes.apple.com",
];

interface HostRule {
  label: string;
  matches: (host: string) => boolean;
}

const HOST_RULES: readonly HostRule[] = [
  { label: "YouTube", matches: (host) => isYT(host) },
  {
    label: "SoundCloud",
    matches: (host) =>
      host === "soundcloud.com" || host.endsWith(".soundcloud.com"),
  },
  { label: "Spotify", matches: (host) => host === "open.spotify.com" },
  {
    label: "Deezer",
    matches: (host) => host === "deezer.com" || host.endsWith(".deezer.com"),
  },
  {
    label: "Apple Music",
    matches: (host) =>
      APPLE_HOSTS.includes(host) || host.endsWith(".music.apple.com"),
  },
];

const RELATIVE = "relative";
const RELATIVE_ROW = "relative flex";
const FULL_WIDTH = "w-full";
const FORM_STACK = "flex flex-col gap-[10px]";
const ACTIONS_GAP = "mt-[6px]";
const ERROR_LINE = "text-caption text-accent-primary";
const SWITCH_BOX = "flex p-[4px] rounded-item bg-fill";
const PILL_FILL = "rounded-[9px] bg-fill-hover";
const CHECK_WRAP = "inline-flex cursor-help";
const CHECK_ICON = "text-accent-primary";
const HINT_WRAP =
  "inline-flex text-text-tertiary hover:text-text-secondary transition-colors cursor-help";
const COUNTER = "text-[11px] text-text-tertiary tabular-nums";
const BIO_AREA =
  "block w-full resize-none rounded-item border-0 bg-fill px-[14px] py-[12px] text-label font-[400] text-text-primary placeholder:text-text-tertiary outline-none transition-colors duration-150 focus:bg-fill-hover disabled:opacity-50";

function useSlotTween() {
  const { attach, size } = useBoxSize<HTMLDivElement>();
  const [tweening, setTweening] = useS(false);
  const timerRef = useBox<number | undefined>(undefined);

  useEff(() => () => window.clearTimeout(timerRef.current), []);

  const start = useCb(() => {
    setTweening(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(
      () => setTweening(false),
      TWEEN_MS + 60,
    );
  }, []);

  const style: StyleObject | undefined =
    tweening && size
      ? {
          height: size.height,
          overflow: "clip",
          transition: TWEEN_CSS,
        }
      : undefined;

  return { attach, style, start };
}

function ensureScheme(value: string): string {
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }
  return `https://${value}`;
}

function hostName(raw: string): string | null {
  try {
    return new URL(ensureScheme(raw.trim())).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return null;
  }
}

// matches the backend import detection; only supplies the display label
function sourceLabelFor(raw: string): string | null {
  const host = hostName(raw);
  if (host === null) return null;
  for (const rule of HOST_RULES) {
    if (rule.matches(host)) return rule.label;
  }
  return null;
}

function canParseUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function importErrorText(err: unknown, tr: TrFn): string {
  if (err instanceof BadAirFileError) return tr("export.import_corrupted");
  if (err instanceof OldAirVersionError) {
    return tr("export.import_unsupported");
  }
  return tr("export.import_txt_failed");
}

function SourceHint({ source, hint }: { source: string | null; hint: string }) {
  if (source) {
    return (
      <Tip content={source} side="top">
        <span className={CHECK_WRAP}>
          <OkIcon size={16} className={CHECK_ICON} />
        </span>
      </Tip>
    );
  }
  return (
    <Tip side="top" multiline content={hint}>
      <span className={HINT_WRAP}>
        <InfoIcon size={16} />
      </span>
    </Tip>
  );
}

function ModeSwitch({
  activeTab: current,
  pillId,
  onSwitch,
  t: tr,
}: {
  activeTab: ModalTab;
  pillId: string;
  onSwitch: (next: ModalTab) => void;
  t: TrFn;
}) {
  return (
    <div className={SWITCH_BOX}>
      {TABS.map((entry) => {
        const active = current === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSwitch(entry.id)}
            className={`relative flex-1 h-[34px] rounded-[9px] bg-transparent text-body font-[500] transition-colors cursor-pointer border-none ${active ? "text-text-primary" : INLINE_TEXT}`}
          >
            {active && <Pill layoutId={pillId} className={PILL_FILL} />}
            <span className={RELATIVE}>{tr(entry.labelKey)}</span>
          </button>
        );
      })}
    </div>
  );
}

interface NewPlaylistFormProps {
  nameRef: React.RefObject<HTMLInputElement | null>;
  name: string;
  nameError: string;
  bio: string;
  bioOpen: boolean;
  bioSlot: SlotTween;
  busy: boolean;
  tr: TrFn;
  onNameChange: (value: string) => void;
  onBioChange: (value: string) => void;
  onOpenBio: () => void;
  onCommit: () => void;
  onDismiss: () => void;
}

function NewPlaylistForm({
  nameRef,
  name,
  nameError,
  bio,
  bioOpen,
  bioSlot,
  busy,
  tr,
  onNameChange,
  onBioChange,
  onOpenBio,
  onCommit,
  onDismiss,
}: NewPlaylistFormProps) {
  return (
    <M.form
      key="create"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: ENTER_TWEEN }}
      exit={{ opacity: 0, y: -4, transition: EXIT_TWEEN }}
      onSubmit={(ev) => {
        ev.preventDefault();
        onCommit();
      }}
      className={FORM_STACK}
    >
      <NameField
        className={FIELD_INPUT}
        ref={nameRef}
        placeholder={tr("common.playlist_name")}
        value={name}
        maxLength={NAME_LIMIT}
        hasError={Boolean(nameError)}
        onChange={(ev) => onNameChange(ev.target.value)}
        disabled={busy}
        rightSlot={
          <span className={COUNTER}>
            {name.length}/{NAME_LIMIT}
          </span>
        }
      />
      <div style={bioSlot.style}>
        <div ref={bioSlot.attach} className={RELATIVE_ROW}>
          <Presence mode="popLayout" initial={false}>
            {bioOpen ? (
              <M.div
                key="field"
                className={FULL_WIDTH}
                initial={{ opacity: 0, y: -4 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: ENTER_TWEEN,
                }}
                exit={{ opacity: 0, transition: EXIT_TWEEN }}
              >
                <textarea
                  autoFocus
                  placeholder={tr("common.description_placeholder")}
                  value={bio}
                  maxLength={300}
                  rows={2}
                  disabled={busy}
                  onChange={(ev) => onBioChange(ev.target.value)}
                  className={BIO_AREA}
                />
              </M.div>
            ) : (
              <M.button
                key="link"
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: ENTER_TWEEN }}
                exit={{ opacity: 0, transition: EXIT_TWEEN }}
                onClick={onOpenBio}
                className={`bg-transparent border-none p-0 text-caption ${QUIET_TEXT} transition-colors cursor-pointer`}
              >
                + {tr("common.description_placeholder")}
              </M.button>
            )}
          </Presence>
        </div>
      </div>
      {nameError && <span className={ERROR_LINE}>{nameError}</span>}
      <Actions className={ACTIONS_GAP}>
        <ActionBtn type="button" onClick={onDismiss}>
          {tr("common.cancel")}
        </ActionBtn>
        <ActionBtn type="submit" variant="primary" loading={busy}>
          {busy ? tr("common.adding") : tr("common.create")}
        </ActionBtn>
      </Actions>
    </M.form>
  );
}

interface LinkImportFormProps {
  linkRef: React.RefObject<HTMLInputElement | null>;
  url: string;
  linkError: string;
  source: string | null;
  busy: boolean;
  tr: TrFn;
  onUrlChange: (value: string) => void;
  onCommit: () => void;
  onDismiss: () => void;
  onImportFile: () => void;
}

function LinkImportForm({
  linkRef,
  url,
  linkError,
  source,
  busy,
  tr,
  onUrlChange,
  onCommit,
  onDismiss,
  onImportFile,
}: LinkImportFormProps) {
  return (
    <M.form
      key="import"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: ENTER_TWEEN }}
      exit={{ opacity: 0, y: -4, transition: EXIT_TWEEN }}
      onSubmit={(ev) => {
        ev.preventDefault();
        onCommit();
      }}
      className={FORM_STACK}
    >
      <NameField
        className={FIELD_INPUT}
        ref={linkRef}
        icon={<LinkIcon size={16} />}
        placeholder={tr("common.paste_link_placeholder")}
        value={url}
        hasError={Boolean(linkError)}
        onChange={(ev) => onUrlChange(ev.target.value)}
        disabled={busy}
        rightSlot={
          <SourceHint source={source} hint={tr("common.import_sources_hint")} />
        }
      />
      {linkError && <span className={ERROR_LINE}>{linkError}</span>}
      <Actions className={ACTIONS_GAP}>
        <ActionBtn type="button" onClick={onDismiss}>
          {tr("common.cancel")}
        </ActionBtn>
        <ActionBtn type="button" onClick={onImportFile} disabled={busy}>
          {tr("export.import_txt")}
        </ActionBtn>
        <ActionBtn type="submit" variant="primary" loading={busy}>
          {busy ? tr("common.importing") : tr("common.import")}
        </ActionBtn>
      </Actions>
    </M.form>
  );
}

export default function NewPlaylistDialog() {
  const { t: tr } = useTr();
  const { toast: notify } = useNotifier();

  const isOpen = useModals((s) => s.createPlaylistOpen);
  const startUrl = useModals((s) => s.createPlaylistInitialUrl);
  const queuedTrack = useModals((s) => s.createPlaylistPendingTrack);
  const queuedAlbum = useModals((s) => s.createPlaylistPendingAlbum);
  const closeDialog = useModals((s) => s.closeCreatePlaylist);

  const [mode, setMode] = useS<ModalTab>("create");
  const [name, setName] = useS("");
  const [bio, setBio] = useS("");
  const [bioOpen, setBioOpen] = useS(false);
  const [url, setUrl] = useS("");

  const [busyImport, setBusyImport] = useS(false);
  const [nameError, setNameError] = useS("");
  const [linkError, setLinkError] = useS("");

  const nameRef = useBox<HTMLInputElement>(null);
  const urlRef = useBox<HTMLInputElement>(null);
  const newPlaylist = useNewPlaylist();
  const attachTrack = useAddTrack();
  const attachList = useAddTrackList();

  const pillUid = useUid();
  const outerSlot = useSlotTween();
  const bioSlot = useSlotTween();

  const source = sourceLabelFor(url);
  const creating = mode === "create";

  const [openSnapshot, setOpenSnapshot] = useS<{
    wasOpen: boolean;
    urlAtOpen: typeof startUrl;
  }>({ wasOpen: false, urlAtOpen: startUrl });
  if (openSnapshot.wasOpen !== isOpen || openSnapshot.urlAtOpen !== startUrl) {
    setOpenSnapshot({ wasOpen: isOpen, urlAtOpen: startUrl });
    if (isOpen) {
      setMode(startUrl ? "import" : "create");
      setName(queuedAlbum?.title.slice(0, NAME_LIMIT) ?? "");
      setBio("");
      setBioOpen(false);
      setUrl(startUrl || "");
      setNameError("");
      setLinkError("");
    }
  }

  useEff(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() =>
      (startUrl ? urlRef : nameRef).current?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [isOpen, startUrl]);

  function pickTab(next: ModalTab) {
    if (next === mode) return;
    outerSlot.start();
    setMode(next);
  }

  function openBio() {
    bioSlot.start();
    setBioOpen(true);
  }

  async function attachPendingTrack(
    playlist: FreshPlaylist,
    fallbackName: string,
  ) {
    if (!queuedTrack) return;
    try {
      const { added } = await attachTrack.mutateAsync({
        playlistId: playlist.id,
        trackId: queuedTrack.id,
        track: {
          id: queuedTrack.id,
          title: queuedTrack.title,
          artists: queuedTrack.artists,
          coverUrl: queuedTrack.coverUrl,
          durationMs: queuedTrack.durationMs ?? 0,
          playCount: 0,
        },
      });
      if (added === 0) throw new Error("track was rejected");
      notify(tr("common.added_to_playlist"), "checkmark", {
        description: playlist.title || fallbackName,
      });
    } catch (err) {
      console.error(
        "[CreatePlaylistModal] add track to new playlist failed:",
        err,
      );
      notify(tr("common.failed_add_playlist"), "error");
    }
  }

  async function attachPendingAlbum(
    playlist: FreshPlaylist,
    fallbackName: string,
  ) {
    if (!queuedAlbum) return;
    try {
      const { added } = await attachList.mutateAsync({
        playlistId: playlist.id,
        trackIds: queuedAlbum.trackIds,
      });
      if (added === 0) throw new Error("album was rejected");
      notify(tr("common.added_to_playlist"), "checkmark", {
        description: [
          tr("common.tracks", { count: added }),
          playlist.title || fallbackName,
        ].join(" · "),
      });
    } catch (err) {
      console.error(
        "[CreatePlaylistModal] add album to new playlist failed:",
        err,
      );
      notify(tr("common.failed_add_playlist"), "error");
    }
  }

  async function submitCreate() {
    if (newPlaylist.isPending) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(tr("common.name_required"));
      return;
    }
    setNameError("");
    try {
      const playlist = await newPlaylist.mutateAsync({
        title: trimmed.slice(0, NAME_LIMIT),
        description: bio.trim() || undefined,
      });
      broadcastLibrary();
      await attachPendingTrack(playlist, trimmed);
      await attachPendingAlbum(playlist, trimmed);
      closeDialog();
    } catch (err) {
      console.error("[CreatePlaylistModal] create playlist failed:", err);
      setNameError(tr("common.failed_create_playlist"));
    }
  }

  async function importTxt() {
    if (busyImport) return;
    setLinkError("");
    setBusyImport(true);
    try {
      const picked = await chooseAirFile();
      if (picked) {
        const playlist = makeLocalPlaylist({
          title: picked.parsed.title,
          tracks: picked.parsed.tracks,
        });
        broadcastLibrary();
        notify(tr("export.import_txt_done"), "checkmark", {
          description: [
            tr("common.tracks", { count: playlist.trackCount }),
            playlist.title,
          ].join(" \u00b7 "),
        });
        closeDialog();
      }
    } catch (err) {
      setLinkError(importErrorText(err, tr));
    } finally {
      setBusyImport(false);
    }
  }

  async function submitImport(overrideUrl?: string) {
    if (busyImport) return;
    const rawTarget = (overrideUrl ?? url).trim();
    if (!rawTarget) {
      setLinkError(tr("common.paste_link_first"));
      return;
    }
    const target = ensureScheme(rawTarget);
    if (!canParseUrl(target)) {
      setLinkError(tr("common.unsupported_link"));
      return;
    }

    setLinkError("");
    setBusyImport(true);
    try {
      await useImporter.getState().startImport(target, queuedTrack);
      closeDialog();
    } catch (err: unknown) {
      setLinkError(apiErrorText(err, tr, "common.failed_import_playlist"));
    } finally {
      setBusyImport(false);
    }
  }

  const bioValue = bio;
  const creatingNow = newPlaylist.isPending;

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(next) => (!next ? closeDialog() : undefined)}
      maxWidth={440}
    >
      <div className={BODY_PAD}>
        <div className={RELATIVE}>
          <Presence mode="popLayout" initial={false}>
            <M.div
              key={mode}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: ENTER_TWEEN }}
              exit={{ opacity: 0, transition: EXIT_TWEEN }}
            >
              <Header
                title={
                  creating
                    ? tr("common.from_scratch")
                    : tr("common.import_playlist")
                }
                description={
                  creating
                    ? tr("common.create_empty_playlist")
                    : tr("common.import_playlist_description")
                }
              />
            </M.div>
          </Presence>
        </div>

        <ModeSwitch
          activeTab={mode}
          pillId={pillUid}
          onSwitch={pickTab}
          t={tr}
        />

        <div style={outerSlot.style}>
          <div ref={outerSlot.attach} className={RELATIVE}>
            <Presence mode="popLayout" initial={false}>
              {creating ? (
                <NewPlaylistForm
                  key="create"
                  nameRef={nameRef}
                  name={name}
                  nameError={nameError}
                  bio={bioValue}
                  bioOpen={bioOpen}
                  bioSlot={bioSlot}
                  busy={creatingNow}
                  tr={tr}
                  onNameChange={(value) => {
                    setName(value);
                    if (nameError) setNameError("");
                  }}
                  onBioChange={setBio}
                  onOpenBio={openBio}
                  onCommit={() => void submitCreate()}
                  onDismiss={closeDialog}
                />
              ) : (
                <LinkImportForm
                  key="import"
                  linkRef={urlRef}
                  url={url}
                  linkError={linkError}
                  source={source}
                  busy={busyImport}
                  tr={tr}
                  onUrlChange={(value) => {
                    setUrl(value);
                    if (linkError) setLinkError("");
                  }}
                  onCommit={() => void submitImport()}
                  onDismiss={closeDialog}
                  onImportFile={() => void importTxt()}
                />
              )}
            </Presence>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
