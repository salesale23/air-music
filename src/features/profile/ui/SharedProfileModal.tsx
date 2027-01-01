import * as reactApi from "react";
import { AirBadges as BadgeStrip } from "@/entities/badge";
import { useTranslation as useTranslator } from "@/languages";
import * as sharedApi from "@/shared/api";
import { showToast as notify } from "@/shared/ui";
import { requestOpenProfile as openProfile } from "@/shared/utils/openProfile";
import * as friendsFeature from "@/features/friends";
import { useNotificationsStore as notificationsStore } from "@/features/notifications";
import type { ApiProfileFriendship as FriendshipWire } from "@/shared/contracts";
import * as moduleApi from "../api/profileModules";
import { profileShareHandler as createShareHandler } from "../lib/shareProfile";
import * as profileTypes from "../model/types";
import ProfileDialog from "./ProfileModal";

const {
  useCallback: useStableCallback,
  useEffect: useLifecycle,
  useMemo: useMemoized,
  useRef: useElementRef,
  useState: useNumericState,
} = reactApi;
const { api: airApi, ApiError } = sharedApi;
const {
  VisitorFriendsModal: VisitorFriendsDialog,
  useFriendsStore: friendsStore,
} = friendsFeature;
const { layoutFromView: layoutOf, moduleFromApi: moduleOf } = moduleApi;

type ProfileCard = profileTypes.ProfileCard;
type ProfileFriendship = profileTypes.ProfileFriendship;
type ProfileModule = profileTypes.ProfileModule;
type ProfileView = Awaited<ReturnType<typeof airApi.getProfile>>;

type SharedModalProps = {
  /** username from the share link; null closes the modal smoothly */
  username: string | null;
  onClose: () => void;
};

type ChangeFriendship = (
  optimistic: FriendshipWire,
  countDelta: number,
  task: () => Promise<FriendshipWire | void>,
) => Promise<void>;

const EMPTY_CARD: ProfileCard = {
  displayName: "",
  username: "",
  avatarUrl: null,
};

/** profile card built from the api answer, as a visitor sees it */
const cardFromView = (viewAnswer: ProfileView): ProfileCard => {
  const { user: profileUser } = viewAnswer;
  const rawCards = [
    ...(viewAnswer.columns ?? []),
    ...(viewAnswer.hidden ?? []),
  ].flat();
  const modules = rawCards.flatMap<ProfileModule>((entry) =>
    entry ? [moduleOf(entry)] : [],
  );
  const badgeList = profileUser.badges ?? [];
  const base: ProfileCard = {
    userId: profileUser.id,
    displayName: profileUser.displayName || profileUser.username || "",
    username: profileUser.username ?? "",
    avatarUrl: profileUser.avatarUrl,
    bio: profileUser.bio,
    modules,
    moduleLayout: layoutOf(viewAnswer),
  };
  return {
    ...base,
    ...(badgeList.length > 0
      ? { badge: <BadgeStrip badges={badgeList} /> }
      : {}),
    ...(profileUser.discord
      ? { links: { discord: `@${profileUser.discord.username}` } }
      : {}),
  };
};

/**
 * A username nobody has, or a read that fails, says so in a toast and closes.
 */
const notifyLoadFailure = (
  error: unknown,
  translate: (key: string) => string,
): void => {
  const notFound = error instanceof ApiError && error.status === 404;
  const copyKey = notFound ? "profile.not_found" : "profile.open_failed";
  notify(translate(copyKey), "error");
};

/** the friend button's handlers for the friendship as it stands, undefined for the owner */
const buildFriendControls = (
  viewAnswer: ProfileView,
  bond: FriendshipWire,
  change: ChangeFriendship,
): ProfileFriendship | undefined => {
  if (viewAnswer.isOwner) return undefined;
  const id = viewAnswer.user.id;
  const wrap =
    (
      optimistic: FriendshipWire,
      delta: number,
      task: () => Promise<FriendshipWire | void>,
    ) =>
    () =>
      change(optimistic, delta, task);
  const cancelAction = wrap({ status: "none" }, 0, () =>
    airApi.cancelFriendRequest(id),
  );

  if (bond.status === "sent") {
    return { status: "sent", onCancel: cancelAction };
  }
  if (bond.status === "received") {
    return {
      status: "received",
      onAccept: wrap(
        { since: new Date().toISOString(), status: "friends" },
        1,
        async () => {
          const reply = await airApi.acceptFriendRequest(id);
          return { status: "friends", since: reply.since };
        },
      ),
      onDecline: cancelAction,
    };
  }
  if (bond.status === "friends") {
    return {
      status: "friends",
      since: bond.since,
      onRemove: wrap({ status: "none" }, -1, () => airApi.removeFriend(id)),
    };
  }
  return {
    status: "none",
    onAdd: wrap({ status: "sent" }, 0, async () => {
      const reply = await airApi.sendFriendRequest(id);
      if (reply.status !== "friends") return { status: "sent" };
      return { status: "friends", since: reply.since };
    }),
  };
};

