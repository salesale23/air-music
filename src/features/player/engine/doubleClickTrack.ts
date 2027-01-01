import type { Track } from "@/shared/types";
import type { TrackDoubleClickBehavior } from "../store/playerStore";
import { playerEngine } from "./playerEngine";

type ToastExtras = { description?: string };

type TrackToast = (
  text: string,
  variant?: "checkmark",
  options?: ToastExtras,
) => void;

type BehaviorAction = {
  enqueue: (track: Track) => void;
  labelKey: string;
};

const ACTIONS: Partial<Record<TrackDoubleClickBehavior, BehaviorAction>> = {
  next: {
    enqueue: (track) => playerEngine.playNext(track),
    labelKey: "common.play_next",
  },
  queue: {
    enqueue: (track) => playerEngine.addToQueue(track),
    labelKey: "common.added_to_queue",
  },
};

function trackDescription(track: Track): string {
  const { title, artists } = track;
  return artists ? `${title} — ${artists}` : title;
}

/** Routes a double-click by the chosen behaviour: "next" plays next, "queue" queues, otherwise play. */
export function runTrackDoubleClick(
  mode: TrackDoubleClickBehavior,
  item: Track,
  playNow: (() => void) | undefined,
  notify: TrackToast,
  translate: (key: string) => string,
): void {
  const action = ACTIONS[mode];
  if (!action) {
    playNow?.();
    return;
  }
  action.enqueue(item);
  notify(translate(action.labelKey), "checkmark", {
    description: trackDescription(item),
  });
}
