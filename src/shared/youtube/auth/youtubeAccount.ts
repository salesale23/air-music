import {
  asArray,
  asRecord,
  collectByKey,
  numberValue,
  stringValue,
} from "@/shared/utils/json";
import { getText } from "@air/ytmusic";
import { postInnertube } from "../innertube/innertubeClient";
import { TV_ACCOUNT_PROFILE } from "../innertube/playbackProfiles";
import { getYoutubePageId, selectYoutubePageId } from "./youtubeAuthSession";

export interface YoutubeAccount {
  name: string;
  email?: string;
  handle?: string;
  photoUrl?: string;
  pageId?: string;
  hasChannel: boolean;
  isSelected: boolean;
}

/** the widest thumbnail with a URL, with protocol-relative URLs completed */
function largestPhotoUrl(photo: unknown): string | undefined {
  let widest: { url: string; width: number } | null = null;
  for (const raw of asArray(asRecord(photo)?.thumbnails)) {
    const entry = asRecord(raw);
    const url = stringValue(entry?.url);
    if (!url) continue;
    const width = numberValue(entry?.width) ?? 0;
    if (widest === null || width > widest.width) widest = { url, width };
  }
  if (widest === null) return undefined;
  return widest.url.startsWith("//") ? `https:${widest.url}` : widest.url;
}

function pageIdOf(item: Record<string, unknown>): string | undefined {
  const endpoint = asRecord(item.serviceEndpoint);
  const switchEndpoint = asRecord(endpoint?.selectActiveIdentityEndpoint);
  for (const raw of asArray(switchEndpoint?.supportedTokens)) {
    const pageId = stringValue(asRecord(asRecord(raw)?.pageIdToken)?.pageId);
    if (pageId) return pageId;
  }
  return undefined;
}

function mapAccount(raw: unknown): YoutubeAccount | null {
  const item = asRecord(raw);
  if (!item) return null;
  const name = getText(item.accountName);
  if (!name) return null;

  const account: YoutubeAccount = {
    name,
    hasChannel: item.hasChannel === true,
    isSelected: item.isSelected === true,
  };
  const email = getText(item.accountByline);
  const handle = getText(item.channelHandle);
  const photoUrl = largestPhotoUrl(item.accountPhoto);
  const pageId = pageIdOf(item);
  if (email) account.email = email;
  if (handle) account.handle = handle;
  if (photoUrl) account.photoUrl = photoUrl;
  if (pageId) account.pageId = pageId;
  return account;
}

export function parseYoutubeAccounts(body: unknown): YoutubeAccount[] {
  const accounts: YoutubeAccount[] = [];
  for (const raw of collectByKey(body, "accountItem")) {
    const account = mapAccount(raw);
    if (account) accounts.push(account);
  }
  return accounts;
}

export function markSelectedAccount(
  accounts: YoutubeAccount[],
  pageId: string | null,
): YoutubeAccount[] {
  if (!pageId) return accounts;
  if (!accounts.some((account) => account.pageId === pageId)) return accounts;
  return accounts.map((account) => ({
    ...account,
    isSelected: account.pageId === pageId,
  }));
}

export async function fetchYoutubeAccounts(
  signal?: AbortSignal,
): Promise<YoutubeAccount[]> {
  const pageId = getYoutubePageId();
  const body = await postInnertube(
    "account/accounts_list",
    {
      accountReadMask: {
        returnOwner: true,
        returnBrandAccounts: true,
        returnPersonaAccounts: false,
      },
      callCircumstance: "SWITCHING_USERS_FULL",
    },
    { profile: TV_ACCOUNT_PROFILE, signal },
  );

  const accounts = parseYoutubeAccounts(body);
  const selectionIsStale =
    Boolean(pageId) &&
    pageId === getYoutubePageId() &&
    accounts.length > 0 &&
    !accounts.some((account) => account.pageId === pageId);
  if (selectionIsStale) selectYoutubePageId(null);

  return markSelectedAccount(accounts, pageId);
}

export function selectedYoutubeAccount(
  accounts: YoutubeAccount[],
): YoutubeAccount | null {
  return accounts.find((account) => account.isSelected) ?? accounts[0] ?? null;
}

export async function fetchYoutubeAccount(
  signal?: AbortSignal,
): Promise<YoutubeAccount | null> {
  const accounts = await fetchYoutubeAccounts(signal);
  return selectedYoutubeAccount(accounts);
}
