// Artist feature surface: page, loading skeleton, links, avatars and helpers.
import ArtistPage from "./ui/ArtistPage";
import ArtistPageSkeleton from "./ui/ArtistPageSkeleton";
import ArtistLink from "./ui/ArtistLink";
import type { ArtistLinkProps } from "./ui/ArtistLink";
import ArtistAvatar from "./ui/ArtistAvatar";
import type { ArtistAvatarProps } from "./ui/ArtistAvatar";
import { useArtistAvatar } from "./hooks/useArtistAvatar";
import { primaryArtistId, sizedAvatarUrl } from "./lib/artistAvatar";

export {
  ArtistPage,
  ArtistPageSkeleton,
  ArtistLink,
  ArtistAvatar,
  useArtistAvatar,
  primaryArtistId,
  sizedAvatarUrl,
};
export type { ArtistLinkProps, ArtistAvatarProps };
