import { useTranslation } from "@/languages";
import { UserAvatar, useDeckToasts } from "@/shared/ui";
import { requestOpenProfile } from "@/shared/utils/openProfile";
import { requestOpenShared } from "@/shared/utils/openShared";
import { personName } from "@/features/friends";
import { useSharesStore } from "../store/sharesStore";
import type { Share } from "@/shared/contracts";

/** Shows received shares as persistent toasts until opened or dismissed. */
export function ShareToastBridge() {
  const { t } = useTranslation();
  const items = useSharesStore((state) => state.items);
  const close = useSharesStore((state) => state.close);

  useDeckToasts(
    "share",
    items,
    (share: Share) => {
      const { actor } = share;
      const headline = share.subtitle
        ? share.title + " — " + share.subtitle
        : share.title;
      return {
        message: personName(actor) || t("notifications.someone"),
        description: t(`share.kind_${share.kind}`) + ": " + headline,
        icon: <UserAvatar user={actor} size={20} className="border-0" />,
        onActivate: () => requestOpenProfile(actor.username || actor.id),
        action: {
          label: t("share.open"),
          onClick: () => requestOpenShared({ type: share.kind, id: share.itemId }),
        },
        onDismiss: () => void close(share.id),
      };
    },
    { idOf: (share) => share.id },
  );

  return null;
}