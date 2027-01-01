import * as zustand from "zustand";
import * as middleware from "zustand/middleware";
import * as storageUtils from "@/shared/utils/storage";
import * as lyricsParser from "../engine/lyricsParser";
import type * as braccatoParsers from "@braccato/parsers";
import * as lyricsCacheModule from "./lyricsCache";
import * as romanizeModule from "../engine/romanize";
import * as japaneseRomajiModule from "../engine/japaneseRomaji";
import * as romanizationModule from "./romanizationStore";
import type * as contractTypes from "@/shared/contracts/lyrics";

const { create } = zustand;
const { debouncedStorage } = storageUtils;
const { persist, createJSONStorage } = middleware;
const { parseRawLyrics: parseLyricsText, applyLyricsOffset: shiftLyrics } =
  lyricsParser;
const { hasUsableLyrics, lyricsCache } = lyricsCacheModule;
const { detectLyricsScript } = romanizeModule;
const { romanizeJapaneseLine } = japaneseRomajiModule;
const { useRomanizationStore: romanizationStore } = romanizationModule;

type SyncedLine = lyricsParser.SyncedLine;
type Lyric = braccatoParsers.Lyric;
type LyricsCandidate = contractTypes.LyricsCandidate;
type LyricsSyncLevel = contractTypes.LyricsSyncLevel;

/** the instrumental state comes from the server as a label shown in place of "no lyrics" */
const INSTRUMENTAL_LABEL = "no lyrics";
void INSTRUMENTAL_LABEL;

type OptionCandidate = LyricsCandidate;
type OptionSyncLevel = LyricsSyncLevel;
export type LyricsProviderOption = {
  candidate: OptionCandidate;
  provider: string;
  syncLevel: OptionSyncLevel;
  quality: number;
};

type FetchStatus = "miss" | "idle" | "loading" | "loaded";

type ActionName =
  | "setLyricsState"
  | "reset"
  | "selectProvider"
  | "setOffset"
  | "adjustOffset"
  | "resetOffset"
  | "setActiveLineIndex";

type StoredFields = Omit<LyricsState, ActionName>;

const SESSION_KEY = "air_lyrics_session_v1";
const JAPANESE_CODE = "ja";
const NO_TRACK = null;

type MaybeText = string | null;
type MaybeIndex = number | null;
type Flag = boolean;
type LyricList = Lyric[];
type LineList = SyncedLine[];
type ProviderList = LyricsProviderOption[];
type OffsetMap = Record<string, number>;
type FetchMap = Record<string, FetchStatus>;
type VoidAction = () => void;
type NameAction = (providerName: string) => void;
type IdAction = (trackId: string) => void;
type IndexAction = (index: MaybeIndex) => void;
type OffsetAction = (offsetMs: number) => void;
type DeltaAction = (deltaMs: number) => void;
type StateAction = (state: Partial<StoredFields>) => void;
type ProviderFetcher = (name: string) => Promise<LyricsProviderOption | null>;
type FetchProviderAction = (
  providerName: string,
  fetcher: ProviderFetcher | null,
) => Promise<void>;

type LyricsFields = {
  lyricsLoading: Flag;
  lyricsError: MaybeText;
  rawLyrics: MaybeText;
  rawFormat: MaybeText;
  baseBraccatoLyrics: LyricList;
  baseSyncedLines: LineList;
  braccatoLyrics: LyricList;
  syncedLines: LineList;
  plainLyrics: MaybeText;
  instrumental: Flag;
  lyricsQuality: number;
  currentLyricsTrackId: MaybeText;
  activeProvider: MaybeText;
  availableProviders: ProviderList;
  offsetMs: number;
  trackOffsets: OffsetMap;
  activeLineIndex: MaybeIndex;
};

type LyricsActions = {
  setLyricsState: StateAction;
  setActiveLineIndex: IndexAction;
  selectProvider: NameAction;
  upgradeJapaneseRomanization: IdAction;
  providerFetchState: FetchMap;
  selectProviderWithFetch: FetchProviderAction;
  setOffset: OffsetAction;
  adjustOffset: DeltaAction;
  resetOffset: VoidAction;
  reset: VoidAction;
};

export type LyricsState = LyricsFields & LyricsActions;

/** whether one provider option carries any timing beyond plain text */
function carriesTiming(entry: LyricsProviderOption): boolean {
  const { candidate } = entry;
  const isTimed = (value: string | undefined) =>
    Boolean(value) && value !== "plain";
  return (
    isTimed(entry.syncLevel) ||
    isTimed(candidate?.syncLevel) ||
    isTimed(candidate?.lyrics?.format) ||
    isTimed(candidate?.contentKind) ||
    isTimed(candidate?.syncHint)
  );
}

export const hasSyncedLyricsSources = (
  providers: LyricsProviderOption[] = [],
  lines: Lyric[] = [],
  format: string | null = null,
): boolean => {
  if (providers.some(carriesTiming)) return true;
  const linesTimed = lines.some(
    (line) => (line.startTimeMs ?? 0) > 0 || (line.durationMs ?? 0) > 0,
  );
  if (linesTimed) return true;
  return format !== null && format !== "plain";
};

