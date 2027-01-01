import { create as makeStore } from "zustand";
import {
  persist as persistStore,
  createJSONStorage as jsonStorage,
} from "zustand/middleware";
import { debouncedStorage as debounced } from "@/shared/utils/storage";
import {
  DEFAULT_DISCORD_SETTINGS as BASE_RPC_SETTINGS,
  type DiscordRpcSettings as RpcPrefs,
  type DiscordStatusDisplayType as DisplayKind,
} from "../contracts";

interface DiscordSettingsState extends RpcPrefs {
  setEnabled: (enabled: boolean) => void;
  setStatusDisplayType: (statusDisplayType: DisplayKind) => void;
  setShowArtwork: (showArtwork: boolean) => void;
  setShowArtistSmallImage: (showArtistSmallImage: boolean) => void;
  setShowTime: (showTime: boolean) => void;
  setShowPaused: (showPaused: boolean) => void;
  setShowButton: (showButton: boolean) => void;
  setShowDownloadButton: (showDownloadButton: boolean) => void;
  setShowProfileLink: (showProfileLink: boolean) => void;
  setShowIdle: (showIdle: boolean) => void;
}

const DISPLAY_MODES: readonly DisplayKind[] = [
  "artist",
  "title",
  "artist_title",
  "title_artist",
  "app",
];

/** just the persisted rpc settings, without the store setter functions */
export function discordRpcSettingsOf(source: RpcPrefs): RpcPrefs {
  return {
    enabled: source.enabled,
    statusDisplayType: source.statusDisplayType,
    showArtwork: source.showArtwork,
    showArtistSmallImage: source.showArtistSmallImage,
    showTime: source.showTime,
    showPaused: source.showPaused,
    showButton: source.showButton,
    showDownloadButton: source.showDownloadButton,
    showProfileLink: source.showProfileLink,
    showIdle: source.showIdle,
  };
}

function sendSettingsPatch(patch: Partial<RpcPrefs>): void {
  if (typeof window === "undefined") return;
  window.airElectron?.discordUpdateSettings?.(patch);
}

/** drops stored values that are missing or of the wrong shape, then applies the button rules */
function repairPersisted(state: DiscordSettingsState | undefined): void {
  if (!state) return;
  const fallback = BASE_RPC_SETTINGS;

  if (!DISPLAY_MODES.includes(state.statusDisplayType)) {
    state.setStatusDisplayType(fallback.statusDisplayType);
  }

  const checks: [boolean, boolean, (next: boolean) => void][] = [
    [state.enabled, fallback.enabled, state.setEnabled],
    [state.showArtwork, fallback.showArtwork, state.setShowArtwork],
    [
      state.showArtistSmallImage,
      fallback.showArtistSmallImage,
      state.setShowArtistSmallImage,
    ],
    [state.showTime, fallback.showTime, state.setShowTime],
    [state.showPaused, fallback.showPaused, state.setShowPaused],
    [state.showButton, fallback.showButton, state.setShowButton],
    [
      state.showDownloadButton,
      fallback.showDownloadButton,
      state.setShowDownloadButton,
    ],
    [state.showProfileLink, fallback.showProfileLink, state.setShowProfileLink],
    [state.showIdle, fallback.showIdle, state.setShowIdle],
  ];
  for (const [stored, defaultValue, apply] of checks) {
    if (typeof stored !== "boolean") apply(defaultValue);
  }

  // discord allows only two buttons, and the profile link and download button take the last slot
  if (state.showButton && state.showProfileLink && state.showDownloadButton) {
    state.setShowDownloadButton(false);
  }
}

export const useDiscordSettingsStore = makeStore<DiscordSettingsState>()(
  persistStore(
    (set) => {
      const commit = <K extends keyof RpcPrefs>(key: K, value: RpcPrefs[K]) => {
        set({ [key]: value } as Partial<DiscordSettingsState>);
        sendSettingsPatch({ [key]: value } as Partial<RpcPrefs>);
      };

      return {
        ...BASE_RPC_SETTINGS,
        setEnabled: (enabled) => commit("enabled", enabled),
        setStatusDisplayType: (statusDisplayType) =>
          commit("statusDisplayType", statusDisplayType),
        setShowArtwork: (showArtwork) => commit("showArtwork", showArtwork),
        setShowArtistSmallImage: (showArtistSmallImage) =>
          commit("showArtistSmallImage", showArtistSmallImage),
        setShowTime: (showTime) => commit("showTime", showTime),
        setShowPaused: (showPaused) => commit("showPaused", showPaused),
        setShowButton: (showButton) => commit("showButton", showButton),
        setShowDownloadButton: (showDownloadButton) =>
          commit("showDownloadButton", showDownloadButton),
        setShowProfileLink: (showProfileLink) =>
          commit("showProfileLink", showProfileLink),
        setShowIdle: (showIdle) => commit("showIdle", showIdle),
      };
    },
    {
      name: "air_discord_settings_v1",
      storage: jsonStorage(() => debounced),
      partialize: (state): RpcPrefs => discordRpcSettingsOf(state),
      onRehydrateStorage: () => repairPersisted,
    },
  ),
);
