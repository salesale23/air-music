import { createContext as makeContext, useContext as useCtx } from "react";
import type { ProfileCard as CardIdentity } from "../../model/types";

/**
 * which profile the module cards belong to: a card filled on the client reads it, so the now
 * playing card follows that person's id, or this PC's player when the owner is viewing.
 */
const ProfileOwnerContext = makeContext<CardIdentity | null>(null);

export { ProfileOwnerContext };

export function useProfileOwner(): CardIdentity | null {
  return useCtx(ProfileOwnerContext);
}
