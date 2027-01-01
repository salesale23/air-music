import {
  useCallback as useStable,
  useEffect as useLifecycle,
  useRef as useBox,
  useState as useValue,
} from "react";
import { useTranslation as useTr } from "@/languages";
import {
  api as backend,
  ApiError as RequestError,
  getAuthSession as readSession,
  isLocalOnlyBaseUrl as isLocalOnly,
  type ProfileIdentityFields as IdentityFields,
  type ProfileLayout as LayoutDoc,
  type ProfileLayoutModule as LayoutModule,
} from "@/shared/api";
import { showToast as toast } from "@/shared/ui";
import {
  MODULE_COLUMNS as COLUMNS,
  type ModuleLayout as Columns,
} from "../lib/moduleLayout";
import type {
  ProfileFriends as FriendsSummary,
  ProfileModule as Card,
} from "../model/types";
import {
  isModuleEmpty as isEmptyModule,
  isSetUp as isConfigured,
  layoutBody as buildLayoutBody,
  layoutFromView as layoutOfView,
  moduleFromApi as cardFromApi,
} from "./profileModules";

/** loading the owner's profile: still loading, loaded, no profile api on this server, or failed */
export type ProfileLoadStatus = "loading" | "ready" | "unavailable" | "failed";

interface EditorState {
  rev: number;
  doc: LayoutDoc<LayoutModule>;
}

interface PendingDrop {
  cardKey: string;
  restore: Columns;
}

type StoredMap = Map<string, LayoutModule>;
type OverrideMap = Map<string, Record<string, unknown>>;

const SAVE_ERROR_KEY = "profile.layout_save_failed";
const SECTION_TOTAL = COLUMNS * 2;

/** api error codes of a refused layout save, mapped to the message shown instead */
const REFUSALS: Record<string, string | undefined> = {
  LAYOUT_REVISION_CONFLICT: "profile.layout_conflict",
  LYRICS_NOT_FOUND: "profile.layout_errors.lyrics_not_found",
  LYRIC_LINE_NOT_FOUND: "profile.layout_errors.line_not_found",
  TRACK_NOT_FOUND: "profile.layout_errors.track_not_found",
  PLAYLIST_PRIVATE: "profile.layout_errors.playlist_private",
  MODULE_NOT_SET_UP: "profile.layout_errors.not_set_up",
};

/** module types whose contents the owner chooses in a picker */
const PICKERS: ReadonlySet<string> = new Set([
  "pinned_playlists",
  "saved",
  "saved_albums",
  "shelf",
]);

/** the message key for a layout save that threw: the api's reason when known */
function saveErrorKey(error: unknown): string {
  if (!(error instanceof RequestError) || !error.code) return SAVE_ERROR_KEY;
  return REFUSALS[error.code] ?? SAVE_ERROR_KEY;
}

function pickerType(type: string): boolean {
  return PICKERS.has(type);
}

function locateCard(cards: Card[] | null, key: string): Card | undefined {
  if (!cards) return undefined;
  return cards.find(
    (entry) => entry.id === key || (!entry.id && entry.kind === key),
  );
}

function isHidden(layout: Columns | undefined, key: string): boolean {
  if (!layout) return false;
  for (let index = COLUMNS; index < layout.length; index++) {
    if (layout[index]?.includes(key)) return true;
  }
  return false;
}

/** the layout with the card moved to the same column of the other section (profile <-> hidden) */
function flipSection(current: Columns, key: string): Columns | null {
  const origin = current.findIndex((column) => column.includes(key));
  if (origin < 0) return null;
  const destination = (origin + COLUMNS) % SECTION_TOTAL;
  const moved = current.map((column) =>
    column.filter((entry) => entry !== key),
  );
  moved[destination] = [...(moved[destination] ?? []), key];
  return moved;
}

/** every stored module by id, with its settings, for the card menus */
function collectStored(doc: LayoutDoc<LayoutModule>): StoredMap {
  const byId: StoredMap = new Map();
  for (const card of doc.columns.flat()) byId.set(card.id, card);
  for (const card of doc.hidden.flat()) byId.set(card.id, card);
  return byId;
}

/** the owner's identity card when there is no profile server: taken from the session */
function sessionIdentity(): IdentityFields {
  const account = readSession()?.user;
  const handle = account?.username ?? null;
  const label = account?.displayName ?? handle ?? "";
  return {
    displayName: label || null,
    bio: null,
    nameFont: null,
    telegramHandle: null,
    discord: null,
  };
}

