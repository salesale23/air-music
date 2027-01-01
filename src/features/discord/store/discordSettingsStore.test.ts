import { describe, it, expect, beforeEach, vi } from "vitest";
import { useDiscordSettingsStore } from "./discordSettingsStore";

const state = () => useDiscordSettingsStore.getState();

const formats = ["title", "artist_title", "title_artist", "app"] as const;

const toggles = [
  (v: boolean) => state().setShowTime(v),
  (v: boolean) => state().setShowArtistSmallImage(v),
  (v: boolean) => state().setShowPaused(v),
  (v: boolean) => state().setShowButton(v),
  (v: boolean) => state().setShowDownloadButton(v),
  (v: boolean) => state().setShowArtwork(v),
];

const readToggles = () => {
  const s = state();
  return [
    s.showTime,
    s.showArtistSmallImage,
    s.showPaused,
    s.showButton,
    s.showDownloadButton,
    s.showArtwork,
  ];
};

describe("discordSettingsStore", () => {
  beforeEach(() => {
    const store = state();
    store.setEnabled(true);
    store.setStatusDisplayType("artist");
    for (const toggle of toggles) toggle(true);
  });

  it("initializes with expected default values", () => {
    const current = state();
    expect(current.enabled).toBe(true);
    expect(current.statusDisplayType).toBe("artist");
    expect(readToggles()).toEqual([true, true, true, true, true, true]);
  });

  it("updates status display format", () => {
    for (const format of formats) {
      state().setStatusDisplayType(format);
      expect(state().statusDisplayType).toBe(format);
    }
  });

  it("updates individual toggle flags", () => {
    toggles.forEach((toggle, index) => {
      toggle(false);
      expect(readToggles()[index]).toBe(false);
    });
    state().setEnabled(false);
    expect(state().enabled).toBe(false);
  });

  it("notifies Electron bridge when settings change", () => {
    const notifySpy = vi.fn();
    (window as any).airElectron = {
      discordUpdateSettings: notifySpy,
    };
    state().setShowTime(true);
    expect(notifySpy).toHaveBeenCalledWith({ showTime: true });
  });
});
