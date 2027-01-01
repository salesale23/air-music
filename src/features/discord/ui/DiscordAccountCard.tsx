import { DiscordFill as DiscordMark } from "@mingcute/react";
import {
  getTranslationsForAllLocales as allLocaleStrings,
  useTranslation as useTr,
} from "@/languages";
import { AccountCard as Card, ToggleSwitch as Switch } from "@/shared/ui";
import { AppImage as CoverImage } from "@/features/covers";
import type { DiscordConnectionStatus as LinkStatus } from "../contracts";
import { useDiscordStatus as useStatus } from "../hooks/useDiscordStatus";
import { useDiscordSettingsStore as useSettings } from "../store/discordSettingsStore";

interface DiscordAccountCardProps {
  searchQuery?: string;
}

type Translate = ReturnType<typeof useTr>["t"];

const SEARCH_TERMS = [
  "settings.discord.enable.title",
  "settings.discord.enable.description",
  "settings.discord.app.title",
  "settings.discord.app.on",
  "settings.discord.app.off",
] as const;

function haystackMatches(texts: string[], query: string): boolean {
  const needle = query.toLowerCase().trim();
  return texts.some((text) => text.toLowerCase().includes(needle));
}

/** what the card says under the title: off, waiting for discord, connected as someone, or just on */
function describeStatus(
  tr: Translate,
  enabled: boolean,
  loading: boolean,
  status: LinkStatus,
): string {
  if (!enabled) return tr("settings.discord.app.off");
  if (!status.connected && !loading) {
    return tr("settings.discord.app.waiting");
  }
  if (status.connected && status.username) {
    return (
      tr("settings.discord.app.on_as", { user: status.username }) ||
      `Rich Presence is on as ${status.username}`
    );
  }
  return tr("settings.discord.app.on");
}

export default function DiscordAccountCard({
  searchQuery: query,
}: DiscordAccountCardProps = {}) {
  const { t: tr } = useTr();
  const { status: linkStatus, loading } = useStatus();
  const enabled = useSettings((state) => state.enabled);
  const setEnabled = useSettings((state) => state.setEnabled);

  const title = tr("settings.discord.app.title");
  const subtitle = describeStatus(tr, enabled, loading, linkStatus);

  if (query?.trim()) {
    const haystack = [
      title,
      subtitle,
      linkStatus.username ?? "",
      ...SEARCH_TERMS.flatMap((key) => allLocaleStrings(key)),
    ];
    if (!haystackMatches(haystack, query)) return null;
  }

  return (
    <Card
      media={
        linkStatus.avatarUrl ? (
          <CoverImage src={linkStatus.avatarUrl} alt="" fill />
        ) : undefined
      }
      placeholderIcon={<DiscordMark size={18} />}
      title={title}
      subtitle={subtitle}
      loading={loading}
      action={<Switch checked={enabled} onChange={setEnabled} />}
    />
  );
}
