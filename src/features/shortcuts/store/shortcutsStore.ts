import { create as createStore } from "zustand";
import { createJSONStorage as jsonStorage, persist } from "zustand/middleware";
import * as shortcutTypes from "../types";
import * as shortcutMatcher from "../utils/shortcutMatching";
import {
  DEFAULT_VOLUME_STEP,
  isVolumeStep,
  type VolumeStep,
} from "../utils/volumeStep";
import { useOverlaySettingsStore as useOverlayStore } from "@/features/overlay/store/overlaySettingsStore";

type GlobalShortcutPhase = "ok" | "taken" | "invalid";
export type GlobalShortcutState = GlobalShortcutPhase;

type StatusByGlobalAction = Partial<
  Record<keyof shortcutTypes.GlobalShortcutsSettings, GlobalShortcutState>
>;
export type GlobalShortcutStatusMap = StatusByGlobalAction;

type RejectedReasonCode = Exclude<GlobalShortcutState, "ok">;

interface RejectedGlobalShortcutShape {
  action: keyof shortcutTypes.GlobalShortcutsSettings;
  shortcut: string;
  reason: RejectedReasonCode;
}
export type RejectedGlobalShortcut = RejectedGlobalShortcutShape;

type GlobalAction = keyof shortcutTypes.GlobalShortcutsSettings;
type MainAction = keyof shortcutTypes.MainAppShortcutsSettings;
type MiniAction = keyof shortcutTypes.MiniplayerShortcutsSettings;

interface PendingEditRecord {
  action: GlobalAction;
  prior: string;
  stamp: number;
  sawBlank: boolean;
}

/** How long after a global edit its registration registrationVerdict is still applied. */
const VERDICT_WINDOW_MS = 3_000;
export const GLOBAL_EDIT_VERDICT_WINDOW_MS = VERDICT_WINDOW_MS;

type VolumeStepValue = VolumeStep;
type HoldRepeatsFlag = boolean;
type GlobalStatusSnapshot = GlobalShortcutStatusMap;
type RejectedGlobalEntry = RejectedGlobalShortcut | null;
type VoidHandler = () => void;

interface ShortcutsStoreState extends shortcutTypes.ShortcutsSettings {
  isRecording: boolean;
  volumeStep: VolumeStepValue;
  volumeHoldRepeats: HoldRepeatsFlag;
  globalStatus: GlobalStatusSnapshot;
  rejectedGlobal: RejectedGlobalEntry;
  setIsRecording: (recordingFlag: boolean) => void;
  setVolumeStep: (nextStep: VolumeStep) => void;
  setVolumeHoldRepeats: (repeatHold: boolean) => void;
  setGlobalStatus: (nextStatus: GlobalShortcutStatusMap) => void;
  clearRejectedGlobal: VoidHandler;
  setGlobalShortcut: (action: GlobalAction, rawShortcut: string) => void;
  commitGlobalShortcut: (action: GlobalAction, rawShortcut: string) => void;
  setMainAppShortcut: (action: MainAction, rawShortcut: string) => void;
  setMiniplayerShortcut: (action: MiniAction, rawShortcut: string) => void;
  resetShortcut: (scope: shortcutTypes.ShortcutScope, action: string) => void;
  resetSection: (scope: shortcutTypes.ShortcutScope) => void;
  resetAll: () => void;
  restoreAll: (settings: shortcutTypes.ShortcutsSettings) => void;
}

const STORAGE_KEY = "air_shortcuts_settings_v1";
const INITIAL_VOLUME_STEP = DEFAULT_VOLUME_STEP;
const DEFAULT_HOLD_REPEATS = true;
const emptyRejectedGlobal: RejectedGlobalEntry = null;
const OPTIONAL_ACTIONS: ReadonlySet<string> = new Set(
  shortcutTypes.OPTIONAL_GLOBAL_ACTIONS,
);

let pendingEdit: PendingEditRecord | null = null;

function isOptionalAction(action: string): boolean {
  return OPTIONAL_ACTIONS.has(action);
}

