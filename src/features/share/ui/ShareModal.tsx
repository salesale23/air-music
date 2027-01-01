import { useEffect, useState } from "react";
import {
  FriendsModalShell,
  PersonList,
  SendRow,
  useFriendsStore,
  type SendState,
} from "@/features/friends";
import { useTranslation } from "@/languages";
import { api } from "@/shared/api";
import type { SharedItem } from "@/shared/api/endpoints/shares";
import { showToast } from "@/shared/ui";
import { useShareStore } from "../store/shareStore";

const pickUser = <T,>(entry: { user: T }) => entry.user;

// per-recipient send states
const SEND_PENDING = "sending";
const SEND_DONE = "sent";
const SEND_IDLE = "idle";

// toast level and translation keys shown by the share dialog
const TOAST_ERROR = "error";
const KEY_ACTION_FAILED = "friends.action_failed";
const KEY_EMPTY_FRIENDS = "friends.empty_friends_title";
const KEY_SHARE_EMPTY = "share.empty_text";
const KEY_LINK_COPIED = "common.link_copied";

const SUBTITLE_CLASS =
  "m-0 mt-1.5 truncate text-body font-[500] text-text-tertiary";

function ShareRecipients({ item }: { item: SharedItem }) {
  const { t } = useTranslation();
  const friends = useFriendsStore();
  const [sendStates, setSendStates] = useState<Record<string, SendState>>({});

  const updateState = (userId: string, next: SendState) =>
    setSendStates((current) => ({ ...current, [userId]: next }));

  const sendToFriend = (userId: string) => {
    updateState(userId, SEND_PENDING);
    api.sendShare(userId, item).then(
      () => updateState(userId, SEND_DONE),
      () => {
        updateState(userId, SEND_IDLE);
        showToast(t(KEY_ACTION_FAILED), TOAST_ERROR);
      },
    );
  };

  return (
    <PersonList
      items={friends.friends}
      personOf={pickUser}
      renderRow={(entry) => (
        <SendRow
          key={entry.user.id}
          entry={entry}
          state={sendStates[entry.user.id] ?? SEND_IDLE}
          onSend={sendToFriend}
        />
      )}
      status={friends.friendsStatus}
      hasMore={friends.friendsCursor !== null}
      onLoadMore={friends.loadMoreFriends}
      onRetry={friends.load}
      emptyTitle={t(KEY_EMPTY_FRIENDS)}
      emptyText={t(KEY_SHARE_EMPTY)}
    />
  );
}

export function ShareModal() {
  const { t } = useTranslation();
  const isOpen = useShareStore((state) => state.open);
  const sharedItem = useShareStore((state) => state.item);
  const closeModal = useShareStore((state) => state.close);

  useEffect(() => {
    if (isOpen) void useFriendsStore.getState().load();
  }, [isOpen]);

  if (!sharedItem) return null;

  const { title, subtitle, kind, itemId } = sharedItem;
  const heading = subtitle ? `${title} — ${subtitle}` : title;

  return (
    <FriendsModalShell
      open={isOpen}
      onClose={closeModal}
      title={t(KEY_LINK_COPIED)}
    >
      <p className={SUBTITLE_CLASS}>{heading}</p>
      <ShareRecipients key={`${kind}:${itemId}`} item={sharedItem} />
    </FriendsModalShell>
  );
}
