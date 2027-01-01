import {
  useState as useS,
  useEffect as useFx,
  useMemo as useMemoized,
} from "react";
import { useTranslation as useTr } from "@/languages";
import {
  listAudioOutputDevices as listOutputs,
  supportsAudioOutputSelection as canSelectOutputs,
  SYSTEM_DEFAULT_DEVICE_ID as SYSTEM_DEFAULT,
  usePlayerStore as usePlayer,
  type AudioOutputSnapshot as OutputSnapshot,
} from "@/features/player";
import { MenuSelect as Menu, ToggleSwitch as Switch } from "@/shared/ui";
import { useRomanizationStore as useRomanization } from "@/features/lyrics/store/romanizationStore";
import { RomanizationWarningDialog as RomanizationWarning } from "@/features/lyrics/ui/RomanizationWarningDialog";
import {
  SettingRow as Row,
  SettingSection as Section,
  SegmentedControl as Segmented,
} from "../controls";
import { useChartCountryStore } from "@/features/home/store/chartCountryStore";
import { chartCountryOptions } from "@/features/home/chartCountries";

type Translator = (key: string) => string;
type DoubleClickChoice = ReturnType<
  typeof usePlayer.getState
>["trackDoubleClickBehavior"];
type PlaybackContextChoice = ReturnType<
  typeof usePlayer.getState
>["defaultPlaybackContext"];

interface Option<T extends string> {
  value: T;
  label: string;
}

const BUGGY_BADGE =
  "rounded-full bg-amber-400/20 px-[7px] py-[1px] text-caption font-[600] text-amber-300 select-none";
const BADGE_ROW = "flex items-center gap-[8px]";
const OUTPUT_SELECT_CLASS = "min-w-[180px] max-w-[260px]";

function doubleClickOptions(tr: Translator): Option<DoubleClickChoice>[] {
  return [
    { value: "play", label: tr("settings.track_double_click.play") },
    { value: "next", label: tr("common.play_next") },
    { value: "queue", label: tr("settings.track_double_click.queue") },
  ];
}

function contextOptions(tr: Translator): Option<PlaybackContextChoice>[] {
  return [
    { value: "resume", label: tr("settings.default_playback_context.resume") },
    { value: "empty", label: tr("settings.default_playback_context.empty") },
  ];
}

/** the system default entry followed by every concrete output the browser reported */
function buildOutputOptions(
  snapshot: OutputSnapshot | null,
  tr: Translator,
): Option<string>[] {
  const systemDefault = tr("settings.audio.output_device.system_default");
  const defaultLabel = snapshot?.defaultDeviceLabel
    ? `${systemDefault} (${snapshot.defaultDeviceLabel})`
    : systemDefault;
  const devices = (snapshot?.devices ?? []).map((device) => ({
    value: device.deviceId,
    label: device.label,
  }));
  return [{ value: SYSTEM_DEFAULT, label: defaultLabel }, ...devices];
}

/** falls back to the system default when the saved device is no longer listed */
function resolveOutput(storedId: string, choices: Option<string>[]): string {
  if (storedId === SYSTEM_DEFAULT) return SYSTEM_DEFAULT;
  const listed = choices.some((choice) => choice.value === storedId);
  return listed ? storedId : SYSTEM_DEFAULT;
}

/** true after the first client render, so selects do not read browser-only state while hydrating */
function useClientReady(): boolean {
  const [ready, setReady] = useS(false);
  useFx(() => {
    setReady(true);
  }, []);
  return ready;
}

