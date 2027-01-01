import type { RequestEntry, FriendEntry } from "./types";

export type FriendRequestDirection = "incoming" | "outgoing";

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  total: number;
}

export interface FriendsApi {
  listFriends(cursor?: string): Promise<Page<FriendEntry>>;
  listRequests(direction: FriendRequestDirection): Promise<Page<RequestEntry>>;
  accept(userId: string): Promise<{ since: string }>;
  decline(userId: string): Promise<void>;
  cancel(userId: string): Promise<void>;
  remove(userId: string): Promise<void>;
}
