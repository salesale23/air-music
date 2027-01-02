import type { ReactNode } from "react";
import { DiscordFill, GithubFill } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { openExternalUrl } from "@/shared/lib/openExternal";

interface AboutLink {
  id: "discord" | "github";
  url: string;
  labelKey: string;
}

const ICON_SIZE = 17;
const LINK_BUTTON_CLASS =
  "flex h-[38px] items-center gap-[8px] rounded-item border-0 bg-fill px-[14px] text-label font-[500] text-text-primary transition-colors hover:bg-fill-hover";

const ABOUT_LINKS: ReadonlyArray<AboutLink> = [
  {
    id: "discord",
    url: "https://discord.gg/Wj4vgmwNWB",
    labelKey: "settings.about.discord",
  },
  {
    id: "github",
    url: "https://github.com/salesale23/air-music",
    labelKey: "settings.about.github",
  },
];

function openExternal(url: string): void {
  openExternalUrl(url);
}

function linkIcon(id: AboutLink["id"]): ReactNode {
  return id === "discord" ? (
    <DiscordFill size={ICON_SIZE} />
  ) : (
    <GithubFill size={ICON_SIZE} />
  );
}

export function AboutTabLinks() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      {ABOUT_LINKS.map((link) => (
        <button
          key={link.id}
          type="button"
          onClick={() => openExternal(link.url)}
          className={LINK_BUTTON_CLASS}
        >
          {linkIcon(link.id)}
          {t(link.labelKey)}
        </button>
      ))}
    </div>
  );
}
