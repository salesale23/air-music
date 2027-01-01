import type { ProfileModule as ModuleData } from "../../model/types";
import { NowPlayingModule as NowPlayingCard } from "./NowPlayingModule";
import { PlaceholderModule as EmptyCard } from "./PlaceholderModule";
import { PinnedPlaylistsModule as PinnedCard } from "./PinnedPlaylistsModule";
import { RecentModule as RecentCard } from "./RecentModule";
import { SavedAlbumsModule as SavedCard } from "./SavedAlbumsModule";
import { TopArtistsModule as ArtistsCard } from "./TopArtistsModule";
import { TopTracksModule as TracksCard } from "./TopTracksModule";

interface ProfileModuleViewProps {
  module: ModuleData;
  /** reloads an api card; supplied when it might fail to load */
  onRetry?: (moduleId: string) => Promise<void> | void;
  /** opens the picker for an empty card the owner fills by hand */
  onConfigure?: () => void;
  /** a live card without content leaves the profile (the owner's hidden list keeps it) */
  hideWhenIdle?: boolean;
}

/** renders the card matching one module's kind */
export function ProfileModuleView({
  module: entry,
  onRetry,
  onConfigure,
  hideWhenIdle,
}: ProfileModuleViewProps) {
  if (entry.kind === "placeholder") {
    const entryId = entry.id;
    const retryHandler =
      onRetry && entryId ? () => onRetry(entryId) : undefined;
    return (
      <EmptyCard
        type={entry.type}
        state={entry.state}
        onRetry={retryHandler}
        onConfigure={onConfigure}
      />
    );
  }
  if (entry.kind === "top-tracks") {
    return (
      <TracksCard
        tracks={entry.tracks}
        listenedMs={entry.listenedMs}
        range={entry.range}
      />
    );
  }
  if (entry.kind === "top-artists") {
    return <ArtistsCard artists={entry.artists} range={entry.range} />;
  }
  if (entry.kind === "pinned-playlists") {
    return <PinnedCard playlists={entry.playlists} />;
  }
  if (entry.kind === "recent") {
    return <RecentCard tracks={entry.tracks} />;
  }
  if (entry.kind === "saved-albums") {
    return <SavedCard albums={entry.albums} />;
  }
  if (entry.kind === "now-playing") {
    return <NowPlayingCard hideWhenIdle={hideWhenIdle} />;
  }
  return null;
}
