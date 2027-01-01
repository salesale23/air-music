import * as React from "react";
import * as framer from "framer-motion";
import * as MingcuteIcons from "@mingcute/react";
import { useTranslation } from "@/languages";
import { usePlayerStore } from "@/features/player/store/playerStore";
import * as overlayFeature from "@/features/overlay";
import * as shortcutFeature from "@/features/shortcuts";
import { INTERACTIVE_TEXT_CLASS, ToggleSwitch, Tooltip } from "@/shared/ui";
import { SettingRow, SettingSection, SegmentedControl } from "../controls";
import { OverlayCustomPositionControl } from "./OverlayCustomPositionControl";

const POSITION_CONFIG = [
  ["top-left", "settings.overlay.position.top_left"],
  ["top-center", "settings.overlay.position.top_center"],
  ["top-right", "settings.overlay.position.top_right"],
] as const satisfies ReadonlyArray<
  readonly [overlayFeature.OverlayPosition, string]
>;

const DEFAULT_SHORTCUT = "Alt+Shift+O";
const MODIFIER_ALIASES = new Map<string, string>([
  ["Control", "Ctrl"],
  ["CommandOrControl", "Ctrl"],
  ["Command", "Cmd"],
]);
const MODIFIER_KEYS = ["Control", "Shift", "Alt", "Meta"];
const FUNCTION_KEY_PATTERN = /^F\d{1,2}$/i;
const RECORDING_MODIFIER_LABELS = { alt: "Alt", meta: "Cmd" };
const MASCOT_PIXEL_SIZE = 3;

const PAGE_CLASS = "flex flex-col gap-[28px]";
const BODY_ENABLED_CLASS = "flex flex-col transition-all duration-200";
const BODY_DISABLED_CLASS =
  "flex flex-col opacity-40 grayscale pointer-events-none select-none transition-all duration-200";
const SHORTCUT_CONTROLS_CLASS = "flex items-center gap-1.5";
const MASCOT_WRAPPER_CLASS = "relative";
const MASCOT_CLASS = "absolute top-0 left-[18px]";

const RESET_BUTTON_CLASS = `h-[28px] w-[28px] rounded-control border-0 outline-none flex items-center justify-center bg-border-alpha-14 hover:bg-border-alpha-20 ${INTERACTIVE_TEXT_CLASS} transition-colors cursor-pointer select-none active:scale-[0.95]`;
const RECORD_BUTTON_BASE_CLASS = `h-[28px] px-3 rounded-control text-caption font-medium transition-colors flex items-center justify-center border-0 outline-none select-none`;
const TONE_DISABLED_CLASS =
  "bg-border-alpha-10 text-text-tertiary cursor-not-allowed opacity-50";
const TONE_IDLE_CLASS =
  "bg-border-alpha-14 hover:bg-border-alpha-20 text-text-primary cursor-pointer active:scale-[0.99]";
const TONE_HELD_CLASS = "bg-border-alpha-20 text-text-primary cursor-pointer";
const TONE_WAITING_CLASS =
  "bg-border-alpha-20 text-text-secondary cursor-pointer";

const RESET_BUTTON_INITIAL = { opacity: 0, scale: 0.9 };
const RESET_BUTTON_ANIMATE = { opacity: 1, scale: 1 };
const RESET_BUTTON_EXIT = { opacity: 0, scale: 0.9 };
const RESET_BUTTON_TRANSITION = { duration: 0.1, ease: "easeOut" } as const;
const SHORTCUT_LABEL_INITIAL = { opacity: 0 };
const SHORTCUT_LABEL_ANIMATE = { opacity: 1 };
const SHORTCUT_LABEL_EXIT = { opacity: 0 };
const HELD_LABEL_TRANSITION = { duration: 0.08, ease: "easeOut" } as const;
const DISPLAY_LABEL_TRANSITION = { duration: 0.1, ease: "easeOut" } as const;

interface ToggleRowConfig {
  titleKey: string;
  descKey: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}

interface OverlaySwitchRowProps {
  titleKey: string;
  descKey: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
  searchQuery?: string;
}