export const withUsableLyrics = (
  options: LyricsProviderOption[],
): LyricsProviderOption[] => {
  return options.filter((option) => hasUsableLyrics(option.candidate));
};

/** copies each converted line's romanization onto the matching source line */
function applyReadings<T extends { romanization?: string }>(
  lines: T[],
  values: (string | null | undefined)[],
): T[] {
  return lines.map((line, position) => {
    const reading = values[position];
    return reading ? { ...line, romanization: reading } : line;
  });
}

function emptyLyricsState() {
  return {
    lyricsLoading: false,
    lyricsError: null,
    rawLyrics: null,
    rawFormat: null,
    baseBraccatoLyrics: [],
    baseSyncedLines: [],
    braccatoLyrics: [],
    syncedLines: [],
    plainLyrics: null,
    instrumental: false,
    lyricsQuality: 0,
    currentLyricsTrackId: NO_TRACK,
    activeProvider: null,
    availableProviders: [],
    offsetMs: 0,
    activeLineIndex: null,
    providerFetchState: {},
  };
}

function pickOffset(
  patch: Partial<StoredFields>,
  current: LyricsState,
  targetId: string | null,
  trackChanged: boolean,
): number {
  if (patch.offsetMs !== undefined) return patch.offsetMs;
  if (!trackChanged) return current.offsetMs;
  const storedOffset = targetId ? current.trackOffsets?.[targetId] : undefined;
  return storedOffset ? storedOffset : 0;
}

function selectBase<T>(
  incoming: T[] | undefined,
  existing: T[],
  trackChanged: boolean,
): T[] {
  if (incoming !== undefined) return incoming;
  return trackChanged ? [] : existing;
}

function putFetchStatus(
  current: FetchMap,
  name: string,
  value: FetchStatus,
): FetchMap {
  return { ...current, [name]: value };
}

function toProviderOption(candidate: LyricsCandidate): LyricsProviderOption {
  return {
    candidate,
    provider: candidate.provider,
    quality: candidate.quality.total,
    syncLevel: candidate.syncLevel,
  };
}

const jsonStorage = () => createJSONStorage(() => debouncedStorage);
const initialStore = () => ({
  ...emptyLyricsState(),
  trackOffsets: {},
});