/** tracks the available audio outputs and refreshes whenever the OS device list changes */
function useOutputs(): OutputSnapshot | null {
  const [snapshot, setSnapshot] = useS<OutputSnapshot | null>(null);
  useFx(() => {
    if (!canSelectOutputs()) return;
    let alive = true;
    const refresh = () => {
      void listOutputs().then((next) => {
        if (alive) setSnapshot(next);
      });
    };
    refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      alive = false;
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, []);
  return snapshot;
}

interface ToggleRowProps {
  titleKey: string;
  descKey: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  searchQuery?: string;
}

function ToggleRow({
  titleKey,
  descKey,
  checked,
  onChange,
  searchQuery: query,
}: ToggleRowProps) {
  const { t: tr } = useTr();
  return (
    <Row
      title={tr(titleKey)}
      description={tr(descKey)}
      titleKey={titleKey}
      descKey={descKey}
      searchQuery={query}
      control={<Switch variant="rd" checked={checked} onChange={onChange} />}
    />
  );
}

export function PlaybackTab({ searchQuery: query }: { searchQuery?: string }) {
  const { t: tr, locale } = useTr();
  const ready = useClientReady();
  const chartCountry = useChartCountryStore((state) => state.country);
  const setChartCountry = useChartCountryStore((state) => state.setCountry);
  const outputSnapshot = useOutputs();
  const autoplaySimilar = usePlayer((state) => state.autoplaySimilar);
  const setAutoplaySimilar = usePlayer((state) => state.setAutoplaySimilar);
  const doubleClick = usePlayer((state) => state.trackDoubleClickBehavior);
  const setDoubleClick = usePlayer(
    (state) => state.setTrackDoubleClickBehavior,
  );
  const playbackContext = usePlayer((state) => state.defaultPlaybackContext);
  const setPlaybackContext = usePlayer(
    (state) => state.setDefaultPlaybackContext,
  );
  const outputDeviceId = usePlayer((state) => state.audioOutputDeviceId);
  const setOutputDeviceId = usePlayer((state) => state.setAudioOutputDeviceId);
  const pauseOnDeviceChange = usePlayer((state) => state.pauseOnDeviceChange);
  const setPauseOnDeviceChange = usePlayer(
    (state) => state.setPauseOnDeviceChange,
  );
  const romanizationOn = useRomanization(
    (state) => state.romanizedLyricsEnabled,
  );
  const setRomanizationOn = useRomanization(
    (state) => state.setRomanizedLyricsEnabled,
  );
  const [warnOpen, setWarnOpen] = useS(false);
  const showOutputSelect = ready && canSelectOutputs();

  const outputs = useMemoized(
    () => buildOutputOptions(outputSnapshot, tr),
    [outputSnapshot, tr],
  );
  const chartOptions = useMemoized(
    () => chartCountryOptions(locale, tr),
    [locale, tr],
  );
  const selectedOutputId = useMemoized(
    () => resolveOutput(outputDeviceId, outputs),
    [outputDeviceId, outputs],
  );
  const onRomanizationChange = (next: boolean) =>
    next ? setWarnOpen(true) : setRomanizationOn(false);

  return (
    <Section>
      <ToggleRow
        titleKey="settings.autoplay_similar.title"
        descKey="settings.autoplay_similar.description"
        checked={autoplaySimilar}
        onChange={setAutoplaySimilar}
        searchQuery={query}
      />

      <Row
        title={tr("settings.track_double_click.title")}
        description={tr("settings.track_double_click.description")}
        titleKey="settings.track_double_click.title"
        descKey="settings.track_double_click.description"
        searchQuery={query}
        control={
          ready ? (
            <Segmented
              ariaLabel={tr("settings.track_double_click.title")}
              value={doubleClick}
              onChange={setDoubleClick}
              options={doubleClickOptions(tr)}
            />
          ) : (
            <span />
          )
        }
      />

      <Row
        title={tr("settings.default_playback_context.title")}
        description={tr("settings.default_playback_context.description")}
        explained
        titleKey="settings.default_playback_context.title"
        descKey="settings.default_playback_context.description"
        searchQuery={query}
        control={
          ready ? (
            <Segmented
              ariaLabel={tr("settings.default_playback_context.title")}
              value={playbackContext}
              onChange={setPlaybackContext}
              options={contextOptions(tr)}
            />
          ) : (
            <span />
          )
        }
      />

      <Row
        title={tr("settings.chart_country.title")}
        description={tr("settings.chart_country.description")}
        titleKey="settings.chart_country.title"
        descKey="settings.chart_country.description"
        searchQuery={query}
        control={
          ready ? (
            <Menu
              options={chartOptions}
              value={chartCountry}
              onChange={setChartCountry}
              className={OUTPUT_SELECT_CLASS}
              aria-label={tr("settings.chart_country.title")}
            />
          ) : (
            <span />
          )
        }
      />

      {showOutputSelect ? (
        <Row
          title={tr("settings.audio.output_device.title")}
          description={tr("settings.audio.output_device.description")}
          titleKey="settings.audio.output_device.title"
          descKey="settings.audio.output_device.description"
          searchQuery={query}
          control={
            <Menu
              options={outputs}
              value={selectedOutputId}
              onChange={setOutputDeviceId}
              className={OUTPUT_SELECT_CLASS}
              aria-label={tr("settings.audio.output_device.title")}
            />
          }
        />
      ) : null}

      <Row
        title={`${tr("settings.romanized_lyrics.title")} (${tr("common.buggy")})`}
        description={tr("settings.romanized_lyrics.description")}
        titleKey="settings.romanized_lyrics.title"
        descKey="settings.romanized_lyrics.description"
        searchQuery={query}
        control={
          <span className={BADGE_ROW}>
            <span className={BUGGY_BADGE}>{tr("common.buggy")}</span>
            <Switch variant="rd" checked={romanizationOn} onChange={onRomanizationChange} />
          </span>
        }
      />
      <RomanizationWarning open={warnOpen} onClose={() => setWarnOpen(false)} />

      <ToggleRow
        titleKey="settings.audio.pause_on_device_change.title"
        descKey="settings.audio.pause_on_device_change.description"
        checked={pauseOnDeviceChange}
        onChange={setPauseOnDeviceChange}
        searchQuery={query}
      />
    </Section>
  );
}
