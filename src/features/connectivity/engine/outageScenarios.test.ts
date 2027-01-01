// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { NetProbeResult as ProbeReport } from "../../../../electron/netprobe/types";

const toastSpy = vi.fn();

vi.mock("@/shared/ui/Toast", () => ({ showToast: toastSpy }));
vi.mock("@/languages", () => ({
  getStoredLocale() {
    return "en";
  },
  createTranslatorSync: () => (id: string) => id,
}));

const healthyProbe: ProbeReport = {
  internet: true,
  cloudflare: true,
  api: { ok: true, status: 200, failure: null },
  youtube: true,
  youtubeFailure: null,
  country: "DE",
  remoteStatus: { status: "operational" },
};

function probeVariant(patch: Partial<ProbeReport>): ProbeReport {
  return { ...healthyProbe, ...patch };
}

function installProbe(report: ProbeReport) {
  const probeMock = vi.fn(async () => report);
  Object.assign(window, { airElectron: { probeNetwork: probeMock } });
  return probeMock;
}

async function startEngine(report: ProbeReport) {
  vi.resetModules();
  const probeMock = installProbe(report);
  const statusApi = await import("../store/connectionStatusStore");
  const netStore = await import("../store/connectivityStore");
  const engine = await import("./connectionController");
  engine.initConnectivity();
  const readState = () => statusApi.useConnectionStatusStore.getState();
  return { probeMock, statusApi, netStore, engine, readState };
}

function settle() {
  return vi.advanceTimersByTimeAsync(8_500);
}

describe("connectivity scenarios", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toastSpy.mockReset();
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as { airElectron?: unknown }).airElectron;
  });

  it("Scenario 1: opens ISP-blocked modal once when Cloudflare/API and YouTube are reset", async () => {
    const { statusApi, readState } = await startEngine(
      probeVariant({
        cloudflare: false,
        api: { ok: false, failure: "reset" },
        youtube: false,
        youtubeFailure: "reset",
        country: null,
      }),
    );

    await settle();
    expect(readState().activeIssue).toBe("isp_blocked_all");
    expect(readState().modalOpen).toBe(true);

    // closing the modal keeps the issue around so the badge and muting persist
    readState().closeModal();
    expect(readState().modalOpen).toBe(false);
    expect(readState().activeIssue).toBe("isp_blocked_all");
    expect(statusApi.connectionToastsMuted()).toBe(true);
  });

  it("Scenario 2: opens YouTube-blocked modal once when API is healthy but YouTube DNS fails", async () => {
    const { readState } = await startEngine(
      probeVariant({
        youtube: false,
        youtubeFailure: "dns",
        country: "RU",
        remoteStatus: null,
      }),
    );

    await settle();
    expect(readState().activeIssue).toBe("youtube_blocked");
    expect(readState().modalOpen).toBe(true);
  });

  it("Scenario 3: shows one calm toast + sidebar badge (without auto-opening modal) on partial API degradation", async () => {
    const { readState, netStore } = await startEngine(healthyProbe);
    const failedCall = { method: "POST", path: "/v1/me/likes", status: 500 };

    netStore.recordConnectivityFailure({ ...failedCall, latencyMs: 120 });
    netStore.recordConnectivityFailure({ ...failedCall, latencyMs: 140 });

    await vi.waitFor(() =>
      expect(readState().activeIssue).toBe("api_degraded"),
    );
    expect(readState().modalOpen).toBe(false);
    expect(toastSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy.mock.calls[0]?.[0]).toBe(
      "connectivity.degraded_toast_title",
    );

    // tapping the sidebar badge brings the modal up
    readState().openModal();
    expect(readState().modalOpen).toBe(true);
  });

  it("Scenario 4: honors status.json outage even when /health responds 200, and clears on recovery", async () => {
    const { probeMock, readState, engine } = await startEngine(
      probeVariant({
        remoteStatus: {
          status: "outage",
          message: { ru: "Чиним базу" },
        },
      }),
    );

    await settle();
    const state = readState();
    expect(state.activeIssue).toBe("api_outage");
    expect(state.modalOpen).toBe(true);
    expect(state.youtubeReachable).toBe(true);
    expect(state.remoteMessage).toEqual({ ru: "Чиним базу" });

    // recover
    probeMock.mockResolvedValue(healthyProbe);

    const ok = await engine.retryConnection();
    expect(ok).toBe(true);
    expect(readState().activeIssue).toBeNull();
    expect(toastSpy).toHaveBeenCalledWith(
      "offline.back_online_title",
      "success",
      expect.any(Object),
    );
  });
});
