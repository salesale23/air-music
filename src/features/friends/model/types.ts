// Data shapes for the friends feature: tabs, relations, people and requests.
export type FriendsTab = "friends" | "requests";

export type FriendRelation = "none" | "sent" | "received" | "friends" | "self";

export interface FriendPerson {
  id: string;
  avatarUrl?: string | null;
  displayName?: string | null;
  username?: string | null;
}

export interface FriendEntry {
  since: string;
  online?: boolean;
  user: FriendPerson;
}

export interface VisitorFriendEntry extends FriendEntry {
  friendship: FriendRelation | null;
}

export interface RequestEntry {
  createdAt: string;
  user: FriendPerson;
}
