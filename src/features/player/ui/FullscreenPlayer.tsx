import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePlayerStore } from "../store/playerStore";
import { cn } from "@/shared/lib";
import { useLowQualityMode } from "@/shared/lib/lowQuality";
import { FullscreenTopNotch } from "./FullscreenTopNotch";
import { LyricsNotchStatus } from "./LyricsNotchStatus";
import { useLyricsStore, LyricsNotchControls } from "@/features/lyrics";
import { AnimatePresence, motion } from "framer-motion";
import { PlayerUiElements } from "./PlayerUiElements";
import { DownLine } from "@mingcute/react";
import { preloadCoverArt, useCoverSrc } from "@/features/covers";
import KawarpWrapper from "./KawarpWrapper";
import { CanvasLyricsView } from "./CanvasLyricsView";
import { useTranslation } from "@/languages";
import { useSettledLyricsLayout } from "../hooks/useSettledLyricsLayout";

const KAWARP_FADE_IN_MS = 600;

// layout tokens: class lists and motion values shared by the fullscreen markup
const ROOT_CLASS =
  "dark relative h-full w-full overflow-hidden bg-rd-surface-lowest text-rd-on-surface";
const BACKDROP_SCENE_CLASS = "absolute inset-0 overflow-hidden";
const BACKDROP_TINT_CLASS = "absolute inset-0";
const COVER_PREVIEW_CLASS =
  "absolute inset-0 h-full w-full object-cover pointer-events-none";
const COVER_PREVIEW_STYLE = {
  filter: "blur(64px) saturate(1.3)",
  transform: "scale(1.3)",
};
// dark veil over the blurred artwork, then the purple ambient wash from the mockup
const SCRIM_CLASS = "absolute inset-0 z-[1] bg-rd-surface-lowest/65";
const WASH_CLASS = "pointer-events-none absolute inset-0 z-[2]";
const WASH_STYLE = {
  background:
    "radial-gradient(ellipse 60% 60% at 24% 48%, rgba(168, 85, 247, 0.16) 0%, rgba(126, 34, 206, 0.06) 45%, transparent 75%), radial-gradient(45% 55% at 78% 35%, rgba(192, 132, 252, 0.08) 0%, transparent 70%)",
};
const STAGE_CLASS = "absolute inset-0 z-10 flex";
const CONTROL_DECK_CLASS =
  "flex flex-col items-center justify-center";
const CONTROL_DECK_COMPACT_CLASS = "flex-1 gap-5";
const CONTROL_DECK_WIDE_CLASS = "flex-[5] min-w-0";
const LYRICS_DECK_CLASS =
  "h-full min-h-0 flex flex-col relative overflow-hidden";
const LYRICS_DECK_COMPACT_CLASS = "grow-0 basis-0 px-0";
const LYRICS_DECK_WIDE_CLASS = "flex-[7] min-w-0";
const LYRICS_STAGE_CLASS = "flex-1 min-h-0 relative w-full h-full";
const LYRICS_FADE_CLASS = "absolute inset-0 flex flex-col";
const NOTCH_LAYER_CLASS =
  "absolute top-[18px] left-1/2 z-30 flex -translate-x-1/2 justify-center pointer-events-none";
const CLOSE_LAYER_CLASS = "absolute top-[18px] left-[24px] z-30";
const CLOSE_BUTTON_CLASS =
  "inline-flex h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-full border border-rd-outline-variant bg-rd-surface-container/90 text-rd-on-surface-variant backdrop-blur-xl transition-colors duration-200 select-none hover:bg-rd-surface-high hover:text-rd-on-surface active:scale-95";

