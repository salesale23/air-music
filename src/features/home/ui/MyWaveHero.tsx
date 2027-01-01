import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useAuthStore } from "@/features/auth";
import { isWaveContext, playerEngine, usePlayerStore } from "@/features/player";
import { useTranslation } from "@/languages";
import { api, type WaveDiscovery, type WaveStyle } from "@/shared/api";
import {
  showToast,
  TOOLTIP_ARROW_FILL_CLASS,
  TOOLTIP_ARROW_STROKE_CLASS,
} from "@/shared/ui";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { useWavePrefsStore } from "../store/wavePrefsStore";
import {
  WAVE_GENRES,
  localWaveStyleId,
  waveGenreLabelKey,
} from "../wave/localWave";
import { formatGreeting } from "../lib/greeting";
import GreetingDisplay from "./GreetingDisplay";
import WaveGlyph from "./WaveGlyph";
import WaveSettingsModal, {
  type WaveDiscoveryMode,
} from "./WaveSettingsModal";

const HINT_CLICKED_KEY = "air_wave_glyph_hint_clicked";
const HINT_HIDDEN_KEY = "air_wave_glyph_hint_hidden";

const FADE_EASE = [0.22, 1, 0.36, 1] as const;

// hero layout: title + actions | greeting | wave glyph
const SECTION_CLASS =
  "relative grid select-none grid-cols-12 items-center gap-x-gutter-lg gap-y-gutter-lg py-gutter-md font-rd-display";
// the greeting gets half the row on wide layouts so it has room to be big;
// md keeps the even 4/4/4 split because the glyph needs its four columns there
const LEFT_COL =
  "col-span-12 flex min-w-0 flex-col items-start gap-gutter-md md:col-span-4 lg:col-span-3";
const LABEL_ROW = "flex items-center gap-gutter-sm";
const LABEL_DOT = "h-2 w-2 shrink-0 rounded-full bg-rd-accent";
const LABEL_TEXT =
  "font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-accent";
const TITLE_CLASS =
  "m-0 flex flex-col items-start font-rd-display rd-wide text-[40px] leading-none text-rd-on-surface sm:text-rd-display-lg sm:leading-none";
const ACTIONS_ROW = "flex items-center gap-gutter-sm";
const PLAY_BUTTON =
  "relative inline-flex min-w-[124px] cursor-pointer items-center justify-center gap-gutter-sm rounded-full bg-rd-primary px-gutter-lg py-gutter-sm font-rd-display text-rd-label-lg text-rd-on-primary transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rd-accent";
const PLAY_BUTTON_BUSY = "pointer-events-none";
const TUNE_BUTTON =
  "inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rd-outline-variant bg-rd-surface-container text-rd-on-surface transition-colors duration-150 hover:bg-rd-surface-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rd-accent";
const PLAY_ROW = "flex items-center justify-center gap-gutter-sm";
const SPINNER_WRAPPER =
  "pointer-events-none absolute inset-0 flex items-center justify-center";
const LOADER_DOT =
  "block h-[16px] w-[16px] animate-spin rounded-full border-[2px] border-current border-t-transparent";

const GREETING_COL = "col-span-12 min-w-0 md:col-span-4 lg:col-span-6";

const GLYPH_COL =
  "relative col-span-12 hidden min-w-0 items-center justify-end md:col-span-4 md:flex lg:col-span-3";
// 1.85:1 like the old slot; 118px keeps it inside three columns at the 1100px
// minimum window width, 136px from xl up
const GLYPH_WRAPPER =
  "relative aspect-[1.85/1] h-[118px] max-w-full xl:h-[136px]";
const GLYPH_BUTTON =
  "block h-full w-full cursor-pointer rounded-full border-0 bg-transparent p-0 transition-transform duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rd-accent";
const TOOLTIP_PANEL =
  "absolute left-1/2 top-full z-20 mt-[2px] flex h-[30px] -translate-x-1/2 items-center whitespace-nowrap rounded-rd-md border border-rd-outline-variant bg-rd-surface-high px-3 font-rd-display text-rd-label-sm leading-none text-rd-on-surface select-none";
const TOOLTIP_HINT_BUTTON =
  "flex cursor-pointer items-center gap-[6px] border-0 bg-transparent p-0 text-inherit font-rd-display text-rd-label-sm leading-none";
