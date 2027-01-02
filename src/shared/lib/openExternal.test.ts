// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { openExternalUrl } from "./openExternal";

describe("openExternalUrl", () => {
  afterEach(() => {
    delete window.airElectron;
    vi.restoreAllMocks();
  });

  it("asks the native bridge to open the link in the default browser", () => {
    const openExternal = vi.fn().mockResolvedValue(true);
    window.airElectron = { openExternal } as unknown as Window["airElectron"];
    const fallback = vi.spyOn(window, "open").mockImplementation(() => null);

    openExternalUrl("  https://yt.be/activate  ");

    expect(openExternal).toHaveBeenCalledWith("https://yt.be/activate");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("falls back to window.open when no native bridge is present", () => {
    const fallback = vi.spyOn(window, "open").mockImplementation(() => null);

    openExternalUrl("https://discord.gg/Wj4vgmwNWB");

    expect(fallback).toHaveBeenCalledWith(
      "https://discord.gg/Wj4vgmwNWB",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("ignores empty links", () => {
    const fallback = vi.spyOn(window, "open").mockImplementation(() => null);

    openExternalUrl("   ");

    expect(fallback).not.toHaveBeenCalled();
  });
});
