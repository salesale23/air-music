import type { ReactNode } from "react";
import {
  ExitFill,
  PlayCircleFill,
  Playlist2Fill,
  UserQuestionFill,
} from "@mingcute/react";
import { useTranslation } from "@/languages";
import { ToggleSwitch } from "@/shared/ui";
import { useYoutubePreferences } from "@/shared/youtube";
import { YoutubeAccountCard } from "@/features/youtube-auth";
import { SettingRow, SettingSection } from "../controls";

const ICON_SIZE = 20;
const ROW_KEY_PREFIX = "settings.youtube";

interface YouTubeToggleRowProps {
  /** the row's i18n base name: `${ROW_KEY_PREFIX}.${name}.title` and `.description` */
  name: string;
  icon: ReactNode;
  explained?: boolean;
  checked: boolean;
  onChange: (next: boolean) => void;
  searchQuery?: string;
}

/** one preference switch: the title and description are looked up from the row name */
function YouTubeToggleRow({
  name,
  icon,
  explained,
  checked,
  onChange,
  searchQuery,
}: YouTubeToggleRowProps) {
  const { t } = useTranslation();
  const base = `${ROW_KEY_PREFIX}.${name}`;
  const titleKey = `${base}.title`;
  const descKey = `${base}.description`;
  return (
    <SettingRow
      title={t(titleKey)}
      description={t(descKey)}
      explained={explained}
      icon={icon}
      titleKey={titleKey}
      descKey={descKey}
      searchQuery={searchQuery}
      control={<ToggleSwitch variant="rd" checked={checked} onChange={onChange} />}
    />
  );
}

export function YoutubeTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const accountPlayback = useYoutubePreferences((s) => s.accountPlayback);
  const setAccountPlayback = useYoutubePreferences((s) => s.setAccountPlayback);
  const promptSignIn = useYoutubePreferences((s) => s.promptSignIn);
  const setPromptSignIn = useYoutubePreferences((s) => s.setPromptSignIn);
  const syncLibrary = useYoutubePreferences((s) => s.syncLibrary);
  const setSyncLibrary = useYoutubePreferences((s) => s.setSyncLibrary);
  const signOutWithAir = useYoutubePreferences((s) => s.signOutWithAir);
  const setSignOutWithAir = useYoutubePreferences((s) => s.setSignOutWithAir);

  return (
    <div className="flex flex-col gap-[28px]">
      {!searchQuery?.trim() && <YoutubeAccountCard />}
      <SettingSection label={t("settings.youtube.section_playback")}>
        <YouTubeToggleRow
          name="account_playback"
          icon={<PlayCircleFill size={ICON_SIZE} />}
          explained
          checked={accountPlayback}
          onChange={setAccountPlayback}
          searchQuery={searchQuery}
        />
        <YouTubeToggleRow
          name="prompt_sign_in"
          icon={<UserQuestionFill size={ICON_SIZE} />}
          explained
          checked={promptSignIn}
          onChange={setPromptSignIn}
          searchQuery={searchQuery}
        />
        <YouTubeToggleRow
          name="sync_library"
          icon={<Playlist2Fill size={ICON_SIZE} />}
          checked={syncLibrary}
          onChange={setSyncLibrary}
          searchQuery={searchQuery}
        />
      </SettingSection>
      <SettingSection label={t("settings.youtube.section_account")}>
        <YouTubeToggleRow
          name="sign_out_with_air"
          icon={<ExitFill size={ICON_SIZE} />}
          checked={signOutWithAir}
          onChange={setSignOutWithAir}
          searchQuery={searchQuery}
        />
      </SettingSection>
    </div>
  );
}
