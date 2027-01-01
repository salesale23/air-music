import type {
  ArtistAlbum as AlbumEntry,
  ArtistDetails as ArtistInfo,
  ArtistRelease as ReleaseEntry,
} from "../types";
import {
  asArray as jsonArray,
  asRecord as asObj,
  findFirst as firstMatch,
  walkRecords as walkJson,
} from "@air/shared/json";
import {
  getPageType as pageKindOf,
  getRuns as runsOf,
  getText as textOf,
  yearFromRuns as yearOf,
} from "./text";
import { coverFromThumbnail as coverOf } from "./thumbnail";
import { hasExplicitBadge as explicitOf } from "./track";
import {
  mapInnertubeBrowseTracks as browseTracksOf,
  microformatCover as microCoverOf,
} from "./collection";
import * as listenerStats from "./monthlyListeners";

const toPattern = (re: RegExp): RegExp => re;

const LISTENER_PATTERN = toPattern(
  /[\d.,]+[KMBkmb]?\s*(?:monthly (?:audience|listeners)|слушателей за месяц|слухачів за місяць)/i,
);

function pickHeader(payload: unknown) {
  return (
    firstMatch(payload, "musicImmersiveHeaderRenderer") ??
    firstMatch(payload, "musicVisualHeaderRenderer") ??
    firstMatch(payload, "musicHeaderRenderer") ??
    firstMatch(payload, "musicResponsiveHeaderRenderer")
  );
}

type MaybeRecord = Record<string, unknown> | undefined;

function readListeners(hdr: MaybeRecord): string | undefined {
  if (!hdr) return undefined;
  const literal = textOf(hdr.monthlyListenerCount);
  if (literal) return literal;
  const labelText = asObj(
    asObj(asObj(hdr.monthlyListenerCount)?.accessibility)?.accessibilityData,
  )?.label;
  if (typeof labelText === "string" && labelText.trim())
    return labelText.trim();
  return (
    textOf(hdr.subtitle)?.match(LISTENER_PATTERN)?.[0] ??
    textOf(hdr.secondSubtitle)?.match(LISTENER_PATTERN)?.[0]
  );
}

function readFollowers(hdr: MaybeRecord): number | undefined {
  const button = asObj(asObj(hdr?.subscriptionButton)?.subscribeButtonRenderer);
  return listenerStats.parseMonthlyListenersCount(
    textOf(button?.subscriberCountText),
  );
}

function toReleaseTile(entry: unknown): AlbumEntry | null {
  const tile = asObj(asObj(entry)?.musicTwoRowItemRenderer);
  const headingRuns = runsOf(tile?.title)[0];
  const target =
    asObj(asObj(headingRuns?.navigationEndpoint)?.browseEndpoint) ??
    asObj(asObj(tile?.navigationEndpoint)?.browseEndpoint);
  const title = textOf(tile?.title);
  if (
    pageKindOf(target) !== "MUSIC_PAGE_TYPE_ALBUM" ||
    typeof target?.browseId !== "string" ||
    !title
  )
    return null;
  const releaseYear = yearOf(tile?.subtitle);
  const artwork = coverOf(tile?.thumbnailRenderer);
  return {
    id: target.browseId,
    title,
    ...(releaseYear ? { year: releaseYear } : {}),
    ...(artwork ? { cover: artwork } : {}),
    explicit: explicitOf(tile),
  };
}

function kindOfRelease(entry: unknown): ReleaseEntry["releaseType"] {
  const tile = asObj(asObj(entry)?.musicTwoRowItemRenderer);
  const firstWord = runsOf(tile?.subtitle)[0]?.text;
  return typeof firstWord === "string" &&
    firstWord.trim().toLowerCase() === "ep"
    ? "ep"
    : "single";
}

type ShelfKind = "albums" | "singles";

type ShelfCarousel = {
  kind: ShelfKind;
  shelf: Record<string, unknown>;
};

function findCarousels(payload: unknown): ShelfCarousel[] {
  const result: ShelfCarousel[] = [];
  walkJson(payload, (node) => {
    const shelf = asObj(node.musicCarouselShelfRenderer);
    if (!shelf) return false;
    const hdr = asObj(
      asObj(shelf.header)?.musicCarouselShelfBasicHeaderRenderer,
    );
    const shelfName = textOf(hdr?.title)?.toLowerCase();
    if (shelfName === "albums") result.push({ kind: "albums", shelf });
    else if (shelfName === "singles & eps")
      result.push({ kind: "singles", shelf });
    return true;
  });
  return result;
}

