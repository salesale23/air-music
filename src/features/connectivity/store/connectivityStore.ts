import { create } from "zustand";
import { runAllChecks, type DiagnosticsResult } from "../lib/diagnostics";
import { isPlaybackPath } from "../lib/failureKind";

export const TRIP_COUNT = 2;
export const TRIP_WINDOW_MS = 60_000;
export const MAX_FAILURES = 20;

export type TripOutcome = "show" | "handled";

interface ConnectivityHooks {
  suppress: () => boolean;
  onTrip: () => Promise<TripOutcome>;
}

let hooks: ConnectivityHooks | null = null;

export function setConnectivityHooks(next: ConnectivityHooks | null): void {
  hooks = next;
}

export interface FailureEntry {
  at: number;
  method: string;
  path: string;
  status?: number;
  code?: string;
  latencyMs: number;
}

type Checks = DiagnosticsResult["checks"];

interface ConnectivityState {
  tripped: boolean;
  visible: boolean;
  running: boolean;
  checks: Checks;
  failures: FailureEntry[];
  lastRunAt?: number;
  recordFailure: (entry: Omit<FailureEntry, "at">) => void;
  runDiagnostics: () => Promise<void>;
  retry: () => Promise<void>;
  reset: () => void;
}

function apiIsOk(checks: Checks): boolean {
  return checks.some((check) => check.id === "api" && check.status === "ok");
}

/** the state once the API answers again: no trip, no wall, no failure log */
function recoveredState(): Pick<
  ConnectivityState,
  "tripped" | "visible" | "failures"
> {
  return { tripped: false, visible: false, failures: [] };
}

export const useConnectivityStore = create<ConnectivityState>((set, get) => ({
  tripped: false,
  visible: false,
  running: false,
  checks: [],
  failures: [],
  lastRunAt: undefined,

  recordFailure: (entry) => {
    if (isPlaybackPath(entry.path) || hooks?.suppress()) return;

    const at = Date.now();
    const failures = [...get().failures, { ...entry, at }].slice(-MAX_FAILURES);
    const recentCount = failures.filter(
      (failure) => at - failure.at <= TRIP_WINDOW_MS,
    ).length;
    const shouldTrip = recentCount >= TRIP_COUNT && !get().tripped;

    if (!shouldTrip) {
      set({ failures });
      return;
    }

    if (!hooks) {
      set({ failures, tripped: true, visible: true });
      void get().runDiagnostics();
      return;
    }

    const tripHandler = hooks.onTrip;
    set({ failures, tripped: true });
    void tripHandler()
      .catch((): TripOutcome => "show")
      .then((outcome) => {
        if (!get().tripped) return;
        if (outcome === "handled") {
          get().reset();
          return;
        }
        set({ visible: true });
        void get().runDiagnostics();
      });
  },

  runDiagnostics: async () => {
    if (get().running) return;
    set({ running: true });
    try {
      const { checks } = await runAllChecks();
      set({ checks, lastRunAt: Date.now() });
      if (get().tripped && apiIsOk(checks)) set(recoveredState());
    } finally {
      set({ running: false });
    }
  },

  retry: async () => {
    await get().runDiagnostics();
    if (apiIsOk(get().checks)) set(recoveredState());
  },

  reset: () => {
    set(recoveredState());
  },
}));

export function recordConnectivityFailure(
  entry: Omit<FailureEntry, "at">,
): void {
  if (isPlaybackPath(entry.path)) return;
  try {
    useConnectivityStore.getState().recordFailure(entry);
  } catch {}
}