const defineLyricsStore = create<LyricsState>();
export const useLyricsStore = defineLyricsStore(
  persist(
    (write, read) => ({
      ...initialStore(),

      setActiveLineIndex: (lineIndex) => {
        if (read().activeLineIndex === lineIndex) return;
        write({ activeLineIndex: lineIndex });
      },

      setLyricsState: (patch) => {
        const present = read();
        const hasNewTrackId = patch.currentLyricsTrackId !== undefined;
        const afterWriteTrackId = hasNewTrackId
          ? patch.currentLyricsTrackId
          : present.currentLyricsTrackId;
        const switchedTrack =
          hasNewTrackId &&
          patch.currentLyricsTrackId !== present.currentLyricsTrackId;

        const offset = pickOffset(
          patch,
          present,
          afterWriteTrackId ?? null,
          switchedTrack,
        );
        const rawBase = selectBase(
          patch.baseBraccatoLyrics ?? patch.braccatoLyrics,
          present.baseBraccatoLyrics,
          switchedTrack,
        );
        const syncedBase = selectBase(
          patch.baseSyncedLines ?? patch.syncedLines,
          present.baseSyncedLines,
          switchedTrack,
        );
        const shifted = shiftLyrics(
          { braccatoLyrics: rawBase, syncedLines: syncedBase },
          offset,
        );
        // a new track or any incoming words clear an instrumental answer unless set again
        const keepInstrumental =
          patch.instrumental ??
          (switchedTrack || patch.rawLyrics ? false : present.instrumental);

        write({
          ...patch,
          ...(patch.availableProviders
            ? {
                availableProviders: withUsableLyrics(patch.availableProviders),
              }
            : {}),
          instrumental: keepInstrumental,
          offsetMs: offset,
          baseBraccatoLyrics: rawBase,
          baseSyncedLines: syncedBase,
          braccatoLyrics: shifted.braccatoLyrics,
          syncedLines: shifted.syncedLines,
        });

        const afterWrite = read();
        const activeListed = afterWrite.availableProviders.some(
          (option) => option.provider === afterWrite.activeProvider,
        );
        const needsFallback =
          afterWrite.braccatoLyrics.length === 0 &&
          afterWrite.availableProviders.length > 0 &&
          !activeListed;
        if (needsFallback) {
          afterWrite.selectProvider(afterWrite.availableProviders[0].provider);
        }
      },

      selectProviderWithFetch: async (name, fetcher) => {
        const before = read();
        const existing = before.availableProviders.find(
          (fetched) => fetched.provider === name,
        );
        if (existing) {
          before.selectProvider(name);
          return;
        }
        if (!fetcher) return;
        if (before.providerFetchState[name] === "loading") return;
        write({
          providerFetchState: putFetchStatus(
            before.providerFetchState,
            name,
            "loading",
          ),
        });
        try {
          const fetched = await fetcher(name);
          if (!fetched || !hasUsableLyrics(fetched.candidate)) {
            write((snapshot) => ({
              providerFetchState: putFetchStatus(
                snapshot.providerFetchState,
                name,
                "miss",
              ),
            }));
            return;
          }
          const merged = [
            ...read().availableProviders.filter(
              (entry) => entry.provider !== fetched.provider,
            ),
            fetched,
          ];
          write((snapshot) => ({
            providerFetchState: putFetchStatus(
              snapshot.providerFetchState,
              fetched.provider,
              "loaded",
            ),
            availableProviders: merged,
          }));
          read().selectProvider(fetched.provider);
        } catch {
          write((snapshot) => ({
            providerFetchState: putFetchStatus(
              snapshot.providerFetchState,
              name,
              "miss",
            ),
          }));
        }
      },

      upgradeJapaneseRomanization: (id: string) => {
        // disabled means disabled: no dictionary load, no conversion
        if (!romanizationStore.getState().romanizedLyricsEnabled) return;
        const current = read();
        if (current.currentLyricsTrackId !== id) return;
        const baseLines = current.baseBraccatoLyrics;
        const detected = detectLyricsScript(
          baseLines.map((line) => line.words ?? ""),
        );
        if (detected !== JAPANESE_CODE) return;
        const wordsList = baseLines.map((line) => line.words ?? "");
        void (async () => {
          const converted = await Promise.all(
            wordsList.map((text) => romanizeJapaneseLine(text)),
          );
          if (read().currentLyricsTrackId !== id) return;
          const latest = read();
          latest.setLyricsState({
            baseBraccatoLyrics: applyReadings(
              latest.baseBraccatoLyrics,
              converted,
            ),
            baseSyncedLines: applyReadings(latest.baseSyncedLines, converted),
          });
        })();
      },

      selectProvider: (name: string) => {
        const {
          availableProviders: providerOptions,
          offsetMs: currentOffset,
          currentLyricsTrackId: trackId,
        } = read();
        let picked = providerOptions.find((entry) => entry.provider === name);
        if (!picked) {
          const cached = trackId
            ? lyricsCache.getProvider(trackId, name)
            : null;
          if (cached) picked = toProviderOption(cached);
        }
        if (!picked || !hasUsableLyrics(picked.candidate)) return;

        // fields every chosen provider contributes, whether or not its text parses
        const chosen = {
          activeProvider: picked.provider,
          rawLyrics: picked.candidate.lyrics.content,
          rawFormat: picked.candidate.lyrics.format,
          lyricsQuality: picked.quality,
        };

        try {
          const parsedDoc = parseLyricsText(
            picked.candidate.lyrics.content,
            picked.candidate.lyrics.format,
          );
          const shifted = shiftLyrics(
            {
              braccatoLyrics: parsedDoc.braccatoLyrics,
              syncedLines: parsedDoc.syncedLines,
            },
            currentOffset,
          );
          write({
            ...chosen,
            baseBraccatoLyrics: parsedDoc.braccatoLyrics,
            baseSyncedLines: parsedDoc.syncedLines,
            braccatoLyrics: shifted.braccatoLyrics,
            syncedLines: shifted.syncedLines,
            plainLyrics: parsedDoc.plainLyrics,
          });
          read().upgradeJapaneseRomanization(read().currentLyricsTrackId ?? "");
        } catch {
          // unparseable text still shows as plain words
          write({
            ...chosen,
            baseBraccatoLyrics: [],
            baseSyncedLines: [],
            braccatoLyrics: [],
            syncedLines: [],
            plainLyrics: picked.candidate.lyrics.content,
          });
        }
      },

      setOffset: (nextOffset: number) => {
        const {
          baseBraccatoLyrics: rawBase,
          baseSyncedLines: syncedBase,
          currentLyricsTrackId: trackId,
          trackOffsets: offsets,
        } = read();
        const shifted = shiftLyrics(
          { braccatoLyrics: rawBase, syncedLines: syncedBase },
          nextOffset,
        );
        const nextTrackOffsets = { ...offsets };
        if (trackId) {
          if (nextOffset === 0) {
            delete nextTrackOffsets[trackId];
          } else {
            nextTrackOffsets[trackId] = nextOffset;
          }
        }
        write({
          offsetMs: nextOffset,
          braccatoLyrics: shifted.braccatoLyrics,
          syncedLines: shifted.syncedLines,
          trackOffsets: nextTrackOffsets,
        });
      },

      adjustOffset: (delta: number) => {
        const { offsetMs, setOffset } = read();
        setOffset(offsetMs + delta);
      },

      resetOffset: () => {
        read().setOffset(0);
      },

      reset: () => write(emptyLyricsState()),
    }),
    {
      name: SESSION_KEY,
      storage: jsonStorage(),
      onRehydrateStorage: () => (draft) => {
        if (!draft) return;
        draft.lyricsLoading = false;
        draft.lyricsError = null;
        if (!draft.trackOffsets) draft.trackOffsets = {};
      },
      partialize: (draft) => ({
        currentLyricsTrackId: draft.currentLyricsTrackId,
        trackOffsets: draft.trackOffsets,
      }),
    },
  ),
);
