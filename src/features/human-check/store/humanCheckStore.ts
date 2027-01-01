import { create as makeStore } from "zustand";
import {
  setHumanCheckPrompt as registerPrompt,
  type HumanCheckAction,
  type HumanCheckRequest as CheckRequest,
} from "@/shared/api";

type CheckPhase = "loading" | "ready" | "expired" | "error";

export type HumanCheckPhase = CheckPhase;

type CheckState = {
  request: CheckRequest | null;
  phase: CheckPhase;
  attempt: number;
  open: (request: CheckRequest) => Promise<string | null>;
  setPhase: (phase: CheckPhase) => void;
  solve: (value: string) => void;
  retry: () => void;
  cancel: () => void;
};

/** resolves the promise handed out by the check currently on screen */
let pendingResolve: ((token: string | null) => void) | null = null;

function resolvePending(token: string | null): void {
  const resolve = pendingResolve;
  pendingResolve = null;
  resolve?.(token);
}

export const useHumanCheckStore = makeStore<CheckState>((set) => ({
  request: null,
  phase: "loading",
  attempt: 0,

  open: (req) => {
    // a check that never finished counts as skipped
    resolvePending(null);
    set((s) => ({ request: req, phase: "loading", attempt: s.attempt + 1 }));
    return new Promise<string | null>((resolve) => {
      pendingResolve = resolve;
    });
  },

  setPhase: (nextPhase) => set({ phase: nextPhase }),

  solve: (token) => {
    set({ request: null });
    resolvePending(token);
  },

  retry: () => set((s) => ({ phase: "loading", attempt: s.attempt + 1 })),

  cancel: () => {
    set({ request: null });
    resolvePending(null);
  },
}));

registerPrompt((req) => useHumanCheckStore.getState().open(req));

/** What a message from the hosted verification page means to the check dialog. */
export type CheckOutcome =
  { kind: "solve"; token: string } | { kind: "phase"; phase: CheckPhase };

type FramePayload = {
  action?: unknown;
  type?: unknown;
  token?: unknown;
};

const FAILURE_PHASES: Readonly<Record<string, CheckPhase>> = {
  expired: "expired",
  error: "error",
};

/**
 * Decodes a message posted by the hosted verification page. The caller has already
 * established that it came from the expected origin and from the dialog's own frame;
 * here we only match the action and read the outcome.
 */
export function interpretCheckMessage(
  payload: unknown,
  action: HumanCheckAction,
): CheckOutcome | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { action: replyAction, type, token } = payload as FramePayload;
  if (replyAction !== action) return null;

  if (type === "token") {
    return typeof token === "string" && token.length > 0
      ? { kind: "solve", token }
      : null;
  }

  if (typeof type === "string" && Object.hasOwn(FAILURE_PHASES, type)) {
    return { kind: "phase", phase: FAILURE_PHASES[type] };
  }

  return null;
}
