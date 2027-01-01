import { create } from "zustand";
import { isLocalOnlyBaseUrl } from "@/shared/api/baseUrl";
import { probeConnection } from "../lib/probe";
import {
  classifyConnectionIssue,
  issueGroup,
  type ConnectionIssue,
  type IssueGroup,
} from "../lib/classify";

/** lower number = more specific: a narrow issue is not replaced by a broader one */
const GROUP_PRIORITY: Record<IssueGroup, number> = {
  youtube: 0,
  api_degraded: 1,
  isp_blocked: 2,
  api_outage: 3,
  offline: 4,
};

export interface CheckConnectionOptions {
  includeStatus?: boolean;
  hasRecentApiFailures?: boolean;
}

export interface PresentIssueOptions {
  /** If true, opens the modal automatically (once per issue group). */
  autoOpenModal?: boolean;
}

interface ConnectionStatusState {
  activeIssue: ConnectionIssue | null;
  modalOpen: boolean;
  youtubeReachable: boolean;
  country: string | null;
  remoteMessage: Record<string, string> | null;
  checking: boolean;
  checkedAt: number | null;
  shownGroups: IssueGroup[];
  check: (options?: CheckConnectionOptions) => Promise<ConnectionIssue | null>;
  presentIssue: (
    issue: ConnectionIssue,
    options?: PresentIssueOptions,
  ) => boolean;
  openModal: () => void;
  closeModal: () => void;
  clearIssue: () => void;
}

let inFlight: Promise<ConnectionIssue | null> | null = null;

export const useConnectionStatusStore = create<ConnectionStatusState>(
  (set, get) => ({
    activeIssue: null,
    modalOpen: false,
    youtubeReachable: true,
    country: null,
    remoteMessage: null,
    checking: false,
    checkedAt: null,
    shownGroups: [],

    check: (options = {}) => {
      if (inFlight) return inFlight;
      set({ checking: true });

      const run = async (): Promise<ConnectionIssue | null> => {
        try {
          const probe = await probeConnection({
            includeStatus: options.includeStatus,
          });
          const issue = classifyConnectionIssue(probe, {
            hasRecentApiFailures: options.hasRecentApiFailures,
            localOnly: isLocalOnlyBaseUrl(),
          });
          const previous = get();
          set({
            youtubeReachable: probe.youtube ?? previous.youtubeReachable,
            country: probe.country ?? previous.country,
            remoteMessage: probe.remoteStatus?.message ?? null,
            checkedAt: Date.now(),
          });
          return issue;
        } finally {
          inFlight = null;
          set({ checking: false });
        }
      };

      inFlight = run();
      return inFlight;
    },

    presentIssue: (issue, options = {}) => {
      const { activeIssue, shownGroups, modalOpen } = get();
      const group = issueGroup(issue);

      const outranked =
        activeIssue !== null &&
        GROUP_PRIORITY[issueGroup(activeIssue)] > GROUP_PRIORITY[group];
      if (outranked) return false;

      const firstOfGroup = !shownGroups.includes(group);
      const openNow = options.autoOpenModal === true && firstOfGroup;
      set({
        activeIssue: issue,
        modalOpen: openNow ? true : modalOpen,
        shownGroups: firstOfGroup ? [...shownGroups, group] : shownGroups,
      });

      return firstOfGroup;
    },

    openModal: () => {
      if (get().activeIssue) set({ modalOpen: true });
    },

    closeModal: () => set({ modalOpen: false }),

    clearIssue: () =>
      set({
        activeIssue: null,
        modalOpen: false,
        remoteMessage: null,
      }),
  }),
);

export function connectionToastsMuted(): boolean {
  return useConnectionStatusStore.getState().activeIssue !== null;
}
