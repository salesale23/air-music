import {
  Fragment as Frag,
  useRef as useBox,
  useState as useS,
  type ReactNode as Node,
} from "react";
import { useDismiss as useDismissLayer } from "@/shared/hooks";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import {
  CheckFill as CheckIcon,
  DownLine as DownIcon,
  LeftLine as LeftIcon,
  RightLine as RightIcon,
  SubtitleFill as SubtitleOn,
  SubtitleLine as SubtitleOff,
} from "@mingcute/react";
import type { Lyric as LyricLine } from "@braccato/parsers";
import {
  useLyricsStore as useLyricState,
  type LyricsState as LyricsSnapshot,
} from "../store/lyricsStore";
import { useRomanizationStore as useRomanization } from "../store/romanizationStore";
import { RomanizationWarningDialog as RomanizationWarning } from "./RomanizationWarningDialog";
import {
  LYRICS_ICON_BUTTON as ICON_BUTTON,
  LyricsProviderIsland as OffsetIsland,
  useOffsetControlVisible as useOffsetVisible,
} from "./LyricsProviderIsland";
import { usePlayerStore as usePlayer } from "@/features/player/store/playerStore";
import {
  createTranslatorSync as makeSyncTranslator,
  useTranslation as useTr,
} from "@/languages";
import { cn as classNames } from "@/shared/lib";
import { KNOWN_LYRICS_PROVIDERS as KNOWN_PROVIDERS } from "../engine/lyricaLyrics";
import type { LyricsSyncLevel as SyncLevel } from "@/shared/contracts/lyrics";

const GENIUS_GLYPH =
  "M0 6.827c0 2.164.79 4.133 2.167 5.51.393.393.786.59 1.18.983h.195c.197 0 .196-.196.196-.196-.393-.787-.588-1.77-.588-2.754 0-2.164.982-4.329 2.36-5.706V1.518c0-.197-.197-.196-.197-.196h-2.95C.789 2.896 0 4.664 0 6.827zm2.559 12.59c2.36 2.164 5.31 3.343 8.851 3.343 7.082 0 12.59-5.702 12.59-12.586 0-3.344-1.378-6.492-3.542-8.656h-.196c0-.197-.196 0-.196 0 .59 1.574.983 3.147.983 4.918 0 7.278-5.902 13.373-13.377 13.373-1.77 0-3.344-.393-4.917-.983-.197 0-.196.199-.196.395zm5.9-11.998c0 .59.395 1.178.788 1.571h.392c3.54 1.18 4.722-.193 4.722-1.767V5.056c0-.196.196-.196.196-.196h.787c.197 0 .196-.196.196-.196-.196-1.18-.784-2.358-1.571-3.342h-2.363c0-.197-.196 0-.196.196v2.95c0 1.574-1.18 2.754-2.754 2.951 0-.197-.196 0-.196 0z";

// rd tokens: compact 28px controls that sit inside the floating top pill
const DIVIDER_CLASS = "mx-[3px] h-[16px] w-px bg-rd-outline-variant";
const ROOT_CLASS =
  "relative inline-flex h-[28px] items-center gap-[2px] text-rd-on-surface select-none";
const TRIGGER_BASE =
  "flex h-[28px] cursor-pointer items-center gap-[6px] rounded-full border-none bg-transparent px-[8px] text-[12px] leading-[16px] font-[500] text-rd-on-surface transition-colors";
const TRIGGER_HOVER = "hover:bg-rd-surface-high/70";
const DROPDOWN_CLASS =
  "absolute top-full left-0 z-50 mt-[10px] flex min-w-[200px] flex-col gap-[2px] rounded-rd-lg border border-rd-outline-variant bg-rd-surface-high/95 p-[6px] text-rd-on-surface shadow-2xl backdrop-blur-2xl";
const OPTION_BASE =
  "flex w-full cursor-pointer items-center justify-between gap-[8px] rounded-rd border-none px-[8px] py-[6px] text-left text-[12px] leading-[16px] transition-colors disabled:opacity-50";
const OPTION_ACTIVE = "bg-rd-accent/20 font-[600] text-rd-on-surface";
const OPTION_IDLE =
  "bg-transparent font-[400] text-rd-on-surface-variant hover:bg-rd-surface-highest/60 hover:text-rd-on-surface";
const SYNC_BADGE = "flex shrink-0 items-center text-rd-accent";
const LABEL = "max-w-[120px] truncate";
const COUNTER =
  "font-rd-mono text-[11px] leading-[14px] tabular-nums text-rd-on-surface-variant";
const CHEVRON = "text-rd-on-surface-variant transition-transform duration-150";
const CHEVRON_OPEN = "rotate-180";
const TRAILING =
  "shrink-0 font-rd-mono text-[11px] leading-[14px] text-rd-on-surface-variant opacity-80";
