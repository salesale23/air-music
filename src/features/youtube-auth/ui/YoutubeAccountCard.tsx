import * as react from "react";
import * as mingcute from "@mingcute/react";
import { useTranslation as translate } from "@/languages";
import { cn as cx } from "@/shared/lib";
import {
  AccountCard as CardShell,
  ConfirmPill as ConfirmAction,
  accountCardActionClassName as cardActionClass,
} from "@/shared/ui";
import { AppImage as Picture } from "@/features/covers";
import { signOutYoutube as signOutAccount } from "@/shared/youtube";
import { clearAuthSession as wipeSession } from "@/shared/api/auth-session";
import { useYoutubeAccount as useLinkedAccount } from "../hooks/useYoutubeAccount";
import { useYoutubeSignInStore as useSignInStore } from "../store/youtubeSignInStore";
import AccountSwitcher from "./YoutubeAccountSwitcher";

const { useState } = react;
const { YoutubeFill: YoutubeIcon } = mingcute;

const SIGN_IN_CLASS =
  "bg-text-primary/85 text-bg-primary hover:bg-text-primary";

/** settings card for the linked YouTube account: who is signed in, switching, and signing out */
const YoutubeAccountCard = () => {
  const { t: tr } = translate();
  const { signedIn, account, accounts, loading } = useLinkedAccount();
  const openSignIn = useSignInStore((state) => state.show);
  const [busySignOut, setBusySignOut] = useState(false);

  const signOut = async () => {
    setBusySignOut(true);
    try {
      await signOutAccount();
      await wipeSession().catch(() => undefined);
    } finally {
      setBusySignOut(false);
    }
  };

  let title: string;
  let subtitle: string;
  if (signedIn) {
    title = account?.name ?? "";
    subtitle = account?.email ?? account?.handle ?? "";
  } else {
    title = tr("settings.youtube.signed_out_title");
    subtitle = tr("settings.youtube.signed_out_description");
  }

  const media = account?.photoUrl ? (
    <Picture src={account.photoUrl} alt="" fill />
  ) : undefined;
  const titleAccessory =
    accounts.length > 1 && signedIn ? (
      <AccountSwitcher accounts={accounts} />
    ) : undefined;

  const action = signedIn ? (
    <ConfirmAction
      label={tr("settings.youtube.sign_out")}
      actionLabel={tr("settings.youtube.sign_out")}
      confirmLabel={tr("common.confirm")}
      onConfirm={signOut}
      disabled={busySignOut}
    />
  ) : (
    <button
      type="button"
      onClick={() => openSignIn("manual")}
      className={cx(cardActionClass, SIGN_IN_CLASS)}
    >
      {tr("settings.youtube.sign_in")}
    </button>
  );

  return (
    <CardShell
      media={media}
      placeholderIcon={<YoutubeIcon size={18} />}
      title={title}
      titleAccessory={titleAccessory}
      subtitle={subtitle}
      loading={loading}
      action={action}
    />
  );
};

export default YoutubeAccountCard;
