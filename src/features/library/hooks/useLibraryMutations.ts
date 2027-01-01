import { useCallback, useState } from "react";
import { api } from "@/shared/api";
import type { Track } from "@/shared/types";
import { isPersonalYoutubeSystemPlaylist } from "@/shared/youtube";
import {
  notifyLibraryChanged,
  evictPlaylistFromCache,
  rememberCreatedPlaylist,
} from "./usePlaylists";
import {
  forgetSavedItem,
  rememberSavedItem,
  reloadSavedItems,
  type SavedItemInput,
} from "./useExternalItems";
import { setTrackLiked, toggleTrackLike } from "./useLikedTracks";

type Options = {
  onSuccess?: (...args: any[]) => void;
  onError?: (error: unknown) => void;
  onSettled?: () => void;
};

type AddTrackInput = { playlistId: string; trackId: string; track?: Track };
type AddTrackListInput = { playlistId: string; trackIds: string[] };
type RemoveTrackInput = { playlistId: string; itemId: string };
type ReorderInput = {
  playlistId: string;
  itemId: string;
  beforeItemId: string | null;
  revision: number;
};
type CreateInput = { title: string; description?: string };
type RemoveExternalInput = {
  type: "album" | "artist" | "playlist";
  id: string;
  isOwned?: boolean;
};
type TrackMutationInput = string | { trackId: string; [key: string]: unknown };

/** Starts a mutation without returning its promise and forwards each outcome. */
function runInBackground<T>(
  mutateAsync: (input: T) => Promise<unknown>,
  input: T,
  options?: Options,
) {
  void mutateAsync(input)
    .then((value) => options?.onSuccess?.(value))
    .catch((error) => options?.onError?.(error))
    .finally(() => options?.onSettled?.());
}

function useMutation<T, R = unknown>(action: (input: T) => Promise<R>) {
  const [isPending, setIsPending] = useState(false);

  const mutateAsync = useCallback(
    async (input: T): Promise<R> => {
      setIsPending(true);
      try {
        const result = await action(input);
        notifyLibraryChanged();
        return result;
      } finally {
        setIsPending(false);
      }
    },
    [action],
  );

  const mutate = useCallback(
    (input: T, options?: Options) =>
      runInBackground(mutateAsync, input, options),
    [mutateAsync],
  );

  return { mutate, mutateAsync, isPending };
}

export function useAddPlaylistTracks() {
  return useMutation(({ playlistId, trackId, track }: AddTrackInput) =>
    api.addPlaylistTrack(playlistId, trackId, track),
  );
}

export function useAddPlaylistTrackList() {
  return useMutation(({ playlistId, trackIds }: AddTrackListInput) =>
    api.addPlaylistTracks(playlistId, trackIds),
  );
}

export function useRemovePlaylistTracks() {
  return useMutation(({ playlistId, itemId }: RemoveTrackInput) =>
    api.removePlaylistItem(playlistId, itemId),
  );
}

export function useReorderPlaylistTracks() {
  return useMutation(
    ({ playlistId, itemId, beforeItemId, revision }: ReorderInput) =>
      api.movePlaylistItem(playlistId, itemId, beforeItemId, revision),
  );
}

export function useCreatePlaylist() {
  return useMutation(async ({ title, description }: CreateInput) => {
    const playlist = await api.createPlaylist({ title, description });
    rememberCreatedPlaylist(playlist);
    return playlist;
  });
}

export function useDeletePlaylist() {
  return useMutation(async ({ playlistId }: { playlistId: string }) => {
    evictPlaylistFromCache(playlistId);
    await api.deletePlaylist(playlistId);
  });
}

export type SaveExternalItemInput = SavedItemInput;

const COLLECTION_BY_TYPE: Record<
  "album" | "artist" | "playlist",
  "albums" | "artists" | "playlists"
> = {
  album: "albums",
  artist: "artists",
  playlist: "playlists",
};

const collectionFor = (type: "album" | "artist" | "playlist") =>
  COLLECTION_BY_TYPE[type];

export function useSaveExternalItem() {
  return useMutation(async (input: SaveExternalItemInput) => {
    const blocked =
      input.type !== "artist" && isPersonalYoutubeSystemPlaylist(input.id);
    if (blocked) {
      throw new Error("Personal YouTube system playlists cannot be saved.");
    }
    rememberSavedItem(input);
    try {
      return await api.saveCollection(collectionFor(input.type), input.id);
    } catch (error) {
      reloadSavedItems(input.type);
      throw error;
    }
  });
}

async function removeExternalItem({ type, id, isOwned }: RemoveExternalInput) {
  if (type === "playlist") {
    evictPlaylistFromCache(id);
    if (isOwned === false) {
      return api.removeCollection("playlists", id);
    }
    try {
      const result = await api.deletePlaylist(id);
      await api.removeCollection("playlists", id).catch(() => {});
      return result;
    } catch (error: unknown) {
      if (isOwned === true) throw error;
      return api.removeCollection("playlists", id);
    }
  }
  return api.removeCollection(`${type}s` as "albums" | "artists", id);
}

export function useRemoveExternalItem() {
  return useMutation(async (input: RemoveExternalInput) => {
    forgetSavedItem(input.type, input.id);
    try {
      return await removeExternalItem(input);
    } catch (error) {
      reloadSavedItems(input.type);
      throw error;
    }
  });
}

const trackIdFrom = (input: TrackMutationInput) =>
  typeof input === "string" ? input : input.trackId;

function useTrackLikeMutation(liked: boolean) {
  const mutateAsync = useCallback(
    (input: TrackMutationInput) => setTrackLiked(trackIdFrom(input), liked),
    [liked],
  );

  const mutate = useCallback(
    (input: TrackMutationInput, options?: Options) =>
      runInBackground(mutateAsync, input, options),
    [mutateAsync],
  );

  return { mutate, mutateAsync, isPending: false };
}

export function useLikeTrack() {
  return useTrackLikeMutation(true);
}

export function useUnlikeTrack() {
  return useTrackLikeMutation(false);
}

export function useToggleTrackLike() {
  return useCallback(
    (
      trackId: string,
      options?: {
        onSuccess?: (liked: boolean) => void;
        onError?: (error: unknown) => void;
      },
    ): boolean => {
      const { liked, settled } = toggleTrackLike(trackId);
      void settled.then(
        () => options?.onSuccess?.(liked),
        (error) => options?.onError?.(error),
      );
      return liked;
    },
    [],
  );
}
