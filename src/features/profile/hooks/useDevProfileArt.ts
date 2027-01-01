interface ProfileArt {
  avatarUrl: string | null;
}

const NO_PROFILE_ART: ProfileArt = { avatarUrl: null };

export function useDevProfileArt(): ProfileArt {
  return NO_PROFILE_ART;
}