const GENIUS_WRAP = "flex";
const BUGGY_BADGE =
  "ml-[4px] rounded-full border border-rd-warning/30 bg-rd-warning/15 px-[7px] py-[2px] text-[11px] leading-[14px] font-[600] text-rd-warning select-none";
const GENIUS_BADGE =
  "inline-flex h-[28px] items-center gap-[4px] px-[6px] text-[12px] leading-[16px] font-[500] text-rd-on-surface-variant select-none";
const ROMAN_ACTIVE = "bg-rd-accent/20 text-rd-accent";
const OPTION_NAME = "truncate";
const PENDING_SPINNER = "shrink-0 text-[10px] text-rd-on-surface-variant";
const ACTIVE_CHECK = "shrink-0 text-rd-accent";

const UNLIT_OPACITY = 0.4;

type SyncKind = "plain" | "line" | "word" | "syllable";
type FetchStatus = LyricsSnapshot extends {
  providerFetchState: Record<string, infer Status>;
}
  ? Status
  : never;

// Three text rows; the lit part shows what the sync follows: nothing, the line, words or syllables.
const SYNC_SEGMENTS: Record<
  SyncKind,
  ReadonlyArray<readonly [x: number, y: number, width: number, lit: boolean]>
> = {
  plain: [[1, 7, 14, false]],
  line: [[1, 7, 14, true]],
  word: [
    [1, 7, 4, true],
    [6.5, 7, 3.5, true],
    [11.5, 7, 3.5, false],
  ],
  syllable: [
    [1, 7, 2.5, true],
    [4.5, 7, 2.5, true],
    [8, 7, 2.5, false],
    [11.5, 7, 3.5, false],
  ],
};

// Kotoba reads the level off the text it stores and passes it on, so it is the one to trust.
const LEVEL_KIND: Record<SyncLevel, SyncKind> = {
  plain: "plain",
  line_level: "line",
  word_level: "word",
  syllable_level: "syllable",
};

const SYNC_LABELS: Record<SyncKind, string> = {
  plain: "lyrics.sync_plain",
  line: "lyrics.sync_line",
  word: "lyrics.sync_word",
  syllable: "lyrics.sync_syllable",
};

function GeniusMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      className={className}
      aria-hidden
    >
      <path d={GENIUS_GLYPH} />
    </svg>
  );
}

function SegmentBar({
  x,
  y,
  width,
  lit,
}: {
  x: number;
  y: number;
  width: number;
  lit: boolean;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height="2"
      rx="1"
      fill="currentColor"
      opacity={lit ? 1 : UNLIT_OPACITY}
    />
  );
}

function SyncGlyph({ kind }: { kind: SyncKind }) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden>
      <SegmentBar x={1} y={2} width={14} lit={false} />
      {SYNC_SEGMENTS[kind].map(([x, y, width, lit]) => (
        <SegmentBar key={`${x}-${y}`} x={x} y={y} width={width} lit={lit} />
      ))}
      <SegmentBar x={1} y={12} width={9} lit={false} />
    </svg>
  );
}

/** two neighbouring parts with no whitespace between them belong to one word */
function joinedParts(
  previous: { words: string },
  next: { words: string },
): boolean {
  return (
    previous.words.trim() !== "" &&
    next.words.trim() !== "" &&
    !/\s$/u.test(previous.words) &&
    !/^\s/u.test(next.words)
  );
}

/** what the loaded text really carries, not what the provider claims */
function detectKind(lyrics: LyricLine[], format: string | null): SyncKind {
  let wordTimed = false;
  for (const line of lyrics) {
    if (line.isInstrumental) continue;
    const parts = line.parts ?? [];
    const timedParts = parts.filter(
      (part) => part.durationMs !== 0 && part.words.trim() !== "",
    );
    // a line timed as a whole has one part; words or syllables have several
    if (timedParts.length < 2) continue;
    wordTimed = true;
    for (let index = 1; index < parts.length; index++) {
      if (joinedParts(parts[index - 1], parts[index])) return "syllable";
    }
  }
  if (wordTimed) return "word";
  const carriesLineTimes = lyrics.some(
    (line) => line.startTimeMs !== 0 || line.durationMs !== 0,
  );
  if (carriesLineTimes) return "line";
  return format === "plain" || lyrics.length > 0 ? "plain" : "line";
}

function Divider() {
  return <div aria-hidden className={DIVIDER_CLASS} />;
}

/** Asks the engine for lyrics from a provider that has none loaded yet. */
async function loadProviderLyrics(name: string): Promise<void> {
  const { playerEngine } =
    await import("@/features/player/engine/playerEngine");
  const { selectProviderWithFetch } = useLyricState.getState();
  await selectProviderWithFetch(name, (provider: string) =>
    playerEngine.fetchProviderLyrics(provider),
  );
}

