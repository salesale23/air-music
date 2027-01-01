import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AirElectronApi } from "@/../electron/preload";
import { useUpdaterStore } from "./updaterStore";

// the store only touches the updater part of the bridge
function installBridge(api: Partial<AirElectronApi>) {
  window.airElectron = api as AirElectronApi;
}

const current = () => useUpdaterStore.getState();
const VERSION = "0.1.28";
const NOTES = "New features and bug fixes";

describe("updaterStore", () => {
  beforeEach(() => {
    current().reset();
    vi.restoreAllMocks();
  });

  it("handles check for updates when update is available", async () => {
    installBridge({
      checkForUpdates: vi.fn().mockResolvedValue({
        available: true,
        version: VERSION,
        releaseNotes: NOTES,
      }),
    });

    await current().checkForUpdates();

    expect(current()).toMatchObject({
      status: "available",
      isDialogOpen: true,
      updateInfo: { version: VERSION, releaseNotes: NOTES },
    });
  });

  it("handles skipping an update", async () => {
    installBridge({
      checkForUpdates: vi.fn().mockResolvedValue({
        available: true,
        version: VERSION,
      }),
    });

    await current().checkForUpdates();
    expect(current().isDialogOpen).toBe(true);

    current().skipUpdate();
    expect([current().isDialogOpen, current().dismissedVersion]).toEqual([
      false,
      VERSION,
    ]);

    // checking again shouldn't pop open the dialog if already dismissed
    await current().checkForUpdates();
    expect(current().isDialogOpen).toBe(false);
  });

  it("initiates download and tracks status transitions", async () => {
    const downloadUpdate = vi.fn().mockResolvedValue({ success: true });
    installBridge({ downloadUpdate });

    useUpdaterStore.setState({
      status: "available",
      isDialogOpen: true,
      updateInfo: { version: VERSION },
    });

    await current().startDownload();

    expect(downloadUpdate).toHaveBeenCalledTimes(1);
    expect([current().status, current().isDialogOpen]).toEqual([
      "downloading",
      false,
    ]);
  });

  it("shows the error when installing fails", async () => {
    installBridge({
      quitAndInstall: vi.fn().mockRejectedValue(new Error("locked file")),
    });

    useUpdaterStore.setState({
      status: "downloaded",
      updateInfo: { version: VERSION },
    });

    await current().installUpdate();
    expect(current()).toMatchObject({
      status: "error",
      error: "locked file",
    });
  });
});
