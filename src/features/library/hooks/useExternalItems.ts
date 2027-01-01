import { useEffect } from "react";
import {
  api,
  getAuthSession,
  mediaUrl,
  toMaxQualityAvatarUrl,
} from "@/shared/api";
import type {
  ArtistSnapshotInput,
  CollectionSnapshotInput,
} from "@/shared/contracts";
import { readScreenCache, writeScreenCache } from "@/shared/cache/screenCache";
import {
  freshFor,
  revalidateResource,
  useCachedResource,
} from "@/shared/cache/useCachedResource";
import { useSessionOwner } from "@/features/home/hooks/sessionAwareLoad";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import type { LibraryItemViewModel } from "../types";

export type EntityType = "album" | "artist" | "playlist";

const EMPTY_ITEMS: LibraryItemViewModel[] = [];
const SAVED_ITEMS_POLICY = { isFresh: freshFor(5 * 60_000) };

function translate(
  key: string,
  vars?: Record<string, string | number>,
): string {
  return createTranslatorSync(getStoredLocale())(key, vars);
}

function hrefOf(type: EntityType, id: string): string {
  const encoded = encodeURIComponent(id);
  if (type === "artist") return `/artist?id=${encoded}`;
  return `/collection?type=${type}&id=${encoded}`;
}

function savedArtist(
  id: string,
  snapshot: ArtistSnapshotInput | null | undefined,
  savedAt: string,
): LibraryItemViewModel {
  const cover = snapshot?.cover;
  const imageUrl = cover ? toMaxQualityAvatarUrl(mediaUrl(cover.url)) : "";
  return {
    id,
    title: snapshot?.name ?? id,
    subtitle: translate("common.artist"),
    imageUrl,
    kind: "artist",
    href: hrefOf("artist", id),
    addedAt: savedAt,
    isOwned: false,
  };
}

function savedCollection(
  type: "album" | "playlist",
  id: string,
  snapshot: CollectionSnapshotInput | null | undefined,
  savedAt: string,
): LibraryItemViewModel {
  const trackCount = snapshot?.trackCount;
  const tracks = trackCount
    ? translate("common.tracks", { count: trackCount })
    : undefined;
  const author = snapshot?.author;
  let subtitle: string;
  if (type === "playlist") {
    subtitle = author || tracks || translate("common.playlist");
  } else {
    subtitle = [author, tracks].filter(Boolean).join(" • ");
  }
  return {
    id,
    title: snapshot?.title ?? id,
    subtitle,
    imageUrl: snapshot?.cover ? mediaUrl(snapshot.cover.url) : "",
    kind: type,
    href: hrefOf(type, id),
    addedAt: savedAt,
    trackCount,
    isOwned: false,
  };
}

/** saved rows are written before the server answers; old rows may hold only an id */
async function loadSavedItems(
  type: EntityType,
): Promise<LibraryItemViewModel[]> {
  if (type === "artist") {
    const { items } = await api.listSavedCollections("artists");
    return items.map((entry) =>
      savedArtist(entry.id, entry.snapshot, entry.savedAt),
    );
  }
  const list = type === "album" ? "albums" : "playlists";
  const { items } = await api.listSavedCollections(list);
  return items.map((entry) =>
    savedCollection(type, entry.id, entry.snapshot, entry.savedAt),
  );
}

function savedItemsKey(type: EntityType, owner: string): string {
  return `library:saved:${type}:${owner}`;
}

function currentSavedItems(type: EntityType) {
  const owner = getAuthSession()?.user?.id;
  if (!owner) return null;
  const key = savedItemsKey(type, owner);
  const cached = readScreenCache<LibraryItemViewModel[]>(key);
  return { key, items: cached?.data };
}

export type SavedItemInput =
  | { type: "artist"; id: string; snapshot: ArtistSnapshotInput }
  | {
      type: "album" | "playlist";
      id: string;
      snapshot: CollectionSnapshotInput;
    };

export function rememberSavedItem(input: SavedItemInput) {
  const current = currentSavedItems(input.type);
  if (!current) return;
  const savedAt = new Date().toISOString();
  const item =
    input.type === "artist"
      ? savedArtist(input.id, input.snapshot, savedAt)
      : savedCollection(input.type, input.id, input.snapshot, savedAt);
  const previous = (current.items ?? []).filter(
    (entry) => entry.id !== input.id,
  );
  writeScreenCache(current.key, [item, ...previous]);
}

export function forgetSavedItem(type: EntityType, id: string) {
  const current = currentSavedItems(type);
  const items = current?.items;
  if (!current || !items) return;
  if (!items.some((entry) => entry.id === id)) return;
  writeScreenCache(
    current.key,
    items.filter((entry) => entry.id !== id),
  );
}

export function reloadSavedItems(type: EntityType) {
  const current = currentSavedItems(type);
  if (!current) return;
  void revalidateResource(current.key, () => loadSavedItems(type), {
    force: true,
  });
}

export function useExternalItems(type: EntityType) {
  const owner = useSessionOwner();
  const key = savedItemsKey(type, owner);
  const { data, isLoading } = useCachedResource(
    key,
    () => loadSavedItems(type),
    SAVED_ITEMS_POLICY,
  );

  useEffect(() => {
    const refresh = () => {
      void revalidateResource(key, () => loadSavedItems(type), { force: true });
    };
    window.addEventListener("library:changed", refresh);
    return () => window.removeEventListener("library:changed", refresh);
  }, [key, type]);

  return { data: data ?? EMPTY_ITEMS, isLoading };
}