/** the card a conflict was about: shown, a picker module the api found empty */
function unreadySetupKey(
  error: unknown,
  attempted: Columns,
  pickerLookup: (key: string) => LayoutModule | undefined,
  cardLookup: (key: string) => Card | undefined,
): string | undefined {
  if (!(error instanceof RequestError) || error.code !== "MODULE_NOT_SET_UP") {
    return undefined;
  }
  return attempted
    .slice(0, COLUMNS)
    .flat()
    .find(
      (key) => Boolean(pickerLookup(key)) && isEmptyModule(cardLookup(key)),
    );
}

/** whether showing this card has to be refused: it holds nothing, or its picker is short */
function blocksShow(
  key: string,
  stored: StoredMap,
  overrides: OverrideMap,
  cards: Card[] | null,
): boolean {
  const savedCard = stored.get(key);
  const card = locateCard(cards, key);
  if (!savedCard || !pickerType(savedCard.type)) {
    return isEmptyModule(card);
  }
  const pending = overrides.get(key);
  if (pending) {
    return !isConfigured(savedCard.type, { ...savedCard.settings, ...pending });
  }
  return (
    isEmptyModule(card) || !isConfigured(savedCard.type, savedCard.settings)
  );
}

/**
 * The signed-in owner's own profile from the api: the identity card fields, every module card as
 * the owner sees it (placeholders for the empty ones) and their layout. Every module appears
 * once; anything not shown sits in the hidden section. saveLayout writes the desktop columns
 * back on the editor's revision. Saves run one after another, the newest waiting one wins, and
 * a revision conflict (another device saved first) reloads everything. A module that needs setup
 * (a lyric line, pinned playlists) cannot leave the hidden section before that: moving it out
 * puts it back and asks for its setup (setupRequest), and the setup then shows it in the same
 * save. Also retrying a card that could not be read. A card's menu changes its settings or
 * hides and shows it; those go with the next layout save.
 */
