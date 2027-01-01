// Public surface of the friends feature: types, modals, rows, formatting and the store.
export { FriendsModal } from "./ui/FriendsModal";
export { VisitorFriendsModal } from "./ui/VisitorFriendsModal";
export { FriendsModalShell } from "./ui/FriendsModalShell";

export { PersonList } from "./ui/PersonList";
export type { SendState } from "./ui/PersonRows";
export {
  IncomingRow,
  RoomMemberRow,
  SendRow,
  personName,
} from "./ui/PersonRows";

export { useFriendsStore } from "./store/useFriendsStore";
export { formatAgo } from "./lib/format";
export type { FriendPerson, FriendsTab } from "./model/types";
