import { create as makeStore } from "zustand";
import {
  completeYoutubeTvSignIn as completeTvSignIn,
  declineYoutubeSignIn as declineSignIn,
  isYoutubeSignedIn as isSignedIn,
  startYoutubeTvSignIn as startTvSignIn,
  YoutubeAuthError as AuthFailure,
  type TvDeviceCode as DeviceCode,
} from "@/shared/youtube";
import { isAbortError as isCancelled } from "@/shared/utils/abort";
import {
  playerRuntime as runtime,
  usePlayerStore as usePlayer,
} from "@/features/player";
import { announceYoutubeConnected as announceConnected } from "../lib/announceConnected";

type Phase = "requesting" | "waiting" | "error";
type Reason = "playback" | "manual";

export type SignInPhase = Phase;
export type SignInReason = Reason;

const LOG_START = "[Auth:youtube] starting sign-in (device flow)";
const LOG_TOKEN =
  "[Auth:youtube] token exchange complete, access token received";
const LOG_FAILED = "[Auth:youtube] sign-in failed:";

type SignInState = {
  open: boolean;
  phase: Phase;
  code: DeviceCode | null;
  error: string | null;
  reason: Reason;
  show: (reason?: Reason) => void;
  dismiss: () => void;
  retry: () => void;
};

/** the flow currently on screen, aborted when the notice closes or starts over */
let activeFlow: AbortController | null = null;

const resumePlayback = (): void => {
  const snapshot = usePlayer.getState();
  if (!snapshot.currentTrack) return;
  void runtime?.loadAndPlay(snapshot.currentTrack, snapshot.positionMs);
};

/** requests a tv code, waits for it to be approved, and asks for a new code if the old one expired */
async function waitForApproval(
  signal: AbortSignal,
  onCode: (code: DeviceCode) => void,
): Promise<void> {
  for (;;) {
    const code = await startTvSignIn(signal);
    onCode(code);
    try {
      await completeTvSignIn(code, signal);
      return;
    } catch (error) {
      const expired =
        error instanceof AuthFailure && error.code === "expired_token";
      if (!expired) throw error;
    }
  }
}

export const useYoutubeSignInStore = makeStore<SignInState>((set, get) => {
  const startFlow = async (): Promise<void> => {
    activeFlow?.abort();
    const flow = new AbortController();
    activeFlow = flow;
    set({
      phase: "requesting",
      code: null,
      error: null,
    });
    try {
      console.log(LOG_START);
      await waitForApproval(flow.signal, (code) => {
        set({ phase: "waiting", code });
      });
      console.log(LOG_TOKEN);
      void announceConnected();
      const { reason } = get();
      set({
        open: false,
        code: null,
        error: null,
      });
      if (reason === "playback") {
        resumePlayback();
      }
    } catch (err) {
      if (isCancelled(err, flow.signal)) return;
      console.error(LOG_FAILED, err);
      set({
        phase: "error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const hide = () => {
    activeFlow?.abort();
    activeFlow = null;
    set({
      open: false,
      code: null,
      error: null,
    });
  };

  return {
    open: false,
    phase: "requesting",
    code: null,
    error: null,
    reason: "playback",
    show: (reason = "playback") => {
      if (get().open || isSignedIn()) return;
      set({ open: true, reason });
      void startFlow();
    },
    dismiss: () => {
      const { reason } = get();
      hide();
      if (reason === "playback") {
        declineSignIn();
        resumePlayback();
      }
    },
    retry: () => {
      void startFlow();
    },
  };
});
