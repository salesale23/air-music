import {
  useState as useS,
  useEffect as useFx,
  useRef as useBox,
  useCallback as useStable,
  type RefObject as PointerRef,
} from "react";
import { useTheme as useAppTheme } from "next-themes";
import {
  useTranslation as useTr,
  LOCALE_OPTIONS as LOCALES,
} from "@/languages";
import { MenuSelect as Menu, ToggleSwitch as Switch } from "@/shared/ui";
import { revealThemeChange as revealTheme } from "@/shared/lib";
import {
  useLowQualityMode as useLowQualityOn,
  useLowQualityStore as useLowQualityState,
} from "@/shared/lib/lowQuality";
import {
  useLiquidGlass as useGlassOn,
  useLiquidGlassStore as useGlassState,
} from "@/shared/lib/liquidGlass";
import { useAnimationsStore as useAnimationsState } from "@/shared/lib/animations";
import {
  SettingGroup as Group,
  SettingRow as Row,
  SettingSection as Section,
  SegmentedControl as Segmented,
} from "../controls";
import { AccentPicker as Accents } from "./AccentPicker";
import {
  ThemePicker as Themes,
  type ThemeMode as ThemeChoice,
} from "./ThemePicker";
import { useAccentStore as useAccent } from "../../store/accentStore";
import { useMotionPrefsStore as useMotionPrefs } from "../../store/motionPrefsStore";
import { useSidebarPrefsStore as useSidebarPrefs } from "@/features/library";

type Translator = (key: string) => string;
type Bridge = NonNullable<Window["airElectron"]>;
type CloseMode = "minimize-to-tray" | "exit";

interface CachedSlot<T> {
  current: T | null;
}

interface StoredPref<T> {
  value: T;
  ready: boolean;
  save: (next: T) => void;
}

// window preferences are remembered at module scope so reopening settings does not flash defaults
const boundsSlot: CachedSlot<boolean> = { current: null };
const startupSlot: CachedSlot<boolean> = { current: null };
const closeSlot: CachedSlot<CloseMode> = { current: null };

const BOUNDS_PLACEHOLDER = "block h-[22px] w-[38px]";
const CLOSE_PLACEHOLDER = "block h-[34px] w-[160px]";
const ROOT_STACK = "flex flex-col gap-gutter-lg";
// the shared menu trigger dressed in rd tokens: surface-high pill with an outline-variant border
const LOCALE_SELECT_CLASS =
  "min-w-[130px] !h-auto !gap-gutter-sm !rounded-rd-md !border !border-rd-outline-variant !bg-rd-surface-high !px-gutter-md !py-gutter-xs !font-rd-display !text-rd-label-lg !text-rd-on-surface hover:!bg-rd-surface-highest [&_svg]:!text-rd-on-surface-variant";

function passthroughBool(raw: boolean): boolean {
  return raw;
}

function strictBool(raw: boolean): boolean {
  return raw === true;
}

function normalizeClose(raw: CloseMode): CloseMode {
  return raw === "minimize-to-tray" ? "minimize-to-tray" : "exit";
}

function themeOptions(tr: Translator) {
  return [
    { value: "system", label: tr("settings.theme.system") },
    { value: "light", label: tr("settings.theme.light") },
    { value: "dark", label: tr("settings.theme.dark") },
  ] as const satisfies readonly { value: ThemeChoice; label: string }[];
}

function closeOptions(tr: Translator) {
  return [
    {
      value: "minimize-to-tray",
      label: tr("settings.close_action.minimize_to_tray"),
    },
    { value: "exit", label: tr("settings.close_action.exit_immediately") },
  ] satisfies { value: CloseMode; label: string }[];
}

/**
 * One preference owned by the desktop shell: the first render reuses whatever an earlier mount
 * already read, then the stored value is fetched (and normalised) once the bridge answers.
 */
