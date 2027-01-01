import { useState as useS, useEffect as useEff } from "react";
import { useTranslation as useTr } from "@/languages";
import {
  useDiscordSettingsStore as useDiscordSettings,
  type DiscordStatusDisplayType as DisplayKind,
} from "@/features/discord";
import { ToggleSwitch as Switch, MenuSelect as Menu } from "@/shared/ui";
import { SettingRow as Row, SettingSection as Section } from "../controls";

type Tr = (key: string) => string;

const ROOT_CLASS = "flex flex-col gap-[28px]";
const NOTE_WRAP = "flex flex-col gap-[8px] empty:hidden";
const NOTE_TEXT = "m-0 px-[2px] text-caption leading-[17px] text-text-tertiary";
const SELECT_CLASS = "w-[210px]";

/** the status line formats, in the order they are offered */
const DISPLAY_OPTIONS: ReadonlyArray<[DisplayKind, string]> = [
  ["artist", "settings.discord.status_display.artist"],
  ["title", "settings.discord.status_display.song"],
  ["artist_title", "settings.discord.status_display.artist_song"],
  ["title_artist", "settings.discord.status_display.song_artist"],
  ["app", "settings.discord.status_display.app"],
];

function displayOptions(tr: Tr) {
  return DISPLAY_OPTIONS.map(([value, labelKey]) => ({
    value,
    label: tr(labelKey),
  }));
}

interface ToggleRowProps {
  /** row base name: the title and description keys are settings.discord.<name>.title / .description */
  name: string;
  explained?: boolean;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  searchQuery?: string;
}

function ToggleRow({
  name,
  explained,
  checked,
  onChange: onToggle,
  disabled,
  searchQuery: query,
}: ToggleRowProps) {
  const { t: tr } = useTr();
  const titleKey = `settings.discord.${name}.title`;
  const descKey = `settings.discord.${name}.description`;
  return (
    <Row
      title={tr(titleKey)}
      description={tr(descKey)}
      explained={explained}
      titleKey={titleKey}
      descKey={descKey}
      searchQuery={query}
      control={
        <Switch variant="rd" checked={checked} onChange={onToggle} disabled={disabled} />
      }
    />
  );
}

export function DiscordTab({ searchQuery: query }: { searchQuery?: string }) {
  const { t: tr } = useTr();
  const [ready, setReady] = useS(false);

  const enabled = useDiscordSettings((s) => s.enabled);
  const displayMode = useDiscordSettings((s) => s.statusDisplayType);
  const setDisplayMode = useDiscordSettings((s) => s.setStatusDisplayType);
  const timeOn = useDiscordSettings((s) => s.showTime);
  const setTimeOn = useDiscordSettings((s) => s.setShowTime);
  const artworkOn = useDiscordSettings((s) => s.showArtwork);
  const setArtworkOn = useDiscordSettings((s) => s.setShowArtwork);
  const artistImageOn = useDiscordSettings((s) => s.showArtistSmallImage);
  const setArtistImageOn = useDiscordSettings((s) => s.setShowArtistSmallImage);
  const idleOn = useDiscordSettings((s) => s.showIdle);
  const setIdleOn = useDiscordSettings((s) => s.setShowIdle);
  const pausedOn = useDiscordSettings((s) => s.showPaused);
  const setPausedOn = useDiscordSettings((s) => s.setShowPaused);
  const listenButtonOn = useDiscordSettings((s) => s.showButton);
  const setListenButtonOn = useDiscordSettings((s) => s.setShowButton);
  const downloadButtonOn = useDiscordSettings((s) => s.showDownloadButton);
  const setDownloadButtonOn = useDiscordSettings(
    (s) => s.setShowDownloadButton,
  );
  const profileLinkOn = useDiscordSettings((s) => s.showProfileLink);
  const setProfileLinkOn = useDiscordSettings((s) => s.setShowProfileLink);

  const activeButtons = [
    listenButtonOn,
    profileLinkOn,
    downloadButtonOn,
  ].filter(Boolean).length;
  // at most two profile buttons may be on at once: a third can only be switched on after one is off
  const lockedFor = (current: boolean) =>
    !enabled || (!current && activeButtons >= 2);

  useEff(() => {
    setReady(true);
  }, []);

  return (
    <div className={ROOT_CLASS}>
      <div className={NOTE_WRAP}>
        {!query?.trim() ? (
          <p className={NOTE_TEXT}>
            {tr("settings.discord.link.note_account")}
          </p>
        ) : null}
      </div>

      {/* Display Options */}
      <Section label={tr("settings.discord.section_display")}>
        {/* Status Line Format */}
        <Row
          title={tr("settings.discord.status_display.title")}
          description={tr("settings.discord.status_display.description")}
          explained
          titleKey="settings.discord.status_display.title"
          descKey="settings.discord.status_display.description"
          searchQuery={query}
          control={
            ready ? (
              <Menu<DisplayKind>
                aria-label={tr("settings.discord.status_display.title")}
                className={SELECT_CLASS}
                value={displayMode}
                onChange={setDisplayMode}
                disabled={!enabled}
                options={displayOptions(tr)}
              />
            ) : (
              <span />
            )
          }
        />

        {/* Timeline progress bar */}
        <ToggleRow
          name="show_timeline"
          explained
          checked={timeOn}
          onChange={setTimeOn}
          disabled={!enabled}
          searchQuery={query}
        />

        {/* Track artwork */}
        <ToggleRow
          name="show_artwork"
          checked={artworkOn}
          onChange={setArtworkOn}
          disabled={!enabled}
          searchQuery={query}
        />

        {/* Artist small image */}
        <ToggleRow
          name="show_artist_image"
          explained
          checked={artistImageOn}
          onChange={setArtistImageOn}
          disabled={!enabled}
          searchQuery={query}
        />

        {/* Show when paused */}
        <ToggleRow
          name="show_paused"
          explained
          checked={pausedOn}
          onChange={setPausedOn}
          disabled={!enabled}
          searchQuery={query}
        />

        <ToggleRow
          name="show_idle"
          checked={idleOn}
          onChange={setIdleOn}
          disabled={!enabled}
          searchQuery={query}
        />
      </Section>

      {/* Profile Buttons */}
      <Section label={tr("settings.discord.section_buttons")}>
        {/* Listen on Air button */}
        <ToggleRow
          name="show_button"
          checked={listenButtonOn}
          onChange={setListenButtonOn}
          disabled={lockedFor(listenButtonOn)}
          searchQuery={query}
        />

        <ToggleRow
          name="show_profile_link"
          checked={profileLinkOn}
          onChange={setProfileLinkOn}
          disabled={lockedFor(profileLinkOn)}
          searchQuery={query}
        />

        {/* Download Air button */}
        <ToggleRow
          name="show_download_button"
          checked={downloadButtonOn}
          onChange={setDownloadButtonOn}
          disabled={lockedFor(downloadButtonOn)}
          searchQuery={query}
        />
      </Section>
    </div>
  );
}
