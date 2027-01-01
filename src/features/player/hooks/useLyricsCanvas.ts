import {
  useEffect as useLifecycleEffect,
  useRef as useMutableRef,
  useState as useReactState,
  type RefObject as ElementRef,
} from "react"; // react hooks
import type { Lyric as LyricLine } from "@braccato/parsers";
import { LyricsCanvasRenderer as CanvasRenderer } from "@/features/lyrics";
import { usePlayerStore as playerStateStore } from "../store/playerStore";
import { playerEngine as playbackEngine } from "../engine/playerEngine";
import {
  shouldReleaseTopPin as topPinShouldRelease,
  startsPinnedToTop as beginsPinnedAtTop,
} from "../ui/lyricsTopPin"; // top-pin helpers
import {
  audioElement as currentAudioElement,
  createMediaClock as buildMediaClock,
} from "./mediaClock";
import { snapStage as pixelSnapStage } from "./pixelSnap";

const SNAP_INTERVAL_MS = 250;

type DivRef = ElementRef<HTMLDivElement | null>;
type CanvasRef = ElementRef<HTMLCanvasElement | null>;
type RendererRef = ElementRef<CanvasRenderer | null>;

export type ScrollEdges = {
  atTop: boolean;
  atBottom: boolean;
};

export type LyricsCanvasHandle = {
  rendererRef: RendererRef;
  edges: ScrollEdges;
  releasePin: () => void;
};

export type LyricsCanvasRefs = {
  host: DivRef;
  stage: DivRef;
  canvas: CanvasRef;
  live: CanvasRef;
  footer?: DivRef;
};

function clearTopPin(
  rendererHolder: { current: CanvasRenderer | null },
  pinnedFlag: { current: boolean },
): void {
  if (!pinnedFlag.current) return;
  pinnedFlag.current = false;
  rendererHolder.current?.setPinnedTop(false);
}

export const useLyricsCanvas = (
  inputRefs: LyricsCanvasRefs,
  lines: LyricLine[],
  fogOn: boolean,
  romanize = true,
  calmMotion = false,
): LyricsCanvasHandle => {
  const rendererHolder = useMutableRef<CanvasRenderer | null>(null);
  const pinnedFlag = useMutableRef(false);
  const [scrollEdges, setScrollEdges] = useReactState<ScrollEdges>({
    atTop: true,
    atBottom: false,
  });

  const releasePin = () => clearTopPin(rendererHolder, pinnedFlag);

  useLifecycleEffect(() => {
    const hostEl = inputRefs.host.current;
    const stageEl = inputRefs.stage.current;
    const canvasEl = inputRefs.canvas.current;
    const liveEl = inputRefs.live.current;
    if (!hostEl || !stageEl || !canvasEl || !liveEl) return;
    const mediaClock = buildMediaClock();
    let footerTransform = "";
    let footerVisible: boolean | null = null;
    const rendererInstance = new CanvasRenderer(
      canvasEl,
      liveEl,
      mediaClock,
      (atTopNow, atBottomNow) =>
        setScrollEdges({ atTop: atTopNow, atBottom: atBottomNow }),
      // No footer slot, so the last line uses the full height.
      inputRefs.footer &&
        ((offsetY, offsetLeft, isVisible) => {
          const footerEl = inputRefs.footer?.current;
          if (!footerEl) return;
          const translate = `translate3d(${Math.round(offsetLeft)}px, ${Math.round(offsetY)}px, 0)`;
          if (translate !== footerTransform) {
            footerTransform = translate;
            footerEl.style.transform = translate;
          }
          if (isVisible !== footerVisible) {
            footerVisible = isVisible;
            footerEl.style.opacity = isVisible ? "1" : "0";
            footerEl.style.pointerEvents = isVisible ? "auto" : "none";
          }
        }),
    );
    rendererHolder.current = rendererInstance;
    const playerSnapshot = playerStateStore.getState();
    pinnedFlag.current = beginsPinnedAtTop(
      playerSnapshot.status,
      playerSnapshot.positionMs,
    );
    rendererInstance.setPinnedTop(pinnedFlag.current);
    const pinnedSince = performance.now();

    let lastSize = "";
    const syncSize = () => {
      const metrics = pixelSnapStage(hostEl, stageEl);
      const signature = `${metrics.width}x${metrics.height}@${metrics.dpr}`;
      if (signature === lastSize) return;
      lastSize = signature;
      rendererInstance.resize(metrics.width, metrics.height, metrics.dpr);
    };
    const resizeWatcher = new ResizeObserver(syncSize);
    resizeWatcher.observe(hostEl);
    const sizeTimer = window.setInterval(syncSize, SNAP_INTERVAL_MS);

    const stopWatchingPlayer = playerStateStore.subscribe((now, prev) => {
      if (now.status === prev.status && now.positionMs === prev.positionMs) {
        return;
      }
      rendererInstance.invalidate();
      if (!pinnedFlag.current) return;
      const audioNode = currentAudioElement();
      const shouldRelease = topPinShouldRelease({
        status: playbackEngine.getSnapshot().status,
        audioPaused: !audioNode || audioNode.paused,
        audioTimeMs: mediaClock.timeMs(),
        pinnedForMs: performance.now() - pinnedSince,
      });
      if (shouldRelease) {
        pinnedFlag.current = false;
        rendererInstance.setPinnedTop(false);
      }
    });

    return () => {
      stopWatchingPlayer();
      window.clearInterval(sizeTimer);
      resizeWatcher.disconnect();
      rendererInstance.dispose();
      rendererHolder.current = null;
    };
  }, [inputRefs]);

  useLifecycleEffect(() => {
    rendererHolder.current?.setLyrics(lines, romanize);
  }, [lines, romanize]);

  useLifecycleEffect(() => {
    rendererHolder.current?.setFogEnabled(fogOn);
  }, [fogOn]);

  useLifecycleEffect(() => {
    rendererHolder.current?.setCalmMode(calmMotion);
  }, [calmMotion]);

  return {
    rendererRef: rendererHolder,
    edges: scrollEdges,
    releasePin,
  };
};