function normalizeOrFallback(value: string, fallback: string): string {
  const canonical = shortcutMatcher.normalizeShortcutToEnglish(value);
  return canonical ? canonical : fallback;
}

/** Canonical value for a global action: optional actions may stay blank. */
function canonicalGlobalValue(action: GlobalAction, raw: string): string {
  const blank = typeof raw === "string" && raw.trim() === "";
  if (blank && isOptionalAction(action)) return "";
  return normalizeOrFallback(
    raw,
    shortcutTypes.DEFAULT_SHORTCUTS.global[action],
  );
}

function fillMissingShortcuts<T extends object>(
  defaultValues: T,
  storedValues: Partial<T> | undefined,
): T {
  const merged: Partial<T> = {};
  for (const key of Object.keys(defaultValues) as (keyof T)[]) {
    const stored = storedValues?.[key];
    merged[key] = stored === undefined ? defaultValues[key] : stored;
  }
  return { ...defaultValues, ...merged };
}

function optionalGlobalValues(
  globalSettings: shortcutTypes.GlobalShortcutsSettings,
): Record<shortcutTypes.OptionalGlobalAction, string> {
  const values = {} as Record<shortcutTypes.OptionalGlobalAction, string>;
  for (const action of shortcutTypes.OPTIONAL_GLOBAL_ACTIONS) {
    values[action] = globalSettings[action];
  }
  return values;
}

function pushGlobalShortcuts(
  globalSettings: shortcutTypes.GlobalShortcutsSettings,
  holdRepeatsOverride?: boolean,
): void {
  if (typeof window === "undefined") return;
  const bridge = window.airElectron;
  if (!bridge?.updateOverlaySettings) return;

  const payload = {
    shortcut: globalSettings.toggleOverlay,
    likeShortcut: globalSettings.quickLikeSong,
    mediaShortcuts: optionalGlobalValues(globalSettings),
  };
  if (holdRepeatsOverride !== undefined) {
    bridge.updateOverlaySettings({
      ...payload,
      volumeHoldRepeats: holdRepeatsOverride,
    });
    return;
  }
  bridge.updateOverlaySettings(payload);
}

function syncOverlayToggle(
  globalSettings: shortcutTypes.GlobalShortcutsSettings,
): void {
  useOverlayStore.setState({ shortcut: globalSettings.toggleOverlay });
}

function electronBridge() {
  return typeof window !== "undefined" ? window.airElectron : undefined;
}

