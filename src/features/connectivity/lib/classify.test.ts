import { describe, expect, it } from "vitest";
import { classifyConnectionIssue, type ConnectionProbe } from "./classify";

const healthy: ConnectionProbe = {
  deviceOnline: true,
  api: { ok: true, status: 200, failure: null },
  internet: true,
  cloudflare: true,
  youtube: true,
  youtubeFailure: null,
  country: "DE",
  remoteStatus: null,
};

const run = (
  patch: Partial<ConnectionProbe> = {},
  flags?: { hasRecentApiFailures: boolean },
) => classifyConnectionIssue({ ...healthy, ...patch }, flags);

describe("classifyConnectionIssue", () => {
  it("returns null when everything is reachable", () => {
    expect(run()).toBeNull();
  });

  it("Scenario 1: RF ISP blocks both Cloudflare/API and YouTube (ERR_CONNECTION_RESET / timeout)", () => {
    const results = (["reset", "timeout"] as const).map((failure) =>
      run({
        api: { ok: false, failure },
        cloudflare: false,
        youtube: false,
        youtubeFailure: failure,
        remoteStatus: { status: "operational" },
      }),
    );
    expect(results).toEqual(["isp_blocked_all", "isp_blocked_all"]);
  });

  it("Scenario 2: API works, but YouTube is blocked (reset or DNS)", () => {
    const results = (["reset", "dns"] as const).map((youtubeFailure) =>
      run({ youtube: false, youtubeFailure }),
    );
    expect(results).toEqual(["youtube_blocked", "youtube_blocked"]);
  });

  it("Scenario 3: API partially degraded (status.json=degraded or recent failures while /health OK)", () => {
    const results = [
      run({ remoteStatus: { status: "degraded" } }),
      run({}, { hasRecentApiFailures: true }),
    ];
    expect(results).toEqual(["api_degraded", "api_degraded"]);
  });

  it("Scenario 4: global API outage (status.json=outage even if /health=200, or 5xx)", () => {
    const results = [
      run({ remoteStatus: { status: "outage" } }),
      run({ api: { ok: false, status: 503, failure: "failed" } }),
      run({
        api: { ok: false, failure: "timeout" },
        cloudflare: true,
        youtube: true,
        remoteStatus: { status: "operational" },
      }),
    ];
    expect(results).toEqual(["api_outage", "api_outage", "api_outage"]);
  });

  it("returns offline only when device is offline or neutral internet checks all fail", () => {
    const results = [
      run({ deviceOnline: false }),
      run({
        api: { ok: false, failure: "failed" },
        internet: false,
        cloudflare: false,
        youtube: false,
      }),
    ];
    expect(results).toEqual(["offline", "offline"]);
  });
});
