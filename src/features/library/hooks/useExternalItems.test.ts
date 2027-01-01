import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  readScreenCache as readCache,
  writeScreenCache as writeCache,
} from "@/shared/cache/screenCache";
import type { LibraryItemViewModel as Item } from "../types";
import {
  forgetSavedItem as forget,
  rememberSavedItem as remember,
} from "./useExternalItems";

vi.mock("@/shared/api", () => {
  const api = { listSavedCollections: vi.fn() };
  const session = () => ({ user: { id: "user-1" } });
  const passthrough = (url: string) => url;
  return {
    api,
    getAuthSession: session,
    mediaUrl: passthrough,
    toMaxQualityAvatarUrl: passthrough,
  };
});

const CACHE_KEY = "library:saved:playlist:user-1";
const COVER_URL = "https://covers.example/a.jpg";
const HREF = "/collection?type=playlist&id=VLPL123";
const SNAPSHOT = { title: "Night Drive" };

const cachedItems = (): Item[] | undefined =>
  readCache<Item[]>(CACHE_KEY)?.data;

const SUITE = "saved items before the server answers";
const T_FIRST = "puts a saved playlist first with its snapshot";
const T_TWICE = "does not list the same playlist twice when saved again";
const T_DROPS = "drops a removed playlist right away";

describe(SUITE, () => {
  beforeEach(() => {
    writeCache<Item[]>(CACHE_KEY, []);
  });

  it(T_FIRST, () => {
    remember({
      type: "playlist",
      id: "VLPL123",
      snapshot: {
        title: "Night Drive",
        author: "Someone",
        cover: { url: COVER_URL },
        trackCount: 12,
      },
    });
    const [entry] = cachedItems() ?? [];
    expect(entry).toMatchObject({
      id: "VLPL123",
      title: "Night Drive",
      subtitle: "Someone",
      imageUrl: COVER_URL,
      kind: "playlist",
      href: HREF,
      isOwned: false,
    });
    expect(Date.now() - Date.parse(entry.addedAt)).toBeLessThan(1000);
  });

  it(T_TWICE, () => {
    const input = {
      type: "playlist" as const,
      id: "VLPL123",
      snapshot: SNAPSHOT,
    };
    remember(input);
    remember(input);
    expect(cachedItems()?.map((item) => item.id)).toEqual(["VLPL123"]);
  });

  it(T_DROPS, () => {
    remember({
      type: "playlist",
      id: "VLPL123",
      snapshot: SNAPSHOT,
    });
    forget("playlist", "VLPL123");
    expect(cachedItems()).toEqual([]);
  });
});
