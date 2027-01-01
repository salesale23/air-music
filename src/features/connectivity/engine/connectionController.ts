import { showToast } from "@/shared/ui/Toast";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { useConnectionStatusStore } from "../store/connectionStatusStore";
import {
  setConnectivityHooks,
  useConnectivityStore,
} from "../store/connectivityStore";
import { issueGroup, type ConnectionIssue } from "../lib/classify";

const TIMING = {
  startupDelayMs: 8_000,
  onlineSettleMs: 1_500,
  youtubeRecheckGapMs: 10 * 60_000,
  issuePollMs: 25_000,
} as const;

const STATUS_TOAST_ID = "connection-status";

let issuePoll: ReturnType<typeof setInterval> | null = null;
let started = false;

function t(key: string, params?: Record<string, string | number>): string {
  return createTranslatorSync(getStoredLocale())(key, params);
}

function announceBack(previous: ConnectionIssue): void {
  const youtube = issueGroup(previous) === "youtube";
  showToast(
    t(youtube ? "offline.youtube_back_title" : "offline.back_online_title"),
    "success",
    {
      id: STATUS_TOAST_ID,
      description: t(
        youtube ? "offline.youtube_back_desc" : "offline.back_online_desc",
      ),
    },
  );
}

function announceDegraded(): void {
  showToast(t("connectivity.degraded_toast_title"), "info", {
    id: STATUS_TOAST_ID,
    description: t("connectivity.degraded_toast_desc"),
    action: {
      label: t("connectivity.degraded_toast_action"),
      onClick: () => useConnectionStatusStore.getState().openModal(),
    },
  });
}

function applyDetectedIssue(issue: ConnectionIssue): void {
  const store = useConnectionStatusStore.getState();
  if (issue === "api_degraded") {
    const firstTime = store.presentIssue(issue, { autoOpenModal: false });
    if (firstTime) announceDegraded();
    return;
  }
  store.presentIssue(issue, { autoOpenModal: true });
}

export function noteYoutubeTrouble(
  kind: "failed" | "refused" = "failed",
): void {
  if (kind === "refused") {
    applyDetectedIssue("youtube_refused");
    return;
  }

  const state = useConnectionStatusStore.getState();
  const alreadyBlocking =
    state.activeIssue === "isp_blocked_all" ||
    state.activeIssue === "youtube_blocked";
  const checkedTooSoon =
    state.checkedAt !== null &&
    Date.now() - state.checkedAt < TIMING.youtubeRecheckGapMs;
  if (state.checking || alreadyBlocking || checkedTooSoon) return;

  void state.check({ includeStatus: false }).then((detected) => {
    if (detected === "youtube_blocked" || detected === "isp_blocked_all") {
      applyDetectedIssue(detected);
    }
  });
}

export async function retryConnection(): Promise<boolean> {
  const store = useConnectionStatusStore.getState();
  const previous = store.activeIssue;
  if (previous === null) return true;
  if (previous === "youtube_refused") {
    store.clearIssue();
    return true;
  }

  const detected = await store.check({ includeStatus: true });
  if (detected === null) {
    useConnectionStatusStore.getState().clearIssue();
    useConnectivityStore.getState().reset();
    announceBack(previous);
    return true;
  }
  if (detected !== previous) applyDetectedIssue(detected);
  return false;
}

function stopIssuePoll(): void {
  if (issuePoll === null) return;
  clearInterval(issuePoll);
  issuePoll = null;
}

/** a refused YouTube embed clears itself, every other issue is polled until it resolves */
function needsPolling(issue: ConnectionIssue | null): boolean {
  return issue !== null && issue !== "youtube_refused";
}

function syncIssuePoll(): void {
  const { activeIssue } = useConnectionStatusStore.getState();
  if (!needsPolling(activeIssue)) {
    stopIssuePoll();
    return;
  }
  if (issuePoll !== null) return;

  issuePoll = setInterval(() => {
    if (useConnectionStatusStore.getState().checking) return;
    void retryConnection().then((resolved) => {
      if (resolved) stopIssuePoll();
    });
  }, TIMING.issuePollMs);
}

export function initConnectivity(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  useConnectionStatusStore.subscribe((state, previous) => {
    if (state.activeIssue !== previous.activeIssue) syncIssuePoll();
  });

  setConnectivityHooks({
    suppress: () => useConnectionStatusStore.getState().activeIssue !== null,
    onTrip: async () => {
      const detected = await useConnectionStatusStore
        .getState()
        .check({ includeStatus: true, hasRecentApiFailures: true });
      if (detected) applyDetectedIssue(detected);
      return "handled";
    },
  });

  window.addEventListener("offline", () => {
    applyDetectedIssue("offline");
  });

  window.addEventListener("online", () => {
    const { activeIssue } = useConnectionStatusStore.getState();
    if (activeIssue !== "offline") return;
    setTimeout(() => void retryConnection(), TIMING.onlineSettleMs);
  });

  if (!navigator.onLine) {
    applyDetectedIssue("offline");
    return;
  }

  setTimeout(() => {
    void useConnectionStatusStore
      .getState()
      .check({ includeStatus: true })
      .then((detected) => {
        if (detected) applyDetectedIssue(detected);
      });
  }, TIMING.startupDelayMs);
}
