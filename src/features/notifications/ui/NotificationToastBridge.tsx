import { useTranslation as translate } from "@/languages";
import {
  UserAvatar as Avatar,
  useDeckToasts as useToastDeck,
} from "@/shared/ui";
import { requestOpenProfile as openProfile } from "@/shared/utils/openProfile";
import {
  personName as displayNameFor,
  useFriendsStore as useFriends,
} from "@/features/friends";
import { useNotificationsStore as useNotices } from "../store/notificationsStore";
import type { Notification as NoticeItem } from "@/shared/contracts";

const ICON_CLASS = "border-0";

/**
 * Unread notifications as persistent toasts. Closing one marks it read;
 * a friend request carries an Accept action while that request is still
 * pending. Syncing holds off until the friends request list has loaded.
 */
export const NotificationToastBridge = () => {
  const { t: tr } = translate();
  const notices = useNotices((s) => s.items);
  const markClosed = useNotices((s) => s.close);
  const incomingRequests = useFriends((s) => s.incoming);
  const friendsStatus = useFriends((s) => s.requestsStatus);
  const acceptRequest = useFriends((s) => s.accept);

  useToastDeck(
    "notification",
    notices,
    (notice: NoticeItem) => {
      const { actor: sender } = notice;
      const profileTarget = sender.username || sender.id;
      const canAccept =
        notice.kind === "friend_request" &&
        incomingRequests.some(
          (req) => req.entry.user.id === sender.id && !req.accepted,
        );
      return {
        message: displayNameFor(sender) || tr("notifications.someone"),
        description:
          notice.kind === "friend_request"
            ? tr("notifications.request_line")
            : tr("notifications.accepted_line"),
        icon: <Avatar user={sender} size={20} className={ICON_CLASS} />,
        onActivate: profileTarget
          ? () => openProfile(profileTarget)
          : undefined,
        action: canAccept
          ? {
              label: tr("friends.accept"),
              onClick: () => void acceptRequest(sender.id),
            }
          : undefined,
        onDismiss: () => void markClosed(notice.id),
      };
    },
    { idOf: (notice) => notice.id, hold: friendsStatus === "loading" },
  );

  return null;
};
