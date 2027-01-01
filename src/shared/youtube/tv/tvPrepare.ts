import { InnertubeError } from "../innertube/innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { getYoutubeAuthorization } from "../auth/youtubeAuthSession";
import { getTvSession, solveTvN } from "./tvWorker";
import { createCpn, requestTvPlayer } from "./tvPlayerRequest";
import { readTvPlayerResponse } from "./tvPlayerResponse";
import type { TvSabrDownload } from "./tvSabr";

export function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  throw signal.reason ?? new DOMException("Aborted", "AbortError");
}

/** solve the throttling parameter on the stream url and tag it with the cpn */
async function stampStreamUrl(
  rawUrl: string,
  playerId: string,
  cpn: string,
): Promise<string> {
  const url = new URL(rawUrl);
  const n = url.searchParams.get("n");
  if (n) {
    const solved = await solveTvN(playerId, [n]);
    const value = solved.values[0];
    if (value) url.searchParams.set("n", value);
  }
  url.searchParams.set("cpn", cpn);
  url.searchParams.set("alr", "yes");
  return url.toString();
}

export async function prepareTvDownload(
  videoId: string,
  signal?: AbortSignal,
): Promise<TvSabrDownload> {
  const authorization = await getYoutubeAuthorization(signal);
  if (!authorization) {
    throw new InnertubeError(
      createTranslatorSync(getStoredLocale())("playback.yt_signin_required"),
      401,
    );
  }

  const session = await getTvSession();
  throwIfAborted(signal);
  const { signatureTimestamp } = await solveTvN(session.playerId, []);
  const cpn = createCpn();
  const body = await requestTvPlayer({
    videoId,
    session,
    signatureTimestamp,
    authorization,
    cpn,
    signal,
  });
  const player = readTvPlayerResponse(body);
  const url = await stampStreamUrl(
    player.serverAbrStreamingUrl,
    session.playerId,
    cpn,
  );
  throwIfAborted(signal);
  return {
    url,
    player,
    clientVersion: session.clientVersion,
    poToken: session.poToken,
    videoId,
  };
}
