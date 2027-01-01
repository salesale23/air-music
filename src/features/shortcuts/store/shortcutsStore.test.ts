import {
  beforeEach as beforeCase,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import { useShortcutsStore as shortcutStore } from "./shortcutsStore";
import { DEFAULT_SHORTCUTS as defaults } from "../types";
import { useOverlaySettingsStore as overlaySettings } from "@/features/overlay/store/overlaySettingsStore";

const current = () => shortcutStore.getState();
const win = window as any;
const VOLUME_UP = "volumeUp";
const VOLUME_DOWN = "volumeDown";
const CONTROL_SHIFT_UP = "Control+Shift+Up";
const LIKE_KEY = "quickLikeSong";
const TOGGLE_KEY = "toggleOverlay";
const PLAY_PAUSE = "playPause";
const CONTROL_ALT_P = "Control+Alt+P";
const NORMALIZED_UP = "Control+Shift+UP";
const N_KEY = "N";

suite("shortcutsStore", () => {
  beforeCase(() => {
    current().resetAll();
  });

  scenario("initializes with default shortcuts across all sections", () => {
    const state = current();
    check(state.global.toggleOverlay).toBe(defaults.global.toggleOverlay);
    check(state.global.quickLikeSong).toBe(defaults.global.quickLikeSong);
    check(state.mainApp.playPause).toBe("Space");
    check(state.mainApp.nextTrack).toBe("Control+Right");
    check(state.miniplayer.playPause).toBe("Space");
    check(state.miniplayer.likeTrack).toBe("L");
  });

  scenario("updates global shortcuts and normalizes them", () => {
    const settingsSpy = vi.fn();
    win.airElectron = { updateOverlaySettings: settingsSpy };

    current().setGlobalShortcut(LIKE_KEY, "Ctrl+Alt+L");
    check(current().global.quickLikeSong).toBe("Control+Alt+L");
    check(settingsSpy).toHaveBeenCalledWith(
      check.objectContaining({ likeShortcut: "Control+Alt+L" }),
    );

    current().setGlobalShortcut(TOGGLE_KEY, "Alt+Shift+Щ");
    check(current().global.toggleOverlay).toBe("Alt+Shift+O");
    check(overlaySettings.getState().shortcut).toBe("Alt+Shift+O");
  });

  scenario("updates main app and miniplayer shortcuts", () => {
    current().setMainAppShortcut(PLAY_PAUSE, "P");
    check(current().mainApp.playPause).toBe("P");

    current().setMiniplayerShortcut("nextTrack", "N");
    check(current().miniplayer.nextTrack).toBe("N");
  });

  scenario("resets individual shortcuts to default", () => {
    current().setMainAppShortcut(PLAY_PAUSE, "P");
    check(current().mainApp.playPause).toBe("P");

    current().resetShortcut("mainApp", PLAY_PAUSE);
    check(current().mainApp.playPause).toBe("Space");
  });

  scenario("resets an entire section to default", () => {
    current().setMiniplayerShortcut("nextTrack", "N");
    current().setMiniplayerShortcut("likeTrack", "H");

    current().resetSection("miniplayer");
    const miniplayer = current().miniplayer;
    check(miniplayer.nextTrack).toBe("]");
    check(miniplayer.likeTrack).toBe("L");
  });

  scenario("resets all shortcuts to defaults", () => {
    current().setGlobalShortcut(LIKE_KEY, "Alt+Shift+K");
    current().setMainAppShortcut("toggleMute", "X");
    current().setMiniplayerShortcut("likeTrack", "Y");

    current().resetAll();
    check(current().global.quickLikeSong).toBe("Alt+Shift+L");
    check(current().mainApp.toggleMute).toBe("M");
    check(current().miniplayer.likeTrack).toBe("L");
  });

  scenario(
    "toggles isRecording and notifies Electron to pause global shortcuts",
    () => {
      const pauseSpy = vi.fn();
      win.airElectron = { pauseOverlayShortcuts: pauseSpy };

      current().setIsRecording(true);
      check(current().isRecording).toBe(true);
      check(pauseSpy).toHaveBeenCalledWith(true);

      current().setIsRecording(false);
      check(current().isRecording).toBe(false);
      check(pauseSpy).toHaveBeenCalledWith(false);
    },
  );

  scenario(
    "binds and clears optional global shortcuts and sends them to electron",
    () => {
      const settingsSpy = vi.fn();
      win.airElectron = { updateOverlaySettings: settingsSpy };

      check(current().global.playPause).toBe("");

      current().setGlobalShortcut(PLAY_PAUSE, "Ctrl+Alt+P");
      check(current().global.playPause).toBe("Control+Alt+P");
      check(settingsSpy).toHaveBeenLastCalledWith(
        check.objectContaining({
          mediaShortcuts: check.objectContaining({
            playPause: CONTROL_ALT_P,
            nextTrack: "",
          }),
        }),
      );

      current().setGlobalShortcut(PLAY_PAUSE, "");
      check(current().global.playPause).toBe("");
      check(settingsSpy).toHaveBeenLastCalledWith(
        check.objectContaining({
          mediaShortcuts: check.objectContaining({ playPause: "" }),
        }),
      );
    },
  );

  scenario("picks up shortcuts another window saved", async () => {
    const key = "air_shortcuts_settings_v1";
    const stored = JSON.parse(localStorage.getItem(key) ?? "{}");
    stored.state.miniplayer.nextTrack = N_KEY;
    localStorage.setItem(key, JSON.stringify(stored));

    window.dispatchEvent(new StorageEvent("storage", { key }));
    await vi.waitFor(() => check(current().miniplayer.nextTrack).toBe("N"));
  });

  suite("global shortcut registration verdicts", () => {
    beforeCase(() => {
      win.airElectron = { updateOverlaySettings: vi.fn() };
      shortcutStore.setState({ globalStatus: {}, rejectedGlobal: null });
    });

    scenario(
      "reverts a freshly recorded bind the os refused and says why",
      () => {
        const store = current();
        store.commitGlobalShortcut(VOLUME_UP, CONTROL_SHIFT_UP);
        check(current().global.volumeUp).toBe("Control+Shift+UP");

        current().setGlobalStatus({ volumeUp: "taken" });

        const state = current();
        check(state.global.volumeUp).toBe("");
        check(state.rejectedGlobal).toEqual({
          action: VOLUME_UP,
          shortcut: NORMALIZED_UP,
          reason: "taken",
        });
      },
    );

    scenario("keeps a freshly recorded bind the os accepted", () => {
      current().commitGlobalShortcut(VOLUME_UP, CONTROL_SHIFT_UP);
      current().setGlobalStatus({ volumeUp: "ok" });
      current().setGlobalStatus({ volumeUp: "taken" });

      const state = current();
      check(state.global.volumeUp).toBe("Control+Shift+UP");
      check(state.rejectedGlobal).toBeNull();
    });

    scenario("ignores the stale verdict of the previous combo", () => {
      shortcutStore.setState({ globalStatus: { volumeUp: "taken" } });
      current().setGlobalShortcut(VOLUME_UP, CONTROL_SHIFT_UP);
      current().commitGlobalShortcut(VOLUME_UP, "Control+Alt+Up");

      current().setGlobalStatus({ volumeUp: "taken" });
      check(current().global.volumeUp).toBe("Control+Alt+UP");

      current().setGlobalStatus({});
      current().setGlobalStatus({ volumeUp: "ok" });
      const state = current();
      check(state.global.volumeUp).toBe("Control+Alt+UP");
      check(state.rejectedGlobal).toBeNull();
    });

    scenario("does not revert binds that were taken at startup", () => {
      current().setGlobalShortcut(VOLUME_DOWN, "Control+Shift+Down");
      current().setGlobalStatus({ volumeDown: "taken" });
      const state = current();
      check(state.global.volumeDown).toBe("Control+Shift+DOWN");
      check(state.globalStatus.volumeDown).toBe("taken");
    });
  });

  suite("volume hotkey settings", () => {
    scenario("accepts only the offered steps", () => {
      current().setVolumeStep(0.1);
      check(current().volumeStep).toBe(0.1);
      current().setVolumeStep(0.3 as never);
      check(current().volumeStep).toBe(0.1);
      current().setVolumeStep(0.05);
    });

    scenario("sends the hold behaviour to the main process", () => {
      const settingsSpy = vi.fn();
      win.airElectron = { updateOverlaySettings: settingsSpy };
      current().setVolumeHoldRepeats(false);
      check(settingsSpy).toHaveBeenCalledWith(
        check.objectContaining({ volumeHoldRepeats: false }),
      );
      current().setVolumeHoldRepeats(true);
    });
  });
});
