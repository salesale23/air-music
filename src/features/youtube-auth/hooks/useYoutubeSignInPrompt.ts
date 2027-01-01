import { useEffect } from "react";
import { onYoutubeSignInRequested } from "@/shared/youtube";
import { useYoutubeSignInStore } from "../store/youtubeSignInStore";

/** opens the sign-in notice whenever playback asks for it */
export function useYoutubeSignInPrompt(): void {
  const showSignIn = useYoutubeSignInStore((state) => state.show);
  useEffect(() => {
    const stop = onYoutubeSignInRequested(() => showSignIn("playback"));
    return stop;
  }, [showSignIn]);
}
