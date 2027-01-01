import { createMinter, readChallenge, type MinterEntry } from "./botguard.js";

/**
 * The YouTube TV (Cobalt) session.
 *
 * A session is scraped from the TV pages: the living-room token id, visitor
 * data, client version and player id come off the page itself, and a PO
 * token is minted for that living-room id through the TV attestation flow.
 * The session is cached until the minter behind it nears expiry.
 */

const TV_USER_AGENT =
  "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/25.lts.30.1034943-gold (unlike Gecko), Unknown_TV_Unknown_0/Unknown (Unknown, Unknown)";
const TV_HEADERS = { "x-air-user-agent": TV_USER_AGENT };
const TV_API_KEY = "AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw";

export interface TvSession {
  poToken: string;
  livingRoomPoTokenId: string;
  visitorData: string;
  clientVersion: string;
  playerId: string;
}

export interface CachedSession {
  session: TvSession;
  expiresAt: number;
}

function captureText(source: string, pattern: RegExp, label: string): string {
  const value = pattern.exec(source)?.[1];
  if (!value) throw new Error(`YouTube TV page has no ${label}`);
  return value.replace(/\\u003d/g, "=");
}

async function fetchText(path: string): Promise<string> {
  const response = await fetch(path, { headers: TV_HEADERS });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.text();
}

function readTvChallenge(config: string) {
  const requestKey = captureText(config, /"challengeRequestKey":"(.*?)"/, "request key");
  const params = /"challengeParams":\{"R":"(.*?[^\\])","T"/s.exec(config)?.[1];
  if (!params) throw new Error("YouTube TV config has no challenge");
  const raw = JSON.parse(JSON.parse(`{"r":"${params}"}`).r) as {
    bgChallenge?: Parameters<typeof readChallenge>[0];
  };
  return { requestKey, challenge: readChallenge(raw.bgChallenge) };
}

async function generateTvIntegrityToken(requestKey: string, botguardResponse: string) {
  const response = await fetch("/api/jnn/v1/GenerateIT", {
    method: "POST",
    headers: {
      "content-type": "application/json+protobuf",
      "x-goog-api-key": TV_API_KEY,
    },
    body: JSON.stringify([requestKey, botguardResponse]),
  });
  if (!response.ok) throw new Error(`TV GenerateIT returned ${response.status}`);
  const [token, ttlSeconds] = (await response.json()) as [unknown, unknown];
  if (typeof token !== "string") throw new Error("TV GenerateIT returned no integrity token");
  return { token, ...(typeof ttlSeconds === "number" ? { ttlSeconds } : {}) };
}

async function createSession(): Promise<CachedSession> {
  const [page, config] = await Promise.all([
    fetchText("/tv"),
    fetchText("/tv_config?action_get_config=true&client=lb4&theme=cl"),
  ]);
  const livingRoomPoTokenId = captureText(page, /"LIVING_ROOM_PO_TOKEN_ID":"(.*?)"/, "living room id");
  const { requestKey, challenge } = readTvChallenge(config);
  const entry: MinterEntry = await createMinter(challenge, (response) =>
    generateTvIntegrityToken(requestKey, response),
  );
  const session: TvSession = {
    poToken: await entry.minter.mintAsWebsafeString(livingRoomPoTokenId),
    livingRoomPoTokenId,
    visitorData: captureText(page, /"visitorData":"(.*?)"/, "visitor data"),
    clientVersion: captureText(page, /"INNERTUBE_CLIENT_VERSION":"(.*?)"/, "client version"),
    playerId: captureText(page, /\/s\/player\/([\w-]+)\//, "player id"),
  };
  return { session, expiresAt: entry.expiresAt };
}

let current: CachedSession | null = null;
let building: Promise<CachedSession> | null = null;

/** Returns the cached session, building one when it is missing or stale. */
export async function getTvSession(): Promise<CachedSession> {
  if (current && Date.now() < current.expiresAt) return current;
  building ??= createSession()
    .then((next) => {
      current = next;
      return next;
    })
    .finally(() => {
      building = null;
    });
  return building;
}