interface ShortcutControlProps {
  enabled: boolean;
  shortcut: string;
  onShortcutChange: (accelerator: string) => void;
}

type Translator =
  ReturnType<typeof useTranslation> extends { t: infer T } ? T : never;

function translatedCopy(t: Translator, titleKey: string, descKey: string) {
  return { title: t(titleKey), description: t(descKey) };
}

function translatedRowCopy(t: Translator, titleKey: string, descKey: string) {
  return {
    ...translatedCopy(t, titleKey, descKey),
    titleKey,
    descKey,
  };
}

function formatAcceleratorForDisplay(accelerator: string): string {
  if (!accelerator) return "None";
  return accelerator
    .split("+")
    .map((part) => MODIFIER_ALIASES.get(part) ?? part)
    .join(" + ");
}

function useOverlayPreferences() {
  const enabled = overlayFeature.useOverlaySettingsStore((s) => s.enabled);
  const setEnabled = overlayFeature.useOverlaySettingsStore(
    (s) => s.setEnabled,
  );
  const position = overlayFeature.useOverlaySettingsStore((s) => s.position);
  const setPosition = overlayFeature.useOverlaySettingsStore(
    (s) => s.setPosition,
  );
  const shortcut = overlayFeature.useOverlaySettingsStore((s) => s.shortcut);
  const setShortcut = overlayFeature.useOverlaySettingsStore(
    (s) => s.setShortcut,
  );
  const autoShowOnMinimize = overlayFeature.useOverlaySettingsStore(
    (s) => s.autoShowOnMinimize,
  );
  const setAutoShowOnMinimize = overlayFeature.useOverlaySettingsStore(
    (s) => s.setAutoShowOnMinimize,
  );
  const showOverlayOnMinimize = overlayFeature.useOverlaySettingsStore(
    (s) => s.showOverlayOnMinimize,
  );
  const setShowOverlayOnMinimize = overlayFeature.useOverlaySettingsStore(
    (s) => s.setShowOverlayOnMinimize,
  );
  const mascotUnlocked = overlayFeature.useOverlaySettingsStore(
    (s) => s.mascotUnlocked,
  );
  const autoShowOnBlur = overlayFeature.useOverlaySettingsStore(
    (s) => s.autoShowOnBlur,
  );
  const setAutoShowOnBlur = overlayFeature.useOverlaySettingsStore(
    (s) => s.setAutoShowOnBlur,
  );
  const rememberPosition = overlayFeature.useOverlaySettingsStore(
    (s) => s.rememberPosition,
  );
  const setRememberPosition = overlayFeature.useOverlaySettingsStore(
    (s) => s.setRememberPosition,
  );
  const customPosition = overlayFeature.useOverlaySettingsStore(
    (s) => s.customPosition,
  );
  const setCustomPosition = overlayFeature.useOverlaySettingsStore(
    (s) => s.setCustomPosition,
  );
  const showLyrics = overlayFeature.useOverlaySettingsStore(
    (s) => s.showLyrics,
  );
  const setShowLyrics = overlayFeature.useOverlaySettingsStore(
    (s) => s.setShowLyrics,
  );
  const openMainOnClick = overlayFeature.useOverlaySettingsStore(
    (s) => s.openMainOnClick,
  );
  const setOpenMainOnClick = overlayFeature.useOverlaySettingsStore(
    (s) => s.setOpenMainOnClick,
  );
  const alwaysOnTop = overlayFeature.useOverlaySettingsStore(
    (s) => s.alwaysOnTop,
  );
  const setAlwaysOnTop = overlayFeature.useOverlaySettingsStore(
    (s) => s.setAlwaysOnTop,
  );

  return {
    enabled,
    setEnabled,
    position,
    setPosition,
    shortcut,
    setShortcut,
    autoShowOnMinimize,
    setAutoShowOnMinimize,
    showOverlayOnMinimize,
    setShowOverlayOnMinimize,
    mascotUnlocked,
    autoShowOnBlur,
    setAutoShowOnBlur,
    rememberPosition,
    setRememberPosition,
    customPosition,
    setCustomPosition,
    showLyrics,
    setShowLyrics,
    openMainOnClick,
    setOpenMainOnClick,
    alwaysOnTop,
    setAlwaysOnTop,
  };
}

