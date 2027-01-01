import { useEffect } from "react";
import { getAuthSession } from "@/shared/api/auth-session";
import { playerEngine } from "@/features/player/engine/playerEngine";
import { useFriendsStore } from "@/features/friends/store/useFriendsStore";
import { useNotificationsStore } from "@/features/notifications/store/notificationsStore";
import { useSharesStore } from "@/features/share/store/sharesStore";
import { NowPlayingReporter } from "./nowPlayingReporter";
import { realtimeClient } from "./realtime";

/** the socket follows the session: sign in opens it, sign out and another account restart it */
function useSocketSession(): void {
  useEffect(() => {
    let accountId = getAuthSession()?.user.id ?? null;
    realtimeClient.start();

    const retry = () => realtimeClient.nudge();

    const onAuthChanged = () => {
      const nextId = getAuthSession()?.user.id ?? null;
      if (nextId === accountId) {
        retry();
        return;
      }
      // whatever was loaded belongs to the previous account
      accountId = nextId;
      useNotificationsStore.getState().reset();
      useSharesStore.getState().reset();
      realtimeClient.stop();
      if (nextId) realtimeClient.start();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") retry();
    };

    window.addEventListener("auth:changed", onAuthChanged);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("auth:changed", onAuthChanged);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", onVisibility);
      realtimeClient.stop();
    };
  }, []);
}

/** sends what the player is doing over the socket, now and again after every reconnect */
function usePlayingReporter(): void {
  useEffect(() => {
    const reporter = new NowPlayingReporter({
      update: (input) => realtimeClient.request("np.update", input),
      clear: () => realtimeClient.request("np.clear", {}),
    });

    const readPlayer = () => {
      const snapshot = playerEngine.getSnapshot();
      reporter.sample({
        trackId: snapshot.currentTrack?.id ?? null,
        status: snapshot.status,
        positionMs: snapshot.positionMs,
      });
    };

    const stopListening = realtimeClient.onOpen(() => {
      reporter.resend();
      readPlayer();
    });
    const stopPlayer = playerEngine.subscribe(readPlayer);
    readPlayer();
    return () => {
      stopListening();
      stopPlayer();
      reporter.dispose();
    };
  }, []);
}

/** on open: pull unread items; while open: take live notifications and shares as they arrive */
function useLiveUpdates(): void {
  useEffect(() => {
    const pullUnread = async () => {
      if (!getAuthSession()?.user.id) return;
      const friends = useFriendsStore.getState();
      const notifications = useNotificationsStore.getState();
      const shares = useSharesStore.getState();
      await Promise.all([friends.load(), notifications.load(), shares.load()]);
    };

    const stopOpen = realtimeClient.onOpen(() => void pullUnread());

    const stopNotification = realtimeClient.on(
      "notification.new",
      async ({ notification, unreadCount }) => {
        if (notification.kind === "friend_request") {
          await useFriendsStore.getState().load();
        } else {
          void useFriendsStore.getState().load();
        }
        useNotificationsStore.getState().receive(notification, unreadCount);
      },
    );

    const stopShare = realtimeClient.on("share.new", ({ share }) => {
      useSharesStore.getState().receive(share);
    });

    return () => {
      stopOpen();
      stopNotification();
      stopShare();
    };
  }, []);
}

/**
 * Keeps the realtime socket for the signed-in user (it also makes them online), sends what is
 * playing, and feeds the notification toasts: live ones as they arrive, and on every open of the
 * socket the unread ones that came while the app was closed.
 */
export function useRealtimeSync(): void {
  useSocketSession();
  usePlayingReporter();
  useLiveUpdates();
}