export const useShortcutsStore = createStore<ShortcutsStoreState>()(
  persist(
    (set, get) => {
      // Stores a global section, tells Electron and mirrors the overlay toggle.
      const publishGlobal = (
        globalSettings: shortcutTypes.GlobalShortcutsSettings,
      ): void => {
        set({ global: globalSettings });
        pushGlobalShortcuts(globalSettings);
        syncOverlayToggle(globalSettings);
      };

      // Replaces every section in one update and republishes the global one.
      const replaceSections = (
        incomingSettings: shortcutTypes.ShortcutsSettings,
      ): void => {
        set({
          global: { ...incomingSettings.global },
          mainApp: { ...incomingSettings.mainApp },
          miniplayer: { ...incomingSettings.miniplayer },
        });
        pushGlobalShortcuts(incomingSettings.global);
        syncOverlayToggle(incomingSettings.global);
      };

      // Registration verdicts arrive asynchronously; ignore stale ones and
      // roll back a freshly recorded binding the OS refused.
      const applyVerdict = (status: GlobalShortcutStatusMap): void => {
        const pending = pendingEdit;
        if (!pending) return;
        const elapsed = Date.now() - pending.stamp;
        if (elapsed > VERDICT_WINDOW_MS) {
          pendingEdit = null;
          return;
        }
        const registrationVerdict = status[pending.action];
        if (!pending.sawBlank) {
          if (registrationVerdict === undefined) pending.sawBlank = true;
          return;
        }
        if (registrationVerdict === "ok") {
          pendingEdit = null;
          return;
        }
        if (
          registrationVerdict !== "taken" &&
          registrationVerdict !== "invalid"
        )
          return;
        pendingEdit = null;
        const { action, prior } = pending;
        set({
          rejectedGlobal: {
            action,
            shortcut: get().global[action],
            reason: registrationVerdict,
          },
        });
        get().setGlobalShortcut(action, prior);
      };

      return {
        ...shortcutTypes.DEFAULT_SHORTCUTS,
        isRecording: false,
        volumeStep: INITIAL_VOLUME_STEP,
        volumeHoldRepeats: DEFAULT_HOLD_REPEATS,
        globalStatus: {},
        rejectedGlobal: null,

        setVolumeStep: (step) => {
          if (!isVolumeStep(step)) return;
          set({ volumeStep: step });
        },

        setVolumeHoldRepeats: (holdValue) => {
          set({ volumeHoldRepeats: holdValue });
          pushGlobalShortcuts(get().global, holdValue);
        },

        setGlobalStatus: (statusMap) => {
          set({ globalStatus: statusMap });
          applyVerdict(statusMap);
        },

        clearRejectedGlobal: () => set({ rejectedGlobal: emptyRejectedGlobal }),

        commitGlobalShortcut: (actionKey, rawInput) => {
          const current = get().global;
          const priorValue = current[actionKey];
          const blank = rawInput.trim() === "";
          const next = blank
            ? ""
            : normalizeOrFallback(
                rawInput,
                shortcutTypes.DEFAULT_SHORTCUTS.global[actionKey],
              );
          if (next === priorValue) return;
          pendingEdit = next
            ? {
                action: actionKey,
                prior: priorValue,
                stamp: Date.now(),
                sawBlank: get().globalStatus[actionKey] === undefined,
              }
            : null;
          set({ rejectedGlobal: emptyRejectedGlobal });
          get().setGlobalShortcut(actionKey, rawInput);
        },

        setIsRecording: (recordingFlag) => {
          set({ isRecording: recordingFlag });
          electronBridge()?.pauseOverlayShortcuts?.(recordingFlag);
        },

        setGlobalShortcut: (actionKey, rawInput) => {
          const value = canonicalGlobalValue(actionKey, rawInput);
          publishGlobal({ ...get().global, [actionKey]: value });
        },

        setMainAppShortcut: (actionKey, rawInput) => {
          const nextValue = normalizeOrFallback(
            rawInput,
            shortcutTypes.DEFAULT_SHORTCUTS.mainApp[actionKey],
          );
          set({ mainApp: { ...get().mainApp, [actionKey]: nextValue } });
        },

        setMiniplayerShortcut: (actionKey, rawInput) => {
          const nextValue = normalizeOrFallback(
            rawInput,
            shortcutTypes.DEFAULT_SHORTCUTS.miniplayer[actionKey],
          );
          set({ miniplayer: { ...get().miniplayer, [actionKey]: nextValue } });
        },

        resetShortcut: (scopeKey, actionName) => {
          if (scopeKey === "global") {
            if (!(actionName in shortcutTypes.DEFAULT_SHORTCUTS.global)) return;
            const key = actionName as GlobalAction;
            get().setGlobalShortcut(
              key,
              shortcutTypes.DEFAULT_SHORTCUTS.global[key],
            );
            return;
          }
          if (scopeKey === "mainApp") {
            if (!(actionName in shortcutTypes.DEFAULT_SHORTCUTS.mainApp))
              return;
            const key = actionName as MainAction;
            get().setMainAppShortcut(
              key,
              shortcutTypes.DEFAULT_SHORTCUTS.mainApp[key],
            );
            return;
          }
          if (!(actionName in shortcutTypes.DEFAULT_SHORTCUTS.miniplayer))
            return;
          const key = actionName as MiniAction;
          get().setMiniplayerShortcut(
            key,
            shortcutTypes.DEFAULT_SHORTCUTS.miniplayer[key],
          );
        },

        resetSection: (scope) => {
          if (scope === "global") {
            publishGlobal({ ...shortcutTypes.DEFAULT_SHORTCUTS.global });
            return;
          }
          if (scope === "mainApp") {
            set({ mainApp: { ...shortcutTypes.DEFAULT_SHORTCUTS.mainApp } });
            return;
          }
          if (scope !== "miniplayer") return;
          set({
            miniplayer: { ...shortcutTypes.DEFAULT_SHORTCUTS.miniplayer },
          });
        },

        resetAll: () => replaceSections(shortcutTypes.DEFAULT_SHORTCUTS),

        restoreAll: (settings) => replaceSections(settings),
      };
    },
    {
      name: STORAGE_KEY,
      storage: jsonStorage(() => localStorage),
      partialize: (snapshotState) => ({
        global: snapshotState.global,
        mainApp: snapshotState.mainApp,
        miniplayer: snapshotState.miniplayer,
        volumeStep: snapshotState.volumeStep,
        volumeHoldRepeats: snapshotState.volumeHoldRepeats,
      }),
      onRehydrateStorage: () => (rehydratedState) => {
        if (!rehydratedState) return;

        // Older saved rehydratedState may predate actions added since; fill those in.
        const defaultValues = shortcutTypes.DEFAULT_SHORTCUTS;
        rehydratedState.global = fillMissingShortcuts(
          defaultValues.global,
          rehydratedState.global,
        );
        rehydratedState.mainApp = fillMissingShortcuts(
          defaultValues.mainApp,
          rehydratedState.mainApp,
        );
        rehydratedState.miniplayer = fillMissingShortcuts(
          defaultValues.miniplayer,
          rehydratedState.miniplayer,
        );

        // Canonicalize every rehydrated accelerator.
        for (const action of Object.keys(
          rehydratedState.global,
        ) as GlobalAction[]) {
          const value = rehydratedState.global[action];
          rehydratedState.global[action] = canonicalGlobalValue(action, value);
        }
        for (const action of Object.keys(
          rehydratedState.mainApp,
        ) as MainAction[]) {
          const value = rehydratedState.mainApp[action];
          rehydratedState.mainApp[action] = normalizeOrFallback(
            value,
            defaultValues.mainApp[action],
          );
        }
        for (const action of Object.keys(
          rehydratedState.miniplayer,
        ) as MiniAction[]) {
          const value = rehydratedState.miniplayer[action];
          rehydratedState.miniplayer[action] = normalizeOrFallback(
            value,
            defaultValues.miniplayer[action],
          );
        }

        if (!isVolumeStep(rehydratedState.volumeStep)) {
          rehydratedState.volumeStep = INITIAL_VOLUME_STEP;
        }
        if (typeof rehydratedState.volumeHoldRepeats !== "boolean") {
          rehydratedState.volumeHoldRepeats = true;
        }

        pushGlobalShortcuts(
          rehydratedState.global,
          rehydratedState.volumeHoldRepeats,
        );
      },
    },
  ),
);

/** Starts listening for global-hotkey registration verdicts from Electron. */
export const subscribeToGlobalShortcutStatus = (): (() => void) => {
  const bridge = electronBridge();
  if (!bridge?.onShortcutStatus) return () => {};

  const applyStatus = (statusPayload: Record<string, string>): void => {
    const nextStatus = statusPayload as GlobalShortcutStatusMap;
    useShortcutsStore.getState().setGlobalStatus(nextStatus);
  };
  const stop = bridge.onShortcutStatus(applyStatus);
  bridge.syncGlobalHotkeys?.();
  const pendingStatus = bridge.getShortcutStatus?.();
  if (pendingStatus) {
    void pendingStatus
      .then((registryStatus) => {
        if (registryStatus) applyStatus(registryStatus);
      })
      .catch(() => undefined);
  }
  return stop;
};

const hasBrowserWindow = typeof window !== "undefined";
if (hasBrowserWindow) {
  window.addEventListener("storage", (storageEvent) => {
    if (storageEvent.key !== STORAGE_KEY) return;
    const persistedStore = useShortcutsStore.persist;
    void persistedStore.rehydrate();
  });
}