function useBridgePreference<T>({
  read: readValue,
  cache: slot,
  fallback,
  normalize,
}: {
  read: () => Promise<T> | undefined;
  cache: CachedSlot<T>;
  fallback: T;
  normalize: (raw: T) => T;
}): StoredPref<T> {
  const [value, setValue] = useS<T>(() => slot.current ?? fallback);
  const [ready, setReady] = useS(() => slot.current !== null);

  const save = useStable(
    (next: T) => {
      slot.current = next;
      setValue(next);
    },
    [slot],
  );

  useFx(() => {
    const pending = readValue();
    if (!pending) return;
    let cancelled = false;
    pending
      .then((raw) => {
        if (cancelled) return;
        save(normalize(raw));
        setReady(true);
      })
      .catch(() => setReady(true));
    return () => {
      cancelled = true;
    };
  }, [readValue, slot, normalize, save]);

  return { value, ready, save };
}

/** remembers the latest pointer position so theme swaps can animate from where the user clicked */
function usePointer(): PointerRef<{ x: number; y: number }> {
  const pointer = useBox({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  });

  useFx(() => {
    const track = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointerdown", track, true);
    return () => window.removeEventListener("pointerdown", track, true);
  }, []);

  return pointer;
}

interface ToggleRowProps {
  titleKey: string;
  descKey: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  description?: string;
  ariaLabel?: string;
  disabled?: boolean;
  searchQuery?: string;
}

function ToggleRow({
  titleKey,
  descKey,
  checked,
  onChange,
  description,
  ariaLabel,
  disabled,
  searchQuery: query,
}: ToggleRowProps) {
  const { t: tr } = useTr();
  return (
    <Row
      title={tr(titleKey)}
      description={description ?? tr(descKey)}
      titleKey={titleKey}
      descKey={descKey}
      searchQuery={query}
      control={
        <Switch
          variant="rd"
          checked={checked}
          onChange={onChange}
          ariaLabel={ariaLabel}
          disabled={disabled}
        />
      }
    />
  );
}