const HIDE_HINT_BUTTON =
  "inline-flex cursor-pointer items-center border-0 bg-transparent p-0 text-inherit font-rd-display text-rd-label-sm leading-none text-rd-on-surface-variant transition-colors hover:text-rd-on-surface";
const HINT_DIVIDER = "mx-[7px] h-[12px] w-[1px] shrink-0 bg-rd-outline-variant";
const HINT_BADGE = "text-rd-accent";

function readFlag(key: string): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, "1");
  } catch {
    // ignore storage errors
  }
}

function MyWaveHero() {
  const { t } = useTranslation();
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const playbackContext = usePlayerStore((state) => state.playbackContext);
  const playerStatus = usePlayerStore((state) => state.status);

  const prefs = useWavePrefsStore();
  const setPrefs = useWavePrefsStore((state) => state.setPrefs);
  const mine = prefs.userId === userId;
  const styleId = mine ? prefs.styleId : null;
  const discovery: WaveDiscovery = mine ? prefs.discovery : "balanced";

  const [starting, setStarting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverStyles, setServerStyles] = useState<WaveStyle[]>([]);
  const [hintClicked, setHintClicked] = useState(() =>
    readFlag(HINT_CLICKED_KEY),
  );
  const [hintHidden, setHintHidden] = useState(() => readFlag(HINT_HIDDEN_KEY));

  const isWaveActive = isWaveContext(playbackContext);
  const wavePlaying =
    isWaveActive && (playerStatus === "playing" || playerStatus === "loading");

  const line1 = t("home.myStyleLine1");
  const line2 = t("home.myStyleLine2");
  const label = t("home.myStyleLabel");
  const authUser = useAuthStore((state) => state.user);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const greetingName = authUser?.displayName || authUser?.username || null;
  const greeting = formatGreeting(greetingName, now, t);

  // Built-in sounds are always available; taste-based styles from the wave
  // service are merged in when it answers, and its absence is not an error.
  useEffect(() => {
    if (!settingsOpen || !userId) return;
    let active = true;
    void api
      .getWaveStyles()
      .then((items) => {
        if (active) setServerStyles(items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [settingsOpen, userId]);

  const genreStyles = useMemo<WaveStyle[]>(() => {
    const label = t as (key: string) => string;
    return WAVE_GENRES.map((genre) => ({
      id: localWaveStyleId(genre.id),
      label: label(waveGenreLabelKey(genre.id)),
      artist: { id: null, name: "" },
      share: 0,
    }));
  }, [t]);

  const styles = useMemo<WaveStyle[]>(() => {
    const seen = new Set(genreStyles.map((style) => style.id));
    const taste = serverStyles.filter((style) => !seen.has(style.id));
    return [...taste, ...genreStyles];
  }, [serverStyles, genreStyles]);

  const startWave = useCallback(
    async (
      nextStyleId: string | null,
      nextDiscovery: WaveDiscoveryMode,
    ): Promise<boolean> => {
      if (starting) return false;
      setStarting(true);
      const result = await playerEngine.startWave({
        style: nextStyleId,
        discovery: nextDiscovery,
      });
      setStarting(false);
      if (result.ok) return true;
      if (result.code === "WAVE_NO_TASTE") {
        showToast(t("home.waveUnavailable"));
      }
      return false;
    },
    [starting, t],
  );

  const handlePlayClick = () => {
    if (starting) return;
    if (wavePlaying) playerEngine.pause();
    else if (isWaveActive) playerEngine.resume();
    else void startWave(styleId, discovery);
  };

  const handleGlyphClick = () => {
    if (!hintClicked) {
      writeFlag(HINT_CLICKED_KEY);
      setHintClicked(true);
    }
    setSettingsOpen(true);
  };

  const handleApplySettings = async (
    nextStyleId: string | null,
    nextDiscovery: WaveDiscoveryMode,
  ) => {
    setPrefs(userId, nextStyleId, nextDiscovery);
    if (await startWave(nextStyleId, nextDiscovery)) setSettingsOpen(false);
  };

  const handleHideHint = (event: React.MouseEvent) => {
    event.stopPropagation();
    writeFlag(HINT_HIDDEN_KEY);
    setHintHidden(true);
  };

  // while a wave is starting the player status flickers (not-wave → loading →
  // playing); keying the icon on starting too keeps it on Pause so the morph
  // plays once instead of flip-flopping
  const showPause = wavePlaying || starting;

  const playLabel = showPause ? t("home.pause") : t("home.play");
  const hintBadge = t("home.waveHintBadge");
  const hintText = t("home.waveHintText");
  const hideLabel = t("home.waveHintHide");
  const configureLabel = t("home.configureWave");

  return (
    <section aria-label={label} className={SECTION_CLASS}>
      <div className={LEFT_COL}>
        <div className={LABEL_ROW}>
          <span aria-hidden="true" className={LABEL_DOT} />
          <span className={LABEL_TEXT}>{label}</span>
        </div>

        <h1 className={TITLE_CLASS}>
          <span>{line1}</span>
          <span>{line2}</span>
        </h1>

        <div className={ACTIONS_ROW}>
          <button
            type="button"
            aria-busy={starting}
            onClick={handlePlayClick}
            className={`${PLAY_BUTTON} ${starting ? PLAY_BUTTON_BUSY : ""}`}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={showPause ? "pause" : "play"}
                className={PLAY_ROW}
                initial={{ y: 12, opacity: 0, filter: "blur(3px)" }}
                animate={{
                  y: 0,
                  opacity: starting ? 0.3 : 1,
                  filter: starting ? "blur(3px)" : "blur(0px)",
                }}
                exit={{ y: -12, opacity: 0, filter: "blur(3px)" }}
                transition={{ duration: 0.32, ease: FADE_EASE }}
              >
                <RdIcon
                  name={showPause ? "pause" : "play_arrow"}
                  size={20}
                  filled
                />
                <span>{playLabel}</span>
              </motion.span>
            </AnimatePresence>
            <AnimatePresence initial={false}>
              {starting && (
                <motion.span
                  key="loader"
                  aria-hidden="true"
                  className={SPINNER_WRAPPER}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.2, ease: FADE_EASE }}
                >
                  <span className={LOADER_DOT} />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          <button
            type="button"
            onClick={handleGlyphClick}
            aria-label={configureLabel}
            title={configureLabel}
            className={TUNE_BUTTON}
          >
            <RdIcon name="tune" size={20} />
          </button>
        </div>
      </div>

      <GreetingDisplay text={greeting} className={GREETING_COL} />

      <div className={GLYPH_COL}>
        <div className={GLYPH_WRAPPER}>
          <button
            type="button"
            aria-label={configureLabel}
            onClick={handleGlyphClick}
            className={GLYPH_BUTTON}
          >
            <WaveGlyph playing={wavePlaying} />
          </button>

          <AnimatePresence>
            {!hintHidden && (
              <motion.div
                role="tooltip"
                layout
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: FADE_EASE }}
                className={TOOLTIP_PANEL}
                style={{ textRendering: "geometricPrecision" }}
              >
                <svg
                  aria-hidden="true"
                  width="12"
                  height="6"
                  viewBox="0 0 12 6"
                  className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2"
                >
                  <path
                    d="M0 6L5.1 0.9C5.6 0.4 6.4 0.4 6.9 0.9L12 6Z"
                    className={TOOLTIP_ARROW_FILL_CLASS}
                  />
                  <path
                    d="M0.7 6L5.2 1.5C5.65 1.05 6.35 1.05 6.8 1.5L11.3 6"
                    fill="none"
                    strokeWidth="1"
                    className={TOOLTIP_ARROW_STROKE_CLASS}
                  />
                </svg>
                <button
                  type="button"
                  onClick={handleGlyphClick}
                  className={TOOLTIP_HINT_BUTTON}
                >
                  <span className={HINT_BADGE}>{hintBadge}</span>
                  <span>{hintText}</span>
                </button>

                <AnimatePresence initial={false}>
                  {hintClicked && (
                    <motion.span
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "auto" }}
                      exit={{ opacity: 0, width: 0 }}
                      transition={{ duration: 0.22, ease: FADE_EASE }}
                      className="inline-flex items-center overflow-hidden"
                    >
                      <span aria-hidden="true" className={HINT_DIVIDER} />
                      <button
                        type="button"
                        onClick={handleHideHint}
                        className={HIDE_HINT_BUTTON}
                      >
                        {hideLabel}
                      </button>
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <WaveSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        styleId={styleId}
        discovery={discovery}
        styles={styles}
        starting={starting}
        onApply={(nextStyleId, nextDiscovery) =>
          void handleApplySettings(nextStyleId, nextDiscovery)
        }
      />
    </section>
  );
}

export default memo(MyWaveHero);
