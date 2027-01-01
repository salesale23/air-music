import type {
  NetFailureKind,
  RemoteStatusFeed,
} from "../../../../electron/netprobe/types";

export type ConnectionIssue =
  | "isp_blocked_all"
  | "youtube_blocked"
  | "youtube_refused"
  | "api_degraded"
  | "api_outage"
  | "offline";

export type IssueGroup =
  "isp_blocked" | "youtube" | "api_degraded" | "api_outage" | "offline";

export interface ConnectionProbe {
  deviceOnline: boolean;
  api: {
    ok: boolean;
    status?: number;
    failure?: NetFailureKind | null;
  };
  internet: boolean | null;
  cloudflare: boolean | null;
  youtube: boolean | null;
  youtubeFailure?: NetFailureKind | null;
  country: string | null;
  remoteStatus: RemoteStatusFeed | null;
}

export interface ClassifyOptions {
  hasRecentApiFailures?: boolean;
  /** Air is using its built-in local library (loopback/no backend): a missing
   * local API is expected, never an outage banner. */
  localOnly?: boolean;
}

/** how an issue should be read: which banner it belongs to and who owns it */
interface IssueProfile {
  group: IssueGroup;
  /** the fault is on the service's side, not the listener's network */
  ours: boolean;
  /** the listener's network is filtering or refusing traffic */
  blocked: boolean;
}

const PROFILES: Record<ConnectionIssue, IssueProfile> = {
  isp_blocked_all: { group: "isp_blocked", ours: false, blocked: true },
  youtube_blocked: { group: "youtube", ours: false, blocked: true },
  youtube_refused: { group: "youtube", ours: false, blocked: true },
  api_degraded: { group: "api_degraded", ours: true, blocked: false },
  api_outage: { group: "api_outage", ours: true, blocked: false },
  offline: { group: "offline", ours: false, blocked: false },
};

export function issueGroup(issue: ConnectionIssue): IssueGroup {
  return PROFILES[issue].group;
}

export function isOurSideIssue(issue: ConnectionIssue): boolean {
  return PROFILES[issue].ours;
}

export function isBlockIssue(issue: ConnectionIssue): boolean {
  return PROFILES[issue].blocked;
}

/** reset and dns failures are the fingerprints of traffic filtering (DPI) */
const FILTERED_KINDS: ReadonlySet<NetFailureKind> = new Set(["reset", "dns"]);

/** the request died in a way filters cause, or a neutral site is unreachable */
function looksFiltered(probe: ConnectionProbe): boolean {
  const { failure } = probe.api;
  return (
    (failure != null && FILTERED_KINDS.has(failure)) ||
    probe.cloudflare === false ||
    probe.youtube === false
  );
}

/** YouTube is unreachable although the rest of the internet clearly works */
function youtubeOnlyBlock(probe: ConnectionProbe): "youtube_blocked" | null {
  return probe.youtube === false && probe.internet === true
    ? "youtube_blocked"
    : null;
}

/** local-library mode: only the device's own signals count, never the API */
function classifyLocalOnly(probe: ConnectionProbe): ConnectionIssue | null {
  if (!probe.deviceOnline) return "offline";
  return youtubeOnlyBlock(probe);
}

export function classifyConnectionIssue(
  probe: ConnectionProbe,
  options: ClassifyOptions = {},
): ConnectionIssue | null {
  if (options.localOnly) return classifyLocalOnly(probe);

  const remote = probe.remoteStatus?.status ?? null;

  // the status feed knows about an outage even when /health still answers 200
  if (remote === "outage") return "api_outage";

  const noConnection =
    !probe.deviceOnline || (!probe.api.ok && probe.internet === false);
  if (noConnection) return "offline";

  if (!probe.api.ok) {
    const status = probe.api.status;
    // an explicit 5xx proves packets reached the server: the fault is ours
    if (typeof status === "number" && status >= 500) return "api_outage";
    // nothing came back at all: filtered traffic looks different from a dead server
    return looksFiltered(probe) ? "isp_blocked_all" : "api_outage";
  }

  // the API answers, so at most it is degraded (feed says so or 5xx burst happened)
  if (remote === "degraded" || options.hasRecentApiFailures) {
    return "api_degraded";
  }

  // API fits fine, only YouTube is blocked or unreachable
  return youtubeOnlyBlock(probe);
}