const NOTCH_EASE_IN: [number, number, number, number] = [0.32, 0.72, 0, 1];
const NOTCH_EASE_OUT: [number, number, number, number] = [0.4, 0, 0.2, 1];
const NOTCH_INITIAL = { opacity: 0, y: -12 };
const NOTCH_ANIMATE = {
  opacity: 1,
  y: 0,
  transition: { duration: 0.4, ease: NOTCH_EASE_IN },
};
const NOTCH_EXIT = {
  opacity: 0,
  y: -12,
  transition: { duration: 0.24, ease: NOTCH_EASE_OUT },
};
const LYRICS_FADE_HIDDEN = { opacity: 0, x: 28 };
const LYRICS_FADE_SHOWN = { opacity: 1, x: 0 };
const LYRICS_FADE_GONE = { opacity: 0, x: 24, pointerEvents: "none" as const };
const LYRICS_FADE_TIMING = { duration: 0.22, ease: "easeInOut" as const };
// the lyrics side slides and fades in when the fullscreen player opens and
// slides back out while it closes
const LYRICS_DECK_HIDDEN = { opacity: 0, x: 56 };
const LYRICS_DECK_SHOWN = { opacity: 1, x: 0 };
const LYRICS_DECK_GONE = { opacity: 0, x: 40 };
const LYRICS_DECK_ENTER = {
  duration: 0.5,
  ease: NOTCH_EASE_IN,
  delay: 0.12,
};
const LYRICS_DECK_EXIT = { duration: 0.22, ease: NOTCH_EASE_OUT };
const LYRICS_STILL = { opacity: 1, x: 0, transition: { duration: 0 } };

export interface FullscreenPlayerProps {
  effectsReady?: boolean;
  onClose: () => void;
}

/** derived lyrics flags shared by the player panel and the top notch */
function useLyricsPresentation(currentTrackId: string | undefined) {
  const {
    braccatoLyrics,
    lyricsLoading,
    lyricsError,
    plainLyrics,
    instrumental,
    availableProviders,
    currentLyricsTrackId,
  } = useLyricsStore();

  const matchesTrack = Boolean(
    currentTrackId && currentLyricsTrackId === currentTrackId,
  );
  const hasLyrics = matchesTrack && braccatoLyrics.length > 0;
  const instrumentalOnly =
    matchesTrack &&
    !lyricsLoading &&
    !hasLyrics &&
    !lyricsError &&
    (instrumental || plainLyrics === "[INSTRUMENTAL]");
  const loading = !hasLyrics && lyricsLoading;
  const missing = matchesTrack && !hasLyrics && !lyricsLoading;

  return {
    braccatoLyrics,
    matchesTrack,
    hasLyrics,
    instrumentalOnly,
    loading,
    missing,
    availableProviders,
  };
}

