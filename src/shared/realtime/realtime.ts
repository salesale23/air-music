import * as authSession from "@/shared/api/auth-session";
import { getApiBaseUrl as apiBaseUrl } from "@/shared/api/baseUrl";
import { APP_VERSION as APP_VER } from "@/shared/config/version";
import { detectOs as detectPlatform } from "@/shared/lib/os";
import { createNowPlayingStore as makeNowPlayingStore } from "./nowPlayingStore";
import { WS_PATH as SOCKET_PATH } from "./protocol";
import { RealtimeClient as SocketClient } from "./realtimeClient";

/** Turns `https://api.example` into `wss://api.example/v1/realtime/ws`. */
export const realtimeUrl = (baseUrl: string): string => {
  const wsRoot = baseUrl.replace(/^http/, "ws");
  return wsRoot + SOCKET_PATH;
};

/** The single realtime socket for this desktop; started by `useRealtimeSync`. */
export const realtimeClient = new SocketClient({
  url: () => {
    if (!authSession.getAuthSession()) return null;
    return realtimeUrl(apiBaseUrl());
  },
  token: () => authSession.getValidAccessToken(),
  device: { platform: detectPlatform(), clientVersion: APP_VER.slice(0, 32) },
});

/** Profiles whose playback this desktop follows. */
export const nowPlaying = makeNowPlayingStore(realtimeClient);
