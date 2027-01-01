import { useEffect } from "react";
import { acquireEscapeGuard } from "@/shared/utils/escapeGuard";
import { useShortcutsStore } from "../store/shortcutsStore";

/**
 * Keeps the app in sync while a shortcut is being recorded: global hotkeys are
 * suspended so the OS does not swallow the combo being pressed, and Escape
 * cancels the recording instead of closing the surrounding dialog. Both are
 * released when recording ends or the host unmounts.
 */
export function useShortcutRecordingGuard(isRecording: boolean): void {
  useEffect(() => {
    const suspendHotkeys = useShortcutsStore.getState().setIsRecording;
    suspendHotkeys(isRecording);
    const escapeGuard = isRecording ? acquireEscapeGuard() : null;
    return () => {
      escapeGuard?.();
      useShortcutsStore.getState().setIsRecording(false);
    };
  }, [isRecording]);
}