function useOverlayShortcutRecorder({
  enabled,
  shortcut,
  onShortcutChange,
}: ShortcutControlProps) {
  const [recording, setRecording] = React.useState(false);
  const [heldModifiers, setHeldModifiers] = React.useState<string[]>([]);
  const recordButtonRef = React.useRef<HTMLButtonElement>(null);

  shortcutFeature.useShortcutRecordingGuard(recording);

  React.useEffect(() => {
    if (!recording) {
      setHeldModifiers([]);
      return;
    }

    const stop = () => {
      setHeldModifiers([]);
      setRecording(false);
    };

    const updateModifiers = (event: KeyboardEvent) => {
      setHeldModifiers(
        shortcutFeature.heldModifierLabels(event, RECORDING_MODIFIER_LABELS),
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape") {
        stop();
        return;
      }

      updateModifiers(event);
      if (MODIFIER_KEYS.includes(event.key)) return;

      const englishKey = overlayFeature.getEnglishKeyFromEvent(event);
      if (!englishKey) return;

      const hasModifier =
        event.ctrlKey || event.altKey || event.shiftKey || event.metaKey;
      const isFunctionKey = FUNCTION_KEY_PATTERN.test(englishKey);
      if (!hasModifier && !isFunctionKey) return;

      const normalized = overlayFeature.normalizeShortcutToEnglish(
        shortcutFeature.acceleratorFromKeyEvent(event, englishKey),
      );
      if (!normalized) return;

      onShortcutChange(normalized);
      shortcutFeature.useShortcutsStore
        .getState()
        .setGlobalShortcut("toggleOverlay", normalized);
      stop();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      updateModifiers(event);
    };

    const handleMouseDown = (event: MouseEvent) => {
      const button = recordButtonRef.current;
      if (button && !button.contains(event.target as Node)) {
        stop();
      }
    };

    const handleWindowBlur = () => stop();

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [recording, onShortcutChange]);

  const toggleRecording = () => {
    if (!enabled) return;
    setHeldModifiers([]);
    setRecording((previous) => !previous);
  };

  const resetShortcut = () => {
    setHeldModifiers([]);
    setRecording(false);
    onShortcutChange(DEFAULT_SHORTCUT);
    shortcutFeature.useShortcutsStore
      .getState()
      .setGlobalShortcut("toggleOverlay", DEFAULT_SHORTCUT);
  };

  return {
    recording,
    heldModifiers,
    recordButtonRef,
    shortcut,
    toggleRecording,
    resetShortcut,
  };
}

function recordButtonTone(
  enabled: boolean,
  recording: boolean,
  hasHeldModifiers: boolean,
): string {
  if (!enabled) return TONE_DISABLED_CLASS;
  if (!recording) return TONE_IDLE_CLASS;
  return hasHeldModifiers ? TONE_HELD_CLASS : TONE_WAITING_CLASS;
}

function OverlayShortcutControl({
  enabled,
  shortcut,
  onShortcutChange,
}: ShortcutControlProps) {
  const { t } = useTranslation();
  const {
    recording,
    heldModifiers,
    recordButtonRef,
    toggleRecording,
    resetShortcut,
  } = useOverlayShortcutRecorder({ enabled, shortcut, onShortcutChange });
  const hasHeldModifiers = heldModifiers.length > 0;
  const indicatorKey = hasHeldModifiers ? heldModifiers.join("+") : "waiting";
  const buttonClassName = `${RECORD_BUTTON_BASE_CLASS} ${recordButtonTone(enabled, recording, hasHeldModifiers)}`;

  return (
    <div className={SHORTCUT_CONTROLS_CLASS}>
      <framer.AnimatePresence>
        {shortcut !== DEFAULT_SHORTCUT && enabled && (
          <Tooltip
            content={t("settings.overlay.shortcut.reset")}
            side="top"
            sideOffset={6}
          >
            <framer.motion.button
              type="button"
              initial={RESET_BUTTON_INITIAL}
              animate={RESET_BUTTON_ANIMATE}
              exit={RESET_BUTTON_EXIT}
              transition={RESET_BUTTON_TRANSITION}
              aria-label={t("settings.overlay.shortcut.reset")}
              onClick={resetShortcut}
              className={RESET_BUTTON_CLASS}
            >
              <MingcuteIcons.Refresh1Line size={15} />
            </framer.motion.button>
          </Tooltip>
        )}
      </framer.AnimatePresence>

      <button
        ref={recordButtonRef}
        type="button"
        disabled={!enabled}
        onClick={toggleRecording}
        className={buttonClassName}
      >
        <framer.AnimatePresence mode="wait" initial={false}>
          {recording ? (
            <framer.motion.span
              key={indicatorKey}
              initial={SHORTCUT_LABEL_INITIAL}
              animate={SHORTCUT_LABEL_ANIMATE}
              exit={SHORTCUT_LABEL_EXIT}
              transition={HELD_LABEL_TRANSITION}
              className={
                hasHeldModifiers
                  ? "leading-none"
                  : "tracking-widest leading-none"
              }
            >
              {hasHeldModifiers ? `${heldModifiers.join(" + ")} + ...` : "···"}
            </framer.motion.span>
          ) : (
            <framer.motion.span
              key="display"
              initial={SHORTCUT_LABEL_INITIAL}
              animate={SHORTCUT_LABEL_ANIMATE}
              exit={SHORTCUT_LABEL_EXIT}
              transition={DISPLAY_LABEL_TRANSITION}
              className="leading-none"
            >
              {formatAcceleratorForDisplay(shortcut)}
            </framer.motion.span>
          )}
        </framer.AnimatePresence>
      </button>
    </div>
  );
}

// One switch row of the overlay section: translated label/description plus the
// search metadata SettingRow filters on.
function OverlaySwitchRow({
  titleKey,
  descKey,
  checked,
  onChange,
  disabled,
  searchQuery,
}: OverlaySwitchRowProps) {
  const { t } = useTranslation();
  const rowCopy = translatedRowCopy(t, titleKey, descKey);
  return (
    <SettingRow
      {...rowCopy}
      searchQuery={searchQuery}
      control={
        <ToggleSwitch
          variant="rd"
          checked={checked}
          onChange={onChange}
          disabled={disabled}
        />
      }
    />
  );
}

function overlayBodyClass(enabled: boolean): string {
  return enabled ? BODY_ENABLED_CLASS : BODY_DISABLED_CLASS;
}

export function OverlayTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const settings = useOverlayPreferences();
  const { enabled } = settings;

  const positionOptions = React.useMemo(
    () =>
      POSITION_CONFIG.map(([value, key]) => ({
        value,
        label: t(key),
      })),
    [t],
  );

  const primaryToggleRows: ToggleRowConfig[] = [
    {
      titleKey: "settings.overlay.show_on_minimize.title",
      descKey: "settings.overlay.show_on_minimize.description",
      checked: settings.showOverlayOnMinimize,
      onChange: settings.setShowOverlayOnMinimize,
    },
    {
      titleKey: "settings.overlay.auto_show_on_minimize.title",
      descKey: "settings.overlay.auto_show_on_minimize.description",
      checked: settings.autoShowOnMinimize,
      onChange: settings.setAutoShowOnMinimize,
    },
    {
      titleKey: "settings.overlay.always_on_top.title",
      descKey: "settings.overlay.always_on_top.description",
      checked: settings.alwaysOnTop,
      onChange: settings.setAlwaysOnTop,
    },
    {
      titleKey: "settings.overlay.auto_show_on_blur.title",
      descKey: "settings.overlay.auto_show_on_blur.description",
      checked: settings.autoShowOnBlur,
      onChange: settings.setAutoShowOnBlur,
    },
  ];

  const secondaryToggleRows: ToggleRowConfig[] = [
    {
      titleKey: "settings.overlay.remember_position.title",
      descKey: "settings.overlay.remember_position.description",
      checked: settings.rememberPosition,
      onChange: settings.setRememberPosition,
    },
    {
      titleKey: "settings.overlay.show_lyrics.title",
      descKey: "settings.overlay.show_lyrics.description",
      checked: settings.showLyrics,
      onChange: settings.setShowLyrics,
    },
    {
      titleKey: "settings.overlay.open_main_on_click.title",
      descKey: "settings.overlay.open_main_on_click.description",
      checked: settings.openMainOnClick,
      onChange: settings.setOpenMainOnClick,
    },
  ];

  const applyCustomPosition = (next: typeof settings.customPosition) => {
    settings.setCustomPosition(next);
    if (next) settings.setRememberPosition(true);
  };

  const renderToggleRow = (row: ToggleRowConfig) => (
    <OverlaySwitchRow
      key={row.titleKey}
      titleKey={row.titleKey}
      descKey={row.descKey}
      checked={row.checked}
      onChange={row.onChange}
      disabled={!enabled}
      searchQuery={searchQuery}
    />
  );

  return (
    <div className={PAGE_CLASS}>
      <SettingSection>
        <SettingRow
          {...translatedRowCopy(
            t,
            "settings.overlay.enabled.title",
            "settings.overlay.enabled.description",
          )}
          explained
          searchQuery={searchQuery}
          control={
            <ToggleSwitch variant="rd" checked={enabled} onChange={settings.setEnabled} />
          }
        />

        <div className={overlayBodyClass(enabled)}>
          <SettingRow
            {...translatedRowCopy(
              t,
              "settings.overlay.position.title",
              "settings.overlay.position.description",
            )}
            searchQuery={searchQuery}
            control={
              <SegmentedControl<overlayFeature.OverlayPosition>
                options={positionOptions}
                value={settings.position}
                onChange={settings.setPosition}
                disabled={!enabled}
                ariaLabel={t("settings.overlay.position_label")}
              />
            }
          />

          <SettingRow
            {...translatedRowCopy(
              t,
              "settings.overlay.shortcut.title",
              "settings.overlay.shortcut.description",
            )}
            searchQuery={searchQuery}
            control={
              <OverlayShortcutControl
                enabled={enabled}
                shortcut={settings.shortcut}
                onShortcutChange={settings.setShortcut}
              />
            }
          />

          {primaryToggleRows.map(renderToggleRow)}

          <SettingRow
            {...translatedRowCopy(
              t,
              "settings.overlay.custom_position.title",
              "settings.overlay.custom_position.description",
            )}
            searchQuery={searchQuery}
            control={
              <OverlayCustomPositionControl
                value={settings.customPosition}
                onApply={applyCustomPosition}
                disabled={!enabled}
              />
            }
          />

          {secondaryToggleRows.map(renderToggleRow)}
        </div>
      </SettingSection>

      {settings.mascotUnlocked && !searchQuery?.trim() && <MascotSection />}
    </div>
  );
}

/**
 * The easter egg's own card, found by clicking the overlay tab five times: the switch for the
 * pixel mascot, with the mascot itself standing on top of the card. It dances while music plays
 * and it is on, and hops and turns round when switched.
 */
function MascotSection() {
  const { t } = useTranslation();
  const mascot = overlayFeature.useOverlaySettingsStore((s) => s.mascot);
  const setMascot = overlayFeature.useOverlaySettingsStore((s) => s.setMascot);
  const playing = usePlayerStore((s) => s.status === "playing");

  return (
    <div
      className={MASCOT_WRAPPER_CLASS}
      style={{ paddingTop: 8 * MASCOT_PIXEL_SIZE }}
    >
      <overlayFeature.PixelMascot
        hopKey={String(mascot)}
        dancing={mascot && playing}
        pixel={MASCOT_PIXEL_SIZE}
        className={MASCOT_CLASS}
      />
      <SettingSection>
        <SettingRow
          {...translatedCopy(
            t,
            "settings.overlay.mascot.title",
            "settings.overlay.mascot.description",
          )}
          control={<ToggleSwitch variant="rd" checked={mascot} onChange={setMascot} />}
        />
      </SettingSection>
    </div>
  );
}

export default OverlayTab;