export function FullscreenPlayer({
  effectsReady = true,
  onClose,
}: FullscreenPlayerProps) {
  const { t } = useTranslation();
  const lowQuality = useLowQualityMode();
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const nextCoverUrl = usePlayerStore(
    (s) => s.queue[s.currentIndex + 1]?.coverUrl,
  );
  const coverUrl = currentTrack?.coverUrl;
  const kawarpSrc = useCoverSrc(coverUrl);

  useEffect(() => {
    if (!currentTrack) onClose();
  }, [currentTrack, onClose]);

  const {
    braccatoLyrics,
    matchesTrack,
    hasLyrics,
    instrumentalOnly,
    loading: isLyricsLoading,
    missing: isLyricsMissing,
    availableProviders,
  } = useLyricsPresentation(currentTrack?.id);

  const onError = useCallback((err: Error) => {
    console.error("kawarp load error:", err);
  }, []);

  const [kawarpShown, setKawarpShown] = useState(false);
  const onKawarpLoad = useCallback(() => {
    setTimeout(() => setKawarpShown(true), KAWARP_FADE_IN_MS);
  }, []);

  useEffect(() => {
    void preloadCoverArt(coverUrl);
    void preloadCoverArt(nextCoverUrl);
  }, [coverUrl, nextCoverUrl]);

  const hasTrackQuery = Boolean(currentTrack?.title || currentTrack?.artists);
  const showLyricsControls =
    matchesTrack &&
    !isLyricsLoading &&
    (hasTrackQuery || availableProviders.length > (hasLyrics ? 0 : 1));
  const showTopNotch = showLyricsControls || isLyricsLoading || isLyricsMissing;
  const compact = useSettledLyricsLayout({
    isMatchingTrack: matchesTrack,
    lyricsLoading: isLyricsLoading,
    hasLyrics,
  });

  const showStillCover = Boolean(kawarpSrc || coverUrl) && !kawarpShown;
  const lyricsDisplay = {
    display: hasLyrics ? ("flex" as const) : ("none" as const),
  };

  return (
    <div data-theme="dark" className={ROOT_CLASS}>
      <div className={BACKDROP_SCENE_CLASS}>
        <div
          aria-hidden="true"
          className={BACKDROP_TINT_CLASS}
          style={{ backgroundColor: "var(--color-bg-primary)" }}
        />
        {showStillCover && !lowQuality && (
          <img
            src={kawarpSrc || coverUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            className={COVER_PREVIEW_CLASS}
            style={COVER_PREVIEW_STYLE}
          />
        )}
        {effectsReady && !lowQuality ? (
          <KawarpWrapper
            src={kawarpSrc}
            onLoad={onKawarpLoad}
            onError={onError}
          />
        ) : null}
      </div>

      <div className={SCRIM_CLASS} />
      <div aria-hidden="true" className={WASH_CLASS} style={WASH_STYLE} />

      <div className={STAGE_CLASS}>
        <div
          className={cn(
            CONTROL_DECK_CLASS,
            compact ? CONTROL_DECK_COMPACT_CLASS : CONTROL_DECK_WIDE_CLASS,
          )}
        >
          <PlayerUiElements
            onClose={onClose}
            layout={compact ? "horizontal" : "vertical"}
          />
        </div>

        <motion.div
          className={cn(
            LYRICS_DECK_CLASS,
            compact ? LYRICS_DECK_COMPACT_CLASS : LYRICS_DECK_WIDE_CLASS,
          )}
          initial={lowQuality ? false : LYRICS_DECK_HIDDEN}
          animate={
            lowQuality
              ? LYRICS_STILL
              : { ...LYRICS_DECK_SHOWN, transition: LYRICS_DECK_ENTER }
          }
          exit={
            lowQuality
              ? undefined
              : { ...LYRICS_DECK_GONE, transition: LYRICS_DECK_EXIT }
          }
        >
          <div className={LYRICS_STAGE_CLASS} style={lyricsDisplay}>
            <AnimatePresence initial={false}>
              {hasLyrics && (
                <motion.div
                  key={`lyrics-${currentTrack?.id}`}
                  initial={lowQuality ? false : LYRICS_FADE_HIDDEN}
                  animate={LYRICS_FADE_SHOWN}
                  exit={lowQuality ? undefined : LYRICS_FADE_GONE}
                  transition={lowQuality ? { duration: 0 } : LYRICS_FADE_TIMING}
                  className={LYRICS_FADE_CLASS}
                >
                  <CanvasLyricsView lyrics={braccatoLyrics} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      <div className={NOTCH_LAYER_CLASS}>
        <AnimatePresence>
          {showTopNotch && (
            <motion.div
              key="top-notch"
              initial={NOTCH_INITIAL}
              animate={NOTCH_ANIMATE}
              exit={NOTCH_EXIT}
            >
              <FullscreenTopNotch>
                {showLyricsControls && (
                  <LyricsNotchControls hasLyrics={hasLyrics} />
                )}
                {isLyricsLoading && <LyricsNotchStatus kind="loading" />}
                {isLyricsMissing && (
                  <LyricsNotchStatus
                    kind={instrumentalOnly ? "instrumental" : "missing"}
                  />
                )}
              </FullscreenTopNotch>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className={CLOSE_LAYER_CLASS}>
        <button
          type="button"
          aria-label={t("player.close_fullscreen")}
          onClick={onClose}
          data-no-window-drag
          className={CLOSE_BUTTON_CLASS}
        >
          <DownLine size={20} />
        </button>
      </div>
    </div>
  );
}

export default function PlayerPage() {
  const navigate = useNavigate();
  return <FullscreenPlayer onClose={() => navigate(-1)} />;
}
