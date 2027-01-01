// Saved tracks feature: store, sign-out choices, data hook and likes page.
import {
  useSavedTracksStore,
  initSavedTracks,
  DEFAULT_SAVED_LIMIT_BYTES,
} from "./store/savedTracksStore";
import {
  SIGN_OUT_CHOICES,
  shouldAskBeforeSignOut,
  type SignOutChoice,
} from "./engine/signOutChoice";
import { useSavedTracks } from "./hooks/useSavedTracks";
import SavedLikesPage from "./ui/SavedLikesPage";

export {
  useSavedTracksStore,
  initSavedTracks,
  DEFAULT_SAVED_LIMIT_BYTES,
  SIGN_OUT_CHOICES,
  shouldAskBeforeSignOut,
  useSavedTracks,
  SavedLikesPage,
};
export type { SignOutChoice };
