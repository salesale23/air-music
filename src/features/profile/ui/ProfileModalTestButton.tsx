import * as react from "react";
import { useAuthStore as useAuth } from "@/features/auth";
import { useMyBadges as useBadges } from "@/features/discord";
import { AirBadges as BadgeStrip } from "@/entities/badge";
import type { ProfileBadge as BadgeData } from "@/shared/contracts";
import type { PublicUser as AccountUser } from "@/entities/user";
import { useTranslation as translate } from "@/languages";
import {
  api as backendApi,
  type ProfileIdentityFields as IdentityFields,
} from "@/shared/api";
import { showToast as notify, UserAvatar as Avatar } from "@/shared/ui";
import { openExternalUrl } from "@/shared/lib/openExternal";
import * as profileLauncher from "@/shared/utils/openProfile";
import {
  FriendsModal as FriendsDialog,
  type FriendsTab as FriendTab,
} from "@/features/friends";
import type {
  ProfileCard as CardData,
  ProfileModule as CardModule,
} from "../model/types";
import {
  cardFromIdentity as cardOfIdentity,
  saveMyProfile as persistProfile,
} from "../api/saveMyProfile";
import { profileShareHandler as shareHandler } from "../lib/shareProfile";
import { useMyProfile as useOwnProfile } from "../api/useMyProfile";
import { useModuleControls as useModuleControl } from "./pickers/useModuleControls";
import type { ProfileSaveHandler as SaveHandler } from "./edit/useProfileEditor";
import ProfileDialog from "./ProfileModal";

const { useCallback, useEffect, useMemo, useState } = react;

const TRIGGER_CLASS =
  "flex h-[40px] w-[40px] shrink-0 cursor-pointer overflow-hidden rounded-control border-0 bg-bg-elevated p-0 select-none active:scale-[0.96] transition-transform duration-100";
const AVATAR_CLASS = "rounded-control border-0";

/** for an account with no name, the part of the email ahead of the @ sign */
function nameFromAddress(email: string | undefined): string {
  if (!email) return "";
  const at = email.indexOf("@");
  const local = at < 0 ? email : email.slice(0, at);
  return local.trim();
}

/**
 * the signed-in identity card (from /v1/me and /v1/me/profile) plus the live
 * modules once they arrive (from /v1/profiles/:ref); no friends and no badge,
 * since the api carries neither yet
 */
function composeCard(
  account: AccountUser,
  identityFields: IdentityFields | null,
  apiModules: CardModule[] | null,
  badges: BadgeData[],
): CardData {
  const username = account.username ?? "";
  // some older accounts carry neither a name nor a username, so the email name fills in
  const displayName =
    account.displayName || username || nameFromAddress(account.email);
  const base: CardData = {
    displayName,
    username,
    avatarUrl: account.avatarUrl ?? null,
    modules: apiModules ?? [],
  };
  const badged: CardData =
    badges.length > 0
      ? { ...base, badge: <BadgeStrip badges={badges} /> }
      : base;
  return identityFields
    ? { ...badged, ...cardOfIdentity(identityFields) }
    : badged;
}

/** renders nothing while signed out, otherwise the signed-in user's own profile */
function ProfileModalTestButton() {
  const account = useAuth((state) => state.user);
  if (!account) return null;
  return <OwnProfileTrigger account={account} />;
}

export default ProfileModalTestButton;

function OwnProfileTrigger({ account }: { account: AccountUser }) {
  const { t: tr } = translate();
  const badges = useBadges();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<FriendTab | null>(null);
  const [draft, setDraft] = useState<Partial<CardData>>({});

  useEffect(
    () => profileLauncher.onOpenOwnProfileRequest(() => setIsOpen(true)),
    [],
  );

  const own = useOwnProfile(account.id, isOpen);
  const moduleControls = useModuleControl(own);
  const { identity: identityInfo, reload: reloadProfile } = own;
  const refreshIdentity = useCallback(
    () => void reloadProfile(),
    [reloadProfile],
  );

  const warmProfile = useCallback(() => {
    if (own.status === "loading") void reloadProfile();
  }, [own.status, reloadProfile]);

  const card = useMemo(
    () => ({
      ...composeCard(account, identityInfo, own.modules, badges),
      live: "own" as const,
      ...draft,
      moduleLayout: own.layout,
    }),
    [account, identityInfo, own.modules, badges, own.layout, draft],
  );

  // the share link is keyed by username, so an account without one has nothing to share yet
  const username = card.username;
  const shareCard = useMemo(
    () =>
      shareHandler(username, card.displayName, () =>
        tr("profile.share_failed"),
      ),
    [username, card.displayName, tr],
  );

  const linkDiscord = useCallback(() => {
    const followUp = () =>
      window.addEventListener("focus", refreshIdentity, { once: true });
    const pending = backendApi.connectAccount("discord");
    pending
      .then(({ authorizeUrl: authUrl }) => {
        openExternalUrl(authUrl);
        // the linked account appears only after the user returns from the browser
        followUp();
      })
      .catch(() => notify(tr("profile.edit.errors.discord_failed"), "error"));
  }, [refreshIdentity, tr]);

  const saveProfile = useCallback<SaveHandler>(
    async (changes, _draft, files) => {
      const saved = await persistProfile(changes, files);
      const updates = {
        ...(saved.displayName !== undefined
          ? { displayName: saved.displayName }
          : {}),
        ...(saved.username !== undefined ? { username: saved.username } : {}),
        ...(saved.avatarUrl !== undefined
          ? { avatarUrl: saved.avatarUrl }
          : {}),
      };
      useAuth.getState().patchUser(updates);
      setDraft((prev) => ({ ...prev, ...saved }));
      refreshIdentity();
    },
    [refreshIdentity],
  );

  const dismissFriends = useCallback(() => {
    setActiveTab(null);
    refreshIdentity();
  }, [refreshIdentity]);

  return (
    <>
      <button
        type="button"
        aria-label={tr("profile.title")}
        onPointerEnter={warmProfile}
        onFocus={warmProfile}
        onClick={() => setIsOpen(true)}
        className={TRIGGER_CLASS}
      >
        {/* with no avatar this shows the name initial or a person icon */}
        <Avatar user={card} size={40} className={AVATAR_CLASS} />
      </button>
      <ProfileDialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        profile={card}
        isOwner
        onSaveProfile={saveProfile}
        discord={identityInfo?.discord ?? null}
        onConnectDiscord={linkDiscord}
        onShare={shareCard}
        onModuleLayoutChange={own.saveLayout}
        onRetryModule={own.retryModule}
        cardMenu={moduleControls.cardMenu}
        onConfigureModule={moduleControls.onConfigure}
        modulesStatus={own.status}
        onRetryProfile={own.retryLoad}
        friends={own.friends}
        incomingRequests={own.incomingRequests}
        onOpenFriends={setActiveTab}
      />
      <FriendsDialog
        open={activeTab !== null}
        initialTab={activeTab ?? "friends"}
        onClose={dismissFriends}
        onChanged={refreshIdentity}
        onOpenProfile={(selected) => {
          if (!selected.username) return;
          setActiveTab(null);
          setIsOpen(false);
          profileLauncher.requestOpenProfile(selected.username);
        }}
      />
      {moduleControls.dialogs}
    </>
  );
}
