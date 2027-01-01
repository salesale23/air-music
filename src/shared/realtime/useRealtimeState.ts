import { useSyncExternalStore } from "react";
import { realtimeClient } from "./realtime";
import type { RealtimeState } from "./realtimeClient";

const subscribe = (onChange: () => void) => realtimeClient.onState(onChange);
const readState = (): RealtimeState => realtimeClient.state;
const serverState = (): RealtimeState => "idle";

/** Whether this desktop's socket is signed in (which is what makes the user online). */
export function useRealtimeState(): RealtimeState {
  return useSyncExternalStore(subscribe, readState, serverState);
}
