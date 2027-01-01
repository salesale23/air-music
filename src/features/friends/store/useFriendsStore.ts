import { api as backend } from "@/shared/api";
import type { FriendsApi as FriendsBackend } from "../model/api";
import { createFriendsStore as buildFriendsStore } from "./friendsStore";

const FRIENDS_PAGE = 50;
const REQUESTS_PAGE = 100;

export const friendsEvents = {
  onActionFailed: () => {},
  onChanged: () => {},
};

/** live backend for the friends store: paged friends and requests plus the four mutations */
function liveBackend(): FriendsBackend {
  return {
    listFriends: (cursor) =>
      backend.listFriends({ cursor, limit: FRIENDS_PAGE }),
    listRequests: (direction) =>
      backend.listFriendRequests(direction, { limit: REQUESTS_PAGE }),
    accept: async (userId) => {
      const { since } = await backend.acceptFriendRequest(userId);
      return { since };
    },
    decline: (userId) => backend.cancelFriendRequest(userId),
    cancel: (userId) => backend.cancelFriendRequest(userId),
    remove: (userId) => backend.removeFriend(userId),
  };
}

export const useFriendsStore = buildFriendsStore(liveBackend(), {
  onActionFailed: () => friendsEvents.onActionFailed(),
  onChanged: () => friendsEvents.onChanged(),
});
