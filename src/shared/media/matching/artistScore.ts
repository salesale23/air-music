import { artistsMatch } from "./artists";
import { normalizeTrackString, toPhoneticLatin } from "./phonetic";
import { tokenSetRatio, tokenSortRatio } from "./similarity";
import type { SourceProfile } from "./sourceProfile";

export interface ArtistScore {
  artistExact: boolean;
  bestArtistRatio: number;
}

const bestPairRatio = (source: string, candidate: string) =>
  Math.max(
    tokenSortRatio(source, candidate),
    tokenSetRatio(source, candidate),
    tokenSortRatio(toPhoneticLatin(source), toPhoneticLatin(candidate)),
  );

export function computeArtistScore(
  profile: SourceProfile,
  candidateArtists: string[],
  primaryCandidateArtist: string,
): ArtistScore {
  const direct =
    artistsMatch(profile.primaryArtist, primaryCandidateArtist) ||
    (profile.meta.artist ? candidateArtists.some((a) => artistsMatch(profile.meta.artist!, a)) : false) ||
    profile.artists.some((s) => candidateArtists.some((c) => artistsMatch(s, c)));
  const inTitle = (() => {
    const phoneticTitle = toPhoneticLatin(profile.title);
    return candidateArtists.some((artist) => {
      const normalized = normalizeTrackString(artist);
      return normalized.length >= 3 && (profile.fullClean.includes(normalized) || phoneticTitle.includes(toPhoneticLatin(artist)));
    });
  })();
  if (direct || inTitle) return { artistExact: true, bestArtistRatio: 100 };

  let bestArtistRatio = 0;
  for (const sourceArtist of profile.artists) {
    for (const candidateArtist of candidateArtists) {
      bestArtistRatio = Math.max(bestArtistRatio, bestPairRatio(sourceArtist, candidateArtist));
    }
  }
  return { artistExact: bestArtistRatio >= 85, bestArtistRatio };
}