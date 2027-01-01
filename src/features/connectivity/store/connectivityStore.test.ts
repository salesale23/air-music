import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  setConnectivityHooks,
  useConnectivityStore,
} from "./connectivityStore";

vi.mock("../lib/diagnostics", () => ({
  runAllChecks: vi.fn().mockResolvedValue({ checks: [], main: null }),
  DIAG_ENDPOINTS: {
    api: "http://localhost:3000",
    covers: "http://localhost:3000",
    link: "http://localhost:3000",
  },
}));

const record = (method: string, path: string, latencyMs: number, count = 1) => {
  for (let i = 0; i < count; i++) {
    useConnectivityStore.getState().recordFailure({ method, path, latencyMs });
  }
  return useConnectivityStore.getState();
};

const ME = "/v1/me";

describe("connectivityStore trip logic", () => {
  beforeEach(() => {
    useConnectivityStore.getState().reset();
    vi.useFakeTimers();
  });

  it("trips the wall on 2 failures inside a minute", () => {
    expect(record("GET", ME, 5).tripped).toBe(false);
    const state = record("GET", ME, 5);
    expect(state.tripped).toBe(true);
    expect(state.visible).toBe(true);
    expect(state.failures).toHaveLength(2);
  });

  it("ignores track playback and lyrics failures without tripping", () => {
    record("POST", "/v1/tracks/trk_1/playback", 50);
    record("POST", "/v1/tracks/trk_2/playback", 50);
    record("POST", "/v1/tracks/trk_3/playback", 50);
    const state = record("GET", "/v1/tracks/trk_1/lyrics", 50);
    expect(state.tripped).toBe(false);
    expect(state.visible).toBe(false);
    expect(state.failures).toHaveLength(0);
  });

  it("lets old failures age out of the window", () => {
    record("GET", ME, 5);
    vi.advanceTimersByTime(61_000);
    expect(record("GET", ME, 5).tripped).toBe(false);
  });

  it("caps the failure log", () => {
    const state = record("GET", ME, 1, 30);
    expect(state.failures.length).toBeLessThanOrEqual(20);
  });
});

describe("connectivityStore hooks", () => {
  beforeEach(() => {
    useConnectivityStore.getState().reset();
  });

  it("ignores failures while suppressed", () => {
    setConnectivityHooks({ suppress: () => true, onTrip: vi.fn() });
    const state = record("GET", ME, 1, 5);
    expect(state.failures).toHaveLength(0);
    setConnectivityHooks(null);
  });

  it("keeps the wall hidden when the trip handler takes over", async () => {
    const onTrip = vi.fn().mockResolvedValue("handled");
    setConnectivityHooks({ suppress: () => false, onTrip });
    record("GET", ME, 1, 3);
    await vi.waitFor(() => expect(onTrip).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    const state = useConnectivityStore.getState();
    expect(state.visible).toBe(false);
    expect(state.tripped).toBe(false);
    setConnectivityHooks(null);
  });

  it("shows the wall when the trip handler asks for it", async () => {
    setConnectivityHooks({
      suppress: () => false,
      onTrip: vi.fn().mockResolvedValue("show"),
    });
    record("GET", ME, 1, 3);
    await vi.waitFor(() =>
      expect(useConnectivityStore.getState().visible).toBe(true),
    );
    setConnectivityHooks(null);
  });
});