function gatherReleases(payload: unknown): {
  albums: AlbumEntry[];
  singles: ReleaseEntry[];
} {
  const albumList: AlbumEntry[] = [];
  const singleList: ReleaseEntry[] = [];
  const visited = new Set<string>();
  for (const { kind, shelf } of findCarousels(payload)) {
    for (const entry of jsonArray(shelf.contents)) {
      const release = toReleaseTile(entry);
      if (!release || visited.has(release.id)) continue;
      visited.add(release.id);
      if (kind === "albums") albumList.push(release);
      else singleList.push({ ...release, releaseType: kindOfRelease(entry) });
    }
  }
  return { albums: albumList, singles: singleList };
}

export const mapInnertubeArtistDetails = (
  id: string,
  payload: unknown,
): ArtistInfo | null => {
  const hdr = pickHeader(payload);
  const artistName = textOf(hdr?.title);
  if (!artistName) return null;
  const listenerLabel = readListeners(hdr);
  const followerCount = readFollowers(hdr);
  const biography = textOf(hdr?.description)?.trim();
  const artwork =
    microCoverOf(payload, true) ?? coverOf(hdr?.thumbnail, { isArtist: true });
  const releaseSet = gatherReleases(payload);
  return {
    type: "artist",
    id,
    name: artistName,
    verified: listenerStats.isVerifiedArtist(listenerLabel),
    ...(artwork ? { cover: artwork } : {}),
    ...(listenerLabel ? { monthlyListeners: listenerLabel } : {}),
    ...(followerCount !== undefined ? { followers: followerCount } : {}),
    ...(biography ? { bio: biography } : {}),
    tracks: browseTracksOf(payload, [{ id, name: artistName }]),
    albums: releaseSet.albums,
    singles: releaseSet.singles,
  };
};

export const getArtistTopSongsBrowse = (
  payload: unknown,
): { browseId: string; params?: string } | undefined => {
  let result: { browseId: string; params?: string } | undefined;
  walkJson(payload, (node) => {
    if (result) return true;
    const shelf = asObj(node.musicShelfRenderer);
    if (!shelf) return false;
    const headingRuns = runsOf(shelf.title)[0];
    const target =
      asObj(asObj(headingRuns?.navigationEndpoint)?.browseEndpoint) ??
      asObj(asObj(shelf.bottomEndpoint)?.browseEndpoint);
    if (typeof target?.browseId !== "string") return false;
    result = {
      browseId: target.browseId,
      ...(typeof target.params === "string" ? { params: target.params } : {}),
    };
    return true;
  });
  return result;
};

export type ArtistBrowse = {
  browseId: string;
  params?: string;
};

export const getArtistDiscographyBrowses = (
  payload: unknown,
): Partial<Record<ShelfKind, ArtistBrowse>> => {
  const result: Partial<Record<ShelfKind, ArtistBrowse>> = {};
  for (const { kind, shelf } of findCarousels(payload)) {
    const hdr = asObj(
      asObj(shelf.header)?.musicCarouselShelfBasicHeaderRenderer,
    );
    const moreButton = asObj(asObj(hdr?.moreContentButton)?.buttonRenderer);
    const target =
      asObj(asObj(runsOf(hdr?.title)[0]?.navigationEndpoint)?.browseEndpoint) ??
      asObj(asObj(moreButton?.navigationEndpoint)?.browseEndpoint);
    if (
      pageKindOf(target) !== "MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY" ||
      typeof target?.browseId !== "string"
    )
      continue;
    result[kind] ??= {
      browseId: target.browseId,
      ...(typeof target.params === "string" ? { params: target.params } : {}),
    };
  }
  return result;
};

function flatGridItems(payload: unknown): unknown[] {
  const items: unknown[] = [];
  walkJson(payload, (node) => {
    const grid = asObj(node.gridRenderer);
    if (!grid) return false;
    items.push(...jsonArray(grid.items));
    return true;
  });
  return items;
}

export const mapDiscographyAlbums = (payload: unknown): AlbumEntry[] => {
  const albumList: AlbumEntry[] = [];
  const visited = new Set<string>();
  for (const entry of flatGridItems(payload)) {
    const release = toReleaseTile(entry);
    if (!release || visited.has(release.id)) continue;
    visited.add(release.id);
    albumList.push(release);
  }
  return albumList;
};

export const mapDiscographySingles = (payload: unknown): ReleaseEntry[] => {
  const singleList: ReleaseEntry[] = [];
  const visited = new Set<string>();
  for (const entry of flatGridItems(payload)) {
    const release = toReleaseTile(entry);
    if (!release || visited.has(release.id)) continue;
    visited.add(release.id);
    singleList.push({ ...release, releaseType: kindOfRelease(entry) });
  }
  return singleList;
};
