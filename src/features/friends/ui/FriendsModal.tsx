import { useEffect as useEff, useState as useS } from "react";
import { motion as M } from "framer-motion";
import { useTranslation as useTr } from "@/languages";
import { showToast as toast } from "@/shared/ui";
import { FADE_MOTION as FADE_IN } from "../lib/motion";
import type {
  FriendPerson as Person,
  FriendsTab as TabId,
} from "../model/types";
import {
  friendsEvents as friendEvents,
  useFriendsStore as useFriendStore,
} from "../store/useFriendsStore";
import { FriendsModalShell as ModalShell } from "./FriendsModalShell";
import { FriendsTabs as TabBar } from "./FriendsTabs";
import { PersonList as PeopleList } from "./PersonList";
import { FriendRow as FriendItem } from "./PersonRows";
import { RequestsPane as RequestsView } from "./RequestsPane";

interface FriendsModalProps {
  open: boolean;
  initialTab: TabId;
  onClose: () => void;
  onChanged: () => void;
  onOpenProfile: (person: Person) => void;
}

const PRESENCE_INTERVAL_MS = 20_000;
const LIVE_WATCH_LIMIT = 20;
const BODY_PAD = "-mx-2 -mb-2 px-2 pb-2 overflow-hidden";

type Translate = ReturnType<typeof useTr>["t"];

const personFromEntry = (entry: { user: Person }) => entry.user;

/** routes store failures and successes through the modal while it is open */
function bindModalEvents(translate: Translate, onChanged: () => void) {
  friendEvents.onActionFailed = () =>
    toast(translate("friends.action_failed"), "error");
  friendEvents.onChanged = onChanged;
  return () => {
    friendEvents.onActionFailed = () => {};
    friendEvents.onChanged = () => {};
  };
}

export function FriendsModal({
  open,
  initialTab,
  onClose,
  onChanged,
  onOpenProfile,
}: FriendsModalProps) {
  const { t: tr } = useTr();
  const [tab, setTab] = useS<TabId>(initialTab);
  const state = useFriendStore();

  // every time the modal opens it starts on the requested tab with fresh data
  useEff(() => {
    if (!open) return;
    setTab(initialTab);
    void useFriendStore.getState().load();
  }, [open, initialTab]);

  // online status goes stale quickly, so poll it while the modal is visible
  useEff(() => {
    if (!open) return;
    const refresh = () => {
      void useFriendStore.getState().refreshPresence();
    };
    const timer = setInterval(refresh, PRESENCE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [open]);

  useEff(() => {
    if (!open) return;
    return bindModalEvents(tr, onChanged);
  }, [open, tr, onChanged]);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={tr("friends.title")}
      count={state.friendsTotal}
    >
      <TabBar
        tab={tab}
        onChange={setTab}
        friendsTotal={state.friendsTotal}
        incomingTotal={state.incomingTotal}
      />
      <div className={BODY_PAD}>
        <M.div key={tab} {...FADE_IN}>
          {tab === "friends" ? (
            <PeopleList
              items={state.friends}
              personOf={personFromEntry}
              renderRow={(entry) => (
                <FriendItem
                  key={entry.user.id}
                  entry={entry}
                  live={state.friends.indexOf(entry) < LIVE_WATCH_LIMIT}
                  onRemove={state.remove}
                  onOpen={onOpenProfile}
                />
              )}
              status={state.friendsStatus}
              hasMore={state.friendsCursor !== null}
              onLoadMore={state.loadMoreFriends}
              onRetry={state.load}
              emptyTitle={tr("friends.empty_friends_title")}
              emptyText={tr("friends.empty_friends_text")}
            />
          ) : (
            <RequestsView
              incoming={state.incoming}
              outgoing={state.outgoing}
              status={state.requestsStatus}
              onAccept={state.accept}
              onDecline={state.decline}
              onCancel={state.cancel}
              onOpen={onOpenProfile}
              onRetry={state.load}
            />
          )}
        </M.div>
      </div>
    </ModalShell>
  );
}