function SidebarRow({
  name,
  checked,
  onChange,
  searchQuery: query,
}: {
  name: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  searchQuery?: string;
}) {
  const { t: tr } = useTr();
  const titleKey = `settings.sidebar.${name}.title`;
  const descKey = `settings.sidebar.${name}.description`;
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

function SidebarGroup({ searchQuery: query }: { searchQuery?: string }) {
  const { t: tr } = useTr();
  const showCached = useSidebarPrefs((state) => state.showCached);
  const showLocal = useSidebarPrefs((state) => state.showLocal);
  const pinnedOnly = useSidebarPrefs((state) => state.pinnedOnly);
  const setShowCached = useSidebarPrefs((state) => state.setShowCached);
  const setShowLocal = useSidebarPrefs((state) => state.setShowLocal);
  const setPinnedOnly = useSidebarPrefs((state) => state.setPinnedOnly);

  return (
    <Section label={tr("settings.sidebar.title")}>
      <SidebarRow
        name="show_cached"
        checked={showCached}
        onChange={setShowCached}
        searchQuery={query}
      />
      <SidebarRow
        name="show_local"
        checked={showLocal}
        onChange={setShowLocal}
        searchQuery={query}
      />
      <SidebarRow
        name="pinned_only"
        checked={pinnedOnly}
        onChange={setPinnedOnly}
        searchQuery={query}
      />
    </Section>
  );
}

export function AppearanceTab({
  searchQuery: query,
}: {
  searchQuery?: string;
}) {
  const { t: tr, locale, setLocale } = useTr();
  const { theme, setTheme: applyTheme } = useAppTheme();
  const bridge: Bridge | null =
    typeof window !== "undefined" ? (window.airElectron ?? null) : null;
  const pointer = usePointer();

  const readBounds = useStable(
    () => bridge?.getRememberWindowBounds?.(),
    [bridge],
  );
  const readClose = useStable(() => bridge?.getCloseAction?.(), [bridge]);
  const readStartup = useStable(() => bridge?.getLaunchAtStartup?.(), [bridge]);
  // Windows wording ("Open when Windows starts") does not fit Linux, where the same setting
  // writes ~/.config/autostart/air.desktop; Linux gets its own two strings.
  const startupTitleKey =
    bridge?.platform === "linux"
      ? "settings.launch_at_startup.title_linux"
      : "settings.launch_at_startup.title";
  const startupDescKey =
    bridge?.platform === "linux"
      ? "settings.launch_at_startup.description_linux"
      : "settings.launch_at_startup.description";

  const rememberBounds = useBridgePreference({
    read: readBounds,
    cache: boundsSlot,
    fallback: false,
    normalize: passthroughBool,
  });
  const closeAction = useBridgePreference<CloseMode>({
    read: readClose,
    cache: closeSlot,
    fallback: "exit",
    normalize: normalizeClose,
  });
  const launchAtStartup = useBridgePreference({
    read: readStartup,
    cache: startupSlot,
    fallback: false,
    normalize: strictBool,
  });
  const [startupBusy, setStartupBusy] = useS(false);

  const accent = useAccent((state) => state.accent);
  const setAccent = useAccent((state) => state.setAccent);
  const popupMorph = useMotionPrefs((state) => state.popupMorph);
  const setPopupMorph = useMotionPrefs((state) => state.setPopupMorph);
  const lowQualityOn = useLowQualityOn();
  const setLowQuality = useLowQualityState((state) => state.setLowQuality);
  const glassOn = useGlassOn();
  const setGlassOn = useGlassState((state) => state.setLiquidGlass);
  const animationsOn = useAnimationsState((state) => state.animations);
  const setAnimations = useAnimationsState((state) => state.setAnimations);

  const onThemePick = (next: ThemeChoice) =>
    revealTheme(() => applyTheme(next), pointer.current);

  const onStartupChange = (enabled: boolean) => {
    if (!bridge?.setLaunchAtStartup || startupBusy) return;
    const prior = launchAtStartup.value;
    launchAtStartup.save(enabled);
    setStartupBusy(true);
    bridge
      .setLaunchAtStartup(enabled)
      .then((saved) => launchAtStartup.save(strictBool(saved)))
      .catch(() => launchAtStartup.save(prior))
      .finally(() => setStartupBusy(false));
  };

  const onCloseModeChange = (next: CloseMode) => {
    const prior = closeAction.value;
    closeAction.save(next);
    bridge
      ?.setCloseAction?.(next)
      .then((saved) => closeAction.save(normalizeClose(saved)))
      .catch(() => closeAction.save(prior));
  };

  const onBoundsChange = (enabled: boolean) => {
    rememberBounds.save(enabled);
    bridge
      ?.setRememberWindowBounds?.(enabled)
      .then((saved) => rememberBounds.save(saved))
      .catch(() => rememberBounds.save(!enabled));
  };

  const glassDescription =
    lowQualityOn && glassOn
      ? `${tr("settings.liquid_glass.description")} ${tr("settings.liquid_glass.paused_by_low_quality")}`
      : tr("settings.liquid_glass.description");

  const animationsDescription =
    lowQualityOn && animationsOn
      ? `${tr("settings.animations.description")} ${tr("settings.animations.paused_by_low_quality")}`
      : tr("settings.animations.description");

  return (
    <div className={ROOT_STACK}>
      <Section>
        <Row
          title={tr("settings.language.label")}
          description={tr("settings.language.description")}
          titleKey="settings.language.label"
          descKey="settings.language.description"
          searchQuery={query}
          control={
            <Menu
              options={LOCALES}
              value={locale}
              onChange={setLocale}
              className={LOCALE_SELECT_CLASS}
              aria-label={tr("settings.language.label")}
            />
          }
        />
      </Section>

      <Group
        title={tr("settings.theme.title")}
        description={tr("settings.theme.description")}
        titleKey="settings.theme.title"
        descKey="settings.theme.description"
        searchQuery={query}
      >
        <Themes
          options={themeOptions(tr)}
          value={(theme as ThemeChoice | undefined) ?? "system"}
          onChange={onThemePick}
          label={tr("settings.theme.title")}
        />
      </Group>

      <Section>
        <Row
          title={tr("settings.accent.title")}
          description={tr("settings.accent.description")}
          titleKey="settings.accent.title"
          descKey="settings.accent.description"
          searchQuery={query}
          control={
            <Accents
              value={accent}
              onChange={setAccent}
              label={tr("settings.accent.title")}
            />
          }
        />

        <ToggleRow
          titleKey="settings.popup_morph.title"
          descKey="settings.popup_morph.description"
          checked={popupMorph}
          onChange={setPopupMorph}
          searchQuery={query}
        />

        <ToggleRow
          titleKey="settings.low_quality_mode.title"
          descKey="settings.low_quality_mode.description"
          checked={lowQualityOn}
          onChange={setLowQuality}
          ariaLabel={tr("settings.low_quality_mode.title")}
          searchQuery={query}
        />

        <ToggleRow
          titleKey="settings.animations.title"
          descKey="settings.animations.description"
          description={animationsDescription}
          checked={animationsOn && !lowQualityOn}
          onChange={setAnimations}
          disabled={lowQualityOn}
          ariaLabel={tr("settings.animations.title")}
          searchQuery={query}
        />

        <ToggleRow
          titleKey="settings.liquid_glass.title"
          descKey="settings.liquid_glass.description"
          description={glassDescription}
          checked={glassOn}
          onChange={setGlassOn}
          ariaLabel={tr("settings.liquid_glass.title")}
          searchQuery={query}
        />

        {(bridge?.platform === "win32" || bridge?.platform === "linux") &&
        bridge?.setLaunchAtStartup ? (
          <Row
            title={tr(startupTitleKey)}
            description={tr(startupDescKey)}
            titleKey={startupTitleKey}
            descKey={startupDescKey}
            searchQuery={query}
            control={
              launchAtStartup.ready ? (
                <Switch
                  variant="rd"
                  checked={launchAtStartup.value}
                  onChange={onStartupChange}
                  disabled={startupBusy}
                  ariaLabel={tr(startupTitleKey)}
                />
              ) : (
                <span aria-hidden className={BOUNDS_PLACEHOLDER} />
              )
            }
          />
        ) : null}

        {bridge?.setRememberWindowBounds ? (
          <Row
            title={tr("settings.remember_window_bounds.title")}
            description={tr("settings.remember_window_bounds.description")}
            titleKey="settings.remember_window_bounds.title"
            descKey="settings.remember_window_bounds.description"
            searchQuery={query}
            control={
              rememberBounds.ready ? (
                <Switch
                  variant="rd"
                  checked={rememberBounds.value}
                  onChange={onBoundsChange}
                />
              ) : (
                <span aria-hidden className={BOUNDS_PLACEHOLDER} />
              )
            }
          />
        ) : null}

        {bridge?.setCloseAction ? (
          <Row
            title={tr("settings.close_action.title")}
            description={tr("settings.close_action.description")}
            titleKey="settings.close_action.title"
            descKey="settings.close_action.description"
            searchQuery={query}
            control={
              closeAction.ready ? (
                <Segmented<CloseMode>
                  options={closeOptions(tr)}
                  value={closeAction.value}
                  onChange={onCloseModeChange}
                  ariaLabel={tr("settings.close_action.title")}
                />
              ) : (
                <span aria-hidden className={CLOSE_PLACEHOLDER} />
              )
            }
          />
        ) : null}
      </Section>
      <SidebarGroup searchQuery={query} />
    </div>
  );
}
