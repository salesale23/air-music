import { lazy } from "react";

// Profile feature surface: the own-profile modal, shared read-only profiles and helpers.
export {
  default as ProfileModal,
  type ProfileModalProps,
} from "./ui/ProfileModal";
export { default as ProfileModalTestButton } from "./ui/ProfileModalTestButton";
export { useDevProfileArt } from "./hooks/useDevProfileArt";
export type {
  ProfileCard,
  ProfileLinks,
  ProfileModule,
  ProfilePerson,
} from "./model/types";

/** Read-only view of another person's profile opened from a share link. */
export const SharedProfileModal = lazy(() => import("./ui/SharedProfileModal"));
