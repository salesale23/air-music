import { useEffect, useState } from "react";
import {
  LuRadio,
  LuStepForward,
  LuListPlus,
  LuHeart,
  LuPlus,
  LuTrash2,
  LuFolderPlus,
  LuEraser,
  LuEyeOff,
  LuUserX,
  LuSparkles,
} from "react-icons/lu";
// oxlint-disable-next-line no-unused-vars
import { ShareForwardLine } from "@mingcute/react";
import type { DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import type { HiddenKind } from "@/shared/api";
import type { TrackArtist } from "@/shared/types";
import { playerEngine } from "../engine/playerEngine";
import {
  usePlaylistsList,
  useToggleTrackLike,
  useIsTrackLiked,
  useModalStore,
} from "@/features/library";
import { useTranslation } from "@/languages";
import { showToast } from "@/shared/ui";
import { openShare } from "@/features/share/store/shareStore";
import { isLocalTrackId } from "@/shared/media/local";
import { useIsTrackCached } from "@/features/library/cached/hooks/useIsTrackCached";
import { removeTrackFromCache } from "@/shared/utils/cacheManager";
import { hasStoredLyrics } from "@/features/lyrics";
import {
  firstArtist,
  isHiddenTrack,
  useHiddenStore,
} from "../store/hiddenStore";
import { useSharedAirStore } from "@/features/shared-air/store/sharedAirStore";
import { sharedAirResultKey } from "@/features/shared-air/lib/sharedAirMessages";
import { usePersonalizationStore } from "@/features/personalization";
import { clientCatalog } from "@/shared/api/clientCatalog";

const CLOUD_ONLY_ITEMS = new Set([
  "start-radio",
  "like-track",
  "unlike-track",
  "add-to-playlist",
  "remove-from-playlist",
  "share",
  "hide-song",
  "hide-artist",
  "add-to-shared-air",
]);

const LIKE_ON_CLASS = "fill-accent-brand-text text-accent-brand-text";
const LIKE_OFF_CLASS = "text-text-secondary";

export interface SongMenuContext {
  id?: string;
  title: string;
  artists: string;
  artistId?: string;
  artistList?: TrackArtist[];
  coverUrl: string;
  duration?: string;
  durationMs?: number;
  searchType?: "track" | "album" | "artist" | "playlist";
  totalTracks?: number;
  playlistId?: string;
  playlistItemId?: string;
  playlistTitle?: string;
  /** play queue rows: adds "Remove from queue" (the queue animates the row out) */
  onRemoveFromQueue?: () => void;
  onRemoveFromDevice?: () => void;
}

function menuEntry(
  id: string,
  label: string,
  icon: React.ReactNode,
  onClick: () => void | Promise<void>,
  danger = false,
): DropdownMenuItem {
  const item: DropdownMenuItem = { id, label, icon, onClick };
  if (danger) item.danger = true;
  return item;
}

export function useSongMenuItems(ctx: SongMenuContext): DropdownMenuItem[] {
  const { t: tr } = useTranslation();
  const {
    id,
    title,
    artists,
    artistId,
    artistList,
    coverUrl,
    duration,
    durationMs,
    searchType,
    totalTracks,
    playlistId,
    playlistItemId,
    playlistTitle,
    onRemoveFromQueue,
    onRemoveFromDevice,
  } = ctx;

  const { data: playlistsData } = usePlaylistsList();
  const toggleLike = useToggleTrackLike();
  const liked = useIsTrackLiked(id);
  const isTrack = searchType === "track" || !searchType;
  const audioCached = useIsTrackCached(isTrack ? id : undefined);
  const [lyricsStored, setLyricsStored] = useState(false);

  useEffect(() => {
    if (!id || !isTrack) {
      setLyricsStored(false);
      return;
    }
    let live = true;
    void hasStoredLyrics(id).then((stored) => {
      if (live) setLyricsStored(stored);
    });
    return () => {
      live = false;
    };
  }, [id, isTrack]);

  const cached = audioCached || lyricsStored;
  const signedIn = useHiddenStore((state) => state.userId !== null);
  const hiddenItems = useHiddenStore((state) => state.items);
  const artist = firstArtist(artists);
  // Shared Air: a joined guest can ask the host to queue the song
  const sharedAirGuest = useSharedAirStore(
    (state) => state.role === "guest" && state.guest !== null,
  );
  const guestAddToSharedAir = useSharedAirStore((state) => state.guestAdd);
  const trackLabel = artists ? `${title} — ${artists}` : title;

  const hideFromRecommendations = async (kind: HiddenKind) => {
    if (!id) return;
    try {
      const item = await useHiddenStore
        .getState()
        .hide(kind, { id, title, artist, durationMs, coverUrl });
      playerEngine.dropHidden();
      const message =
        kind === "artist" ? "common.hidden_artist" : "common.hidden_song";
      showToast(tr(message), "checkmark", {
        description: tr("common.hidden_hint"),
        action: {
          label: tr("common.undo"),
          onClick: () => void useHiddenStore.getState().restore(item.id),
        },
      });
    } catch {
      showToast(tr("common.hide_failed"), "error");
    }
  };

  const recommendAgain = (hiddenId: string) => {
    void useHiddenStore
      .getState()
      .restore(hiddenId)
      .then(() =>
        showToast(tr("common.recommended_again"), "checkmark", {
          description: trackLabel,
        }),
      )
      .catch(() => showToast(tr("common.hide_failed"), "error"));
  };

  const hideItems = (): DropdownMenuItem[] => {
    void signedIn;
    return [];
    // oxlint-disable-next-line no-unreachable
    if (!id || !artist) return [];
    const hiddenAs = (kind: HiddenKind) =>
      hiddenItems.find(
        (item) =>
          item.kind === kind &&
          isHiddenTrack({ id: id ?? "", title, artists }, [item]),
      );
    const song = hiddenAs("track");
    const byArtist = hiddenAs("artist");
    return [
      menuEntry(
        "hide-song",
        song
          ? tr("common.recommend_song_again")
          : tr("common.dont_recommend_song"),
        <LuEyeOff size={15} />,
        () =>
          song
            ? recommendAgain(song.id)
            : void hideFromRecommendations("track"),
      ),
      menuEntry(
        "hide-artist",
        byArtist
          ? tr("common.recommend_artist_again")
          : tr("common.dont_recommend_artist"),
        <LuUserX size={15} />,
        () =>
          byArtist
            ? recommendAgain(byArtist.id)
            : void hideFromRecommendations("artist"),
      ),
    ];
  };

  const handleRemoveFromCache = () => {
    if (!id) return;
    void removeTrackFromCache(id).then(() => {
      setLyricsStored(false);
      playerEngine.refreshLyricsOf(new Set([id]));
      showToast(tr("common.removed_from_cache"), "checkmark", {
        description: trackLabel,
      });
    });
  };

  const handleLike = () => {
    if (!id) return;
    toggleLike(id);
  };

  const handleShare = () => {
    if (!id) return;
    openShare({
      kind: searchType || "track",
      itemId: id,
      title,
      subtitle: artists,
      artworkUrl: coverUrl,
    });
  };

  const buildMenu = (): DropdownMenuItem[] => {
    void handleShare;
    /** The Track object the playback actions act on. */
    const contextTrack = {
      id: id ?? "",
      title,
      artists,
      artistId,
      artistList,
      coverUrl,
      durationMs: durationMs ?? 0,
      playCount: 0,
    };

    const trackActions = (): DropdownMenuItem[] => [
      menuEntry(
        "start-radio",
        tr("common.start_radio"),
        <LuRadio size={15} />,
        () => {
          if (!id) return;
          void playerEngine.startRadioStation(contextTrack);
        },
      ),
      menuEntry(
        "play-next",
        tr("common.play_next"),
        <LuStepForward size={15} />,
        () => {
          if (!id) return;
          playerEngine.playNext(contextTrack);
        },
      ),
      menuEntry(
        "add-to-queue",
        tr("common.add_to_queue"),
        <LuListPlus size={15} />,
        () => {
          if (!id) return;
          playerEngine.addToQueue(contextTrack);
          showToast(tr("common.added_to_queue"), "checkmark", {
            description: trackLabel,
          });
        },
      ),
      ...(sharedAirGuest
        ? [
            menuEntry(
              "add-to-shared-air",
              tr("shared_air.add_to_queue"),
              <LuRadio size={15} />,
              () => {
                if (!id) return;
                void guestAddToSharedAir(contextTrack).then((result) => {
                  if (result.ok) return;
                  showToast(tr("shared_air.add_failed"), "error", {
                    description: tr(sharedAirResultKey(result.error)),
                  });
                });
              },
            ),
          ]
        : []),
      menuEntry(
        liked ? "unlike-track" : "like-track",
        liked ? tr("common.unlike") : tr("common.like"),
        <LuHeart
          size={15}
          className={liked ? LIKE_ON_CLASS : LIKE_OFF_CLASS}
        />,
        handleLike,
      ),
      menuEntry(
        "add-to-playlist",
        tr("common.add_to_playlist"),
        <LuPlus size={15} />,
        () => {
          if (!id) return;
          useModalStore.getState().openAddToPlaylist({
            id,
            title,
            artists,
            coverUrl,
            duration,
            playlists: playlistsData?.playlists ?? [],
          });
        },
      ),
      menuEntry(
        "not-interested",
        tr("common.not_interested"),
        <LuUserX size={15} />,
        () => {
          if (!id) return;
          const now = Date.now();
          const trackId = id;
          const store = usePersonalizationStore.getState();
          store.addNotInterested({
            id: trackId,
            title,
            artist: artist || artists,
            ...(artistId ? { artistId } : {}),
            at: now,
          });
          showToast(tr("common.not_interested_done"), "checkmark", {
            description: tr("common.not_interested_hint"),
            action: {
              label: tr("common.undo"),
              onClick: () =>
                usePersonalizationStore.getState().removeNotInterested(trackId),
            },
          });
          playerEngine.dropNotInterested();
          // Best effort: learn the song's genre/tags in the background to show less similar music.
          if (!isLocalTrackId(trackId)) {
            void clientCatalog
              .getTrack(trackId)
              .then((details) => {
                const info = details as { genre?: string; tags?: string[] };
                const genre = typeof info.genre === "string" ? info.genre : undefined;
                const tags = Array.isArray(info.tags) ? info.tags : undefined;
                if (!genre && (!tags || tags.length === 0)) return;
                const latest = usePersonalizationStore
                  .getState()
                  .notInterested.find((entry) => entry.id === trackId);
                if (!latest) return;
                usePersonalizationStore.getState().addNotInterested({
                  ...latest,
                  ...(latest.genre ? {} : genre ? { genre } : {}),
                  ...(latest.tags && latest.tags.length > 0 ? {} : tags && tags.length > 0 ? { tags } : {}),
                });
              })
              .catch(() => undefined);
          }
        },
      ),
      menuEntry(
        "mark-as-ai",
        tr("common.mark_as_ai"),
        <LuSparkles size={15} />,
        () => {
          if (!id) return;
          const store = usePersonalizationStore.getState();
          // Marks the song as AI and blocks its uploader with it, so every song from that
          // channel/account is hidden too. One undo reverts both.
          const undo = store.markTracksAsAi([{ id }]);
          showToast(tr("common.mark_as_ai_done"), "checkmark", {
            description: tr("common.mark_as_ai_hint"),
            action: {
              label: tr("common.undo"),
              onClick: () =>
                usePersonalizationStore.getState().undoMarkAi(undo),
            },
          });
          playerEngine.applyAiDetectionChange();
        },
      ),
      ...hideItems(),
    ];

    if (isTrack) {
      if (playlistId) {
        return [
          ...trackActions(),
          menuEntry(
            "remove-from-playlist",
            tr("common.remove_from_playlist"),
            <LuTrash2 size={15} />,
            () => {
              if (!id) return;
              useModalStore.getState().openRemoveFromPlaylist({
                trackId: id,
                playlistItemId,
                trackTitle: title,
                trackArtists: artists,
                trackCoverUrl: coverUrl,
                playlistId,
                playlistTitle,
              });
            },
            true,
          ),
        ];
      }

      return [
        ...trackActions(),
        ...(onRemoveFromQueue
          ? [
              menuEntry(
                "remove-from-queue",
                tr("common.remove_from_queue"),
                <LuTrash2 size={15} />,
                onRemoveFromQueue,
                true,
              ),
            ]
          : []),
      ];
    }

    return [
      menuEntry(
        "add-to-library",
        tr("common.add_to_library"),
        <LuFolderPlus size={15} />,
        () => {
          if (!id) return;
          useModalStore.getState().openAddToLibrary({
            id,
            title,
            coverUrl,
            type: (searchType as "album" | "artist" | "playlist") || "album",
            subtitle: artists,
            totalTracks,
          });
        },
      ),
    ];
  };

  const items = buildMenu();
  if (!isLocalTrackId(id)) {
    if (!cached) return items;
    const cacheEntry = menuEntry(
      "remove-from-cache",
      tr("common.remove_from_cache"),
      <LuEraser size={15} />,
      handleRemoveFromCache,
    );
    const firstDanger = items.findIndex((item) => item.danger);
    if (firstDanger === -1) return [...items, cacheEntry];
    return [
      ...items.slice(0, firstDanger),
      cacheEntry,
      ...items.slice(firstDanger),
    ];
  }
  const deviceItems = items.filter((item) => !CLOUD_ONLY_ITEMS.has(item.id));
  if (!onRemoveFromDevice) return deviceItems;
  return [
    ...deviceItems,
    menuEntry(
      "remove-from-device",
      tr("library.local.remove"),
      <LuTrash2 size={15} />,
      onRemoveFromDevice,
      true,
    ),
  ];
}