function useSyncStatus(): { kind: SyncKind; label: string } {
  const { locale } = useTr();
  const providers = useLyricState((state) => state.availableProviders);
  const active = useLyricState((state) => state.activeProvider);
  const format = useLyricState((state) => state.rawFormat);
  const parsed = useLyricState((state) => state.braccatoLyrics);

  const current =
    providers.find((option) => option.provider === active) ?? providers[0];
  // The loaded text belongs to the active provider: trust its reported level,
  // and only judge a text without provider data from its parsed lines.
  const kind = current
    ? LEVEL_KIND[current.syncLevel]
    : detectKind(parsed, format);
  return { kind, label: makeSyncTranslator(locale)(SYNC_LABELS[kind]) };
}

function cycleButton(
  tr: (key: string) => string,
  icon: Node,
  labelKey: string,
  onPress: (event: React.MouseEvent<HTMLButtonElement>) => void,
) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={tr(labelKey)}
      className={ICON_BUTTON}
    >
      {icon}
    </button>
  );
}

interface OptionProps {
  name: string;
  index: number;
  active: boolean;
  fetched: boolean;
  status: FetchStatus | undefined;
  onChoose: (name: string) => void;
}

function ProviderOption({
  name,
  index,
  active,
  fetched,
  status,
  onChoose,
}: OptionProps) {
  const { t: tr } = useTr();
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      disabled={status === "loading"}
      onClick={() => onChoose(name)}
      className={classNames(OPTION_BASE, active ? OPTION_ACTIVE : OPTION_IDLE)}
    >
      <span className={OPTION_NAME}>{name}</span>
      {status === "loading" ? (
        <span className={PENDING_SPINNER}>…</span>
      ) : active ? (
        <CheckIcon size={14} className={ACTIVE_CHECK} />
      ) : fetched ? (
        <span className={TRAILING}>{index + 1}</span>
      ) : status === "miss" ? (
        <span className={TRAILING}>{tr("lyrics.not_found")}</span>
      ) : (
        <span className={TRAILING}>{tr("lyrics.fetch")}</span>
      )}
    </button>
  );
}

function providerMenuNames(available: { provider: string }[]): string[] {
  const listed = available.map((option) => option.provider);
  const known = KNOWN_PROVIDERS.map((definition) => definition.label).filter(
    (label) => !available.some((option) => option.provider === label),
  );
  return [...listed, ...known];
}

function ProviderPicker({ showSync }: { showSync: boolean }) {
  const { t: tr } = useTr();
  const sync = useSyncStatus();
  const providers = useLyricState((state) => state.availableProviders);
  const active = useLyricState((state) => state.activeProvider);
  const pickProvider = useLyricState((state) => state.selectProvider);
  const fetchStates = useLyricState((state) => state.providerFetchState);
  const [open, setOpen] = useS(false);
  const containerRef = useBox<HTMLDivElement>(null);

  useDismissLayer(open, () => setOpen(false), containerRef);

  const chooseProvider = async (name: string) => {
    const alreadyListed = providers.some((option) => option.provider === name);
    if (alreadyListed) {
      pickProvider(name);
      return;
    }
    await loadProviderLyrics(name);
  };

  const currentIndex = Math.max(
    0,
    providers.findIndex((option) => option.provider === active),
  );
  const currentProvider = providers[currentIndex];
  const count = providers.length;
  const hasMultiple = count > 1;
  const currentLabel =
    currentProvider?.provider ?? active ?? tr("lyrics.default_provider");
  const menuNames = providerMenuNames(providers);

  const step = (event: React.MouseEvent<HTMLButtonElement>, delta: number) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.blur();
    if (count === 0) return;
    const target = providers[(currentIndex + delta + count) % count];
    pickProvider(target.provider);
  };

  const pickFromMenu = (name: string) => {
    void chooseProvider(name);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={ROOT_CLASS}>
      {hasMultiple &&
        cycleButton(
          tr,
          <LeftIcon size={14} />,
          "lyrics.previous_provider",
          (event) => step(event, -1),
        )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={tr("lyrics.provider")}
        title={tr("lyrics.provider")}
        className={classNames(TRIGGER_BASE, TRIGGER_HOVER)}
      >
        {showSync && (
          <span
            title={sync.label}
            aria-label={sync.label}
            className={SYNC_BADGE}
          >
            <SyncGlyph kind={sync.kind} />
          </span>
        )}
        <span className={LABEL}>{currentLabel}</span>
        {hasMultiple && (
          <span className={COUNTER}>
            {currentIndex + 1}/{count}
          </span>
        )}
        <DownIcon
          size={12}
          className={classNames(CHEVRON, open && CHEVRON_OPEN)}
        />
      </button>

      {hasMultiple &&
        cycleButton(
          tr,
          <RightIcon size={14} />,
          "lyrics.next_provider",
          (event) => step(event, 1),
        )}

      <Presence>
        {open && (
          <M.div
            role="listbox"
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -4 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className={DROPDOWN_CLASS}
          >
            {menuNames.map((name, index) => (
              <ProviderOption
                key={name}
                name={name}
                index={index}
                active={name === currentLabel}
                fetched={Boolean(
                  providers.find((option) => option.provider === name),
                )}
                status={fetchStates[name]}
                onChoose={pickFromMenu}
              />
            ))}
          </M.div>
        )}
      </Presence>
    </div>
  );
}

