import { InnertubeError } from "../innertube/innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";

export interface TvSession {
  poToken: string;
  livingRoomPoTokenId: string;
  visitorData: string;
  clientVersion: string;
  playerId: string;
}

export interface TvSolveResult {
  signatureTimestamp: number;
  values: string[];
}

function t(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

/** the Electron bridge that talks to the TV session worker; only desktop builds have it */
function tvBridge() {
  const api = typeof window === "undefined" ? undefined : window.airElectron;
  if (!api || !api.youtubeTvSession || !api.youtubeSolveN) {
    throw new InnertubeError(t("playback.yt_tv_desktop"), 501);
  }
  return api;
}

export function getTvSession(): Promise<TvSession> {
  return tvBridge().youtubeTvSession();
}

export function solveTvN(
  playerId: string,
  values: string[],
): Promise<TvSolveResult> {
  return tvBridge().youtubeSolveN(playerId, values);
}