/**
 * Another user's profile opened from a share link (`air://profile?id=<username>`): the same
 * modal as the owner's, read only.
 */
const SharedProfileModal = ({
  username,
  onClose: dismiss,
}: SharedModalProps) => {
  const { t: tr } = useTranslator();
  const [viewAnswer, setViewAnswer] = useNumericState<ProfileView | null>(null);
  const [loadedName, setLoadedName] = useNumericState<string | null>(null);
  const [bond, setBond] = useNumericState<FriendshipWire | null>(null);
  const [friendsTotal, setFriendsTotal] = useNumericState(0);
  const [friendsVisible, setFriendsVisible] = useNumericState(false);

  // read inside the load only: a new language or close handler must not read the profile again
  const latestRef = useElementRef({ tr, dismiss });
  latestRef.current = { tr, dismiss };
  // the friendship as it was before an optimistic change, for a rollback
  const rollback = useElementRef({ viewAnswer, bond, friendsTotal });
  rollback.current = { viewAnswer, bond, friendsTotal };

  useLifecycle(() => {
    if (!username) {
      setFriendsVisible(false);
      return;
    }
    let alive = true;
    airApi.getProfile(username).then(
      (next) => {
        if (!alive) return;
        setViewAnswer(next);
        setLoadedName(username);
      },
      (error: unknown) => {
        if (!alive) return;
        notifyLoadFailure(error, (key) => latestRef.current.tr(key));
        latestRef.current.dismiss();
      },
    );
    return () => {
      alive = false;
    };
  }, [username]);

  useLifecycle(() => {
    setBond(viewAnswer?.friendship ?? null);
    setFriendsTotal(viewAnswer?.friends?.count ?? 0);
    setFriendsVisible(false);
  }, [viewAnswer]);

  const applyFriendship = useStableCallback<ChangeFriendship>(
    async (optimistic, countDelta, task) => {
      const before = rollback.current;
      setBond(optimistic);
      setFriendsTotal((count) => Math.max(0, count + countDelta));
      try {
        const outcome = await task();
        if (outcome) {
          setBond(outcome);
          const becameFriends =
            outcome.status === "friends" && optimistic.status !== "friends";
          if (becameFriends) setFriendsTotal((count) => count + 1);
        }
        const actorId = before.viewAnswer?.user.id;
        if (actorId) {
          void notificationsStore.getState().closeForActor(actorId);
        }
        void friendsStore.getState().load();
      } catch {
        setBond(before.bond);
        setFriendsTotal(before.friendsTotal);
        notify(latestRef.current.tr("friends.action_failed"), "error");
      }
    },
    [],
  );

  const bondControls = useMemoized<ProfileFriendship | undefined>(() => {
    if (!viewAnswer || !bond) return undefined;
    return buildFriendControls(viewAnswer, bond, applyFriendship);
  }, [viewAnswer, bond, applyFriendship]);

  const card = useMemoized(
    () => (viewAnswer ? cardFromView(viewAnswer) : null),
    [viewAnswer],
  );

  const handleName = viewAnswer?.user.username;
  const shownName = viewAnswer?.user.displayName;
  const shareAction = useMemoized(
    () =>
      createShareHandler(handleName, shownName, () =>
        latestRef.current.tr("profile.share_failed"),
      ),
    [handleName, shownName],
  );
  const openNow = Boolean(username);
  const loading = openNow && (!viewAnswer || !card || loadedName !== username);
  if (!openNow && !card) return null;

  const friendsData = loading
    ? undefined
    : { count: friendsTotal, preview: viewAnswer?.friends?.preview ?? [] };

  return (
    <>
      <ProfileDialog
        open={openNow}
        loading={loading}
        onClose={dismiss}
        profile={loading ? EMPTY_CARD : (card ?? EMPTY_CARD)}
        isOwner={false}
        modulesStatus={loading ? "loading" : "ready"}
        friends={friendsData}
        friendship={loading ? undefined : bondControls}
        onShare={loading ? undefined : shareAction}
        onOpenFriends={loading ? undefined : () => setFriendsVisible(true)}
      />
      {viewAnswer && card && !loading ? (
        <VisitorFriendsDialog
          open={friendsVisible}
          profileRef={viewAnswer.user.id}
          ownerName={card.displayName || card.username || ""}
          onClose={() => setFriendsVisible(false)}
          onOpenProfile={(visitor) => {
            if (!visitor.username) return;
            setFriendsVisible(false);
            openProfile(visitor.username);
          }}
        />
      ) : null}
    </>
  );
};

export default SharedProfileModal;
