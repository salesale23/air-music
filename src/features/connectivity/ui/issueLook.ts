import {
  ForbidCircleLine,
  ServerLine,
  WifiOffLine,
  YoutubeLine,
} from "@mingcute/react";
import type { ConnectionIssue } from "../lib/classify";

export type IssueTone = "neutral" | "warning" | "danger";

interface IssueVisual {
  Icon: typeof ServerLine;
  tone: IssueTone;
}

const visual = (Icon: typeof ServerLine, tone: IssueTone): IssueVisual => ({
  Icon,
  tone,
});

const ISSUE_LOOKS: Record<ConnectionIssue, IssueVisual> = {
  offline: visual(WifiOffLine, "neutral"),
  isp_blocked_all: visual(ForbidCircleLine, "danger"),
  youtube_blocked: visual(YoutubeLine, "danger"),
  youtube_refused: visual(YoutubeLine, "danger"),
  api_degraded: visual(ServerLine, "warning"),
  api_outage: visual(ServerLine, "danger"),
};

/** one icon and tone per issue, for the sidebar badge */
export function issueLook(issue: ConnectionIssue): IssueVisual {
  return ISSUE_LOOKS[issue];
}

/** the badge's status dot */
export const TONE_DOT: Record<IssueTone, string> = {
  neutral: "bg-text-tertiary",
  warning: "bg-amber-500 dark:bg-amber-400",
  danger: "bg-red-500 dark:bg-red-400",
};
