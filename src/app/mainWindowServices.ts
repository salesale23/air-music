import {
  forgetStorageAnalytics,
  initBackgroundStorageAnalytics,
} from "@/shared/utils/cacheManager";
import {
  api,
  initEdgeKey,
  initLocalCache,
  registerSignOutTask,
} from "@/shared/api";
import { initClientVisitorSession } from "@/shared/youtube";
import { initSavedTracks } from "@/features/library/saved";
import { initConnectivity } from "@/features/connectivity";
import { initLyricsChangeSync } from "@/features/player/engine/lyricsChangeSync";
import { initStats, syncStatsAccount } from "@/features/stats";
import { prefetchHomeFeed } from "@/features/home/homeFeedService";

// Window event fired when auth state changes; stats sync listens for it.
const AUTH_CHANGED_EVENT = "auth:changed";

export function initMainWindowServices() {
  // Background analytics, visitor session and feature init run in a fixed order.
  initBackgroundStorageAnalytics();
  initClientVisitorSession();
  initConnectivity();
  initSavedTracks();
  initStats();
  window.addEventListener(AUTH_CHANGED_EVENT, syncStatsAccount);
  initLyricsChangeSync();
  initEdgeKey(() => api.fetchEdgeKey());
  registerSignOutTask(forgetStorageAnalytics);
  // Warm the Home feed before the user sees the interface so the first paint
  // comes from the shared cache rather than waiting on charts or search.
  // Likes, playlists and feed seed from the userData cache file first for an
  // instant paint, then the prefetch refreshes the feed in the background.
  void initLocalCache().catch(() => undefined);
  void prefetchHomeFeed().catch(() => undefined);
}
