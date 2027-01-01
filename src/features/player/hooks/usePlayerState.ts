import { useSyncExternalStore } from "react";
import { playerEngine, type PlayerState } from "../engine/playerEngine";
import { createInitialPlayerState } from "../store/playerStore";

const EMPTY_STATE: PlayerState = createInitialPlayerState();

export function usePlayerState(): PlayerState {
  return useSyncExternalStore(
    (onStoreChange) => playerEngine.subscribe(onStoreChange),
    () => playerEngine.getSnapshot(),
    () => EMPTY_STATE,
  );
}