function GeniusAction() {
  const { t: tr } = useTr();
  const currentTrack = usePlayer((state) => state.currentTrack);
  const providers = useLyricState((state) => state.availableProviders);
  const active = useLyricState((state) => state.activeProvider);
  const pickProvider = useLyricState((state) => state.selectProvider);
  if (!currentTrack?.title && !currentTrack?.artists) return null;
  const label = tr("lyrics.genius_search");

  // wrapped so the notch's corner rounding finds it when it is the first or last group
  return (
    <div className={GENIUS_WRAP}>
      <button
        type="button"
        onClick={async (event) => {
          event.stopPropagation();
          if (active === "Genius") return;
          const listed = providers.find(
            (option) => option.provider === "Genius",
          );
          if (listed) {
            pickProvider("Genius");
            return;
          }
          await loadProviderLyrics("Genius");
        }}
        aria-label={label}
        title={label}
        className={ICON_BUTTON}
      >
        <GeniusMark size={13} />
      </button>
    </div>
  );
}

function RomanizationSwitch() {
  const { t: tr } = useTr();
  const enabled = useRomanization((state) => state.romanizedLyricsEnabled);
  const setEnabled = useRomanization(
    (state) => state.setRomanizedLyricsEnabled,
  );
  const [warning, setWarning] = useS(false);
  const bugLabel = tr("common.buggy");
  const label = `${tr("lyrics.romanization_toggle")} (${bugLabel})`;
  return (
    <>
      <button
        type="button"
        onClick={() => (enabled ? setEnabled(false) : setWarning(true))}
        aria-label={label}
        aria-pressed={enabled}
        title={label}
        className={classNames(ICON_BUTTON, enabled && ROMAN_ACTIVE)}
      >
        {enabled ? <SubtitleOn size={14} /> : <SubtitleOff size={14} />}
      </button>
      <span className={BUGGY_BADGE} title={label}>
        {bugLabel}
      </span>
      <RomanizationWarning open={warning} onClose={() => setWarning(false)} />
    </>
  );
}

function GeniusCredit() {
  const { t: tr } = useTr();
  return (
    <span className={GENIUS_BADGE} title={tr("lyrics.provided_by_genius")}>
      <GeniusMark size={11} />
      <span>{tr("lyrics.powered_by_genius")}</span>
    </span>
  );
}

interface NotchControlsProps {
  hasLyrics: boolean;
}

interface NotchGroup {
  key: string;
  node: Node;
}

// The lyrics controls of the fullscreen top notch: source with its sync level, Genius, timing
// offset and the report form. Each group is a direct child of the notch so its corner rounding
// reaches the outer buttons.
export function LyricsNotchControls({ hasLyrics }: NotchControlsProps) {
  const providerCount = useLyricState(
    (state) => state.availableProviders.length,
  );
  const hasTrackQuery = usePlayer((state) =>
    Boolean(state.currentTrack?.title || state.currentTrack?.artists),
  );
  const offsetVisible = useOffsetVisible();
  const activeProviderName = useLyricState((state) => state.activeProvider);
  const hasTrack = usePlayer((state) => Boolean(state.currentTrack?.id));
  void hasTrack; // Phase 1: lyrics reports need the old backend; Report button hidden.

  const groups: NotchGroup[] = [];
  const addGroup = (key: string, node: Node) => groups.push({ key, node });

  if (hasLyrics || hasTrackQuery || providerCount > 0) {
    addGroup("provider", <ProviderPicker showSync={hasLyrics} />);
  }
  if (activeProviderName === "Genius") {
    addGroup("geniusBadge", <GeniusCredit />);
  }
  if (hasTrackQuery) {
    addGroup("genius", <GeniusAction />);
  }
  if (hasLyrics) {
    addGroup("romanization", <RomanizationSwitch />);
  }
  if (hasLyrics && offsetVisible) {
    addGroup("offset", <OffsetIsland />);
  }

  return (
    <>
      {groups.map((group, index) => (
        <Frag key={group.key}>
          {index > 0 && <Divider />}
          {group.node}
        </Frag>
      ))}
    </>
  );
}
