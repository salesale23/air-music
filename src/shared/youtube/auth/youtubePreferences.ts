import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface YoutubePreferencesState {
  accountPlayback: boolean;
  promptSignIn: boolean;
  syncLibrary: boolean;
  signOutWithAir: boolean;
  setAccountPlayback: (accountPlayback: boolean) => void;
  setPromptSignIn: (promptSignIn: boolean) => void;
  setSyncLibrary: (syncLibrary: boolean) => void;
  setSignOutWithAir: (signOutWithAir: boolean) => void;
}

const DEFAULTS = {
  accountPlayback: true,
  promptSignIn: true,
  syncLibrary: true,
  signOutWithAir: false,
} as const;

type PreferenceKey = keyof typeof DEFAULTS;

export const useYoutubePreferences = create<YoutubePreferencesState>()(
  persist(
    (set) => {
      const change =
        (key: PreferenceKey) =>
        (value: boolean): void => {
          set({ [key]: value } as Partial<YoutubePreferencesState>);
        };
      return {
        accountPlayback: DEFAULTS.accountPlayback,
        promptSignIn: DEFAULTS.promptSignIn,
        syncLibrary: DEFAULTS.syncLibrary,
        signOutWithAir: DEFAULTS.signOutWithAir,
        setAccountPlayback: change("accountPlayback"),
        setPromptSignIn: change("promptSignIn"),
        setSyncLibrary: change("syncLibrary"),
        setSignOutWithAir: change("signOutWithAir"),
      };
    },
    {
      name: "air_youtube_preferences",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

export function prefersAccountPlayback(): boolean {
  return useYoutubePreferences.getState().accountPlayback;
}

export function prefersSignInPrompt(): boolean {
  return useYoutubePreferences.getState().promptSignIn;
}

export function prefersSignOutWithAir(): boolean {
  return useYoutubePreferences.getState().signOutWithAir;
}
