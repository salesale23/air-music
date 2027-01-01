import { createTranslatorSync, getStoredLocale } from "@/languages";
import { showToast } from "@/shared/ui";
import {
  fetchYoutubeAccount,
  fetchYoutubeAccountPlaylists,
} from "@/shared/youtube";

function localized(key: string, fallback: string): string {
  const translated = createTranslatorSync(getStoredLocale())(key);
  if (!translated || translated === key) return fallback;
  return translated;
}

/** a toast saying which account was just linked, after warming the playlists cache */
export async function announceYoutubeConnected(): Promise<void> {
  void fetchYoutubeAccountPlaylists().catch(() => []);
  const account = await fetchYoutubeAccount().catch(() => null);

  const shown = account
    ? [account.name, account.email].filter(Boolean).join(" · ")
    : undefined;
  showToast(
    localized("youtube_auth.connected", "YouTube connected"),
    "checkmark",
    shown ? { description: shown } : undefined,
  );
}