export function useMyProfile(userId: string | null, active: boolean) {
  const { t } = useTr();
  const [profileIdentity, setProfileIdentity] = useValue<IdentityFields | null>(
    null,
  );
  const [friendSummary, setFriendSummary] = useValue<
    FriendsSummary | undefined
  >();
  const [requestCount, setRequestCount] = useValue(0);
  const [cards, setCards] = useValue<Card[] | null>(null);
  const cardsRef = useBox(cards);
  cardsRef.current = cards;
  const [columns, setColumns] = useValue<Columns | undefined>();
  // a module the owner tried to show before it was set up: its picker opens, then it shows
  const [setupKey, setSetupKey] = useValue<string | null>(null);
  // a module dragged out of the hidden section before it was set up: it stays where it was
  // dropped (unsaved) while its picker is open, and the layout before the drop to go back to
  const pendingDrop = useBox<PendingDrop | null>(null);
  const editor = useBox<EditorState | null>(null);
  const saving = useBox(false);
  const queuedColumns = useBox<Columns | null>(null);
  const [storedMap, setStoredMap] = useValue<StoredMap>(() => new Map());
  // the settings the next layout save changes besides the order
  const pendingOverrides = useBox<OverrideMap>(new Map());
  const columnsRef = useBox(columns);
  columnsRef.current = columns;
  const storedRef = useBox(storedMap);
  storedRef.current = storedMap;

  // where loading the profile stands: the server may not have the profile api at all
  const [phase, setPhase] = useValue<ProfileLoadStatus>("loading");
  const loadTask = useBox<Promise<void> | null>(null);

  const keepEditor = useStable((next: EditorState) => {
    editor.current = next;
    setStoredMap(collectStored(next.doc));
  }, []);

  const loadProfile = useStable(
    async (fresh = false): Promise<void> => {
      if (!userId) return;
      const running = loadTask.current;
      if (running) {
        if (!fresh) return running;
        await running.catch(() => undefined);
        return loadProfile(true);
      }

      const task = (async () => {
        try {
          // Standalone/local-only build: there is no profile server at
          // localhost:3000, so build the owner's profile from the signed-in
          // session instead of failing with "couldn't load".
          if (isLocalOnly()) {
            keepEditor({
              rev: 1,
              doc: { columns: [[], []], hidden: [[], []] },
            });
            setProfileIdentity(sessionIdentity());
            setRequestCount(0);
            setFriendSummary({ count: 0, preview: [] });
            setCards([]);
            setColumns([[], [], [], []]);
            setPhase("ready");
            return;
          }

          const [view, mine] = await Promise.all([
            backend.getProfile(userId),
            backend.getMyProfile(),
          ]);
          keepEditor({ rev: mine.revision, doc: mine.layout });
          setProfileIdentity(mine.identity);
          setRequestCount(mine.incomingFriendRequests ?? 0);
          setFriendSummary(
            view.friends
              ? { count: view.friends.count, preview: view.friends.preview }
              : undefined,
          );
          const rawCards = [
            ...(view.columns ?? []),
            ...(view.hidden ?? []),
          ].flat();
          setCards(
            rawCards
              .filter(Boolean)
              .map((module) => cardFromApi(module))
              .filter((card): card is Card => Boolean(card)),
          );
          setColumns(layoutOfView(view));
          setPhase("ready");
        } catch (error) {
          // a server without the profile api answers 404 for its routes; anything else may pass
          const apiMissing =
            error instanceof RequestError && error.status === 404;
          setPhase(apiMissing ? "unavailable" : "failed");
        } finally {
          loadTask.current = null;
        }
      })();
      loadTask.current = task;
      return task;
    },
    [keepEditor, userId],
  );

  useLifecycle(() => {
    if (active) void loadProfile();
  }, [active, loadProfile]);

  // the library changed while the profile is open: unsaving an album the saved releases module
  // showed empties and hides that module on the server (and moves the revision), so read it again
  useLifecycle(() => {
    if (!active) return;
    const refresh = () => void loadProfile();
    window.addEventListener("library:changed", refresh);
    return () => window.removeEventListener("library:changed", refresh);
  }, [active, loadProfile]);

  /** loads the profile again after it failed, showing the loading state meanwhile */
  const retryLoading = useStable(() => {
    setPhase("loading");
    void loadProfile();
  }, [loadProfile]);

  // (these read refs only, so they never change)
  const cardOf = useStable(
    (key: string) => locateCard(cardsRef.current, key),
    [],
  );
  // the modules the owner sets up in a picker (pinned playlists, saved releases)
  const pickerOf = useStable((key: string) => {
    const card = storedRef.current.get(key);
    return card && pickerType(card.type) ? card : undefined;
  }, []);

  const pushLayout = useStable(async () => {
    if (saving.current) return;

    if (isLocalOnly()) {
      // Standalone: layout edits are session-local; bump the local revision.
      const latest = queuedColumns.current;
      queuedColumns.current = null;
      const currentEditor = editor.current;
      if (latest && currentEditor) {
        editor.current = {
          ...currentEditor,
          rev: currentEditor.rev + 1,
          doc: {
            columns: [latest[0] ?? [], latest[1] ?? []],
            hidden: [latest[2] ?? [], latest[3] ?? []],
          } as never,
        };
      }
      return;
    }

    saving.current = true;
    try {
      for (
        let attempted = queuedColumns.current;
        attempted && editor.current;
        attempted = queuedColumns.current
      ) {
        queuedColumns.current = null;
        const { rev, doc } = editor.current;
        const overrides = new Map(pendingOverrides.current);
        pendingOverrides.current.clear();
        try {
          const saved = await backend.saveProfileLayout(
            buildLayoutBody(attempted, doc, rev, overrides),
          );
          keepEditor({ rev: saved.revision, doc: saved.layout });
          // a module's data changed with its settings: read the cards again
          if (overrides.size > 0) await loadProfile(true);
        } catch (error) {
          queuedColumns.current = null;
          // the api would not show a picker module it found empty: ask for its setup instead
          // of a toast (the pick then shows it)
          const unset = unreadySetupKey(error, attempted, pickerOf, cardOf);
          if (!unset) toast(t(saveErrorKey(error)), "error");
          await loadProfile();
          if (unset) setSetupKey(unset);
        }
      }
    } finally {
      saving.current = false;
    }
  }, [cardOf, keepEditor, pickerOf, loadProfile, t]);

  /**
   * A picker module that cannot be shown yet: its settings are short, or (nothing newly picked)
   * its card came back empty, as when every album it held was unsaved before the server learnt
   * to forget them: the ids are still there, the albums are not, and the api refuses it.
   */
  const requiresSetup = useStable(
    (key: string) => {
      const savedCard = pickerOf(key);
      if (!savedCard) return false;
      const pending = pendingOverrides.current.get(key);
      const ready = isConfigured(savedCard.type, {
        ...savedCard.settings,
        ...pending,
      });
      if (!ready) return true;
      return !pending && isEmptyModule(cardOf(key));
    },
    [cardOf, pickerOf],
  );

  /**
   * Saves new columns, unless they show a module that is not set up yet: a picker module then
   * waits where it was dropped while its setup is asked for; any other empty one snaps back.
   */
  const saveColumns = useStable(
    (next: Columns) => {
      const wasShown = new Set(
        columnsRef.current?.slice(0, COLUMNS).flat() ?? [],
      );
      const unset = next
        .slice(0, COLUMNS)
        .flat()
        .filter((key) => !wasShown.has(key))
        .find((key) =>
          blocksShow(
            key,
            storedRef.current,
            pendingOverrides.current,
            cardsRef.current,
          ),
        );

      if (!unset) {
        setColumns(next);
        queuedColumns.current = next;
        void pushLayout();
        return;
      }

      const before = columnsRef.current;
      if (before && requiresSetup(unset)) {
        // it stays where it was dropped, unsaved, while its picker asks for the setup; the
        // pick saves it shown (updateSettings), closing the picker sends it back (cancelSetup)
        pendingDrop.current = { cardKey: unset, restore: before };
        setColumns(next);
        setSetupKey(unset);
        return;
      }
      // nothing to set it up with: a fresh copy, so the columns that follow the prop put it back
      setColumns((current) => current?.map((column) => [...column]));
      const savedCard = storedRef.current.get(unset);
      if (savedCard && pickerType(savedCard.type)) {
        const pending = pendingOverrides.current.get(unset);
        const stillNotReady =
          isEmptyModule(cardOf(unset)) ||
          !isConfigured(savedCard.type, { ...savedCard.settings, ...pending });
        if (stillNotReady) setSetupKey(unset);
      }
    },
    [cardOf, pushLayout, requiresSetup],
  );

  /** reads one card again, for one that could not be read the first time */
  const reloadCard = useStable(
    async (moduleId: string) => {
      if (!userId) return;
      if (isLocalOnly()) return;
      try {
        const card = await backend.getProfileModule(userId, moduleId);
        setCards((prev) =>
          (prev ?? [])
            .map((module) =>
              module?.id === moduleId ? cardFromApi(card) : module,
            )
            .filter((item): item is Card => Boolean(item)),
        );
      } catch {
        toast(t("profile.module_unavailable"), "error");
      }
    },
    [t, userId],
  );

  /** a card's stored module and whether it is in the hidden section; undefined for one not saved yet */
  const cardInfo = useStable(
    (key: string) => {
      const saved = storedMap.get(key);
      if (!saved) return undefined;
      return {
        type: saved.type,
        settings: saved.settings,
        hidden: isHidden(columns, key),
        empty: isEmptyModule(locateCard(cardsRef.current, key)),
      };
    },
    [columns, storedMap],
  );

  /**
   * Merges settings into a module and saves; the card reads its data again after the save. show
   * also moves it out of the hidden section in the same save (the setup of a module that asked).
   */
  const changeSettings = useStable(
    (key: string, settings: Record<string, unknown>, show = false) => {
      let current = columnsRef.current;
      if (!current) return;
      pendingOverrides.current.set(key, {
        ...pendingOverrides.current.get(key),
        ...settings,
      });
      // the setup of a module waiting where it was dropped: shown, it saves there; a pick too
      // short to show it sends it back to the hidden section with the pick
      const waiting = pendingDrop.current;
      if (waiting?.cardKey === key) {
        pendingDrop.current = null;
        if (!show) current = waiting.restore;
      }
      const target =
        show && isHidden(current, key)
          ? (flipSection(current, key) ?? current)
          : current;
      saveColumns(target);
    },
    [saveColumns],
  );

  /** moves a card to the hidden section of its column, or back to the profile */
  const switchHidden = useStable(
    (key: string) => {
      const current = columnsRef.current;
      if (!current) return;
      const hidden = isHidden(current, key);
      const savedCard = storedRef.current.get(key);
      const configurable =
        savedCard !== undefined && pickerType(savedCard.type);
      if (hidden && isEmptyModule(cardOf(key)) && !configurable) return;

      const moved = flipSection(current, key);
      if (moved) saveColumns(moved);
    },
    [cardOf, saveColumns],
  );

  /** the setup request was answered (picked, or the picker closed) */
  const clearSetup = useStable(() => setSetupKey(null), []);

  /**
   * A picker closed. A module still waiting for its setup where it was dropped (nothing was
   * picked) goes back to where it was before the drop; the cards glide there.
   */
  const cancelPendingSetup = useStable(() => {
    const waiting = pendingDrop.current;
    if (!waiting) return;
    pendingDrop.current = null;
    setColumns(waiting.restore.map((column) => [...column]));
  }, []);

  return {
    status: phase,
    identity: profileIdentity,
    friends: friendSummary,
    incomingRequests: requestCount,
    modules: cards,
    layout: columns,
    setupRequest: setupKey,
    clearSetupRequest: clearSetup,
    cancelSetup: cancelPendingSetup,
    saveLayout: saveColumns,
    retryModule: reloadCard,
    moduleInfo: cardInfo,
    updateSettings: changeSettings,
    toggleHidden: switchHidden,
    reload: loadProfile,
    retryLoad: retryLoading,
  };
}
